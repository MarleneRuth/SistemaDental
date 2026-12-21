import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../../src/database/data-source-options';
import { AddPortalBranding1765800000000 as Migration } from '../../src/database/migrations/1765800000000-AddPortalBranding';
import { resetTestDatabase, testDatabaseUrl } from './test-database';

/** La migración de la marca del portal (V-37) se aplica, se revierte y se vuelve a aplicar. */
describe('migración AddPortalBranding (PostgreSQL real)', () => {
  let ds: DataSource;
  const migration = new Migration();

  const columns = async () =>
    (
      await ds.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_name = 'clinic_settings' ORDER BY column_name`,
      )
    ).map((r: { column_name: string }) => r.column_name) as string[];
  const imageTable = async () =>
    (await ds.query(`SELECT to_regclass('public.clinic_image') AS t`))[0].t as string | null;

  beforeAll(async () => {
    await resetTestDatabase();
    const migrationsDir = join(__dirname, '..', '..', 'src', 'database', 'migrations');
    ds = new DataSource({
      ...buildDataSourceOptions(testDatabaseUrl()),
      migrations: [join(migrationsDir, '1764*.ts'), join(migrationsDir, '1765*.ts')],
    });
    await ds.initialize();
    await ds.runMigrations({ transaction: 'each' });
  });

  afterAll(async () => {
    await ds?.destroy();
  });

  it('crea las columnas y la tabla; al revertir las quita y se puede aplicar otra vez', async () => {
    expect(await columns()).toEqual(
      expect.arrayContaining(['slogan', 'slogan_highlight', 'facebook_url', 'tiktok_url']),
    );
    expect(await imageTable()).toBe('clinic_image');

    const qr = ds.createQueryRunner();
    await qr.connect();
    try {
      await migration.down(qr);
      expect(await columns()).not.toContain('slogan');
      expect(await imageTable()).toBeNull();
      await migration.up(qr);
    } finally {
      await qr.release();
    }
    expect(await columns()).toContain('instagram_url');
    expect(await imageTable()).toBe('clinic_image');
  });
});
