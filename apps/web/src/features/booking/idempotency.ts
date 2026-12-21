/**
 * Clave de idempotencia de 128 bits en hexadecimal. Usa `getRandomValues` y no `randomUUID`,
 * que solo existe en contextos seguros (falla al probar por http desde la IP de la red local).
 */
export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
