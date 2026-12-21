/**
 * Corre antes de cada archivo de integración. Todas las peticiones de las pruebas salen de la
 * misma IP, así que los topes de reserva por origen (F7 · API6) se suben aquí. La prueba que
 * los verifica (`public-booking-limits.int-spec.ts`) los baja al empezar.
 */
process.env.PUBLIC_BOOKING_MAX_ACTIVE_HOLDS_PER_ORIGIN = '100000';
process.env.PUBLIC_BOOKING_MAX_PER_DAY_PER_ORIGIN = '100000';
