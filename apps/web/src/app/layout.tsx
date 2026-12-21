import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { customImage } from '@/features/portal/branding';
import { getPublicClinic } from '@/lib/api-server';
import './globals.css';

/**
 * Inter servida por la propia web (next/font la descarga al compilar: el navegador no llama a
 * Google). Así el texto se ve igual en todos los equipos, y el respaldo del sistema se ajusta a
 * las medidas de Inter para que nada salte mientras carga.
 */
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

/**
 * Ícono de la pestaña: el que cargó la doctora en Configuración (V-37) o el del sitio
 * (`public/icon.png`). Si la API no responde, se usa el del sitio.
 */
export async function generateMetadata(): Promise<Metadata> {
  const customIcon = customImage(await getPublicClinic(), 'icon');
  return {
    title: 'Renovando Sonrisas',
    description: 'Consultorio dental Renovando Sonrisas',
    icons: customIcon
      ? { icon: customIcon, apple: customIcon }
      : { icon: '/icon.png', apple: '/apple-icon.png' },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

// Render por petición: la CSP lleva un nonce nuevo en cada respuesta (src/middleware.ts).
export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="es" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
