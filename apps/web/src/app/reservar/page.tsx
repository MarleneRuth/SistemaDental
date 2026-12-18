import {
  parseBookingPrefill,
  type PublicClinicInfo,
  type PublicTreatment,
} from '@sistema-dental/contracts';
import { BookingWizard } from '@/features/booking/BookingWizard';
import { ChatWidget } from '@/features/chat/ChatWidget';
import { buildChatContext } from '@/features/chat/context';
import { PortalFooter } from '@/features/portal/PortalFooter';
import { PortalHeader } from '@/features/portal/PortalHeader';
import { whatsappLink } from '@/features/portal/whatsapp';
import { fetchPublic } from '@/lib/api-server';
import styles from '../portal.module.css';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Reservar cita · Renovando Sonrisas' };

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Reserva pública (T-06) paso a paso: servicio, paciente, datos, fecha y hora, y pago.
 * `?tratamiento=&inicio=` (enlace del asistente del chat, V-34) preselecciona ambos; el asistente
 * vuelve a comprobarlos y la API valida todo al reservar.
 */
export default async function BookPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  const prefill = parseBookingPrefill({
    get: (name) => (typeof query[name] === 'string' ? (query[name] as string) : null),
  });
  const [treatments, clinic] = await Promise.all([
    fetchPublic<PublicTreatment[]>('/treatments'),
    fetchPublic<PublicClinicInfo>('/clinic'),
  ]);
  const whatsapp = whatsappLink(clinic?.whatsappPhone);

  return (
    <div className={styles.root}>
      <PortalHeader whatsapp={whatsapp} />
      <main className={`${styles.wrap} ${styles.bookWrap}`}>
        <p className={styles.eyebrow}>RESERVA EN LÍNEA</p>
        <h1 className={styles.sectionTitle}>Reservar cita</h1>
        <p className={styles.sectionLead}>
          Reserva en pocos pasos. Cada consulta dura 45 minutos y tu horario queda apartado 8
          minutos mientras completas el pago del anticipo.
        </p>
        {treatments === null ? (
          <p className={styles.notice} role="alert">
            No pudimos cargar los tratamientos en este momento. Intente más tarde.
          </p>
        ) : (
          <BookingWizard treatments={treatments} prefill={prefill} />
        )}
      </main>
      <PortalFooter />
      <ChatWidget context={buildChatContext(treatments, clinic, whatsapp)} />
    </div>
  );
}
