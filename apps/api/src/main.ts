import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { securityOptionsFromConfig } from './common/security-options';

async function main(): Promise<void> {
  // rawBody: el webhook de WhatsApp (V-35) verifica la firma de Meta sobre los bytes exactos.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  const config = app.get(ConfigService);
  configureApp(app, securityOptionsFromConfig(config));
  app.enableShutdownHooks();
  const port = config.getOrThrow<number>('PORT');
  const host = config.get<string>('HOST');
  // Con HOST (127.0.0.1 en producción) la API no se ve fuera del servidor; sin él, todas las interfaces.
  await (host ? app.listen(port, host) : app.listen(port));
}

void main();
