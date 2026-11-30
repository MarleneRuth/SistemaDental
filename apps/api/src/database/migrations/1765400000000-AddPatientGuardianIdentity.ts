import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Nombre y CI del apoderado de un paciente menor (V-28, PROPUESTA). Son opcionales en la base:
 * el panel del dentista los exige para un menor, pero la reserva web no los pide.
 */
export class AddPatientGuardianIdentity1765400000000 implements MigrationInterface {
  name = 'AddPatientGuardianIdentity1765400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE patient
        ADD COLUMN guardian_name varchar(120) NULL,
        ADD COLUMN guardian_ci varchar(20) NULL,
        ADD CONSTRAINT patient_guardian_name_ck
          CHECK (guardian_name IS NULL OR length(trim(guardian_name)) > 0),
        ADD CONSTRAINT patient_guardian_ci_ck CHECK (guardian_ci ~ '^[0-9A-Z-]{4,20}$')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE patient
        DROP CONSTRAINT patient_guardian_ci_ck,
        DROP CONSTRAINT patient_guardian_name_ck,
        DROP COLUMN guardian_ci,
        DROP COLUMN guardian_name
    `);
  }
}
