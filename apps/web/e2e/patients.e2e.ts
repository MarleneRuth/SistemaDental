import { expect, test } from '@playwright/test';
import { loginAsDentist } from './helpers';

/** E2E de pacientes (T-05): alta, duplicado, celular compartido, menor y búsqueda. Datos inventados. */
function uniquePhone(): string {
  return `7${String(Math.floor(Math.random() * 10_000_000)).padStart(7, '0')}`;
}

test.describe('pacientes', () => {
  test('crear, evitar duplicados, avisar celular compartido, menor y buscar', async ({
    page,
  }, testInfo) => {
    const tag = `${testInfo.project.name}${Date.now().toString(36)}`;
    const name = `Paciente ${tag}`;
    const phone = uniquePhone();

    await loginAsDentist(page);
    await page.getByRole('link', { name: 'Pacientes' }).click();
    await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible();

    const createForm = page.locator('section', {
      has: page.getByRole('heading', { name: 'Nuevo paciente' }),
    });
    async function fill(
      fullName: string,
      cellphone: string,
      extra?: {
        birth?: string;
        guardian?: string;
        ci?: string;
        minorBox?: boolean;
        guardianName?: string;
        guardianCi?: string;
      },
    ) {
      const [given = '', ...rest] = fullName.split(' ');
      await createForm.getByLabel('Nombre(s)').fill(given);
      await createForm.getByLabel('Primer apellido').fill(rest.join(' '));
      await createForm.getByLabel('CI (opcional)').fill(extra?.ci ?? '');
      await createForm.getByLabel('Celular', { exact: true }).fill(cellphone);
      await createForm.getByLabel('Fecha de nacimiento (opcional)').fill(extra?.birth ?? '');
      if (extra?.minorBox) await createForm.getByLabel('Es menor de edad').check();
      if (extra?.guardian !== undefined) {
        await createForm.getByLabel('Nombre completo del apoderado').fill(extra.guardianName ?? '');
        await createForm.getByLabel('CI del apoderado').fill(extra.guardianCi ?? '');
        await createForm.getByLabel('Celular del apoderado').fill(extra.guardian);
      }
      await createForm.getByRole('button', { name: 'Agregar' }).click();
    }

    // Crear (con CI)
    const ci = `${Math.floor(Math.random() * 9_000_000) + 1_000_000}`;
    await fill(name, phone, { ci: `${ci} sc` });
    await expect(page.getByRole('status').first()).toContainText(`«${name}» agregado.`);
    await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText(phone);

    // Duplicado: mismo nombre (otras mayúsculas) y mismo celular
    await fill(name.toUpperCase(), phone);
    await expect(createForm.locator('.alert-error')).toContainText(
      'Ya existe un paciente con ese nombre y celular.',
    );

    // Mismo celular con otro nombre: se guarda y avisa
    const sibling = `Hermano ${tag}`;
    await fill(sibling, phone);
    await expect(page.getByRole('status').first()).toContainText(`«${sibling}» agregado.`);
    await expect(page.getByText('Ese celular ya está registrado con otro nombre.')).toBeVisible();

    // Menor sin apoderado: error; con apoderado: queda con la etiqueta
    const child = `Menor ${tag}`;
    const birth = `${new Date().getFullYear() - 8}-06-15`;
    await fill(child, uniquePhone(), { birth });
    await expect(createForm.locator('.alert-error')).toContainText(
      'menor de edad necesita el celular',
    );
    // La casilla se marca sola con la fecha y aparece el apoderado
    await createForm.getByLabel('Fecha de nacimiento (opcional)').fill(birth);
    await expect(createForm.getByLabel('Es menor de edad')).toBeChecked();
    await expect(createForm.getByLabel('Es menor de edad')).toBeDisabled();
    await fill(child, uniquePhone(), { birth, guardian: uniquePhone() });
    await expect(createForm.locator('.alert-error')).toContainText(
      'necesita el nombre y el CI de su apoderado',
    );
    await fill(child, uniquePhone(), {
      birth,
      guardian: uniquePhone(),
      guardianName: 'Rosa Apoderada',
      guardianCi: '7654321',
    });
    await expect(page.getByRole('status').first()).toContainText(`«${child}» agregado.`);

    // Sin fecha de nacimiento, la doctora marca la casilla a mano
    const boxChild = `Casilla ${tag}`;
    await createForm.getByLabel('Fecha de nacimiento (opcional)').fill('');
    await expect(createForm.getByLabel('Celular del apoderado')).toHaveCount(0);
    await fill(boxChild, uniquePhone(), {
      minorBox: true,
      guardian: uniquePhone(),
      guardianName: 'Luis Apoderado',
      guardianCi: '1234567',
    });
    await expect(page.getByRole('status').first()).toContainText(`«${boxChild}» agregado.`);

    // Buscar por nombre: la lista se acota
    await page.getByLabel('Buscar por nombre o celular').fill(tag);
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByRole('row', { name: new RegExp(child) })).toContainText('Menor');
    await expect(page.getByRole('row', { name: new RegExp(sibling) })).toBeVisible();

    // Buscar algo que no existe
    await page.getByLabel('Buscar por nombre o celular').fill('zzz-no-existe-zzz');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByText('No se encontraron pacientes con ese dato.')).toBeVisible();

    // Editar
    await page.getByLabel('Buscar por nombre o celular').fill(name);
    await page.getByRole('button', { name: 'Buscar' }).click();
    const row = page.getByRole('row').filter({ hasText: name });
    await row.getByRole('button', { name: 'Editar' }).click();
    await page.getByLabel('Correo (opcional)').last().fill('nuevo@ejemplo.test');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('status').first()).toContainText('Cambios guardados.');

    // El CI se puede buscar y se ve en la ficha
    await page.getByLabel('Buscar por nombre o celular').fill(`${ci}SC`);
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByRole('row').filter({ hasText: name }).getByRole('link').first().click();
    await expect(page.getByText(`${ci}SC`)).toBeVisible();
  });
});
