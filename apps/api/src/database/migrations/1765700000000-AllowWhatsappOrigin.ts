import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Reservar desde WhatsApp (V-36, PROPUESTA): pacientes y citas pueden tener origen `whatsapp`.
 * Al revertir, esas filas pasan a `web` (el canal público más cercano) para que el CHECK anterior
 * vuelva a aplicar; no se borra nada.
 */
export class AllowWhatsappOrigin1765700000000 implements MigrationInterface {
  name = 'AllowWhatsappOrigin1765700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['patient', 'appointment']) {
      await queryRunner.query(`
        ALTER TABLE ${table}
          DROP CONSTRAINT ${table}_origin_check,
          ADD CONSTRAINT ${table}_origin_check
            CHECK (origin IN ('web', 'dentist', 'whatsapp'))
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['patient', 'appointment']) {
      await queryRunner.query(`UPDATE ${table} SET origin = 'web' WHERE origin = 'whatsapp'`);
      await queryRunner.query(`
        ALTER TABLE ${table}
          DROP CONSTRAINT ${table}_origin_check,
          ADD CONSTRAINT ${table}_origin_check CHECK (origin IN ('web', 'dentist'))
      `);
    }
  }
}
