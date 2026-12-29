import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Radiografías del paciente (V-38, PROPUESTA; pedido de la propietaria, 2026-12-29). Los
 * archivos (solo PDF, hasta 10 MB) se guardan en la base, como las imágenes del portal (decisión
 * de la propietaria). Son datos clínicos: solo la doctora los ve y no se borran desde la app.
 * El archivo no cambia; solo el tipo, la fecha y la descripción, con auditoría.
 */
export class CreatePatientRadiographs1766400000000 implements MigrationInterface {
  name = 'CreatePatientRadiographs1766400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE patient_radiograph (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        patient_id uuid NOT NULL REFERENCES patient(id),
        kind varchar(16) NOT NULL,
        taken_on date NOT NULL,
        description varchar(500) NULL,
        mime_type varchar(32) NOT NULL,
        file_name varchar(120) NOT NULL,
        bytes bytea NOT NULL,
        size_bytes integer NOT NULL,
        sha256 char(64) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by uuid NULL REFERENCES dentist_user(id),
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by uuid NULL REFERENCES dentist_user(id),
        CONSTRAINT patient_radiograph_kind_ck
          CHECK (kind IN ('periapical', 'panoramica', 'bitewing', 'oclusal', 'otra')),
        CONSTRAINT patient_radiograph_mime_ck
          CHECK (mime_type = 'application/pdf'),
        CONSTRAINT patient_radiograph_size_ck
          CHECK (size_bytes = octet_length(bytes) AND size_bytes > 0 AND size_bytes <= 10485760),
        CONSTRAINT patient_radiograph_description_ck
          CHECK (description IS NULL OR length(btrim(description)) > 0)
      )
    `);
    await queryRunner.query(
      'CREATE INDEX patient_radiograph_patient_idx ON patient_radiograph (patient_id, taken_on DESC)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE patient_radiograph');
  }
}
