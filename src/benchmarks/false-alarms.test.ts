// Le critère « Signal » des repères, éprouvé sur des joueurs exactement dans la
// moyenne dont les matchs d'une même session se ressemblent (docs/13 §3).
import { describe, expect, it } from 'vitest';
import { normalCdf, seededRandom } from '../stats/core';
import { type BenchPoint, summarize } from './compute';

function player(rand: () => number, n: number, icc: number, shift = 0): BenchPoint[] {
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const out: BenchPoint[] = [];
  let session = 0;
  while (out.length < n) {
    session++;
    const mood = normal() * Math.sqrt(icc);
    const size = 1 + Math.floor(rand() * 9);
    for (let i = 0; i < size && out.length < n; i++) {
      const pct = 100 * normalCdf(shift + mood + normal() * Math.sqrt(1 - icc));
      out.push({
        matchId: out.length,
        t: out.length,
        hero: 1,
        metric: 'deaths',
        value: 0,
        pct,
        cell: '',
        session,
      });
    }
  }
  return out;
}
const rate = (n: number, icc: number, shift = 0, runs = 500) => {
  const rand = seededRandom(n * 100 + icc * 10);
  let hits = 0;
  for (let r = 0; r < runs; r++)
    if (summarize(player(rand, n, icc, shift), null)[0]?.signal) hits++;
  return hits / runs;
};

describe('signal des repères, simulations à graine', () => {
  it('reste rare chez un joueur moyen, même avec des sessions très homogènes', () => {
    expect(rate(20, 0)).toBeLessThan(0.05);
    expect(rate(20, 0.25)).toBeLessThan(0.09);
    expect(rate(150, 0.25)).toBeLessThan(0.06);
  });

  it('trouve une vraie force de 20 points avec 60 matchs', () => {
    // +0,52 écart type : un joueur au 70e percentile. Puissance mesurée : 83 %.
    expect(rate(60, 0.1, 0.52)).toBeGreaterThan(0.75);
  });
});
