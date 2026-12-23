import { Logger } from '@nestjs/common';
import type { AssistantReply } from '@sistema-dental/contracts';
import { RateLimiter } from '../rate-limit';
import { WhatsappApiError, WhatsappClient } from './whatsapp.client';
import { absoluteHref, buttonText, toWhatsappMessages } from './whatsapp.format';
import {
  MSG_ONLY_TEXT,
  MSG_RATE_LIMITED,
  MSG_STALE_CHOICE,
  MSG_TOO_LONG,
  WhatsappService,
} from './whatsapp.service';
import { sameSecret, sign, validSignature } from './whatsapp.signature';

const PHONE_ID = '1234567890';
const WEB = 'https://consultorio.example';
const PATIENT = '59170000001';
const TREATMENT = '11111111-1111-4111-8111-111111111111';

function reply(partial: Partial<AssistantReply> = {}): AssistantReply {
  return {
    sessionId: '6f1c2b0e-1d2e-4f3a-9b4c-5d6e7f8a9b0c',
    mode: 'ai',
    text: 'Hola',
    links: [],
    cards: [],
    ...partial,
  };
}

function webhook(messages: object[], phoneNumberId = PHONE_ID) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: { metadata: { phone_number_id: phoneNumberId }, messages },
          },
        ],
      },
    ],
  };
}

const textMsg = (id: string, body: string, from = PATIENT) => ({
  id,
  from,
  type: 'text',
  text: { body },
});

/** Cliente falso: guarda lo enviado en vez de llamar a Meta. */
function fakeClient() {
  const sent: Array<{ to: string; kind: string; body: string; url?: string; button?: string }> = [];
  const client = {
    sendText: jest.fn(async (to: string, body: string) => {
      sent.push({ to, kind: 'text', body });
      return 'wamid';
    }),
    sendLinkButton: jest.fn(async (to: string, body: string, button: string, url: string) => {
      sent.push({ to, kind: 'link', body, button, url });
      return 'wamid';
    }),
    sendButtons: jest.fn(async (to: string, body: string, buttons: Array<{ id: string }>) => {
      sent.push({ to, kind: 'buttons', body, button: buttons.map((b) => b.id).join(',') });
      return 'wamid';
    }),
    sendList: jest.fn(async (to: string, body: string) => {
      sent.push({ to, kind: 'list', body });
      return 'wamid';
    }),
    markRead: jest.fn(async () => undefined),
  };
  return { client: client as unknown as WhatsappClient, sent, mock: client };
}

function setup(
  options: {
    reply?: AssistantReply;
    perMinute?: number;
    booking?: { handle: jest.Mock };
  } = {},
) {
  const { client, sent, mock } = fakeClient();
  const assistant = { handle: jest.fn(async () => options.reply ?? reply()) };
  const service = new WhatsappService(
    assistant,
    client,
    new RateLimiter({ perMinute: options.perMinute ?? 10, perDay: 100 }),
    { phoneNumberId: PHONE_ID, publicWebUrl: WEB, bookingEnabled: Boolean(options.booking) },
    options.booking,
  );
  return { service, assistant, sent, mock };
}

describe('firma del webhook', () => {
  const secret = 'secreto-de-la-app-123';
  const body = Buffer.from('{"object":"whatsapp_business_account"}');

  it('acepta la firma correcta y rechaza la incorrecta, la ausente o la mal formada', () => {
    expect(validSignature(body, sign(body, secret), secret)).toBe(true);
    expect(validSignature(body, sign(body, 'otro-secreto-123456'), secret)).toBe(false);
    expect(validSignature(Buffer.from(`${body} `), sign(body, secret), secret)).toBe(false);
    expect(validSignature(body, undefined, secret)).toBe(false);
    expect(validSignature(undefined, sign(body, secret), secret)).toBe(false);
    expect(validSignature(body, 'sha256=xyz', secret)).toBe(false);
  });

  it('compara el verify token completo', () => {
    expect(sameSecret('token-de-prueba', 'token-de-prueba')).toBe(true);
    expect(sameSecret('token-de-prueb', 'token-de-prueba')).toBe(false);
    expect(sameSecret(undefined, 'token-de-prueba')).toBe(false);
  });
});

