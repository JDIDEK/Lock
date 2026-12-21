import { describe, expect, it } from 'vitest';
import {
  type Clustered,
  clusteredDifference,
  clusteredMean,
  studentP,
  studentQuantile95,
} from './cluster';
import { seededRandom } from './core';

/** Loi normale centrée réduite par Box-Muller. */
const gaussian = (rand: () => number) => () =>
  Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

/** `n` valeurs en sessions de `size`, avec un effet de session d'écart type `sessionSd`. */
function sample(
  normal: () => number,
  n: number,
  size: number,
  mean: number,
  sessionSd: number,
  noise: number,
  firstCluster = 0,
): Clustered[] {
  const out: Clustered[] = [];
  let effect = 0;
  for (let i = 0; i < n; i++) {
    if (i % size === 0) effect = normal() * sessionSd;
    out.push({
      value: mean + effect + normal() * noise,
      cluster: firstCluster + Math.floor(i / size),
    });
  }
  return out;
}

describe('Student', () => {
  it('retrouve les valeurs des tables', () => {
    // Tables usuelles, risque bilatéral de 5 %.
    expect(studentQuantile95(1)).toBeCloseTo(12.706, 2);
    expect(studentQuantile95(5)).toBeCloseTo(2.571, 3);
    expect(studentQuantile95(30)).toBeCloseTo(2.042, 3);
    expect(studentP(1.96, 1e6)).toBeCloseTo(0.05, 3);
    expect(studentP(0, 4)).toBeCloseTo(1, 9);
  });
});

describe('moyenne par session', () => {
  it('ne donne pas d’intervalle avec une seule session', () => {
    expect(clusteredMean([])).toBeNull();
    expect(
      clusteredMean([
        { value: 1, cluster: 0 },
        { value: 9, cluster: 0 },
      ]),
    ).toBeNull();
  });

  it('redonne l’erreur type classique quand chaque match est sa propre session', () => {
    const values = [2, 4, 4, 4, 5, 5, 7, 9].map((value, cluster) => ({ value, cluster }));
    const m = clusteredMean(values);
    expect(m?.mean).toBe(5);
    expect(m?.se).toBeCloseTo(Math.sqrt(32 / 7 / 8), 10);
  });

  it('élargit l’intervalle quand les matchs d’une session se ressemblent', () => {
    const base = [10, 20, 30, 40, 50, 60];
    const alone = base.map((value, i) => ({ value, cluster: i }));
    const doubled = base.flatMap((value, i) => [
      { value, cluster: i },
      { value, cluster: i },
    ]);
    // Dupliquer chaque match dans sa session n'apporte aucune information.
    expect(clusteredMean(doubled)?.se).toBeCloseTo(clusteredMean(alone)?.se ?? 0, 10);
  });
});

describe('écart entre deux périodes, simulations à graine', () => {
  const RUNS = 2000;

  it('garde environ 5 % de fausses alertes malgré la corrélation de session', () => {
    const normal = gaussian(seededRandom(7));
    let clustered = 0;
    let naive = 0;
    for (let r = 0; r < RUNS; r++) {
      // Aucun vrai changement ; corrélation intra-session de 0,2 ; 30 contre 30.
      const before = sample(normal, 30, 3, 50, 12, 24);
      const after = sample(normal, 30, 3, 50, 12, 24, 100);
      if ((clusteredDifference(before, after)?.p ?? 1) < 0.05) clustered++;
      const alone = (xs: Clustered[]) => xs.map((x, i) => ({ ...x, cluster: i }));
      if ((clusteredDifference(alone(before), alone(after))?.p ?? 1) < 0.05) naive++;
    }
    expect(clustered / RUNS).toBeGreaterThan(0.03);
    expect(clustered / RUNS).toBeLessThan(0.065);
    // Témoin : en ignorant les sessions, les fausses alertes doublent presque.
    expect(naive / RUNS).toBeGreaterThan(0.08);
  });

  it('reste prudent avec 10 matchs contre 10', () => {
    const normal = gaussian(seededRandom(11));
    let hits = 0;
    for (let r = 0; r < RUNS; r++) {
      const p = clusteredDifference(
        sample(normal, 10, 2, 50, 10, 24),
        sample(normal, 10, 2, 50, 10, 24, 100),
      )?.p;
      if ((p ?? 1) < 0.05) hits++;
    }
    expect(hits / RUNS).toBeLessThan(0.065);
  });

  // Puissance mesurée : 75 %. Un quart des vrais changements de cette taille reste
  // donc « indéterminé » : l'interface ne doit jamais dire « pas de changement ».
  it('voit trois fois sur quatre un vrai changement de 20 points sur 30 contre 30', () => {
    const normal = gaussian(seededRandom(13));
    let hits = 0;
    for (let r = 0; r < 500; r++) {
      const p = clusteredDifference(
        sample(normal, 30, 3, 45, 8, 24),
        sample(normal, 30, 3, 65, 8, 24, 100),
      )?.p;
      if ((p ?? 1) < 0.05) hits++;
    }
    expect(hits / 500).toBeGreaterThan(0.7);
    expect(hits / 500).toBeLessThan(0.8);
  });

  it('n’affirme rien quand toutes les valeurs sont égales', () => {
    const flat = (value: number, offset: number) =>
      [0, 1, 2].map((i) => ({ value, cluster: offset + i }));
    expect(clusteredDifference(flat(10, 0), flat(20, 10))?.p).toBe(1);
  });
});
