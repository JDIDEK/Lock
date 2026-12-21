import { describe, expect, it } from 'vitest';
import type { BenchPoint } from '../benchmarks/compute';
import { METRICS } from '../benchmarks/metrics';
import type { Timeline } from '../timeline/timeline';
import { debriefMatch, economy } from './debrief';
import { scoreMatches } from './progression';

const match = (id: number, pct: number, over: Partial<Record<string, number>> = {}): BenchPoint[] =>
  METRICS.map((metric) => ({
    matchId: id,
    t: id,
    hero: 1,
    metric,
    value: 1,
    pct: over[metric] ?? pct,
    cell: '',
    session: id,
  }));

describe('débrief', () => {
  const past = Array.from({ length: 20 }, (_, i) => match(i, 40 + i)).flat();

  it('situe le match parmi les précédents et nomme les écarts, faiblesses d’abord les pires', () => {
    const points = [...past, ...match(50, 80, { deaths: 5, accuracy: 20 })];
    const d = debriefMatch(50, scoreMatches(points), points);
    expect(d?.n).toBe(20);
    expect(d?.worst.map((g) => g.metric)).toEqual(['deaths', 'accuracy']);
    expect(d?.best).toHaveLength(3);
    expect(d?.best.some((g) => g.metric === 'kda')).toBe(false);
  });

  it('distingue au-dessus, habituel et en dessous', () => {
    const level = (pct: number) => {
      const points = [...past, ...match(50, pct)];
      return debriefMatch(50, scoreMatches(points), points)?.level;
    };
    expect([level(90), level(50), level(10)]).toEqual(['above', 'usual', 'below']);
  });

  it('ne compare pas à des matchs futurs ni à moins de 10 matchs', () => {
    const points = [...past, ...match(5.5, 50)];
    expect(debriefMatch(5.5, scoreMatches(points), points)).toBeNull();
    expect(debriefMatch(999, scoreMatches(points), points)).toBeNull();
  });
});

describe('économie du match', () => {
  const player = (slot: number, team: number, nw: number[]) => ({
    slot,
    team,
    nw,
    pd: [],
    bd: [],
    hl: [],
    dt: [],
    k: [],
    d: [],
    a: [],
  });
  const tl: Timeline = {
    v: 1,
    t: [180, 540, 900],
    players: [player(1, 0, [1000, 5000, 6000]), player(7, 1, [900, 3000, 9000])],
    objectives: [],
    midBoss: [],
  };
  it('avance vue de mon équipe, plus grand renversement et dernier passage en tête', () => {
    const e = economy(tl, 1);
    expect(e.points.map((p) => p.lead)).toEqual([0, -100, -2000, 3000]);
    expect(e.swing).toEqual({ from: 540, to: 900, change: 5000 });
    expect(e.lastFlip).toBe(900);
    expect(e.peak).toEqual({ t: 900, lead: 3000 });
    expect(economy(tl, 0).trough.lead).toBe(-3000);
  });
});
