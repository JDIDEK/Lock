import { describe, expect, it } from 'vitest';
import type { GroupResult } from '../stats/excess';
import { presentMeta } from './present';

const group = (over: Partial<GroupResult>): GroupResult => ({
  group: 1,
  matches: 20,
  observed: 10,
  expected: 10,
  excess: 0,
  se: 10,
  shrunk: 0,
  z: 0,
  q: 1,
  signal: false,
  ...over,
});

describe('presentMeta', () => {
  it('passe en victoires, relatif au niveau général, le moins bien en tête', () => {
    const table = presentMeta({
      mu: -5, // je perds 5 points de moins que la population en général
      tau2: 0,
      groups: [
        group({ group: 7, observed: 14, expected: 10, excess: 20, shrunk: 8, signal: true }),
        group({ group: 3, observed: 6, expected: 10, excess: -20, shrunk: -10 }),
      ],
    });
    expect(table.level).toBe(5);
    expect(table.rows.map((r) => r.hero)).toEqual([7, 3]);
    const worst = table.rows[0];
    // Attendu à mon niveau : 10 victoires + 5 points × 20 matchs = 11 ; 6 − 11 = −25 pts × 20 / 100.
    expect(worst).toMatchObject({ hero: 7, matches: 20, wins: 6, expectedWins: 11, signal: true });
    expect(worst?.delta).toBe(-25);
    expect(worst?.low).toBeCloseTo(-25 - 19.6, 1);
    expect(table.axis).toBe(50);
  });

  it('sans écart entre héros (τ² = 0), départage par z', () => {
    const table = presentMeta({
      mu: 0,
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
    expect(presentMeta({ mu: 0, tau2: 0, groups: [group({ se: 1 })] }).axis).toBe(10);
    expect(presentMeta({ mu: 0, tau2: 0, groups: [group({ se: 80 })] }).axis).toBe(60);
  });
});
