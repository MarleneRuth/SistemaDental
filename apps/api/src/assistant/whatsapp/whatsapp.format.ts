import { isSafeAssistantHref, type AssistantReply } from '@sistema-dental/contracts';
import { BUTTON_TEXT_MAX } from './whatsapp.client';

/** Un mensaje para enviar por WhatsApp: texto, o texto con un botón que abre un enlace. */
export type OutgoingMessage =
  { kind: 'text'; body: string } | { kind: 'link'; body: string; button: string; url: string };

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

/**
 * Respuesta del asistente → mensajes de WhatsApp. El texto va tal cual (ya es texto plano y
 * saneado); los enlaces sueltos van al final del texto y cada tarjeta es un mensaje con su botón.
 */
export function toWhatsappMessages(reply: AssistantReply, publicWebUrl: string): OutgoingMessage[] {
  const links = reply.links
    .map((link) => ({ label: link.label, url: absoluteHref(link.href, publicWebUrl) }))
    .filter((link): link is { label: string; url: string } => link.url !== null)
    .map((link) => `• ${link.label}: ${link.url}`);
  const out: OutgoingMessage[] = [
    { kind: 'text', body: [reply.text, ...(links.length ? ['', ...links] : [])].join('\n') },
  ];
  for (const card of reply.cards) {
    const body = [`*${card.title}*`, card.subtitle ?? '', card.text ?? '']
      .filter(Boolean)
      .join('\n');
    const action = card.actions
      .map((a) => ({ label: a.label, url: absoluteHref(a.href, publicWebUrl) }))
      .find((a) => a.url !== null);
    out.push(
      action
        ? { kind: 'link', body, button: buttonText(action.label), url: action.url! }
        : { kind: 'text', body },
    );
  }
  return out;
}
