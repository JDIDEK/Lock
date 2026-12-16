import { describe, expect, it } from 'vitest';
import { seededRandom } from '../stats/core';
import { binomCdfHalf, medianCi, percentileOf, signTestP } from './stats';

const Q = [10, 20, 30, 40, 50, 60, 70, 80, 90];

describe('percentileOf', () => {
  it('interpole entre deux quantiles connus', () => {
    expect(percentileOf(Q, 50)).toBe(50);
    expect(percentileOf(Q, 45)).toBeCloseTo(37.5);
    expect(percentileOf(Q, 85)).toBeCloseTo(97);
  });
  it('borne au-delà de P1 et P99', () => {
    expect(percentileOf(Q, 5)).toBe(0.5);
    expect(percentileOf(Q, 200)).toBe(99.5);
  });
  it('sur des quantiles égaux, le plus haut niveau', () => {
    expect(percentileOf([0, 0, 0, 0, 0, 1, 2, 3, 4], 0)).toBe(50);
  });
});

describe('médiane et test des signes', () => {
  it('binomiale exacte', () => {
    expect(binomCdfHalf(1, 10)).toBeCloseTo(11 / 1024);
    expect(signTestP(5, 10)).toBe(1);
    expect(signTestP(9, 10)).toBeCloseTo((2 * 11) / 1024);
  });
  it('intervalle par statistiques d’ordre : x(2) et x(9) pour n = 10', () => {
    const ci = medianCi([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ci).toEqual({ median: 5.5, low: 2, high: 9 });
    expect(medianCi([1, 2, 3])).toEqual({ median: 2, low: 0, high: 100 });
  });
  it('couvre la vraie médiane environ 95 % du temps (simulation à graine fixe)', () => {
    const rand = seededRandom(7);
    let covered = 0;
    const runs = 2000;
    for (let r = 0; r < runs; r++) {
      const xs = Array.from({ length: 30 }, () => rand() * 100);
      const ci = medianCi(xs);
      if (ci && ci.low <= 50 && ci.high >= 50) covered++;
    }
    // Statistiques d'ordre : couverture garantie ≥ 95 % (discrète, donc un peu au-dessus).
    expect(covered / runs).toBeGreaterThan(0.94);
    expect(covered / runs).toBeLessThan(0.99);
  });
});
