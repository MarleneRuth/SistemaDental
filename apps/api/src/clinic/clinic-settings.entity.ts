import { Column, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** `bigint` llega de PostgreSQL como texto; los importes son centavos enteros chicos. */
const centsTransformer = {
  to: (value: number) => value,
  from: (value: string | number) => Number(value),
};

/**
 * Entidad de `clinic_settings` (migración `CreateClinicSettings1764500000000`).
 * Hay UNA sola fila: la base lo garantiza con un índice único.
 */
@Entity({ name: 'clinic_settings' })
export class ClinicSettingsRow {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'consultation_price_cents', type: 'bigint', transformer: centsTransformer })
  consultationPriceCents!: number;

  @Column({ name: 'deposit_cents', type: 'bigint', transformer: centsTransformer })
  depositCents!: number;

  @Column({ type: 'char', length: 3, default: 'BOB' })
  currency!: string;

  @Column({ name: 'payment_qr_ref', type: 'varchar', length: 500, nullable: true })
  paymentQrRef!: string | null;

  @Column({ name: 'whatsapp_phone', type: 'varchar', length: 16, nullable: true })
  whatsappPhone!: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  address!: string | null;

  /** Marca del portal (V-37): eslogan y redes; null = no se muestra o texto por defecto. */
  @Column({ type: 'varchar', length: 120, nullable: true })
  slogan!: string | null;

  @Column({ name: 'slogan_highlight', type: 'varchar', length: 60, nullable: true })
  sloganHighlight!: string | null;

  @Column({ name: 'facebook_url', type: 'varchar', length: 200, nullable: true })
  facebookUrl!: string | null;

  @Column({ name: 'instagram_url', type: 'varchar', length: 200, nullable: true })
  instagramUrl!: string | null;

  @Column({ name: 'tiktok_url', type: 'varchar', length: 200, nullable: true })
  tiktokUrl!: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;
}
