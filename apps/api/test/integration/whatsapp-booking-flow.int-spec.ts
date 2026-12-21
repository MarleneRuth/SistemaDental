import { todayInClinicTimeZone } from '@sistema-dental/contracts';
import { startFakeMeta, type MetaCall } from './fake-meta';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';
import { AssistantService } from '../../src/assistant/assistant.service';
import { WhatsappService } from '../../src/assistant/whatsapp/whatsapp.service';
import { sign } from '../../src/assistant/whatsapp/whatsapp.signature';

const KEYS = [
  'ASSISTANT_ENABLED',
  'ASSISTANT_LLM_PROVIDER',
  'WHATSAPP_ENABLED',
  'WHATSAPP_BOOKING_ENABLED',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_GRAPH_BASE_URL',
  'WHATSAPP_GRAPH_VERSION',
  'PUBLIC_WEB_URL',
] as const;
const savedEnv = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

const PHONE_ID = '1234567890';
const APP_SECRET = 'secreto-de-la-app-de-prueba';
const PATIENT = '59170000077';
const WEBHOOK = '/api/v1/whatsapp/webhook';

let counter = 0;
function incoming(message: Record<string, unknown>, from = PATIENT) {
  counter += 1;
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: PHONE_ID },
              messages: [{ from, id: `wamid.reserva.${counter}`, ...message }],
            },
          },
        ],
      },
    ],
  };
}
const text = (body: string, from = PATIENT) => incoming({ type: 'text', text: { body } }, from);
const choice = (id: string, from = PATIENT) =>
  incoming({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id } } }, from);

/**
 * Reservar desde WhatsApp (V-36) de punta a punta: webhooks firmados, PostgreSQL real, servidor
 * falso de Meta y asistente guionado. Datos inventados.
 */
