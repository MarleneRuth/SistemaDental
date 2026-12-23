import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BOOKING_HOLD_MINUTES,
  BOOKING_NO_TREATMENT,
  BOOKING_SLOT_UNAVAILABLE,
  CLINIC_TIME_ZONE,
  MAX_PENDING_APPOINTMENTS_PER_PATIENT,
  SLOT_MINUTES,
  normalizeReceiptNumber,
  type AppointmentStatus,
  type BookingPatientRequest,
  type PublicBookingDetail,
  type PaymentProofReceived,
  type PublicBooking,
} from '@sistema-dental/contracts';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService, RequestContext } from '../audit/audit.service';
import { IdempotencyService, requestHash } from '../common/idempotency.service';
import { BookingNotifier } from '../notifications/booking-notifier';
import {
  NEW_ALREADY_EXISTS,
  PATIENT_CI_CONSTRAINT,
  PatientsService,
  RETURNING_NOT_FOUND,
  WEB_REGISTRATION_FAILED,
  isUniqueViolation,
  type WhatsappBookingPatient,
  violatedConstraint,
} from '../patients/patients.service';
import { AppointmentHoldsService, HOLD_EXPIRED_REASON } from './appointment-holds.service';
import { PublicBookingLimitsService } from './public-booking-limits.service';
import { BLOCKED, PublicLookupService } from './public-lookup.service';
import type { Patient } from '../patients/patient.entity';
import type { CreatePublicBookingDto, SubmitPaymentProofDto } from './booking.dto';

/** Reserva por WhatsApp (V-36): franja elegida y paciente según `findOrCreateForWhatsapp`. */
export interface WhatsappBookingRequest {
  treatmentId: string;
  startsAt: string;
  patient: WhatsappBookingPatient;
}

/** Reserva creada, o el error que se lanza DESPUÉS de confirmar la transacción. */
type BookOutcome = (PublicBooking & { patientName: string }) | HttpException;

/**
 * Respuestas de la reserva web que dicen si unos datos son o no de un paciente. Cuentan como
 * intento fallido de «Mis consultas» (RF-09): sin eso, servirían para adivinar sin límite.
 */
const COUNTED_REJECTIONS = [RETURNING_NOT_FOUND, NEW_ALREADY_EXISTS, WEB_REGISTRATION_FAILED];

/** La respuesta pública de la reserva, sin el nombre del paciente (solo lo usa el aviso). */
function withoutPatientName(booking: PublicBooking & { patientName: string }): PublicBooking {
  const copy: Partial<PublicBooking & { patientName: string }> = { ...booking };
  delete copy.patientName;
  return copy as PublicBooking;
}

const NO_TREATMENT = BOOKING_NO_TREATMENT;
const SLOT_UNAVAILABLE = BOOKING_SLOT_UNAVAILABLE;
const TOO_MANY_PENDING = `Ya tienes ${MAX_PENDING_APPOINTMENTS_PER_PATIENT} consultas pendientes de pago. Completa o espera a que venzan antes de reservar otra.`;

const NOT_FOUND = 'No encontramos esa reserva.';
const HOLD_EXPIRED =
  'La reserva venció y el horario se liberó. Escríbenos por WhatsApp para ayudarte con tu pago.';
const NOT_PENDING = 'Esta consulta ya no está pendiente de pago.';
const PROOF_ALREADY_SENT =
  'Ya enviaste el comprobante de esta consulta. La doctora lo revisará y la confirmará.';
const RECEIPT_REUSED =
  'Ese número de comprobante ya fue registrado. Revísalo o escríbenos por WhatsApp.';

const BOOKING_IDEMPOTENCY_SCOPE = 'appointments.create';
type OnBookingCreated = (manager: EntityManager, booking: PublicBooking) => Promise<void>;

const PG_EXCLUSION_VIOLATION = '23P01';
const PG_UNIQUE_VIOLATION = '23505';

function pgCode(error: unknown): string | undefined {
  return error instanceof QueryFailedError
    ? (error.driverError as { code?: string } | undefined)?.code
    : undefined;
}

