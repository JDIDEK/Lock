import { describe, expect, it } from 'vitest';
import type { GroupResult } from '../stats/excess';
import { presentMeta, sortRows } from './present';

const group = (over: Partial<GroupResult>): GroupResult => ({
  group: 1,
  matches: 20,
  observed: 10,
  expected: 10,
  populationExpected: 10,
  excess: 0,
  se: 10,
  shrunk: 0,
  z: 0,
  q: 1,
  signal: false,
  ...over,
});

describe('presentMeta', () => {
  it('passe en victoires, relatif au niveau habituel, le moins bien en tête', () => {
    const table = presentMeta({
      mu: -5, // je perds 5 points de moins que la population en général
      delta: -0.2,
      tau2: 0,
      groups: [
        group({ group: 7, observed: 14, expected: 10, excess: 20, shrunk: 8, signal: true }),
        group({ group: 3, observed: 6, expected: 10, excess: -20, shrunk: -10 }),
      ],
    });
    expect(table.level).toBe(5);
    expect(table.rows.map((r) => r.hero)).toEqual([7, 3]);
    const worst = table.rows[0];
    // Écart déjà relatif à mon niveau (m2) : 6 victoires pour 10 attendues = −20 pts × 20 / 100.
    expect(worst).toMatchObject({ hero: 7, matches: 20, wins: 6, expectedWins: 10, signal: true });
    expect(worst?.delta).toBe(-20);
    expect(worst?.low).toBeCloseTo(-20 - 19.6, 1);
    expect(table.axis).toBe(40);
  });

  it('sans écart entre héros (τ² = 0), départage par z', () => {
    const table = presentMeta({
      mu: 0,
      delta: 0,
      tau2: 0,
      groups: [
        group({ group: 1, z: -1 }),
        group({ group: 2, z: 2.5 }),
        group({ group: 3, z: 0.5 }),
      ],
    });
    expect(table.rows.map((r) => r.hero)).toEqual([2, 3, 1]);
  });

  it('axe borné entre 10 et 60 points', () => {
    expect(presentMeta({ mu: 0, delta: 0, tau2: 0, groups: [group({ se: 1 })] }).axis).toBe(10);
    expect(presentMeta({ mu: 0, delta: 0, tau2: 0, groups: [group({ se: 80 })] }).axis).toBe(60);
  });
});

describe('tri de la tier list', () => {
  // Prudent : 1, 2, 3. Écarts bruts : 1 → −10, 2 → −30 sur 4 matchs, 3 → −20.
  const table = presentMeta({
    mu: 0,
    delta: 0,
    tau2: 0,
    groups: [
      group({ group: 1, matches: 40, excess: 10, shrunk: 6 }),
      group({ group: 2, matches: 4, excess: 30, shrunk: 2 }),
      group({ group: 3, matches: 12, excess: 20, shrunk: 1 }),
    ],
  });

  it('faible effectif sous 10 matchs', () => {
    expect(table.rows.map((r) => r.few)).toEqual([false, true, false]);
  });

  it('prudent, brut (faibles effectifs en dernier) et volume', () => {
    const order = (by: Parameters<typeof sortRows>[1]) =>
      sortRows(table.rows, by).map((r) => r.hero);
    expect(order('prudent')).toEqual([1, 2, 3]);
    expect(order('raw')).toEqual([3, 1, 2]);
    expect(order('matches')).toEqual([1, 3, 2]);
  });
});
