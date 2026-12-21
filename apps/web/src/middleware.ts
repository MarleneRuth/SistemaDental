import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp, newNonce } from './lib/csp';

/**
 * CSP con nonce por respuesta (F7). Next lee la cabecera Content-Security-Policy de la
 * petición, toma el nonce y lo pone en sus propios scripts. Por eso todas las páginas se
 * renderizan por petición (ver `connection()` en el layout raíz): una página estática no
 * tendría el nonce y Next quedaría bloqueado.
 */
export function middleware(request: NextRequest) {
  const nonce = newNonce();
  const csp = buildCsp(nonce, process.env.NODE_ENV === 'development');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      // /api va a la API (helmet pone su propia CSP); los archivos de _next no la necesitan.
      // favicon.ico y el ícono no se excluyen: si faltan, su 404 es una página HTML.
      source: '/((?!api/|_next/static|_next/image).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
