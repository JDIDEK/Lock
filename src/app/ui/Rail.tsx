// Rail de percentile (docs/13 §2), l'élément signature de LockIQ : de 0 à 100, un
// trait à la médiane des joueurs, la bande d'incertitude, un point pour aujourd'hui
// et un point creux pour avant. Couleur seulement si un verdict est établi.
import type { Dictionary } from '../../i18n/fr';
import { num } from '../format';

export type Tone = 'good' | 'bad' | 'neutral';

/** Texte d'un écart : la couleur se mérite, un écart incertain reste neutre. */
export const TONE_TEXT: Record<Tone, string> = {
  good: 'font-medium text-jade',
  bad: 'font-medium text-rose',
  neutral: 'text-muted',
};

const BAND: Record<Tone, string> = {
  good: 'bg-jade/30',
  bad: 'bg-rose/30',
  neutral: 'bg-ivory/20',
};
const DOT: Record<Tone, string> = { good: 'bg-jade', bad: 'bg-rose', neutral: 'bg-ivory' };

const at = (v: number) => `${Math.min(100, Math.max(0, v))}%`;

export function Rail({
  t,
  value,
  low,
  high,
  band = 'interval',
  before,
  tone = 'neutral',
  className = '',
}: {
  t: Dictionary;
  value: number;
  /** Bornes de la bande ; sans elles, le point seul (un match). */
  low?: number;
  high?: number;
  /** Ce que dit la bande : intervalle à 95 %, étendue des matchs, ou leur moitié centrale. */
  band?: 'interval' | 'range' | 'half';
  before?: number | null | undefined;
  tone?: Tone;
  className?: string;
}) {
  const r = (v: number) => num(Math.round(Math.min(100, Math.max(0, v))));
  return (
    <div className={`relative h-5 min-w-0 ${className}`}>
      <span className="sr-only">
        {t.rail.at(r(value))}
        {low !== undefined && high !== undefined && `, ${t.rail[band](r(low), r(high))}`}
        {before != null && `, ${t.rail.before(r(before))}`}
      </span>
      <div aria-hidden="true">
        <span className="absolute inset-x-0 top-1/2 h-px bg-border-strong/60" />
        <span className="absolute top-1 bottom-1 left-1/2 w-px bg-muted" />
        {low !== undefined && high !== undefined && (
          <span
            className={`absolute top-1/2 h-2 -translate-y-1/2 rounded-full ${BAND[tone]}`}
            style={{ left: at(low), right: `calc(100% - ${at(high)})` }}
          />
        )}
        {before != null && (
          <span
            className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-muted bg-ink"
            style={{ left: at(before) }}
          />
        )}
        <span
          className={`absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-ink ${DOT[tone]}`}
          style={{ left: at(value) }}
        />
      </div>
    </div>
  );
}

/** Intervalle d'un taux de 0 à 100 %, même langage que le rail, avec un repère libre. */
export function ShareRail({
  value,
  low,
  high,
  reference = null,
  tone = 'neutral',
  className = '',
}: {
  /** Parts de 0 à 1. */
  value: number;
  low?: number;
  high?: number;
  reference?: number | null;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={`relative h-5 min-w-0 ${className}`}>
      <span className="absolute inset-x-0 top-1/2 h-px bg-border-strong/60" />
      {reference !== null && (
        <span
          className="absolute top-1 bottom-1 w-px bg-muted"
          style={{ left: at(100 * reference) }}
        />
      )}
      {low !== undefined && high !== undefined && (
        <span
          className={`absolute top-1/2 h-2 -translate-y-1/2 rounded-full ${BAND[tone]}`}
          style={{ left: at(100 * low), right: `calc(100% - ${at(100 * high)})` }}
        />
      )}
      <span
        className={`absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-ink ${DOT[tone]}`}
        style={{ left: at(100 * value) }}
      />
    </div>
  );
}
