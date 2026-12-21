import { todayInClinicTimeZone } from '@sistema-dental/contracts';
import { ConflictException, BadRequestException } from '@nestjs/common';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';
import { AppointmentsService } from '../../src/appointments/appointments.service';
import type { WhatsappBookingPatient } from '../../src/patients/patients.service';
import { insertPatient } from './patient-fixtures';

/** Reserva por WhatsApp (V-36) con PostgreSQL real: mismas reglas que la web. Datos inventados. */
describe('reserva por WhatsApp (V-36, PostgreSQL real)', () => {
  let ctx: TestApp;
  let service: AppointmentsService;
  let treatmentId: string;
  let seq = 0;

  function addDays(days: number): string {
    const [y, m, d] = todayInClinicTimeZone().split('-').map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
  }
  const at = (date: string, hhmm: string) =>
    `${date}T${String(Number(hhmm.slice(0, 2)) + 4).padStart(2, '0')}:${hhmm.slice(3)}:00.000Z`;

  function person(overrides: Partial<WhatsappBookingPatient> = {}): WhatsappBookingPatient {
    seq += 1;
    return {
      givenNames: 'Wapa',
      firstSurname: `Prueba ${String.fromCharCode(96 + (seq % 26) + 1)}${seq}`,
      secondSurname: null,
      phoneCountryCode: '591',
      phone: `7300${String(seq).padStart(4, '0')}`,
      isMinor: false,
      guardianPhoneCountryCode: null,
      guardianPhone: null,
      ...overrides,
    };
  }
  const book = (startsAt: string, patient: WhatsappBookingPatient) =>
    service.createWhatsappBooking({ treatmentId, startsAt, patient }, {});

  beforeAll(async () => {
    ctx = await startTestApp();
    service = ctx.app.get(AppointmentsService);
    const cookie = await ctx.loginAsDentist();
    const [t] = await ctx.db.query('SELECT id FROM treatment WHERE active = true LIMIT 1');
    treatmentId = t.id;
    for (let i = 2; i <= 6; i += 1) {
      await ctx
        .http()
        .post('/api/v1/admin/availability-intervals')
        .set('Origin', TEST_WEB_ORIGIN)
        .set('Cookie', cookie)
        .send({ serviceDate: addDays(i), startsLocal: '08:00', endsLocal: '12:00' })
        .expect(201);
    }
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('crea al paciente nuevo con origen whatsapp, sin CI, correo ni nacimiento, y la cita por pagar 8 min', async () => {
    const p = person({ givenNames: 'María José', secondSurname: 'Rojas' });
    const booking = await book(at(addDays(2), '08:00'), p);
    expect(booking).toMatchObject({ status: 'por_pagar', startsAt: at(addDays(2), '08:00') });
    const hold = new Date(booking.holdExpiresAt).getTime() - Date.now();
    expect(hold).toBeGreaterThan(7 * 60_000);
    expect(hold).toBeLessThanOrEqual(8 * 60_000);

    const [row] = await ctx.db.query(
      `SELECT a.origin AS appointment_origin, p.origin, p.ci, p.email, p.birth_date, p.is_minor,
              p.full_name, p.phone_country_code, p.phone
         FROM appointment a JOIN patient p ON p.id = a.patient_id WHERE a.id = $1`,
      [booking.id],
    );
    expect(row).toMatchObject({
      appointment_origin: 'whatsapp',
      origin: 'whatsapp',
      ci: null,
      email: null,
      birth_date: null,
      is_minor: false,
      phone_country_code: '591',
      phone: p.phone,
    });
    expect(row.full_name).toBe(`María José ${p.firstSurname} Rojas`);
    const [audit] = await ctx.db.query(
      `SELECT after_json FROM audit_log WHERE entity_id = $1 AND action = 'appointment_created'`,
      [booking.id],
    );
    expect(audit.after_json).toMatchObject({ origin: 'whatsapp' });
    expect(JSON.stringify(audit.after_json)).not.toContain(p.phone);
  });

  it('reconoce a quien ya es paciente (nombre + número) y no lo duplica', async () => {
    const p = person();
    const id = await insertPatient(ctx.db, {
      givenNames: p.givenNames,
      firstSurname: p.firstSurname,
      phone: p.phone,
      email: 'ya@ejemplo.test',
      origin: 'web',
    });
    const booking = await book(at(addDays(3), '08:00'), p);
    const [row] = await ctx.db.query('SELECT patient_id FROM appointment WHERE id = $1', [
      booking.id,
    ]);
    expect(row.patient_id).toBe(id);
    const [count] = await ctx.db.query('SELECT count(*)::int AS n FROM patient WHERE phone = $1', [
      p.phone,
    ]);
    expect(count.n).toBe(1);
  });

  it('un menor queda con el celular del apoderado; sin él se rechaza', async () => {
    const minor = person({
      isMinor: true,
      guardianPhoneCountryCode: '591',
      guardianPhone: '79990001',
    });
    const booking = await book(at(addDays(3), '08:45'), minor);
    const [row] = await ctx.db.query(
      `SELECT p.is_minor, p.guardian_phone FROM appointment a JOIN patient p ON p.id = a.patient_id
        WHERE a.id = $1`,
      [booking.id],
    );
    expect(row).toEqual({ is_minor: true, guardian_phone: '79990001' });

    await expect(book(at(addDays(3), '09:30'), person({ isMinor: true }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('el hijo se reconoce con el celular del apoderado cuando escribe el papá', async () => {
    const parentPhone = '79990002';
    const child = person({
      isMinor: true,
      phone: parentPhone,
      guardianPhoneCountryCode: '591',
      guardianPhone: parentPhone,
    });
    const first = await book(at(addDays(4), '08:00'), child);
    const second = await book(at(addDays(4), '08:45'), child);
    const rows = await ctx.db.query(
      'SELECT DISTINCT patient_id FROM appointment WHERE id IN ($1, $2)',
      [first.id, second.id],
    );
    expect(rows).toHaveLength(1);
  });

  it('si nombre y número coinciden con varios pacientes, pide escribir a la clínica (409)', async () => {
    const p = person();
    await insertPatient(ctx.db, {
      givenNames: p.givenNames,
      firstSurname: p.firstSurname,
      phone: p.phone,
    });
    await insertPatient(ctx.db, {
      givenNames: `${p.givenNames} Luisa`,
      firstSurname: p.firstSurname,
      phone: '79990003',
      guardianPhone: p.phone,
    });
    await expect(book(at(addDays(5), '08:00'), p)).rejects.toBeInstanceOf(ConflictException);
  });

  it('una franja ya tomada da 409 con el mensaje de la web', async () => {
    const startsAt = at(addDays(5), '08:45');
    await book(startsAt, person());
    await expect(book(startsAt, person())).rejects.toMatchObject({
      message: 'Ese horario ya no está disponible. Elige otro.',
    });
  });

  it('respeta el máximo de 3 pendientes por paciente', async () => {
    const p = person();
    await book(at(addDays(6), '08:00'), p);
    await book(at(addDays(6), '08:45'), p);
    await book(at(addDays(6), '09:30'), p);
    await expect(book(at(addDays(6), '10:15'), p)).rejects.toMatchObject({
      message: expect.stringContaining('3 consultas pendientes'),
    });
  });

  it('no registra intentos del límite de «Mis consultas»', async () => {
    const [count] = await ctx.db.query('SELECT count(*)::int AS n FROM public_lookup_attempt');
    expect(count.n).toBe(0);
  });
});
