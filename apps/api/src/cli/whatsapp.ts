import { WhatsappApiError, WhatsappClient } from '../assistant/whatsapp/whatsapp.client';

/**
 * Herramienta de consola del bot de WhatsApp (V-35, PROPUESTA), para la configuración en Meta que
 * se hace una vez. Lee las variables de `.env`; nunca imprime el token.
 *
 *   pnpm --filter @sistema-dental/api whatsapp:cli apps
 *       Apps suscritas a la cuenta de WhatsApp Business (debe aparecer la tuya).
 *   pnpm --filter @sistema-dental/api whatsapp:cli subscribe
 *       Suscribe la cuenta a la app dueña del token (sin esto, los mensajes no llegan al webhook).
 *   pnpm --filter @sistema-dental/api whatsapp:cli send 5917XXXXXXX [plantilla] [idioma]
 *       Envía una plantilla (por defecto `hello_world`, `en_US`) para probar el token.
 */
const USAGE =
  'Uso: whatsapp:cli apps | subscribe | send <número con código de país> [plantilla] [idioma]';

/** Salida normal de la consola (la API no usa `console.log`). */
function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Falta ${name} en .env (ver .env.example).`);
  }
  return value;
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (!command || !['apps', 'subscribe', 'send'].includes(command)) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  const client = new WhatsappClient({
    baseUrl: process.env.WHATSAPP_GRAPH_BASE_URL?.trim() || 'https://graph.facebook.com',
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION?.trim() || 'v25.0',
    phoneNumberId: command === 'send' ? env('WHATSAPP_PHONE_NUMBER_ID') : '',
    accessToken: env('WHATSAPP_ACCESS_TOKEN'),
  });

  if (command === 'apps' || command === 'subscribe') {
    const waba = env('WHATSAPP_BUSINESS_ACCOUNT_ID');
    if (!/^\d{5,30}$/.test(waba)) {
      throw new Error('WHATSAPP_BUSINESS_ACCOUNT_ID debe ser solo dígitos.');
    }
    if (command === 'subscribe') {
      await client.request(`${waba}/subscribed_apps`, {});
      say('Cuenta suscrita a la app del token.');
    }
    const data = (await client.request(`${waba}/subscribed_apps`)) as {
      data?: Array<{ whatsapp_business_api_data?: { name?: string; id?: string } }>;
    };
    const apps = (data.data ?? []).map((a) => a.whatsapp_business_api_data?.name ?? '(sin nombre)');
    say(apps.length ? `Apps suscritas: ${apps.join(', ')}` : 'Ninguna app suscrita.');
    return;
  }

  const [to, template = 'hello_world', language = 'en_US'] = args;
  if (!to || !/^\d{6,20}$/.test(to)) {
    console.error('El número va sin «+» ni espacios, con código de país (p. ej. 5917XXXXXXX).');
    process.exitCode = 1;
    return;
  }
  if (!/^[a-z0-9_]{1,512}$/.test(template) || !/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) {
    console.error('Plantilla o idioma con formato inválido.');
    process.exitCode = 1;
    return;
  }
  await client.sendTemplate(to, template, language);
  say(`Plantilla «${template}» enviada a …${to.slice(-3)}.`);
}

main().catch((error: unknown) => {
  if (error instanceof WhatsappApiError) {
    console.error(
      `Meta rechazó el pedido: HTTP ${error.status}${error.metaCode ? `, código ${error.metaCode}` : ''}.`,
    );
  } else {
    console.error(error instanceof Error ? error.message : 'Error desconocido.');
  }
  process.exitCode = 1;
});
