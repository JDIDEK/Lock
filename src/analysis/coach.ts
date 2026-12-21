// Coach local (docs/13 §3) : au plus trois priorités, tirées des seules données
// importées. Rien n'est affirmé sans test, effectif et référence ; quand rien
// n'est solide, le coach le dit et montre ce qui reste à confirmer.
import type { BenchPoint } from '../benchmarks/compute';
import { DIMENSION_OF, type Dimension, type Metric } from '../benchmarks/metrics';
import { signTestP } from '../benchmarks/stats';
import { clusteredDifference, clusteredMean, type DiffEstimate, studentP } from '../stats/cluster';
import { benjaminiHochberg } from '../stats/core';
import type { GroupResult } from '../stats/excess';
import { type DimensionTrend, median } from './progression';

export const COACH_Q = 0.1;
export const COACH_MIN_MATCHES = 10;
export const COACH_MIN_SESSIONS = 5;
/** Écart minimal à la médiane des joueurs comparables, en points de percentile. */
export const COACH_MIN_GAP = 10;
export const COACH_MAX = 3;

/** Statistique d'un héros, ou de tous : ce que mesurent les matchs de la période. */
export interface MetricFinding {
  kind: 'metric';
  id: string;
  metric: Metric;
  dimension: Dimension;
  hero: number | null;
  n: number;
  sessions: number;
  /** Percentile médian, puis moyenne et intervalle à 95 % par session. */
  median: number;
  mean: number;
  low: number;
  high: number;
  q: number;
  /** Matchs les plus parlants, du plus marqué au moins marqué. */
  matchIds: number[];
  /** La facette progresse déjà nettement sur les derniers matchs : le défaut se corrige. */
  improving: boolean;
}

/** Facette en baisse : 30 derniers matchs contre les 30 d'avant. */
export interface TrendFinding {
  kind: 'trend';
  id: string;
  dimension: Dimension;
  n: number;
  trend: DimensionTrend & { estimate: DiffEstimate };
}

/** Héros adverse contre qui je perds nettement plus que d'habitude (méthode Meta). */
export interface MatchupFinding {
  kind: 'matchup';
  id: string;
  hero: number;
  n: number;
  group: GroupResult;
  matchIds: number[];
}

export type Finding = MetricFinding | TrendFinding | MatchupFinding;

export const isImproving = (f: Finding): boolean => f.kind === 'metric' && f.improving;

export interface CoachReport {
  priorities: Finding[];
  strengths: MetricFinding[];
  /** Écarts visibles mais pas assez sûrs : à surveiller, jamais présentés comme des faiblesses. */
  pending: MetricFinding[];
  /** Matchs comparés et hypothèses testées : la famille du contrôle des fausses découvertes. */
  matches: number;
  tested: number;
}

/** Les écarts d'une statistique, tous héros puis héros par héros. */
function findings(points: readonly BenchPoint[]): (MetricFinding & { p: number })[] {
  const groups = new Map<string, BenchPoint[]>();
  const push = (key: string, p: BenchPoint) => {
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  };
  for (const p of points) {
    // Le KDA répète trois statistiques ; soins et neutres décrivent un style.
    if (!DIMENSION_OF.has(p.metric)) continue;
    push(`${p.metric}|all`, p);
    push(`${p.metric}|${p.hero}`, p);
  }
  const heroCount = new Set(points.map((p) => p.hero)).size;
  const out: (MetricFinding & { p: number })[] = [];
  for (const [id, list] of groups) {
    const first = list[0] as BenchPoint;
    const hero = id.endsWith('|all') ? null : first.hero;
    // Un seul héros joué : « tous » et « ce héros » seraient le même test, compté deux fois.
    if (hero !== null && heroCount === 1) continue;
    if (list.length < COACH_MIN_MATCHES) continue;
    const est = clusteredMean(list.map((p) => ({ value: p.pct, cluster: p.session })));
    if (!est || est.clusters < COACH_MIN_SESSIONS || est.se === 0) continue;
    const decided = list.filter((p) => p.pct !== 50);
    const above = decided.filter((p) => p.pct > 50).length;
    const med = median(list.map((p) => p.pct));
    out.push({
      kind: 'metric',
      id,
      metric: first.metric,
      dimension: DIMENSION_OF.get(first.metric) as Dimension,
      hero,
      n: list.length,
      sessions: est.clusters,
      median: med,
      mean: est.mean,
      low: est.low,
      high: est.high,
      // Les deux tests doivent conclure : la plus grande p-valeur est celle de leur intersection.
      p: Math.max(signTestP(above, decided.length), studentP((est.mean - 50) / est.se, est.df)),
      q: 1,
      matchIds: [...list]
        .sort((a, b) => (med < 50 ? a.pct - b.pct : b.pct - a.pct))
        .slice(0, 5)
        .map((p) => p.matchId),
      improving: false,
    });
  }
  return out;
}

/** Une seule conclusion par facette : la plus robuste, celle de tous les héros d'abord à égalité. */
function onePerDimension(
  list: readonly MetricFinding[],
  weight: (f: MetricFinding) => number,
): MetricFinding[] {
  const best = new Map<Dimension, MetricFinding>();
  for (const f of [...list].sort((a, b) => weight(b) - weight(a) || (a.hero === null ? -1 : 1)))
    if (!best.has(f.dimension)) best.set(f.dimension, f);
  return [...best.values()];
}

