import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CLINIC_IMAGE_KINDS,
  CLINIC_IMAGE_LABELS,
  CLINIC_IMAGE_MAX_BYTES,
  type ClinicImageKind,
  type ClinicImageMimeType,
  type ClinicImageVersions,
} from '@sistema-dental/contracts';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AuditService, RequestContext } from '../audit/audit.service';
import { ClinicImageRow } from './clinic-image.entity';

const KIND_INVALID = 'Esa imagen no existe.';
const FILE_MISSING = 'Elige un archivo de imagen.';
const TYPE_INVALID = 'La imagen debe ser PNG, JPG o WebP.';

/** Largo de la versión pública: los primeros 16 caracteres del sha256 bastan para la caché. */
const VERSION_LENGTH = 16;

export function isClinicImageKind(value: string): value is ClinicImageKind {
  return (CLINIC_IMAGE_KINDS as readonly string[]).includes(value);
}

export function assertClinicImageKind(value: string): ClinicImageKind {
  if (!isClinicImageKind(value)) throw new NotFoundException(KIND_INVALID);
  return value;
}

/**
 * Tipo real de la imagen según sus primeros bytes. No se confía en el nombre ni en el tipo que
 * declara el navegador: un archivo que no es PNG, JPEG ni WebP se rechaza.
 */
export function sniffImageType(bytes: Buffer): ClinicImageMimeType | null {
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function maxSizeMessage(kind: ClinicImageKind): string {
  const max = CLINIC_IMAGE_MAX_BYTES[kind];
  const size = max >= 1024 * 1024 ? `${max / (1024 * 1024)} MB` : `${max / 1024} KB`;
  return `${CLINIC_IMAGE_LABELS[kind]}: el archivo supera ${size}.`;
}

/** Lo que el controlador entrega del archivo subido (memoria de multer). */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

export interface StoredImage {
  mimeType: ClinicImageMimeType;
  bytes: Buffer;
  version: string;
}

/**
 * Imágenes propias del portal (V-37): portada, logo e ícono, guardadas en la base (decisión de la
 * propietaria). La auditoría registra tipo, tamaño y huella; nunca los bytes.
 */
@Injectable()
export class ClinicImagesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async versions(): Promise<ClinicImageVersions> {
    const rows = await this.dataSource
      .getRepository(ClinicImageRow)
      .find({ select: { kind: true, sha256: true } });
    const result: ClinicImageVersions = { hero: null, logo: null, icon: null };
    for (const row of rows) {
      if (isClinicImageKind(row.kind)) result[row.kind] = row.sha256.slice(0, VERSION_LENGTH);
    }
    return result;
  }

  async get(kind: ClinicImageKind): Promise<StoredImage | null> {
    const row = await this.dataSource
      .getRepository(ClinicImageRow)
      .createQueryBuilder('i')
      .addSelect('i.bytes')
      .where('i.kind = :kind', { kind })
      .getOne();
    if (!row) return null;
    return {
      mimeType: row.mimeType,
      bytes: row.bytes,
      version: row.sha256.slice(0, VERSION_LENGTH),
    };
  }

  async put(
    kind: ClinicImageKind,
    file: UploadedImage | undefined,
    actorUserId: string,
    ctx: RequestContext,
  ): Promise<void> {
    if (!file || file.size === 0) throw new BadRequestException(FILE_MISSING);
    if (file.size > CLINIC_IMAGE_MAX_BYTES[kind]) {
      throw new BadRequestException(maxSizeMessage(kind));
    }
    const mimeType = sniffImageType(file.buffer);
    if (!mimeType) throw new BadRequestException(TYPE_INVALID);
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(ClinicImageRow);
      const before = await repo.findOne({
        where: { kind },
        lock: { mode: 'pessimistic_write' },
      });
      if (before?.sha256 === sha256) return;
      await repo.save({
        kind,
        mimeType,
        bytes: file.buffer,
        sizeBytes: file.buffer.length,
        sha256,
        updatedAt: new Date(),
        updatedBy: actorUserId,
      });
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId,
          entityType: 'clinic_image',
          action: 'clinic_image_updated',
          before: before ? snapshot(before) : { kind },
          after: { kind, mimeType, sizeBytes: file.buffer.length, sha256 },
        },
        ctx,
        manager,
      );
    });
  }

  async remove(kind: ClinicImageKind, actorUserId: string, ctx: RequestContext): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(ClinicImageRow);
      const before = await repo.findOne({ where: { kind }, lock: { mode: 'pessimistic_write' } });
      if (!before) return;
      await repo.delete({ kind });
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId,
          entityType: 'clinic_image',
          action: 'clinic_image_removed',
          before: snapshot(before),
          after: { kind },
        },
        ctx,
        manager,
      );
    });
  }
}

function snapshot(row: ClinicImageRow): Record<string, unknown> {
  return { kind: row.kind, mimeType: row.mimeType, sizeBytes: row.sizeBytes, sha256: row.sha256 };
}
