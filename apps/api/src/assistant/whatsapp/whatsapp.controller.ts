import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../auth/auth.decorators';
import { WhatsappService } from './whatsapp.service';
import { sameSecret, validSignature } from './whatsapp.signature';

export const WHATSAPP_SECRETS = Symbol('WHATSAPP_SECRETS');
export interface WhatsappSecrets {
  appSecret: string;
  verifyToken: string;
}

/** Ruta del webhook (sin el prefijo global). La verificación de origen la exceptúa: va firmada. */
export const WHATSAPP_WEBHOOK_PATH = '/api/v1/whatsapp/webhook';

/**
 * Webhook de la Cloud API de WhatsApp (V-35, PROPUESTA). Solo existe con `WHATSAPP_ENABLED=true`
 * (y el asistente encendido); si no, Nest responde 404.
 * - GET: Meta verifica la URL al registrarla: devuelve `hub.challenge` si el verify token coincide.
 * - POST: mensajes entrantes. Solo con firma `X-Hub-Signature-256` válida; responde 200 enseguida
 *   (Meta reintenta si tarda) y los mensajes se procesan después.
 */
@Public()
@Controller('whatsapp')
export class WhatsappController {
  constructor(
    private readonly whatsapp: WhatsappService,
    @Inject(WHATSAPP_SECRETS) private readonly secrets: WhatsappSecrets,
  ) {}

  @Get('webhook')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  verify(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
  ): string {
    if (
      mode !== 'subscribe' ||
      !sameSecret(token, this.secrets.verifyToken) ||
      !challenge ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(challenge)
    ) {
      throw new ForbiddenException('Verificación del webhook rechazada.');
    }
    return challenge;
  }

  @Post('webhook')
  @HttpCode(200)
  receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() body: unknown,
  ): { received: true } {
    if (!validSignature(req.rawBody, signature, this.secrets.appSecret)) {
      throw new UnauthorizedException('Firma del webhook inválida.');
    }
    this.whatsapp.accept(body);
    return { received: true };
  }
}
