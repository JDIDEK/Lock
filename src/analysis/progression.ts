// Progression du joueur (docs/13 §3) : ses percentiles par facette du jeu, une
// période contre une autre. Le percentile compare déjà chaque match aux joueurs
// du même héros, du même palier et du même mois : monter de rang ou changer de
// héros ne crée donc pas, seul, une baisse apparente.
import type { BenchPoint } from '../benchmarks/compute';
import { DIMENSION_METRICS, DIMENSIONS, type Dimension } from '../benchmarks/metrics';
import type { MatchRow } from '../matches/data';
import { clusteredDifference, type DiffEstimate } from '../stats/cluster';
import { benjaminiHochberg, newcombe } from '../stats/core';

/** Un match vu par ses facettes : percentile moyen des statistiques de chacune. */
export interface ScoredMatch {
  matchId: number;
  t: number;
  hero: number;
  session: number;
  /** Absente si une seule de ses statistiques manque : jamais une moyenne partielle. */
  dims: Partial<Record<Dimension, number>>;
  /** Moyenne des cinq facettes ; null si l'une manque. Sert à trier, jamais de note. */
  overall: number | null;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] ?? Number.NaN) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
};

/** Du plus ancien au plus récent. */
export function scoreMatches(points: readonly BenchPoint[]): ScoredMatch[] {
  const byMatch = new Map<number, BenchPoint[]>();
  for (const p of points) {
    const list = byMatch.get(p.matchId);
    if (list) list.push(p);
    else byMatch.set(p.matchId, [p]);
  }
  const out: ScoredMatch[] = [];
  for (const [matchId, list] of byMatch) {
    const first = list[0] as BenchPoint;
    const pct = new Map(list.map((p) => [p.metric, p.pct]));
    const dims: ScoredMatch['dims'] = {};
    for (const d of DIMENSIONS) {
      const values = DIMENSION_METRICS[d].map((m) => pct.get(m));
      if (values.every((v): v is number => v !== undefined)) dims[d] = mean(values);
    }
    const all = DIMENSIONS.map((d) => dims[d]);
    out.push({
      matchId,
      t: first.t,
      hero: first.hero,
      session: first.session,
      dims,
      overall: all.every((v): v is number => v !== undefined) ? mean(all) : null,
    });
  }
  return out.sort((a, b) => a.t - b.t || a.matchId - b.matchId);
}

/** Seuils : comme les repères, plus une équivalence pour oser dire « stable ». */
export const TREND_Q = 0.1;
export const TREND_MIN_POINTS = 5;
/** Un intervalle entièrement dans ± 10 points : le changement éventuel est petit. */
export const STABLE_WITHIN = 10;
/** Sous 8 matchs ou 3 sessions par période, aucun verdict. */
export const TREND_MIN_MATCHES = 8;
export const TREND_MIN_SESSIONS = 3;

export type Verdict = 'up' | 'down' | 'stable' | 'unclear' | 'insufficient';

export interface DimensionTrend {
  dimension: Dimension;
  nBefore: number;
  nAfter: number;
  /** `null` si l'une des périodes n'a pas deux sessions. */
  estimate: DiffEstimate | null;
  q: number;
  verdict: Verdict;
  /** Part de l'écart due au choix des héros, et part à héros constant (points). */
  heroMix: number | null;
  sameHeroes: number | null;
}

/**
 * Décomposition de Kitagawa (1955) : l'écart total se partage exactement entre
 * ce qui a changé sur chaque héros et ce qui vient d'en jouer d'autres. Un héros
 * présent dans une seule période compte en entier dans le choix des héros.
 */