describe('formato de WhatsApp', () => {
  it('solo arma enlaces seguros: /reservar con la URL del portal y wa.me', () => {
    expect(absoluteHref(`/reservar?tratamiento=${TREATMENT}`, `${WEB}/`)).toBe(
      `${WEB}/reservar?tratamiento=${TREATMENT}`,
    );
    expect(absoluteHref('https://wa.me/59170000000', WEB)).toBe('https://wa.me/59170000000');
    expect(absoluteHref('javascript:alert(1)', WEB)).toBeNull();
    expect(absoluteHref('https://evil.example/reservar', WEB)).toBeNull();
    expect(absoluteHref('/panel', WEB)).toBeNull();
  });

  it('recorta el texto del botón a 20 caracteres', () => {
    expect(buttonText('Reservar este horario')).toBe('Reservar');
    expect(buttonText('Ver')).toBe('Ver');
    expect(buttonText('Un texto que no entra en el botón').length).toBe(20);
  });

  it('texto con los enlaces al final y una tarjeta por mensaje con su botón', () => {
    const out = toWhatsappMessages(
      reply({
        text: 'Te dejo un horario.',
        links: [
          { label: 'Reservar cita', href: '/reservar' },
          { label: 'Malo', href: 'javascript:alert(1)' },
        ],
        cards: [
          {
            kind: 'slot',
            title: 'Limpieza',
            subtitle: 'viernes 18 de diciembre, 09:00',
            text: null,
            actions: [
              { label: 'Afuera', href: 'https://evil.example' },
              { label: 'Reservar este horario', href: `/reservar?tratamiento=${TREATMENT}` },
            ],
          },
        ],
      }),
      WEB,
    );
    expect(out.messages).toEqual([
      { kind: 'text', body: `Te dejo un horario.\n\n• Reservar cita: ${WEB}/reservar` },
      {
        kind: 'link',
        body: '*Limpieza*\nviernes 18 de diciembre, 09:00',
        button: 'Reservar',
        url: `${WEB}/reservar?tratamiento=${TREATMENT}`,
      },
    ]);
    expect(out.cards).toEqual([]);
  });

  it('varias tarjetas: un solo mensaje con la lista numerada y «Ver opciones»', () => {
    const card = (title: string) => ({
      kind: 'treatment' as const,
      title,
      subtitle: null,
      text: null,
      actions: [{ label: 'Reservar', href: `/reservar?tratamiento=${TREATMENT}` }],
    });
    const out = toWhatsappMessages(
      reply({ text: 'Estos son los tratamientos.', cards: [card('Exodoncia'), card('Limpieza')] }),
      WEB,
    );
    expect(out.messages).toHaveLength(1);
    expect(out.messages[0]).toMatchObject({
      kind: 'list',
      button: 'Ver opciones',
      rows: [
        { id: 'card:0', title: '1. Exodoncia' },
        { id: 'card:1', title: '2. Limpieza' },
      ],
    });
    expect((out.messages[0] as { body: string }).body).toContain('1. Exodoncia\n2. Limpieza');
    expect(out.cards[1]).toMatchObject({ kind: 'link', body: '*Limpieza*' });
  });

  it('más de 10 tarjetas: lista numerada en texto (se elige escribiendo el número)', () => {
    const cards = Array.from({ length: 11 }, (_, i) => ({
      kind: 'treatment' as const,
      title: `T${i + 1}`,
      subtitle: null,
      text: null,
      actions: [],
    }));
    const out = toWhatsappMessages(reply({ cards }), WEB);
    expect(out.messages).toEqual([{ kind: 'text', body: expect.stringContaining('11. T11') }]);
    expect(out.cards).toHaveLength(11);
  });
});

