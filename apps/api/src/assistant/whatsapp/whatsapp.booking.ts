import { HttpException, Logger } from '@nestjs/common';
import {
  BOOKING_SLOT_UNAVAILABLE,
  CLINIC_TIME_ZONE,
  DEPOSIT_NOT_REFUNDED,
  RECEIPT_NUMBER_PATTERN,
  formatCentsAsBs,
  isUuid,
  isValidNationalNumber,
  parseE164,
  todayInClinicTimeZone,
  type PhoneDialCode,
  type PublicBooking,
} from '@sistema-dental/contracts';
import type { AppointmentsService } from '../../appointments/appointments.service';
import type { AvailabilityService } from '../../availability/availability.service';
import { NEW_ALREADY_EXISTS, RETURNING_AMBIGUOUS } from '../../patients/patients.service';
import type { TreatmentsService } from '../../treatments/treatments.service';
import { LIST_ROWS_MAX, type ListRow, type WhatsappClient } from './whatsapp.client';

/** Lo que el paciente mandó: texto escrito o una opción tocada (id de fila o de botón). */
export type FlowInput =
  | { kind: 'text'; text: string }
  | { kind: 'choice'; id: string }
  /** Imagen o documento (p. ej. la captura del pago mandada al bot por error). */
  | { kind: 'media' };

/** Id del botón «Reservar aquí» de las tarjetas: `book:<tratamiento>`. */
export const BOOK_CHOICE_PREFIX = 'book:';

export interface WhatsappBookingDeps {
  treatments: Pick<TreatmentsService, 'listPublic'>;
  availability: Pick<AvailabilityService, 'listDays' | 'listSlots'>;
  appointments: Pick<AppointmentsService, 'createWhatsappBooking' | 'submitPaymentProof'>;
  client: WhatsappClient;
  publicWebUrl: string;
  /** Reloj (pruebas). */
  now?: () => number;
  /** Para descargar el QR (pruebas: uno falso). */
  fetch?: typeof fetch;
}

type Step = 'treatment' | 'given' | 'surnames' | 'minor' | 'guardian' | 'day' | 'time' | 'receipt';

interface FlowState {
  step: Step;
  touchedAt: number;
  page: number;
  dialCode: PhoneDialCode;
  national: string;
  treatmentId?: string;
  givenNames?: string;
  firstSurname?: string;
  secondSurname?: string | null;
  isMinor?: boolean;
  guardian?: { dialCode: PhoneDialCode; national: string } | null;
  day?: string;
  bookingId?: string;
  /** WhatsApp de la doctora (`clinic_settings.whatsapp_phone`): la captura del pago va ahí. */
  doctorPhone?: string | null;
}

/** 30 minutos sin actividad borran el flujo; tope de flujos en memoria. */
const IDLE_MS = 30 * 60_000;
const FLOWS_MAX = 5000;
/** Días que se ofrecen (como el asistente). */
const DAYS_AHEAD = 31;
const MORE_ID = 'more';
/** QR de pago: se vuelve a subir cada día; tipos y tamaño que acepta WhatsApp para imágenes. */
const QR_CACHE_MS = 24 * 60 * 60_000;
const QR_TYPES = new Set(['image/png', 'image/jpeg']);
const QR_MAX_BYTES = 5 * 1024 * 1024;

const START = /^\s*(reservar|reserva|agendar|cita|turno|quiero (una )?(cita|reserva|reservar))\b/i;
const CANCEL = /^\s*(cancelar|salir|cancel)\s*[.!]*\s*$/i;
/** Con `(?!\p{L})` y no `\b`: para JavaScript la «í» no es letra y «sí» no terminaría ahí. */
const YES = /^s[ií](?!\p{L})/iu;
const NO = /^no(?!\p{L})/iu;
const NAME = /^[\p{L}][\p{L}\s'.-]{0,59}$/u;
const SURNAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'da', 'do', 'dos']);

