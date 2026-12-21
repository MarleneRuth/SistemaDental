import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Idempotencia de los POST públicos que crean algo (F5/F7 · API6). Un doble envío o un
 * reintento con mala señal y la misma clave `Idempotency-Key` recibe la misma respuesta en vez
 * de crear otra reserva. Guarda la huella SHA-256 del cuerpo (no el cuerpo) y la respuesta, que
 * no contiene datos del paciente. Las claves vencen a las 24 h y se borran todas las vencidas
 * al reclamar una nueva (índice por `expires_at`).
 */
export class CreateIdempotencyKey1765700000000 implements MigrationInterface {
  name = 'CreateIdempotencyKey1765700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE idempotency_key (
        scope varchar(40) NOT NULL,
        key varchar(128) NOT NULL,
        request_hash char(64) NOT NULL,
        status_code int NULL,
        response jsonb NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        PRIMARY KEY (scope, key)
      )
    `);
    await queryRunner.query(
      'CREATE INDEX idempotency_key_expires_idx ON idempotency_key (expires_at)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE idempotency_key');
  }
}
