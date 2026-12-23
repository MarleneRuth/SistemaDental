import { ConflictException } from '@nestjs/common';
import {
  BOOKING_SLOT_UNAVAILABLE,
  RECEIPT_NUMBER_PATTERN,
  type PublicBooking,
} from '@sistema-dental/contracts';
import { NEW_ALREADY_EXISTS, RETURNING_AMBIGUOUS } from '../../patients/patients.service';
import {
  MSG_FLOW,
  WhatsappBookingFlow,
  dayLabel,
  saysProofSent,
  senderPhone,
  splitSurnames,
  typedPhone,
  whatsappProofReference,
  type FlowInput,
} from './whatsapp.booking';
import type { WhatsappClient } from './whatsapp.client';

const FROM = '59175384109';
const WEB = 'https://consultorio.example';
const T1 = '11111111-1111-4111-8111-111111111111';
const DAY = '2030-01-15';
const SLOT = '2030-01-15T13:45:00.000Z';

type Sent =
  | { kind: 'text'; body: string }
  | { kind: 'list'; body: string; rows: Array<{ id: string; title: string }> }
  | { kind: 'buttons'; body: string; ids: string[] }
  | { kind: 'image'; link: string }
  | { kind: 'link'; body: string; url: string };

function setup(
  overrides: {
    treatments?: number;
    days?: string[];
    slots?: Array<{ startsAt: string; startsLocal: string }>;
    book?: jest.Mock;
    proof?: jest.Mock;
    qr?: string | null;
    doctor?: string | null;
  } = {},
) {
  const sent: Sent[] = [];
  const client = {
    sendText: jest.fn(async (_to: string, body: string) => void sent.push({ kind: 'text', body })),
    sendList: jest.fn(
      async (_to: string, body: string, _b: string, rows: Array<{ id: string; title: string }>) =>
        void sent.push({ kind: 'list', body, rows }),
    ),
    sendButtons: jest.fn(
      async (_to: string, body: string, buttons: Array<{ id: string }>) =>
        void sent.push({ kind: 'buttons', body, ids: buttons.map((b) => b.id) }),
    ),
    sendImageById: jest.fn(
      async (_to: string, mediaId: string) => void sent.push({ kind: 'image', link: mediaId }),
    ),
    uploadMedia: jest.fn(async () => 'media-qr-1'),
    sendLinkButton: jest.fn(
      async (_to: string, body: string, _b: string, url: string) =>
        void sent.push({ kind: 'link', body, url }),
    ),
  };
  const treatments = Array.from({ length: overrides.treatments ?? 2 }, (_, i) => ({
    id: i === 0 ? T1 : `22222222-2222-4222-8222-${String(i).padStart(12, '0')}`,
    name: `Tratamiento ${i + 1}`,
    description: null,
  }));
  let clock = Date.parse('2030-01-10T12:00:00.000Z');
  const booking: PublicBooking = {
    id: '33333333-3333-4333-8333-333333333333',
    status: 'por_pagar',
    startsAt: SLOT,
    endsAt: '2030-01-15T14:30:00.000Z',
    holdExpiresAt: new Date(clock + 8 * 60_000).toISOString(),
    treatmentName: 'Tratamiento 1',
    depositCents: 1500,
    paymentQrRef: overrides.qr === undefined ? '/qr-pago.png' : overrides.qr,
    whatsappPhone: overrides.doctor ?? null,
  };
  // Descarga del QR: responde una imagen PNG pequeña.
  const fetchQr = jest.fn(
    async () =>
      new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      }),
  );
  const deps = {
    treatments: { listPublic: jest.fn(async () => treatments) },
    availability: {
      listDays: jest.fn(async (from: string, to: string) => ({
        from,
        to,
        days: overrides.days ?? [DAY],
      })),
      listSlots: jest.fn(async (date: string) => ({
        date,
        slots: overrides.slots ?? [{ startsAt: SLOT, startsLocal: '09:45' }],
      })),
    },
    appointments: {
      createWhatsappBooking: overrides.book ?? jest.fn(async () => booking),
      submitPaymentProof:
        overrides.proof ??
        jest.fn(async () => ({ appointmentId: booking.id, submittedAt: new Date().toISOString() })),
    },
  };
  const flow = new WhatsappBookingFlow({
    ...deps,
    client: client as unknown as WhatsappClient,
    publicWebUrl: WEB,
    now: () => clock,
    fetch: fetchQr as unknown as typeof fetch,
  });
  const say = (text: string) => flow.handle(FROM, { kind: 'text', text });
  const pick = (id: string) => flow.handle(FROM, { kind: 'choice', id } as FlowInput);
  const last = () => sent[sent.length - 1]!;
  return {
    flow,
    sent,
    deps,
    client,
    fetchQr,
    say,
    pick,
    last,
    advance: (ms: number) => (clock += ms),
  };
}