describe('reservar desde WhatsApp de punta a punta (V-36)', () => {
  let ctx: TestApp;
  let meta: Awaited<ReturnType<typeof startFakeMeta>>;
  let whatsapp: WhatsappService;
  let treatmentId: string;
  let day: string;

  async function send(payload: object, to = PATIENT): Promise<MetaCall[]> {
    meta.calls.length = 0;
    const raw = JSON.stringify(payload);
    await ctx
      .http()
      .post(WEBHOOK)
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sign(raw, APP_SECRET))
      .send(raw)
      .expect(200);
    await whatsapp.idle();
    return meta.calls.filter((c) => c.body.to === to || c.path.endsWith('/media'));
  }
  /** Instante UTC de una hora local de La Paz (UTC-4) del día de prueba. */
  const slotAt = (hhmm: string) =>
    `${day}T${String(Number(hhmm.slice(0, 2)) + 4).padStart(2, '0')}:${hhmm.slice(3)}:00.000Z`;
  const rowsOf = (calls: MetaCall[]) =>
    (
      calls.at(-1)!.body as {
        interactive: { action: { sections: [{ rows: Array<{ id: string; title: string }> }] } };
      }
    ).interactive.action.sections[0].rows;

  beforeAll(async () => {
    meta = await startFakeMeta();
    Object.assign(process.env, {
      ASSISTANT_ENABLED: 'true',
      ASSISTANT_LLM_PROVIDER: 'scripted',
      WHATSAPP_ENABLED: 'true',
      WHATSAPP_BOOKING_ENABLED: 'true',
      WHATSAPP_PHONE_NUMBER_ID: PHONE_ID,
      WHATSAPP_ACCESS_TOKEN: 'token-de-acceso-de-prueba-123',
      WHATSAPP_APP_SECRET: APP_SECRET,
      WHATSAPP_VERIFY_TOKEN: 'verify-token-de-prueba',
      WHATSAPP_GRAPH_BASE_URL: meta.url,
      WHATSAPP_GRAPH_VERSION: 'v25.0',
      PUBLIC_WEB_URL: 'https://consultorio.example',
    });
    ctx = await startTestApp([], { rawBody: true });
    whatsapp = ctx.app.get(WhatsappService, { strict: false });

    const cookie = await ctx.loginAsDentist();
    const [t] = await ctx.db.query(
      'SELECT id FROM treatment WHERE active = true ORDER BY name LIMIT 1',
    );
    treatmentId = t.id;
    const [y, m, d] = todayInClinicTimeZone().split('-').map(Number);
    day = new Date(Date.UTC(y!, m! - 1, d! + 3)).toISOString().slice(0, 10);
    await ctx
      .http()
      .post('/api/v1/admin/availability-intervals')
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ serviceDate: day, startsLocal: '08:00', endsLocal: '10:15' })
      .expect(201);
    // El QR vive en una dirección que Meta no podría abrir: el servidor lo descarga y lo sube.
    await ctx.db.query(`UPDATE clinic_settings SET payment_qr_ref = $1, whatsapp_phone = NULL`, [
      `${meta.url}/qr-pago.png`,
    ]);
  });

  afterAll(async () => {
    await ctx?.close();
    await new Promise<void>((resolve) => meta.server.close(() => resolve()));
    for (const key of KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('reserva paso a paso, deja la cita por pagar con origen whatsapp y registra el comprobante', async () => {
    const treatments = await send(text('reservar'));
    expect(rowsOf(treatments).map((r) => r.id)).toContain(`t:${treatmentId}`);

    await send(choice(`t:${treatmentId}`));
    await send(text('Lucía'));
    const minor = await send(text('Quispe Mamani'));
    expect(minor.at(-1)!.body).toMatchObject({ interactive: { type: 'button' } });

    const days = await send(choice('minor:no'));
    expect(rowsOf(days).map((r) => r.id)).toEqual([`d:${day}`]);

    const times = await send(choice(`d:${day}`));
    expect(rowsOf(times).map((r) => r.title)).toEqual(['08:00', '08:45', '09:30']);

    const paid = await send(choice(rowsOf(times)[1]!.id));
    const [summary, upload, image, link] = paid;
    expect(String((summary!.body.text as { body: string }).body)).toMatch(/08:45/);
    expect(upload!.path).toBe(`/v25.0/${PHONE_ID}/media`);
    expect(image!.body).toMatchObject({
      type: 'image',
      image: { id: expect.stringMatching(/^media\./) },
    });
    expect(link!.body).toMatchObject({ interactive: { type: 'cta_url' } });

    const [row] = await ctx.db.query(
      `SELECT a.id, a.status, a.origin, p.origin AS patient_origin, p.full_name, p.phone, p.ci
         FROM appointment a JOIN patient p ON p.id = a.patient_id
        WHERE p.phone = '70000077'`,
    );
    expect(row).toMatchObject({
      status: 'por_pagar',
      origin: 'whatsapp',
      patient_origin: 'whatsapp',
      full_name: 'Lucía Quispe Mamani',
      ci: null,
    });

    // La franja tomada desaparece de los horarios públicos, como en la web.
    const slots = await ctx.http().get(`/api/v1/availability/slots?date=${day}`).expect(200);
    expect(slots.body.slots.map((s: { startsLocal: string }) => s.startsLocal)).not.toContain(
      '08:45',
    );

    const done = await send(text('wa-778899'));
    expect(String((done.at(-1)!.body.text as { body: string }).body)).toMatch(/Recibido/);
    const [proof] = await ctx.db.query(
      'SELECT receipt_number FROM payment_proof WHERE appointment_id = $1',
      [row.id],
    );
    expect(proof.receipt_number).toBe('WA-778899');
  });

  it('con WhatsApp de la doctora: QR, botón para enviarle la captura y «Ya lo envié» → en revisión', async () => {
    const OTHER = '59170000088';
    await ctx.db.query(`UPDATE clinic_settings SET whatsapp_phone = '+59170000904'`);
    try {
      await send(text('reservar', OTHER), OTHER);
      await send(choice(`t:${treatmentId}`, OTHER), OTHER);
      await send(text('Rosa', OTHER), OTHER);
      await send(text('Choque', OTHER), OTHER);
      await send(choice('minor:no', OTHER), OTHER);
      await send(choice(`d:${day}`, OTHER), OTHER);
      const paid = await send(choice(`s:${slotAt('09:30')}`, OTHER), OTHER);
      const doctor = paid.find(
        (c) => (c.body.interactive as { type?: string } | undefined)?.type === 'cta_url',
      )!;
      expect(
        (doctor.body.interactive as { action: { parameters: { url: string } } }).action.parameters
          .url,
      ).toMatch(/^https:\/\/wa\.me\/59170000904\?text=/);
      expect(paid.at(-1)!.body).toMatchObject({
        interactive: {
          type: 'button',
          action: { buttons: [{ reply: { id: 'proof:sent', title: 'Ya lo envié' } }] },
        },
      });

      const [row] = await ctx.db.query(
        `SELECT a.id FROM appointment a JOIN patient p ON p.id = a.patient_id
          WHERE p.phone = '70000088'`,
      );
      // Sin confirmar, todavía no hay comprobante.
      const none = await ctx.db.query('SELECT 1 FROM payment_proof WHERE appointment_id = $1', [
        row.id,
      ]);
      expect(none).toHaveLength(0);

      const done = await send(
        incoming(
          {
            type: 'interactive',
            interactive: { type: 'button_reply', button_reply: { id: 'proof:sent' } },
          },
          OTHER,
        ),
        OTHER,
      );
      expect(
        String((done.at(-1)!.body.interactive as { body: { text: string } }).body.text),
      ).toMatch(/revisará tu comprobante/);
      const [proof] = await ctx.db.query(
        'SELECT receipt_number FROM payment_proof WHERE appointment_id = $1',
        [row.id],
      );
      expect(proof.receipt_number).toMatch(/^WA[0-9A-F]{28}$/);
      // Ya no vence: aparece como «por confirmar» en la agenda de la doctora.
      const [appt] = await ctx.db.query('SELECT status FROM appointment WHERE id = $1', [row.id]);
      expect(appt.status).toBe('por_pagar');
    } finally {
      await ctx.db.query(`UPDATE clinic_settings SET whatsapp_phone = NULL`);
    }
  });

  it('el texto del flujo (nombres) nunca llega al asistente; lo de fuera sí', async () => {
    // El asistente que usa el bot (el módulo condicional puede tener su propia instancia).
    const assistant = (whatsapp as unknown as { assistant: AssistantService }).assistant;
    const spy = jest.spyOn(assistant, 'handle');
    await send(text('reservar'));
    await send(choice(`t:${treatmentId}`));
    await send(text('Pedro'));
    await send(text('cancelar'));
    expect(spy).not.toHaveBeenCalled();
    await send(text('¿dónde queda el consultorio?'));
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
