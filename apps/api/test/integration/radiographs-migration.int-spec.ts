import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../../src/database/data-source-options';
import { CreatePatientRadiographs1766400000000 as Migration } from '../../src/database/migrations/1766400000000-CreatePatientRadiographs';
import { resetTestDatabase, testDatabaseUrl } from './test-database';

/** La tabla de radiografías (V-38) se crea, se revierte y se vuelve a crear. */
describe('migración CreatePatientRadiographs (PostgreSQL real)', () => {
  let ds: DataSource;
  const table = async () =>
    (await ds.query(`SELECT to_regclass('public.patient_radiograph') AS t`))[0].t as string | null;

  beforeAll(async () => {
    await resetTestDatabase();
    const migrationsDir = join(__dirname, '..', '..', 'src', 'database', 'migrations');
    ds = new DataSource({
      ...buildDataSourceOptions(testDatabaseUrl()),
      migrations: [join(migrationsDir, '17*.ts')],
    });
    await ds.initialize();
    await ds.runMigrations({ transaction: 'each' });
  });

  afterAll(async () => {
    await ds?.destroy();
  });

  it('crea la tabla; al revertir la quita y se puede aplicar otra vez', async () => {
    expect(await table()).toBe('patient_radiograph');
    const qr = ds.createQueryRunner();
    await qr.connect();
    try {
      await new Migration().down(qr);
      expect(await table()).toBeNull();
      await new Migration().up(qr);
    } finally {
      await qr.release();
    }
    expect(await table()).toBe('patient_radiograph');
  });
});
