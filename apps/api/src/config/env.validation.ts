import Joi from 'joi';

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
  /** true cuando la API corre detrás de Nginx (producción). */
  TRUST_PROXY: Joi.boolean().default(false),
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
