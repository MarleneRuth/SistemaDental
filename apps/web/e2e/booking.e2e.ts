import { expect, test } from '@playwright/test';
import {
  answerRegistered,
  bookThroughWizard,
  chooseService,
  confirmSlot,
  continueToSchedule,
  fillDetails,
  pickSlot,
} from './booking-helpers';
import { createInterval, futureDate, loginAsDentist } from './helpers';

/**
 * E2E de la reserva pública como asistente paso a paso. Cada proyecto (escritorio / celular)
 * usa sus propios días para no chocar con el otro. Datos inventados.
 */
test.describe('reserva pública (asistente)', () => {
  let day: string;
  let otherDay: string;
  let desktop: boolean;

  test.beforeEach(async ({ page }, testInfo) => {
    desktop = testInfo.project.name === 'escritorio';
    day = futureDate(desktop ? 70 : 71);
    otherDay = futureDate(desktop ? 74 : 75);
    await loginAsDentist(page);
    for (const [d, from, to] of [
      [day, '08:00', '12:00'],
      [otherDay, '08:00', '10:15'],
    ] as const) {
      try {
        await createInterval(page, d, from, to);
      } catch {
        /* ya creado por una prueba anterior del mismo proyecto */
      }
    }
    await page.context().clearCookies();
  });

  const newPatient = (suffix: string, birthDate = '1990-04-12') => ({
    kind: 'new' as const,
    givenNames: 'Paciente',
    firstSurname: `Reserva ${suffix}`,
    ci: `${suffix}000`,
    phone: `7200${suffix.slice(-4).padStart(4, '0')}`,
    email: `reserva${suffix}@ejemplo.test`,
    birthDate,
  });

  test('recorre los pasos: servicio, paciente, datos, fecha y hora; aparta 8 minutos', async ({
    page,
    request,
  }) => {
    const suffix = `${desktop ? '10' : '20'}01`;
    await chooseService(page);
    // Indicador de progreso: el paso actual está marcado
    await expect(page.getByRole('list', { name: 'Pasos de la reserva' })).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toHaveText(/Paciente/);
    await expect(
      page.getByRole('heading', { name: '¿Ya te atendiste con nosotros?' }),
    ).toBeVisible();
    await answerRegistered(page, false);
    await fillDetails(page, newPatient(suffix));
    await continueToSchedule(page);
    // Sin hora elegida no se puede confirmar
    await expect(page.getByRole('button', { name: 'Confirmar horario' })).toBeDisabled();
    // Antes de confirmar y al pagar se avisa que el anticipo no se devuelve (V-15)
    await expect(page.getByText('El anticipo no se devuelve.')).toBeVisible();
    await pickSlot(page, day, '08:00');
    await confirmSlot(page);

    const ok = page.getByRole('status').filter({ hasText: 'Tu horario está apartado' });
    await expect(ok).toBeVisible();
    await expect(ok).toContainText('8 minutos');
    await expect(ok).toContainText('El anticipo no se devuelve.');
    await expect(ok).toContainText('Limpieza');
    await expect(ok).toContainText('08:00');
    await expect(ok.getByLabel(/Tiempo restante 0[78]:\d\d/)).toBeVisible();

    // La franja ya no se ofrece a otra persona
    const slots = await (await request.get(`/api/v1/availability/slots?date=${day}`)).json();
    expect(slots.slots.map((s: { startsLocal: string }) => s.startsLocal)).not.toContain('08:00');
  });

  test('si se recarga o se cierra la pestaña en el pago, la reserva y el contador siguen', async ({
    page,
  }) => {
    const suffix = `${desktop ? '10' : '20'}06`;
    await bookThroughWizard(page, { day: otherDay, hour: '09:30', patient: newPatient(suffix) });
    const url = page.url();

    // El teléfono descarta la pestaña: al volver, la página se carga de nuevo
    await page.goto('about:blank');
    await page.goto(url);
    const ok = page.getByRole('status').filter({ hasText: 'Tu horario está apartado' });
    await expect(ok).toBeVisible();
    await expect(ok.getByLabel(/Tiempo restante 0[0-7]:\d\d/)).toBeVisible();
    await expect(page.getByLabel('Número de comprobante')).toBeEditable();

    await page.getByLabel('Número de comprobante').fill(`RECARGA-${suffix}`);
    await page.getByRole('button', { name: 'Enviar comprobante' }).click();
    await expect(page.getByText('Comprobante recibido, pendiente de confirmación')).toBeVisible();
    await expect(page).toHaveURL(url);
  });

  test('Atrás no pierde lo escrito', async ({ page }) => {
    const suffix = `${desktop ? '10' : '20'}05`;
    await chooseService(page);
    await answerRegistered(page, false);
    await fillDetails(page, newPatient(suffix));
    await continueToSchedule(page);
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(page.getByLabel('Primer apellido')).toHaveValue(`Reserva ${suffix}`);
    await expect(page.getByLabel('CI', { exact: true })).toHaveValue(`${suffix}000`);
    await page.getByRole('button', { name: 'Atrás' }).click();
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(page.getByRole('button', { name: /^Limpieza/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('un menor necesita el celular del apoderado: vuelve a «Tus datos» y conserva la hora', async ({
    page,
  }) => {
    const suffix = `${desktop ? '10' : '20'}02`;
    const year = new Date().getFullYear() - 8;
    await chooseService(page);
    await answerRegistered(page, false);
    await fillDetails(page, { ...newPatient(suffix, `${year}-06-15`), ci: '' });
    await expect(page.getByLabel('Celular del apoderado')).toBeVisible();
    await continueToSchedule(page);
    await pickSlot(page, day, '09:30');
    await confirmSlot(page);
    await expect(
      page.getByRole('alert').filter({ hasText: 'necesita el celular de su apoderado' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tus datos' })).toBeVisible();
    await page.getByLabel('Celular del apoderado').fill(`7099${suffix}`);
    await continueToSchedule(page);
    await expect(page.getByRole('button', { name: '09:30', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await confirmSlot(page);
    await expect(page.getByRole('status')).toContainText('Tu horario está apartado');
  });

  test('un paciente que ya está registrado reserva con nombre, apellido y celular', async ({
    page,
  }) => {
    const suffix = `${desktop ? '10' : '20'}03`;
    await bookThroughWizard(page, { day, hour: '10:15', patient: newPatient(suffix) });

    await chooseService(page);
    await answerRegistered(page, true);
    await expect(page.getByLabel('Fecha de nacimiento')).toHaveCount(0);
    await expect(page.getByLabel('CI', { exact: true })).toHaveCount(0);
    await fillDetails(page, {
      kind: 'returning',
      firstName: 'PACIENTE',
      firstSurname: `RESERVA ${suffix}`,
      phone: `7200${suffix.slice(-4)}`,
      email: `reserva${suffix}@ejemplo.test`,
    });
    await continueToSchedule(page);
    await pickSlot(page, day, '11:00');
    await confirmSlot(page);
    await expect(page.getByRole('status')).toContainText('Tu horario está apartado');
  });

  test('si no encontramos al paciente que vuelve, regresa a «Tus datos» con el mensaje', async ({
    page,
  }) => {
    await chooseService(page);
    await answerRegistered(page, true);
    await fillDetails(page, {
      kind: 'returning',
      firstName: 'Nadie',
      firstSurname: `Inventado ${desktop ? 'D' : 'M'}`,
      phone: `7299${desktop ? 1 : 2}000`,
      email: 'nadie@ejemplo.test',
    });
    await continueToSchedule(page);
    await pickSlot(page, otherDay, '08:45');
    await confirmSlot(page);
    await expect(
      page.getByRole('alert').filter({ hasText: 'No encontramos tus datos' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tus datos' })).toBeVisible();
    await expect(page.getByLabel('Primer apellido')).toHaveValue(
      `Inventado ${desktop ? 'D' : 'M'}`,
    );
  });

  test('el celular tiene Bolivia por defecto y se puede elegir otro país', async ({ page }) => {
    await chooseService(page);
    await answerRegistered(page, false);
    const country = page.getByLabel('Código del país', { exact: true });
    await expect(country).toHaveValue('591');
    await expect(country.locator('option:checked')).toHaveText(/Bolivia/);
    await expect(page.getByText('+591', { exact: true })).toBeVisible();
    await country.selectOption('54');
    await expect(page.getByText('+54', { exact: true })).toBeVisible();
  });

  test('pegar el número con +591 y luego volver sin prefijo reconoce al mismo paciente', async ({
    page,
  }) => {
    const cel = `7203${desktop ? 1 : 2}003`;
    await bookThroughWizard(page, {
      day: otherDay,
      hour: '08:00',
      patient: {
        kind: 'new',
        givenNames: 'María José',
        firstSurname: 'de la Roca',
        ci: `77${cel}`,
        phone: `+591 ${cel.slice(0, 4)}-${cel.slice(4)}`,
        email: `roca${cel}@ejemplo.test`,
        birthDate: '1991-02-03',
      },
    });
    // Vuelve: sin prefijo, con el nombre escrito distinto
    await bookThroughWizard(page, {
      day,
      hour: '08:45',
      patient: {
        kind: 'returning',
        firstName: 'maria',
        firstSurname: 'DE LA ROCA',
        phone: cel,
        email: `roca${cel}@ejemplo.test`,
      },
    });
  });

  test('muestra los errores de datos incompletos y los días sin horarios están deshabilitados', async ({
    page,
  }) => {
    await chooseService(page);
    await answerRegistered(page, false);
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Escribe tu nombre.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tus datos' })).toBeVisible();

    await fillDetails(page, newPatient(`${desktop ? '10' : '20'}09`));
    await continueToSchedule(page);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(
      new Date(),
    );
    // El calendario abre en el mes de mañana: hoy nunca se puede elegir (si se ve, está deshabilitado)
    const todayButton = page.locator(`[data-day="${today}"]`);
    if ((await todayButton.count()) > 0) await expect(todayButton).toBeDisabled();
    // Un día sin horarios publicados está deshabilitado
    const empty = futureDate(200);
    const emptyButton = page.locator(`[data-day="${empty}"]`);
    for (let i = 0; i < 9 && (await emptyButton.count()) === 0; i += 1) {
      await page.getByRole('button', { name: 'Mes siguiente' }).click();
    }
    await expect(emptyButton).toBeDisabled();
    await expect(page.getByText('No hay días con horarios libres este mes.')).toBeVisible();
  });

  test('desde el inicio se llega a la reserva y no hay desbordes en el celular', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Reservar cita' }).first().click();
    await expect(page).toHaveURL(/\/reservar$/);
    await expect(page.getByRole('heading', { name: 'Reservar cita', level: 1 })).toBeVisible();
    for (const step of ['servicio', 'horario']) {
      if (step === 'horario') {
        await page.getByRole('button', { name: /^Limpieza/ }).click();
        await answerRegistered(page, false);
        await fillDetails(page, newPatient(`${desktop ? '10' : '20'}08`));
        await continueToSchedule(page);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }
  });
});
