/**
 * Quita datos personales probables antes de que el texto llegue al proveedor del modelo o a la
 * memoria de la conversación (V-34). Es una heurística: reduce el riesgo, no lo elimina; por eso
 * el chat también pide no escribir datos personales.
 *
 * - Correos → «[correo]».
 * - Celulares y teléfonos (7 a 15 dígitos, con +, espacios, guiones, puntos o paréntesis) → «[teléfono]».
 * - CI boliviano (5 a 10 dígitos con complemento o departamento opcionales, o un número con la
 *   palabra CI/carnet/cédula delante) → «[CI]».
 * Fechas (AAAA-MM-DD, DD/MM/AAAA) y horas (08:45) se conservan.
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi;
const LABELED_CI =
  /\b(?:ci|c\.i\.|carnet|carn[eé]|c[eé]dula)(?:\s+de\s+identidad)?\s*(?:n[º°o]\.?\s*|:\s*|#\s*)?\d{4,10}(?:\s*-\s*\d?[A-Z]{1,2})?(?:\s*(?:LP|SC|CB|OR|PT|CH|TJ|BE|PD)\b)?/gi;
const CI_WITH_SUFFIX =
  /\b\d{5,10}(?:\s*-\s*\d?[A-Z]{1,2}\b|\s+(?:LP|SC|CB|OR|PT|CH|TJ|BE|PD)\b)(?:\s+(?:LP|SC|CB|OR|PT|CH|TJ|BE|PD)\b)?/gi;
/** Secuencias con dígitos y separadores; luego se cuenta cuántos dígitos tienen. */
const DIGIT_RUN = /(?<![\w])\+?\(?\d[\d\s().-]{3,}\d(?![\w])/g;
const DATE_LIKE = /^(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})$/;
const BARE_NUMBER = /(?<![\w:.,])\d{5,6}(?![\w:])/g;

export interface RedactionResult {
  text: string;
  /** Cuántos datos se quitaron (solo el número va al log, nunca los datos). */
  redactions: number;
}

export function redactPersonalData(input: string): RedactionResult {
  let redactions = 0;
  const replace = (label: string) => () => {
    redactions += 1;
    return label;
  };

  let text = input.replace(EMAIL, replace('[correo]'));
  text = text.replace(LABELED_CI, replace('[CI]'));
  text = text.replace(CI_WITH_SUFFIX, replace('[CI]'));
  text = text.replace(DIGIT_RUN, (match) => {
    const trimmed = match.trim();
    if (DATE_LIKE.test(trimmed)) {
      return match;
    }
    const digits = trimmed.replace(/\D/g, '').length;
    if (digits >= 7 && digits <= 15) {
      redactions += 1;
      return '[teléfono]';
    }
    return match;
  });
  // Un número suelto de 5 o 6 cifras (posible CI corto) también se quita.
  text = text.replace(BARE_NUMBER, replace('[número]'));
  return { text, redactions };
}
