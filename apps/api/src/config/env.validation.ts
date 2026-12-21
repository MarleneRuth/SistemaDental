import Joi from 'joi';
import { isTrustProxyList } from '../common/security-options';

function trustProxyList(value: string): string {
  if (!isTrustProxyList(value)) {
    throw new Error('TRUST_PROXY debe ser true, false, un número de saltos o loopback/IPs');
  }
  return value;
}

/** Variables de entorno obligatorias. La API no arranca si falta alguna o es inválida. */
/** Obligatoria solo con el bot de WhatsApp encendido; si no, puede faltar o estar vacía. */
function whenWhatsapp(schema: Joi.StringSchema): Joi.AlternativesSchema {
  return Joi.when('WHATSAPP_ENABLED', {
    is: true,
    then: schema.required(),
    otherwise: Joi.string().allow('').optional(),
  });
}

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
   * Aviso a la doctora por Telegram cuando un paciente reserva (V-33). Sin token o sin chat no
   * se envía nada. Por defecto activo, salvo en pruebas. El token es un secreto: solo en `.env`.
   */
  TELEGRAM_NOTIFICATIONS: Joi.boolean().optional(),
  TELEGRAM_BOT_TOKEN: Joi.string()
    .pattern(/^\d+:[\w-]+$/)
    .allow('')
    .optional(),
  TELEGRAM_CHAT_ID: Joi.string()
    .pattern(/^-?\d+$/)
    .allow('')
    .optional(),
  /**
   * Asistente con IA del chat (V-34, PROPUESTA: prototipo local, sin aprobación del cliente).
   * Apagado por defecto: sin `ASSISTANT_ENABLED=true` sus rutas no existen (404) y no se pide clave.
   * `scripted` es un proveedor falso para pruebas y desarrollo: prohibido en producción.
   */
  ASSISTANT_ENABLED: Joi.boolean().default(false),
  ASSISTANT_LLM_PROVIDER: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().valid('anthropic').default('anthropic'),
    otherwise: Joi.string().valid('anthropic', 'scripted').default('anthropic'),
  }),
  /** Clave del proveedor: un secreto, solo en `.env`. Obligatoria en producción con el asistente encendido. */
  ASSISTANT_LLM_API_KEY: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.when('ASSISTANT_ENABLED', {
      is: true,
      then: Joi.string().min(20).required(),
      otherwise: Joi.string().allow('').optional(),
    }),
    otherwise: Joi.string().allow('').optional(),
  }),
  ASSISTANT_LLM_MODEL: Joi.string()
    .pattern(/^[a-z0-9.-]+$/)
    .default('claude-haiku-5-5'),
  ASSISTANT_LLM_EFFORT: Joi.string().valid('low', 'medium', 'high').default('low'),
  ASSISTANT_MAX_OUTPUT_TOKENS: Joi.number().integer().min(256).max(8192).default(2048),
  ASSISTANT_DAILY_TOKEN_BUDGET: Joi.number().integer().min(1000).default(300000),
  ASSISTANT_RATE_PER_MINUTE: Joi.number().integer().min(1).max(120).default(10),
  ASSISTANT_RATE_PER_DAY: Joi.number().integer().min(1).max(5000).default(100),
  ASSISTANT_MAX_TURNS: Joi.number().integer().min(1).max(100).default(20),
  ASSISTANT_TURN_TIMEOUT_MS: Joi.number().integer().min(1000).max(60000).default(20000),
  /**
   * Solo si la clave de Anthropic no pertenece a un workspace: se envía como cabecera
   * `anthropic-workspace-id` (sin ella, Anthropic responde 400). No es secreta.
   */
  ASSISTANT_LLM_WORKSPACE_ID: Joi.string()
    .pattern(/^[A-Za-z0-9_-]{1,100}$/)
    .allow('')
    .optional(),
  /**
   * Bot de WhatsApp (V-35, PROPUESTA): el mismo asistente atendiendo por la Cloud API de Meta.
   * Apagado por defecto; necesita el asistente encendido. Encendido, sus datos son obligatorios
   * y la API no arranca sin ellos. Token, App Secret y verify token son secretos: solo en `.env`.
   */
  WHATSAPP_ENABLED: Joi.boolean()
    .default(false)
    .when('ASSISTANT_ENABLED', {
      is: true,
      otherwise: Joi.valid(false).messages({
        'any.only': 'WHATSAPP_ENABLED=true necesita ASSISTANT_ENABLED=true.',
      }),
    }),
  /**
   * Reservar desde WhatsApp (V-36, PROPUESTA). Apagado por defecto; solo con el bot encendido.
   */
  WHATSAPP_BOOKING_ENABLED: Joi.boolean()
    .default(false)
    .when('WHATSAPP_ENABLED', {
      is: true,
      otherwise: Joi.valid(false).messages({
        'any.only': 'WHATSAPP_BOOKING_ENABLED=true necesita WHATSAPP_ENABLED=true.',
      }),
    }),
  WHATSAPP_PHONE_NUMBER_ID: whenWhatsapp(Joi.string().pattern(/^\d{5,30}$/)),
  WHATSAPP_ACCESS_TOKEN: whenWhatsapp(Joi.string().min(20)),
  WHATSAPP_APP_SECRET: whenWhatsapp(Joi.string().min(16)),
  WHATSAPP_VERIFY_TOKEN: whenWhatsapp(Joi.string().pattern(/^[A-Za-z0-9_.~-]{12,128}$/)),
  /** URL pública del portal: los botones de WhatsApp necesitan la dirección completa de `/reservar`. */
  PUBLIC_WEB_URL: whenWhatsapp(Joi.string().uri({ scheme: ['http', 'https'] })),
  /** Solo para la herramienta de consola (`whatsapp:cli apps|subscribe`). */
  WHATSAPP_BUSINESS_ACCOUNT_ID: Joi.string()
    .pattern(/^\d{5,30}$/)
    .allow('')
    .optional(),
  WHATSAPP_GRAPH_VERSION: Joi.string()
    .pattern(/^v\d{1,3}\.\d$/)
    .default('v25.0'),
  /** Solo para pruebas (servidor falso de Meta); en uso real, el valor por defecto. */
  WHATSAPP_GRAPH_BASE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('https://graph.facebook.com'),
  WHATSAPP_RATE_PER_MINUTE: Joi.number().integer().min(1).max(120).default(20),
  WHATSAPP_RATE_PER_DAY: Joi.number().integer().min(1).max(5000).default(150),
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
