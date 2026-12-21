import { join } from 'node:path';
import { DataSource, type QueryRunner } from 'typeorm';
import { buildDataSourceOptions } from '../../src/database/data-source-options';
import { AllowWhatsappOrigin1765700000000 as Migration } from '../../src/database/migrations/1765700000000-AllowWhatsappOrigin';
import { insertPatient } from './patient-fixtures';
import { resetTestDatabase, testDatabaseUrl } from './test-database';

/**
 * Origen `whatsapp` en pacientes y citas (V-36). La base debe aceptarlo, seguir rechazando otros
 * valores y, al revertir, pasar esas filas a `web` para que el CHECK anterior vuelva a aplicar.
 */
describe('migración AllowWhatsappOrigin (PostgreSQL real)', () => {
  let ds: DataSource;
  const migration = new Migration();
  const migrationsDir = join(__dirname, '..', '..', 'src', 'database', 'migrations');
  const CHECK_VIOLATION = { driverError: { code: '23514' } };

  async function withRunner(fn: (qr: QueryRunner) => Promise<void>): Promise<void> {
    const qr = ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      await fn(qr);
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  let seq = 0;
  const patient = (origin: string) => {
    seq += 1;
    return insertPatient(ds, {
      givenNames: 'Origen',
      firstSurname: `Prueba ${String.fromCharCode(96 + seq)}`,
      phone: `7200000${seq}`,
      origin: origin as 'web',
    });
  };
  const appointmentCheck = async () =>
    (
      await ds.query(
        `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conname = 'appointment_origin_check'`,
      )
    )[0].def as string;

  beforeEach(async () => {
    await resetTestDatabase();
    ds = new DataSource({
      ...buildDataSourceOptions(testDatabaseUrl()),
      migrations: [join(migrationsDir, '1764*.ts'), join(migrationsDir, '1765*.ts')],
    });
    await ds.initialize();
    await ds.runMigrations({ transaction: 'each' });
  });

  afterEach(async () => {
    await ds?.destroy();
  });

  it('acepta el origen whatsapp en pacientes y citas, y rechaza otros', async () => {
    await expect(patient('whatsapp')).resolves.toEqual(expect.any(String));
    await expect(patient('otro')).rejects.toMatchObject(CHECK_VIOLATION);
    expect(await appointmentCheck()).toContain("'whatsapp'");
  });

  it('al revertir pasa los pacientes de whatsapp a web y vuelve al CHECK anterior', async () => {
    const id = await patient('whatsapp');

    await withRunner((qr) => migration.down(qr));
    const [row] = await ds.query('SELECT origin FROM patient WHERE id = $1', [id]);
    expect(row.origin).toBe('web');
    await expect(patient('whatsapp')).rejects.toMatchObject(CHECK_VIOLATION);
    expect(await appointmentCheck()).not.toContain("'whatsapp'");

    await withRunner((qr) => migration.up(qr));
    await expect(patient('whatsapp')).resolves.toEqual(expect.any(String));
  });
});
