import { startFakeMeta } from './fake-meta';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';
import { WhatsappService } from '../../src/assistant/whatsapp/whatsapp.service';
import { sign } from '../../src/assistant/whatsapp/whatsapp.signature';

/** Variables que cambia esta prueba; se devuelven como estaban al terminar. */
const KEYS = [
  'ASSISTANT_ENABLED',
  'ASSISTANT_LLM_PROVIDER',
  'WHATSAPP_ENABLED',
  // Fase 1: sin reservas en el chat, aunque el .env local las tenga encendidas.
  'WHATSAPP_BOOKING_ENABLED',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_GRAPH_BASE_URL',
  'WHATSAPP_GRAPH_VERSION',
  'PUBLIC_WEB_URL',
] as const;
const savedEnv = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
function restoreEnv(): void {
  for (const key of KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
}

const PHONE_ID = '1234567890';
const APP_SECRET = 'secreto-de-la-app-de-prueba';
const VERIFY_TOKEN = 'verify-token-de-prueba';
const ACCESS_TOKEN = 'token-de-acceso-de-prueba-123';
const PUBLIC_WEB = 'https://consultorio.example';
const PATIENT = '59170000001';
const WEBHOOK = '/api/v1/whatsapp/webhook';

let counter = 0;
function incoming(text: string, phoneNumberId = PHONE_ID) {
  counter += 1;
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '15550000000', phone_number_id: phoneNumberId },
              contacts: [{ profile: { name: 'Paciente de prueba' }, wa_id: PATIENT }],
              messages: [
                {
                  from: PATIENT,
                  id: `wamid.entrante.${counter}`,
                  timestamp: '1765900000',
                  type: 'text',
                  text: { body: text },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

/**
 * Bot de WhatsApp (V-35, PROPUESTA) contra PostgreSQL real, con el asistente guionado (sin red ni
 * costo) y un servidor falso de Meta. Datos inventados.
 */
describe('bot de WhatsApp encendido (V-35)', () => {
  let ctx: TestApp;
  let meta: Awaited<ReturnType<typeof startFakeMeta>>;
  let whatsapp: WhatsappService;

  const post = (payload: object, signature?: string) => {
    const raw = JSON.stringify(payload);
    const req = ctx.http().post(WEBHOOK).set('Content-Type', 'application/json');
    return (signature === undefined ? req : req.set('X-Hub-Signature-256', signature)).send(raw);
  };
  const signed = (payload: object) => post(payload, sign(JSON.stringify(payload), APP_SECRET));
  const sentMessages = () => meta.calls.filter((c) => c.body.to === PATIENT);

  beforeAll(async () => {
    meta = await startFakeMeta();
    Object.assign(process.env, {
      ASSISTANT_ENABLED: 'true',
      ASSISTANT_LLM_PROVIDER: 'scripted',
      WHATSAPP_ENABLED: 'true',
      WHATSAPP_BOOKING_ENABLED: 'false',
      WHATSAPP_PHONE_NUMBER_ID: PHONE_ID,
      WHATSAPP_ACCESS_TOKEN: ACCESS_TOKEN,
      WHATSAPP_APP_SECRET: APP_SECRET,
      WHATSAPP_VERIFY_TOKEN: VERIFY_TOKEN,
      WHATSAPP_GRAPH_BASE_URL: meta.url,
      WHATSAPP_GRAPH_VERSION: 'v25.0',
      PUBLIC_WEB_URL: PUBLIC_WEB,
    });
    ctx = await startTestApp([], { rawBody: true });
    whatsapp = ctx.app.get(WhatsappService, { strict: false });
  });

  afterAll(async () => {
    await ctx?.close();
    await new Promise<void>((resolve) => meta.server.close(() => resolve()));
    restoreEnv();
  });

  beforeEach(() => {
    meta.calls.length = 0;
  });

  it('verificación de Meta: devuelve el challenge solo con el verify token correcto', async () => {
    const ok = await ctx
      .http()
      .get(WEBHOOK)
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': VERIFY_TOKEN,
        'hub.challenge': 'abc123',
      })
      .expect(200);
    expect(ok.text).toBe('abc123');
    expect(ok.headers['cache-control']).toContain('no-store');
    await ctx
      .http()
      .get(WEBHOOK)
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'otro', 'hub.challenge': 'abc123' })
      .expect(403);
    await ctx
      .http()
      .get(WEBHOOK)
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': VERIFY_TOKEN,
        'hub.challenge': '<script>',
      })
      .expect(403);
  });

  it('sin firma o con firma inválida responde 401 y no llama al asistente ni a Meta', async () => {
    const payload = incoming('hola');
    const none = await post(payload).expect(401);
    expect(none.body).toMatchObject({ statusCode: 401, requestId: expect.any(String) });
    await post(payload, sign(JSON.stringify(payload), 'otro-secreto-de-app')).expect(401);
    await post(payload, sign(`${JSON.stringify(payload)} `, APP_SECRET)).expect(401);
    await whatsapp.idle();
    expect(meta.calls).toHaveLength(0);
  });

  it('con firma válida (y sin Origin) responde 200 y contesta por la Graph API con el token', async () => {
    await signed(incoming('¿Qué tratamientos tienen?')).expect(200, { received: true });
    await whatsapp.idle();
    const sent = sentMessages();
    expect(sent.length).toBeGreaterThanOrEqual(1);
    expect(sent.every((c) => c.path === `/v25.0/${PHONE_ID}/messages`)).toBe(true);
    expect(sent.every((c) => c.auth === `Bearer ${ACCESS_TOKEN}`)).toBe(true);
    // Varios tratamientos: UN mensaje con la lista numerada y «Ver opciones».
    const menu = sent[0]!.body as {
      type: string;
      interactive: {
        type: string;
        body: { text: string };
        action: { sections: [{ rows: Array<{ id: string; title: string }> }] };
      };
    };
    expect(menu).toMatchObject({ type: 'interactive', interactive: { type: 'list' } });
    expect(menu.interactive.body.text).toMatch(/^Modo de prueba/);
    expect(menu.interactive.body.text).toMatch(/\n1\. /);
    const rows = menu.interactive.action.sections[0].rows;
    expect(rows[0]).toMatchObject({ id: 'card:0', title: expect.stringMatching(/^1\. /) });

    // Al escribir el número, llega solo esa tarjeta con su botón al portal.
    meta.calls.length = 0;
    await signed(incoming('1')).expect(200);
    await whatsapp.idle();
    const [card] = sentMessages();
    const url = (card!.body.interactive as { action: { parameters: { url: string } } }).action
      .parameters.url;
    expect(url).toMatch(new RegExp(`^${PUBLIC_WEB}/reservar\\?tratamiento=[0-9a-f-]{36}$`));
    // Y marca el mensaje como leído.
    expect(meta.calls.some((c) => c.body.status === 'read')).toBe(true);
  });

  it('una urgencia se responde por reglas, igual que en la web', async () => {
    await signed(incoming('Tengo una urgencia, me sangra mucho la encía')).expect(200);
    await whatsapp.idle();
    const text = String((sentMessages()[0]!.body.text as { body: string }).body);
    expect(text).toContain('emergencias');
    expect(text).not.toMatch(/^Modo de prueba/);
  });

  it('el mismo mensaje dos veces (reintento de Meta) se contesta una sola vez', async () => {
    const payload = incoming('¿Dónde quedan?');
    await signed(payload).expect(200);
    await signed(payload).expect(200);
    await whatsapp.idle();
    expect(sentMessages().filter((c) => c.body.type === 'text')).toHaveLength(1);
  });

  it('ignora mensajes para otro número del negocio', async () => {
    await signed(incoming('hola', '999999999')).expect(200);
    await whatsapp.idle();
    expect(meta.calls).toHaveLength(0);
  });

  it('las demás rutas siguen exigiendo Origin (la excepción es solo el webhook)', async () => {
    await ctx.http().post('/api/v1/assistant/messages').send({ text: 'hola' }).expect(403);
    await ctx
      .http()
      .post('/api/v1/assistant/messages')
      .set('Origin', TEST_WEB_ORIGIN)
      .send({ text: 'hola' })
      .expect(200);
  });
});
