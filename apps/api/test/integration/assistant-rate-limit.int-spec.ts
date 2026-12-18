import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';
import { LLM_PROVIDER } from '../../src/assistant/llm/llm-provider';
import { ScriptedLlmProvider } from '../../src/assistant/llm/scripted.provider';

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

/** Límite por IP del asistente (V-34): 429 con el formato de error de la API. */
describe('asistente con IA: límite por IP (V-34)', () => {
  let ctx: TestApp;
  let llm: ScriptedLlmProvider;

  beforeAll(async () => {
    process.env.ASSISTANT_ENABLED = 'true';
    process.env.ASSISTANT_LLM_PROVIDER = 'scripted';
    process.env.ASSISTANT_RATE_PER_MINUTE = '3';
    process.env.ASSISTANT_RATE_PER_DAY = '50';
    ctx = await startTestApp();
    llm = ctx.app.get<ScriptedLlmProvider>(LLM_PROVIDER, { strict: false });
  });

  afterAll(async () => {
    await ctx.close();
    restoreEnv();
  });

  it('el cuarto mensaje en un minuto → 429 y no llega al modelo', async () => {
    const send = () =>
      ctx
        .http()
        .post('/api/v1/assistant/messages')
        .set('Origin', TEST_WEB_ORIGIN)
        .send({ text: 'hola' });
    for (let i = 0; i < 3; i++) {
      await send().expect(200);
    }
    const before = llm.requests.length;
    const res = await send().expect(429);
    expect(res.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests' });
    expect(res.body.message).toMatch(/minuto/);
    expect(llm.requests.length).toBe(before);
  });
});