/** Lleva el flujo hasta elegir la hora (sin tocarla). */
async function toTime(t: ReturnType<typeof setup>, minor = false) {
  await t.say('reservar');
  await t.pick(`t:${T1}`);
  await t.say('María José');
  await t.say('Pérez Rojas');
  await t.pick(minor ? 'minor:yes' : 'minor:no');
  if (minor) {
    await t.pick('guardian:same');
  }
  await t.pick(`d:${DAY}`);
}

describe('reserva por WhatsApp: flujo', () => {
  it('sin flujo activo, solo «reservar» (o el botón de una tarjeta) lo empieza', async () => {
    const t = setup();
    expect(await t.say('¿cuánto cuesta una limpieza?')).toBe(false);
    expect(t.sent).toHaveLength(0);
    expect(await t.say('Quiero una cita')).toBe(true);
    expect(t.last()).toMatchObject({ kind: 'list', body: MSG_FLOW.pickTreatment });
  });

  it('camino completo: datos antes de la hora, reserva con el número de WhatsApp, QR y comprobante', async () => {
    const t = setup();
    await t.say('reservar');
    expect((t.last() as { rows: Array<{ id: string }> }).rows.map((r) => r.id)).toEqual([
      `t:${T1}`,
      expect.stringMatching(/^t:/),
    ]);
    await t.pick(`t:${T1}`);
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.askGiven });
    await t.say('  María   José ');
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.askSurnames });
    await t.say('Pérez Rojas');
    expect(t.last()).toMatchObject({ kind: 'buttons', ids: ['minor:no', 'minor:yes'] });
    await t.pick('minor:no');
    expect(t.last()).toMatchObject({ kind: 'list', rows: [{ id: `d:${DAY}` }] });
    await t.pick(`d:${DAY}`);
    expect(t.last()).toMatchObject({ kind: 'list', rows: [{ id: `s:${SLOT}`, title: '09:45' }] });
    await t.pick(`s:${SLOT}`);

    expect(t.deps.appointments.createWhatsappBooking).toHaveBeenCalledWith(
      {
        treatmentId: T1,
        startsAt: SLOT,
        patient: {
          givenNames: 'María José',
          firstSurname: 'Pérez',
          secondSurname: 'Rojas',
          phoneCountryCode: '591',
          phone: '75384109',
          isMinor: false,
          guardianPhoneCountryCode: null,
          guardianPhone: null,
        },
      },
      {},
    );
    const [summary, image, link] = t.sent.slice(-3);
    expect(summary).toMatchObject({ kind: 'text' });
    expect((summary as { body: string }).body).toMatch(/8 minutos/);
    expect((summary as { body: string }).body).toMatch(/15,00 Bs/);
    expect((summary as { body: string }).body).toMatch(/09:45/);
    // El servidor descarga el QR y lo sube a WhatsApp (sirve aunque sea localhost).
    expect(t.fetchQr).toHaveBeenCalledWith(`${WEB}/qr-pago.png`, expect.anything());
    expect(t.client.uploadMedia).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      'image/png',
      'qr-pago.png',
    );
    expect(image).toEqual({ kind: 'image', link: 'media-qr-1' });
    expect(link).toMatchObject({
      kind: 'link',
      url: `${WEB}/reserva/33333333-3333-4333-8333-333333333333`,
    });

    await t.say('abc 123');
    expect(t.deps.appointments.submitPaymentProof).toHaveBeenCalledWith(
      '33333333-3333-4333-8333-333333333333',
      { receiptNumber: 'abc123' },
      {},
    );
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.receiptOk });
    // El flujo terminó: lo siguiente va al asistente.
    expect(await t.say('gracias')).toBe(false);
  });

  it('menor: usa este mismo número o el que escriba como celular del apoderado', async () => {
    const same = setup();
    await toTime(same, true);
    await same.pick(`s:${SLOT}`);
    expect(same.deps.appointments.createWhatsappBooking.mock.calls[0][0].patient).toMatchObject({
      isMinor: true,
      guardianPhoneCountryCode: '591',
      guardianPhone: '75384109',
    });

    const typed = setup();
    await typed.say('reservar');
    await typed.pick(`t:${T1}`);
    await typed.say('Ana');
    await typed.say('Gómez');
    await typed.pick('minor:yes');
    await typed.say('12');
    expect(typed.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.badPhone });
    await typed.say('7123-4567');
    await typed.pick(`d:${DAY}`);
    await typed.pick(`s:${SLOT}`);
    expect(typed.deps.appointments.createWhatsappBooking.mock.calls[0][0].patient).toMatchObject({
      isMinor: true,
      guardianPhone: '71234567',
    });
  });

  it('«cancelar» sale en cualquier paso', async () => {
    const t = setup();
    await t.say('reservar');
    await t.pick(`t:${T1}`);
    await t.say('Cancelar');
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.canceled });
    expect(await t.say('María')).toBe(false);
  });

  it('texto donde se espera una opción, o un nombre con números: vuelve a pedir el mismo paso', async () => {
    const t = setup();
    await t.say('reservar');
    await t.say('la primera');
    expect(t.last()).toMatchObject({ kind: 'list', body: MSG_FLOW.pickFromList });
    await t.pick(`t:${T1}`);
    await t.say('M4ría');
    expect((t.last() as { body: string }).body).toContain(MSG_FLOW.badName);
    await t.say('María');
    await t.say('Pérez');
    await t.say('quizás');
    expect(t.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.askMinor });
    await t.say('no');
    expect(t.last()).toMatchObject({ kind: 'list', body: MSG_FLOW.pickDay });
  });

  it('si la hora se ocupó mientras elegía, avisa y vuelve a listar las horas del mismo día', async () => {
    const book = jest.fn(async () => {
      throw new ConflictException(BOOKING_SLOT_UNAVAILABLE);
    });
    const t = setup({ book });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    expect(t.last()).toMatchObject({ kind: 'list', body: BOOKING_SLOT_UNAVAILABLE });
    expect(t.deps.availability.listSlots).toHaveBeenLastCalledWith(DAY);
  });

  it.each(['sí', 'Sí, es mi hija', 'si', 'SÍ', 'si\u0301'])('menor: entiende «%s»', async (yes) => {
    const t = setup();
    await t.say('reservar');
    await t.pick(`t:${T1}`);
    await t.say('Ana');
    await t.say('Gómez');
    await t.say(yes);
    expect(t.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.askGuardian });
  });

  it('menor: «no» sigue con el día; una palabra que solo empieza igual vuelve a preguntar', async () => {
    const t = setup();
    await t.say('reservar');
    await t.pick(`t:${T1}`);
    await t.say('Ana');
    await t.say('Gómez');
    await t.say('siempre');
    expect(t.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.askMinor });
    await t.say('nosotros');
    expect(t.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.askMinor });
    await t.say('No, es mayor');
    expect(t.last()).toMatchObject({ kind: 'list', body: MSG_FLOW.pickDay });
  });

  it('si se confundiría con otro paciente, lo dice sin el texto de la web y termina', async () => {
    const t = setup({
      book: jest.fn(async () => {
        throw new ConflictException(NEW_ALREADY_EXISTS);
      }),
    });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.clash });
    expect(await t.say('hola')).toBe(false);
  });

  it('varios pacientes con ese nombre y número: lo dice y termina', async () => {
    const t = setup({
      book: jest.fn(async () => {
        throw new ConflictException(RETURNING_AMBIGUOUS);
      }),
    });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.ambiguous });
    expect(await t.say('hola')).toBe(false);
  });

  it('comprobante cuando ya venció: transmite el aviso y termina; repetido: deja corregir', async () => {
    const expired = setup({
      proof: jest.fn(async () => {
        throw new ConflictException('La reserva venció y el horario se liberó.');
      }),
    });
    await toTime(expired);
    await expired.pick(`s:${SLOT}`);
    await expired.say('123456');
    expect(expired.last()).toEqual({
      kind: 'text',
      body: 'La reserva venció y el horario se liberó.',
    });
    expect(await expired.say('123457')).toBe(false);

    const reused = setup({
      proof: jest.fn(async () => {
        throw new ConflictException('Ese número de comprobante ya fue registrado.');
      }),
    });
    await toTime(reused);
    await reused.pick(`s:${SLOT}`);
    await reused.say('123456');
    expect(await reused.say('X')).toBe(true);
    expect(reused.last()).toEqual({ kind: 'text', body: MSG_FLOW.badReceipt });
  });

  it('número de un país fuera de la lista: manda a la web', async () => {
    const t = setup();
    expect(await t.flow.handle('4915112345678', { kind: 'text', text: 'reservar' })).toBe(true);
    expect(t.last()).toMatchObject({ kind: 'link', url: `${WEB}/reservar` });
    expect(t.deps.treatments.listPublic).not.toHaveBeenCalled();
  });

  it('más de 10 opciones: 9 y «Ver más», que muestra las siguientes', async () => {
    const t = setup({ treatments: 12 });
    await t.say('reservar');
    const first = (t.last() as { rows: Array<{ id: string }> }).rows;
    expect(first).toHaveLength(10);
    expect(first[9]!.id).toBe('more');
    await t.pick('more');
    expect((t.last() as { rows: unknown[] }).rows).toHaveLength(4);
  });

  it('30 minutos sin actividad olvidan el flujo', async () => {
    const t = setup();
    await t.say('reservar');
    t.advance(31 * 60_000);
    expect(await t.pick(`t:${T1}`)).toBe(false);
  });

  it('el botón de una tarjeta entra con el tratamiento elegido', async () => {
    const t = setup();
    expect(await t.pick(`book:${T1}`)).toBe(true);
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.askGiven });
  });

  it('sin QR cargado, lo dice y manda el enlace de la reserva', async () => {
    const t = setup({ qr: null });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    expect(t.sent.some((m) => m.kind === 'image')).toBe(false);
    expect(t.sent).toContainEqual({ kind: 'text', body: MSG_FLOW.noQr });
  });
});

