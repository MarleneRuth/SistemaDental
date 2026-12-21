import Anthropic from '@anthropic-ai/sdk';
import {
  LlmError,
  type LlmContentBlock,
  type LlmMessage,
  type LlmProvider,
  type LlmRequest,
  type LlmResponse,
  type LlmStopReason,
  type LlmTextBlock,
  type LlmToolUseBlock,
} from './llm-provider';

export interface AnthropicProviderOptions {
  model: string;
  effort: 'low' | 'medium' | 'high';
  /** Sin clave, el SDK usa sus credenciales por defecto (solo desarrollo). */
  apiKey?: string;
  /** Workspace de Anthropic, solo si la clave no pertenece a uno (cabecera `anthropic-workspace-id`). */
  workspaceId?: string;
  /** Tiempo máximo por intento, en ms. */
  timeoutMs: number;
}

/** Parte del cliente que se usa: permite probar el adaptador sin red. */
export interface AnthropicMessagesClient {
  messages: {
    create(
      body: Anthropic.MessageCreateParamsNonStreaming,
      options?: { signal?: AbortSignal },
    ): Promise<Anthropic.Message>;
  };
}

/**
 * Proveedor Anthropic (Messages API), V-34 PROPUESTA. Modelo por defecto Claude Haiku 5.5:
 * - Pensamiento adaptativo con esfuerzo bajo (en Haiku 5.5 se controla con `effort`).
 * - Sin `temperature` ni `tool_choice` forzado: el modelo decide cuándo usar una herramienta.
 * - Los bloques del asistente vuelven sin cambios (`providerContent`), incluido el razonamiento.
 * - El prefijo fijo (herramientas + instrucciones) se marca para la caché.
 * - Un intento con reintentos del SDK; el plazo total del turno lo controla el asistente.
 */
export class AnthropicLlmProvider implements LlmProvider {
  readonly name = 'anthropic';
  private readonly client: AnthropicMessagesClient;

  constructor(
    private readonly options: AnthropicProviderOptions,
    client?: AnthropicMessagesClient,
  ) {
    this.client =
      client ??
      new Anthropic({
        ...(options.apiKey ? { apiKey: options.apiKey } : {}),
        ...(options.workspaceId
          ? { defaultHeaders: { 'anthropic-workspace-id': options.workspaceId } }
          : {}),
        timeout: options.timeoutMs,
        maxRetries: 1,
      });
  }

  async complete(request: LlmRequest, signal: AbortSignal): Promise<LlmResponse> {
    const body: Anthropic.MessageCreateParamsNonStreaming = {
      model: this.options.model,
      max_tokens: request.maxTokens,
      thinking: { type: 'adaptive' },
      output_config: { effort: this.options.effort },
      system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
      tools: request.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
      })),
      messages: request.messages.map(toParam),
    };

    let message: Anthropic.Message;
    try {
      message = await this.client.messages.create(body, { signal });
    } catch (error) {
      throw classify(error);
    }

    const content: Array<LlmTextBlock | LlmToolUseBlock> = [];
    for (const block of message.content) {
      if (block.type === 'text') {
        content.push({ type: 'text', text: block.text });
      } else if (block.type === 'tool_use') {
        content.push({ type: 'tool_use', id: block.id, name: block.name, input: block.input });
      }
      // Los bloques de razonamiento no van al asistente: viajan en providerContent.
    }
    return {
      content,
      stopReason: stopReasonOf(message.stop_reason),
      usage: {
        inputTokens:
          message.usage.input_tokens +
          (message.usage.cache_read_input_tokens ?? 0) +
          (message.usage.cache_creation_input_tokens ?? 0),
        outputTokens: message.usage.output_tokens,
      },
      providerContent: message.content,
    };
  }
}

function toParam(message: LlmMessage): Anthropic.MessageParam {
  if (message.role === 'assistant' && Array.isArray(message.providerContent)) {
    return {
      role: 'assistant',
      content: message.providerContent as Anthropic.ContentBlockParam[],
    };
  }
  return { role: message.role, content: message.content.map(blockToParam) };
}

function blockToParam(block: LlmContentBlock): Anthropic.ContentBlockParam {
  switch (block.type) {
    case 'text':
      return { type: 'text', text: block.text };
    case 'tool_use':
      return { type: 'tool_use', id: block.id, name: block.name, input: block.input };
    case 'tool_result':
      return {
        type: 'tool_result',
        tool_use_id: block.toolUseId,
        content: block.content,
        ...(block.isError ? { is_error: true } : {}),
      };
  }
}

function stopReasonOf(reason: Anthropic.StopReason | null): LlmStopReason {
  switch (reason) {
    case 'end_turn':
    case 'tool_use':
    case 'max_tokens':
    case 'refusal':
      return reason;
    default:
      return 'other';
  }
}

/** Traduce los errores tipados del SDK. Nunca copia el cuerpo de la respuesta del proveedor. */
export function classify(error: unknown): LlmError {
  if (error instanceof LlmError) {
    return error;
  }
  if (error instanceof Anthropic.APIUserAbortError) {
    return new LlmError('timeout', 'Se agotó el plazo del asistente.');
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new LlmError('timeout', 'El proveedor del asistente tardó demasiado.');
  }
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return new LlmError('auth', 'El proveedor rechazó la credencial del asistente.', error.status);
  }
  if (
    error instanceof Anthropic.RateLimitError ||
    error instanceof Anthropic.PaymentRequiredError
  ) {
    return new LlmError('rate_limit', 'El proveedor limitó el uso del asistente.', error.status);
  }
  if (
    error instanceof Anthropic.BadRequestError ||
    error instanceof Anthropic.UnprocessableEntityError ||
    error instanceof Anthropic.NotFoundError
  ) {
    return new LlmError(
      'bad_request',
      'El proveedor rechazó el pedido del asistente.',
      error.status,
    );
  }
  if (error instanceof Anthropic.APIError) {
    return new LlmError(
      'unavailable',
      'El proveedor del asistente no está disponible.',
      error.status,
    );
  }
  if (error instanceof Anthropic.AnthropicError) {
    return new LlmError('auth', 'Falta la credencial del proveedor del asistente.');
  }
  return new LlmError('unavailable', 'Fallo inesperado del proveedor del asistente.');
}
