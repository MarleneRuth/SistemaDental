import type { SocialNetwork } from '@sistema-dental/contracts';

/** Íconos simples (un color, heredan `currentColor`) de las redes que la clínica puede mostrar. */
export function SocialIcon({ network, size = 18 }: { network: SocialNetwork; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    'aria-hidden': true,
    focusable: false,
  } as const;
  if (network === 'instagram') {
    return (
      <svg {...common} fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (network === 'tiktok') {
    return (
      <svg {...common} fill="currentColor">
        <path d="M16.6 3c.3 2.3 1.7 3.7 4 3.9v3.2c-1.5.1-2.9-.4-4-1.2v6.4a6.2 6.2 0 1 1-6.2-6.2h.6v3.2a3 3 0 1 0 2.4 3V3h3.2z" />
      </svg>
    );
  }
  return (
    <svg {...common} fill="currentColor">
      <path d="M13.5 21v-7.5h2.6l.4-3.1h-3V8.5c0-.9.3-1.5 1.6-1.5h1.6V4.2c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.3H7.9v3.1h2.6V21h3z" />
    </svg>
  );
}
