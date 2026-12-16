// Badges de ligne : « Signal » mérité (BH, seuil pratique, N ≥ 10) avec flèche et
// mot, et « faible effectif » neutre. Jamais la couleur seule.
import type { ReactNode } from 'react';

export function SignalBadge({ up, children }: { up: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-px font-mono text-[10px] tracking-[0.06em] uppercase ${
        up ? 'bg-jade-tint text-jade' : 'bg-rose-tint text-rose'
      }`}
    >
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      {children}
    </span>
  );
}

export function NeutralBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded bg-raised px-1.5 py-px font-mono text-[10px] tracking-[0.06em] text-muted uppercase">
      {children}
    </span>
  );
}
