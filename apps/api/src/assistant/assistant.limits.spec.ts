import { envValidationSchema } from '../config/env.validation';
import { isAssistantEnabled } from '../config/feature-flags';
import { DailyTokenBudget, SessionStore } from './assistant.sessions';
import { RateLimiter } from './rate-limit';

describe('RateLimiter (por IP)', () => {
  it('limita por minuto y se libera al minuto siguiente', () => {
    let now = Date.parse('2026-12-16T15:00:00Z');
    const limiter = new RateLimiter({ perMinute: 2, perDay: 100 }, () => now);
    expect(limiter.hit('ip-a')).toBeNull();
    expect(limiter.hit('ip-a')).toBeNull();
    expect(limiter.hit('ip-a')).toBe('minute');
    expect(limiter.hit('ip-b')).toBeNull();
    now += 60_000;
    expect(limiter.hit('ip-a')).toBeNull();
  });

  it('limita por día de La Paz y se libera al día siguiente', () => {
    let now = Date.parse('2026-12-16T15:00:00Z');
    const limiter = new RateLimiter({ perMinute: 100, perDay: 2 }, () => now);
    limiter.hit('ip');
    limiter.hit('ip');
    now += 2 * 60_000;
    expect(limiter.hit('ip')).toBe('day');
    // 04:00 UTC = medianoche en La Paz.
    now = Date.parse('2026-12-17T04:00:01Z');
    expect(limiter.hit('ip')).toBeNull();
  });
});

describe('SessionStore', () => {
  it('vence por inactividad y expulsa la menos reciente al llegar al tope', () => {
    let now = 0;
    const store = new SessionStore({ ttlMs: 1000, maxSessions: 2 }, () => now);
    const a = store.create();
    now = 10;
    const b = store.create();
    now = 20;
    store.find(a.id);
    const c = store.create();
    expect(store.find(b.id)).toBeNull();
    expect(store.find(a.id)).not.toBeNull();
    now = 5000;
    expect(store.find(c.id)).toBeNull();
  });
});

describe('DailyTokenBudget', () => {
  it('se agota y se reinicia al día siguiente de La Paz', () => {
    let now = Date.parse('2026-12-16T15:00:00Z');
    const budget = new DailyTokenBudget(100, () => now);
    budget.add(120);
    expect(budget.exhausted()).toBe(true);
    now = Date.parse('2026-12-17T05:00:00Z');
    expect(budget.exhausted()).toBe(false);
  });
});

describe('configuración del asistente', () => {
  const base = {
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
    WEB_ORIGINS: 'http://localhost:3000',
  };
  const validate = (env: Record<string, string>) =>
    envValidationSchema.validate(env, { allowUnknown: true });

  it('apagado por defecto y sin clave', () => {
    const { error, value } = validate(base);
    expect(error).toBeUndefined();
    expect(value.ASSISTANT_ENABLED).toBe(false);
    expect(value.ASSISTANT_LLM_MODEL).toBe('claude-haiku-5-5');
    expect(isAssistantEnabled({})).toBe(false);
    expect(isAssistantEnabled({ ASSISTANT_ENABLED: 'false' })).toBe(false);
    expect(isAssistantEnabled({ ASSISTANT_ENABLED: 'yes' })).toBe(false);
    expect(isAssistantEnabled({ ASSISTANT_ENABLED: 'true' })).toBe(true);
  });

  it('en producción: sin proveedor guionado y con clave obligatoria si está encendido', () => {
    const prod = { ...base, NODE_ENV: 'production', AUDIT_IP_SALT: 'x'.repeat(32) };
    expect(validate(prod).error).toBeUndefined();
    expect(
      validate({ ...prod, ASSISTANT_ENABLED: 'true', ASSISTANT_LLM_PROVIDER: 'scripted' }).error,
    ).toBeDefined();
    expect(validate({ ...prod, ASSISTANT_ENABLED: 'true' }).error).toBeDefined();
    expect(
      validate({ ...prod, ASSISTANT_ENABLED: 'true', ASSISTANT_LLM_API_KEY: 'k'.repeat(40) }).error,
    ).toBeUndefined();
  });

  it('en desarrollo acepta el proveedor guionado sin clave', () => {
    expect(
      validate({ ...base, ASSISTANT_ENABLED: 'true', ASSISTANT_LLM_PROVIDER: 'scripted' }).error,
    ).toBeUndefined();
  });

  it('rechaza límites fuera de rango', () => {
    expect(validate({ ...base, ASSISTANT_RATE_PER_MINUTE: '0' }).error).toBeDefined();
    expect(validate({ ...base, ASSISTANT_MAX_OUTPUT_TOKENS: '100000' }).error).toBeDefined();
  });
});