export function heroMixEffect(
  before: readonly { hero: number; value: number }[],
  after: readonly { hero: number; value: number }[],
): { mix: number; same: number } | null {
  if (!before.length || !after.length) return null;
  const group = (rows: readonly { hero: number; value: number }[]) => {
    const g = new Map<number, number[]>();
    for (const r of rows) {
      const list = g.get(r.hero);
      if (list) list.push(r.value);
      else g.set(r.hero, [r.value]);
    }
    return g;
  };
  const b = group(before);
  const a = group(after);
  let mix = 0;
  let same = 0;
  for (const hero of new Set([...b.keys(), ...a.keys()])) {
    const vb = b.get(hero);
    const va = a.get(hero);
    const sb = (vb?.length ?? 0) / before.length;
    const sa = (va?.length ?? 0) / after.length;
    const mb = vb ? mean(vb) : mean(va ?? [0]);
    const ma = va ? mean(va) : mb;
    same += ((sa + sb) / 2) * (ma - mb);
    mix += (sa - sb) * ((ma + mb) / 2);
  }
  return { mix, same };
}

const clustered = (rows: readonly ScoredMatch[], d: Dimension) =>
  rows.flatMap((r) => {
    const value = r.dims[d];
    return value === undefined ? [] : [{ value, cluster: r.session, hero: r.hero }];
  });

export function compareDimensions(
  before: readonly ScoredMatch[],
  after: readonly ScoredMatch[],
): DimensionTrend[] {
  const raw = DIMENSIONS.map((dimension) => {
    const b = clustered(before, dimension);
    const a = clustered(after, dimension);
    const estimate = clusteredDifference(b, a);
    const enough =
      estimate !== null &&
      Math.min(b.length, a.length) >= TREND_MIN_MATCHES &&
      Math.min(estimate.before.clusters, estimate.after.clusters) >= TREND_MIN_SESSIONS;
    return { dimension, b, a, estimate, enough };
  });
  const tested = raw.filter((r) => r.enough);
  const qs = benjaminiHochberg(tested.map((r) => r.estimate?.p ?? 1));
  return raw.map(({ dimension, b, a, estimate, enough }) => {
    const i = tested.findIndex((t) => t.dimension === dimension);
    const q = i < 0 ? 1 : (qs[i] ?? 1);
    let verdict: Verdict = 'insufficient';
    if (enough && estimate) {
      if (q < TREND_Q && Math.abs(estimate.diff) >= TREND_MIN_POINTS)
        verdict = estimate.diff > 0 ? 'up' : 'down';
      else if (estimate.low > -STABLE_WITHIN && estimate.high < STABLE_WITHIN) verdict = 'stable';
      else verdict = 'unclear';
    }
    const parts = heroMixEffect(b, a);
    return {
      dimension,
      nBefore: b.length,
      nAfter: a.length,
      estimate,
      q,
      verdict,
      heroMix: parts?.mix ?? null,
      sameHeroes: parts?.same ?? null,
    };
  });
}

/** Comparaisons proposées : les N derniers contre les N d'avant, ou de part et d'autre d'une date. */
export type Comparison =
  | { kind: 'last'; n: 10 | 20 | 30 }
  | { kind: 'days'; days: 7 | 30 | 90 }
  | { kind: 'patch'; at: number };

/** Coupe une suite du plus ancien au plus récent en deux périodes voisines et disjointes. */
export function splitWindows<T extends { t: number }>(
  sorted: readonly T[],
  comparison: Comparison,
  nowSec: number,
): { before: T[]; after: T[] } {
  if (comparison.kind === 'last') {
    const { n } = comparison;
    return { after: sorted.slice(-n), before: sorted.slice(-2 * n, -n) };
  }
  if (comparison.kind === 'days') {
    const cut = nowSec - comparison.days * 86_400;
    const start = cut - comparison.days * 86_400;
    return {
      after: sorted.filter((r) => r.t >= cut && r.t <= nowSec),
      before: sorted.filter((r) => r.t >= start && r.t < cut),
    };
  }
  // Autour d'un patch : autant de matchs avant qu'après, sans remonter à plus de 90 jours.
  const after = sorted.filter((r) => r.t >= comparison.at);
  const before = sorted.filter((r) => r.t < comparison.at && r.t >= comparison.at - 90 * 86_400);
  return { after, before: before.slice(-Math.max(after.length, 30)) };
}

export interface ResultChange {
  winsBefore: number;
  nBefore: number;
  winsAfter: number;
  nAfter: number;
  /** Points de taux de victoire et intervalle de Newcombe à 95 % ; null si une période est vide. */
  diff: { diff: number; low: number; high: number } | null;
}