describe('reserva por WhatsApp: comprobante al WhatsApp de la doctora', () => {
  const DOCTOR = '+59170000904';

  it('manda el QR, el botón al WhatsApp de la doctora y «Ya lo envié»; al confirmar, queda en revisión', async () => {
    const t = setup({ doctor: DOCTOR });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    const [, image, doctor, ask] = t.sent.slice(-4);
    expect(image).toEqual({ kind: 'image', link: 'media-qr-1' });
    expect(doctor).toMatchObject({
      kind: 'link',
      body: MSG_FLOW.sendProofToDoctor,
      url: expect.stringMatching(/^https:\/\/wa\.me\/59170000904\?text=Hola/),
    });
    expect(ask).toEqual({ kind: 'buttons', body: MSG_FLOW.askProofSent, ids: ['proof:sent'] });

    await t.pick('proof:sent');
    expect(t.deps.appointments.submitPaymentProof).toHaveBeenCalledWith(
      '33333333-3333-4333-8333-333333333333',
      { receiptNumber: whatsappProofReference('33333333-3333-4333-8333-333333333333') },
      {},
    );
    expect(t.last()).toMatchObject({
      kind: 'link',
      body: MSG_FLOW.proofReview,
      url: `${WEB}/reserva/33333333-3333-4333-8333-333333333333`,
    });
    expect(await t.say('gracias')).toBe(false);
  });

  it('acepta «listo» o «ya lo envié» escrito; otra cosa repite la pregunta', async () => {
    const t = setup({ doctor: DOCTOR });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    await t.say('¿cuánto era?');
    expect(t.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.askProofSent });
    expect(t.deps.appointments.submitPaymentProof).not.toHaveBeenCalled();
    await t.say('Ya lo envié');
    expect(t.deps.appointments.submitPaymentProof).toHaveBeenCalledTimes(1);
  });

  it.each([
    'ok, ahora pago',
    'listo, voy a pagar',
    'ya no quiero',
    'ya voy',
    'sí',
    'ok',
    'hecho el pago te aviso',
    'no lo envié',
    'todavía no lo envié',
    'ya pagué',
    '¿ya lo enviaste?',
  ])('«%s» no cuenta como comprobante enviado', async (text) => {
    expect(saysProofSent(text)).toBe(false);
    const t = setup({ doctor: DOCTOR });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    await t.say(text);
    expect(t.deps.appointments.submitPaymentProof).not.toHaveBeenCalled();
    expect(t.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.askProofSent });
  });

  it.each([
    'ya',
    'Listo!',
    'lo envié',
    'Ya lo envié 👍',
    'ya se lo mandé',
    'sí, ya lo envié',
    'enviado',
    'ya está enviado',
    'ya envié el comprobante',
    'ya le mandé la captura a la doctora',
  ])('«%s» sí cuenta', (text) => {
    expect(saysProofSent(text)).toBe(true);
  });

  it('si manda la captura a este chat, le indica que va al WhatsApp de la doctora', async () => {
    const t = setup({ doctor: DOCTOR });
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    expect(await t.flow.handle(FROM, { kind: 'media' })).toBe(true);
    expect(t.last()).toEqual({ kind: 'text', body: MSG_FLOW.proofNotHere });
  });

  it('la referencia es única por reserva, empieza con WA y cumple el formato de comprobante', () => {
    const ref = whatsappProofReference('0f416c1a-874e-4552-844c-575f718ed319');
    expect(ref).toMatch(/^WA[0-9A-F]{28}$/);
    expect(ref).toMatch(RECEIPT_NUMBER_PATTERN);
  });

  it('si falla un envío (p. ej. el QR), el resto igual sale', async () => {
    const t = setup({ doctor: DOCTOR });
    t.client.uploadMedia.mockRejectedValueOnce(new TypeError('fetch failed'));
    await toTime(t);
    await t.pick(`s:${SLOT}`);
    expect(t.sent).toContainEqual({ kind: 'text', body: MSG_FLOW.noQr });
    expect(t.last()).toMatchObject({ kind: 'buttons', body: MSG_FLOW.askProofSent });
  });
});

