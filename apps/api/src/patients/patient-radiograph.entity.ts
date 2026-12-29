import type { RadiographKind, RadiographMimeType } from '@sistema-dental/contracts';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Radiografía del paciente (V-38, migración `CreatePatientRadiographs1766400000000`). */
@Entity({ name: 'patient_radiograph' })
export class PatientRadiograph {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'patient_id', type: 'uuid' })
  patientId!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: RadiographKind;

  /** `date` llega de PostgreSQL como texto `YYYY-MM-DD`. */
  @Column({ name: 'taken_on', type: 'date' })
  takenOn!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description!: string | null;

  @Column({ name: 'mime_type', type: 'varchar', length: 32 })
  mimeType!: RadiographMimeType;

  @Column({ name: 'file_name', type: 'varchar', length: 120 })
  fileName!: string;

  /** El archivo: nunca se lee salvo para servirlo. */
  @Column({ type: 'bytea', select: false })
  bytes!: Buffer;

  @Column({ name: 'size_bytes', type: 'integer' })
  sizeBytes!: number;

  @Column({ type: 'char', length: 64 })
  sha256!: string;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;
}
