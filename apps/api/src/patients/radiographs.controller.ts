import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RADIOGRAPH_MAX_BYTES, type Radiograph } from '@sistema-dental/contracts';
import type { Request, Response } from 'express';
import { CurrentAuth } from '../auth/auth.decorators';
import type { AuthContext } from '../auth/auth.types';
import { getRequestId } from '../common/request-id';
import { UpdateRadiographDto, UploadRadiographDto } from './radiograph.dto';
import { RadiographsService, type UploadedRadiographFile } from './radiographs.service';

const uuid = new ParseUUIDPipe({ version: '4' });

/** `filename*` con UTF-8 (RFC 5987) y un nombre ASCII de respaldo. */
function contentDisposition(kind: 'inline' | 'attachment', fileName: string): string {
  const ascii = fileName
    .normalize('NFD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/["\\]/g, '');
  return `${kind}; filename="${ascii || 'radiografia'}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/**
 * Radiografías del paciente (V-38): solo panel (prefijo /admin, SIN @Public()). No hay DELETE:
 * son datos clínicos y el archivo no se reemplaza; solo se corrigen tipo, fecha y descripción.
 */
@Controller('admin/patients')
export class AdminRadiographsController {
  constructor(private readonly radiographs: RadiographsService) {}

  @Get(':id/radiographs')
  list(@Param('id', uuid) id: string): Promise<Radiograph[]> {
    return this.radiographs.list(id);
  }

  /** Multipart: el archivo en `file` y los campos `kind`, `takenOn`, `description`. */
  @Post(':id/radiographs')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: RADIOGRAPH_MAX_BYTES, files: 1, fields: 5, parts: 6 },
      // Los navegadores mandan el nombre del archivo en UTF-8 (tildes, ñ).
      defParamCharset: 'utf8',
    } as Parameters<typeof FileInterceptor>[1]),
  )
  upload(
    @Param('id', uuid) id: string,
    @UploadedFile() file: UploadedRadiographFile | undefined,
    @Body() dto: UploadRadiographDto,
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
  ): Promise<Radiograph> {
    return this.radiographs.upload(id, file, dto, auth.user.id, {
      requestId: getRequestId(req),
      ip: req.ip,
    });
  }

  @Patch(':id/radiographs/:radiographId')
  update(
    @Param('id', uuid) id: string,
    @Param('radiographId', uuid) radiographId: string,
    @Body() dto: UpdateRadiographDto,
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
  ): Promise<Radiograph> {
    return this.radiographs.update(id, radiographId, dto, auth.user.id, {
      requestId: getRequestId(req),
      ip: req.ip,
    });
  }

  /** El archivo, para verlo (`inline`) o con `?download=1` para descargarlo (auditado). */
  @Get(':id/radiographs/:radiographId/file')
  async file(
    @Param('id', uuid) id: string,
    @Param('radiographId', uuid) radiographId: string,
    @Query('download') download: string | undefined,
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const asDownload = download === '1';
    const file = await this.radiographs.file(id, radiographId, asDownload, auth.user.id, {
      requestId: getRequestId(req),
      ip: req.ip,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      contentDisposition(asDownload ? 'attachment' : 'inline', file.fileName),
    );
    // Para verlo dentro del panel: solo el mismo sitio puede mostrarlo en un marco. Una política
    // más estricta (default-src 'none') deja en blanco el visor de PDF del navegador.
    res.setHeader(
      'Content-Security-Policy',
      asDownload ? "default-src 'none'" : "frame-ancestors 'self'",
    );
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.type(file.mimeType).send(file.bytes);
  }
}
