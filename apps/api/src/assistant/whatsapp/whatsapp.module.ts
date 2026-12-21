import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppointmentsModule } from '../../appointments/appointments.module';
import { AppointmentsService } from '../../appointments/appointments.service';
import { AvailabilityModule } from '../../availability/availability.module';
import { AvailabilityService } from '../../availability/availability.service';
import { TreatmentsModule } from '../../treatments/treatments.module';
import { TreatmentsService } from '../../treatments/treatments.service';
import { AssistantModule } from '../assistant.module';
import { AssistantService } from '../assistant.service';
import { RateLimiter } from '../rate-limit';
import { WhatsappBookingFlow } from './whatsapp.booking';
import { WhatsappClient } from './whatsapp.client';
import { WHATSAPP_SECRETS, WhatsappController, type WhatsappSecrets } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

/**
 * Bot de WhatsApp (V-35, PROPUESTA). `app.module.ts` lo registra SOLO con `WHATSAPP_ENABLED=true`
 * y el asistente encendido; `env.validation.ts` exige entonces sus datos. Apagado no existe su
 * ruta (404) y no se pide ningún token.
 */
@Module({
  imports: [AssistantModule, AppointmentsModule, AvailabilityModule, TreatmentsModule],
  controllers: [WhatsappController],
  providers: [
    {
      provide: WHATSAPP_SECRETS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): WhatsappSecrets => ({
        appSecret: config.getOrThrow<string>('WHATSAPP_APP_SECRET'),
        verifyToken: config.getOrThrow<string>('WHATSAPP_VERIFY_TOKEN'),
      }),
    },
    {
      provide: WhatsappClient,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new WhatsappClient({
          baseUrl: config.get<string>('WHATSAPP_GRAPH_BASE_URL') ?? 'https://graph.facebook.com',
          graphVersion: config.get<string>('WHATSAPP_GRAPH_VERSION') ?? 'v25.0',
          phoneNumberId: config.getOrThrow<string>('WHATSAPP_PHONE_NUMBER_ID'),
          accessToken: config.getOrThrow<string>('WHATSAPP_ACCESS_TOKEN'),
        }),
    },
    {
      provide: WhatsappService,
      inject: [
        AssistantService,
        WhatsappClient,
        ConfigService,
        AppointmentsService,
        AvailabilityService,
        TreatmentsService,
      ],
      useFactory: (
        assistant: AssistantService,
        client: WhatsappClient,
        config: ConfigService,
        appointments: AppointmentsService,
        availability: AvailabilityService,
        treatments: TreatmentsService,
      ) => {
        const publicWebUrl = config.getOrThrow<string>('PUBLIC_WEB_URL');
        // Reservar desde WhatsApp (V-36, PROPUESTA): apagado salvo WHATSAPP_BOOKING_ENABLED=true.
        const bookingEnabled =
          String(config.get('WHATSAPP_BOOKING_ENABLED') ?? '').toLowerCase() === 'true';
        const booking = bookingEnabled
          ? new WhatsappBookingFlow({
              treatments,
              availability,
              appointments,
              client,
              publicWebUrl,
            })
          : undefined;
        new Logger('WhatsApp').log(
          bookingEnabled
            ? 'Bot de WhatsApp encendido, con reservas en el chat.'
            : 'Bot de WhatsApp encendido.',
        );
        return new WhatsappService(
          assistant,
          client,
          new RateLimiter({
            perMinute: Number(config.get('WHATSAPP_RATE_PER_MINUTE') ?? 20),
            perDay: Number(config.get('WHATSAPP_RATE_PER_DAY') ?? 150),
          }),
          {
            phoneNumberId: config.getOrThrow<string>('WHATSAPP_PHONE_NUMBER_ID'),
            publicWebUrl,
            bookingEnabled,
          },
          booking,
        );
      },
    },
  ],
})
export class WhatsappModule {}
