/**
 * Asistente con IA del chat del portal (V-34, PROPUESTA: prototipo local, apagado por defecto).
 *
 * El modelo solo conversa y consulta datos públicos con herramientas de lectura. Todo lo que el
 * paciente puede pulsar (tarjetas, enlaces, botones) lo arma y valida el servidor; el texto del
 * modelo se muestra siempre como texto plano. La reserva sigue en `/reservar`.
 */
import type { ChatLink } from './chat-rules';

/** Largo máximo de un mensaje del paciente al asistente. */
export const ASSISTANT_MAX_MESSAGE_CHARS = 500;

/** Largo máximo del texto de una respuesta que se muestra (lo que pase se corta en el servidor). */
export const ASSISTANT_MAX_REPLY_CHARS = 2000;

/** Tarjetas por respuesta, como máximo. */
export const ASSISTANT_MAX_CARDS = 4;

/** Aviso visible siempre que el chat usa el asistente con IA. */
export const ASSISTANT_NOTICE =
  'Respuestas generadas con IA: pueden tener errores. Lo que escribes lo procesa un proveedor externo. No escribas datos personales ni datos médicos.';

/**
 * Quién respondió:
 * - `ai`: el modelo, con datos de las herramientas.
 * - `rules`: las reglas fijas del chat (urgencia, diagnóstico, o respaldo porque el modelo falló,
 *   tardó demasiado o se agotó el presupuesto).
 * - `handoff`: la conversación llegó a su límite; se deriva al WhatsApp del consultorio.
 */
export type AssistantMode = 'ai' | 'rules' | 'handoff';

/** `GET /api/v1/assistant`: solo existe con el asistente encendido (si no, 404). */
export interface AssistantStatus {
  enabled: true;
  maxMessageChars: number;
  notice: string;
}

/** `POST /api/v1/assistant/messages`. Sin `sessionId` empieza una conversación nueva. */
export interface AssistantMessageRequest {
  sessionId?: string;
  text: string;
}

/** Botón de una tarjeta. `href` siempre lo arma el servidor (ver `isSafeAssistantHref`). */
export interface AssistantCardAction {
  label: string;
  href: string;
  /** true si abre otra pestaña (WhatsApp). */
  external?: boolean;
}

/** Tarjeta armada por el servidor con datos de la base; el modelo solo elige ids. */
export interface AssistantCard {
  kind: 'treatment' | 'slot';
  title: string;
  subtitle: string | null;
  text: string | null;
  actions: AssistantCardAction[];
}

export interface AssistantReply {
  sessionId: string;
  mode: AssistantMode;
  /** Texto plano. Nunca se interpreta como HTML. */
  text: string;
  /** Enlaces de la respuesta por reglas (reservar, WhatsApp). */
  links: ChatLink[];
  cards: AssistantCard[];
}

/** Parámetros de `/reservar` que preseleccionan tratamiento y horario. */
export const BOOKING_PREFILL_TREATMENT_PARAM = 'tratamiento';
export const BOOKING_PREFILL_START_PARAM = 'inicio';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Instante en UTC tal como lo devuelve `GET /availability/slots` (`Date#toISOString`). */
const ISO_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isIsoInstant(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    ISO_INSTANT_PATTERN.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

/** Enlace a `/reservar` con el tratamiento (y opcionalmente el horario) preseleccionados. */
export function bookingPrefillHref(treatmentId: string, startsAt?: string): string {
  if (!isUuid(treatmentId)) {
    throw new Error('Tratamiento inválido.');
  }
  const params = new URLSearchParams({ [BOOKING_PREFILL_TREATMENT_PARAM]: treatmentId });
  if (startsAt !== undefined) {
    if (!isIsoInstant(startsAt)) {
      throw new Error('Horario inválido.');
    }
    params.set(BOOKING_PREFILL_START_PARAM, startsAt);
  }
  return `/reservar?${params.toString()}`;
}

export interface BookingPrefill {
  treatmentId: string | null;
  startsAt: string | null;
}

/**
 * Lee la preselección de `/reservar`. Solo es una sugerencia: la página vuelve a comprobar que el
 * tratamiento siga activo y el horario libre, y la API valida todo otra vez al reservar.
 * Un horario sin tratamiento válido se descarta.
 */
export function parseBookingPrefill(params: { get(name: string): string | null }): BookingPrefill {
  const treatment = params.get(BOOKING_PREFILL_TREATMENT_PARAM);
  const start = params.get(BOOKING_PREFILL_START_PARAM);
  const treatmentId = isUuid(treatment) ? treatment.toLowerCase() : null;
  return {
    treatmentId,
    startsAt: treatmentId && isIsoInstant(start) ? start : null,
  };
}

/**
 * true si un enlace de tarjeta se puede mostrar: una ruta de `/reservar` del propio portal o un
 * enlace de WhatsApp (`https://wa.me/`). El navegador lo vuelve a comprobar antes de dibujarlo.
 */
export function isSafeAssistantHref(href: unknown): href is string {
  if (typeof href !== 'string' || href.length > 300) {
    return false;
  }
  if (href === '/reservar' || href.startsWith('/reservar?')) {
    return !/[\s"'<>\\]/.test(href);
  }
  try {
    const url = new URL(href);
    return url.protocol === 'https:' && url.hostname === 'wa.me';
  } catch {
    return false;
  }
}
