import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Correo que escribe quien reserva como «ya estoy registrado» (auditoría 2026-12-22, AUD-13). Se
 * guarda en la cita, para sus avisos, y no en la ficha: nombre y celular no prueban de quién es.
 */
export class AddAppointmentContactEmail1766200000000 implements MigrationInterface {
  name = 'AddAppointmentContactEmail1766200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE appointment ADD COLUMN contact_email varchar(254) NULL');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE appointment DROP COLUMN contact_email');
  }
}
