import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Firma de los webhooks de Meta (V-35): `X-Hub-Signature-256` = HMAC-SHA256 del cuerpo EXACTO
 * recibido, con el App Secret como clave. Sin esta comprobación cualquiera podría escribirle al
 * webhook haciéndose pasar por un paciente. Comparación en tiempo constante.
 */
export function validSignature(
  rawBody: Buffer | undefined,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (!rawBody || !header) {
    return false;
  }
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header.trim());
  if (!match) {
    return false;
  }
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  const given = Buffer.from(match[1]!, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Comparación en tiempo constante del verify token (registro inicial del webhook). */
export function sameSecret(given: string | undefined, expected: string): boolean {
  if (given === undefined) {
    return false;
  }
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Firma un cuerpo como lo haría Meta. Solo para pruebas. */
export function sign(rawBody: string | Buffer, appSecret: string): string {
  return `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}
