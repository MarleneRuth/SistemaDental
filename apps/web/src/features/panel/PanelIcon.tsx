/** Íconos de línea del menú del panel (24×24, heredan `currentColor`, decorativos). */
export type PanelIconName =
  | 'agenda'
  | 'patients'
  | 'treatments'
  | 'schedule'
  | 'settings'
  | 'key'
  | 'logout'
  | 'menu'
  | 'close';

const PATHS: Record<PanelIconName, string[]> = {
  agenda: [
    'M8 3v4M16 3v4',
    'M4 9h16',
    'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
    'M8 13h3M8 16h6',
  ],
  patients: [
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    'M3 20c.6-3.3 3-5 6-5s5.4 1.7 6 5',
    'M16 4.5a3.2 3.2 0 0 1 0 6.2',
    'M18 15c1.6.6 2.7 2.2 3 5',
  ],
  treatments: [
    'M7.5 4C5 4 4 6 4 8.5c0 3 1.3 4.6 2 7.5.5 2.2 1 4 2.2 4 1.3 0 1.4-3.5 2.3-5 .5-.8 2.5-.8 3 0 .9 1.5 1 5 2.3 5 1.2 0 1.7-1.8 2.2-4 .7-2.9 2-4.5 2-7.5C20 6 19 4 16.5 4c-1.8 0-2.7 1-4.5 1S9.3 4 7.5 4z',
  ],
  schedule: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  settings: [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ],
  key: [
    'M15.5 9.5a3.5 3.5 0 1 1-1-2.5',
    'M12.6 11.4 4 20M7 17l2 2M5 19l1.5 1.5',
    'M14.5 7a3.5 3.5 0 1 0 .01 0',
  ],
  logout: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 17l-5-5 5-5', 'M5 12h11'],
  menu: ['M4 7h16M4 12h16M4 17h16'],
  close: ['M6 6l12 12M18 6 6 18'],
};

export function PanelIcon({ name, size = 20 }: { name: PanelIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
