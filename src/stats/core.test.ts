import { describe, expect, it } from 'vitest';
import { newcombe, wilson } from './core';

describe('wilson', () => {
  it('reproduit Newcombe (1998a), 81/263', () => {
    const { low, high } = wilson(81, 263);
    expect(low).toBeCloseTo(0.2553, 4);
    expect(high).toBeCloseTo(0.3662, 4);
  });
});

describe('newcombe', () => {
  it('reproduit Newcombe (1998b), méthode 10, 56/70 contre 48/80', () => {
    const r = newcombe(56, 70, 48, 80);
    expect(r.diff).toBeCloseTo(0.2, 10);
    expect(r.low).toBeCloseTo(0.0524, 4);
    expect(r.high).toBeCloseTo(0.3339, 4);
  });

  it('reproduit l’exemple de docs/01 §3 : 18/25 contre 28/75', () => {
    const r = newcombe(18, 25, 28, 75);
    expect(100 * r.diff).toBeCloseTo(34.7, 1);
    expect(100 * r.low).toBeCloseTo(12.1, 1);
    expect(100 * r.high).toBeCloseTo(51.7, 1);
  });

  it('reste dans [−1, 1] aux extrêmes', () => {
    const r = newcombe(10, 10, 0, 10);
    expect(r.diff).toBe(1);
    expect(r.high).toBeLessThanOrEqual(1);
    expect(r.low).toBeGreaterThan(0);
  });
});