export const MSG_FLOW = {
  pickTreatment: '¡Vamos a reservar tu consulta! ¿Qué tratamiento necesitas?',
  noTreatments: 'Por ahora no hay tratamientos disponibles para reservar. Intenta más tarde.',
  askGiven: '¿Cuáles son tus nombres? (solo los nombres, sin apellidos)',
  askSurnames: '¿Y tus apellidos?',
  badName:
    'Escribe solo letras, por favor. Si te equivocaste, escribe «cancelar» para empezar de nuevo.',
  askMinor: '¿La consulta es para una persona menor de 18 años?',
  askGuardian:
    'Necesitamos el celular de su papá, mamá o apoderado. ¿Es este mismo número? Si no, escríbelo (por ejemplo 71234567).',
  badPhone: 'Ese número no parece válido. Escríbelo con 8 dígitos, por ejemplo 71234567.',
  pickDay: '¿Qué día te queda mejor?',
  noDays: 'Por ahora no hay horarios libres en el próximo mes. Intenta más tarde o escríbenos.',
  pickTime: '¿A qué hora?',
  dayFull: 'Ese día ya no tiene horarios libres. Elige otro día.',
  slotTaken: `${BOOKING_SLOT_UNAVAILABLE}`,
  pickFromList: 'Elige una opción de la lista, por favor (o escribe «cancelar»).',
  canceled: 'Listo, cancelé la reserva en curso. Cuando quieras, escribe «reservar».',
  unsupportedPhone:
    'No puedo reservar con este número desde WhatsApp. Puedes reservar en la página web:',
  ambiguous:
    'Hay más de un paciente con ese nombre y este número. Para no confundirnos, reserva en la página web o llama al consultorio.',
  clash:
    'Ya hay un paciente con un nombre y un celular iguales o parecidos. Si ya te atendiste, vuelve a empezar con «reservar» y escribe tu nombre como lo diste esa vez. Si no, reserva en la página web o llama al consultorio.',
  failed:
    'No pude completar la reserva por un problema del sistema. Intenta de nuevo en unos minutos.',
  askReceipt: 'Cuando pagues, envíame aquí el número de comprobante (por ejemplo 123456).',
  badReceipt:
    'El número de comprobante tiene letras, números o guiones (4 a 30). Revísalo y envíalo de nuevo.',
  receiptOk:
    '¡Recibido! La doctora revisará tu pago y confirmará la consulta. Puedes ver el estado en el enlace de tu reserva.',
  noQr: 'La clínica todavía no cargó el QR de pago. Abre tu reserva para ver cómo pagar.',
  sendProofToDoctor:
    'Cuando pagues, envía la *captura del comprobante* al WhatsApp de la doctora con este botón.',
  askProofSent: 'Cuando la hayas enviado, vuelve aquí y toca «Ya lo envié».',
  proofNotHere:
    'La captura va al WhatsApp de la doctora, no a este chat. Envíala con el botón «Enviar comprobante» y después toca «Ya lo envié».',
  proofReview:
    '¡Gracias! La doctora revisará tu comprobante y confirmará tu consulta. Puedes ver el estado aquí:',
} as const;

/** Errores con un texto pensado para la web: aquí se dicen de otra forma. */
const CLIENT_ERRORS: Record<string, string> = {
  [RETURNING_AMBIGUOUS]: MSG_FLOW.ambiguous,
  [NEW_ALREADY_EXISTS]: MSG_FLOW.clash,
};

/**
 * Confirmación «ya envié la captura a la doctora» (V-36): se registra como comprobante con esta
 * referencia, que no es un número bancario: `WA` + el id de la reserva (único). Así la reserva deja
 * de vencer a los 8 minutos y aparece en «Solo por confirmar» del panel, como un comprobante web.
 */
export function whatsappProofReference(appointmentId: string): string {
  return `WA${appointmentId.replace(/-/g, '').slice(0, 28)}`.toUpperCase();
}

const PROOF_SENT_ID = 'proof:sent';
/** Frases que dicen que el comprobante YA se envió (sin tildes ni signos, ver `saysProofSent`). */
const PROOF_SENT_TEXT = [
  /^(ya|listo|hecho|ya esta|ya esta listo)$/,
  /^((si|ok|listo|hecho|bueno|ya|esta) )*((se )?(lo|la|le) )?(envie|mande|enviad[oa]|mandad[oa])( (el|la|mi) (comprobante|captura|foto))?( (a la doctora|al whatsapp|por whatsapp))?$/,
];

/**
 * ¿Dice que ya envió el comprobante? Solo frases completas y conocidas: «ok, ahora pago» o «ya no
 * quiero» no cuentan, porque confirmarlo hace que la reserva deje de vencer. Ante la duda se
 * vuelve a preguntar con el botón.
 */
