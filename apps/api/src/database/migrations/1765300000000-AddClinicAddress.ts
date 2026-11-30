import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dirección del consultorio (opcional), para mostrarla en el chat del portal.
 * El valor real lo carga el dentista en Configuración: nunca va en el repositorio.
 */
export class AddClinicAddress1765300000000 implements MigrationInterface {
  name = 'AddClinicAddress1765300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE clinic_settings
        ADD COLUMN address varchar(200) NULL,
        ADD CONSTRAINT clinic_settings_address_ck
          CHECK (address IS NULL OR length(trim(address)) > 0)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE clinic_settings
        DROP CONSTRAINT clinic_settings_address_ck,
        DROP COLUMN address
    `);
  }
}
