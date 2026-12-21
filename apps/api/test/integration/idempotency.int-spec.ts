import { todayInClinicTimeZone } from '@sistema-dental/contracts';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';

/** Idempotencia de la reserva pública (F5/F7 · API6). Datos inventados. */
describe('idempotencia de POST /appointments (PostgreSQL real)', () => {
  let ctx: TestApp;
  let cookie: string;
  let treatmentId: string;
  let seq = 0;

  function addDays(days: number): string {
    const [y, m, d] = todayInClinicTimeZone().split('-').map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
  }
  const at = (date: string, hhmm: string) =>
    `${date}T${String(Number(hhmm.slice(0, 2)) + 4).padStart(2, '0')}:${hhmm.slice(3)}:00.000Z`;

  function body(startsAt: string) {
    seq += 1;
    return {
      treatmentId,
      startsAt,
      patient: {
        kind: 'new',
        givenNames: 'Idem',
        firstSurname: `Potente ${String.fromCharCode(97 + (seq % 26))}${seq}`,
        ci: String(6000000 + seq),
        phoneCountryCode: '591',
        phone: `7300${String(seq).padStart(4, '0')}`,
        email: `i${seq}@ejemplo.test`,
        birthDate: '1990-05-20',
      },
    };
  }

  const post = (payload: object, key?: string) => {
    const req = ctx.http().post('/api/v1/appointments').set('Origin', TEST_WEB_ORIGIN);
    return (key === undefined ? req : req.set('Idempotency-Key', key)).send(payload);
  };

  const appointmentsAt = async (startsAt: string) =>
    Number(
      (
        await ctx.db.query('SELECT count(*) AS n FROM appointment WHERE starts_at = $1', [startsAt])
      )[0].n,
    );

  async function interval(date: string) {
    await ctx
      .http()
      .post('/api/v1/admin/availability-intervals')
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ serviceDate: date, startsLocal: '08:00', endsLocal: '12:00' })
      .expect(201);
  }

  beforeAll(async () => {
    ctx = await startTestApp();
    cookie = await ctx.loginAsDentist();
    const [t] = await ctx.db.query('SELECT id FROM treatment WHERE active = true LIMIT 1');
    treatmentId = t.id;
    for (let i = 2; i <= 4; i += 1) await interval(addDays(i));
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('la misma clave y el mismo cuerpo devuelven la misma reserva sin crear otra', async () => {
    const payload = body(at(addDays(2), '08:00'));
    const first = await post(payload, 'clave-reintento-0001').expect(201);
    const again = await post(payload, 'clave-reintento-0001').expect(201);
    expect(again.body).toEqual(first.body);
    expect(await appointmentsAt(payload.startsAt)).toBe(1);
  });

  it('la misma clave con otro cuerpo da 409', async () => {
    await post(body(at(addDays(2), '08:45')), 'clave-otro-cuerpo-01').expect(201);
    const res = await post(body(at(addDays(2), '09:30')), 'clave-otro-cuerpo-01').expect(409);
    expect(res.body.message).toContain('otra solicitud');
  });

  it('una clave mal formada da 400; sin clave la reserva funciona igual', async () => {
    await post(body(at(addDays(2), '10:15')), 'corta').expect(400);
    await post(body(at(addDays(2), '10:15'))).expect(201);
  });

  it('si la reserva falla, la clave se libera y el reintento funciona', async () => {
    const day = addDays(5); // todavía sin horario: la franja no se ofrece → 409
    const payload = body(at(day, '08:00'));
    await post(payload, 'clave-tras-fallo-001').expect(409);
    await interval(day);
    await post(payload, 'clave-tras-fallo-001').expect(201);
    const [row] = await ctx.db.query(
      `SELECT status_code, response->>'id' AS id FROM idempotency_key WHERE key = $1`,
      ['clave-tras-fallo-001'],
    );
    expect(row.status_code).toBe(201);
    expect(row.id).toEqual(expect.any(String));
  });

  it('5 envíos simultáneos con la misma clave crean UNA sola reserva', async () => {
    const payload = body(at(addDays(3), '08:00'));
    const results = await Promise.all(
      Array.from({ length: 5 }, () => post(payload, 'clave-doble-click-01')),
    );
    const ok = results.filter((r) => r.status === 201);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    expect(new Set(ok.map((r) => r.body.id)).size).toBe(1);
    expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect(await appointmentsAt(payload.startsAt)).toBe(1);
  });

  it('la respuesta guardada no contiene datos del paciente; las claves vencidas se borran', async () => {
    const dump = JSON.stringify(await ctx.db.query('SELECT * FROM idempotency_key'));
    expect(dump).not.toMatch(/Potente|7300|@ejemplo|Idem/);
    await ctx.db.query(`UPDATE idempotency_key SET expires_at = now() - interval '1 minute'`);
    await post(body(at(addDays(4), '08:00')), 'clave-limpieza-0001').expect(201);
    const keys: { key: string }[] = await ctx.db.query('SELECT key FROM idempotency_key');
    expect(keys.map((k) => k.key)).toEqual(['clave-limpieza-0001']);
  });
});
