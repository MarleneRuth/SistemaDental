import { Logger } from '@nestjs/common';
import { ASSISTANT_MAX_MESSAGE_CHARS } from '@sistema-dental/contracts';
import type { AssistantService } from '../assistant.service';
import type { RateLimiter } from '../rate-limit';
import { WhatsappApiError, type WhatsappClient } from './whatsapp.client';
import { toWhatsappMessages } from './whatsapp.format';

export interface WhatsappServiceOptions {
  /** Solo se atienden mensajes dirigidos a este número (un webhook puede recibir de otros). */
  phoneNumberId: string;
  /** URL pública del portal: los botones llevan la dirección completa de `/reservar`. */
  publicWebUrl: string;
}

/** Lo que interesa de un mensaje entrante del webhook de Meta. */
interface Inbound {
  id: string;
  from: string;
  type: string;
  text?: { body?: string };
}

/** Topes de memoria: ids ya vistos y remitentes con conversación. */
const SEEN_MAX = 5000;
const SENDERS_MAX = 5000;

export const MSG_ONLY_TEXT =
  'Por ahora solo puedo leer mensajes de texto. Escríbeme qué necesitas y te ayudo.';
export const MSG_TOO_LONG = `Tu mensaje es muy largo. Escríbeme en menos de ${ASSISTANT_MAX_MESSAGE_CHARS} caracteres, por favor.`;
export const MSG_RATE_LIMITED =
  'Recibí muchos mensajes seguidos. Espera un momento y vuelve a escribirme.';

/**
 * Bot de WhatsApp (V-35, PROPUESTA). Traduce los mensajes del webhook al MISMO asistente del chat
 * web (`AssistantService`): mismas reglas antes del modelo, misma redacción de datos personales,
 * mismas herramientas de solo lectura y mismos límites. El bot no reserva: manda el enlace a
 * `/reservar`, donde sigue el flujo de siempre (datos, reserva de 8 min, QR y comprobante).
 *
 * El webhook responde de inmediato y los mensajes se procesan después, en orden por remitente.
 * Todo vive en memoria del proceso. Nunca registra en los logs el número ni el texto.
 */
export class WhatsappService {
  private readonly logger = new Logger('WhatsApp');
  /** Ids ya procesados: Meta reintenta el webhook y el mismo mensaje puede llegar dos veces. */
  private readonly seen = new Set<string>();
  /** Número → conversación del asistente. */
  private readonly sessions = new Map<string, string>();
  /** Cola por remitente: dos mensajes seguidos del mismo número no se mezclan. */
  private readonly queues = new Map<string, Promise<void>>();
  /** Remitentes que ya recibieron el aviso de límite en el periodo actual (se avisa una sola vez). */
  private readonly warned = new Set<string>();

  constructor(
    private readonly assistant: Pick<AssistantService, 'handle'>,
    private readonly client: WhatsappClient,
    private readonly limiter: RateLimiter,
    private readonly options: WhatsappServiceOptions,
  ) {}

  /** Recibe el cuerpo del webhook (con la firma ya verificada) y encola cada mensaje. */
  accept(payload: unknown): void {
    for (const message of this.extract(payload)) {
      if (this.seen.has(message.id)) {
        continue;
      }
      remember(this.seen, message.id, SEEN_MAX);
      const previous = this.queues.get(message.from) ?? Promise.resolve();
      const next = previous.then(() => this.process(message)).catch(() => undefined);
      this.queues.set(message.from, next);
      void next.finally(() => {
        if (this.queues.get(message.from) === next) {
          this.queues.delete(message.from);
        }
      });
    }
  }

  /** Espera a que se procese todo lo encolado (pruebas y apagado ordenado). */
  async idle(): Promise<void> {
    while (this.queues.size) {
      await Promise.all([...this.queues.values()]);
    }
  }

  private extract(payload: unknown): Inbound[] {
    const body = payload as {
      object?: unknown;
      entry?: Array<{ changes?: Array<{ field?: unknown; value?: unknown }> }>;
    };
    if (body?.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) {
      return [];
    }
    const out: Inbound[] = [];
    for (const entry of body.entry) {
      for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
        const value = change?.value as
          { metadata?: { phone_number_id?: unknown }; messages?: unknown } | undefined;
        if (
          change?.field !== 'messages' ||
          value?.metadata?.phone_number_id !== this.options.phoneNumberId ||
          // Los avisos de entregado/leído (`statuses`) no traen `messages`.
          !Array.isArray(value.messages)
        ) {
          continue;
        }
        for (const m of value.messages as Inbound[]) {
          if (
            typeof m?.id === 'string' &&
            m.id.length <= 200 &&
            typeof m.from === 'string' &&
            /^\d{6,20}$/.test(m.from)
          ) {
            out.push(m);
          }
        }
      }
    }
    return out;
  }

  private async process(message: Inbound): Promise<void> {
    const to = message.from;
    try {
      if (!this.allow(to)) {
        return;
      }
      await this.client.markRead(message.id);
      const text = message.type === 'text' ? message.text?.body?.trim() : undefined;
      if (!text) {
        await this.client.sendText(to, MSG_ONLY_TEXT);
        return;
      }
      if (text.length > ASSISTANT_MAX_MESSAGE_CHARS) {
        await this.client.sendText(to, MSG_TOO_LONG);
        return;
      }
      const reply = await this.assistant.handle(this.sessions.get(to), text);
      this.sessions.delete(to);
      remember(this.sessions, to, SENDERS_MAX, reply.sessionId);
      for (const out of toWhatsappMessages(reply, this.options.publicWebUrl)) {
        if (out.kind === 'text') {
          await this.client.sendText(to, out.body);
        } else {
          await this.client.sendLinkButton(to, out.body, out.button, out.url);
        }
      }
    } catch (error) {
      // Solo el tipo de error, el estado HTTP y el código de Meta: ni el número ni el texto.
      const detail =
        error instanceof WhatsappApiError
          ? ` (HTTP ${error.status}${error.metaCode ? `, código Meta ${error.metaCode}` : ''})`
          : '';
      this.logger.warn(
        `No se pudo atender un mensaje: ${error instanceof Error ? error.name : 'desconocido'}${detail}.`,
      );
    }
  }

  /** Límite por remitente. Avisa una sola vez por periodo y después calla, para no gastar mensajes. */
  private allow(to: string): boolean {
    if (this.limiter.hit(to) === null) {
      this.warned.delete(to);
      return true;
    }
    if (!this.warned.has(to)) {
      remember(this.warned, to, SENDERS_MAX);
      void this.client.sendText(to, MSG_RATE_LIMITED).catch(() => undefined);
    }
    return false;
  }
}

/** Inserta con tope: al llenarse, olvida lo más antiguo. */
function remember<K, V>(store: Set<K> | Map<K, V>, key: K, max: number, value?: V): void {
  if (store instanceof Set) {
    store.add(key);
    if (store.size > max) {
      store.delete(store.values().next().value as K);
    }
    return;
  }
  store.set(key, value as V);
  if (store.size > max) {
    store.delete(store.keys().next().value as K);
  }
}
