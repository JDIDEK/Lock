// Icônes 16 px dessinées pour LockIQ (docs/09 §3) : trait 1,5, aucune bibliothèque.
// Toujours décoratives : le libellé voisin porte le sens.

const PATHS = {
  overview:
    'M2.75 2.75h4.5v5.5h-4.5zM8.75 2.75h4.5v3h-4.5zM8.75 7.25h4.5v6h-4.5zM2.75 9.75h4.5v3.5h-4.5z',
  benchmarks: 'M8 1.75 14.25 6.3 11.9 13.6H4.1L1.75 6.3zM8 5.2l3.2 2.3-1.2 3.6H6L4.8 7.5z',
  meta: 'M5.5 7a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5zM1.75 13.25c0-2.2 1.7-3.75 3.75-3.75s3.75 1.55 3.75 3.75M10.75 7a2 2 0 1 0 0-4M11.5 9.6c1.6.35 2.75 1.7 2.75 3.65',
  lab: 'M6.25 1.75h3.5M6.75 1.75v4.1L2.6 12.4a1.2 1.2 0 0 0 1 1.85h8.8a1.2 1.2 0 0 0 1-1.85L9.25 5.85v-4.1M4.4 9.75h7.2',
  matches: 'M2.75 3.75h10.5M2.75 8h10.5M2.75 12.25h10.5',
  settings:
    'M8 10.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5zM8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05',
  sync: 'M13.25 4.25v3h-3M2.75 11.75v-3h3M3.4 6.25a4.75 4.75 0 0 1 8.9-1.2l.95 2.2M12.6 9.75a4.75 4.75 0 0 1-8.9 1.2l-.95-2.2',
  pause: 'M5.25 3.25v9.5M10.75 3.25v9.5',
  play: 'M4.75 2.9v10.2L12.9 8z',
  back: 'M9.75 3.5 5.25 8l4.5 4.5',
  chevronRight: 'M6.25 3.5 10.75 8l-4.5 4.5',
  chevronDown: 'M3.5 6.25 8 10.75l4.5-4.5',
  search: 'M7.25 12.25a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM13.75 13.75l-2.9-2.9',
  copy: 'M5.75 5.75h7.5v7.5h-7.5zM3.25 10.25h-.5v-7.5h7.5v.5',
  check: 'M3.25 8.5 6.5 11.75 12.75 4.75',
  expand: 'M9.75 2.75h3.5v3.5M13.25 2.75l-4 4M6.25 13.25h-3.5v-3.5M2.75 13.25l4-4',
  collapse: 'M10.25 6.25h3v-3M13.25 2.75l-3.5 3.5M5.75 9.75h-3v3M2.75 13.25l3.5-3.5',
  close: 'M4 4l8 8M12 4l-8 8',
  items: 'M3.25 5.5 8 2.75l4.75 2.75v5L8 13.25 3.25 10.5zM8 8.25v5M3.25 5.5 8 8.25l4.75-2.75',
  skull:
    'M8 2.25a4.75 4.75 0 0 0-4.75 4.75c0 1.65.85 3.05 2 3.85v2.4h5.5v-2.4c1.15-.8 2-2.2 2-3.85A4.75 4.75 0 0 0 8 2.25ZM6.25 7.5h.01M9.75 7.5h.01M7 13.25v-1.5M9 13.25v-1.5',
  users:
    'M6 7.5a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5ZM2 13.25c0-2 1.8-3.5 4-3.5s4 1.5 4 3.5M11.25 7a1.75 1.75 0 1 0 0-3.5M11.75 9.75c1.3.3 2.25 1.4 2.25 3.5',
  plus: 'M8 3.25v9.5M3.25 8h9.5',
  sparkles: 'M8 2.25 9.2 6.8 13.75 8 9.2 9.2 8 13.75 6.8 9.2 2.25 8 6.8 6.8z',
  hero: 'M8 2.5 13 4.75v3.5c0 2.95-2.1 5.05-5 5.75-2.9-.7-5-2.8-5-5.75v-3.5z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-4' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
