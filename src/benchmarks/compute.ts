// Repères (docs/07 §3) : chaque match est situé en percentile parmi les matchs du
// même héros, au même palier de badge moyen et le même mois ; on résume ensuite
// par la médiane de ces percentiles, avec son intervalle exact et un test des signes.
import { and, eq, gt, gte, inArray } from 'drizzle-orm';
import type { Fetch } from '../api/client';
import type { Db } from '../db/client';
import { match, myFinalStats, myMatch } from '../db/schema';
import { COMPARABLE_MATCH_MODES, NORMAL_GAME_MODE } from '../ingest/normalize';
import { monthOf } from '../meta/reference';
import { benjaminiHochberg } from '../stats/core';
import { LOWER_IS_BETTER, METRICS, type Metric, metricValue } from './metrics';
import { type Distributions, loadDistributions } from './reference';
import { type MedianCi, medianCi, percentileOf, signTestP } from './stats';

/** Seuils de « Signal » : comme la Meta (q < 0,10, 10 matchs), plus un écart d'au moins 10 points. */
export const SIGNAL_Q = 0.1;
export const SIGNAL_MIN_MATCHES = 10;
export const SIGNAL_MIN_GAP = 10;

export interface BenchPoint {
  matchId: number;
  t: number;
  hero: number;
  metric: Metric;
  value: number;
  /** « Mieux que X % des joueurs », 0–100, déjà retourné pour les statistiques où moins vaut mieux. */
  pct: number;
  /** Cellule de référence : `mois|palier`. */
  cell: string;
}

export interface BenchData {
  points: BenchPoint[];
  /** Matchs par héros sur la période (avec ou sans référence). */
  heroes: Map<number, number>;
  /** Distributions chargées, par cellule `mois|palier`. */
  cells: Map<string, Distributions>;
}

interface Row {
  matchId: number;
  t: number;
  hero: number;
  badge: number;
  durationS: number;
  kills: number;
  deaths: number;
  assists: number;
  netWorth: number;
  lastHits: number;
  final: unknown;
}

async function myRows(db: Db, accountId: number, since: number, matchId?: number): Promise<Row[]> {
  return db
    .select({
      matchId: myMatch.matchId,
      t: myMatch.startTime,
      hero: myMatch.heroId,
      badge: match.averageBadge,
      durationS: match.durationS,
      kills: myMatch.kills,
      deaths: myMatch.deaths,
      assists: myMatch.assists,
      netWorth: myMatch.netWorth,
      lastHits: myMatch.lastHits,
      final: myFinalStats.stats,
    })
    .from(myMatch)
    .innerJoin(match, eq(match.matchId, myMatch.matchId))
    .leftJoin(
      myFinalStats,
      and(eq(myFinalStats.accountId, myMatch.accountId), eq(myFinalStats.matchId, myMatch.matchId)),
    )
    .where(
      and(
        eq(myMatch.accountId, accountId),
        eq(match.gameMode, NORMAL_GAME_MODE),
        inArray(match.matchMode, COMPARABLE_MATCH_MODES),
        gte(myMatch.startTime, since),
        gt(match.averageBadge, 0),
        gt(match.durationS, 0),
        matchId === undefined ? undefined : eq(myMatch.matchId, matchId),
      ),
    )
    .all() as Promise<Row[]>;
}

const cellOf = (t: number, badge: number) => `${monthOf(t)}|${Math.floor(badge / 10)}`;

/** Points de tous les matchs de la période, distributions téléchargées au besoin. */
export async function loadBenchData(
  db: Db,
  accountId: number,
  since: number,
  options: { now: number; fetch?: Fetch; onProgress?: (done: number, total: number) => void },
): Promise<BenchData> {
  const rows = await myRows(db, accountId, since);
  const keys = [...new Set(rows.map((r) => cellOf(r.t, r.badge)))].sort();
  const cells = new Map<string, Distributions>();
  for (const [i, key] of keys.entries()) {
    options.onProgress?.(i, keys.length);
    const [month = '', tier = '0'] = key.split('|');
    cells.set(key, await loadDistributions(db, month, Number(tier), options));
  }
  options.onProgress?.(keys.length, keys.length);

  const heroes = new Map<number, number>();
  const points: BenchPoint[] = [];
  for (const r of rows) {
    heroes.set(r.hero, (heroes.get(r.hero) ?? 0) + 1);
    points.push(...pointsOf(r, cells));
  }
  return { points, heroes, cells };
}

