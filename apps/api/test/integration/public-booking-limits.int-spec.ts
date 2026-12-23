// Topes bajos SOLO en este archivo (setup-env.ts los sube para el resto). Van antes de
// levantar la app porque la configuración se lee al importar el módulo.
process.env.PUBLIC_BOOKING_MAX_ACTIVE_HOLDS_PER_ORIGIN = '2';
process.env.PUBLIC_BOOKING_MAX_PER_DAY_PER_ORIGIN = '4';

import { todayInClinicTimeZone } from '@sistema-dental/contracts';
import { AppointmentsService } from '../../src/appointments/appointments.service';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';

/**
 * Regresión F7 · API6 (revisión C-02): sin límite por origen, un script apartaba toda la agenda
 * cada 8 minutos con un celular distinto en cada reserva. Datos inventados.
 */
describe('límite de reservas web por origen (F7 · API6, PostgreSQL real)', () => {
  let ctx: TestApp;
  let treatmentId: string;
  let seq = 0;
  let slot = 0;

  const SLOTS = ['08:00', '08:45', '09:30', '10:15', '11:00'];

  function addDays(days: number): string {
    const [y, m, d] = todayInClinicTimeZone().split('-').map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
  }

  const at = (date: string, hhmm: string) =>
    `${date}T${String(Number(hhmm.slice(0, 2)) + 4).padStart(2, '0')}:${hhmm.slice(3)}:00.000Z`;

  /** Cada llamada usa una franja libre distinta (días +2 a +9, 5 franjas por día). */
  function nextSlot(): string {
    const day = addDays(2 + Math.floor(slot / SLOTS.length));
    const time = SLOTS[slot % SLOTS.length]!;
    slot += 1;
    return at(day, time);
  }

  /** Un paciente nuevo distinto en cada reserva: así se rodeaba el tope por paciente. */
  function newPatient() {
    seq += 1;
    return {
      kind: 'new',
      givenNames: 'Origen',
      firstSurname: `Abuso ${String.fromCharCode(97 + (seq % 26))}${seq}`,
      ci: String(5000000 + seq),
      phoneCountryCode: '591',
      phone: `7200${String(seq).padStart(4, '0')}`,
      email: `o${seq}@ejemplo.test`,
      birthDate: '1990-05-20',
    };
  }

  const book = () =>
    ctx
      .http()
      .post('/api/v1/appointments')
      .set('Origin', TEST_WEB_ORIGIN)
      .send({ treatmentId, startsAt: nextSlot(), patient: newPatient() });

  /** Simula que vencieron los 8 minutos de todas las reservas apartadas. */
  const expireHolds = () =>
    ctx.db.query(
      `UPDATE appointment SET hold_expires_at = now() - interval '1 minute'
        WHERE status = 'por_pagar'`,
    );

  const patientCount = async () =>
    Number((await ctx.db.query('SELECT count(*) AS n FROM patient'))[0].n);

  beforeAll(async () => {
    ctx = await startTestApp();
    const cookie = await ctx.loginAsDentist();
    const [t] = await ctx.db.query('SELECT id FROM treatment WHERE active = true LIMIT 1');
    treatmentId = t.id;
    for (let i = 2; i <= 9; i += 1) {
      await ctx
        .http()
        .post('/api/v1/admin/availability-intervals')
        .set('Origin', TEST_WEB_ORIGIN)
        .set('Cookie', cookie)
        .send({ serviceDate: addDays(i), startsLocal: '08:00', endsLocal: '12:00' })
        .expect(201);
    }
  });

  beforeEach(async () => {
    await ctx.db.query('DELETE FROM public_booking_origin');
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('con 2 reservas sin pagar del mismo origen, la 3.ª da 429 y no crea paciente', async () => {
    await book().expect(201);
    await book().expect(201);
    const before = await patientCount();
    const res = await book().expect(429);
    expect(res.body.message).toContain('varias reservas seguidas');
    expect(await patientCount()).toBe(before);
  });

  it('cuando las reservas vencen, el origen puede volver a reservar', async () => {
    await book().expect(201);
    await book().expect(201);
    await book().expect(429);
    await expireHolds();
    await book().expect(201);
  });

  it('un comprobante sin confirmar no libera el tope; al confirmarlo la doctora, sí (AUD-06)', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const res = await book().expect(201);
      ids.push(res.body.id);
      await ctx
        .http()
        .post(`/api/v1/appointments/${res.body.id}/payment-proof`)
        .set('Origin', TEST_WEB_ORIGIN)
        .send({ receiptNumber: `INVENTADO-${i}` })
        .expect(201);
    }
    await book().expect(429);
    await ctx.db.query(`UPDATE appointment SET status = 'confirmada' WHERE id = $1`, [ids[0]]);
    await book().expect(201);
  });

  it('WhatsApp: los mismos topes por número, aunque cambie el nombre (AUD-05)', async () => {
    const service = ctx.app.get(AppointmentsService);
    const bookFrom = (phone: string, surname: string) =>
      service.createWhatsappBooking(
        {
          treatmentId,
          startsAt: nextSlot(),
          patient: {
            givenNames: 'Wapa',
            firstSurname: surname,
            secondSurname: null,
            phoneCountryCode: '591',
            phone,
            isMinor: false,
            guardianPhoneCountryCode: null,
            guardianPhone: null,
          },
        },
        {},
      );
    await bookFrom('73900001', 'Uno');
    await bookFrom('73900001', 'Dos');
    await expect(bookFrom('73900001', 'Tres')).rejects.toMatchObject({ status: 429 });
    // Otro número no se ve afectado, y en la base no queda el número
    await bookFrom('73900002', 'Cuatro');
    const rows = await ctx.db.query('SELECT origin_hash FROM public_booking_origin');
    expect(JSON.stringify(rows)).not.toContain('7390000');
  });

  it('tope diario: un ritmo lento no lo rodea (4 por día, aunque ninguna siga apartada)', async () => {
    for (let i = 0; i < 4; i += 1) {
      await book().expect(201);
      await expireHolds();
    }
    await book().expect(429);
  });

  it('peticiones simultáneas no se saltan el tope (6 a la vez → 2 éxitos)', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => book()));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 429, 429, 429, 429]);
  });

  it('guarda solo el hash del origen y borra las filas de más de 48 h', async () => {
    await book().expect(201);
    await ctx.db.query(`UPDATE public_booking_origin SET created_at = now() - interval '49 hours'`);
    await expireHolds();
    await book().expect(201);
    const rows: { origin_hash: string }[] = await ctx.db.query(
      'SELECT origin_hash FROM public_booking_origin',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.origin_hash).not.toMatch(/127\.0\.0\.1|::1/);
    expect(rows[0]!.origin_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
