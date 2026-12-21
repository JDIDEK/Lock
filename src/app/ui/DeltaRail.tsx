// Écart à mon niveau habituel, en points : zéro au centre, intervalle à 95 %, point
// estimé. Même langage que le rail de percentile, avec un autre repère.
import type { Tone } from './Rail';

const BAND: Record<Tone, string> = {
  good: 'bg-jade/30',
  bad: 'bg-rose/30',
  neutral: 'bg-ivory/15',
};
const DOT: Record<Tone, string> = { good: 'bg-jade', bad: 'bg-rose', neutral: 'bg-ivory' };

export function DeltaRail({
  value,
  low,
  high,
  axis,
  tone = 'neutral',
  className = '',
}: {
  /** Points de taux de victoire. */
  value: number;
  low: number;
  high: number;
  /** Demi-largeur de l'axe, en points. */
  axis: number;
  tone?: Tone;
  className?: string;
}) {
  const at = (v: number) => 50 + (50 * Math.max(-axis, Math.min(axis, v))) / axis;
  return (
    <div aria-hidden="true" className={`relative h-5 min-w-0 ${className}`}>
      <span className="absolute inset-x-0 top-1/2 h-px bg-border-strong/60" />
      <span className="absolute top-0.5 bottom-0.5 left-1/2 w-px bg-muted" />
      <span
        className={`absolute top-1/2 h-2 -translate-y-1/2 rounded-full ${BAND[tone]}`}
        style={{ left: `${at(low)}%`, right: `${100 - at(high)}%` }}
      />
      <span
        className={`absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-ink ${DOT[tone]}`}
        style={{ left: `${at(value)}%` }}
      />
    </div>
  );
}
