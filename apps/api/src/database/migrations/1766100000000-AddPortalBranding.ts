import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Marca del portal configurable desde el panel (V-37, PROPUESTA; pedido de la propietaria,
 * 2026-12-21): eslogan, redes sociales y las imágenes de portada, logo e ícono.
 *
 * Las imágenes van en `clinic_image` (no en `clinic_settings`) para que leer la configuración no
 * cargue los bytes. Sin fila = se usa la imagen por defecto del sitio. Topes de tamaño y tipos
 * también en la base.
 */
export class AddPortalBranding1766100000000 implements MigrationInterface {
  name = 'AddPortalBranding1766100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE clinic_settings
        ADD COLUMN slogan varchar(120) NULL,
        ADD COLUMN slogan_highlight varchar(60) NULL,
        ADD COLUMN facebook_url varchar(200) NULL,
        ADD COLUMN instagram_url varchar(200) NULL,
        ADD COLUMN tiktok_url varchar(200) NULL,
        ADD CONSTRAINT clinic_settings_social_https_ck CHECK (
          (facebook_url IS NULL OR facebook_url LIKE 'https://%') AND
          (instagram_url IS NULL OR instagram_url LIKE 'https://%') AND
          (tiktok_url IS NULL OR tiktok_url LIKE 'https://%')
        )
    `);
    await queryRunner.query(`
      CREATE TABLE clinic_image (
        kind varchar(10) PRIMARY KEY,
        mime_type varchar(20) NOT NULL,
        bytes bytea NOT NULL,
        size_bytes integer NOT NULL,
        sha256 char(64) NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by uuid NULL REFERENCES dentist_user(id),
        CONSTRAINT clinic_image_kind_ck CHECK (kind IN ('hero', 'logo', 'icon')),
        CONSTRAINT clinic_image_mime_ck
          CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
        CONSTRAINT clinic_image_size_ck CHECK (
          size_bytes = octet_length(bytes) AND size_bytes > 0 AND size_bytes <= CASE kind
            WHEN 'hero' THEN 2097152 WHEN 'logo' THEN 1048576 ELSE 524288 END
        )
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE clinic_image');
    await queryRunner.query(`
      ALTER TABLE clinic_settings
        DROP CONSTRAINT clinic_settings_social_https_ck,
        DROP COLUMN tiktok_url,
        DROP COLUMN instagram_url,
        DROP COLUMN facebook_url,
        DROP COLUMN slogan_highlight,
        DROP COLUMN slogan
    `);
  }
}
