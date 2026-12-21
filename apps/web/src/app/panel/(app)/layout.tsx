'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import logo from '@/assets/logo-renovando-sonrisas.png';
import { SessionProvider, useSession } from '@/features/auth/session-context';
import { PanelIcon, type PanelIconName } from '@/features/panel/PanelIcon';

/**
 * Layout de las páginas protegidas del panel. La carpeta «(app)» es un grupo de
 * rutas de Next: no aparece en la URL (/panel/tratamientos), solo agrupa páginas
 * que comparten este layout. Para agregar una sección nueva: crear su carpeta aquí
 * y sumar el enlace en `NAV`.
 *
 * En escritorio el menú es una barra lateral fija; en el celular, un panel que se abre con
 * «Menú» y se cierra al elegir una sección, con «Cerrar» o con Escape.
 */
const NAV: ReadonlyArray<{ href: string; label: string; icon: PanelIconName }> = [
  { href: '/panel/agenda', label: 'Agenda', icon: 'agenda' },
  { href: '/panel/pacientes', label: 'Pacientes', icon: 'patients' },
  { href: '/panel/tratamientos', label: 'Tratamientos', icon: 'treatments' },
  { href: '/panel/horarios', label: 'Horarios', icon: 'schedule' },
  { href: '/panel/configuracion', label: 'Configuración', icon: 'settings' },
];

function initials(name: string): string {
  const parts = name
    .replace(/^(dra?\.?)\s*/i, '')
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || 'D';
}

function PanelShell({ children }: { children: ReactNode }) {
  const { user, logout } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  // Al cambiar de sección se cierra el menú del celular.
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="panel-shell">
      <header className="panel-topbar">
        <Link href="/panel/agenda" className="panel-brand" aria-label="Panel, ir a la agenda">
          <Image src={logo} alt="Renovando Sonrisas" className="panel-logo" priority />
        </Link>
        <button
          type="button"
          className="panel-menu-button"
          aria-expanded={open}
          aria-controls="panel-sidebar"
          onClick={() => setOpen((v) => !v)}
        >
          <PanelIcon name={open ? 'close' : 'menu'} />
          {open ? 'Cerrar' : 'Menú'}
        </button>
      </header>

      {open ? (
        <div className="panel-backdrop" aria-hidden="true" onClick={() => setOpen(false)} />
      ) : null}

      <aside id="panel-sidebar" className="panel-sidebar" data-open={open}>
        <Link
          href="/panel/agenda"
          className="panel-brand panel-brand-side"
          aria-label="Panel, ir a la agenda"
        >
          <Image src={logo} alt="Renovando Sonrisas" className="panel-logo" />
        </Link>
        <p className="panel-section-label">PANEL DEL DENTISTA</p>
        <nav className="panel-nav" aria-label="Menú del panel">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="panel-nav-link"
              aria-current={isActive(item.href) ? 'page' : undefined}
            >
              <PanelIcon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="panel-user">
          <div className="panel-user-card">
            <span className="panel-avatar" aria-hidden="true">
              {initials(user.fullName)}
            </span>
            <span className="panel-user-name">{user.fullName}</span>
          </div>
          <Link
            href="/panel/cambiar-clave"
            className="panel-nav-link panel-nav-link-small"
            aria-current={isActive('/panel/cambiar-clave') ? 'page' : undefined}
          >
            <PanelIcon name="key" size={18} />
            <span>Cambiar contraseña</span>
          </Link>
          <button className="panel-logout" type="button" onClick={() => void logout()}>
            <PanelIcon name="logout" size={18} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="panel-main">{children}</main>
    </div>
  );
}

export default function PanelLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <PanelShell>{children}</PanelShell>
    </SessionProvider>
  );
}
