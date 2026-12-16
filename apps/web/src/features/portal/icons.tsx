/**
 * Íconos del portal, siempre decorativos: el texto del control lleva el nombre.
 * Trazos adaptados de la referencia visual (`docs/referencia/lumina-dental`).
 */
const PATHS = {
  arrowRight: 'M3 8h10M9 4l4 4-4 4',
  check: 'M3 8.4l3.2 3.2L13 4.6',
  pin: 'M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 0 0-9 0c0 3.6 4.5 7.8 4.5 7.8zM8 8.3a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

const TRUST_PATHS = {
  clock: 'M14 24.5a10.5 10.5 0 1 0 0-21 10.5 10.5 0 0 0 0 21zM14 8.5V14l3.5 2.5',
  calendar:
    'M7.5 5.5h13A3.5 3.5 0 0 1 24 9v11a3.5 3.5 0 0 1-3.5 3.5h-13A3.5 3.5 0 0 1 4 20V9a3.5 3.5 0 0 1 3.5-3.5zM4 11.5h20M9.5 3v5M18.5 3v5',
  message: 'M5 6.5h18v13H13l-5 4v-4H5zM9.5 11h9M9.5 15h6',
  phone:
    'M11 3h6a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM12 21h4M11.5 11l2 2 3.5-4',
} as const;

export type TrustIconName = keyof typeof TRUST_PATHS;

export function TrustIcon({ name }: { name: TrustIconName }) {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={TRUST_PATHS[name]} />
    </svg>
  );
}
