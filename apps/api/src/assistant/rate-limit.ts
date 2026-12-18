import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { todayInClinicTimeZone } from '@sistema-dental/contracts';
import type { Request } from 'express';

/**
 * Límite de mensajes al asistente por IP (V-34): N por minuto y M por día de La Paz.
 *
 * En memoria, sin dependencias nuevas: la API no usa `@nestjs/throttler`, los límites que ya
 * existen guardan intentos en tablas (eso pediría una migración, fuera del alcance del
 * prototipo) y las conversaciones también viven en memoria de un solo proceso. La IP solo se
 * usa como llave en memoria: nunca va al log ni a la base. Detrás de un proxy, `TRUST_PROXY`
 * debe estar bien configurado; varias personas detrás de una misma IP comparten el límite.
 */
export interface RateLimits {
  perMinute: number;
  perDay: number;
}

/** Llaves (IP) en memoria, como máximo; al pasarlo se descartan las más antiguas. */
const MAX_KEYS = 20_000;

interface Counter {
  minuteStart: number;
  minuteCount: number;
  day: string;
  dayCount: number;
}

export class RateLimiter {
  private readonly counters = new Map<string, Counter>();

  constructor(
    private readonly limits: RateLimits,
    private readonly now: () => number = Date.now,
  ) {}

  /** Cuenta un mensaje. Devuelve `minute` o `day` si se pasó ese límite (y no lo cuenta). */
  hit(key: string): 'minute' | 'day' | null {
    const t = this.now();
    const today = todayInClinicTimeZone(new Date(t));
    let counter = this.counters.get(key);
    if (!counter) {
      if (this.counters.size >= MAX_KEYS) {
        const first = this.counters.keys().next();
        if (!first.done) {
          this.counters.delete(first.value);
        }
      }
      counter = { minuteStart: t, minuteCount: 0, day: today, dayCount: 0 };
      this.counters.set(key, counter);
    }
    if (t - counter.minuteStart >= 60_000) {
      counter.minuteStart = t;
      counter.minuteCount = 0;
    }
    if (counter.day !== today) {
      counter.day = today;
      counter.dayCount = 0;
    }
    if (counter.dayCount >= this.limits.perDay) {
      return 'day';
    }
    if (counter.minuteCount >= this.limits.perMinute) {
      return 'minute';
    }
    counter.minuteCount += 1;
    counter.dayCount += 1;
    return null;
  }
}

export const ASSISTANT_RATE_LIMITER = Symbol('ASSISTANT_RATE_LIMITER');

@Injectable()
export class AssistantRateLimitGuard implements CanActivate {
  constructor(@Inject(ASSISTANT_RATE_LIMITER) private readonly limiter: RateLimiter) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const exceeded = this.limiter.hit(req.ip ?? 'desconocida');
    if (exceeded === 'minute') {
      throw new HttpException(
        'Enviaste muchos mensajes seguidos. Espera un minuto e inténtalo de nuevo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (exceeded === 'day') {
      throw new HttpException(
        'Llegaste al límite de mensajes de hoy. Puedes escribirnos por WhatsApp o reservar en la página.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