describe('WhatsappService', () => {
  it('pasa el texto al asistente y responde al mismo número, manteniendo la conversación', async () => {
    const { service, assistant, sent, mock } = setup();
    service.accept(webhook([textMsg('m1', '¿Qué tratamientos tienen?')]));
    await service.idle();
    service.accept(webhook([textMsg('m2', '¿Y el precio?')]));
    await service.idle();
    expect(assistant.handle).toHaveBeenNthCalledWith(1, undefined, '¿Qué tratamientos tienen?');
    expect(assistant.handle).toHaveBeenNthCalledWith(2, reply().sessionId, '¿Y el precio?');
    expect(sent).toHaveLength(2);
    expect(sent.every((s) => s.to === PATIENT && s.body === 'Hola')).toBe(true);
    expect(mock.markRead).toHaveBeenCalledWith('m1');
  });

  it('ignora mensajes repetidos, de otro número, avisos de estado y remitentes inválidos', async () => {
    const { service, assistant } = setup();
    service.accept(webhook([textMsg('m1', 'hola')]));
    service.accept(webhook([textMsg('m1', 'hola')])); // Meta reintenta
    service.accept(webhook([textMsg('m2', 'hola')], '999999999')); // otro número del negocio
    service.accept(webhook([textMsg('m3', 'hola', '+591 7000')])); // remitente inválido
    service.accept({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            { field: 'messages', value: { metadata: { phone_number_id: PHONE_ID }, statuses: [] } },
          ],
        },
      ],
    });
    service.accept({ object: 'page', entry: [] });
    service.accept(null);
    await service.idle();
    expect(assistant.handle).toHaveBeenCalledTimes(1);
  });

  it('responde que solo lee texto, o que el mensaje es muy largo, sin llamar al asistente', async () => {
    const { service, assistant, sent } = setup();
    service.accept(webhook([{ id: 'm1', from: PATIENT, type: 'image', image: { id: 'x' } }]));
    service.accept(webhook([textMsg('m2', 'a'.repeat(501))]));
    await service.idle();
    expect(assistant.handle).not.toHaveBeenCalled();
    expect(sent.map((s) => s.body)).toEqual([MSG_ONLY_TEXT, MSG_TOO_LONG]);
  });

  it('limita por remitente y avisa una sola vez', async () => {
    const { service, assistant, sent } = setup({ perMinute: 2 });
    for (let i = 0; i < 5; i++) {
      service.accept(webhook([textMsg(`m${i}`, `hola ${i}`)]));
    }
    await service.idle();
    expect(assistant.handle).toHaveBeenCalledTimes(2);
    expect(sent.filter((s) => s.body === MSG_RATE_LIMITED)).toHaveLength(1);
    // Otro número no comparte el límite.
    service.accept(webhook([textMsg('o1', 'hola', '59170000002')]));
    await service.idle();
    expect(assistant.handle).toHaveBeenCalledTimes(3);
  });

  it('las tarjetas salen como botón con enlace completo a /reservar', async () => {
    const { service, sent } = setup({
      reply: reply({
        cards: [
          {
            kind: 'treatment',
            title: 'Limpieza',
            subtitle: 'Bs 150',
            text: null,
            actions: [
              { label: 'Reservar este tratamiento', href: `/reservar?tratamiento=${TREATMENT}` },
            ],
          },
        ],
      }),
    });
    service.accept(webhook([textMsg('m1', 'tratamientos')]));
    await service.idle();
    expect(sent[1]).toMatchObject({
      kind: 'link',
      button: 'Reservar',
      url: `${WEB}/reservar?tratamiento=${TREATMENT}`,
    });
  });

  it('del menú numerado, tocar o escribir el número manda solo esa tarjeta con su botón', async () => {
    const card = (title: string) => ({
      kind: 'treatment' as const,
      title,
      subtitle: null,
      text: null,
      actions: [{ label: 'Reservar', href: `/reservar?tratamiento=${TREATMENT}` }],
    });
    const { service, sent, assistant } = setup({
      reply: reply({ cards: [card('Exodoncia'), card('Limpieza'), card('Blanqueamiento')] }),
    });
    service.accept(webhook([textMsg('n1', 'tratamientos')]));
    await service.idle();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: 'list' });

    service.accept(webhook([textMsg('n2', '2')]));
    await service.idle();
    expect(sent[1]).toMatchObject({ kind: 'link', body: '*Limpieza*', button: 'Reservar' });

    service.accept(
      webhook([
        {
          id: 'n3',
          from: PATIENT,
          type: 'interactive',
          interactive: { list_reply: { id: 'card:2', title: '3. Blanqueamiento' } },
        },
      ]),
    );
    await service.idle();
    expect(sent[2]).toMatchObject({ kind: 'link', body: '*Blanqueamiento*' });
    expect(assistant.handle).toHaveBeenCalledTimes(1);

    // Un número fuera de la lista va al asistente.
    service.accept(webhook([textMsg('n4', '9')]));
    await service.idle();
    expect(assistant.handle).toHaveBeenCalledTimes(2);
  });

  it('si Meta falla, registra solo el estado y el código: ni el número ni el texto', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { service, mock } = setup({ reply: reply({ text: 'Mi correo es [correo]' }) });
    mock.sendText.mockRejectedValueOnce(new WhatsappApiError(401, 190));
    service.accept(webhook([textMsg('m1', 'mi CI es 1234567 LP')]));
    await service.idle();
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('HTTP 401');
    expect(logged).toContain('190');
    expect(logged).not.toContain(PATIENT);
    expect(logged).not.toContain('1234567');
    expect(logged).not.toContain('correo');
    warn.mockRestore();
  });
});

