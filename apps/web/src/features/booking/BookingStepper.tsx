import styles from '@/app/portal.module.css';
import { BOOKING_STEPS, STEP_LABELS, type BookingStep } from './steps';

/** Indicador de progreso de la reserva (lo usan el asistente y el pago en /reserva/[id]). */
export function BookingStepper({ current }: { current: BookingStep }) {
  const index = BOOKING_STEPS.indexOf(current);
  return (
    <ol className={styles.stepper} aria-label="Pasos de la reserva">
      {BOOKING_STEPS.map((key, i) => (
        <li
          key={key}
          className={styles.stepperItem}
          data-state={i < index ? 'done' : i === index ? 'current' : 'next'}
          aria-current={i === index ? 'step' : undefined}
        >
          <span className={styles.stepperNumber} aria-hidden="true">
            {i + 1}
          </span>
          <span className={styles.stepperLabel}>{STEP_LABELS[key]}</span>
        </li>
      ))}
    </ol>
  );
}
