import { describe, expect, it } from 'vitest';
import type { BenchPoint } from '../benchmarks/compute';
import { DIMENSION_METRICS, DIMENSIONS, type Metric } from '../benchmarks/metrics';
import { testRow } from '../matches/test-row';
import { seededRandom } from '../stats/core';
import {
  atypicalMatches,
  compareDimensions,
  compareResults,
  compareSpread,
  heroMixEffect,
  rollingDimension,
  type ScoredMatch,
  scoreMatches,
  splitWindows,
  spread,
} from './progression';

const DAY = 86_400;
const point = (matchId: number, metric: Metric, pct: number): BenchPoint => ({
  matchId,
  t: matchId,
  hero: 1,
  metric,
  value: 0,
  pct,
  cell: '',
  session: matchId,
});

/** `n` matchs, 3 par session, toutes les facettes centrées sur `level`. */
function career(rand: () => number, n: number, level: number, from = 0): ScoredMatch[] {
  const noise = () => (rand() + rand() + rand() - 1.5) * 50;
  return Array.from({ length: n }, (_, i) => {
    const dims = Object.fromEntries(DIMENSIONS.map((d) => [d, level + noise()]));
    return {
      matchId: from + i,
      t: from + i,
      hero: 1,
      session: from + Math.floor(i / 3),
      dims,
      overall: DIMENSIONS.reduce((a, d) => a + (dims[d] ?? 0), 0) / DIMENSIONS.length,
    };
  });
}

describe('score par facette', () => {
  it('fait la moyenne des statistiques de la facette, sans moyenne partielle', () => {
    const [m] = scoreMatches([
      point(1, 'accuracy', 20),
      point(1, 'crit_shot_rate', 40),
      point(1, 'net_worth_per_min', 90),
      point(1, 'deaths', 60),
      point(1, 'kda', 99),
    ]);
    // Économie sans last hits ni denies : absente, pas estimée. KDA : dans aucune facette.
    expect(m?.dims).toEqual({ mechanics: 30, survival: 60 });
    expect(m?.overall).toBeNull();
  });

  it('chaque statistique est dans une seule facette', () => {
    const all = DIMENSIONS.flatMap((d) => DIMENSION_METRICS[d]);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('comparaison de deux périodes', () => {
  it('coupe en périodes voisines et disjointes', () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ t: i * DAY }));
    const last = splitWindows(rows, { kind: 'last', n: 10 }, 25 * DAY);
    expect([last.before.length, last.after.length, last.after[0]?.t]).toEqual([10, 10, 15 * DAY]);
    const days = splitWindows(rows, { kind: 'days', days: 7 }, 24 * DAY);
    expect(days.after.map((r) => r.t / DAY)).toEqual([17, 18, 19, 20, 21, 22, 23, 24]);
    expect(days.before.map((r) => r.t / DAY)).toEqual([10, 11, 12, 13, 14, 15, 16]);
    const patch = splitWindows(rows, { kind: 'patch', at: 20 * DAY }, 24 * DAY);
    expect([patch.before.length, patch.after.length]).toEqual([20, 5]);
  });

  it('nomme une hausse franche, se tait sur trop peu de matchs', () => {
    const rand = seededRandom(1);
    const up = compareDimensions(career(rand, 30, 40), career(rand, 30, 65, 100));
    expect(up.every((d) => d.verdict === 'up')).toBe(true);
    const few = compareDimensions(career(rand, 5, 40), career(rand, 5, 80, 100));
    expect(few.every((d) => d.verdict === 'insufficient')).toBe(true);
  });

  it('sans vrai changement, annonce rarement une tendance (5 facettes ensemble)', () => {
    const rand = seededRandom(2);
    let wrong = 0;
    const runs = 400;
    for (let r = 0; r < runs; r++) {
      const trends = compareDimensions(career(rand, 30, 50), career(rand, 30, 50, 100));
      if (trends.some((d) => d.verdict === 'up' || d.verdict === 'down')) wrong++;
    }
    // Au moins une fausse tendance parmi les cinq facettes : contrôlé à q < 0,10.
    expect(wrong / runs).toBeLessThan(0.13);
  });

  it('« stable » exige un intervalle étroit, pas une absence de preuve', () => {
    const flat = (from: number) =>
      career(() => 0.5, 30, 50, from).map((m, i) => ({
        ...m,
        dims: { ...m.dims, economy: 50 + (i % 2) },
      }));
    const t = compareDimensions(flat(0), flat(100)).find((d) => d.dimension === 'economy');
    expect(t?.verdict).toBe('stable');
    const noisy = compareDimensions(
      career(seededRandom(9), 9, 50),
      career(seededRandom(10), 9, 50, 100),
    );
    expect(noisy.some((d) => d.verdict === 'unclear')).toBe(true);
  });

  it('sépare le changement de héros du changement de niveau, exactement', () => {
    const v = (hero: number, value: number, n: number) =>
      Array.from({ length: n }, () => ({ hero, value }));
    // Niveau constant sur chaque héros, mais plus de héros 2 (plus faible).
    const only = heroMixEffect([...v(1, 70, 8), ...v(2, 40, 2)], [...v(1, 70, 2), ...v(2, 40, 8)]);
    expect(only?.same).toBeCloseTo(0, 10);
    expect(only?.mix).toBeCloseTo(-18, 10);
    // Total = somme des deux parts, même avec un héros nouveau.
    const b = [...v(1, 60, 5), ...v(2, 30, 5)];
    const a = [...v(1, 50, 5), ...v(3, 80, 5)];
    const both = heroMixEffect(b, a);
    expect((both?.mix ?? 0) + (both?.same ?? 0)).toBeCloseTo(65 - 45, 10);
  });

  it('compte les résultats à part du jeu, abandons exclus', () => {
    const w = testRow({ outcome: 'win' });
    const l = testRow({ outcome: 'loss' });
    const r = compareResults([w, l, l, testRow({ outcome: 'abandon' })], [w, w, l]);
    expect([r.winsBefore, r.nBefore, r.winsAfter, r.nAfter]).toEqual([1, 3, 2, 3]);
    expect(r.diff?.diff).toBeCloseTo(100 / 3, 6);
    expect(compareResults([], [w]).diff).toBeNull();
  });
});

describe('régularité et matchs atypiques', () => {
  it('donne la moitié centrale, rien sous 8 matchs', () => {
    const rows = career(() => 0.5, 9, 0).map((m, i) => ({ ...m, overall: i * 10 }));
    expect(spread(rows)).toEqual({ n: 9, q1: 20, median: 40, q3: 60 });
    expect(spread(rows.slice(0, 7))).toBeNull();
    const wide = rows.map((m, i) => ({ ...m, session: 100 + i, overall: 40 + (i - 4) * 30 }));
    expect(compareSpread(rows, wide)?.diff).toBeGreaterThan(0);
  });

  it('repère un match hors norme sans se laisser déplacer par lui', () => {
    const rows = career(seededRandom(4), 40, 50);
    const odd = { ...(rows[0] as ScoredMatch), matchId: 999, t: 999, overall: 2 };
    const found = atypicalMatches([...rows, odd]);
    expect(found[0]?.match.matchId).toBe(999);
    expect(found[0]?.z).toBeLessThan(-2.5);
  });

  it('moyenne glissante', () => {
    const rows = [10, 20, 30, 40].map((v, i) => ({
      ...(career(() => 0.5, 1, 50, i)[0] as ScoredMatch),
      dims: { survival: v },
    }));
    expect(rollingDimension(rows, 'survival', 2).map((p) => p.value)).toEqual([null, 15, 25, 35]);
  });
});
