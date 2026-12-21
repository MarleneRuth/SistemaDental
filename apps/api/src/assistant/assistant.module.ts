import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AvailabilityModule } from '../availability/availability.module';
import { AvailabilityService } from '../availability/availability.service';
import { ClinicModule } from '../clinic/clinic.module';
import { ClinicService } from '../clinic/clinic.service';
import { TreatmentsModule } from '../treatments/treatments.module';
import { TreatmentsService } from '../treatments/treatments.service';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { DailyTokenBudget, SessionStore } from './assistant.sessions';
import { AssistantToolbox } from './assistant.tools';
import { LLM_PROVIDER, type LlmProvider } from './llm/llm-provider';
import { ScriptedLlmProvider } from './llm/scripted.provider';
import { ASSISTANT_RATE_LIMITER, AssistantRateLimitGuard, RateLimiter } from './rate-limit';

/** Límites fijos del prototipo (los configurables están en `config/env.validation.ts`). */
export const ASSISTANT_FIXED_LIMITS = {
  maxToolRounds: 4,
  maxToolCallsPerRound: 3,
  sessionTtlMs: 30 * 60_000,
  maxSessions: 500,
} as const;

/**
 * Asistente con IA del chat (V-34, PROPUESTA). `app.module.ts` lo registra SOLO con
 * `ASSISTANT_ENABLED=true`. Apagado no existen sus rutas, no se carga el SDK del proveedor ni
 * se pide ninguna clave.
 */
@Module({
  imports: [TreatmentsModule, AvailabilityModule, ClinicModule],
  controllers: [AssistantController],
  providers: [
    {
      provide: LLM_PROVIDER,
      inject: [ConfigService],
      useFactory: async (config: ConfigService): Promise<LlmProvider> => {
        const logger = new Logger('Assistant');
        const provider = config.get<string>('ASSISTANT_LLM_PROVIDER') ?? 'anthropic';
        if (provider === 'scripted') {
          logger.log('Asistente con IA encendido con el proveedor guionado (sin red, sin costo).');
          // Sin guion, responde con la demostración por palabras clave (desarrollo y E2E).
          return new ScriptedLlmProvider({ demo: true });
        }
        // El SDK se carga solo aquí: con el asistente apagado nunca se importa.
        const { AnthropicLlmProvider } = await import('./llm/anthropic.provider');
        const model = config.get<string>('ASSISTANT_LLM_MODEL') ?? 'claude-haiku-5-5';
        logger.log(`Asistente con IA encendido (Anthropic, modelo ${model}).`);
        return new AnthropicLlmProvider({
          model,
          effort: config.get<'low' | 'medium' | 'high'>('ASSISTANT_LLM_EFFORT') ?? 'low',
          apiKey: config.get<string>('ASSISTANT_LLM_API_KEY')?.trim() || undefined,
          workspaceId: config.get<string>('ASSISTANT_LLM_WORKSPACE_ID')?.trim() || undefined,
          timeoutMs: Number(config.get('ASSISTANT_TURN_TIMEOUT_MS') ?? 20_000),
        });
      },
    },
    {
      provide: ASSISTANT_RATE_LIMITER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new RateLimiter({
          perMinute: Number(config.get('ASSISTANT_RATE_PER_MINUTE') ?? 10),
          perDay: Number(config.get('ASSISTANT_RATE_PER_DAY') ?? 100),
        }),
    },
    {
      provide: AssistantService,
      inject: [LLM_PROVIDER, TreatmentsService, AvailabilityService, ClinicService, ConfigService],
      useFactory: (
        llm: LlmProvider,
        treatments: TreatmentsService,
        availability: AvailabilityService,
        clinic: ClinicService,
        config: ConfigService,
      ) =>
        new AssistantService(
          llm,
          new AssistantToolbox(treatments, availability, clinic),
          new SessionStore({
            ttlMs: ASSISTANT_FIXED_LIMITS.sessionTtlMs,
            maxSessions: ASSISTANT_FIXED_LIMITS.maxSessions,
          }),
          new DailyTokenBudget(Number(config.get('ASSISTANT_DAILY_TOKEN_BUDGET') ?? 300_000)),
          treatments,
          clinic,
          {
            maxOutputTokens: Number(config.get('ASSISTANT_MAX_OUTPUT_TOKENS') ?? 2048),
            turnTimeoutMs: Number(config.get('ASSISTANT_TURN_TIMEOUT_MS') ?? 20_000),
            maxUserTurns: Number(config.get('ASSISTANT_MAX_TURNS') ?? 20),
            maxToolRounds: ASSISTANT_FIXED_LIMITS.maxToolRounds,
            maxToolCallsPerRound: ASSISTANT_FIXED_LIMITS.maxToolCallsPerRound,
          },
        ),
    },
    AssistantRateLimitGuard,
  ],
  // El bot de WhatsApp (V-35) usa el mismo asistente.
  exports: [AssistantService],
})
export class AssistantModule {}
