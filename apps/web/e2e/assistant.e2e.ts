import { expect, test, type Page } from '@playwright/test';
import { E2E } from './e2e-env';
import { answerRegistered, continueToSchedule, fillDetails } from './booking-helpers';
import { futureDate, loginAsDentist, setClinicSettings } from './helpers';

/**
 * E2E del asistente con IA del chat (V-34, PROPUESTA). El chat de esta prueba se envía a una
 * segunda API con el asistente encendido y el proveedor guionado (sin red, sin costo); el resto
 * de la web sigue con la API de siempre. Corre en escritorio (1280 px) y en un celular de 360 px.
 */

/** Reenvía las rutas del asistente a la API que lo tiene encendido. */
async function useAssistantApi(page: Page): Promise<void> {
  await page.route('**/api/v1/assistant**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const response = await route.fetch({
      url: `${E2E.assistantApiUrl}${url.pathname}${url.search}`,
      headers: { ...req.headers(), origin: E2E.webUrl },
    });
    await route.fulfill({ response });
  });
}

/** Deja horarios libres en los próximos días (si la fecha ya tiene horario, se usa ese). */
async function ensureFreeSlots(page: Page): Promise<void> {
  for (const days of [5, 6, 7]) {
    const res = await page.request.post('/api/v1/admin/availability-intervals', {
      headers: { Origin: E2E.webUrl },
      data: { serviceDate: futureDate(days), startsLocal: '15:00', endsLocal: '17:15' },
    });
    expect([201, 409]).toContain(res.status());
  }
}

const log = (page: Page) => page.getByRole('log', { name: 'Conversación' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Chat de ayuda' });

async function openChatWithKeyboard(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Chat de ayuda' });
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByLabel('Escribe tu pregunta')).toBeFocused();
}

async function ask(page: Page, text: string): Promise<void> {
  await page.getByLabel('Escribe tu pregunta').fill(text);
  await page.keyboard.press('Enter');
}

test.describe('asistente con IA del chat (V-34)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDentist(page);
    await setClinicSettings(page, { whatsappPhone: '+59170000000' });
    await ensureFreeSlots(page);
    await page.context().clearCookies();
    await useAssistantApi(page);
    await page.goto('/');
  });

  test('muestra el aviso de IA, responde con tarjetas y se usa solo con el teclado', async ({
    page,
  }) => {
    await openChatWithKeyboard(page);
    const notice = dialog(page).getByRole('note');
    await expect(notice).toContainText('generadas con IA');
    await expect(notice).toContainText('proveedor externo');
    await expect(notice).toContainText('No escribas datos personales ni datos médicos');

    await ask(page, '¿Qué tratamientos tienen?');
    const cards = dialog(page).getByRole('list', { name: 'Opciones' });
    await expect(cards.getByRole('listitem').first()).toBeVisible();
    const book = cards.getByRole('link', { name: 'Reservar este tratamiento' }).first();
    await expect(book).toHaveAttribute('href', /^\/reservar\?tratamiento=[0-9a-f-]{36}$/);

    // Con Tab se llega al botón de la tarjeta y Enter abre la reserva con el tratamiento elegido.
    await book.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/reservar\?tratamiento=/);
    await expect(
      page.getByRole('heading', { name: '¿Ya te atendiste con nosotros?' }),
    ).toBeVisible();
    await expect(page.getByRole('status')).toContainText('en el chat');
  });

  test('un horario del chat abre la reserva con tratamiento y horario elegidos', async ({
    page,
  }, testInfo) => {
    await openChatWithKeyboard(page);
    await ask(page, '¿Qué horarios libres hay?');
    const book = dialog(page).getByRole('link', { name: 'Reservar este horario' });
    await expect(book).toHaveAttribute(
      'href',
      /^\/reservar\?tratamiento=[0-9a-f-]{36}&inicio=\d{4}-\d{2}-\d{2}T\d{2}%3A\d{2}%3A00\.000Z$/,
    );
    await book.click();
    await expect(page).toHaveURL(/inicio=/);

    // Los datos del paciente, el pago y el comprobante siguen en el flujo de siempre.
    await answerRegistered(page, false);
    const suffix = `${testInfo.project.name === 'escritorio' ? 1 : 2}${Date.now() % 100000}`;
    await fillDetails(page, {
      kind: 'new',
      givenNames: 'Paciente',
      firstSurname: `Chat ${suffix}`,
      ci: `${suffix}9`,
      phone: `7${suffix.padStart(7, '0').slice(-7)}`,
      email: `chat${suffix}@ejemplo.test`,
      birthDate: '1990-05-20',
    });
    await continueToSchedule(page);
    await expect(page.getByRole('status')).toContainText('el horario que elegiste en el chat');
    await expect(
      page.getByRole('list', { name: 'Horarios libres' }).getByRole('button', { pressed: true }),
    ).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Confirmar horario' })).toBeEnabled();
  });

  test('una urgencia se responde por reglas (sin modelo) con el WhatsApp', async ({ page }) => {
    await openChatWithKeyboard(page);
    await ask(page, 'Tengo una urgencia, me sangra mucho la encía');
    await expect(log(page)).toContainText('servicio de emergencias');
    await expect(
      dialog(page).getByRole('link', { name: 'Escribir ahora por WhatsApp' }),
    ).toHaveAttribute('href', /^https:\/\/wa\.me\//);
  });

  test('el texto con HTML se muestra como texto y los enlaces no permitidos no se dibujan', async ({
    page,
  }) => {
    await page.route('**/api/v1/assistant/messages', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sessionId: '6f1c2b0e-1d2e-4f3a-9b4c-5d6e7f8a9b0c',
          mode: 'ai',
          text: '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script> Hola',
          links: [{ label: 'Malo', href: 'javascript:window.__xss=3' }],
          cards: [
            {
              kind: 'treatment',
              title: '<b>Limpieza</b>',
              subtitle: null,
              text: null,
              actions: [
                { label: 'Afuera', href: 'https://evil.example/reservar' },
                { label: 'Reservar este tratamiento', href: '/reservar' },
              ],
            },
          ],
        }),
      }),
    );
    await openChatWithKeyboard(page);
    await ask(page, 'hola');
    await expect(log(page)).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(log(page)).toContainText('<b>Limpieza</b>');
    await expect(dialog(page).locator('img, script, b')).toHaveCount(0);
    await expect(dialog(page).getByRole('link', { name: 'Malo' })).toHaveCount(0);
    await expect(dialog(page).getByRole('link', { name: 'Afuera' })).toHaveCount(0);
    await expect(
      dialog(page).getByRole('link', { name: 'Reservar este tratamiento' }),
    ).toBeVisible();
    expect(await page.evaluate(() => (window as { __xss?: number }).__xss)).toBeUndefined();
  });

  test('si la API del asistente falla, el chat responde por reglas', async ({ page }) => {
    await page.route('**/api/v1/assistant/messages', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
    );
    await openChatWithKeyboard(page);
    await ask(page, '¿Dónde quedan?');
    await expect(log(page)).toContainText(/Estamos en|WhatsApp/);
  });

  test('cabe en la pantalla, y Escape cierra devolviendo el foco', async ({ page }) => {
    await openChatWithKeyboard(page);
    await ask(page, '¿Qué tratamientos tienen?');
    await expect(dialog(page).getByRole('list', { name: 'Opciones' })).toBeVisible();
    const viewport = page.viewportSize()!;
    const box = await dialog(page).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    for (const card of await dialog(page).getByRole('listitem').all()) {
      const cardBox = await card.boundingBox();
      if (cardBox) expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(viewport.width);
    }
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Chat de ayuda' })).toBeFocused();
  });
});

