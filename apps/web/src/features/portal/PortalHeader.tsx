import Image from 'next/image';
import Link from 'next/link';
import logo from '@/assets/logo-renovando-sonrisas.png';
import styles from '@/app/portal.module.css';
import { WhatsappIcon } from './WhatsappIcon';

/** Cabecera del portal público (inicio y reserva). `whatsapp` es el enlace ya armado, o null. */
export function PortalHeader({ whatsapp }: { whatsapp: string | null }) {
  return (
    <header className={styles.header}>
      <div className={`${styles.wrap} ${styles.headerInner}`}>
        <Link href="/" className={styles.brand} aria-label="Renovando Sonrisas, inicio">
          <Image
            src={logo}
            alt="Renovando Sonrisas, consultorio dental"
            className={styles.brandLogo}
            priority
          />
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
