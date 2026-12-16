import { parseE164, type PublicBookingDetail } from '@sistema-dental/contracts';
import { formatAppointmentTime } from '@/features/booking/api';
import { BookingActions } from '@/features/booking/BookingActions';
import { BookingStepper } from '@/features/booking/BookingStepper';
import { PendingPayment } from '@/features/booking/PendingPayment';
import { PortalFooter } from '@/features/portal/PortalFooter';
import { PortalHeader } from '@/features/portal/PortalHeader';
import { whatsappLink } from '@/features/portal/whatsapp';
import { fetchPublic } from '@/lib/api-server';
import styles from '../../portal.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Tu reserva · Renovando Sonrisas',
  robots: { index: false, follow: false },
};

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface View {
  title: string;
  /** Estado para mostrar, derivado de los campos existentes (sin estados nuevos). */
  badge: string | null;
  message: string;
  tone: 'ok' | 'pending' | 'alert';
  active: boolean;
}

function viewOf(b: PublicBookingDetail): View {
  if (b.holdExpired) {
    return {
      title: 'La reserva venció',
      badge: null,
      message:
        'Pasaron los 8 minutos sin el comprobante y el horario se liberó. Si ya pagaste, escríbenos por WhatsApp para ayudarte.',
      tone: 'alert',
      active: false,
    };
  }
  switch (b.status) {
    case 'confirmada':
      return {
        title: '¡Tu consulta está confirmada!',
        badge: 'Confirmada',
        message: 'Te esperamos el día de tu consulta.',
        tone: 'ok',
        active: true,
      };
    case 'por_pagar':
      return b.paymentReceived
        ? {
            title: '¡Gracias! Recibimos tu comprobante',
            badge: 'Comprobante recibido, pendiente de confirmación',
            message:
              'La doctora revisará tu pago y confirmará tu consulta. Tu horario sigue apartado mientras tanto.',
            tone: 'pending',
            active: true,
          }
        : {
            title: 'Tu horario está apartado',
            badge: 'Falta enviar el comprobante',
            message:
              'Completa el pago del anticipo y envía tu número de comprobante antes de que pasen los 8 minutos.',
            tone: 'pending',
            active: true,
          };
    case 'cancelada':
      return {
        title: 'Esta consulta fue cancelada',
        badge: null,
        message: 'Si quieres otra fecha, puedes reservar de nuevo o escribirnos por WhatsApp.',
        tone: 'alert',
        active: false,
      };
    default:
      return {
        title: 'Esta consulta ya pasó',
        badge: null,
        message: 'Si necesitas otra consulta, puedes reservar de nuevo.',
        tone: 'alert',
        active: false,
      };
  }
}

/** Página pública de una reserva: el `id` (UUID v4) es la llave. Sin datos del paciente. */
export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const booking = UUID_V4.test(id)
    ? await fetchPublic<PublicBookingDetail>(`/appointments/${id}`)
    : null;
  const whatsapp = whatsappLink(
    booking?.clinic.whatsappPhone,
    'Hola, les escribo por mi reserva de consulta.',
  );

  if (!booking) {
    return (
      <div className={styles.root}>
        <PortalHeader whatsapp={whatsapp} />
        <main className={`${styles.wrap} ${styles.bookWrap}`}>
          <p className={styles.eyebrow}>TU RESERVA</p>
          <h1 className={styles.sectionTitle}>Tu reserva</h1>
          <p className={styles.notice} role="alert">
            No encontramos esa reserva. Revisa el enlace o consulta tus reservas en «Mis consultas».
          </p>
          <a className={styles.button} href="/mis-consultas">
            Ir a Mis consultas
          </a>
        </main>
        <PortalFooter />
      </div>
    );
  }

  // Mientras espera el pago: el mismo paso de pago del asistente (QR, contador, comprobante).
  if (booking.payment) {
    const pending = { ...booking, payment: booking.payment };
    return (
      <div className={styles.root}>
        <PortalHeader whatsapp={whatsapp} />
        <main className={`${styles.wrap} ${styles.bookWrap}`}>
          <p className={styles.eyebrow}>TU RESERVA</p>
          <h1 className={styles.sectionTitle}>Pago del anticipo</h1>
          <div className={styles.wizard}>
            <BookingStepper current="pago" />
            <PendingPayment booking={pending} />
          </div>
        </main>
        <PortalFooter />
      </div>
    );
  }

  const view = viewOf(booking);
  const phone = booking.clinic.whatsappPhone;
  const phoneText = phone
    ? (({ dialCode, national }) => `+${dialCode} ${national}`)(parseE164(phone))
    : null;

  return (
    <div className={styles.root}>
      <PortalHeader whatsapp={whatsapp} />
      <main className={`${styles.wrap} ${styles.bookWrap}`}>
        <section className={styles.bookingCard} data-tone={view.tone} aria-labelledby="titulo">
          <p className={styles.eyebrow}>TU RESERVA</p>
          <h1 id="titulo" className={styles.sectionTitle}>
            {view.title}
          </h1>
          {view.badge ? (
            <p className={styles.statusBadge} role="status">
              {view.badge}
            </p>
          ) : null}
          <p>{view.message}</p>
          <dl className={styles.summary}>
            <dt>TRATAMIENTO</dt>
            <dd>{booking.treatmentName}</dd>
            <dt>FECHA Y HORA</dt>
            <dd>{formatAppointmentTime(booking.startsAt)} · 45 minutos</dd>
            {booking.clinic.address ? (
              <>
                <dt>DIRECCIÓN</dt>
                <dd>{booking.clinic.address}</dd>
              </>
            ) : null}
            {phoneText ? (
              <>
                <dt>TELÉFONO</dt>
                <dd>{phoneText}</dd>
              </>
            ) : null}
          </dl>
          <BookingActions
            bookingId={booking.id}
            showCalendar={view.active}
            phone={phone}
            event={{
              title: `${booking.treatmentName} · Renovando Sonrisas`,
              startsAt: booking.startsAt,
              endsAt: booking.endsAt,
              location: booking.clinic.address,
              description: 'Consulta odontológica en Renovando Sonrisas.',
            }}
          />
          {!view.active ? (
            <p>
              <a className={styles.buttonOutline} href="/reservar">
                Reservar de nuevo
              </a>
            </p>
          ) : null}
        </section>
      </main>
      <PortalFooter />
    </div>
  );
}