describe('reserva por WhatsApp: ayudas', () => {
  it('separa el número de WhatsApp en país y número nacional', () => {
    expect(senderPhone('59175384109')).toEqual({ dialCode: '591', national: '75384109' });
    expect(senderPhone('5491123456789')).toEqual({ dialCode: '54', national: '91123456789' });
    expect(senderPhone('4915112345678')).toBeNull();
    expect(senderPhone('5917538410')).toBeNull();
  });

  it('lee el celular escrito del apoderado', () => {
    expect(typedPhone('7123 4567')).toEqual({ dialCode: '591', national: '71234567' });
    expect(typedPhone('+591 71234567')).toEqual({ dialCode: '591', national: '71234567' });
    expect(typedPhone('123')).toBeNull();
  });

  it('separa los apellidos respetando partículas', () => {
    expect(splitSurnames('Pérez Rojas')).toEqual({ first: 'Pérez', second: 'Rojas' });
    expect(splitSurnames('De la Roca Pérez')).toEqual({ first: 'De la Roca', second: 'Pérez' });
    expect(splitSurnames('Mamani')).toEqual({ first: 'Mamani', second: null });
  });

  it('muestra el día en español', () => {
    expect(dayLabel('2030-01-15')).toMatch(/15/);
    expect(dayLabel('2030-01-15')).toMatch(/ene/);
  });
});