export function buildCoach(input: {
  points: readonly BenchPoint[];
  trends: readonly DimensionTrend[];
  /** Adversaires de la vue Meta ; absents si leurs références ne sont pas chargées. */
  matchups?: { groups: readonly GroupResult[]; matchIds: ReadonlyMap<number, number[]> };
}): CoachReport {
  const matches = new Set(input.points.map((p) => p.matchId)).size;
  const raw = findings(input.points);
  const qs = benjaminiHochberg(raw.map((f) => f.p));
  const rising = new Set(input.trends.filter((x) => x.verdict === 'up').map((x) => x.dimension));
  const all = raw.map(
    ({ p: _p, ...f }, i): MetricFinding => ({
      ...f,
      q: qs[i] ?? 1,
      improving: f.median < 50 && rising.has(f.dimension),
    }),
  );

  const gap = (f: MetricFinding) => Math.abs(f.median - 50);
  const solid = all.filter((f) => f.q < COACH_Q && gap(f) >= COACH_MIN_GAP);
  // Borne prudente de l'écart, pondérée par la part des matchs concernés : un
  // défaut léger mais permanent passe avant un défaut marqué sur un héros rare.
  const share = (n: number) => Math.sqrt(n / Math.max(1, matches));
  const weight = (f: MetricFinding) => (f.median < 50 ? 50 - f.high : f.low - 50) * share(f.n);

  const weak = onePerDimension(
    solid.filter((f) => f.median < 50 && f.high < 50),
    weight,
  );
  const strengths = onePerDimension(
    solid.filter((f) => f.median > 50 && f.low > 50),
    weight,
  ).sort((a, b) => weight(b) - weight(a));

  const declining = input.trends.flatMap((trend): { f: Finding; w: number }[] =>
    trend.verdict === 'down' && trend.estimate
      ? [
          {
            f: {
              kind: 'trend',
              id: `trend|${trend.dimension}`,
              dimension: trend.dimension,
              n: trend.nBefore + trend.nAfter,
              trend: { ...trend, estimate: trend.estimate },
            },
            w: Math.max(0, -trend.estimate.high),
          },
        ]
      : [],
  );
  const matchup = (input.matchups?.groups ?? [])
    .filter((g) => g.signal && g.excess > 0)
    .map((group) => ({
      f: {
        kind: 'matchup',
        id: `matchup|${group.group}`,
        hero: group.group,
        n: group.matches,
        group,
        matchIds: input.matchups?.matchIds.get(group.group) ?? [],
      } satisfies Finding,
      w: Math.max(0, group.excess - 1.96 * group.se) * share(group.matches),
    }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 1);

  const priorities = [
    ...weak.map((f) => ({ f: f as Finding, w: weight(f) })),
    // Une facette déjà citée comme faible n'est pas répétée comme « en baisse ».
    ...declining.filter(
      ({ f }) => f.kind === 'trend' && !weak.some((w) => w.dimension === f.dimension),
    ),
    ...matchup,
  ]
    // Ce qui se corrige déjà passe après ce qui ne bouge pas.
    .sort((a, b) => Number(isImproving(a.f)) - Number(isImproving(b.f)) || b.w - a.w)
    .slice(0, COACH_MAX)
    .map(({ f }) => f);

  const cited = new Set(weak.map((f) => f.dimension));
  const pending = onePerDimension(
    all.filter((f) => f.median <= 50 - COACH_MIN_GAP && !solid.includes(f)),
    gap,
  )
    .filter((f) => !cited.has(f.dimension))
    .sort((a, b) => gap(b) - gap(a))
    .slice(0, 3);

  return { priorities, strengths, pending, matches, tested: raw.length };
}

/** Objectif choisi par le joueur, figé avec son point de départ. */
export interface Goal {
  id: number;
  metric: Metric;
  hero: number | null;
  baselinePct: number;
  baselineN: number;
  createdAt: number;
  closedAt: number | null;
}

/** Taille des périodes du suivi : les 30 matchs d'avant l'objectif, puis tous ceux d'après. */
const BASELINE = 30;
/** Sous 10 matchs depuis l'objectif, on montre la valeur sans rien conclure. */
export const GOAL_MIN_MATCHES = 10;

export interface GoalProgress {
  n: number;
  median: number | null;
  /** Moyenne après − moyenne avant, intervalle par session. */
  change: DiffEstimate | null;
  verdict: 'waiting' | 'better' | 'worse' | 'unclear';
  /** Percentiles depuis l'objectif, du plus ancien au plus récent. */
  since: { matchId: number; t: number; pct: number }[];
}

export function goalProgress(goal: Goal, points: readonly BenchPoint[]): GoalProgress {
  const mine = points
    .filter((p) => p.metric === goal.metric && (goal.hero === null || p.hero === goal.hero))
    .sort((a, b) => a.t - b.t);
  const after = mine.filter(
    (p) => p.t >= goal.createdAt && (goal.closedAt === null || p.t <= goal.closedAt),
  );
  const before = mine.filter((p) => p.t < goal.createdAt).slice(-BASELINE);
  const change = clusteredDifference(
    before.map((p) => ({ value: p.pct, cluster: p.session })),
    after.map((p) => ({ value: p.pct, cluster: p.session })),
  );
  let verdict: GoalProgress['verdict'] = 'waiting';
  if (after.length >= GOAL_MIN_MATCHES && change)
    verdict = change.low > 0 ? 'better' : change.high < 0 ? 'worse' : 'unclear';
  return {
    n: after.length,
    median: after.length ? median(after.map((p) => p.pct)) : null,
    change,
    verdict,
    since: after.map(({ matchId, t, pct }) => ({ matchId, t, pct })),
  };
}
