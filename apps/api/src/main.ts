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
  await app.listen(config.getOrThrow<number>('PORT'));
}

void main();
