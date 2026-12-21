import {
  isSafeAssistantHref,
  parseBookingPrefill,
  type AssistantCard,
  type AssistantReply,
} from '@sistema-dental/contracts';
import { BOOK_CHOICE_PREFIX } from './whatsapp.booking';
import {
  BUTTON_TEXT_MAX,
  INTERACTIVE_BODY_MAX,
  LIST_ROWS_MAX,
  type ListRow,
} from './whatsapp.client';

/**
 * Un mensaje para enviar por WhatsApp: texto, texto con un botón que abre un enlace, o (V-36)
 * texto con un botón de respuesta que empieza la reserva en el chat.
 */
export type OutgoingMessage =
  | { kind: 'text'; body: string }
  | { kind: 'link'; body: string; button: string; url: string }
  | { kind: 'reply'; body: string; button: string; id: string }
  | { kind: 'list'; body: string; button: string; rows: ListRow[] };

/** Tratamiento de un enlace `/reservar?tratamiento=…`, o null. */
function prefillTreatment(href: string): string | null {
  if (!href.startsWith('/reservar')) {
    return null;
  }
  const query = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
  return parseBookingPrefill(new URLSearchParams(query)).treatmentId;
}

/**
 * Dirección completa de un enlace del asistente, o `null` si no es seguro. Solo `/reservar…`
 * (con la URL pública del portal delante) o `https://wa.me/…`, igual que en la web
 * (`isSafeAssistantHref`): el modelo nunca escribe enlaces, los arma el servidor.
 */
export function absoluteHref(href: string, publicWebUrl: string): string | null {
  if (!isSafeAssistantHref(href)) {
    return null;
  }
  if (href.startsWith('/')) {
    return `${publicWebUrl.replace(/\/$/, '')}${href}`;
  }
  return href;
}

/** Texto del botón: WhatsApp admite 20 caracteres. «Reservar este horario» pasa a «Reservar». */
export function buttonText(label: string): string {
  if (label.length <= BUTTON_TEXT_MAX) {
    return label;
  }
  return label.startsWith('Reservar') ? 'Reservar' : `${label.slice(0, BUTTON_TEXT_MAX - 1)}…`;
}

/** Id de la fila «N. tratamiento» del menú: `card:<índice>`. */
export const CARD_CHOICE_PREFIX = 'card:';

/**
 * Respuesta del asistente → mensajes de WhatsApp. El texto va tal cual (ya es texto plano y
 * saneado), con los enlaces sueltos al final.
 * - Una tarjeta: va en su propio mensaje con su botón, como siempre.
 * - Varias: UN mensaje con el texto y la lista numerada («1. Limpieza»), con el botón «Ver
 *   opciones» para elegir tocando (hasta 10). `cards` trae el mensaje de cada tarjeta, para
 *   mandarlo cuando el paciente elige (tocando o escribiendo el número).
 */
export function toWhatsappMessages(
  reply: AssistantReply,
  publicWebUrl: string,
  options: { bookInChat?: boolean } = {},
): { messages: OutgoingMessage[]; cards: OutgoingMessage[] } {
  const links = reply.links
    .map((link) => ({ label: link.label, url: absoluteHref(link.href, publicWebUrl) }))
    .filter((link): link is { label: string; url: string } => link.url !== null)
    .map((link) => `• ${link.label}: ${link.url}`);
  const text = [reply.text, ...(links.length ? ['', ...links] : [])].join('\n');
  const cards = reply.cards.map((card) => cardMessage(card, publicWebUrl, options));

  if (cards.length <= 1) {
    return { messages: [{ kind: 'text', body: text }, ...cards], cards: [] };
  }
  const numbered = reply.cards.map((card, i) => `${i + 1}. ${card.title}`).join('\n');
  const body = `${text}\n\n${numbered}\n\nToca «Ver opciones» o escribe el número.`;
  if (cards.length <= LIST_ROWS_MAX && body.length <= INTERACTIVE_BODY_MAX) {
    const menu: OutgoingMessage = {
      kind: 'list',
      body,
      button: 'Ver opciones',
      rows: reply.cards.map((card, i) => ({
        id: `${CARD_CHOICE_PREFIX}${i}`,
        title: `${i + 1}. ${card.title}`,
      })),
    };
    return { messages: [menu], cards };
  }
  return {
    messages: [
      { kind: 'text', body: `${text}\n\n${numbered}\n\nEscribe el número que te interesa.` },
    ],
    cards,
  };
}

/** Mensaje de una tarjeta: «Reservar aquí» (reserva en el chat), botón con enlace, o solo texto. */
export function cardMessage(
  card: AssistantCard,
  publicWebUrl: string,
  options: { bookInChat?: boolean } = {},
): OutgoingMessage {
  const body = [`*${card.title}*`, card.subtitle ?? '', card.text ?? ''].filter(Boolean).join('\n');
  const treatment = options.bookInChat
    ? card.actions.map((a) => prefillTreatment(a.href)).find((id) => id !== null)
    : undefined;
  if (treatment) {
    return {
      kind: 'reply',
      body,
      button: 'Reservar aquí',
      id: `${BOOK_CHOICE_PREFIX}${treatment}`,
    };
  }
  const action = card.actions
    .map((a) => ({ label: a.label, url: absoluteHref(a.href, publicWebUrl) }))
    .find((a) => a.url !== null);
  return action
    ? { kind: 'link', body, button: buttonText(action.label), url: action.url! }
    : { kind: 'text', body };
}
