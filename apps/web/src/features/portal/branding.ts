import {
  SOCIAL_LABELS,
  SOCIAL_NETWORKS,
  clinicImagePath,
  type ClinicImageKind,
  type PublicClinicInfo,
  type SocialNetwork,
} from '@sistema-dental/contracts';

/** Eslogan por defecto de la portada (si la doctora no cargó uno). */
export const DEFAULT_SLOGAN = 'Renovando Sonrisas: tu salud dental,';
export const DEFAULT_SLOGAN_HIGHLIGHT = 'sin complicaciones.';

/** Ruta de la imagen propia de la clínica, o null para usar la del sitio. */
export function customImage(
  clinic: PublicClinicInfo | null | undefined,
  kind: ClinicImageKind,
): string | null {
  const version = clinic?.images?.[kind];
  return version ? clinicImagePath(kind, version) : null;
}

/**
 * Eslogan a mostrar. Sin eslogan propio, el texto por defecto (con su parte destacada salvo que la
 * doctora haya escrito otra). Con eslogan propio, la parte destacada es solo la que ella escribió.
 */
export function sloganParts(clinic: PublicClinicInfo | null | undefined): {
  main: string;
  highlight: string | null;
} {
  if (clinic?.slogan) return { main: clinic.slogan, highlight: clinic.sloganHighlight ?? null };
  return { main: DEFAULT_SLOGAN, highlight: clinic?.sloganHighlight ?? DEFAULT_SLOGAN_HIGHLIGHT };
}

export interface SocialLink {
  network: SocialNetwork;
  label: string;
  href: string;
}

/** Redes con enlace, en orden fijo. La API ya validó que son `https://` de cada red. */
export function socialLinks(clinic: PublicClinicInfo | null | undefined): SocialLink[] {
  const socials = clinic?.socials;
  if (!socials) return [];
  return SOCIAL_NETWORKS.flatMap((network) => {
    const href = socials[network];
    return href ? [{ network, label: SOCIAL_LABELS[network], href }] : [];
  });
}
