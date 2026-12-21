import { type PublicTreatment } from '@sistema-dental/contracts';
import { fetchPublic, getPublicClinic } from '@/lib/api-server';
import { customImage, sloganParts } from '@/features/portal/branding';
import { whatsappLink } from '@/features/portal/whatsapp';
import { ChatWidget } from '@/features/chat/ChatWidget';
import { buildChatContext } from '@/features/chat/context';
import {
  BookingSteps,
  Hero,
  HowWeWork,
  LocationContact,
  TreatmentsSection,
  TrustStrip,
} from '@/features/portal/HomeSections';
import { PortalFooter } from '@/features/portal/PortalFooter';
import { PortalHeader } from '@/features/portal/PortalHeader';
import styles from './portal.module.css';

// Se arma en cada visita, no durante el build: en el build la API no está corriendo.
export const dynamic = 'force-dynamic';

/**
 * Portal público (componente de servidor, T-04): portada, tratamientos activos, cómo reservar,
 * cómo atendemos y contacto. Pide los datos a la API en el servidor y entrega HTML listo. No hay
 * selección de profesional. Si la API no responde, la página igual se muestra con un aviso.
 */
export default async function HomePage() {
  const [treatments, clinic] = await Promise.all([
    fetchPublic<PublicTreatment[]>('/treatments'),
    getPublicClinic(),
  ]);
  const whatsapp = whatsappLink(clinic?.whatsappPhone);
  const depositCents = clinic?.depositCents ?? null;

  return (
    <div className={styles.root}>
      <PortalHeader whatsapp={whatsapp} />

      <main>
        <Hero
          depositCents={depositCents}
          whatsapp={whatsapp}
          slogan={sloganParts(clinic)}
          heroImage={customImage(clinic, 'hero')}
        />
        <TrustStrip />
        <TreatmentsSection treatments={treatments} />
        <BookingSteps depositCents={depositCents} />
        <HowWeWork />
        <LocationContact address={clinic?.address ?? null} whatsapp={whatsapp} />
      </main>

      <ChatWidget context={buildChatContext(treatments, clinic, whatsapp)} />
      <PortalFooter />
    </div>
  );
}