/** Résultats des mêmes périodes : à lire à côté du jeu individuel, pas à sa place. */
export function compareResults(
  before: readonly MatchRow[],
  after: readonly MatchRow[],
): ResultChange {
  const count = (rows: readonly MatchRow[]) => {
    const decided = rows.filter((r) => r.outcome === 'win' || r.outcome === 'loss');
    return { n: decided.length, wins: decided.filter((r) => r.outcome === 'win').length };
  };
  const b = count(before);
  const a = count(after);
  const d = a.n && b.n ? newcombe(a.wins, a.n, b.wins, b.n) : null;
  return {
    winsBefore: b.wins,
    nBefore: b.n,
    winsAfter: a.wins,
    nAfter: a.n,
    diff: d && { diff: 100 * d.diff, low: 100 * d.low, high: 100 * d.high },
  };
}

export interface Spread {
  n: number;
  /** La moitié centrale des matchs : quartiles du percentile moyen par match. */
  q1: number;
  median: number;
  q3: number;
}

/** Régularité : l'étendue de la moitié centrale de mes matchs. null sous 8 matchs. */
export function spread(rows: readonly ScoredMatch[]): Spread | null {
  const xs = rows.flatMap((r) => (r.overall === null ? [] : [r.overall])).sort((a, b) => a - b);
  if (xs.length < TREND_MIN_MATCHES) return null;
  const at = (p: number) => {
    const i = p * (xs.length - 1);
    const lo = Math.floor(i);
    return (xs[lo] ?? 0) + (i - lo) * ((xs[Math.ceil(i)] ?? 0) - (xs[lo] ?? 0));
  };
  return { n: xs.length, q1: at(0.25), median: at(0.5), q3: at(0.75) };
}

/** Écart de régularité, façon Brown et Forsythe (1974) : distance moyenne à la médiane. */
export function compareSpread(
  before: readonly ScoredMatch[],
  after: readonly ScoredMatch[],
): DiffEstimate | null {
  const distances = (rows: readonly ScoredMatch[]) => {
    const kept = rows.filter((r) => r.overall !== null);
    if (kept.length < TREND_MIN_MATCHES) return [];
    const m = median(kept.map((r) => r.overall ?? 0));
    return kept.map((r) => ({ value: Math.abs((r.overall ?? 0) - m), cluster: r.session }));
  };
  return clusteredDifference(distances(before), distances(after));
}

/** Écart robuste au-delà duquel un match est « atypique » : 1 sur 80 si la forme est normale. */
export const ATYPICAL_Z = 2.5;

/** Matchs très loin de l'habitude (médiane et MAD), dans un sens ou l'autre. */
export function atypicalMatches(rows: readonly ScoredMatch[]): { match: ScoredMatch; z: number }[] {
  const kept = rows.filter((r) => r.overall !== null);
  if (kept.length < 20) return [];
  const xs = kept.map((r) => r.overall ?? 0);
  const m = median(xs);
  const mad = 1.4826 * median(xs.map((x) => Math.abs(x - m)));
  if (mad === 0) return [];
  return kept
    .map((match) => ({ match, z: ((match.overall ?? 0) - m) / mad }))
    .filter((r) => Math.abs(r.z) >= ATYPICAL_Z)
    .sort((a, b) => b.match.t - a.match.t);
}

/** Moyenne glissante d'une facette sur `w` matchs, pour les courbes ; `null` avant. */
export function rollingDimension(
  rows: readonly ScoredMatch[],
  d: Dimension,
  w: number,
): { t: number; matchId: number; value: number | null }[] {
  const kept = rows.filter((r) => r.dims[d] !== undefined);
  let sum = 0;
  return kept.map((r, i) => {
    sum += r.dims[d] ?? 0;
    if (i >= w) sum -= kept[i - w]?.dims[d] ?? 0;
    return { t: r.t, matchId: r.matchId, value: i + 1 < w ? null : sum / w };
  });
}
