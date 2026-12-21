// Pruebas de las funciones puras del asistente de reserva y de la página de la reserva.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildIcs,
  googleCalendarUrl,
  mapsUrl,
  monthGrid,
  monthRange,
  shiftMonth,
} from '../src/features/booking/calendar.ts';
import { stepForBookingError } from '../src/features/booking/steps.ts';

test('la grilla del mes empieza en lunes y rellena con huecos', () => {
  // Diciembre de 2026 empieza en martes y tiene 31 días
  const weeks = monthGrid(2026, 12);
  assert.equal(weeks[0][0], null);
  assert.equal(weeks[0][1], '2026-12-01');
  assert.equal(weeks.flat().filter(Boolean).length, 31);
  assert.ok(weeks.every((week) => week.length === 7));
  assert.equal(weeks.at(-1).filter(Boolean).at(-1), '2026-12-31');
});

test('rango y cambio de mes', () => {
  assert.deepEqual(monthRange(2027, 2), { from: '2027-02-01', to: '2027-02-28' });
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
});

test('el .ics usa UTC, dura lo que dura la cita y escapa el texto', () => {
  const ics = buildIcs({
    uid: 'abc-123',
    title: 'Limpieza',
    startsAt: '2026-12-10T12:00:00.000Z',
    endsAt: '2026-12-10T12:45:00.000Z',
    location: 'Calle Ficticia 123, Santa Cruz; Bolivia',
    description: 'Consulta en Renovando Sonrisas',
    now: new Date('2026-11-30T10:00:00Z'),
  });
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.ok(lines.includes('DTSTART:20261210T120000Z'));
  assert.ok(lines.includes('DTEND:20261210T124500Z'));
  assert.ok(lines.includes('DTSTAMP:20261130T100000Z'));
  assert.ok(lines.includes('SUMMARY:Limpieza'));
  assert.ok(lines.includes('LOCATION:Calle Ficticia 123\\, Santa Cruz\\; Bolivia'));
  assert.ok(lines.includes('UID:abc-123@renovando-sonrisas'));
  assert.equal(lines.at(-2), 'END:VCALENDAR');
});

test('sin dirección, el .ics no lleva LOCATION', () => {
  const ics = buildIcs({
    uid: 'x',
    title: 'Limpieza',
    startsAt: '2026-12-10T12:00:00.000Z',
    endsAt: '2026-12-10T12:45:00.000Z',
    location: null,
    description: '',
    now: new Date('2026-11-30T10:00:00Z'),
  });
  assert.ok(!ics.includes('LOCATION'));
});

test('enlace de Google Calendar con fechas en UTC', () => {
  const url = new URL(
    googleCalendarUrl({
      title: 'Limpieza',
      startsAt: '2026-12-10T12:00:00.000Z',
      endsAt: '2026-12-10T12:45:00.000Z',
      location: 'Calle Ficticia 123',
      description: 'Consulta',
    }),
  );
  assert.equal(url.origin + url.pathname, 'https://calendar.google.com/calendar/render');
  assert.equal(url.searchParams.get('action'), 'TEMPLATE');
  assert.equal(url.searchParams.get('text'), 'Limpieza');
  assert.equal(url.searchParams.get('dates'), '20261210T120000Z/20261210T124500Z');
  assert.equal(url.searchParams.get('location'), 'Calle Ficticia 123');
});

test('enlace de Google Maps con la dirección', () => {
  assert.equal(
    mapsUrl('Calle Ficticia 123, Santa Cruz'),
    'https://www.google.com/maps/search/?api=1&query=Calle%20Ficticia%20123%2C%20Santa%20Cruz',
  );
  assert.equal(mapsUrl(null), null);
  assert.equal(mapsUrl('   '), null);
});

test('cada error de la reserva vuelve al paso que corresponde', () => {
  assert.equal(
    stepForBookingError(409, ['Ese horario ya no está disponible. Elige otro.']),
    'horario',
  );
  assert.equal(stepForBookingError(404, ['El tratamiento no está disponible.']), 'servicio');
  assert.equal(
    stepForBookingError(400, [
      'No encontramos tus datos. Si es tu primera vez, elige "No, es mi primera vez".',
    ]),
    'datos',
  );
  assert.equal(stepForBookingError(409, ['Ya hay un paciente con ese nombre y celular.']), 'datos');
  assert.equal(stepForBookingError(429, ['Demasiados intentos.']), 'datos');
  assert.equal(stepForBookingError(0, ['No se pudo conectar con el servidor.']), 'horario');
});

test('la clave de idempotencia tiene 128 bits en hexadecimal y cambia en cada llamada', async () => {
  const { newIdempotencyKey } = await import('../src/features/booking/idempotency.ts');
  const a = newIdempotencyKey();
  const b = newIdempotencyKey();
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, b);
});
