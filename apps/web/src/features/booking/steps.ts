import { BOOKING_NO_TREATMENT, BOOKING_SLOT_UNAVAILABLE } from '@sistema-dental/contracts';

/** Pasos del asistente de reserva, en orden. */
export const BOOKING_STEPS = ['servicio', 'registro', 'datos', 'horario', 'pago'] as const;
export type BookingStep = (typeof BOOKING_STEPS)[number];

export const STEP_LABELS: Record<BookingStep, string> = {
  servicio: 'Servicio',
  registro: 'Paciente',
  datos: 'Tus datos',
  horario: 'Fecha y hora',
  pago: 'Pago',
};

/**
 * A qué paso vuelve el asistente cuando la reserva falla:
 * - franja ocupada o sin conexión → se queda en «Fecha y hora» (se recargan los horarios);
 * - tratamiento no disponible → «Servicio»;
 * - todo lo demás (datos inválidos, paciente que vuelve sin coincidencias, duplicados,
 *   límite de intentos, pendientes) → «Tus datos», con el mensaje.
 */
export function stepForBookingError(status: number, messages: string[]): BookingStep {
  if (status === 0 || messages.includes(BOOKING_SLOT_UNAVAILABLE)) return 'horario';
  if (messages.includes(BOOKING_NO_TREATMENT)) return 'servicio';
  return 'datos';
}
