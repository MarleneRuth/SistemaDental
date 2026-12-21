import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { ClinicImageKind, ClinicImageMimeType } from '@sistema-dental/contracts';

/**
 * Imagen propia del portal (V-37, migración `AddPortalBranding1766100000000`): portada, logo o
 * ícono. Sin fila, el portal usa la imagen por defecto del sitio.
 */
@Entity({ name: 'clinic_image' })
export class ClinicImageRow {
  @PrimaryColumn({ type: 'varchar', length: 10 })
  kind!: ClinicImageKind;

  @Column({ name: 'mime_type', type: 'varchar', length: 20 })
  mimeType!: ClinicImageMimeType;

  @Column({ type: 'bytea', select: false })
  bytes!: Buffer;

  @Column({ name: 'size_bytes', type: 'integer' })
  sizeBytes!: number;

  @Column({ type: 'char', length: 64 })
  sha256!: string;

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;
}
