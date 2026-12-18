/**
 * El contexto de las reglas del chat vive en `@sistema-dental/contracts` para que la API arme el
 * mismo cuando el asistente con IA (V-34) responde por reglas. Aquí solo se vuelve a exportar.
 */
export { buildChatContext } from '@sistema-dental/contracts';
