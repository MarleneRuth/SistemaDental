/** Utilidades compartidas por las pruebas de cobertura de rutas (F7 · API5). */
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import { IS_PUBLIC } from '../../src/auth/auth.decorators';
import type { TestApp } from './helpers';

export const EXPECTED_PUBLIC = [
  'GET /api/v1/appointments/:id',
  'GET /api/v1/availability/days',
  'GET /api/v1/availability/slots',
  'GET /api/v1/clinic',
  // Imágenes de la marca del portal (V-37): solo lectura, bytes ya validados al subir.
  'GET /api/v1/clinic/images/:kind',
  'GET /api/v1/health',
  'GET /api/v1/treatments',
  'POST /api/v1/appointments',
  'POST /api/v1/appointments/:id/payment-proof',
  'POST /api/v1/appointments/lookup',
  'POST /api/v1/auth/login',
];

/**
 * Rutas públicas que existen SOLO con el asistente (V-34, ADR-013) y el bot de WhatsApp (V-35,
 * ADR-014) encendidos. El webhook se protege con la firma de Meta, no con sesión.
 */
export const EXPECTED_PUBLIC_WITH_ASSISTANT = [
  'GET /api/v1/assistant',
  'GET /api/v1/whatsapp/webhook',
  'POST /api/v1/assistant/messages',
  'POST /api/v1/whatsapp/webhook',
];

/** Variables que cambia esta prueba (el `.env` local puede tener el asistente encendido). */
export const FLAG_KEYS = [
  'ASSISTANT_ENABLED',
  'ASSISTANT_LLM_PROVIDER',
  'WHATSAPP_ENABLED',
  'WHATSAPP_BOOKING_ENABLED',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'PUBLIC_WEB_URL',
] as const;
const savedEnv = Object.fromEntries(FLAG_KEYS.map((k) => [k, process.env[k]]));
export function restoreEnv(): void {
  for (const key of FLAG_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
}

export function publicRoutesOf(routes: Route[]): string[] {
  return routes
    .filter((r) => r.isPublic)
    .map((r) => `${r.method} ${r.path}`)
    .sort();
}

export interface Route {
  method: string;
  path: string;
  isPublic: boolean;
}

function joinPath(...parts: (string | string[] | undefined)[]): string {
  const segments = parts
    .flatMap((p) => (Array.isArray(p) ? p : [p]))
    .filter((p): p is string => typeof p === 'string' && p !== '' && p !== '/')
    .map((p) => p.replace(/^\/+|\/+$/g, ''));
  return '/' + ['api/v1', ...segments].join('/');
}

export function collectRoutes(ctx: TestApp): Route[] {
  const routes: Route[] = [];
  for (const module of ctx.app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype as (new (...args: unknown[]) => unknown) | undefined;
      if (!controller) continue;
      const classPath = Reflect.getMetadata(PATH_METADATA, controller) as string | undefined;
      const classPublic = Reflect.getMetadata(IS_PUBLIC, controller) === true;
      const proto = controller.prototype as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const methodPath = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
        if (methodPath === undefined) continue;
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
        routes.push({
          method: method!,
          path: joinPath(classPath, methodPath),
          isPublic: classPublic || Reflect.getMetadata(IS_PUBLIC, handler) === true,
        });
      }
    }
  }
  return routes;
}
