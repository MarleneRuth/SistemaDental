import { formatCentsAsBs } from '@sistema-dental/contracts';
import Link from 'next/link';
import styles from '@/app/portal.module.css';

/**
 * Tarjeta tipo boleto de la portada: el anticipo vigente (de la configuración de la clínica)
 * y el acceso a la reserva. El monto nunca se escribe fijo: sale de `clinic_settings`.
 */
export function DepositTicket({ depositCents }: { depositCents: number }) {
  const [whole, fraction] = formatCentsAsBs(depositCents).split(',');

  return (
    <aside className={styles.ticket} aria-label="Anticipo para reservar">
      <div className={styles.ticketStub}>
        <p className={styles.ticketStubLabel}>ANTICIPO</p>
        <p className={styles.ticketAmount}>
          <span className={styles.ticketCurrency}>Bs</span>{' '}
          <span className={styles.ticketWhole}>{whole}</span>
          <span className={styles.ticketFraction}>,{fraction}</span>
        </p>
      </div>
      <div className={styles.ticketBody}>
        <p className={styles.ticketTitle}>ANTICIPO PARA RESERVAR</p>
        <p className={styles.ticketText}>Asegura tu horario para una consulta de 45 minutos.</p>
        <Link className={`${styles.button} ${styles.buttonAccent}`} href="/reservar">
          Reservar cita <span aria-hidden="true">→</span>
        </Link>
      </div>
    </aside>
  );
}
