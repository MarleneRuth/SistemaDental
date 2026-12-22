/*
 * Interruptores de funciones opcionales. Van aparte de `app.module.ts` para poder probarlos sin
 * cargar la aplicación, que exige la configuración completa.
 */

/** Mismo criterio que la validación del entorno: solo `true` lo enciende. */
export function isAssistantEnabled(env: NodeJS.ProcessEnv): boolean {
  return (
    String(env.ASSISTANT_ENABLED ?? '')
      .trim()
      .toLowerCase() === 'true'
  );
}

/** Bot de WhatsApp (V-35): necesita también el asistente encendido. */
export function isWhatsappEnabled(env: NodeJS.ProcessEnv): boolean {
  return (
    isAssistantEnabled(env) &&
    String(env.WHATSAPP_ENABLED ?? '')
      .trim()
      .toLowerCase() === 'true'
  );
}
