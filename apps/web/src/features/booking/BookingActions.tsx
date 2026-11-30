'use client';

import styles from '@/app/portal.module.css';
import { buildIcs, googleCalendarUrl, mapsUrl, type CalendarEvent } from './calendar';

/**
 * Botones de la página de la reserva. El `.ics` se arma en el navegador (sin dependencias ni
 * servidor); «Cómo llegar» es un enlace de búsqueda de Google Maps, sin API ni claves.
 * Cada botón se oculta si falta su dato.
 */
export function BookingActions({
  bookingId,
  event,
  showCalendar,
  phone,
}: {
  bookingId: string;
  event: CalendarEvent;
  showCalendar: boolean;
  /** Teléfono en formato internacional (`+591…`), o null. */
  phone: string | null;
}) {
  const directions = mapsUrl(event.location);

  function downloadIcs() {
    const ics = buildIcs({ ...event, uid: bookingId });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'consulta-renovando-sonrisas.ics';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className={styles.bookingActions}>
      {showCalendar ? (
        <>
          <button type="button" className={styles.button} onClick={downloadIcs}>
            Agregar al calendario
          </button>
          <a
            className={styles.buttonOutline}
            href={googleCalendarUrl(event)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Google Calendar
          </a>
        </>
      ) : null}
      {phone ? (
        <a className={styles.buttonOutline} href={`tel:${phone}`}>
          Llamar
        </a>
      ) : null}
      {directions && showCalendar ? (
        <a
          className={styles.buttonOutline}
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
        >
          Cómo llegar
        </a>
      ) : null}
    </div>
  );
}
