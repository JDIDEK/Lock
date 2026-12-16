// Formats et graphiques partagés par le résultat du Lab et la comparaison de cohortes.
import type { Dictionary } from '../i18n/fr';
import { DURATION_BUCKETS } from '../lab/compile';
import type { LabRow } from '../lab/run';
import type { GroupBy } from '../lab/spec';
import { HeroPortrait } from './ui/HeroPortrait';
import type { Assets } from './useAssets';

/** Un regroupement de moins de 10 matchs est grisé : son intervalle dit l'essentiel. */
export const FEW_MATCHES = 10;

export const locale = () => document.documentElement.lang || undefined;
export const num = (v: number, digits = 0) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const pct = (v: number) => `${num(100 * v)} %`;

export function keyLabel(g: GroupBy, k: number | null, t: Dictionary, assets: Assets): string {
  if (k === null) return t.lab.unknown;
  switch (g) {
    case 'hero':
    case 'enemy':
    case 'ally':
      return assets.heroes.get(k)?.name ?? t.meta.unknownHero(String(k));
    case 'week':
      return t.lab.weekOf(new Date(k * 1000).toLocaleDateString(locale(), { timeZone: 'UTC' }));
    case 'duration': {
      const i = DURATION_BUCKETS.indexOf(k as (typeof DURATION_BUCKETS)[number]);
      const next = DURATION_BUCKETS[i + 1];
      return next === undefined
        ? t.lab.minutesFrom(String(k))
        : t.lab.minutesRange(String(k), String(next));
    }
    case 'badge_tier':
      return assets.ranks.get(k) ?? String(k);
  }
}

const RATE_PAD = 6;
const RATE_TICKS = [0, 0.25, 0.5, 0.75, 1];

/** Graduations 0–100 % en en-tête de colonne, alignées sur `RateBar` de même largeur. */
export function RateAxis({ width }: { width: number }) {
  const x = (v: number) => RATE_PAD + v * (width - 2 * RATE_PAD);
  return (
    <span aria-hidden="true" className="relative block h-4" style={{ width }}>
      {RATE_TICKS.map((v) => (
        <span
          key={v}
          className="field-label absolute top-0 -translate-x-1/2 tabular-nums"
          style={{ left: x(v) }}
        >
          {num(v * 100)}
        </span>
      ))}
    </span>
  );
}

/** Taux de victoire sur 0–100 %, intervalle de Wilson, repère au taux d'ensemble. */
export function RateBar({
  row,
  reference,
  width = 120,
  ticks = false,
}: {
  row: LabRow;
  reference: number | null;
  width?: number;
  /** Repères verticaux à 0, 25, 50, 75 et 100 %, alignés sur `RateAxis`. */
  ticks?: boolean;
}) {
  const W = width;
  const x = (v: number) => RATE_PAD + v * (W - 2 * RATE_PAD);
  return (
    <svg width={W} height={14} viewBox={`0 0 ${W} 14`} aria-hidden="true" className="block">
      {ticks ? (
        RATE_TICKS.map((v) => (
          <line key={v} x1={x(v)} x2={x(v)} y1={0} y2={14} stroke="var(--color-border)" />
        ))
      ) : (
        <line x1={x(0)} x2={x(1)} y1={7} y2={7} stroke="var(--color-border)" />
      )}
      {reference !== null && (
        <line
          x1={x(reference)}
          x2={x(reference)}
          y1={0}
          y2={14}
          stroke="var(--color-border-strong)"
        />
      )}
      <line
        x1={x(row.low)}
        x2={x(row.high)}
        y1={7}
        y2={7}
        stroke="var(--color-muted)"
        strokeWidth={2}
      />
      <circle cx={x(row.winRate)} cy={7} r={3.5} fill="var(--color-ivory)" />
    </svg>
  );
}

/** Repère visuel d'une clé de regroupement : portrait du héros ou emblème du rang. */
export function KeyIcon({ g, k, assets }: { g: GroupBy; k: number | null; assets: Assets }) {
  if (k === null) return null;
  if (g === 'hero' || g === 'enemy' || g === 'ally')
    return <HeroPortrait hero={assets.heroes.get(k)} size="sm" />;
  if (g === 'badge_tier') {
    const emblem = assets.emblems.get(k);
    return emblem ? (
      <img src={emblem} alt="" loading="lazy" className="size-6 shrink-0 object-contain" />
    ) : null;
  }
  return null;
}
