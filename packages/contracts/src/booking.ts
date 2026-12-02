/** Reserva pública de una consulta (RF-04, RF-05, T-06). */

import type { AppointmentStatus } from './appointment-status';
import type { PhoneDialCode } from './phone';

/** Mensajes de la reserva que la web usa para volver al paso que corresponde. */
export const BOOKING_SLOT_UNAVAILABLE = 'Ese horario ya no está disponible. Elige otro.';
export const BOOKING_NO_TREATMENT = 'El tratamiento no está disponible.';

/**
 * Paciente que ya se atendió («Sí, ya estoy registrado»): se reconoce con primer nombre,
 * primer apellido y celular (el suyo o el de su apoderado), como en «Mis consultas».
 */
export interface ReturningBookingPatient {
  kind: 'returning';
  firstName: string;
  firstSurname: string;
  phoneCountryCode: PhoneDialCode;
  phone: string;
  /** Obligatorio: ahí llegan los avisos de la clínica. */
  email: string;
}

/** Paciente nuevo: completa todos sus datos. */
export interface NewBookingPatient {
  kind: 'new';
  givenNames: string;
  firstSurname: string;
  secondSurname?: string | null;
  /** Obligatorio para mayores de edad. */
  ci?: string | null;
  phoneCountryCode: PhoneDialCode;
  phone: string;
  email: string;
  /** Formato `AAAA-MM-DD`. */
  birthDate: string;
  /** Obligatorio si el paciente es menor de 18 años. */
  guardianPhoneCountryCode?: PhoneDialCode | null;
  guardianPhone?: string | null;
}

/** Datos del paciente al reservar. */
export type BookingPatientRequest = ReturningBookingPatient | NewBookingPatient;

export interface CreatePublicBookingRequest {
  treatmentId: string;
  /** Inicio de la franja elegida, tal como lo devolvió `GET /availability/slots`. */
  startsAt: string;
  patient: BookingPatientRequest;
}

/** Respuesta al reservar: la franja queda apartada hasta `holdExpiresAt`. */
export interface PublicBooking {
  /** Identificador opaco de la consulta; sirve para enviar el comprobante (T-07). */
  id: string;
  status: 'por_pagar';
  startsAt: string;
  endsAt: string;
  /** Hasta cuándo se aparta la franja sin comprobante (8 minutos). */
  holdExpiresAt: string;
  treatmentName: string;
  depositCents: number;
  /** Referencia al QR de pago (enlace o ruta de imagen); null si la clínica aún no lo cargó. */
  paymentQrRef: string | null;
  /** WhatsApp de la clínica, para avisar si algo falla con el pago. */
  whatsappPhone: string | null;
}

/**
 * Página pública de una reserva (`GET /appointments/:id`, /reserva/[id]). El `id` (UUID v4, solo
 * lo tiene quien reservó) hace de llave. Lo mínimo: nada del paciente ni nada clínico.
 */
export interface PublicBookingDetail {
  id: string;
  treatmentName: string;
  /** Inicio y fin en UTC (ISO 8601). */
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  /** Si ya envió su número de comprobante. */
  paymentReceived: boolean;
  /**
   * La reserva venció sin comprobante: `por_pagar` con plazo pasado, o cancelada por el
   * vencimiento automático. Es un dato derivado, no un estado nuevo.
   */
  holdExpired: boolean;
  clinic: { address: string | null; whatsappPhone: string | null };
  /**
   * Solo mientras la reserva espera el pago (`por_pagar`, sin comprobante y con plazo vigente):
   * lo necesario para pagar y enviar el comprobante aunque el paciente cierre o recargue la
   * pestaña. `null` en cualquier otro caso.
   */
  payment: { holdExpiresAt: string; depositCents: number; paymentQrRef: string | null } | null;
}
