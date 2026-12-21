import { describe, expect, it } from 'vitest';
import type { ScoredMatch } from '../analysis/progression';
import { testRow } from '../matches/test-row';
import { heroLines, isDecided, tally } from './heroes';

const scored = (matchId: number, overall: number | null, session = matchId): ScoredMatch => ({
  matchId,
  t: matchId,
  hero: 1,
  session,
  dims: {},
  overall,
});

describe('héros de la période', () => {
  const rows = [
    testRow({ matchId: 1, heroId: 1, outcome: 'win', kills: 10, deaths: 0, assists: 5 }),
    testRow({ matchId: 2, heroId: 1, outcome: 'loss', kills: 2, deaths: 4, assists: 3 }),
    testRow({ matchId: 3, heroId: 2, outcome: 'win' }),
  ];

  it('additionne avant de diviser, comme le Lab', () => {
    const line = heroLines(rows, new Map())[0];
    expect([line?.hero, line?.n, line?.wins]).toEqual([1, 2, 1]);
    // (12 kills + 8 assists) / 4 morts, pas la moyenne des KDA par match.
    expect(line?.kda).toBe(5);
    expect(line?.ids).toEqual([1, 2]);
  });

  it('ne donne un jeu moyen qu’avec deux sessions, et compte les matchs situés', () => {
    const one = tally(rows, new Map([[1, scored(1, 60)]]));
    expect([one?.play, one?.playN]).toEqual([null, 1]);
    const two = tally(
      rows,
      new Map([
        [1, scored(1, 60)],
        [2, scored(2, 40)],
        [3, scored(3, null)],
      ]),
    );
    expect([two?.play?.mean, two?.playN]).toEqual([50, 2]);
  });

  it('écarte abandons et modes spéciaux, et une liste vide ne donne rien', () => {
    expect(isDecided(testRow({ outcome: 'abandon' }))).toBe(false);
    expect(isDecided(testRow({ gameMode: 4 }))).toBe(false);
    expect(tally([], new Map())).toBeNull();
  });
});
