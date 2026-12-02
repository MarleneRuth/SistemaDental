import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ficha estructurada de la historia clínica (T-16): anamnesis, estado bucal, odontograma por
 * caras y plan de tratamiento, guardados juntos dentro de cada versión. La forma la valida la
 * API con `clinicalChartError` (contratos). Las versiones anteriores quedan con `{}` (sin datos).
 * El disparador `clinical_version_immutable` sigue impidiendo UPDATE y DELETE.
 */
export class AddClinicalChart1765500000000 implements MigrationInterface {
  name = 'AddClinicalChart1765500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ADD COLUMN con DEFAULT constante no reescribe filas (no dispara el trigger de UPDATE).
    await queryRunner.query(`
      ALTER TABLE clinical_version
        ADD COLUMN chart jsonb NOT NULL DEFAULT '{}'::jsonb,
        ADD CONSTRAINT clinical_version_chart_object_ck CHECK (jsonb_typeof(chart) = 'object'),
        ADD CONSTRAINT clinical_version_chart_size_ck CHECK (pg_column_size(chart) <= 200000)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE clinical_version
        DROP CONSTRAINT clinical_version_chart_size_ck,
        DROP CONSTRAINT clinical_version_chart_object_ck,
        DROP COLUMN chart
    `);
  }
}
