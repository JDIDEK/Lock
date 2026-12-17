import { describe, expect, it } from 'vitest';
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import type { MatchRow } from '../matches/data';
import { recentDecided } from './summary';

const row = (p: Partial<MatchRow>): MatchRow => ({
  accountId: 1,
  matchId: 1,
  startTime: 0,
  heroId: 1,
  team: 0,
  outcome: 'win',
  derived: false,
  kills: 0,
  deaths: 0,
  assists: 0,
  netWorth: 0,
  durationS: 0,
  gameMode: NORMAL_GAME_MODE,
  averageBadge: null,
  hasPlayers: true,
  bansKnown: true,
  hasItems: true,
  hasDetail: true,
  denies: 0,
  heroLevel: null,
  rankedDelta: null,
  usedDemotionProtection: null,
  allies: [],
  enemies: [],
  ...p,
});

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
