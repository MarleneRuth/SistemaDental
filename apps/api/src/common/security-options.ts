import { isIP } from 'node:net';
import type { ConfigService } from '@nestjs/config';

/**
 * En qué proxies confía Express para leer X-Forwarded-For/Proto:
 * - false: en ninguno (la IP es la de la conexión).
 * - número: en esa cantidad de saltos (true equivale a 1).
 * - texto: `loopback`, `linklocal`, `uniquelocal`, IPs o redes CIDR separadas por coma.
 *   Detrás de Nginx en el mismo servidor conviene `loopback`: se ignoran solo los saltos
 *   de 127.0.0.1/::1, sin importar cuántos sean, y nunca lo que mande el visitante.
 */
export type TrustProxy = boolean | number | string;

/** Opciones de seguridad HTTP de la API (B-03). */
export interface SecurityOptions {
  /** Orígenes web permitidos (CORS y verificación de origen en métodos que modifican datos). */
  allowedOrigins: readonly string[];
  /** Proxies de confianza (ver `TrustProxy`). */
  trustProxy: TrustProxy;
}

const TRUST_PROXY_KEYWORDS = new Set(['loopback', 'linklocal', 'uniquelocal']);

/** true si `value` es una lista válida de palabras clave, IPs o redes CIDR para `trust proxy`. */
export function isTrustProxyList(value: string): boolean {
  const items = value.split(',').map((item) => item.trim());
  return (
    items.length > 0 &&
    items.every((item) => {
      if (TRUST_PROXY_KEYWORDS.has(item)) return true;
      const [address = '', prefix, extra] = item.split('/');
      const family = isIP(address);
      if (family === 0 || extra !== undefined) return false;
      if (prefix === undefined) return true;
      if (!/^\d{1,3}$/.test(prefix)) return false;
      return Number(prefix) <= (family === 4 ? 32 : 128);
    })
  );
}

/** Valor para `app.set('trust proxy', …)`. true se mantiene como un salto, igual que antes. */
export function expressTrustProxy(value: TrustProxy): boolean | number | string[] {
  if (value === true) return 1;
  if (value === false || typeof value === 'number') return value;
  return value.split(',').map((item) => item.trim());
}

export function parseOrigins(value: string): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
}

export function securityOptionsFromConfig(config: ConfigService): SecurityOptions {
  return {
    allowedOrigins: parseOrigins(config.getOrThrow<string>('WEB_ORIGINS')),
    trustProxy: config.get<TrustProxy>('TRUST_PROXY') ?? false,
  };
}
