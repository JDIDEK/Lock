import { describe, expect, it } from 'vitest';
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import { testRow as row } from '../matches/test-row';
import { recentDecided } from './summary';

describe('recentDecided', () => {
  it('garde l’ordre, ignore les autres modes et les matchs sans vainqueur', () => {
    const rows = [
      row({ matchId: 1 }),
      row({ matchId: 2, gameMode: NORMAL_GAME_MODE + 1 }),
      row({ matchId: 3, outcome: 'abandon' }),
      row({ matchId: 4, outcome: 'loss' }),
      row({ matchId: 5 }),
    ];
    expect(recentDecided(rows, 2).map((r) => r.matchId)).toEqual([1, 4]);
    expect(recentDecided(rows, 10).map((r) => r.matchId)).toEqual([1, 4, 5]);
  });
});