describe('WhatsappService con reservas (V-36)', () => {
  const choiceMsg = (id: string, choice: string) => ({
    id,
    from: PATIENT,
    type: 'interactive',
    interactive: { list_reply: { id: choice, title: 'x' } },
  });

  it('los mensajes del flujo no llegan al asistente', async () => {
    const booking = { handle: jest.fn(async () => true) };
    const { service, assistant } = setup({ booking });
    service.accept(webhook([textMsg('w1', 'reservar'), choiceMsg('w2', `t:${TREATMENT}`)]));
    await service.idle();
    expect(booking.handle).toHaveBeenNthCalledWith(1, PATIENT, { kind: 'text', text: 'reservar' });
    expect(booking.handle).toHaveBeenNthCalledWith(2, PATIENT, {
      kind: 'choice',
      id: `t:${TREATMENT}`,
    });
    expect(assistant.handle).not.toHaveBeenCalled();
  });

  it('una urgencia a mitad de la reserva la atiende el asistente, no el flujo', async () => {
    const booking = { handle: jest.fn(async () => true) };
    const { service, assistant } = setup({ booking });
    const long = `${'Estoy reservando para mi hijo. '.repeat(12)}Tiene la cara hinchada`;
    service.accept(
      webhook([
        textMsg('u1', 'reservar'),
        textMsg('u2', 'me sangra mucho la encía'),
        textMsg('u3', long),
        textMsg('u4', 'Ana'),
      ]),
    );
    await service.idle();
    expect(assistant.handle).toHaveBeenCalledTimes(2);
    expect(assistant.handle).toHaveBeenNthCalledWith(1, undefined, 'me sangra mucho la encía');
    // El flujo sigue abierto y recibe lo demás
    expect(booking.handle).toHaveBeenCalledTimes(2);
    expect(booking.handle).toHaveBeenLastCalledWith(PATIENT, { kind: 'text', text: 'Ana' });
  });

  it('lo que el flujo no toma va al asistente; una opción vieja recibe un aviso', async () => {
    const booking = { handle: jest.fn(async () => false) };
    const { service, assistant, sent } = setup({ booking });
    service.accept(webhook([textMsg('w3', '¿dónde queda?'), choiceMsg('w4', 'd:2030-01-01')]));
    await service.idle();
    expect(assistant.handle).toHaveBeenCalledTimes(1);
    expect(sent[sent.length - 1]).toMatchObject({ kind: 'text', body: MSG_STALE_CHOICE });
  });

  it('con reservas, la tarjeta de un tratamiento lleva «Reservar aquí» en vez del enlace', async () => {
    const booking = { handle: jest.fn(async () => false) };
    const { service, sent } = setup({
      booking,
      reply: reply({
        cards: [
          {
            title: 'Limpieza',
            actions: [{ label: 'Reservar', href: `/reservar?tratamiento=${TREATMENT}` }],
          },
        ],
      } as Partial<AssistantReply>),
    });
    service.accept(webhook([textMsg('w5', 'limpieza')]));
    await service.idle();
    expect(sent[sent.length - 1]).toMatchObject({ kind: 'buttons', button: `book:${TREATMENT}` });
  });

  it('sin reservas, una opción tocada se contesta como mensaje que no es texto', async () => {
    const { service, sent, assistant } = setup();
    service.accept(webhook([choiceMsg('w6', 'cualquiera')]));
    await service.idle();
    expect(sent[sent.length - 1]).toMatchObject({ kind: 'text', body: MSG_ONLY_TEXT });
    expect(assistant.handle).not.toHaveBeenCalled();
  });
});

