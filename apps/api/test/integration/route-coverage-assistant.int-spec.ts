import {
  EXPECTED_PUBLIC,
  EXPECTED_PUBLIC_WITH_ASSISTANT,
  collectRoutes,
  publicRoutesOf,
  restoreEnv,
} from './route-coverage.helpers';
import { startTestApp, type TestApp } from './helpers';

/**
 * Igual que `route-coverage.int-spec.ts`, con el asistente y el bot encendidos: en archivo
 * propio porque los módulos opcionales se deciden al cargar la app (una vez por archivo).
 */
describe('cobertura de autorización con el asistente y el bot encendidos (V-34/V-35)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    Object.assign(process.env, {
      ASSISTANT_ENABLED: 'true',
      ASSISTANT_LLM_PROVIDER: 'scripted',
      WHATSAPP_ENABLED: 'true',
      WHATSAPP_BOOKING_ENABLED: 'false',
      WHATSAPP_PHONE_NUMBER_ID: '1234567890',
      WHATSAPP_ACCESS_TOKEN: 'token-de-acceso-de-prueba-123',
      WHATSAPP_APP_SECRET: 'secreto-de-la-app-de-prueba',
      WHATSAPP_VERIFY_TOKEN: 'verify-token-de-prueba',
      PUBLIC_WEB_URL: 'https://consultorio.example',
    });
    ctx = await startTestApp([], { rawBody: true });
  });

  afterAll(async () => {
    await ctx?.close();
    restoreEnv();
  });

  it('solo suma las rutas públicas del asistente y del webhook', () => {
    expect(publicRoutesOf(collectRoutes(ctx))).toEqual(
      [...EXPECTED_PUBLIC, ...EXPECTED_PUBLIC_WITH_ASSISTANT].sort(),
    );
  });
});
