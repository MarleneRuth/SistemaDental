import { describe, expect, it } from 'vitest';
import {
  bookingPrefillHref,
  isIsoInstant,
  isSafeAssistantHref,
  isUuid,
  parseBookingPrefill,
} from './assistant';

const ID = '3f2b8c1e-4d5a-4b6c-9d7e-1a2b3c4d5e6f';
const START = '2026-12-18T12:45:00.000Z';

describe('bookingPrefillHref', () => {
  it('arma el enlace con tratamiento y horario', () => {
    expect(bookingPrefillHref(ID, START)).toBe(
      `/reservar?tratamiento=${ID}&inicio=2026-12-18T12%3A45%3A00.000Z`,
    );
  });

  it('arma el enlace solo con el tratamiento', () => {
    expect(bookingPrefillHref(ID)).toBe(`/reservar?tratamiento=${ID}`);
  });

  it('rechaza ids u horarios inválidos', () => {
    expect(() => bookingPrefillHref('1 OR 1=1')).toThrow();
    expect(() => bookingPrefillHref(ID, '2026-12-18 12:45')).toThrow();
  });
});

describe('parseBookingPrefill', () => {
  const parse = (query: string) => parseBookingPrefill(new URLSearchParams(query));

  it('lee tratamiento y horario válidos', () => {
    expect(parse(bookingPrefillHref(ID, START).split('?')[1]!)).toEqual({
      treatmentId: ID,
      startsAt: START,
    });
  });

  it('descarta valores inválidos', () => {
    expect(parse('tratamiento=abc&inicio=ayer')).toEqual({ treatmentId: null, startsAt: null });
    expect(parse(`tratamiento=${ID}&inicio=2026-02-30T10:00:00.000Z`)).toEqual({
      treatmentId: ID,
      startsAt: null,
    });
  });

  it('descarta el horario si no hay tratamiento válido', () => {
    expect(parse(`inicio=${START}`)).toEqual({ treatmentId: null, startsAt: null });
  });
});

describe('isSafeAssistantHref', () => {
  it('acepta /reservar y WhatsApp', () => {
    expect(isSafeAssistantHref('/reservar')).toBe(true);
    expect(isSafeAssistantHref(bookingPrefillHref(ID, START))).toBe(true);
    expect(isSafeAssistantHref('https://wa.me/59170000000?text=Hola')).toBe(true);
  });

  it('rechaza cualquier otro destino', () => {
    for (const href of [
      'javascript:alert(1)',
      'https://evil.example/reservar',
      '//evil.example',
      '/panel',
      '/reservar"><script>',
      'http://wa.me/591',
      'data:text/html,hola',
      42,
    ]) {
      expect(isSafeAssistantHref(href)).toBe(false);
    }
  });
});

describe('validadores', () => {
  it('isUuid e isIsoInstant', () => {
    expect(isUuid(ID)).toBe(true);
    expect(isUuid('nope')).toBe(false);
    expect(isIsoInstant(START)).toBe(true);
    expect(isIsoInstant('2026-12-18T12:45:00Z')).toBe(false);
  });
});