test.describe('reserva preseleccionada desde el chat (V-34)', () => {
  test('un tratamiento inexistente o inactivo vuelve a elegir servicio con el aviso', async ({
    page,
  }) => {
    await page.goto('/reservar?tratamiento=00000000-0000-4000-8000-000000000000');
    await expect(page.getByRole('heading', { name: '¿Qué necesitas?' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('ya no está disponible');
  });

  test('un horario ocupado o sin atención avisa y deja elegir otro', async ({ page }) => {
    const treatments = (await (await page.request.get('/api/v1/treatments')).json()) as {
      id: string;
    }[];
    // Un día lejano sin horario de atención: el horario no está en la lista libre.
    const start = `${futureDate(40)}T13:00:00.000Z`;
    await page.goto(
      `/reservar?tratamiento=${treatments[0]!.id}&inicio=${encodeURIComponent(start)}`,
    );
    await answerRegistered(page, true);
    await fillDetails(page, {
      kind: 'returning',
      firstName: 'Paciente',
      firstSurname: 'Ocupado',
      phone: '70000001',
      email: 'ocupado@ejemplo.test',
    });
    await continueToSchedule(page);
    await expect(page.getByRole('status')).toContainText('ya no está libre');
    await expect(page.getByRole('button', { name: 'Confirmar horario' })).toBeDisabled();
  });

  test('parámetros inválidos se ignoran', async ({ page }) => {
    await page.goto('/reservar?tratamiento=%3Cscript%3E&inicio=ayer');
    await expect(page.getByRole('heading', { name: '¿Qué necesitas?' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
  });
});
