import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule } from '@nestjs/config';
import { AppointmentsModule } from './appointments/appointments.module';
import { AssistantModule } from './assistant/assistant.module';
import { WhatsappModule } from './assistant/whatsapp/whatsapp.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { AvailabilityModule } from './availability/availability.module';
import { ClinicModule } from './clinic/clinic.module';
import { envValidationSchema } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { PatientsModule } from './patients/patients.module';
import { TreatmentsModule } from './treatments/treatments.module';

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

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validationSchema: envValidationSchema,
    }),
    DatabaseModule,
    AppointmentsModule,
    AuditModule,
    AuthModule,
    HealthModule,
    TreatmentsModule,
    AvailabilityModule,
    ClinicModule,
    PatientsModule,
    // Asistente con IA del chat (V-34, PROPUESTA): solo con ASSISTANT_ENABLED=true.
    ConditionalModule.registerWhen(AssistantModule, isAssistantEnabled, { debug: false }),
    // Bot de WhatsApp (V-35, PROPUESTA): solo con WHATSAPP_ENABLED=true y el asistente encendido.
    ConditionalModule.registerWhen(WhatsappModule, isWhatsappEnabled, { debug: false }),
  ],
})
export class AppModule {}
