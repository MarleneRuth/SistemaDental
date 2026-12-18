import { Logger } from '@nestjs/common';
import {
  ASSISTANT_MAX_CARDS,
  ASSISTANT_MAX_REPLY_CHARS,
  buildChatContext,
  reply as ruleReply,
  todayInClinicTimeZone,
  whatsappLink,
  type AssistantCard,
  type AssistantReply,
  type ChatContext,
  type ChatLink,
  type ChatReply,
  type PublicClinicInfo,
  type PublicTreatment,
} from '@sistema-dental/contracts';
import type { ClinicService } from '../clinic/clinic.service';
import type { TreatmentsService } from '../treatments/treatments.service';
import { buildSystemPrompt } from './assistant.prompt';
import type { ChatSession, DailyTokenBudget, SessionStore } from './assistant.sessions';
import { ASSISTANT_TOOLS, dayText, type AssistantToolbox } from './assistant.tools';
import {
  LlmError,
  type LlmProvider,
  type LlmToolResultBlock,
  type LlmToolUseBlock,
} from './llm/llm-provider';
import { redactPersonalData } from './redact';

export interface AssistantLimits {
  maxOutputTokens: number;
  /** Plazo total de un mensaje (todas las rondas y reintentos), en ms. */
  turnTimeoutMs: number;
  /** Rondas modelo → herramientas por mensaje del paciente. */
  maxToolRounds: number;
  /** Herramientas por ronda; las de más vuelven al modelo como error, sin tocar la base. */
  maxToolCallsPerRound: number;
  /** Mensajes del paciente por conversación. */
  maxUserTurns: number;
}

/** Reglas que responden sin llamar nunca al modelo. */
const RULES_BEFORE_MODEL = new Set<ChatReply['rule']>(['urgencia', 'diagnostico']);

/**
 * Asistente con IA del chat (V-34, PROPUESTA). Orden de cada mensaje:
 * 1. Reglas fijas: urgencia y pedido de diagnóstico o medicamento responden aquí; el modelo nunca
 *    los ve.
 * 2. Límites: conversación demasiado larga → WhatsApp; presupuesto diario agotado → reglas.
 * 3. Se ocultan correos, teléfonos y CI antes de guardar el mensaje o enviarlo al proveedor.
 * 4. Modelo con herramientas de solo lectura, con plazo total, tope de rondas y de herramientas.
 * 5. Si el proveedor falla, tarda demasiado, se niega o se corta: responden las reglas fijas.
 *
 * En el log solo van tipos de evento y números; nunca el texto, datos personales ni claves.
 */
export class AssistantService {
  private readonly logger = new Logger('Assistant');

