import { envValidationSchema } from './env.validation';

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  WEB_ORIGINS: 'http://localhost:3000',
};

function validate(env: Record<string, string>) {
  return envValidationSchema.validate(env, { allowUnknown: true });
}

describe('validación de variables de entorno', () => {
  it('acepta la configuración mínima de desarrollo', () => {
    expect(validate(base).error).toBeUndefined();
  });

  it('en desarrollo acepta AUDIT_IP_SALT vacía', () => {
    expect(validate({ ...base, AUDIT_IP_SALT: '' }).error).toBeUndefined();
  });

  it('en producción exige AUDIT_IP_SALT de al menos 32 caracteres', () => {
    const prod = { ...base, NODE_ENV: 'production' };
    expect(validate(prod).error).toBeDefined();
    expect(validate({ ...prod, AUDIT_IP_SALT: 'corta' }).error).toBeDefined();
    expect(validate({ ...prod, AUDIT_IP_SALT: 'x'.repeat(32) }).error).toBeUndefined();
  });

  it('exige WEB_ORIGINS con http(s) y rechaza valores inválidos', () => {
    expect(validate({ DATABASE_URL: base.DATABASE_URL }).error).toBeDefined();
    expect(validate({ ...base, WEB_ORIGINS: 'localhost:3000' }).error).toBeDefined();
    expect(
      validate({ ...base, WEB_ORIGINS: 'http://localhost:3000, https://ejemplo.bo' }).error,
    ).toBeUndefined();
  });

  it('TRUST_PROXY y COOKIE_SECURE aceptan true/false', () => {
    expect(
      validate({ ...base, TRUST_PROXY: 'false', COOKIE_SECURE: 'true' }).error,
    ).toBeUndefined();
    expect(validate({ ...base, TRUST_PROXY: 'quizas' }).error).toBeDefined();
  });

  describe('bot de WhatsApp (V-35)', () => {
    const whatsapp = {
      ASSISTANT_ENABLED: 'true',
      WHATSAPP_ENABLED: 'true',
      WHATSAPP_PHONE_NUMBER_ID: '1234567890',
      WHATSAPP_ACCESS_TOKEN: 'token-de-acceso-de-prueba-123',
      WHATSAPP_APP_SECRET: 'secreto-de-la-app-de-prueba',
      WHATSAPP_VERIFY_TOKEN: 'verify-token-de-prueba',
      PUBLIC_WEB_URL: 'https://consultorio.example',
    };

    it('apagado no pide nada, ni siquiera con los datos vacíos', () => {
      expect(validate(base).error).toBeUndefined();
      expect(
        validate({ ...base, WHATSAPP_ACCESS_TOKEN: '', WHATSAPP_APP_SECRET: '' }).error,
      ).toBeUndefined();
    });

    it('encendido exige cada dato de Meta y la URL pública del portal', () => {
      expect(validate({ ...base, ...whatsapp }).error).toBeUndefined();
      for (const key of [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_APP_SECRET',
        'WHATSAPP_VERIFY_TOKEN',
        'PUBLIC_WEB_URL',
      ] as const) {
        expect(validate({ ...base, ...whatsapp, [key]: '' }).error).toBeDefined();
      }
      expect(validate({ ...base, ...whatsapp, PUBLIC_WEB_URL: 'consultorio' }).error).toBeDefined();
      expect(
        validate({ ...base, ...whatsapp, WHATSAPP_VERIFY_TOKEN: 'corto' }).error,
      ).toBeDefined();
    });

    it('no se puede encender sin el asistente', () => {
      const res = validate({ ...base, ...whatsapp, ASSISTANT_ENABLED: 'false' });
      expect(res.error?.message).toContain('ASSISTANT_ENABLED=true');
    });

    it('reservar por WhatsApp (V-36): apagado por defecto y solo con el bot encendido', () => {
      expect(validate({ ...base, ...whatsapp }).value.WHATSAPP_BOOKING_ENABLED).toBe(false);
      expect(
        validate({ ...base, ...whatsapp, WHATSAPP_BOOKING_ENABLED: 'true' }).error,
      ).toBeUndefined();
      const res = validate({ ...base, WHATSAPP_BOOKING_ENABLED: 'true' });
      expect(res.error?.message).toContain('WHATSAPP_ENABLED=true');
    });

    it('ASSISTANT_LLM_WORKSPACE_ID es opcional y sin espacios', () => {
      expect(
        validate({ ...base, ASSISTANT_LLM_WORKSPACE_ID: 'wrkspc_01AbC' }).error,
      ).toBeUndefined();
      expect(validate({ ...base, ASSISTANT_LLM_WORKSPACE_ID: 'con espacio' }).error).toBeDefined();
    });
  });
});
