import { expect, test } from '@playwright/test';
import { E2E } from './e2e-env';
import { loginAsDentist } from './helpers';

/** Archivos sintéticos (nunca radiografías reales): solo importan sus primeros bytes. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/hzQrSQAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n% archivo sintético de prueba\n%%EOF\n', 'latin1');

/** Radiografías en la ficha del paciente (V-38). Datos inventados. */
test.describe('radiografías del paciente', () => {
  test('sube PDF, rechaza otros formatos, filtra, edita, compara y abre a pantalla completa', async ({
    page,
  }, testInfo) => {
    const desktop = testInfo.project.name === 'escritorio';
    await loginAsDentist(page);
    const created = await page.request.post('/api/v1/admin/patients', {
      headers: { Origin: E2E.webUrl },
      data: {
        givenNames: 'Paciente',
        firstSurname: `Rayos ${desktop ? 'D' : 'M'}`,
        phoneCountryCode: '591',
        phone: `7620${desktop ? 1 : 2}000`,
        email: null,
        birthDate: '1990-01-01',
      },
    });
    expect(created.status()).toBe(201);
    const patientId = (await created.json()).patient.id as string;

    await page.goto(`/panel/pacientes/${patientId}`);
    await page.getByRole('link', { name: 'Radiografías' }).click();
    const section = page.locator('#radiografias');
    await expect(section.getByText('Este paciente aún no tiene radiografías.')).toBeVisible();

    // PDF panorámica
    await section.getByRole('button', { name: '+ Subir radiografía' }).click();
    await section.getByLabel('Archivo').setInputFiles({
      name: 'panoramica.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    await section.getByLabel('Tipo de radiografía').first().selectOption('panoramica');
    await section.getByLabel('Fecha').fill('2026-12-01');
    await section.getByLabel('Descripción').fill('Control general.');
    await section.getByRole('button', { name: 'Subir', exact: true }).click();
    await expect(
      section.getByRole('status').filter({ hasText: 'Radiografía subida.' }),
    ).toBeVisible();
    await expect(section.getByText('1 archivo')).toBeVisible();
    await expect(section.getByText('Control general.')).toBeVisible();

    // PDF oclusal
    await section.getByRole('button', { name: '+ Subir radiografía' }).click();
    await section.getByLabel('Archivo').setInputFiles({
      name: 'informe.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    await section.getByLabel('Tipo de radiografía').first().selectOption('oclusal');
    await section.getByLabel('Fecha').fill('2026-11-03');
    await section.getByRole('button', { name: 'Subir', exact: true }).click();
    await expect(section.getByText('2 archivos')).toBeVisible();

    // Un PNG ya no se acepta
    await section.getByRole('button', { name: '+ Subir radiografía' }).click();
    await section.getByLabel('Archivo').setInputFiles({
      name: 'foto.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await section.getByRole('button', { name: 'Subir', exact: true }).click();
    await expect(
      section.getByRole('alert').filter({ hasText: 'debe ser un archivo PDF' }),
    ).toBeVisible();
    await section.getByRole('button', { name: 'Cancelar' }).click();

    // Filtro por tipo
    const thumbs = section
      .getByRole('list', { name: 'Radiografías del paciente' })
      .getByRole('button');
    await expect(thumbs).toHaveCount(2);
    await section.getByLabel('Tipo de radiografía').selectOption('oclusal');
    await expect(thumbs).toHaveCount(1);
    await expect(thumbs.first()).toContainText('Oclusal');
    await section.getByLabel('Tipo de radiografía').selectOption('all');

    // Editar los datos de la panorámica
    await thumbs.filter({ hasText: 'Panorámica' }).click();
    await section.getByRole('button', { name: 'Editar' }).click();
    await section.getByLabel('Descripción').fill('Revisar pieza 36.');
    await section.getByRole('button', { name: 'Guardar' }).click();
    await expect(
      section.getByRole('status').filter({ hasText: 'Datos de la radiografía guardados.' }),
    ).toBeVisible();
    await expect(section.getByText('Revisar pieza 36.')).toBeVisible();

    // Descargar apunta al archivo como adjunto
    await expect(section.getByRole('link', { name: 'Descargar' })).toHaveAttribute(
      'href',
      /\/radiographs\/[0-9a-f-]+\/file\?download=1$/,
    );

    // Comparar con la otra
    await section.getByRole('button', { name: 'Comparar' }).click();
    await section.getByLabel('Comparar con').selectOption({ index: 1 });
    await expect(section.locator('.rx-compare figure')).toHaveCount(2);

    // El visor muestra el PDF dentro del panel
    await expect(section.locator('iframe.rx-frame')).toHaveCount(2);

    // Pantalla completa: los dos PDF lado a lado con el lector del navegador
    await section.getByRole('button', { name: 'Pantalla completa' }).click();
    const viewer = page.getByRole('dialog', { name: 'Comparar radiografías' });
    await expect(viewer).toBeVisible();
    const frames = viewer.locator('iframe');
    await expect(frames).toHaveCount(2);
    await expect(frames.first()).toHaveAttribute(
      'src',
      /\/radiographs\/[0-9a-f-]+\/file#navpanes=0&view=FitH$/,
    );
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
