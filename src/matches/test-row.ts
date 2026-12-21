// Match type pour les tests des analyses : seuls les champs utiles sont à donner.
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import type { MatchRow } from './data';

export const testRow = (over: Partial<MatchRow> = {}): MatchRow => ({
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
  lastHits: 0,
  denies: 0,
  heroLevel: null,
  badge: null,
  rankedDelta: null,
  usedDemotionProtection: null,
  durationS: 1800,
  gameMode: NORMAL_GAME_MODE,
  matchMode: 4,
  averageBadge: null,
  hasPlayers: true,
  bansKnown: true,
  hasItems: true,
  hasDetail: true,
  final: null,
  leads: { at540: null, at900: null, at1200: null },
  ...over,
});
