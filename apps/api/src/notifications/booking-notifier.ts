import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CLINIC_TIME_ZONE } from '@sistema-dental/contracts';

/** Lo que la doctora necesita saber de una reserva nueva. Sin CI, celular ni correo. */
export interface NewBookingNotice {
  appointmentId: string;
  patientName: string;
  treatmentName: string;
  startsAt: string;
  depositCents: number;
}

/**
 * Puerto de aviso a la doctora cuando un paciente reserva en línea. Nunca debe hacer fallar la
 * reserva: quien lo llama no espera el resultado.
 */
export abstract class BookingNotifier {
  abstract notifyNewBooking(notice: NewBookingNotice): Promise<void>;
}

const TELEGRAM_TIMEOUT_MS = 10_000;

export function formatBookingNotice(notice: NewBookingNotice): string {
  const when = new Intl.DateTimeFormat('es-BO', {
    timeZone: CLINIC_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(notice.startsAt));
  const deposit = (notice.depositCents / 100).toFixed(2).replace('.', ',');
  return [
    '🦷 Nueva reserva en línea',
    '',
    `Paciente: ${notice.patientName}`,
    `Tratamiento: ${notice.treatmentName}`,
    `Fecha: ${when}`,
    `Anticipo: Bs ${deposit} (por pagar)`,
    '',
    'Revisa la agenda del panel para confirmar el pago.',
  ].join('\n');
}

/**
 * Avisa por un bot de Telegram (V-33). Se activa solo si hay `TELEGRAM_BOT_TOKEN` y
 * `TELEGRAM_CHAT_ID`; en pruebas (`NODE_ENV=test`) queda apagado salvo
 * `TELEGRAM_NOTIFICATIONS=true`. En el log nunca va el token ni el contenido del aviso.
 */
@Injectable()
export class TelegramBookingNotifier extends BookingNotifier implements OnModuleInit {
  private readonly logger = new Logger('TelegramNotifier');
  private token: string | undefined;
  private chatId: string | undefined;

  constructor(private readonly config: ConfigService) {
    super();
  }

  onModuleInit(): void {
    const setting = this.config.get<string | boolean | undefined>('TELEGRAM_NOTIFICATIONS');
    const enabled =
      setting === undefined || setting === ''
        ? process.env.NODE_ENV !== 'test'
        : String(setting) === 'true';
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN')?.trim();
    const chatId = this.config.get<string>('TELEGRAM_CHAT_ID')?.trim();
    if (enabled && token && chatId) {
      this.token = token;
      this.chatId = chatId;
      this.logger.log('Avisos de reservas por Telegram activos.');
    }
  }

  get active(): boolean {
    return this.token !== undefined;
  }

  async notifyNewBooking(notice: NewBookingNotice): Promise<void> {
    if (!this.token || !this.chatId) {
      return;
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: this.chatId, text: formatBookingNotice(notice) }),
        signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      });
      if (!res.ok) {
        this.logger.warn(
          `Aviso de reserva ${notice.appointmentId} no enviado (HTTP ${res.status}).`,
        );
      }
    } catch (error) {
      const code = error instanceof Error ? error.name : 'unknown';
      this.logger.warn(`Aviso de reserva ${notice.appointmentId} no enviado (${code}).`);
    }
  }
}
