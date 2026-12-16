import Image from 'next/image';
import Link from 'next/link';
import logo from '@/assets/logo-renovando-sonrisas.png';
import styles from '@/app/portal.module.css';

/** Pie del portal público, igual en todas sus páginas. */
export function PortalFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`${styles.wrap} ${styles.footerInner}`}>
        <div className={styles.footerBrand}>
          <Image src={logo} alt="" className={styles.footerLogo} />
          <span>© {new Date().getFullYear()} Renovando Sonrisas</span>
        </div>
        <nav className={styles.footerNav} aria-label="Enlaces del pie">
          <Link href="/#tratamientos">Tratamientos</Link>
          <Link href="/reservar">Reservar cita</Link>
          <Link href="/mis-consultas">Mis consultas</Link>
          <Link href="/panel">Acceso del dentista</Link>
        </nav>
      </div>
      <p className={`${styles.wrap} ${styles.footerNote}`}>
        Las fotografías son ilustrativas: no muestran el consultorio ni a su equipo.
      </p>
    </footer>
  );
}
