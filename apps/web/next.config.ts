import type { NextConfig } from 'next';

/** URL interna de la API (sin barra final). En producción la define el despliegue. */
const API_URL = (process.env.API_URL ?? 'http://localhost:3001').replace(/\/+$/, '');

/**
 * Cabeceras fijas de las páginas (la CSP va aparte, con nonce, en el middleware; las de /api las
 * pone helmet). `same-origin`: el id de /reserva/:id no sale hacia otros sitios en el Referer.
 * Los navegadores ignoran Strict-Transport-Security cuando la página llega por http (desarrollo).
 */
const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@sistema-dental/contracts'],
  // El lint corre como tarea propia de turbo (pnpm lint), no dentro del build.
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [{ source: '/((?!api/).*)', headers: SECURITY_HEADERS }];
  },
  /**
   * El navegador llama a /api/... en el MISMO origen que la web; Next lo reenvía a la API.
   * Así la cookie de sesión (Path=/api) funciona sin CORS y el Origin coincide con WEB_ORIGINS.
   */
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
