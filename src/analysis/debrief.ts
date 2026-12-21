// Débrief d'un match (docs/13 §3) : le résultat d'un côté, le jeu individuel de
// l'autre, chacun avec sa référence. Aucune note : la place du match parmi les
// derniers du joueur, et les statistiques qui s'en écartent le plus.
import type { BenchPoint } from '../benchmarks/compute';
import { DIMENSION_OF, type Metric } from '../benchmarks/metrics';
import { leadSeries, type Timeline } from '../timeline/timeline';
import { median, type ScoredMatch } from './progression';

/** Matchs de comparaison : les 50 précédents, au moins 10. */
export const HABIT_MATCHES = 50;
export const HABIT_MIN = 10;

export type Level = 'above' | 'usual' | 'below';

export interface MetricGap {
  metric: Metric;
  value: number;
  pct: number;
  /** Mon percentile médian habituel pour cette statistique. */
  habit: number;
  /** Écart à mon habitude, en points de percentile. */
  gap: number;
}

export interface Debrief {
  /** Part de mes matchs précédents que celui-ci dépasse, 0 à 1. */
  rank: number;
  level: Level;
  /** Matchs de comparaison. */
  n: number;
  best: MetricGap[];
  worst: MetricGap[];
}

/** Un écart sous 15 points de percentile est dans l'ordinaire d'un match à l'autre. */
const MIN_GAP = 15;

/**
 * Place le match `matchId` parmi les matchs qui l'ont précédé. `null` sans
 * référence pour ce match ou avec moins de 10 matchs avant lui.
 */
export function debriefMatch(
  matchId: number,
  scored: readonly ScoredMatch[],
  points: readonly BenchPoint[],
): Debrief | null {
  const me = scored.find((s) => s.matchId === matchId);
  if (!me || me.overall === null) return null;
  const overall = me.overall;
  const before = scored.filter((s) => s.t < me.t && s.overall !== null).slice(-HABIT_MATCHES);
  if (before.length < HABIT_MIN) return null;
  // Rang médian : les égalités comptent pour moitié.
  const rank =
    before.reduce(
      (a, s) => a + ((s.overall ?? 0) < overall ? 1 : s.overall === overall ? 0.5 : 0),
      0,
    ) / before.length;
  const ids = new Set(before.map((s) => s.matchId));
  const habit = new Map<Metric, number[]>();
  for (const p of points) {
    if (!ids.has(p.matchId)) continue;
    const list = habit.get(p.metric);
    if (list) list.push(p.pct);
    else habit.set(p.metric, [p.pct]);
  }
  const gaps = points
    .filter((p) => p.matchId === matchId && DIMENSION_OF.has(p.metric))
    .flatMap((p): MetricGap[] => {
      const usual = habit.get(p.metric);
      if (!usual || usual.length < HABIT_MIN) return [];
      const h = median(usual);
      return [{ metric: p.metric, value: p.value, pct: p.pct, habit: h, gap: p.pct - h }];
    })
    .sort((a, b) => b.gap - a.gap);
  return {
    rank,
    // Quartiles : un match sur quatre est « au-dessus », un sur quatre « en dessous ».
    level: rank >= 0.75 ? 'above' : rank <= 0.25 ? 'below' : 'usual',
    n: before.length,
    best: gaps.filter((g) => g.gap >= MIN_GAP).slice(0, 3),
    worst: gaps
      .filter((g) => g.gap <= -MIN_GAP)
      .slice(-3)
      .reverse(),
  };
}

export interface Economy {
  /** Avance d'âmes de mon équipe à chaque relevé. */
  points: { t: number; lead: number }[];
  /** Plus grand renversement entre deux relevés voisins. */
  swing: { from: number; to: number; change: number } | null;
  /** Dernier passage de la tête d'une équipe à l'autre ; null si elle n'a jamais changé. */
  lastFlip: number | null;
  peak: { t: number; lead: number };
  trough: { t: number; lead: number };
}

export function economy(tl: Timeline, myTeam: number): Economy {
  const sign = myTeam === 0 ? 1 : -1;
  const points = [
    { t: 0, lead: 0 },
    ...leadSeries(tl).map((lead, i) => ({ t: tl.t[i] ?? 0, lead: sign * lead })),
  ];
  let swing: Economy['swing'] = null;
  let lastFlip: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as { t: number; lead: number };
    const b = points[i] as { t: number; lead: number };
    const change = b.lead - a.lead;
    if (!swing || Math.abs(change) > Math.abs(swing.change)) swing = { from: a.t, to: b.t, change };
    if (a.lead * b.lead < 0) lastFlip = b.t;
  }
  const by = (better: (x: number, y: number) => boolean) =>
    points.reduce((m, p) => (better(p.lead, m.lead) ? p : m));
  return {
    points,
    swing,
    lastFlip,
    peak: by((x, y) => x > y),
    trough: by((x, y) => x < y),
  };
}
