'use client';

import type { PublicBookingDetail } from '@sistema-dental/contracts';
import { useRouter } from 'next/navigation';
import { PaymentStep } from './PaymentStep';

/**
 * Pago del anticipo en /reserva/[id]. Vive en la página de la reserva (no en el asistente), así
 * sobrevive a recargar o cerrar la pestaña: el contador se calcula con el plazo del servidor.
 * Al aceptarse el comprobante se vuelve a cargar la página, que muestra el estado.
 */
export function PendingPayment({
  booking,
}: {
  booking: PublicBookingDetail & { payment: NonNullable<PublicBookingDetail['payment']> };
}) {
  const router = useRouter();
  return (
    <PaymentStep
      booking={{
        id: booking.id,
        status: 'por_pagar',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        holdExpiresAt: booking.payment.holdExpiresAt,
        treatmentName: booking.treatmentName,
        depositCents: booking.payment.depositCents,
        paymentQrRef: booking.payment.paymentQrRef,
        whatsappPhone: booking.clinic.whatsappPhone,
      }}
      onSent={() => router.refresh()}
    />
  );
}