export function saysProofSent(text: string): boolean {
  const plain = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, ' ')
    .trim();
  return PROOF_SENT_TEXT.some((pattern) => pattern.test(plain));
}

/**
 * Reserva paso a paso por WhatsApp (V-36, PROPUESTA). La conduce el servidor, no el modelo:
 * tratamiento → nombres → apellidos → ¿menor? → celular del apoderado → día → hora → reserva
 * (8 min, mismas reglas que la web) → QR → número de comprobante. Los datos se piden ANTES de la
 * hora para no gastar el plazo de 8 minutos. Nada de esto pasa por el asistente ni por los logs.
 * El estado vive en memoria: un reinicio lo pierde, la reserva ya creada no (está en la base).
 */
export class WhatsappBookingFlow {
  private readonly logger = new Logger('WhatsAppReserva');
  private readonly flows = new Map<string, FlowState>();
  private readonly now: () => number;
  /** Último QR subido a WhatsApp (dirección, id y cuándo). */
  private qrCache: { url: string; id: string; at: number } | undefined;

  constructor(private readonly deps: WhatsappBookingDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** Devuelve true si el mensaje era del flujo (el asistente no debe verlo). */
  async handle(from: string, input: FlowInput): Promise<boolean> {
    const state = this.current(from);
    const text = input.kind === 'text' ? input.text.normalize('NFC').trim() : '';

    if (!state) {
      if (input.kind === 'choice' && input.id.startsWith(BOOK_CHOICE_PREFIX)) {
        await this.start(from, input.id.slice(BOOK_CHOICE_PREFIX.length));
        return true;
      }
      if (input.kind === 'text' && START.test(text)) {
        await this.start(from);
        return true;
      }
      return false;
    }

    state.touchedAt = this.now();
    if (input.kind === 'text' && CANCEL.test(text)) {
      this.flows.delete(from);
      await this.deps.client.sendText(from, MSG_FLOW.canceled);
      return true;
    }
    if (input.kind === 'choice' && input.id.startsWith(BOOK_CHOICE_PREFIX)) {
      this.flows.delete(from);
      await this.start(from, input.id.slice(BOOK_CHOICE_PREFIX.length));
      return true;
    }

    switch (state.step) {
      case 'treatment':
        await this.onTreatment(from, state, input);
        break;
      case 'given':
        await this.onGiven(from, state, text);
        break;
      case 'surnames':
        await this.onSurnames(from, state, text);
        break;
      case 'minor':
        await this.onMinor(from, state, input, text);
        break;
      case 'guardian':
        await this.onGuardian(from, state, input, text);
        break;
      case 'day':
        await this.onDay(from, state, input);
        break;
      case 'time':
        await this.onTime(from, state, input);
        break;
      case 'receipt':
        await this.onReceipt(from, state, input, text);
        break;
    }
    return true;
  }

  private current(from: string): FlowState | undefined {
    const state = this.flows.get(from);
    if (state && this.now() - state.touchedAt > IDLE_MS) {
      this.flows.delete(from);
      return undefined;
    }
    return state;
  }

  private async start(from: string, treatmentId?: string): Promise<void> {
    const phone = senderPhone(from);
    if (!phone) {
      await this.deps.client.sendLinkButton(
        from,
        MSG_FLOW.unsupportedPhone,
        'Reservar en la web',
        `${this.base()}/reservar`,
      );
      return;
    }
    const state: FlowState = {
      step: 'treatment',
      touchedAt: this.now(),
      page: 0,
      dialCode: phone.dialCode,
      national: phone.national,
    };
    this.flows.delete(from);
    this.flows.set(from, state);
    if (this.flows.size > FLOWS_MAX) {
      this.flows.delete(this.flows.keys().next().value as string);
    }
    const treatments = await this.deps.treatments.listPublic();
    if (treatmentId && treatments.some((t) => t.id === treatmentId)) {
      state.treatmentId = treatmentId;
      state.step = 'given';
      await this.deps.client.sendText(from, MSG_FLOW.askGiven);
      return;
    }
    await this.sendTreatments(from, state);
  }

  private async sendTreatments(from: string, state: FlowState, prefix?: string): Promise<void> {
    const treatments = await this.deps.treatments.listPublic();
    if (treatments.length === 0) {
      this.flows.delete(from);
      await this.deps.client.sendText(from, MSG_FLOW.noTreatments);
      return;
    }
    const rows = treatments.map((t) => ({
      id: `t:${t.id}`,
      title: t.name,
      description: t.description ?? undefined,
    }));
    await this.sendPage(from, state, rows, prefix ?? MSG_FLOW.pickTreatment, 'Ver tratamientos');
  }

  private async onTreatment(from: string, state: FlowState, input: FlowInput): Promise<void> {
    if (input.kind === 'choice' && input.id === MORE_ID) {
      state.page += 1;
      await this.sendTreatments(from, state);
      return;
    }
    const id = input.kind === 'choice' && input.id.startsWith('t:') ? input.id.slice(2) : '';
    const treatments = await this.deps.treatments.listPublic();
    if (!isUuid(id) || !treatments.some((t) => t.id === id)) {
      await this.sendTreatments(from, state, MSG_FLOW.pickFromList);
      return;
    }
    state.treatmentId = id;
    state.page = 0;
    state.step = 'given';
    await this.deps.client.sendText(from, MSG_FLOW.askGiven);
  }

  private async onGiven(from: string, state: FlowState, text: string): Promise<void> {
    const name = collapse(text);
    if (!NAME.test(name)) {
      await this.deps.client.sendText(from, `${MSG_FLOW.badName}\n\n${MSG_FLOW.askGiven}`);
      return;
    }
    state.givenNames = name;
    state.step = 'surnames';
    await this.deps.client.sendText(from, MSG_FLOW.askSurnames);
  }

  private async onSurnames(from: string, state: FlowState, text: string): Promise<void> {
    const surnames = collapse(text);
    const parts = NAME.test(surnames) ? splitSurnames(surnames) : null;
    if (!parts) {
      await this.deps.client.sendText(from, `${MSG_FLOW.badName}\n\n${MSG_FLOW.askSurnames}`);
      return;
    }
    state.firstSurname = parts.first;
    state.secondSurname = parts.second;
    state.step = 'minor';
    await this.askMinor(from);
  }

  private askMinor(from: string): Promise<string> {
    return this.deps.client.sendButtons(from, MSG_FLOW.askMinor, [
      { id: 'minor:no', title: 'No' },
      { id: 'minor:yes', title: 'Sí, es menor' },
    ]);
  }

  private async onMinor(
    from: string,
    state: FlowState,
    input: FlowInput,
    text: string,
  ): Promise<void> {
    const answer =
      input.kind === 'choice'
        ? { 'minor:yes': true, 'minor:no': false }[input.id]
        : YES.test(text)
          ? true
          : NO.test(text)
            ? false
            : undefined;
    if (answer === undefined) {
      await this.askMinor(from);
      return;
    }
    state.isMinor = answer;
    if (answer) {
      state.step = 'guardian';
      await this.deps.client.sendButtons(from, MSG_FLOW.askGuardian, [
        { id: 'guardian:same', title: 'Es este número' },
      ]);
      return;
    }
    state.guardian = null;
    await this.goToDays(from, state);
  }

  private async onGuardian(
    from: string,
    state: FlowState,
    input: FlowInput,
    text: string,
  ): Promise<void> {
    const guardian =
      input.kind === 'choice' && input.id === 'guardian:same'
        ? { dialCode: state.dialCode, national: state.national }
        : input.kind === 'text'
          ? typedPhone(text)
          : null;
    if (!guardian) {
      await this.deps.client.sendButtons(from, MSG_FLOW.badPhone, [
        { id: 'guardian:same', title: 'Es este número' },
      ]);
      return;
    }
    state.guardian = guardian;
    await this.goToDays(from, state);
  }

  private async goToDays(from: string, state: FlowState, prefix?: string): Promise<void> {
    state.step = 'day';
    state.page = 0;
    await this.sendDays(from, state, prefix);
  }

  private async sendDays(from: string, state: FlowState, prefix?: string): Promise<void> {
    const from_ = addDays(todayInClinicTimeZone(), 1);
    const { days } = await this.deps.availability.listDays(from_, addDays(from_, DAYS_AHEAD - 1));
    if (days.length === 0) {
      this.flows.delete(from);
      await this.deps.client.sendText(from, MSG_FLOW.noDays);
      return;
    }
    const rows = days.map((day) => ({ id: `d:${day}`, title: dayLabel(day) }));
    await this.sendPage(from, state, rows, prefix ?? MSG_FLOW.pickDay, 'Ver días');
  }

  private async onDay(from: string, state: FlowState, input: FlowInput): Promise<void> {
    if (input.kind === 'choice' && input.id === MORE_ID) {
      state.page += 1;
      await this.sendDays(from, state);
      return;
    }
    const day =
      input.kind === 'choice' && /^d:\d{4}-\d{2}-\d{2}$/.test(input.id) ? input.id.slice(2) : '';
    if (!day) {
      await this.sendDays(from, state, MSG_FLOW.pickFromList);
      return;
    }
    state.day = day;
    state.step = 'time';
    state.page = 0;
    await this.sendTimes(from, state);
  }

  private async sendTimes(from: string, state: FlowState, prefix?: string): Promise<void> {
    const { slots } = await this.deps.availability.listSlots(state.day!);
    if (slots.length === 0) {
      await this.goToDays(from, state, MSG_FLOW.dayFull);
      return;
    }
    const rows = slots.map((slot) => ({ id: `s:${slot.startsAt}`, title: slot.startsLocal }));
    await this.sendPage(
      from,
      state,
      rows,
      prefix ?? `${MSG_FLOW.pickTime} (${dayLabel(state.day!)})`,
      'Ver horarios',
    );
  }

  private async onTime(from: string, state: FlowState, input: FlowInput): Promise<void> {
    if (input.kind === 'choice' && input.id === MORE_ID) {
      state.page += 1;
      await this.sendTimes(from, state);
      return;
    }
    if (input.kind === 'choice' && /^d:/.test(input.id)) {
      // Tocó un día de una lista anterior: se toma como cambio de día.
      await this.onDay(from, state, input);
      return;
    }
    const startsAt = input.kind === 'choice' && input.id.startsWith('s:') ? input.id.slice(2) : '';
    if (!startsAt) {
      await this.sendTimes(from, state, MSG_FLOW.pickFromList);
      return;
    }

    let booking: PublicBooking;
    try {
      booking = await this.deps.appointments.createWhatsappBooking(
        {
          treatmentId: state.treatmentId!,
          startsAt,
          patient: {
            givenNames: state.givenNames!,
            firstSurname: state.firstSurname!,
            secondSurname: state.secondSurname ?? null,
            phoneCountryCode: state.dialCode,
            phone: state.national,
            isMinor: state.isMinor === true,
            guardianPhoneCountryCode: state.guardian?.dialCode ?? null,
            guardianPhone: state.guardian?.national ?? null,
          },
        },
        {},
      );
    } catch (error) {
      await this.onBookingError(from, state, error);
      return;
    }

    state.step = 'receipt';
    state.bookingId = booking.id;
    state.doctorPhone = booking.whatsappPhone;
    await this.sendPayment(from, booking);
  }

  private async onBookingError(from: string, state: FlowState, error: unknown): Promise<void> {
    if (error instanceof HttpException && error.getStatus() < 500) {
      if (error.message === BOOKING_SLOT_UNAVAILABLE) {
        state.page = 0;
        await this.sendTimes(from, state, MSG_FLOW.slotTaken);
        return;
      }
      this.flows.delete(from);
      await this.deps.client.sendText(from, CLIENT_ERRORS[error.message] ?? error.message);
      return;
    }
    this.flows.delete(from);
    this.logger.warn(
      `No se pudo crear una reserva: ${error instanceof Error ? error.name : 'desconocido'}.`,
    );
    await this.deps.client.sendText(from, MSG_FLOW.failed);
  }

  private async sendPayment(from: string, booking: PublicBooking): Promise<void> {
    const minutes = Math.max(
      1,
      Math.round((new Date(booking.holdExpiresAt).getTime() - this.now()) / 60_000),
    );
    const summary =
      `✅ Te guardé *${booking.treatmentName}* el ${dayLabel(localDate(booking.startsAt))} ` +
      `a las ${localTime(booking.startsAt)}.\n\n` +
      `Tienes *${minutes} minutos* para pagar el anticipo de *${formatCentsAsBs(booking.depositCents)} Bs* ` +
      `con el QR y avisar que enviaste el comprobante. Si no, el horario se libera. ${DEPOSIT_NOT_REFUNDED}`;
    // Cada parte por separado: si una falla, las demás igual salen (la reserva ya existe).
    await this.attempt('resumen', () => this.deps.client.sendText(from, summary));
    const qrSent = await this.attempt('QR', async () => {
      const mediaId = await this.qrMediaId(booking.paymentQrRef);
      if (!mediaId) {
        return false;
      }
      await this.deps.client.sendImageById(from, mediaId, 'QR de pago del anticipo');
      return true;
    });
    if (qrSent !== true) {
      await this.attempt('aviso sin QR', () => this.deps.client.sendText(from, MSG_FLOW.noQr));
    }
    const doctor = waMeLink(booking.whatsappPhone, booking);
    if (!doctor) {
      // Sin WhatsApp de la doctora configurado: se pide el número de comprobante aquí.
      await this.attempt('enlace', () =>
        this.deps.client.sendLinkButton(
          from,
          MSG_FLOW.askReceipt,
          'Ver mi reserva',
          `${this.base()}/reserva/${booking.id}`,
        ),
      );
      return;
    }
    await this.attempt('botón de la doctora', () =>
      this.deps.client.sendLinkButton(
        from,
        MSG_FLOW.sendProofToDoctor,
        'Enviar comprobante',
        doctor,
      ),
    );
    await this.attempt('pregunta de envío', () => this.askProofSent(from));
  }

  private askProofSent(from: string): Promise<string> {
    return this.deps.client.sendButtons(from, MSG_FLOW.askProofSent, [
      { id: PROOF_SENT_ID, title: 'Ya lo envié' },
    ]);
  }

  /** Ejecuta un envío; si falla, registra solo el tipo de error y sigue. */
  private async attempt<T>(what: string, run: () => Promise<T>): Promise<T | undefined> {
    try {
      return await run();
    } catch (error) {
      this.logger.warn(
        `No se pudo enviar ${what} de la reserva: ${error instanceof Error ? error.name : 'desconocido'}.`,
      );
      return undefined;
    }
  }

  /**
   * Id de WhatsApp del QR de pago: el servidor descarga la imagen (de `PUBLIC_WEB_URL` o una URL
   * https) y la sube a WhatsApp, así sirve aunque Meta no pueda abrir la dirección (localhost).
   * Se guarda un día por referencia (Meta conserva el archivo 30 días). Solo PNG o JPEG, ≤ 5 MB.
   */
  private async qrMediaId(ref: string | null): Promise<string | null> {
    const url = this.qrUrl(ref);
    if (!url) {
      return null;
    }
    if (this.qrCache && this.qrCache.url === url && this.now() - this.qrCache.at < QR_CACHE_MS) {
      return this.qrCache.id;
    }
    const res = await (this.deps.fetch ?? fetch)(url, { signal: AbortSignal.timeout(15_000) });
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!res.ok || !QR_TYPES.has(type)) {
      throw new Error(`QR no disponible (HTTP ${res.status}).`);
    }
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.byteLength === 0 || data.byteLength > QR_MAX_BYTES) {
      throw new Error('QR vacío o de más de 5 MB.');
    }
    const id = await this.deps.client.uploadMedia(
      data,
      type,
      type === 'image/png' ? 'qr-pago.png' : 'qr-pago.jpg',
    );
    this.qrCache = { url, id, at: this.now() };
    return id;
  }

  private async onReceipt(
    from: string,
    state: FlowState,
    input: FlowInput,
    text: string,
  ): Promise<void> {
    let receipt: string;
    if (state.doctorPhone) {
      // La captura va al WhatsApp de la doctora; aquí solo se confirma que se envió.
      if (input.kind === 'media') {
        await this.deps.client.sendText(from, MSG_FLOW.proofNotHere);
        return;
      }
      const sent =
        (input.kind === 'choice' && input.id === PROOF_SENT_ID) ||
        (input.kind === 'text' && saysProofSent(text));
      if (!sent) {
        await this.askProofSent(from);
        return;
      }
      receipt = whatsappProofReference(state.bookingId!);
    } else {
      receipt = text.replace(/\s+/g, '');
      if (!RECEIPT_NUMBER_PATTERN.test(receipt)) {
        await this.deps.client.sendText(from, MSG_FLOW.badReceipt);
        return;
      }
    }
    try {
      await this.deps.appointments.submitPaymentProof(
        state.bookingId!,
        { receiptNumber: receipt },
        {},
      );
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        // Comprobante repetido: puede corregirlo. Vencida, ya enviada o cancelada: se termina.
        if (!/ya fue registrado/.test(error.message)) {
          this.flows.delete(from);
        }
        await this.deps.client.sendText(from, error.message);
        return;
      }
      this.logger.warn(
        `No se pudo registrar un comprobante: ${error instanceof Error ? error.name : 'desconocido'}.`,
      );
      await this.deps.client.sendText(from, MSG_FLOW.failed);
      return;
    }
    this.flows.delete(from);
    if (state.doctorPhone) {
      await this.deps.client.sendLinkButton(
        from,
        MSG_FLOW.proofReview,
        'Ver mi reserva',
        `${this.base()}/reserva/${state.bookingId}`,
      );
      return;
    }
    await this.deps.client.sendText(from, MSG_FLOW.receiptOk);
  }

  /** Lista con «Ver más»: 9 opciones y la fila «Ver más» cuando no entran todas. */
  private async sendPage(
    from: string,
    state: FlowState,
    rows: ListRow[],
    body: string,
    button: string,
  ): Promise<void> {
    const perPage = rows.length > LIST_ROWS_MAX ? LIST_ROWS_MAX - 1 : LIST_ROWS_MAX;
    const pages = Math.max(1, Math.ceil(rows.length / perPage));
    if (state.page >= pages) {
      state.page = 0;
    }
    const slice = rows.slice(state.page * perPage, state.page * perPage + perPage);
    if (rows.length > LIST_ROWS_MAX) {
      slice.push({ id: MORE_ID, title: 'Ver más', description: 'Más opciones' });
    }
    await this.deps.client.sendList(from, body, button, slice);
  }

  private qrUrl(ref: string | null): string | null {
    if (!ref) {
      return null;
    }
    if (/^https?:\/\//i.test(ref)) {
      return ref;
    }
    return ref.startsWith('/') ? `${this.base()}${ref}` : null;
  }

  private base(): string {
    return this.deps.publicWebUrl.replace(/\/$/, '');
  }
}

