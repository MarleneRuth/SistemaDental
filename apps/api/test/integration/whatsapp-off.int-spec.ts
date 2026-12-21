import { startTestApp, type TestApp } from './helpers';
import { sign } from '../../src/assistant/whatsapp/whatsapp.signature';

/** Variables que cambia esta prueba; se devuelven como estaban al terminar. */
const KEYS = [
  'ASSISTANT_ENABLED',
  'ASSISTANT_LLM_PROVIDER',
  'WHATSAPP_ENABLED',
  'WHATSAPP_BOOKING_ENABLED',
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

/**
 * Bot de WhatsApp apagado (V-35), aunque el asistente esté encendido: el webhook no existe (404)
 * y no se pide ningún dato de Meta.
 */
describe('bot de WhatsApp apagado (V-35)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    process.env.ASSISTANT_ENABLED = 'true';
    process.env.ASSISTANT_LLM_PROVIDER = 'scripted';
    process.env.WHATSAPP_ENABLED = 'false';
    process.env.WHATSAPP_BOOKING_ENABLED = 'false';
    ctx = await startTestApp([], { rawBody: true });
  });

  afterAll(async () => {
    await ctx.close();
    restoreEnv();
  });

  it('GET y POST del webhook → 404, incluso con una firma bien formada', async () => {
    await ctx
      .http()
      .get('/api/v1/whatsapp/webhook')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'x', 'hub.challenge': 'abc' })
      .expect(404);
    const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
    const res = await ctx
      .http()
      .post('/api/v1/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sign(raw, 'cualquier-secreto'))
      .send(raw)
      .expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found' });
  });

  it('el asistente del chat web sigue funcionando', async () => {
    await ctx.http().get('/api/v1/assistant').expect(200);
  });
});
