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
