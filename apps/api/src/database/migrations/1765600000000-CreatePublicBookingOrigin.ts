import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Límite de reservas web por origen (F7 · API6, revisión de seguridad C-02).
 *
 * Sin él, un script podía apartar todas las franjas cada 8 minutos usando un celular distinto
 * en cada reserva (el tope de pendientes es por paciente) y llenar `patient` de registros basura.
 * Cada reserva web deja aquí el hash de su origen (nunca la IP en claro, igual que la auditoría).
 * Las filas de más de 48 h se borran al registrar reservas nuevas; si la cita se borra, la fila
 * se va con ella.
 */
export class CreatePublicBookingOrigin1765600000000 implements MigrationInterface {
  name = 'CreatePublicBookingOrigin1765600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public_booking_origin (
        appointment_id uuid PRIMARY KEY REFERENCES appointment (id) ON DELETE CASCADE,
        origin_hash varchar(64) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX public_booking_origin_origin_idx ON public_booking_origin (origin_hash, created_at)',
    );
    await queryRunner.query(
      'CREATE INDEX public_booking_origin_created_idx ON public_booking_origin (created_at)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE public_booking_origin');
  }
}
