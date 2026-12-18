/**
 * Las reglas del chat (T-18) viven en `@sistema-dental/contracts` (`chat-rules.ts`) para que la
 * API use exactamente las mismas antes del asistente con IA (V-34, PROPUESTA). Este archivo solo
 * las vuelve a exportar: el chat del portal sigue funcionando igual que antes.
 */
export {
  MAX_MESSAGE_LENGTH,
  QUICK_REPLIES,
  WELCOME,
  normalizeText,
  reply,
  type ChatContext,
  type ChatLink,
  type ChatReply,
} from '@sistema-dental/contracts';
