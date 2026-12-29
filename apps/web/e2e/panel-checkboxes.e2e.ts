import { expect, test, type Locator } from '@playwright/test';
import { E2E } from './e2e-env';
import { loginAsDentist } from './helpers';

/**
 * Las casillas del panel tienen su tamaño normal y van al lado de su texto. Regresión: el estilo
 * de los campos de texto (ancho completo, 44 px de alto) las estiraba y dejaba una casilla enorme
 * en medio de la fila (p. ej. «Solo por confirmar» en la agenda).
 */
async function expectNormalCheckbox(box: Locator, text: Locator): Promise<void> {
  const b = (await box.boundingBox())!;
  const t = (await text.boundingBox())!;
  expect(b.width).toBeLessThanOrEqual(24);
  expect(b.height).toBeLessThanOrEqual(24);
  // A la izquierda del texto y en la misma línea.
  expect(b.x).toBeLessThan(t.x + 4);
  expect(Math.abs(b.y + b.height / 2 - (t.y + t.height / 2))).toBeLessThan(t.height);
}

test.describe('casillas del panel', () => {
  test('la agenda muestra «Solo por confirmar» como una casilla normal que se marca con su texto', async ({
    page,
  }) => {
    await loginAsDentist(page);
    await page.goto('/panel/agenda');
    const box = page.getByRole('checkbox', { name: 'Solo por confirmar (próximos 2 meses)' });
    await expect(box).toBeVisible();
    await expectNormalCheckbox(box, page.getByText('Solo por confirmar (próximos 2 meses)'));
    await expect(box).not.toBeChecked();
    await page.getByText('Solo por confirmar (próximos 2 meses)').click();
    await expect(box).toBeChecked();
  });

  test('las casillas de la historia clínica tienen tamaño normal', async ({ page }, testInfo) => {
    const desktop = testInfo.project.name === 'escritorio';
    await loginAsDentist(page);
    const created = await page.request.post('/api/v1/admin/patients', {
      headers: { Origin: E2E.webUrl },
      data: {
        givenNames: 'Paciente',
        firstSurname: `Casillas ${desktop ? 'D' : 'M'}`,
        phoneCountryCode: '591',
        phone: `7630${desktop ? 1 : 2}000`,
        email: null,
        birthDate: '1990-01-01',
      },
    });
    expect(created.status()).toBe(201);
    const patientId = (await created.json()).patient.id as string;
    await page.goto(`/panel/pacientes/${patientId}`);
    for (const name of ['Mañana', 'Tarde', 'Noche']) {
      const box = page.getByRole('checkbox', { name, exact: true });
      await box.scrollIntoViewIfNeeded();
      await expectNormalCheckbox(box, page.getByText(name, { exact: true }));
    }
  });
});
