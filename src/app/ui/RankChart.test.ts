import { describe, expect, it } from 'vitest';
import { monotonePath, visiblePoints } from './RankChart';

const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);

describe('tracé monotone', () => {
  it('passe par chaque point et ne dépasse jamais ses voisins', () => {
    const xs = [0, 10, 20, 30, 40, 50];
    const ys = [5, 5, 1, 1, 9, 8];
    const v = numbers(monotonePath(xs, ys));
    // M x0,y0 puis, par segment, 3 couples : c1, c2, point.
    for (let i = 0; i < xs.length - 1; i++) {
      const seg = v.slice(2 + i * 6, 8 + i * 6);
      const lo = Math.min(ys[i] ?? 0, ys[i + 1] ?? 0);
      const hi = Math.max(ys[i] ?? 0, ys[i + 1] ?? 0);
      expect(seg[1]).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(seg[1]).toBeLessThanOrEqual(hi + 1e-9);
      expect(seg[3]).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(seg[3]).toBeLessThanOrEqual(hi + 1e-9);
      expect(seg[4]).toBe(xs[i + 1]);
      expect(seg[5]).toBe(ys[i + 1]);
    }
  });

  it('cas limites', () => {
    expect(monotonePath([], [])).toBe('');
    expect(monotonePath([3], [4])).toBe('M3,4');
  });
});

describe('points tracés', () => {
  it('garde tout tant que chaque point a sa place, puis les extrêmes de chaque colonne', () => {
    expect(visiblePoints([1, 2, 3], 100)).toEqual([0, 1, 2]);
    const ys = Array.from({ length: 10_000 }, (_, i) => Math.sin(i / 300) * 100);
    ys[4321] = 900;
    ys[7654] = -900;
    const kept = visiblePoints(ys, 600);
    expect(kept.length).toBeLessThanOrEqual(602);
    expect(kept).toEqual([...kept].sort((a, b) => a - b));
    expect(kept).toEqual(expect.arrayContaining([0, 4321, 7654, 9999]));
  });
});