/**
 * Citas: reserva pública (T-06) y comprobante de pago (T-07). La agenda es de `AgendaService`.
 *
 * Reserva: crea la consulta `por_pagar` y aparta la franja 8 minutos. Todo en UNA transacción:
 * 1. el tratamiento existe y está activo;
 * 2. la franja es una de las que ofrece `GET /availability/slots` (grilla de 45 min dentro
 *    de un intervalo, desde mañana en La Paz);
 *    y está libre (se mira antes que al paciente, para no revelar nada con una ocupada);
 * 3. el paciente se reconoce o se crea, y se bloquea su fila (sus reservas simultáneas se ordenan);
 *    Antes, el origen (hash de la IP) no debe pasar sus topes (`PublicBookingLimitsService`);
 * 4. máximo 3 pendientes por paciente;
 * 5. se cancelan las reservas vencidas que chocan con la franja (la restricción de la base no
 *    puede usar `now()`), y se inserta. Si dos pacientes piden la misma franja a la vez,
 *    la restricción de exclusión deja pasar a uno y el otro recibe 409.
 */
@Injectable()
export class AppointmentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly patients: PatientsService,
    private readonly holds: AppointmentHoldsService,
    private readonly lookups: PublicLookupService,
    private readonly bookingLimits: PublicBookingLimitsService,
    private readonly idempotency: IdempotencyService,
    private readonly notifier: BookingNotifier,
  ) {}

  /**
   * Con `Idempotency-Key` (la web siempre la manda): un doble envío o un reintento con el mismo
   * cuerpo recibe la misma reserva en vez de crear otra (F5/F7 · API6). Sin clave, la reserva
   * funciona igual (clientes viejos); el límite por origen sigue aplicando.
   */
  async createPublicBooking(
    dto: CreatePublicBookingDto,
    ctx: RequestContext,
    idempotencyKey?: string,
  ): Promise<PublicBooking> {
    if (idempotencyKey === undefined) {
      return this.createBooking(dto, ctx);
    }
    const claim = await this.idempotency.claim(
      BOOKING_IDEMPOTENCY_SCOPE,
      idempotencyKey,
      requestHash(dto),
    );
    if (claim.state === 'replay') {
      return claim.response as unknown as PublicBooking;
    }
    try {
      return await this.createBooking(dto, ctx, (manager, booking) =>
        this.idempotency.complete(
          manager,
          BOOKING_IDEMPOTENCY_SCOPE,
          idempotencyKey,
          HttpStatus.CREATED,
          booking,
        ),
      );
    } catch (error) {
      await this.idempotency.release(BOOKING_IDEMPOTENCY_SCOPE, idempotencyKey);
      throw error;
    }
  }

  private async createBooking(
    dto: CreatePublicBookingDto,
    ctx: RequestContext,
    onCreated?: OnBookingCreated,
  ): Promise<PublicBooking> {
    return this.run(ctx, (manager) => this.book(manager, dto, ctx, onCreated));
  }

  /**
   * Reserva por WhatsApp (V-36, PROPUESTA): las MISMAS reglas y la misma transacción que la web
   * (franja ofrecida, 3 pendientes, 8 minutos, restricción de superposición, aviso a la doctora),
   * con origen `whatsapp` y el paciente de `PatientsService.findOrCreateForWhatsapp`. También los
   * mismos topes y el mismo límite de intentos, contados por el número que escribe.
   */
  async createWhatsappBooking(
    input: WhatsappBookingRequest,
    ctx: RequestContext,
  ): Promise<PublicBooking> {
    const { phoneCountryCode, phone } = input.patient;
    const origin = this.lookups.originOfWhatsapp(phoneCountryCode, phone);
    return this.run(ctx, (manager) =>
      this.bookWithinLimits(manager, origin, ctx, () =>
        this.insertBooking(manager, input, ctx, 'whatsapp', null, () =>
          this.patients.findOrCreateForWhatsapp(manager, input.patient),
        ),
      ),
    );
  }

  private async run(
    _ctx: RequestContext,
    attemptOnce: (manager: EntityManager) => Promise<BookOutcome>,
  ): Promise<PublicBooking> {
    // Dos personas nuevas con el mismo nombre y celular a la vez: una pierde la carrera al
    // crear al paciente; se repite una vez y ya lo encuentra.
    for (let attempt = 0; ; attempt += 1) {
      try {
        const outcome = await this.dataSource.transaction(attemptOnce);
        // Los errores del límite se lanzan DESPUÉS de confirmar, para no deshacer el intento.
        if (outcome instanceof HttpException) {
          throw outcome;
        }
        const { patientName, ...booking } = outcome;
        // Aviso a la doctora DESPUÉS de confirmar y sin esperarlo: si falla, la reserva sigue.
        void this.notifier
          .notifyNewBooking({
            appointmentId: booking.id,
            patientName,
            treatmentName: booking.treatmentName,
            startsAt: booking.startsAt,
            depositCents: booking.depositCents,
          })
          .catch(() => undefined);
        return booking;
      } catch (error) {
        // CI repetido: error genérico, sin revelar que ese CI existe.
        if (isUniqueViolation(error) && violatedConstraint(error) === PATIENT_CI_CONSTRAINT) {
          throw new BadRequestException(WEB_REGISTRATION_FAILED);
        }
        if (isUniqueViolation(error) && attempt === 0) {
          continue;
        }
        if (pgCode(error) === PG_EXCLUSION_VIOLATION) {
          throw new ConflictException(SLOT_UNAVAILABLE);
        }
        throw error;
      }
    }
  }

  private async book(
    manager: EntityManager,
    dto: CreatePublicBookingDto,
    ctx: RequestContext,
    onCreated?: OnBookingCreated,
  ): Promise<BookOutcome> {
    const patient = dto.patient as unknown as BookingPatientRequest;
    const contactEmail = patient.kind === 'returning' ? patient.email : null;
    return this.bookWithinLimits(manager, this.lookups.originOf(ctx), ctx, async () => {
      const created = await this.insertBooking(manager, dto, ctx, 'web', contactEmail, () =>
        this.patients.findOrCreateForBooking(manager, patient),
      );
      // La clave de idempotencia se completa en esta misma transacción, con la respuesta SIN el
      // nombre del paciente (solo lo usa el aviso a la doctora).
      await onCreated?.(manager, withoutPatientName(created));
      return created;
    });
  }

  /** Reserva con los topes y el límite de intentos del `origin` (IP o número de WhatsApp). */
  private async bookWithinLimits(
    manager: EntityManager,
    origin: string,
    ctx: RequestContext,
    insert: () => Promise<PublicBooking & { patientName: string }>,
  ): Promise<BookOutcome> {
    // La reserva, de quien vuelve o de alguien nuevo, comparte el límite de intentos de «Mis
    // consultas» (RF-09): mismo origen, mismo candado y mismo bloqueo.
    if (await this.lookups.lockAndCheckBlocked(manager, origin)) {
      return new HttpException(BLOCKED, HttpStatus.TOO_MANY_REQUESTS);
    }
    // Antes de crear al paciente: un origen que abusa no deja registros basura (F7 · API6).
    await this.bookingLimits.assertWithinLimits(manager, origin);

    try {
      const created = await insert();
      await this.bookingLimits.record(manager, origin, created.id);
      return created;
    } catch (error) {
      if (error instanceof HttpException && COUNTED_REJECTIONS.includes(error.message)) {
        // Hasta aquí la transacción solo leyó: se confirma con el intento fallido registrado.
        await this.lookups.registerFailure(manager, origin, ctx);
        return error;
      }
      throw error;
    }
  }

  /** ¿Otra cita ocupa la franja? Las reservas vencidas no cuentan (ver `releaseExpired`). */
  private async isSlotTaken(manager: EntityManager, startsAt: string): Promise<boolean> {
    const taken = await manager.query<unknown[]>(
      `SELECT 1 FROM appointment a
        WHERE a.status <> 'cancelada'
          AND tstzrange(a.starts_at, a.ends_at, '[)') &&
              tstzrange($1::timestamptz, $1::timestamptz + make_interval(mins => $2::int), '[)')
          AND NOT (a.status = 'por_pagar' AND a.hold_expires_at IS NOT NULL
                   AND a.hold_expires_at < now()
                   AND NOT EXISTS (SELECT 1 FROM payment_proof pp WHERE pp.appointment_id = a.id))
        LIMIT 1`,
      [startsAt, SLOT_MINUTES],
    );
    return taken.length > 0;
  }

  /** Pasos comunes de la reserva (web y WhatsApp), dentro de la transacción `manager`. */
  private async insertBooking(
    manager: EntityManager,
    request: { treatmentId: string; startsAt: string },
    ctx: RequestContext,
    channel: 'web' | 'whatsapp',
    contactEmail: string | null,
    resolvePatient: () => Promise<Patient>,
  ): Promise<PublicBooking & { patientName: string }> {
    const dto = request;
    const [treatment] = await manager.query<{ id: string; name: string }[]>(
      'SELECT id, name FROM treatment WHERE id = $1 AND active = true',
      [dto.treatmentId],
    );
    if (!treatment) {
      throw new NotFoundException(NO_TREATMENT);
    }

    const offered = await manager.query<unknown[]>(
      `SELECT 1
         FROM availability_interval ai
        CROSS JOIN LATERAL generate_series(
                (ai.service_date + ai.starts_local) AT TIME ZONE $2::text,
                ((ai.service_date + ai.ends_local) AT TIME ZONE $2::text)
                  - make_interval(mins => $3::int),
                make_interval(mins => $3::int)) AS s(starts_at)
        WHERE ai.service_date = (($1::timestamptz) AT TIME ZONE $2::text)::date
          AND ai.service_date > (now() AT TIME ZONE $2::text)::date
          AND s.starts_at = $1::timestamptz
        LIMIT 1`,
      [dto.startsAt, CLINIC_TIME_ZONE, SLOT_MINUTES],
    );
    if (offered.length === 0) {
      throw new ConflictException(SLOT_UNAVAILABLE);
    }

    // Antes de mirar al paciente: con una franja ocupada la respuesta es siempre la misma, así
    // nadie la usa para probar datos sin gastar intentos. La restricción de la base sigue
    // decidiendo si dos personas piden la misma franja a la vez.
    if (await this.isSlotTaken(manager, dto.startsAt)) {
      throw new ConflictException(SLOT_UNAVAILABLE);
    }

    const patient = await resolvePatient();

    const [counted] = await manager.query<{ pending: string }[]>(
      `SELECT count(*) AS pending FROM appointment
        WHERE patient_id = $1 AND status = 'por_pagar'
          AND (hold_expires_at IS NULL OR hold_expires_at >= now()
               OR EXISTS (SELECT 1 FROM payment_proof pp WHERE pp.appointment_id = appointment.id))`,
      [patient.id],
    );
    if (Number(counted?.pending ?? 0) >= MAX_PENDING_APPOINTMENTS_PER_PATIENT) {
      throw new ConflictException(TOO_MANY_PENDING);
    }

    // Libera la franja de reservas vencidas (la restricción de la base no puede usar now()).
    await this.holds.releaseExpired(manager, ctx, dto.startsAt);

    const [settings] = await manager.query<
      { deposit_cents: string; payment_qr_ref: string | null; whatsapp_phone: string | null }[]
    >('SELECT deposit_cents, payment_qr_ref, whatsapp_phone FROM clinic_settings LIMIT 1');
    const depositCents = Number(settings?.deposit_cents ?? 0);

    const [row] = await manager.query<
      { id: string; starts_at: Date; ends_at: Date; hold_expires_at: Date }[]
    >(
      `INSERT INTO appointment (patient_id, treatment_id, starts_at, ends_at, status,
                                deposit_cents, origin, hold_expires_at, contact_email)
       VALUES ($1, $2, $3::timestamptz, $3::timestamptz + make_interval(mins => $4::int),
               'por_pagar', $5, $7, now() + make_interval(mins => $6::int), $8)
       RETURNING id, starts_at, ends_at, hold_expires_at`,
      [
        patient.id,
        treatment.id,
        dto.startsAt,
        SLOT_MINUTES,
        depositCents,
        BOOKING_HOLD_MINUTES,
        channel,
        // Solo si la ficha no tiene correo: para los avisos de ESTA cita.
        patient.email ? null : contactEmail,
      ],
    );
    if (!row) {
      throw new ConflictException(SLOT_UNAVAILABLE);
    }
    await this.audit.record(
      {
        actorKind: 'anonymous',
        entityType: 'appointment',
        entityId: row.id,
        action: 'appointment_created',
        after: { origin: channel, status: 'por_pagar', treatmentId: treatment.id },
      },
      ctx,
      manager,
    );

    return {
      id: row.id,
      status: 'por_pagar',
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt: new Date(row.ends_at).toISOString(),
      holdExpiresAt: new Date(row.hold_expires_at).toISOString(),
      treatmentName: treatment.name,
      depositCents,
      paymentQrRef: settings?.payment_qr_ref ?? null,
      whatsappPhone: settings?.whatsapp_phone ?? null,
      patientName: patient.fullName,
    };
  }

  /**
   * Página pública de la reserva: lo mínimo para mostrarla (sin datos del paciente ni clínicos).
   * «Vencida» se deriva: `por_pagar` sin comprobante con plazo pasado, o cancelada por el
   * vencimiento automático (sin autor y con el motivo que escribe `AppointmentHoldsService`).
   */
  async getPublicDetail(id: string): Promise<PublicBookingDetail> {
    const [row] = await this.dataSource.query<
      {
        id: string;
        treatment_name: string;
        starts_at: Date;
        ends_at: Date;
        status: AppointmentStatus;
        payment_received: boolean;
        hold_expired: boolean;
        address: string | null;
        whatsapp_phone: string | null;
        payment_pending: boolean;
        hold_expires_at: Date | null;
        deposit_cents: string;
        payment_qr_ref: string | null;
      }[]
    >(
      `SELECT a.id, t.name AS treatment_name, a.starts_at, a.ends_at, a.status,
              EXISTS (SELECT 1 FROM payment_proof pp WHERE pp.appointment_id = a.id)
                AS payment_received,
              ((a.status = 'por_pagar' AND a.hold_expires_at < now()
                AND NOT EXISTS (SELECT 1 FROM payment_proof pp WHERE pp.appointment_id = a.id))
               OR (a.status = 'cancelada' AND a.canceled_by IS NULL
                   AND a.cancel_reason = $2)) AS hold_expired,
              cs.address, cs.whatsapp_phone,
              (a.status = 'por_pagar' AND a.hold_expires_at >= now()
               AND NOT EXISTS (SELECT 1 FROM payment_proof pp WHERE pp.appointment_id = a.id))
                AS payment_pending,
              a.hold_expires_at, a.deposit_cents, cs.payment_qr_ref
         FROM appointment a
         JOIN treatment t ON t.id = a.treatment_id
         LEFT JOIN clinic_settings cs ON true
        WHERE a.id = $1`,
      [id, HOLD_EXPIRED_REASON],
    );
    if (!row) {
      throw new NotFoundException(NOT_FOUND);
    }
    return {
      id: row.id,
      treatmentName: row.treatment_name,
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt: new Date(row.ends_at).toISOString(),
      status: row.status,
      paymentReceived: row.payment_received,
      holdExpired: row.hold_expired,
      clinic: { address: row.address, whatsappPhone: row.whatsapp_phone },
      payment:
        row.payment_pending && row.hold_expires_at
          ? {
              holdExpiresAt: new Date(row.hold_expires_at).toISOString(),
              depositCents: Number(row.deposit_cents),
              paymentQrRef: row.payment_qr_ref,
            }
          : null,
    };
  }

  /**
   * Comprobante de pago (T-07). La cita sigue `por_pagar`; la doctora la confirma en T-11.
   * - Solo una `por_pagar` con plazo vigente (o sin plazo); si venció o ya se canceló, 409 con
   *   el aviso de escribir por WhatsApp.
   * - Un comprobante por cita, y el número no se repite nunca (la base lo garantiza).
   * Se bloquea la fila de la cita: si la tarea de vencimiento corre a la vez, o gana el
   * comprobante (la cita ya no vence) o gana el vencimiento (se rechaza el comprobante).
   */
  async submitPaymentProof(
    id: string,
    dto: SubmitPaymentProofDto,
    ctx: RequestContext,
  ): Promise<PaymentProofReceived> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const [appointment] = await manager.query<
          { status: string; expired: boolean; has_proof: boolean }[]
        >(
          `SELECT a.status,
                  (a.hold_expires_at IS NOT NULL AND a.hold_expires_at < now()) AS expired,
                  EXISTS (SELECT 1 FROM payment_proof pp WHERE pp.appointment_id = a.id) AS has_proof
             FROM appointment a WHERE a.id = $1 FOR UPDATE OF a`,
          [id],
        );
        if (!appointment) {
          throw new NotFoundException(NOT_FOUND);
        }
        if (appointment.status === 'cancelada') {
          throw new ConflictException(HOLD_EXPIRED);
        }
        if (appointment.status !== 'por_pagar') {
          throw new ConflictException(NOT_PENDING);
        }
        if (appointment.has_proof) {
          throw new ConflictException(PROOF_ALREADY_SENT);
        }
        if (appointment.expired) {
          throw new ConflictException(HOLD_EXPIRED);
        }

        const [proof] = await manager.query<{ submitted_at: Date }[]>(
          `INSERT INTO payment_proof (appointment_id, receipt_number)
           VALUES ($1, $2) RETURNING submitted_at`,
          [id, normalizeReceiptNumber(dto.receiptNumber)],
        );
        if (!proof) {
          throw new ConflictException(NOT_PENDING);
        }
        // Quita el plazo: si el vencimiento ya esperaba esta fila, al continuar vuelve a mirarla y
        // no la cancela. Sin cambiar la fila, seguiría con su foto anterior al comprobante.
        await manager.query(
          'UPDATE appointment SET hold_expires_at = NULL, updated_at = now() WHERE id = $1',
          [id],
        );
        await this.audit.record(
          {
            actorKind: 'anonymous',
            entityType: 'appointment',
            entityId: id,
            action: 'payment_proof_submitted',
            after: { status: 'por_pagar' },
          },
          ctx,
          manager,
        );
        return { appointmentId: id, submittedAt: new Date(proof.submitted_at).toISOString() };
      });
    } catch (error) {
      if (pgCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ConflictException(RECEIPT_REUSED);
      }
      throw error;
    }
  }
}
