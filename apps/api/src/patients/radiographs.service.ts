import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CLINIC_TIME_ZONE,
  RADIOGRAPH_MAX_BYTES,
  type Radiograph,
  type RadiographMimeType,
} from '@sistema-dental/contracts';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService, RequestContext } from '../audit/audit.service';
import { PatientRadiograph } from './patient-radiograph.entity';
import type { UpdateRadiographDto, UploadRadiographDto } from './radiograph.dto';

const PATIENT_NOT_FOUND = 'El paciente no existe.';
const RADIOGRAPH_NOT_FOUND = 'La radiografía no existe.';
const FILE_MISSING = 'Elige un archivo PDF.';
const TYPE_INVALID = 'La radiografía debe ser un archivo PDF.';
const TOO_BIG = 'El archivo supera 10 MB.';
const DATE_INVALID = 'La fecha de la radiografía no es válida.';
const DATE_FUTURE = 'La fecha de la radiografía no puede ser posterior a hoy.';

/** Lo que el controlador entrega del archivo subido (memoria de multer). */
export interface UploadedRadiographFile {
  buffer: Buffer;
  size: number;
  originalname?: string;
}

export interface RadiographFile {
  mimeType: RadiographMimeType;
  fileName: string;
  bytes: Buffer;
}

/** Tipo real según los primeros bytes: solo PDF (`%PDF-`). Cualquier otro archivo, null. */
export function sniffRadiographType(bytes: Buffer): RadiographMimeType | null {
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

/**
 * Nombre que se guarda y se ofrece al descargar: sin carpetas, solo letras, números, espacios y
 * `. _ -`, con la extensión del tipo real. Sin nombre usable: `radiografia-<fecha>`.
 */
export function safeFileName(
  original: string | undefined,
  mimeType: RadiographMimeType,
  takenOn: string,
): string {
  const ext = mimeType === 'application/pdf' ? '.pdf' : '';
  const base = (original ?? '')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[^.]*$/, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return `${base || `radiografia-${takenOn}`}${ext}`;
}

/** Hoy en La Paz, `YYYY-MM-DD`. */
function todayInClinic(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date());
}

function assertValidDate(value: string): void {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(DATE_INVALID);
  }
  if (value > todayInClinic()) {
    throw new BadRequestException(DATE_FUTURE);
  }
}

function toRadiograph(row: PatientRadiograph): Radiograph {
  return {
    id: row.id,
    patientId: row.patientId,
    kind: row.kind,
    takenOn: row.takenOn,
    description: row.description,
    mimeType: row.mimeType,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Datos que van a la auditoría: nunca los bytes ni el contenido. */
function snapshot(row: PatientRadiograph): Record<string, unknown> {
  return {
    kind: row.kind,
    takenOn: row.takenOn,
    description: row.description,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
  };
}

/**
 * Radiografías del paciente (V-38). Datos clínicos: solo para la doctora, auditados, sin borrado
 * desde la app. Los archivos se guardan en la base (decisión de la propietaria).
 */
@Injectable()
export class RadiographsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private async assertPatient(manager: EntityManager, patientId: string): Promise<void> {
    const [row] = await manager.query<unknown[]>('SELECT 1 FROM patient WHERE id = $1', [
      patientId,
    ]);
    if (!row) throw new NotFoundException(PATIENT_NOT_FOUND);
  }

  async list(patientId: string): Promise<Radiograph[]> {
    await this.assertPatient(this.dataSource.manager, patientId);
    const rows = await this.dataSource.getRepository(PatientRadiograph).find({
      where: { patientId },
      order: { takenOn: 'DESC', createdAt: 'DESC' },
    });
    return rows.map(toRadiograph);
  }

  async upload(
    patientId: string,
    file: UploadedRadiographFile | undefined,
    dto: UploadRadiographDto,
    actorUserId: string,
    ctx: RequestContext,
  ): Promise<Radiograph> {
    if (!file || file.size === 0) throw new BadRequestException(FILE_MISSING);
    if (file.size > RADIOGRAPH_MAX_BYTES) throw new BadRequestException(TOO_BIG);
    const mimeType = sniffRadiographType(file.buffer);
    if (!mimeType) throw new BadRequestException(TYPE_INVALID);
    assertValidDate(dto.takenOn);

    return this.dataSource.transaction(async (manager) => {
      await this.assertPatient(manager, patientId);
      const now = new Date();
      const repo = manager.getRepository(PatientRadiograph);
      const saved = await repo.save(
        repo.create({
          patientId,
          kind: dto.kind,
          takenOn: dto.takenOn,
          description: dto.description ?? null,
          mimeType,
          fileName: safeFileName(file.originalname, mimeType, dto.takenOn),
          bytes: file.buffer,
          sizeBytes: file.buffer.length,
          sha256: createHash('sha256').update(file.buffer).digest('hex'),
          createdAt: now,
          createdBy: actorUserId,
          updatedAt: now,
          updatedBy: actorUserId,
        }),
      );
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId,
          entityType: 'patient_radiograph',
          entityId: saved.id,
          action: 'radiograph_uploaded',
          after: { patientId, ...snapshot(saved) },
        },
        ctx,
        manager,
      );
      return toRadiograph(saved);
    });
  }

  async update(
    patientId: string,
    radiographId: string,
    dto: UpdateRadiographDto,
    actorUserId: string,
    ctx: RequestContext,
  ): Promise<Radiograph> {
    if (dto.takenOn !== undefined) assertValidDate(dto.takenOn);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(PatientRadiograph);
      const current = await repo.findOne({
        where: { id: radiographId, patientId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) throw new NotFoundException(RADIOGRAPH_NOT_FOUND);
      const before = snapshot(current);
      if (dto.kind !== undefined) current.kind = dto.kind;
      if (dto.takenOn !== undefined) current.takenOn = dto.takenOn;
      if (dto.description !== undefined) current.description = dto.description;
      const after = snapshot(current);
      if (JSON.stringify(before) === JSON.stringify(after)) return toRadiograph(current);
      current.updatedAt = new Date();
      current.updatedBy = actorUserId;
      const saved = await repo.save(current);
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId,
          entityType: 'patient_radiograph',
          entityId: saved.id,
          action: 'radiograph_updated',
          before,
          after,
        },
        ctx,
        manager,
      );
      return toRadiograph(saved);
    });
  }

  /** El archivo. Una descarga queda en la auditoría; verlo en la ficha no (ya se audita la ficha). */
  async file(
    patientId: string,
    radiographId: string,
    download: boolean,
    actorUserId: string,
    ctx: RequestContext,
  ): Promise<RadiographFile> {
    const row = await this.dataSource
      .getRepository(PatientRadiograph)
      .createQueryBuilder('r')
      .addSelect('r.bytes')
      .where('r.id = :radiographId AND r.patient_id = :patientId', { radiographId, patientId })
      .getOne();
    if (!row) throw new NotFoundException(RADIOGRAPH_NOT_FOUND);
    if (download) {
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId,
          entityType: 'patient_radiograph',
          entityId: row.id,
          action: 'radiograph_downloaded',
        },
        ctx,
      );
    }
    return { mimeType: row.mimeType, fileName: row.fileName, bytes: row.bytes };
  }
}
