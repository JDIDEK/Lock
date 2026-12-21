// Échelles de la courbe de rang (docs/12 §4) : en crans de sous-rang, ou en
// points de rang quand ils sont reconstruits. La courbe ne connaît que des
// valeurs, des bandes de palier et des divisions.
import { fromOrdinal, TOP_TIER, toOrdinal } from '../meta/badges';
import { pointsAt, type RankPoint } from './rank';

const STEPS = 6; // sous-rangs par palier

export interface RankScale {
  /** Valeur tracée de chaque point, dans l'ordre. */
  values: number[];
  lo: number;
  hi: number;
  /** Bande de chaque palier traversé, [from, to). */
  tiers: { tier: number; from: number; to: number }[];
  /** Ligne de début de palier, emblème en axe ; le palier suivant compris s'il borne le haut. */
  lines: { tier: number; at: number }[];
  /** Divisions de sous-rang, hors débuts de palier. */
  subs: number[];
}

/** Échelle en crans : un sous-rang o occupe [o − ½, o + ½]. */
export function ordinalScale(points: readonly RankPoint[]): RankScale {
  const values = points.map((p) => toOrdinal(p.badge));
  const lo = Math.floor(Math.min(...values) / STEPS) * STEPS;
  const hi = Math.ceil((Math.max(...values) + 1) / STEPS) * STEPS;
  const tiers: RankScale['tiers'] = [];
  for (let o = lo; o < hi; o += STEPS)
    tiers.push({ tier: Math.floor(fromOrdinal(o) / 10), from: o - 0.5, to: o + STEPS - 0.5 });
  const next = Math.floor(fromOrdinal(hi) / 10);
  const lines = [
    ...tiers.map((t) => ({ tier: t.tier, at: t.from })),
    ...(next <= TOP_TIER ? [{ tier: next, at: hi - 0.5 }] : []),
  ];
  const subs: number[] = [];
  for (let o = lo; o < hi; o++) if (o % STEPS !== 0) subs.push(o - 0.5);
  return { values, lo: lo - 0.5, hi: hi - 0.5, tiers, lines, subs };
}

/**
 * Échelle en points, grille de la saison. Sous Eternus les sous-rangs ne
 * suivent pas les points (docs/12 §2) : pas de divisions, haut arrondi au millier.
 */
export function pointsScale(points: readonly RankPoint[], subRankXp: readonly number[]): RankScale {
  const values = points.map((p) => p.points ?? 0);
  const size = subRankXp.reduce((a, b) => a + b, 0);
  const tierOf = (v: number) => Math.min(TOP_TIER, Math.max(1, Math.floor(v / size) + 1));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const first = tierOf(min);
  const last = tierOf(max);
  const lo = pointsAt(first, 1, subRankXp);
  const hi =
    last < TOP_TIER ? pointsAt(last + 1, 1, subRankXp) : Math.ceil((max + 1) / 1000) * 1000;
  const tiers: RankScale['tiers'] = [];
  const subs: number[] = [];
  for (let t = first; t <= last; t++) {
    const from = pointsAt(t, 1, subRankXp);
    tiers.push({ tier: t, from, to: t < TOP_TIER ? pointsAt(t + 1, 1, subRankXp) : hi });
    if (t < TOP_TIER) for (let s = 2; s <= 6; s++) subs.push(pointsAt(t, s, subRankXp));
  }
  const lines = [
    ...tiers.map((t) => ({ tier: t.tier, at: t.from })),
    ...(last < TOP_TIER ? [{ tier: last + 1, at: hi }] : []),
  ];
  return { values, lo, hi, tiers, lines, subs };
}
