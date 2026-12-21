import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';

/** Variables del asistente que cambia esta prueba; se devuelven como estaban al terminar. */
const ASSISTANT_KEYS = [
  'ASSISTANT_ENABLED',
  'ASSISTANT_LLM_PROVIDER',
  'ASSISTANT_LLM_API_KEY',
  'ASSISTANT_RATE_PER_MINUTE',
  'ASSISTANT_RATE_PER_DAY',
  // El bot de WhatsApp necesita el asistente: si el .env local lo tiene encendido, se apaga aquí.
  'WHATSAPP_ENABLED',
  'WHATSAPP_BOOKING_ENABLED',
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

/** Asistente con IA apagado (V-34): sus rutas no existen y el resto de la API sigue igual. */
describe('asistente con IA apagado (V-34)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    process.env.ASSISTANT_ENABLED = 'false';
    process.env.WHATSAPP_ENABLED = 'false';
    process.env.WHATSAPP_BOOKING_ENABLED = 'false';
    delete process.env.ASSISTANT_LLM_API_KEY;
    ctx = await startTestApp();
  });

  afterAll(async () => {
    await ctx.close();
    restoreEnv();
  });

  it('GET /assistant → 404', async () => {
    const res = await ctx.http().get('/api/v1/assistant').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found' });
  });

  it('POST /assistant/messages → 404, sin pedir clave del proveedor', async () => {
    await ctx
      .http()
      .post('/api/v1/assistant/messages')
      .set('Origin', TEST_WEB_ORIGIN)
      .send({ text: 'hola' })
      .expect(404);
  });

  it('el portal sigue igual', async () => {
    await ctx.http().get('/api/v1/treatments').expect(200);
    await ctx.http().get('/api/v1/clinic').expect(200);
  });
});
