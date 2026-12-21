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
  /** Espera antes del único reintento por corte de red (pruebas: 0). */
  retryDelayMs?: number;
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
/** Listas y botones de respuesta: 10 filas, título 24, descripción 72; 3 botones. */
export const LIST_ROWS_MAX = 10;
export const ROW_TITLE_MAX = 24;
export const ROW_DESCRIPTION_MAX = 72;
export const REPLY_BUTTONS_MAX = 3;

export interface ListRow {
  id: string;
  title: string;
  description?: string;
}

export interface ReplyButton {
  id: string;
  title: string;
}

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

  /**
   * Lista desplegable (V-36): hasta 10 filas en una sección. Al elegir, el webhook trae
   * `interactive.list_reply.id`. Títulos y descripciones se recortan a los límites de Meta.
   */
  sendList(to: string, body: string, button: string, rows: ListRow[]): Promise<string> {
    return this.post({
      to,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: clip(body, INTERACTIVE_BODY_MAX) },
        action: {
          button: clip(button, BUTTON_TEXT_MAX),
          sections: [
            {
              rows: rows.slice(0, LIST_ROWS_MAX).map((row) => ({
                id: row.id,
                title: clip(row.title, ROW_TITLE_MAX),
                ...(row.description
                  ? { description: clip(row.description, ROW_DESCRIPTION_MAX) }
                  : {}),
              })),
            },
          ],
        },
      },
    });
  }

  /** Hasta 3 botones de respuesta (V-36). Al tocar uno, el webhook trae `button_reply.id`. */
  sendButtons(to: string, body: string, buttons: ReplyButton[]): Promise<string> {
    return this.post({
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: clip(body, INTERACTIVE_BODY_MAX) },
        action: {
          buttons: buttons.slice(0, REPLY_BUTTONS_MAX).map((b) => ({
            type: 'reply',
            reply: { id: b.id, title: clip(b.title, BUTTON_TEXT_MAX) },
          })),
        },
      },
    });
  }

  /** Imagen por enlace público (Meta la descarga: no sirve `localhost`). */
  sendImage(to: string, link: string, caption?: string): Promise<string> {
    return this.post({
      to,
      type: 'image',
      image: { link, ...(caption ? { caption: clip(caption, INTERACTIVE_BODY_MAX) } : {}) },
    });
  }

  /** Imagen ya subida a WhatsApp (`uploadMedia`). */
  sendImageById(to: string, mediaId: string, caption?: string): Promise<string> {
    return this.post({
      to,
      type: 'image',
      image: { id: mediaId, ...(caption ? { caption: clip(caption, INTERACTIVE_BODY_MAX) } : {}) },
    });
  }

  /**
   * Sube un archivo a WhatsApp y devuelve su id (sirve 30 días). Así el servidor manda el QR
   * aunque esté en una dirección que Meta no puede abrir (p. ej. `localhost`).
   */
  async uploadMedia(data: Uint8Array, mimeType: string, filename: string): Promise<string> {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mimeType);
    form.append('file', new Blob([data], { type: mimeType }), filename);
    const res = (await this.request(`${this.options.phoneNumberId}/media`, form)) as {
      id?: unknown;
    };
    if (typeof res.id !== 'string' || !res.id) {
      throw new WhatsappApiError(200, undefined);
    }
    return res.id;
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
    const isForm = body instanceof FormData;
    const send = () =>
      this.fetchFn(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.options.accessToken}`,
          ...(body === undefined || isForm ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 15_000),
      });
    let res: Response;
    try {
      res = await send();
    } catch (error) {
      // Corte de red (`fetch failed` es un TypeError): se reintenta UNA vez. Un tiempo de espera
      // agotado no se reintenta (el mensaje pudo haber salido).
      if (!(error instanceof TypeError)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, this.options.retryDelayMs ?? 500));
      res = await send();
    }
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
