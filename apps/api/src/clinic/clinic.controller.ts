import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CLINIC_IMAGE_MAX_BYTES,
  type ClinicSettings,
  type PublicClinicInfo,
} from '@sistema-dental/contracts';
import type { Request, Response } from 'express';
import { CurrentAuth, Public } from '../auth/auth.decorators';
import type { AuthContext } from '../auth/auth.types';
import { getRequestId } from '../common/request-id';
import { UpdateClinicSettingsDto } from './clinic-settings.dto';
import {
  assertClinicImageKind,
  ClinicImagesService,
  type UploadedImage,
} from './clinic-images.service';
import { ClinicService } from './clinic.service';

/** Una imagen con versión en la URL no cambia nunca: el navegador la guarda un año. */
const CACHE_VERSIONED = 'public, max-age=31536000, immutable';
const CACHE_UNVERSIONED = 'public, max-age=300';

/** Datos mínimos para el portal: precio, anticipo, WhatsApp, marca. Sin el QR. */
@Controller('clinic')
export class PublicClinicController {
  constructor(
    private readonly clinic: ClinicService,
    private readonly images: ClinicImagesService,
  ) {}

  @Public()
  @Get()
  info(): Promise<PublicClinicInfo> {
    return this.clinic.getPublicInfo();
  }

  /** Imagen propia del portal (V-37). 404 si la doctora no subió una: la web usa la suya. */
  @Public()
  @Get('images/:kind')
  async image(
    @Param('kind') kindParam: string,
    @Query('v') requested: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const kind = assertClinicImageKind(kindParam);
    const image = await this.images.get(kind);
    if (!image) throw new NotFoundException('La clínica no cargó esta imagen.');
    const etag = `"${image.version}"`;
    res.setHeader('ETag', etag);
    res.setHeader(
      'Cache-Control',
      requested === image.version ? CACHE_VERSIONED : CACHE_UNVERSIONED,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.type(image.mimeType).send(image.bytes);
  }
}

/** Panel del dentista: prefijo /admin y SIN @Public(). No hay POST ni DELETE: es una sola fila. */
@Controller('admin/clinic-settings')
export class AdminClinicController {
  constructor(
    private readonly clinic: ClinicService,
    private readonly images: ClinicImagesService,
  ) {}

  @Get()
  get(): Promise<ClinicSettings> {
    return this.clinic.getSettings();
  }

  @Patch()
  update(
    @Body() dto: UpdateClinicSettingsDto,
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
  ): Promise<ClinicSettings> {
    return this.clinic.update(dto, auth.user.id, { requestId: getRequestId(req), ip: req.ip });
  }

  /** Sube o reemplaza una imagen (multipart, campo `file`). El tipo se mira en los bytes. */
  @Put('images/:kind')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: CLINIC_IMAGE_MAX_BYTES.hero, files: 1, fields: 0, parts: 1 },
    }),
  )
  async putImage(
    @Param('kind') kindParam: string,
    @UploadedFile() file: UploadedImage | undefined,
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
  ): Promise<ClinicSettings> {
    const kind = assertClinicImageKind(kindParam);
    await this.images.put(kind, file, auth.user.id, { requestId: getRequestId(req), ip: req.ip });
    return this.clinic.getSettings();
  }

  /** Quita la imagen propia: el portal vuelve a la imagen por defecto. */
  @Delete('images/:kind')
  @HttpCode(200)
  async removeImage(
    @Param('kind') kindParam: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
  ): Promise<ClinicSettings> {
    const kind = assertClinicImageKind(kindParam);
    await this.images.remove(kind, auth.user.id, { requestId: getRequestId(req), ip: req.ip });
    return this.clinic.getSettings();
  }
}
