import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';

export const BOOKING_RATE_LIMITED =
  'Hiciste varias reservas seguidas desde esta conexión. Completa el pago de las que tienes, espera su confirmación o escríbenos por WhatsApp.';

/** Las filas sirven para la ventana de 24 h; se guardan 48 h y luego se borran. */
const RETENTION_HOURS = 48;

/**
 * Límites de la reserva por origen (web: la IP; WhatsApp: el número que escribe) (F7 · API6, revisión C-02). Valores confirmados por el
 * propietario (2026-12-06): 3 reservas sin pagar a la vez y 10 por día.
 *
 * El tope de pendientes es por paciente, así que con un celular distinto en cada reserva se
 * podía apartar toda la agenda cada 8 minutos. Aquí se cuenta por origen (hash de la IP):
 * - reservas que siguen apartando franja (`por_pagar` con plazo vigente, o con un comprobante que
 *   la doctora aún no confirma: cualquiera puede inventar uno);
 * - reservas web creadas en las últimas 24 h (un ritmo lento no rodea el límite).
 *
 * Corre dentro de la transacción de la reserva, con el candado del origen (el mismo de
 * «Mis consultas»; en PostgreSQL es reentrante), para que varias peticiones simultáneas no se
 * salten el tope. Los valores se cambian con variables de entorno; las pruebas los suben.
 */
@Injectable()
export class PublicBookingLimitsService {
  private readonly maxActiveHolds: number;
  private readonly maxPerDay: number;

  constructor(config: ConfigService) {
    this.maxActiveHolds = Number(config.get('PUBLIC_BOOKING_MAX_ACTIVE_HOLDS_PER_ORIGIN') ?? 3);
    this.maxPerDay = Number(config.get('PUBLIC_BOOKING_MAX_PER_DAY_PER_ORIGIN') ?? 10);
  }

  /** Toma el candado del origen y lanza 429 si ya alcanzó alguno de los dos topes. */
  async assertWithinLimits(manager: EntityManager, origin: string): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [origin]);
    const [usage] = await manager.query<{ today: string; active: string }[]>(
      `SELECT count(*) AS today,
              count(*) FILTER (
                WHERE a.status = 'por_pagar'
                  AND (a.hold_expires_at >= now()
                       OR EXISTS (SELECT 1 FROM payment_proof pp WHERE pp.appointment_id = a.id))
              ) AS active
         FROM public_booking_origin o
         JOIN appointment a ON a.id = o.appointment_id
        WHERE o.origin_hash = $1 AND o.created_at >= now() - interval '24 hours'`,
      [origin],
    );
    if (
      Number(usage?.active ?? 0) >= this.maxActiveHolds ||
      Number(usage?.today ?? 0) >= this.maxPerDay
    ) {
      throw new HttpException(BOOKING_RATE_LIMITED, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /** Registra la reserva recién creada y borra las filas viejas de todos los orígenes. */
  async record(manager: EntityManager, origin: string, appointmentId: string): Promise<void> {
    await manager.query(
      `DELETE FROM public_booking_origin
        WHERE created_at < now() - make_interval(hours => $1::int)`,
      [RETENTION_HOURS],
    );
    await manager.query(
      'INSERT INTO public_booking_origin (appointment_id, origin_hash) VALUES ($1, $2)',
      [appointmentId, origin],
    );
  }
}
