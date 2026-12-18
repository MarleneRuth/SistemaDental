import { Logger } from '@nestjs/common';
import {
  todayInClinicTimeZone,
  type AssistantReply,
  type PublicTreatment,
} from '@sistema-dental/contracts';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';
import { TOOL } from '../../src/assistant/assistant.tools';
import { LLM_PROVIDER, LlmError, type LlmRequest } from '../../src/assistant/llm/llm-provider';
import {
  ScriptedLlmProvider,
  textResponse,
  toolResponse,
} from '../../src/assistant/llm/scripted.provider';

/** Variables del asistente que cambia esta prueba; se devuelven como estaban al terminar. */
const ASSISTANT_KEYS = [
  'ASSISTANT_ENABLED',
  'ASSISTANT_LLM_PROVIDER',
  'ASSISTANT_LLM_API_KEY',
  'ASSISTANT_RATE_PER_MINUTE',
  'ASSISTANT_RATE_PER_DAY',
] as const;
const savedEnv = Object.fromEntries(ASSISTANT_KEYS.map((k) => [k, process.env[k]]));
function restoreEnv(): void {
  for (const key of ASSISTANT_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
}

/**
 * Asistente con IA (V-34, PROPUESTA) contra PostgreSQL real, con el proveedor guionado: sin red y
 * sin costo. Datos inventados.
 */
describe('asistente con IA encendido (V-34, proveedor guionado)', () => {
  let ctx: TestApp;
  let cookie: string;
  let llm: ScriptedLlmProvider;
  let treatment: PublicTreatment;
  let date: string;
  let slots: string[];

  const MESSAGES = '/api/v1/assistant/messages';

  function addDays(days: number): string {
    const [y, m, d] = todayInClinicTimeZone().split('-').map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
  }

  const send = (body: object) =>
    ctx.http().post(MESSAGES).set('Origin', TEST_WEB_ORIGIN).send(body);

  const toolResults = (request: LlmRequest) =>
    request.messages
      .flatMap((m) => m.content)
      .flatMap((b) =>
        b.type === 'tool_result' ? [{ isError: b.isError, data: JSON.parse(b.content) }] : [],
      );

  beforeAll(async () => {
    process.env.ASSISTANT_ENABLED = 'true';
    process.env.ASSISTANT_LLM_PROVIDER = 'scripted';
    process.env.ASSISTANT_RATE_PER_MINUTE = '100';
    ctx = await startTestApp();
    cookie = await ctx.loginAsDentist();
    llm = ctx.app.get<ScriptedLlmProvider>(LLM_PROVIDER, { strict: false });
    const list = await ctx.http().get('/api/v1/treatments').expect(200);
    treatment = (list.body as PublicTreatment[])[0]!;
    date = addDays(3);
    await ctx
      .http()
      .post('/api/v1/admin/availability-intervals')
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ serviceDate: date, startsLocal: '08:00', endsLocal: '10:15' })
      .expect(201);
    const res = await ctx.http().get(`/api/v1/availability/slots?date=${date}`).expect(200);
    slots = (res.body as { slots: { startsAt: string }[] }).slots.map((s) => s.startsAt);
  });

  afterAll(async () => {
    await ctx.close();
    restoreEnv();
  });

  beforeEach(() => llm.reset());

  it('GET /assistant informa que está encendido, sin caché', async () => {
    const res = await ctx.http().get('/api/v1/assistant').expect(200);
    expect(res.body).toMatchObject({ enabled: true, maxMessageChars: 500 });
    expect(res.body.notice).toMatch(/IA/);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('el POST exige un Origin permitido', async () => {
    await ctx.http().post(MESSAGES).send({ text: 'hola' }).expect(403);
    await ctx
      .http()
      .post(MESSAGES)
      .set('Origin', 'https://otro.example')
      .send({ text: 'hola' })
      .expect(403);
  });

  it.each([
    [{ text: '' }],
    [{ text: '   ' }],
    [{ text: 'a'.repeat(501) }],
    [{ text: 'hola', sessionId: 'no-es-uuid' }],
    [{ text: 'hola', role: 'system' }],
    [{}],
  ])('valida el cuerpo con el formato de error de la API: %p', async (body) => {
    const res = await send(body).expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(res.body.requestId).toBeDefined();
    expect(llm.requests).toHaveLength(0);
  });

  it('una urgencia responde por reglas y nunca llega al modelo', async () => {
    const res = await send({
      text: 'Tengo una emergencia, se me rompió un diente y sangra',
    }).expect(200);
    expect((res.body as AssistantReply).mode).toBe('rules');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(llm.requests).toHaveLength(0);
  });

  it('con datos reales arma la tarjeta con el enlace de reserva preseleccionado', async () => {
    llm.enqueue(
      toolResponse([{ name: TOOL.treatments, input: {} }]),
      toolResponse([{ name: TOOL.days, input: {} }]),
      toolResponse([{ name: TOOL.slots, input: { fecha: date } }]),
      toolResponse([
        { name: TOOL.showSlot, input: { tratamientoId: treatment.id, inicio: slots[0] } },
      ]),
      textResponse('Te dejo el primer horario libre.'),
    );
    const res = await send({ text: 'Quiero una cita lo antes posible' }).expect(200);
    const body = res.body as AssistantReply;
    expect(body.mode).toBe('rules'); // 4 rondas como máximo: la quinta no llega
    llm.reset();

    llm.enqueue(
      toolResponse([{ name: TOOL.slots, input: { fecha: date } }]),
      toolResponse([
        { name: TOOL.showSlot, input: { tratamientoId: treatment.id, inicio: slots[0] } },
      ]),
      textResponse('Te dejo el primer horario libre.'),
    );
    const ok = (await send({ text: 'Quiero una cita lo antes posible' }).expect(200))
      .body as AssistantReply;
    expect(ok.mode).toBe('ai');
    expect(ok.text).toBe('Te dejo el primer horario libre.');
    expect(ok.cards).toHaveLength(1);
    expect(ok.cards[0]!.title).toBe(treatment.name);
    expect(ok.cards[0]!.actions[0]!.href).toBe(
      `/reservar?tratamiento=${treatment.id}&inicio=${encodeURIComponent(slots[0]!)}`,
    );
    const [slotsResult] = toolResults(llm.requests[1]!);
    expect(slotsResult!.data.horarios.map((h: { inicio: string }) => h.inicio)).toEqual(slots);
  });

  it('tratamiento inactivo u horario ocupado: el servidor no arma la tarjeta', async () => {
    // Ocupa la segunda franja con una reserva real (por_pagar con reserva vigente).
    await ctx
      .http()
      .post('/api/v1/appointments')
      .set('Origin', TEST_WEB_ORIGIN)
      .send({
        treatmentId: treatment.id,
        startsAt: slots[1],
        patient: {
          kind: 'new',
          givenNames: 'Paciente',
          firstSurname: 'Asistente',
          ci: '4999001',
          phoneCountryCode: '591',
          phone: '71999001',
          email: 'asistente@ejemplo.test',
          birthDate: '1990-05-20',
        },
      })
      .expect(201);
    const other = (await ctx.http().get('/api/v1/treatments').expect(200))
      .body[1] as PublicTreatment;
    await ctx
      .http()
      .patch(`/api/v1/admin/treatments/${other.id}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ active: false })
      .expect(200);

    llm.enqueue(
      toolResponse([
        { name: TOOL.showSlot, input: { tratamientoId: treatment.id, inicio: slots[1] } },
        { name: TOOL.showSlot, input: { tratamientoId: other.id, inicio: slots[2] } },
      ]),
      textResponse('Esos horarios ya no están disponibles.'),
    );
    const res = (await send({ text: 'reservar' }).expect(200)).body as AssistantReply;
    expect(res.cards).toHaveLength(0);
    const [taken, inactive] = toolResults(llm.requests[1]!);
    expect(taken!.isError).toBe(true);
    expect(taken!.data.error).toMatch(/ya no está libre/);
    expect(inactive!.isError).toBe(true);
    expect(inactive!.data.error).toMatch(/no está disponible/);

    await ctx
      .http()
      .patch(`/api/v1/admin/treatments/${other.id}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ active: true })
      .expect(200);
  });

  it('si el proveedor falla, responde el chat por reglas (200)', async () => {
    llm.enqueue(new LlmError('unavailable', 'caído', 503));
    const res = (await send({ text: '¿Cuánto cuesta la consulta?' }).expect(200))
      .body as AssistantReply;
    expect(res.mode).toBe('rules');
    expect(res.text).toMatch(/Bs/);
  });

  it('oculta los datos personales y no los escribe en el log', async () => {
    const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
    try {
      llm.enqueue(textResponse('Por favor no compartas datos personales aquí.'));
      await send({
        text: 'Soy Ana, mi correo ana.prueba@ejemplo.test y mi celular 71234567',
      }).expect(200);
      llm.enqueue(new LlmError('rate_limit', 'x', 429));
      await send({ text: 'mi CI es 7654321 LP' }).expect(200);
      const payload = JSON.stringify(llm.requests.map((r) => r.messages));
      expect(payload).not.toContain('ana.prueba@ejemplo.test');
      expect(payload).not.toContain('71234567');
      const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
      for (const secret of ['ana.prueba@ejemplo.test', '71234567', '7654321', 'Soy Ana']) {
        expect(logged).not.toContain(secret);
      }
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });

  it('la reserva y el pago siguen por el flujo de siempre (sin rutas nuevas de escritura)', async () => {
    await ctx.http().post('/api/v1/assistant/book').set('Origin', TEST_WEB_ORIGIN).expect(404);
    await ctx
      .http()
      .post('/api/v1/assistant/actions/x/confirm')
      .set('Origin', TEST_WEB_ORIGIN)
      .expect(404);
  });
});
