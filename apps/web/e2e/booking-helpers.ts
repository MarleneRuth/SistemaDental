import { expect, type Page } from '@playwright/test';

/**
 * Pasos del asistente de reserva (/reservar) para las pruebas E2E. Cada función hace un paso;
 * `bookThroughWizard` los encadena hasta dejar la franja apartada (paso de pago).
 */
export type WizardPatient =
  | {
      kind: 'new';
      givenNames: string;
      firstSurname: string;
      ci?: string;
      phone: string;
      email: string;
      birthDate: string;
      guardianPhone?: string;
    }
  | { kind: 'returning'; firstName: string; firstSurname: string; phone: string; email: string };

export async function chooseService(page: Page, service = 'Limpieza'): Promise<void> {
  await page.goto('/reservar');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: new RegExp(`^${service}`) }).click();
}

export async function answerRegistered(page: Page, yes: boolean): Promise<void> {
  await page.getByRole('button', { name: yes ? 'Sí' : 'No', exact: true }).click();
}

export async function fillDetails(page: Page, patient: WizardPatient): Promise<void> {
  if (patient.kind === 'returning') {
    await page.getByLabel('Nombre', { exact: true }).fill(patient.firstName);
  } else {
    await page.getByLabel('Nombre(s)').fill(patient.givenNames);
    await page.getByLabel('CI', { exact: true }).fill(patient.ci ?? '');
    await page.getByLabel('Fecha de nacimiento').fill(patient.birthDate);
  }
  await page.getByLabel('Primer apellido').fill(patient.firstSurname);
  await page.getByLabel('Celular', { exact: true }).fill(patient.phone);
  await page.getByLabel('Correo').fill(patient.email);
  if (patient.kind === 'new' && patient.guardianPhone) {
    await page.getByLabel('Celular del apoderado').fill(patient.guardianPhone);
  }
}

export async function continueToSchedule(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Elige fecha y hora' })).toBeVisible();
}

/** Avanza de mes hasta ver el día y lo elige; luego la hora. */
export async function pickSlot(page: Page, day: string, hour: string): Promise<void> {
  const dayButton = page.locator(`[data-day="${day}"]`);
  for (let i = 0; i < 6 && (await dayButton.count()) === 0; i += 1) {
    await page.getByRole('button', { name: 'Mes siguiente' }).click();
  }
  await expect(dayButton).toBeEnabled();
  await dayButton.click();
  await page.getByRole('button', { name: hour, exact: true }).click();
}

export async function confirmSlot(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Confirmar horario' }).click();
}

/** Recorre todo el asistente hasta el paso de pago (franja apartada). */
export async function bookThroughWizard(
  page: Page,
  options: { day: string; hour: string; patient: WizardPatient; service?: string },
): Promise<void> {
  await chooseService(page, options.service);
  await answerRegistered(page, options.patient.kind === 'returning');
  await fillDetails(page, options.patient);
  await continueToSchedule(page);
  await pickSlot(page, options.day, options.hour);
  await confirmSlot(page);
  // El pago ocurre en la página de la reserva: sobrevive a recargar o cerrar el navegador
  await expect(page).toHaveURL(/\/reserva\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Tu horario está apartado' }),
  ).toBeVisible();
}
