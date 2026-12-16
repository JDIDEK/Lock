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
