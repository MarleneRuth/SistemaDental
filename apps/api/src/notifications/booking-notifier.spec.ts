import type { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { TelegramBookingNotifier, formatBookingNotice } from './booking-notifier';

const TOKEN = '123456:TOKEN-DE-PRUEBA';
const notice = {
  appointmentId: '00000000-0000-0000-0000-000000000001',
  patientName: 'Paciente Inventado',
  treatmentName: 'Limpieza',
  startsAt: '2030-03-05T13:00:00.000Z', // 09:00 en La Paz
  depositCents: 3000,
};

function notifierWith(env: Record<string, string | undefined>) {
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;
  const notifier = new TelegramBookingNotifier(config);
  notifier.onModuleInit();
  return notifier;
}

describe('aviso de reservas por Telegram (V-33)', () => {
  const fetchMock = jest.fn();
  let warn: jest.SpyInstance;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('el mensaje trae paciente, tratamiento, hora de La Paz y anticipo, sin CI ni celular', () => {
    const text = formatBookingNotice(notice);
    expect(text).toContain('Paciente: Paciente Inventado');
    expect(text).toContain('Tratamiento: Limpieza');
    expect(text).toContain('09:00');
    expect(text).toContain('Bs 30,00');
  });

  it('envía a la API de Telegram con el chat configurado', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
    const notifier = notifierWith({
      TELEGRAM_NOTIFICATIONS: 'true',
      TELEGRAM_BOT_TOKEN: TOKEN,
      TELEGRAM_CHAT_ID: '987654',
    });
    await notifier.notifyNewBooking(notice);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    const body = JSON.parse(String(init.body)) as { chat_id: string; text: string };
    expect(body.chat_id).toBe('987654');
    expect(body.text).toContain('Paciente Inventado');
  });

  it('sin token o sin chat, o en pruebas sin activarlo, no envía nada', async () => {
    for (const env of [
      { TELEGRAM_NOTIFICATIONS: 'true', TELEGRAM_CHAT_ID: '1' },
      { TELEGRAM_NOTIFICATIONS: 'true', TELEGRAM_BOT_TOKEN: TOKEN },
      { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '1' }, // NODE_ENV=test en Jest
      { TELEGRAM_NOTIFICATIONS: 'false', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '1' },
    ]) {
      const notifier = notifierWith(env);
      expect(notifier.active).toBe(false);
      await notifier.notifyNewBooking(notice);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('si Telegram falla no lanza y el log no lleva el token', async () => {
    const notifier = notifierWith({
      TELEGRAM_NOTIFICATIONS: 'true',
      TELEGRAM_BOT_TOKEN: TOKEN,
      TELEGRAM_CHAT_ID: '1',
    });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
    fetchMock.mockRejectedValueOnce(new TypeError(`fetch failed for bot${TOKEN}`));
    await expect(notifier.notifyNewBooking(notice)).resolves.toBeUndefined();
    await expect(notifier.notifyNewBooking(notice)).resolves.toBeUndefined();
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('HTTP 401');
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain('Paciente Inventado');
  });
});
