import { TOOL } from '../assistant.tools';
import type {
  LlmMessage,
  LlmProvider,
  LlmRequest,
  LlmResponse,
  LlmToolUseBlock,
} from './llm-provider';

/** Paso del guion: una respuesta, un error a lanzar, o una función (para demoras y casos raros). */
export type ScriptStep =
  | LlmResponse
  | Error
  | ((request: LlmRequest, signal: AbortSignal) => LlmResponse | Promise<LlmResponse>);

const NO_USAGE = { inputTokens: 0, outputTokens: 0 };

export function textResponse(text: string, usage = NO_USAGE): LlmResponse {
  return { content: [{ type: 'text', text }], stopReason: 'end_turn', usage };
}

export function toolResponse(
  calls: Array<{ name: string; input: unknown; id?: string }>,
  usage = NO_USAGE,
): LlmResponse {
  return {
    content: calls.map((call, i) => ({
      type: 'tool_use',
      id: call.id ?? `toolu_${i}_${call.name}`,
      name: call.name,
      input: call.input,
    })),
    stopReason: 'tool_use',
    usage,
  };
}

/**
 * Proveedor guionado (V-34): NO llama a ninguna red ni cuesta nada. La validación del entorno
 * impide usarlo en producción.
 * - En pruebas: responde los pasos de `enqueue` en orden y guarda cada pedido para revisarlo.
 * - En desarrollo (`demo: true`) y sin guion: una demostración fija por palabras clave que usa
 *   las herramientas reales (tratamientos, días, horarios, datos del consultorio), así se puede
 *   probar todo el recorrido sin clave. Sus textos empiezan con «Modo de prueba».
 */
export class ScriptedLlmProvider implements LlmProvider {
  readonly name = 'scripted';
  readonly requests: LlmRequest[] = [];
  private readonly queue: ScriptStep[] = [];

  constructor(private readonly options: { demo?: boolean } = {}) {}

  enqueue(...steps: ScriptStep[]): this {
    this.queue.push(...steps);
    return this;
  }

  get pending(): number {
    return this.queue.length;
  }

  reset(): void {
    this.queue.length = 0;
    this.requests.length = 0;
  }

  async complete(request: LlmRequest, signal: AbortSignal): Promise<LlmResponse> {
    signal.throwIfAborted();
    this.requests.push(structuredClone(request));
    const step = this.queue.shift();
    if (step instanceof Error) {
      throw step;
    }
    if (typeof step === 'function') {
      return step(request, signal);
    }
    if (step) {
      return step;
    }
    return this.options.demo
      ? demoStep(request.messages)
      : textResponse('Modo de prueba: no hay más respuestas guionadas.');
  }
}

// ---------------------------------------------------------------------------------------------
// Demostración sin IA (solo desarrollo)
// ---------------------------------------------------------------------------------------------

const DEMO_HELP =
  'Modo de prueba (sin IA real): pregúntame por tratamientos, horarios libres, precios o la dirección.';

function normalized(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Herramientas ya usadas en el turno actual (desde el último mensaje de texto del paciente). */
function turnToolCalls(messages: LlmMessage[]): Array<LlmToolUseBlock & { result: unknown }> {
  let start = 0;
  messages.forEach((message, i) => {
    if (message.role === 'user' && message.content.some((b) => b.type === 'text')) {
      start = i;
    }
  });
  const calls: Array<LlmToolUseBlock & { result: unknown }> = [];
  for (let i = start; i < messages.length; i++) {
    for (const block of messages[i]!.content) {
      if (block.type === 'tool_use') {
        calls.push({ ...block, result: undefined });
      } else if (block.type === 'tool_result') {
        const call = calls.find((c) => c.id === block.toolUseId);
        if (call) {
          try {
            call.result = block.isError ? null : JSON.parse(block.content);
          } catch {
            call.result = null;
          }
        }
      }
    }
  }
  return calls;
}

function lastUserText(messages: LlmMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const text = messages[i]!.content.find((b) => b.type === 'text');
    if (messages[i]!.role === 'user' && text?.type === 'text') {
      return normalized(text.text);
    }
  }
  return '';
}

function demoStep(messages: LlmMessage[]): LlmResponse {
  const calls = turnToolCalls(messages);
  const last = calls.at(-1);
  const result = (name: string) => calls.find((c) => c.name === name)?.result as never;

  if (!last) {
    const text = lastUserText(messages);
    if (/horario|dia|disponib|cuando|turno|libre/.test(text)) {
      // Dos llamadas en la misma ronda: así el recorrido cabe en el límite de rondas del servicio.
      return toolResponse([
        { name: TOOL.days, input: {} },
        { name: TOOL.treatments, input: {} },
      ]);
    }
    if (/tratamiento|servicio|limpieza|ortodon|exodon|protesis|que hacen/.test(text)) {
      return toolResponse([{ name: TOOL.treatments, input: {} }]);
    }
    if (/precio|cuesta|cuanto|anticipo|direccion|donde|ubicacion/.test(text)) {
      return toolResponse([{ name: TOOL.clinic, input: {} }]);
    }
    return textResponse(DEMO_HELP);
  }

  const days = result(TOOL.days) as { dias?: Array<{ fecha: string }> } | undefined;
  const slots = result(TOOL.slots) as { horarios?: Array<{ inicio: string }> } | undefined;
  const treatments = result(TOOL.treatments) as
    { tratamientos?: Array<{ id: string }> } | undefined;

  const ids = (treatments?.tratamientos ?? []).map((t) => t.id);
  const firstSlot = slots?.horarios?.[0];

  switch (last.name) {
    case TOOL.treatments: {
      if (ids.length === 0) {
        return textResponse('Modo de prueba: el consultorio no tiene tratamientos activos.');
      }
      if (days) {
        const first = days.dias?.[0]?.fecha;
        return first
          ? toolResponse([{ name: TOOL.slots, input: { fecha: first } }])
          : textResponse('Modo de prueba: no encontré días con horarios libres.');
      }
      return toolResponse([{ name: TOOL.showTreatments, input: { ids: ids.slice(0, 3) } }]);
    }
    case TOOL.slots:
      return firstSlot && ids[0]
        ? toolResponse([
            { name: TOOL.showSlot, input: { tratamientoId: ids[0], inicio: firstSlot.inicio } },
          ])
        : textResponse('Modo de prueba: ese día ya no tiene horarios libres.');
    case TOOL.showSlot:
      return textResponse(
        'Modo de prueba: este es el primer horario libre. Pulsa el botón para seguir con la reserva.',
      );
    case TOOL.showTreatments:
      return textResponse(
        'Modo de prueba: estos son algunos tratamientos. Pulsa uno para empezar tu reserva.',
      );
    case TOOL.clinic: {
      const info = last.result as { precioConsultaBs?: string; anticipoBs?: string } | null;
      return textResponse(
        info?.precioConsultaBs
          ? `Modo de prueba: la consulta cuesta Bs ${info.precioConsultaBs} y el anticipo es de Bs ${info.anticipoBs}.`
          : 'Modo de prueba: no pude leer los datos del consultorio.',
      );
    }
    default:
      return textResponse(DEMO_HELP);
  }
}
