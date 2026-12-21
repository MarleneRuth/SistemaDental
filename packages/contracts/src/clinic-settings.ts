/** Configuración única de la clínica (RF-07, RF-15, T-01). */

import type { CURRENCY } from './money';

/** Largo máximo de la referencia al QR (enlace o nombre del archivo; la imagen no va en Git). */
export const PAYMENT_QR_REF_MAX_LENGTH = 500;

/** Largo máximo de la dirección del consultorio. */
export const CLINIC_ADDRESS_MAX_LENGTH = 200;

/** Largo máximo del eslogan de la portada y de su parte destacada (V-37). */
export const SLOGAN_MAX_LENGTH = 120;
export const SLOGAN_HIGHLIGHT_MAX_LENGTH = 60;

/** Largo máximo de un enlace a una red social. */
export const SOCIAL_URL_MAX_LENGTH = 200;

/** Redes sociales que la doctora puede mostrar (pedido de la propietaria, V-37). */
export const SOCIAL_NETWORKS = ['facebook', 'instagram', 'tiktok'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

/** Dominio de cada red: el enlace debe ser `https://` y apuntar a ese dominio o a un subdominio. */
const SOCIAL_HOSTS: Record<SocialNetwork, readonly string[]> = {
  facebook: ['facebook.com', 'fb.com'],
  instagram: ['instagram.com'],
  tiktok: ['tiktok.com'],
};

/** Nombre visible de cada red. */
export const SOCIAL_LABELS: Record<SocialNetwork, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
};

/** ¿Es un enlace `https://` válido para esa red? (lo usan la API y el formulario). */
export function isValidSocialUrl(network: SocialNetwork, value: string): boolean {
  if (value.length > SOCIAL_URL_MAX_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return SOCIAL_HOSTS[network].some((h) => host === h || host.endsWith(`.${h}`));
}

/** Enlaces de las redes; null = no se muestra. */
export type ClinicSocials = Record<SocialNetwork, string | null>;

/** Imágenes del portal que la doctora puede reemplazar (V-37). */
export const CLINIC_IMAGE_KINDS = ['hero', 'logo', 'icon'] as const;
export type ClinicImageKind = (typeof CLINIC_IMAGE_KINDS)[number];

/** Tipos aceptados (se comprueban por el contenido del archivo, no por su nombre). */
export const CLINIC_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type ClinicImageMimeType = (typeof CLINIC_IMAGE_MIME_TYPES)[number];

/** Tamaño máximo de cada imagen, en bytes. */
export const CLINIC_IMAGE_MAX_BYTES: Record<ClinicImageKind, number> = {
  hero: 2 * 1024 * 1024,
  logo: 1024 * 1024,
  icon: 512 * 1024,
};

/** Nombre visible de cada imagen. */
export const CLINIC_IMAGE_LABELS: Record<ClinicImageKind, string> = {
  hero: 'Foto de portada',
  logo: 'Logo',
  icon: 'Ícono del sitio',
};

/**
 * Versión de cada imagen propia (para que el navegador no muestre una vieja), o null si se usa la
 * imagen por defecto del sitio.
 */
export type ClinicImageVersions = Record<ClinicImageKind, string | null>;

/** Ruta pública de una imagen propia (mismo origen que la web: `/api` se reenvía a la API). */
export function clinicImagePath(kind: ClinicImageKind, version: string): string {
  return `/api/v1/clinic/images/${kind}?v=${encodeURIComponent(version)}`;
}

/** Lo que ve el dentista en el panel. */
export interface ClinicSettings {
  /** Precio de la consulta, en centavos de Bs (30 Bs = 3000). */
  consultationPriceCents: number;
  /** Anticipo único para todas las consultas, en centavos de Bs (entre 1000 y 3000). */
  depositCents: number;
  currency: typeof CURRENCY;
  /** Referencia al QR vigente de pago. */
  paymentQrRef: string | null;
  /** Número de WhatsApp del consultorio. */
  whatsappPhone: string | null;
  /** Dirección del consultorio; null si no se cargó. */
  address: string | null;
  /** Eslogan de la portada; null = el texto por defecto del sitio. */
  slogan: string | null;
  /** Parte del eslogan que se resalta (cursiva turquesa) al final; null = ninguna. */
  sloganHighlight: string | null;
  socials: ClinicSocials;
  images: ClinicImageVersions;
  updatedAt: string;
}

/** Datos mínimos que ve cualquier visitante del portal. El QR NO está aquí. */
export interface PublicClinicInfo {
  consultationPriceCents: number;
  depositCents: number;
  whatsappPhone: string | null;
  address: string | null;
  slogan: string | null;
  sloganHighlight: string | null;
  socials: ClinicSocials;
  images: ClinicImageVersions;
}

/** Todos los campos son opcionales: solo se cambia lo que se envía. */
export interface UpdateClinicSettingsRequest {
  consultationPriceCents?: number;
  depositCents?: number;
  paymentQrRef?: string | null;
  whatsappPhone?: string | null;
  address?: string | null;
  slogan?: string | null;
  sloganHighlight?: string | null;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  tiktokUrl?: string | null;
}
