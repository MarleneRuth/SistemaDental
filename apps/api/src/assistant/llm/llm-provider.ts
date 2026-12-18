/**
 * Interfaz del proveedor del modelo (V-34, PROPUESTA). El asistente solo conoce estos tipos; cada
 * proveedor (Anthropic o el guionado de pruebas y desarrollo) los traduce a su API.
 */

/** Herramienta que el modelo puede pedir. `inputSchema` es JSON Schema. */
export interface LlmTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface LlmTextBlock {
  type: 'text';
  text: string;
}

export interface LlmToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: unknown;
}

export interface LlmToolResultBlock {
  type: 'tool_result';
  toolUseId: string;
  /** JSON serializado. Solo datos públicos del consultorio. */
  content: string;
  isError?: boolean;
}

export type LlmContentBlock = LlmTextBlock | LlmToolUseBlock | LlmToolResultBlock;

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: LlmContentBlock[];
  /**
   * Solo en turnos del asistente: los bloques tal como los devolvió el proveedor. Anthropic exige
   * recibir de vuelta sin cambios sus bloques de razonamiento en los turnos con herramientas.
   */
  providerContent?: unknown;
}

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  tools: LlmTool[];
  maxTokens: number;
}

/**
 * - `end_turn`: terminó la respuesta.
 * - `tool_use`: espera el resultado de una o más herramientas.
 * - `max_tokens`, `refusal`, `other`: el asistente los trata como fallo (respaldo por reglas).
 */
export type LlmStopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'other';

export interface LlmResponse {
  content: Array<LlmTextBlock | LlmToolUseBlock>;
  stopReason: LlmStopReason;
  usage: { inputTokens: number; outputTokens: number };
  providerContent?: unknown;
}

/**
 * Fallo del proveedor ya clasificado. El mensaje nunca lleva la clave ni el texto de la conversación,
 * y el asistente solo registra `kind` y `status`.
 */
export class LlmError extends Error {
  constructor(
    readonly kind: 'auth' | 'rate_limit' | 'unavailable' | 'bad_request' | 'timeout',
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

export interface LlmProvider {
  /** Nombre para el log, sin datos sensibles. */
  readonly name: string;
  complete(request: LlmRequest, signal: AbortSignal): Promise<LlmResponse>;
}

export const LLM_PROVIDER = Symbol('LLM_PROVIDER');