describe('WhatsappClient', () => {
  it('envía con el token y la versión configurados, y no copia el mensaje de error de Meta', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch = jest.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return calls.length === 1
        ? new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 })
        : new Response(
            JSON.stringify({ error: { code: 131030, message: 'Número 59170000001 no permitido' } }),
            { status: 400 },
          );
    });
    const client = new WhatsappClient({
      baseUrl: 'https://graph.example/',
      graphVersion: 'v25.0',
      phoneNumberId: PHONE_ID,
      accessToken: 'token-de-prueba-largo',
      fetch: fakeFetch as unknown as typeof fetch,
    });
    await expect(
      client.sendLinkButton(PATIENT, 'Limpieza', 'Reservar', `${WEB}/reservar`),
    ).resolves.toBe('wamid.1');
    expect(calls[0]!.url).toBe(`https://graph.example/v25.0/${PHONE_ID}/messages`);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer token-de-prueba-largo',
    );
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({
      messaging_product: 'whatsapp',
      to: PATIENT,
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        action: {
          name: 'cta_url',
          parameters: { display_text: 'Reservar', url: `${WEB}/reservar` },
        },
      },
    });
    const error = await client.sendText(PATIENT, 'hola').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WhatsappApiError);
    expect(String((error as Error).message)).not.toContain('59170000001');
    expect((error as WhatsappApiError).metaCode).toBe(131030);
  });

  it('arma listas, botones de respuesta e imágenes con los límites de Meta', async () => {
    const bodies: unknown[] = [];
    const fakeFetch = jest.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.x' }] }), { status: 200 });
    });
    const client = new WhatsappClient({
      baseUrl: 'https://graph.example',
      graphVersion: 'v25.0',
      phoneNumberId: PHONE_ID,
      accessToken: 'token-de-prueba-largo',
      fetch: fakeFetch as unknown as typeof fetch,
    });
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: `r${i}`,
      title: `Tratamiento con un nombre muy largo ${i}`,
      description: 'd'.repeat(100),
    }));
    await client.sendList(PATIENT, '¿Qué tratamiento?', 'Ver tratamientos disponibles', rows);
    await client.sendButtons(PATIENT, '¿Es menor?', [
      { id: 'si', title: 'Sí' },
      { id: 'no', title: 'No' },
      { id: 'a', title: 'Tres' },
      { id: 'b', title: 'Cuatro' },
    ]);
    await client.sendImage(PATIENT, `${WEB}/qr.png`, 'QR de pago');

    const list = bodies[0] as {
      interactive: {
        type: string;
        action: {
          button: string;
          sections: [{ rows: Array<{ title: string; description: string }> }];
        };
      };
    };
    expect(list.interactive.type).toBe('list');
    expect(list.interactive.action.button.length).toBeLessThanOrEqual(20);
    expect(list.interactive.action.sections[0].rows).toHaveLength(10);
    expect(list.interactive.action.sections[0].rows[0]!.title.length).toBeLessThanOrEqual(24);
    expect(list.interactive.action.sections[0].rows[0]!.description.length).toBeLessThanOrEqual(72);
    expect(bodies[1]).toMatchObject({
      type: 'interactive',
      interactive: {
        type: 'button',
        action: { buttons: [{ type: 'reply', reply: { id: 'si', title: 'Sí' } }, {}, {}] },
      },
    });
    expect(
      (bodies[1] as { interactive: { action: { buttons: unknown[] } } }).interactive.action.buttons,
    ).toHaveLength(3);
    expect(bodies[2]).toMatchObject({
      type: 'image',
      image: { link: `${WEB}/qr.png`, caption: 'QR de pago' },
    });
  });

  it('sube el QR como archivo y lo manda por id; reintenta una vez si se corta la red', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    let failOnce = true;
    const fakeFetch = jest.fn(async (url: string, init: RequestInit) => {
      if (failOnce) {
        failOnce = false;
        throw new TypeError('fetch failed');
      }
      calls.push({ url, init });
      return new Response(JSON.stringify(url.endsWith('/media') ? { id: 'media-9' } : {}), {
        status: 200,
      });
    });
    const client = new WhatsappClient({
      baseUrl: 'https://graph.example',
      graphVersion: 'v25.0',
      phoneNumberId: PHONE_ID,
      accessToken: 'token-de-prueba-largo',
      fetch: fakeFetch as unknown as typeof fetch,
      retryDelayMs: 0,
    });
    await expect(
      client.uploadMedia(new Uint8Array([1, 2, 3]), 'image/png', 'qr.png'),
    ).resolves.toBe('media-9');
    expect(fakeFetch).toHaveBeenCalledTimes(2);
    expect(calls[0]!.url).toBe(`https://graph.example/v25.0/${PHONE_ID}/media`);
    const form = calls[0]!.init.body as FormData;
    expect(form.get('messaging_product')).toBe('whatsapp');
    expect(form.get('type')).toBe('image/png');
    expect((calls[0]!.init.headers as Record<string, string>)['Content-Type']).toBeUndefined();

    await client.sendImageById(PATIENT, 'media-9', 'QR');
    expect(JSON.parse(String(calls[1]!.init.body))).toMatchObject({
      type: 'image',
      image: { id: 'media-9', caption: 'QR' },
    });
  });
});