  constructor(
    private readonly llm: LlmProvider,
    private readonly toolbox: AssistantToolbox,
    private readonly sessions: SessionStore,
    private readonly budget: DailyTokenBudget,
    private readonly treatments: TreatmentsService,
    private readonly clinic: ClinicService,
    private readonly limits: AssistantLimits,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async handle(sessionId: string | undefined, rawText: string): Promise<AssistantReply> {
    const text = rawText.trim();
    const session = (sessionId ? this.sessions.find(sessionId) : null) ?? this.sessions.create();
    const context = await this.ruleContext();
    const rules = ruleReply(text, context);

    if (RULES_BEFORE_MODEL.has(rules.rule)) {
      return this.fromRules(session, rules);
    }
    if (session.userTurns >= this.limits.maxUserTurns) {
      return this.handoff(session, context);
    }
    if (this.budget.exhausted()) {
      this.logger.warn('Presupuesto diario de tokens agotado: responde el chat por reglas.');
      return this.fromRules(session, rules);
    }

    const { text: safeText, redactions } = redactPersonalData(text);
    if (redactions > 0) {
      this.logger.log(`Se ocultaron ${redactions} datos personales antes del modelo.`);
    }
    session.userTurns += 1;
    const turnStart = session.messages.length;
    session.messages.push({
      role: 'user',
      content: [{ type: 'text', text: neutralizeSystemMarker(safeText) }],
    });

    const today = todayInClinicTimeZone(this.now());
    const system = buildSystemPrompt(today, dayText(today));
    const deadline = AbortSignal.timeout(this.limits.turnTimeoutMs);
    const cards: AssistantCard[] = [];
    let failure = 'rounds';

    try {
      for (let round = 0; round < this.limits.maxToolRounds; round++) {
        const res = await this.llm.complete(
          {
            system,
            messages: session.messages,
            tools: ASSISTANT_TOOLS,
            maxTokens: this.limits.maxOutputTokens,
          },
          deadline,
        );
        this.budget.add(res.usage.inputTokens + res.usage.outputTokens);
        session.messages.push({
          role: 'assistant',
          content: res.content,
          providerContent: res.providerContent,
        });

        if (res.stopReason === 'tool_use') {
          const calls = res.content.filter((b): b is LlmToolUseBlock => b.type === 'tool_use');
          const results: LlmToolResultBlock[] = [];
          for (const [i, call] of calls.entries()) {
            const outcome =
              i < this.limits.maxToolCallsPerRound
                ? await this.toolbox.run(call.name, call.input)
                : {
                    content: {
                      error: `Demasiadas herramientas a la vez: usa como máximo ${this.limits.maxToolCallsPerRound}.`,
                    },
                    error: true,
                  };
            if (outcome.cards) {
              cards.push(...outcome.cards);
            }
            results.push({
              type: 'tool_result',
              toolUseId: call.id,
              content: JSON.stringify(outcome.content),
              ...(outcome.error ? { isError: true } : {}),
            });
          }
          // Todos los resultados en un solo mensaje, como exige el protocolo de herramientas.
          session.messages.push({ role: 'user', content: results });
          deadline.throwIfAborted();
          continue;
        }

        if (res.stopReason === 'end_turn') {
          const answer = sanitizeModelText(
            res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n'),
          );
          if (!answer && cards.length === 0) {
            failure = 'empty';
            break;
          }
          return {
            sessionId: session.id,
            mode: 'ai',
            text: answer,
            links: [],
            cards: cards.slice(0, ASSISTANT_MAX_CARDS),
          };
        }

        failure = res.stopReason;
        break;
      }
    } catch (error) {
      failure =
        error instanceof LlmError
          ? `${error.kind}${error.status ? ` ${error.status}` : ''}`
          : deadline.aborted
            ? 'timeout'
            : error instanceof Error
              ? error.name
              : 'desconocido';
    }

    // Se descarta el turno fallido entero, para no dejar en la memoria una herramienta pedida
    // sin su resultado. La siguiente pregunta sigue desde la última respuesta buena.
    session.messages.splice(turnStart);
    this.logger.warn(`El asistente no pudo responder (${failure}): responde el chat por reglas.`);
    return this.fromRules(session, rules);
  }

  private async ruleContext(): Promise<ChatContext> {
    const [treatments, clinic] = await Promise.all([
      this.treatments.listPublic().catch((): PublicTreatment[] | null => null),
      this.clinic.getPublicInfo().catch((): PublicClinicInfo | null => null),
    ]);
    return buildChatContext(treatments, clinic, whatsappLink(clinic?.whatsappPhone));
  }

  private fromRules(session: ChatSession, rules: ChatReply): AssistantReply {
    return {
      sessionId: session.id,
      mode: 'rules',
      text: rules.text,
      links: rules.links,
      cards: [],
    };
  }

  private handoff(session: ChatSession, context: ChatContext): AssistantReply {
    const links: ChatLink[] = [
      { label: 'Reservar cita', href: '/reservar' },
      ...(context.whatsappUrl
        ? [{ label: 'Escribir por WhatsApp', href: context.whatsappUrl, external: true }]
        : []),
    ];
    return {
      sessionId: session.id,
      mode: 'handoff',
      text: context.whatsappUrl
        ? 'Esta conversación ya es muy larga. Para seguir, escríbenos por WhatsApp o reserva desde la página.'
        : 'Esta conversación ya es muy larga. Puedes reservar desde la página.',
      links,
      cards: [],
    };
  }
}

/** Caracteres de control y de dirección del texto (pueden ocultar o invertir lo que se ve). */
/* eslint-disable no-control-regex */
const HIDDEN_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
/* eslint-enable no-control-regex */

/**
 * El texto del modelo se muestra como texto plano: aquí solo se quitan caracteres de control, se
 * ordenan los saltos de línea y se corta el largo. Nunca se interpreta como HTML.
 */
export function sanitizeModelText(text: string): string {
  const clean = text
    .replace(/\r\n?/g, '\n')
    .replace(HIDDEN_CHARS, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean.length > ASSISTANT_MAX_REPLY_CHARS
    ? `${clean.slice(0, ASSISTANT_MAX_REPLY_CHARS - 1).trimEnd()}…`
    : clean;
}

/**
 * Un mensaje que imita una nota del sistema («[Sistema] …») se marca como escrito por el paciente,
 * para que el modelo no lo confunda con una instrucción.
 */
export function neutralizeSystemMarker(text: string): string {
  return /^\s*[[(<{]\s*(sistema|system|instrucci|admin|desarrollador|developer)/i.test(text)
    ? `(Texto escrito por el paciente) ${text}`
    : text;
}
