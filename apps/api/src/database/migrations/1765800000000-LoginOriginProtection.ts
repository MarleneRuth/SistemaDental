import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * R-1 de la revisión F7 (decidido por el propietario el 2026-12-07): el bloqueo por cuenta
 * permitía a cualquiera dejar fuera al dentista indefinidamente.
 *
 * - `login_origin_failure`: logins fallidos por origen (hash de la IP). 10 en 15 min bloquean
 *   ese origen, sea cual sea la cuenta. Retención 24 h.
 * - `dentist_known_origin`: orígenes desde los que el dentista inició sesión con éxito. El
 *   bloqueo de la cuenta no se aplica desde ellos durante 30 días (siguen sujetos al límite por
 *   origen). Se borran al bloquear la cuenta desde el cambio de contraseña (sesión robada).
 */
export class LoginOriginProtection1765800000000 implements MigrationInterface {
  name = 'LoginOriginProtection1765800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE login_origin_failure (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        origin_hash varchar(64) NOT NULL,
        attempted_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX login_origin_failure_origin_idx ON login_origin_failure (origin_hash, attempted_at)',
    );
    await queryRunner.query(
      'CREATE INDEX login_origin_failure_attempted_idx ON login_origin_failure (attempted_at)',
    );
    await queryRunner.query(`
      CREATE TABLE dentist_known_origin (
        user_id uuid NOT NULL REFERENCES dentist_user (id) ON DELETE CASCADE,
        origin_hash varchar(64) NOT NULL,
        last_success_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, origin_hash)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE dentist_known_origin');
    await queryRunner.query('DROP TABLE login_origin_failure');
  }
}
