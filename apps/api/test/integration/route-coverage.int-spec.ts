import {
  EXPECTED_PUBLIC,
  collectRoutes,
  publicRoutesOf,
  restoreEnv,
  type Route,
} from './route-coverage.helpers';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';

/**
 * F7 · API5 (autorización a nivel de función): recorre TODOS los controladores registrados.
 * - Las rutas públicas deben ser exactamente las de la lista: una ruta pública nueva obliga a
 *   cambiar esta prueba a propósito (y a revisarla).
 * - Toda ruta no pública responde 401 sin sesión, con cualquier parámetro.
 */
describe('cobertura de autorización en todas las rutas (F7 · API5)', () => {
  let ctx: TestApp;
  let routes: Route[];

  beforeAll(async () => {
    Object.assign(process.env, {
      ASSISTANT_ENABLED: 'false',
      WHATSAPP_ENABLED: 'false',
      WHATSAPP_BOOKING_ENABLED: 'false',
    });
    ctx = await startTestApp();
    routes = collectRoutes(ctx);
  });

  afterAll(async () => {
    await ctx?.close();
    restoreEnv();
  });

  it('encuentra las rutas de la app (la prueba no está vacía)', () => {
    expect(routes.length).toBeGreaterThan(EXPECTED_PUBLIC.length + 10);
  });

  it('las rutas públicas son exactamente las esperadas', () => {
    expect(publicRoutesOf(routes)).toEqual([...EXPECTED_PUBLIC].sort());
  });

  it('toda ruta no pública responde 401 sin sesión', async () => {
    const uuid = '11111111-1111-4111-8111-111111111111';
    const failures: string[] = [];
    for (const route of routes.filter((r) => !r.isPublic)) {
      const url = route.path.replace(/:[A-Za-z]+/g, uuid);
      const method = route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const res = await ctx.http()[method](url).set('Origin', TEST_WEB_ORIGIN).send({});
      if (res.status !== 401) failures.push(`${route.method} ${route.path} → ${res.status}`);
    }
    expect(failures).toEqual([]);
  });
});
