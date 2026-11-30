import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { E2E } from './e2e-env';
import { createInterval, futureDate, loginAsDentist, setClinicSettings } from './helpers';

/** E2E de la página pública de la reserva (/reserva/[id]). Datos inventados. */
test.describe('página de la reserva', () => {
  let day: string;
  let tag: string;
  let n = 0;

  test.beforeEach(async ({ page }, testInfo) => {
    const desktop = testInfo.project.name === 'escritorio';
    day = futureDate(desktop ? 76 : 77);
    tag = desktop ? 'D' : 'M';
    await loginAsDentist(page);
    await setClinicSettings(page, {
      whatsappPhone: '+59170000000',
      paymentQrRef: '/qr-prueba.png',
      address: 'Calle Ficticia 123, Santa Cruz',
    });
    try {
      await createInterval(page, day, '08:00', '12:00');
    } catch {
      /* ya creado por una prueba anterior */
    }
  });

  /** Reserva por la API (paciente nuevo) y devuelve el id. Deja la sesión del dentista abierta. */
  async function book(page: Page, hour: string): Promise<string> {
    n += 1;
    const treatments = await (await page.request.get('/api/v1/treatments')).json();
    const res = await page.request.post('/api/v1/appointments', {
      headers: { Origin: E2E.webUrl },
      data: {
        treatmentId: treatments[0].id,
        startsAt: `${day}T${String(Number(hour.slice(0, 2)) + 4).padStart(2, '0')}:${hour.slice(3)}:00.000Z`,
        patient: {
          kind: 'new',
          givenNames: 'Paciente',
          firstSurname: `Pagina ${tag}${n}`,
          ci: `PR${tag}${n}9876`,
          phoneCountryCode: '591',
          phone: `7400${tag === 'D' ? 1 : 2}${n}00`,
          email: `pagina${tag}${n}@ejemplo.test`,
          birthDate: '1990-01-01',
        },
      },
    });
    expect(res.status()).toBe(201);
    return (await res.json()).id as string;
  }

  const sendProof = (page: Page, id: string) =>
    page.request.post(`/api/v1/appointments/${id}/payment-proof`, {
      headers: { Origin: E2E.webUrl },
      data: { receiptNumber: `PAG-${tag}${n}-${Date.now().toString(36)}` },
    });

  test('muestra el estado, los datos y los botones de calendario, llamada y cómo llegar', async ({
    page,
  }) => {
    const id = await book(page, '08:00');
    expect((await sendProof(page, id)).status()).toBe(201);

    await page.goto(`/reserva/${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Recibimos tu comprobante');
    await expect(page.getByText('Comprobante recibido, pendiente de confirmación')).toBeVisible();
    await expect(page.getByText('08:00')).toBeVisible();
    await expect(page.getByText('Calle Ficticia 123, Santa Cruz')).toBeVisible();

    await expect(page.getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=Calle%20Ficticia%20123%2C%20Santa%20Cruz',
    );
    await expect(page.getByRole('link', { name: 'Llamar' })).toHaveAttribute(
      'href',
      'tel:+59170000000',
    );
    await expect(page.getByRole('link', { name: 'Google Calendar' })).toHaveAttribute(
      'href',
      /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/,
    );

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Agregar al calendario' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.ics$/);
    const ics = await readFile((await download.path())!, 'utf8');
    expect(ics).toContain(`DTSTART:${day.replace(/-/g, '')}T120000Z`);
    expect(ics).toContain(`DTEND:${day.replace(/-/g, '')}T124500Z`);
    expect(ics).toContain('LOCATION:Calle Ficticia 123\\, Santa Cruz');

    // Sin datos del paciente en la página
    await expect(page.locator('body')).not.toContainText(`Pagina ${tag}`);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('confirmada, cancelada y sin dirección', async ({ page }) => {
    const confirmed = await book(page, '08:45');
    await sendProof(page, confirmed);
    const ok = await page.request.post(`/api/v1/admin/appointments/${confirmed}/confirm-payment`, {
      headers: { Origin: E2E.webUrl },
    });
    expect(ok.status()).toBe(200);
    await page.goto(`/reserva/${confirmed}`);
    await expect(page.getByText('Confirmada', { exact: true })).toBeVisible();

    const canceled = await book(page, '09:30');
    const cancel = await page.request.post(`/api/v1/admin/appointments/${canceled}/cancel`, {
      headers: { Origin: E2E.webUrl },
      data: { reason: 'Pidió cancelar' },
    });
    expect(cancel.status()).toBe(200);
    await page.goto(`/reserva/${canceled}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('cancelada');
    await expect(page.getByRole('button', { name: 'Agregar al calendario' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Llamar' })).toBeVisible();

    await setClinicSettings(page, { address: null });
    await page.goto(`/reserva/${confirmed}`);
    await expect(page.getByRole('link', { name: 'Cómo llegar' })).toHaveCount(0);
  });

  test('un id que no existe muestra un aviso genérico', async ({ page }) => {
    await page.goto('/reserva/3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e');
    await expect(page.getByText('No encontramos esa reserva.')).toBeVisible();
    await page.goto('/reserva/no-es-un-id');
    await expect(page.getByText('No encontramos esa reserva.')).toBeVisible();
  });
});
