import { Logger } from '@nestjs/common';
import { ASSISTANT_MAX_MESSAGE_CHARS, isEmergency } from '@sistema-dental/contracts';
import type { AssistantService } from '../assistant.service';
import type { RateLimiter } from '../rate-limit';
import type { FlowInput, WhatsappBookingFlow } from './whatsapp.booking';
import { WhatsappApiError, type WhatsappClient } from './whatsapp.client';
import { CARD_CHOICE_PREFIX, toWhatsappMessages, type OutgoingMessage } from './whatsapp.format';

export interface WhatsappServiceOptions {
  /** Solo se atienden mensajes dirigidos a este número (un webhook puede recibir de otros). */
  phoneNumberId: string;
  /** URL pública del portal: los botones llevan la dirección completa de `/reservar`. */
  publicWebUrl: string;
  /** Reserva por WhatsApp (V-36): las tarjetas llevan «Reservar aquí» en vez del enlace. */
  bookingEnabled?: boolean;
}

/** Lo que interesa de un mensaje entrante del webhook de Meta. */
interface Inbound {
  id: string;
  from: string;
  type: string;
  text?: { body?: string };
  interactive?: { button_reply?: { id?: unknown }; list_reply?: { id?: unknown } };
}

/** Topes de memoria: ids ya vistos y remitentes con conversación. */
const SEEN_MAX = 5000;
const SENDERS_MAX = 5000;

export const MSG_ONLY_TEXT =
  'Por ahora solo puedo leer mensajes de texto. Escríbeme qué necesitas y te ayudo.';
export const MSG_TOO_LONG = `Tu mensaje es muy largo. Escríbeme en menos de ${ASSISTANT_MAX_MESSAGE_CHARS} caracteres, por favor.`;
export const MSG_STALE_CHOICE =
  'Esa opción ya no está vigente. Escribe «reservar» para empezar de nuevo.';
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
  /** Último menú numerado de cada remitente: el mensaje de cada opción, para cuando elija. */
  private readonly menus = new Map<string, OutgoingMessage[]>();

  constructor(
    private readonly assistant: Pick<AssistantService, 'handle'>,
    private readonly client: WhatsappClient,
    private readonly limiter: RateLimiter,
    private readonly options: WhatsappServiceOptions,
    /** Reserva paso a paso (V-36); sin ella, el bot es el de la fase 1. */
    private readonly booking?: Pick<WhatsappBookingFlow, 'handle'>,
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
      const input = flowInput(message);
      // Una urgencia se atiende antes que todo, también a mitad de una reserva (que sigue abierta).
      const emergency = input?.kind === 'text' && isEmergency(input.text);
      // La reserva la conduce el servidor: sus mensajes no llegan al asistente.
      if (input && !emergency && this.booking && (await this.booking.handle(to, input))) {
        return;
      }
      // Eligió una opción del último menú (tocando o escribiendo su número).
      const picked = this.pickFromMenu(to, input);
      if (picked) {
        await this.send(to, picked);
        return;
      }
      if (input?.kind === 'choice') {
        await this.client.sendText(to, this.booking ? MSG_STALE_CHOICE : MSG_ONLY_TEXT);
        return;
      }
      const text = input?.kind === 'text' ? input.text : undefined;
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
      const { messages, cards } = toWhatsappMessages(reply, this.options.publicWebUrl, {
        bookInChat: this.options.bookingEnabled === true && this.booking !== undefined,
      });
      this.menus.delete(to);
      if (cards.length > 0) {
        remember(this.menus, to, SENDERS_MAX, cards);
      }
      for (const out of messages) {
        await this.send(to, out);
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

  /** Opción del último menú: fila tocada (`card:N`) o el número escrito («2», «2.»). */
  private pickFromMenu(to: string, input: FlowInput | undefined): OutgoingMessage | undefined {
    const cards = this.menus.get(to);
    if (!cards || !input || input.kind === 'media') {
      return undefined;
    }
    const raw =
      input.kind === 'choice'
        ? input.id.startsWith(CARD_CHOICE_PREFIX)
          ? input.id.slice(CARD_CHOICE_PREFIX.length)
          : ''
        : (/^\s*(\d{1,2})\s*[.)]?\s*$/.exec(input.text)?.[1] ?? '');
    const index = input.kind === 'choice' ? Number(raw) : Number(raw) - 1;
    return raw !== '' && Number.isInteger(index) ? cards[index] : undefined;
  }

  private async send(to: string, out: OutgoingMessage): Promise<void> {
    switch (out.kind) {
      case 'text':
        await this.client.sendText(to, out.body);
        break;
      case 'link':
        await this.client.sendLinkButton(to, out.body, out.button, out.url);
        break;
      case 'reply':
        await this.client.sendButtons(to, out.body, [{ id: out.id, title: out.button }]);
        break;
      case 'list':
        await this.client.sendList(to, out.body, out.button, out.rows);
        break;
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

/** Texto escrito, u opción tocada en una lista o botón (V-36). Otros tipos → undefined. */
function flowInput(message: Inbound): FlowInput | undefined {
  if (message.type === 'text') {
    const text = message.text?.body?.trim();
    return text ? { kind: 'text', text } : undefined;
  }
  if (message.type === 'image' || message.type === 'document') {
    return { kind: 'media' };
  }
  if (message.type === 'interactive') {
    const id = message.interactive?.button_reply?.id ?? message.interactive?.list_reply?.id;
    return typeof id === 'string' && id.length > 0 && id.length <= 200
      ? { kind: 'choice', id }
      : undefined;
  }
  return undefined;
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
