import { redactPersonalData } from './redact';

describe('redactPersonalData', () => {
  it('oculta correos', () => {
    const r = redactPersonalData('Mi correo es ana.perez+citas@correo.com.bo, gracias');
    expect(r.text).toBe('Mi correo es [correo], gracias');
    expect(r.redactions).toBe(1);
  });

  it.each([
    ['+591 70012345', '[teléfono]'],
    ['70012345', '[teléfono]'],
    ['700-12-345', '[teléfono]'],
    ['(591) 7 001 2345', '[teléfono]'],
    ['3 3456789', '[teléfono]'],
  ])('oculta el teléfono %s', (phone, expected) => {
    expect(redactPersonalData(`llámame al ${phone} por favor`).text).toBe(
      `llámame al ${expected} por favor`,
    );
  });

  it.each([
    'mi CI 1234567',
    'mi ci: 1234567-1A LP',
    'carnet nº 4567890',
    'cédula de identidad 6543210 SC',
    'soy 1234567 LP',
    'soy 1234567-1A',
  ])('oculta el CI en «%s»', (text) => {
    const r = redactPersonalData(text);
    expect(r.text).not.toMatch(/\d{5,}/);
    expect(r.redactions).toBeGreaterThan(0);
  });

  it('oculta números sueltos de 5 o 6 cifras', () => {
    expect(redactPersonalData('el número es 123456').text).toBe('el número es [número]');
  });

  it('conserva fechas, horas, precios y textos comunes', () => {
    const text =
      '¿Hay horario el 2026-12-18 a las 08:45 o el 18/12/2026? La consulta cuesta Bs 30,00 y quiero 2 citas.';
    const r = redactPersonalData(text);
    expect(r.text).toBe(text);
    expect(r.redactions).toBe(0);
  });
});
