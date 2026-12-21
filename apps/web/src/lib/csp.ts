/**
 * Content-Security-Policy de las páginas (F7, adaptada de SPASystem). Cada respuesta lleva un
 * nonce nuevo: solo se ejecutan los scripts de Next marcados con ese nonce y lo que ellos
 * carguen ('strict-dynamic'). Un script inyectado (p. ej. en un nombre de paciente o en una
 * nota) no tiene el nonce y el navegador lo bloquea.
 *
 * - style-src 'unsafe-inline': React escribe atributos style (animaciones, anchos). Riesgo
 *   aceptado: un estilo inyectado no ejecuta código.
 * - img-src https: el QR de pago puede ser un enlace https que configura la doctora.
 * - En desarrollo Next necesita eval (recarga en caliente) y el websocket del servidor.
 */
export function buildCsp(nonce: string, dev = false): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(dev ? ["'unsafe-eval'"] : []),
    ],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'https:', 'data:', 'blob:'],
    'font-src': ["'self'"],
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'connect-src': ["'self'", ...(dev ? ['ws:'] : [])],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

/** Nonce de 128 bits en base64 (funciona en el runtime edge del middleware). */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