/** Enlace `wa.me` al WhatsApp de la doctora, con el mensaje ya escrito; null si no hay número. */
function waMeLink(phone: string | null, booking: PublicBooking): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!/^\d{7,15}$/.test(digits)) {
    return null;
  }
  const text =
    `Hola, envío el comprobante del anticipo de mi reserva: ${booking.treatmentName}, ` +
    `${dayLabel(localDate(booking.startsAt))} a las ${localTime(booking.startsAt)}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Número de WhatsApp (`59170000001`) → país de la lista + número nacional válido, o null. */
export function senderPhone(from: string): { dialCode: PhoneDialCode; national: string } | null {
  const digits = from.replace(/\D/g, '');
  const { dialCode, national } = parseE164(`+${digits}`);
  if (!digits.startsWith(dialCode) || !isValidNationalNumber(dialCode, national)) {
    return null;
  }
  return { dialCode, national };
}

/** Celular escrito por el paciente: 8 dígitos de Bolivia, o con `+`/código de país. */
export function typedPhone(text: string): { dialCode: PhoneDialCode; national: string } | null {
  const digits = text.replace(/\D/g, '');
  if (/^[0-9]{8}$/.test(digits) && !text.trim().startsWith('+')) {
    return { dialCode: '591', national: digits };
  }
  return digits.length >= 8 ? senderPhone(digits) : null;
}

/** «De la Roca Pérez» → primero «De la Roca», segundo «Pérez». Las partículas van con lo que sigue. */
export function splitSurnames(text: string): { first: string; second: string | null } | null {
  const words = collapse(text).split(' ').filter(Boolean);
  const groups: string[] = [];
  let pending: string[] = [];
  for (const word of words) {
    pending.push(word);
    if (!SURNAME_PARTICLES.has(word.toLowerCase())) {
      groups.push(pending.join(' '));
      pending = [];
    }
  }
  if (pending.length) {
    groups.push(pending.join(' '));
  }
  if (groups.length === 0) {
    return null;
  }
  return { first: groups[0]!, second: groups.length > 1 ? groups.slice(1).join(' ') : null };
}

function collapse(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/** `2026-12-24` → «jue 24 dic». */
export function dayLabel(date: string): string {
  const label = new Intl.DateTimeFormat('es-BO', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
  return label.replace(/\./g, '').replace(/,/g, '');
}

function localDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date(iso));
}

function localTime(iso: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: CLINIC_TIME_ZONE,
  }).format(new Date(iso));
}
