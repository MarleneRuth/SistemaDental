/**
 * Cliente mínimo de la Cloud API de WhatsApp (Graph API de Meta), V-35 PROPUESTA.
 *
 * Solo lo que usa el bot: texto, botón con enlace, plantilla de prueba y «leído». Nunca escribe en
 * los logs el texto, el número ni el token: un error lleva solo el estado HTTP y el código de Meta
 * (no el mensaje de Meta, que puede repetir datos del pedido).
 */
export interface WhatsappClientOptions {
  baseUrl: string;
  graphVersion: string;
  phoneNumberId: string;
  accessToken: string;
  /** Por defecto, `fetch` global. Las pruebas pasan uno falso. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class WhatsappApiError extends Error {
  constructor(
    readonly status: number,
    /** Código de error de Meta (p. ej. 131047: fuera de la ventana de 24 h). */
    readonly metaCode: number | undefined,
  ) {
    super(`WhatsApp Cloud API: HTTP ${status}${metaCode ? ` (código ${metaCode})` : ''}`);
    this.name = 'WhatsappApiError';
  }
}

/** Límites de Meta: texto 4096, cuerpo interactivo 1024, texto del botón con enlace 20. */
export const TEXT_MAX = 4096;
export const INTERACTIVE_BODY_MAX = 1024;
export const BUTTON_TEXT_MAX = 20;

export class WhatsappClient {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: WhatsappClientOptions) {
    this.fetchFn = options.fetch ?? fetch;
  }

  sendText(to: string, body: string): Promise<string> {
    return this.post({
      to,
      type: 'text',
      text: { body: clip(body, TEXT_MAX), preview_url: false },
    });
  }

  /** Mensaje con un botón que abre un enlace (`cta_url`). El enlace lo arma el servidor. */
  sendLinkButton(to: string, body: string, buttonText: string, url: string): Promise<string> {
    return this.post({
      to,
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        body: { text: clip(body, INTERACTIVE_BODY_MAX) },
        action: {
          name: 'cta_url',
          parameters: { display_text: clip(buttonText, BUTTON_TEXT_MAX), url },
        },
      },
    });
  }

  /** Plantilla aprobada por Meta (la consola la usa para probar el token con `hello_world`). */
  sendTemplate(to: string, name: string, language: string): Promise<string> {
    return this.post({ to, type: 'template', template: { name, language: { code: language } } });
  }

  /** Marca como leído el mensaje recibido. Si falla, no importa. */
  async markRead(messageId: string): Promise<void> {
    await this.request(`${this.options.phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
    }).catch(() => undefined);
  }

  private async post(message: Record<string, unknown>): Promise<string> {
    const data = (await this.request(`${this.options.phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...message,
    })) as { messages?: Array<{ id: string }> };
    return data.messages?.[0]?.id ?? '';
  }

  /** Llamada genérica a la Graph API; también la usa la herramienta de consola. */
  async request(
    path: string,
    body?: unknown,
    method: 'GET' | 'POST' = body === undefined ? 'GET' : 'POST',
  ): Promise<unknown> {
    const url = `${this.options.baseUrl.replace(/\/$/, '')}/${this.options.graphVersion}/${path}`;
    const res = await this.fetchFn(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.options.accessToken}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 15_000),
    });
    const data: unknown = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = (data as { error?: { code?: unknown } }).error?.code;
      throw new WhatsappApiError(res.status, typeof code === 'number' ? code : undefined);
    }
    return data;
  }
}

export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
