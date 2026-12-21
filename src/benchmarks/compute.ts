// Repères (docs/07 §3) : chaque match est situé en percentile parmi les matchs du
// même héros, au même palier de badge moyen et le même mois ; on résume ensuite
// par la médiane de ces percentiles, avec son intervalle exact et un test des signes.
import { clusterOf, DEFAULT_GAP, sessionPlaces, splitSessions } from '../analysis/sessions';
import type { Fetch } from '../api/client';
import type { Db } from '../db/client';
import { COMPARABLE_MATCH_MODES, NORMAL_GAME_MODE } from '../ingest/normalize';
import { loadMyMatches, type MatchRow } from '../matches/data';
import { TOP_TIER } from '../meta/badges';
import { monthOf } from '../meta/reference';
import { clusteredMean, type MeanEstimate } from '../stats/cluster';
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
  /** Session de jeu : les matchs d'une même session ne sont pas indépendants. */
  session: number;
}

export interface BenchData {
  points: BenchPoint[];
  /** Matchs par héros sur la période (avec ou sans référence). */
  heroes: Map<number, number>;
  /** Distributions chargées, par cellule `mois|palier`. */
  cells: Map<string, Distributions>;
  /** Cellules sans référence faute de réponse de l'API : résultat partiel. */
  failed: string[];
}

/** Un match qui a une place dans les références : mode normal, comptant, badge connu. */
export const isBenchable = (r: MatchRow): boolean =>
  r.gameMode === NORMAL_GAME_MODE &&
  COMPARABLE_MATCH_MODES.includes(r.matchMode) &&
  (r.averageBadge ?? 0) > 0 &&
  r.durationS > 0;

const cellOf = (r: MatchRow, tierShift = 0) => {
  const tier = Math.min(TOP_TIER, Math.floor((r.averageBadge ?? 0) / 10) + tierShift);
  return `${monthOf(r.startTime)}|${tier}`;
};

/** Trois à la fois : l'API met 1 à 3 s par distribution et sature au-delà. */
const PARALLEL_DOWNLOADS = 3;

export interface BenchOptions {
  now: number;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
  /** 1 : situer les mêmes matchs parmi les joueurs du palier au-dessus. */
  tierShift?: number;
}

/**
 * Points de tous les matchs donnés, distributions téléchargées au besoin. Une
 * cellule en échec n'annule pas les autres : elle est signalée dans `failed`.
 * Si aucune ne répond, l'erreur remonte.
 */
export async function computeBench(
  db: Db,
  matches: readonly MatchRow[],
  options: BenchOptions,
): Promise<BenchData> {
  const rows = matches.filter(isBenchable);
  const cellFor = (r: MatchRow) => cellOf(r, options.tierShift);
  const keys = [...new Set(rows.map(cellFor))].sort();
  const cells = new Map<string, Distributions>();
  const failed: string[] = [];
  let firstError: unknown = null;
  let done = 0;
  options.onProgress?.(0, keys.length);
  const queue = [...keys];
  await Promise.all(
    Array.from({ length: PARALLEL_DOWNLOADS }, async () => {
      for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
        const [month = '', tier = '0'] = key.split('|');
        try {
          cells.set(key, await loadDistributions(db, month, Number(tier), options));
        } catch (error) {
          failed.push(key);
          firstError ??= error;
        }
        options.onProgress?.(++done, keys.length);
      }
    }),
  );
  if (keys.length > 0 && cells.size === 0) throw firstError;

  const heroes = new Map<number, number>();
  const points: BenchPoint[] = [];
  const places = sessionPlaces(splitSessions(matches, DEFAULT_GAP));
  for (const r of rows) {
    heroes.set(r.heroId, (heroes.get(r.heroId) ?? 0) + 1);
    points.push(...pointsOf(r, cellFor(r), cells, clusterOf(places, r.matchId)));
  }
  return { points, heroes, cells, failed: failed.sort() };
}

/** Repères d'une période, matchs lus en base. */
export async function loadBenchData(
  db: Db,
  accountId: number,
  since: number,
  options: BenchOptions,
): Promise<BenchData> {
  const rows = await loadMyMatches(db, accountId);
  return computeBench(
    db,
    rows.filter((r) => r.startTime >= since),
    options,
  );
}

function pointsOf(
  r: MatchRow,
  cell: string,
  cells: ReadonlyMap<string, Distributions>,
  session: number,
): BenchPoint[] {
  const dist = cells.get(cell)?.[r.heroId];
  if (!dist) return [];
  const out: BenchPoint[] = [];
  for (const metric of METRICS) {
    const q = dist[metric];
    const value = metricValue(metric, r);
    if (!q || value === null) continue;
    const p = percentileOf(q, value);
    out.push({
      matchId: r.matchId,
      t: r.startTime,
      hero: r.heroId,
      metric,
      value,
      pct: LOWER_IS_BETTER.has(metric) ? 100 - p : p,
      cell,
      session,
    });
  }
  return out;
}

/** Repères d'un seul match (tiroir de la vue Matchs) ; null sans badge ni référence. */
export async function matchBenchmarks(
  db: Db,
  row: MatchRow,
  options: BenchOptions,
): Promise<{ cell: string; points: BenchPoint[] } | null> {
  if (!isBenchable(row)) return null;
  const { points } = await computeBench(db, [row], options);
  return points.length === 0 ? null : { cell: cellOf(row), points };
}

export interface MetricSummary {
  metric: Metric;
  n: number;
  /** Valeur médiane de mes matchs, dans l'unité de la statistique. */
  value: number;
  /** Médiane de mes percentiles et son intervalle à 95 %. */
  pct: MedianCi;
  /** Percentile moyen, intervalle par session ; null avec une seule session. */
  mean: MeanEstimate | null;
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
        mean: clusteredMean(mine.map((p) => ({ value: p.pct, cluster: p.session }))),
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
      // Trois conditions en plus de l'effectif : le test des signes, un écart qui
      // compte, et une moyenne qui tient compte des sessions. Avec la corrélation
      // mesurée entre matchs d'une session (jusqu'à 0,25), le test des signes seul
      // monte à 13 % de fausses alertes ; les trois ensemble restent sous 5,5 %.
      signal:
        q < SIGNAL_Q &&
        r.n >= SIGNAL_MIN_MATCHES &&
        Math.abs(r.pct.median - 50) >= SIGNAL_MIN_GAP &&
        r.mean !== null &&
        (r.pct.median > 50 ? r.mean.low > 50 : r.mean.high < 50),
    };
  });
}

/** Médiane glissante des `w` derniers points (null avant), pour la courbe dans le temps. */
export function rollingMedian(values: readonly number[], w = 10): (number | null)[] {
  return values.map((_, i) => (i + 1 < w ? null : median(values.slice(i + 1 - w, i + 1))));
}
