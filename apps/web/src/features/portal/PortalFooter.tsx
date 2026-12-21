import Image from 'next/image';
import Link from 'next/link';
import logo from '@/assets/logo-renovando-sonrisas.png';
import styles from '@/app/portal.module.css';
import { getPublicClinic } from '@/lib/api-server';
import { customImage, socialLinks } from './branding';
import { SocialIcon } from './SocialIcon';

/** Pie del portal público, igual en todas sus páginas: logo, enlaces y redes de la clínica. */
export async function PortalFooter() {
  const clinic = await getPublicClinic();
  const customLogo = customImage(clinic, 'logo');
  const socials = socialLinks(clinic);
  return (
    <footer className={styles.footer}>
      <div className={`${styles.wrap} ${styles.footerInner}`}>
        <div className={styles.footerBrand}>
          {customLogo ? (
            <Image
              src={customLogo}
              alt=""
              width={120}
              height={40}
              unoptimized
              className={styles.footerLogo}
            />
          ) : (
            <Image src={logo} alt="" className={styles.footerLogo} />
          )}
          <span>© {new Date().getFullYear()} Renovando Sonrisas</span>
        </div>
        <nav className={styles.footerNav} aria-label="Enlaces del pie">
          <Link href="/#tratamientos">Tratamientos</Link>
          <Link href="/reservar">Reservar cita</Link>
          <Link href="/mis-consultas">Mis consultas</Link>
          <Link href="/panel">Acceso del dentista</Link>
        </nav>
        {socials.length > 0 ? (
          <ul className={styles.socialList} aria-label="Redes sociales">
            {socials.map((s) => (
              <li key={s.network}>
                <a
                  className={styles.socialLink}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.label}
                  title={s.label}
                >
                  <SocialIcon network={s.network} />
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p className={`${styles.wrap} ${styles.footerNote}`}>
        Las fotografías son ilustrativas: no muestran el consultorio ni a su equipo.
      </p>
    </footer>
  );
}