function pointsOf(r: Row, cells: Map<string, Distributions>): BenchPoint[] {
  const cell = cellOf(r.t, r.badge);
  const dist = cells.get(cell)?.[r.hero];
  if (!dist) return [];
  const final =
    r.final === null
      ? null
      : ((typeof r.final === 'string' ? JSON.parse(r.final) : r.final) as Record<string, unknown>);
  const out: BenchPoint[] = [];
  for (const metric of METRICS) {
    const q = dist[metric];
    const value = metricValue(metric, { ...r, final });
    if (!q || value === null) continue;
    const p = percentileOf(q, value);
    out.push({
      matchId: r.matchId,
      t: r.t,
      hero: r.hero,
      metric,
      value,
      pct: LOWER_IS_BETTER.has(metric) ? 100 - p : p,
      cell,
    });
  }
  return out;
}

/** Repères d'un seul match (tiroir de la vue Matchs) ; null sans badge ni référence. */
export async function matchBenchmarks(
  db: Db,
  accountId: number,
  matchId: number,
  options: { now: number; fetch?: Fetch },
): Promise<{ cell: string; points: BenchPoint[] } | null> {
  const [row] = await myRows(db, accountId, 0, matchId);
  if (!row) return null;
  const cell = cellOf(row.t, row.badge);
  const [month = '', tier = '0'] = cell.split('|');
  const cells = new Map([[cell, await loadDistributions(db, month, Number(tier), options)]]);
  const points = pointsOf(row, cells);
  return points.length === 0 ? null : { cell, points };
}

export interface MetricSummary {
  metric: Metric;
  n: number;
  /** Valeur médiane de mes matchs, dans l'unité de la statistique. */
  value: number;
  /** Médiane de mes percentiles et son intervalle à 95 %. */
  pct: MedianCi;
  p: number;
  q: number;
  signal: boolean;
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? (s[(n - 1) / 2] ?? 0) : ((s[n / 2 - 1] ?? 0) + (s[n / 2] ?? 0)) / 2;
};

/** Résumé par statistique, pour un héros ou tous ; BH sur les statistiques affichées. */
export function summarize(points: readonly BenchPoint[], hero: number | null): MetricSummary[] {
  const kept = hero === null ? points : points.filter((p) => p.hero === hero);
  const raw = METRICS.flatMap((metric) => {
    const mine = kept.filter((p) => p.metric === metric);
    const ci = medianCi(mine.map((p) => p.pct));
    if (!ci) return [];
    // Test des signes : les égalités exactes à 50 ne disent rien et sont retirées.
    const decided = mine.filter((p) => p.pct !== 50);
    const above = decided.filter((p) => p.pct > 50).length;
    return [
      {
        metric,
        n: mine.length,
        value: median(mine.map((p) => p.value)),
        pct: ci,
        p: signTestP(above, decided.length),
      },
    ];
  });
  const qs = benjaminiHochberg(raw.map((r) => r.p));
  return raw.map((r, i) => {
    const q = qs[i] ?? 1;
    return {
      ...r,
      q,
      signal:
        q < SIGNAL_Q && r.n >= SIGNAL_MIN_MATCHES && Math.abs(r.pct.median - 50) >= SIGNAL_MIN_GAP,
    };
  });
}

/** Médiane glissante des `w` derniers points (null avant), pour la courbe dans le temps. */
export function rollingMedian(values: readonly number[], w = 10): (number | null)[] {
  return values.map((_, i) => (i + 1 < w ? null : median(values.slice(i + 1 - w, i + 1))));
}
