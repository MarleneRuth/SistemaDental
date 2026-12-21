import Joi from 'joi';
import { isTrustProxyList } from '../common/security-options';

function trustProxyList(value: string): string {
  if (!isTrustProxyList(value)) {
    throw new Error('TRUST_PROXY debe ser true, false, un número de saltos o loopback/IPs');
  }
  return value;
}

/** Variables de entorno obligatorias. La API no arranca si falta alguna o es inválida. */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(3001),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),
  /** Orígenes de la web separados por coma, p. ej. "http://localhost:3000". */
  WEB_ORIGINS: Joi.string()
    .pattern(/^https?:\/\/[^\s,]+(\s*,\s*https?:\/\/[^\s,]+)*$/)
    .required(),
  /** Tarea que cancela reservas vencidas cada minuto (T-08). Por defecto activa, salvo en pruebas. */
  HOLD_EXPIRATION_JOB: Joi.boolean().optional(),
  EMAIL_OUTBOX_JOB: Joi.boolean().optional(),
  /**
   * Topes de la reserva web por origen (hash de la IP), F7 · API6. Confirmados (2026-12-06): 3 reservas sin
   * pagar a la vez y 10 por día. Las pruebas automáticas los suben (todas salen de 127.0.0.1).
   */
  PUBLIC_BOOKING_MAX_ACTIVE_HOLDS_PER_ORIGIN: Joi.number().integer().min(1).default(3),
  PUBLIC_BOOKING_MAX_PER_DAY_PER_ORIGIN: Joi.number().integer().min(1).default(10),
  /**
   * Interfaz donde escucha la API. En producción, 127.0.0.1 por defecto: solo se entra por el
   * Nginx del mismo servidor. En desarrollo, sin valor, escucha en todas (como `localhost`).
   */
  HOST: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().hostname().default('127.0.0.1'),
    otherwise: Joi.string().hostname().optional(),
  }),
  /**
   * En qué proxies confiar para leer X-Forwarded-For/Proto (ver `parseTrustProxy`):
   * false (nadie), true (un salto), un número de saltos, o `loopback` / IPs / redes separadas
   * por coma. Detrás de Nginx en el mismo servidor: `loopback`.
   */
  TRUST_PROXY: Joi.alternatives()
    .try(Joi.boolean(), Joi.number().integer().min(1).max(10), Joi.string().custom(trustProxyList))
    .default(false),
  /** Cookie de sesión solo por HTTPS. Por defecto: true en producción, false en desarrollo. */
  COOKIE_SECURE: Joi.boolean().optional(),
  /**
   * Clave para guardar la IP de la auditoría como HMAC. En producción es obligatoria
   * (mínimo 32 caracteres); en desarrollo puede quedar vacía y se usa una clave fija.
   */
  AUDIT_IP_SALT: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().min(32).required(),
    otherwise: Joi.string().allow('').optional(),
  }),
});
