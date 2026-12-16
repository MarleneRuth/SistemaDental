import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Anticipo único: el rango permitido pasa de 10–20 Bs a 10–30 Bs (pedido del propietario,
 * 2026-12-14; cambia V-06). Sigue rigiendo `deposit_cents <= consultation_price_cents`.
 * No cambia el valor guardado: el anticipo lo fija el dentista desde el panel.
 */
export class WidenDepositRangeToThirty1765600000000 implements MigrationInterface {
  name = 'WidenDepositRangeToThirty1765600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE clinic_settings
        DROP CONSTRAINT clinic_settings_deposit_range_ck,
        ADD CONSTRAINT clinic_settings_deposit_range_ck
          CHECK (deposit_cents BETWEEN 1000 AND 3000)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Si el anticipo quedó sobre 20 Bs, se baja al máximo anterior para que el CHECK aplique.
    await queryRunner.query(
      'UPDATE clinic_settings SET deposit_cents = 2000 WHERE deposit_cents > 2000',
    );
    await queryRunner.query(`
      ALTER TABLE clinic_settings
        DROP CONSTRAINT clinic_settings_deposit_range_ck,
        ADD CONSTRAINT clinic_settings_deposit_range_ck
          CHECK (deposit_cents BETWEEN 1000 AND 2000)
    `);
  }
}
