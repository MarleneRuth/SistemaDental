import { join } from 'node:path';
import { DataSource, type QueryRunner } from 'typeorm';
import { buildDataSourceOptions } from '../../src/database/data-source-options';
import { WidenDepositRangeToThirty1765600000000 as Migration } from '../../src/database/migrations/1765600000000-WidenDepositRangeToThirty';
import { resetTestDatabase, testDatabaseUrl } from './test-database';

/**
 * Migración del rango del anticipo (10–20 Bs → 10–30 Bs, V-32). La base debe aceptar 30 Bs,
 * seguir rechazando lo que está fuera de rango y, al revertir con un anticipo mayor a 20 Bs,
 * bajarlo a 20 Bs para que el CHECK anterior vuelva a aplicar.
 */
describe('migración WidenDepositRangeToThirty (PostgreSQL real)', () => {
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

  const setDeposit = (cents: number) =>
    ds.query('UPDATE clinic_settings SET deposit_cents = $1', [cents]);
  const deposit = async () =>
    Number((await ds.query('SELECT deposit_cents FROM clinic_settings'))[0].deposit_cents);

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

  it('acepta de 10 a 30 Bs y rechaza lo que queda fuera', async () => {
    await setDeposit(3000);
    expect(await deposit()).toBe(3000);
    await setDeposit(1000);
    await expect(setDeposit(999)).rejects.toMatchObject(CHECK_VIOLATION);
    await expect(setDeposit(3001)).rejects.toMatchObject(CHECK_VIOLATION);
  });

  it('el anticipo sigue sin poder superar el precio de la consulta', async () => {
    await ds.query('UPDATE clinic_settings SET consultation_price_cents = 2500');
    await expect(setDeposit(2600)).rejects.toMatchObject(CHECK_VIOLATION);
  });

  it('al revertir baja un anticipo de 30 Bs a 20 Bs y vuelve al rango anterior', async () => {
    await setDeposit(3000);

    await withRunner((qr) => migration.down(qr));
    expect(await deposit()).toBe(2000);
    await expect(setDeposit(2001)).rejects.toMatchObject(CHECK_VIOLATION);

    await withRunner((qr) => migration.up(qr));
    await setDeposit(3000);
    expect(await deposit()).toBe(3000);
  });

  it('al revertir no toca un anticipo que ya estaba dentro de 10 a 20 Bs', async () => {
    await setDeposit(1500);
    await withRunner((qr) => migration.down(qr));
    expect(await deposit()).toBe(1500);
  });
});
