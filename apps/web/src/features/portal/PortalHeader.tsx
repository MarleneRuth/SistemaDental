import Image from 'next/image';
import Link from 'next/link';
import logo from '@/assets/logo-renovando-sonrisas.png';
import styles from '@/app/portal.module.css';
import { getPublicClinic } from '@/lib/api-server';
import { customImage } from './branding';
import { WhatsappIcon } from './WhatsappIcon';

/**
 * Cabecera del portal público (inicio y reserva). `whatsapp` es el enlace ya armado, o null. El
 * logo es el que cargó la doctora en Configuración, o el del sitio.
 */
export async function PortalHeader({ whatsapp }: { whatsapp: string | null }) {
  const customLogo = customImage(await getPublicClinic(), 'logo');
  return (
    <header className={styles.header}>
      <div className={`${styles.wrap} ${styles.headerInner}`}>
        <Link href="/" className={styles.brand} aria-label="Renovando Sonrisas, inicio">
          {customLogo ? (
            <Image
              src={customLogo}
              alt="Renovando Sonrisas, consultorio dental"
              width={240}
              height={80}
              unoptimized
              className={styles.brandLogo}
              priority
            />
          ) : (
            <Image
              src={logo}
              alt="Renovando Sonrisas, consultorio dental"
              className={styles.brandLogo}
              priority
            />
          )}
        </Link>
        <nav className={styles.nav} aria-label="Secciones del portal">
          <Link href="/#tratamientos">Tratamientos</Link>
          <Link href="/#como-reservar">Cómo reservar</Link>
          <Link href="/mis-consultas">Mis consultas</Link>
          <Link href="/#contacto">Contacto</Link>
        </nav>
        <Link className={`${styles.button} ${styles.buttonAccent}`} href="/reservar">
          Reservar cita
        </Link>
        {whatsapp ? (
          <a
            className={`${styles.buttonOutline} ${styles.hideOnMobile}`}
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsappIcon />
            WhatsApp
          </a>
        ) : null}
      </div>
    </header>
  );
}
