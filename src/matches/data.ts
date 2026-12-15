// Lecture des matchs pour la vue Matchs (docs/03-vue-matchs.md) : une lecture
// par version des données, puis filtres en mémoire.
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { match, matchBan, matchPlayer, myFinalStats, myMatch, type Outcome } from '../db/schema';
import { NORMAL_GAME_MODE } from '../ingest/normalize';

export interface MatchRow {
  matchId: number;
  startTime: number;
  heroId: number;
  team: number;
  outcome: Outcome;
  derived: boolean;
  kills: number;
  deaths: number;
  assists: number;
  netWorth: number;
  durationS: number;
  gameMode: number;
  averageBadge: number | null;
  hasPlayers: boolean;
  bansKnown: boolean;
  hasItems: boolean;
  hasDetail: boolean;
}

/** Mes matchs, du plus récent au plus ancien. */
export async function loadMyMatches(db: Db, accountId: number): Promise<MatchRow[]> {
  const rows = await db
    .select({
      matchId: myMatch.matchId,
      startTime: myMatch.startTime,
      heroId: myMatch.heroId,
      team: myMatch.team,
      outcome: myMatch.outcome,
      outcomeSource: myMatch.outcomeSource,
      kills: myMatch.kills,
      deaths: myMatch.deaths,
      assists: myMatch.assists,
      netWorth: myMatch.netWorth,
      durationS: match.durationS,
      gameMode: match.gameMode,
      averageBadge: match.averageBadge,
      hasPlayers: match.hasPlayers,
      bansKnown: match.bansKnown,
      hasDetail: match.hasDetail,
      hasItems: sql<number>`exists (select 1 from ${myFinalStats} where ${myFinalStats.accountId} = ${myMatch.accountId} and ${myFinalStats.matchId} = ${myMatch.matchId})`,
    })
    .from(myMatch)
    .innerJoin(match, eq(match.matchId, myMatch.matchId))
    .where(eq(myMatch.accountId, accountId))
    .orderBy(desc(myMatch.startTime), desc(myMatch.matchId))
    .all();
  return rows.map(({ outcomeSource, hasItems, ...r }) => ({
    ...r,
    derived: outcomeSource === 'derive',
    hasItems: Boolean(hasItems),
  }));
}

export type ResultFilter = 'all' | 'win' | 'loss' | 'other';
export type ModeFilter = 'normal' | 'all';

export interface MatchFilters {
  hero: number | null;
  result: ResultFilter;
  mode: ModeFilter;
}

export const DEFAULT_FILTERS: MatchFilters = { hero: null, result: 'all', mode: 'normal' };

export function filterMatches(rows: readonly MatchRow[], f: MatchFilters): MatchRow[] {
  return rows.filter(
    (r) =>
      (f.hero === null || r.heroId === f.hero) &&
      (f.mode === 'all' || r.gameMode === NORMAL_GAME_MODE) &&
      (f.result === 'all' ||
        (f.result === 'other'
          ? r.outcome !== 'win' && r.outcome !== 'loss'
          : r.outcome === f.result)),
  );
}

export interface Participant {
  playerSlot: number;
  accountId: number | null;
  team: number;
  heroId: number;
  kills: number;
  deaths: number;
  assists: number;
  netWorth: number;
  lastHits: number;
  level: number | null;
}

export interface MatchDetail {
  /** Mon équipe d'abord, puis l'adverse ; vide si la composition est inconnue. */
  teams: Participant[][];
  /** `null` : bans inconnus pour ce match (jamais « aucun ban »). */
  bans: number[] | null;
  averageBadgeTeams: [number | null, number | null];
}

export async function loadMatchDetail(db: Db, row: MatchRow): Promise<MatchDetail> {
  const [players, bans, badges] = await Promise.all([
    db
      .select({
        playerSlot: matchPlayer.playerSlot,
        accountId: matchPlayer.accountId,
        team: matchPlayer.team,
        heroId: matchPlayer.heroId,
        kills: matchPlayer.kills,
        deaths: matchPlayer.deaths,
        assists: matchPlayer.assists,
        netWorth: matchPlayer.netWorth,
        lastHits: matchPlayer.lastHits,
        level: matchPlayer.level,
      })
      .from(matchPlayer)
      .where(eq(matchPlayer.matchId, row.matchId))
      .orderBy(desc(matchPlayer.netWorth), asc(matchPlayer.playerSlot))
      .all(),
    row.bansKnown
      ? db
          .select({ heroId: matchBan.heroId })
          .from(matchBan)
          .where(eq(matchBan.matchId, row.matchId))
          .all()
      : Promise.resolve(null),
    db
      .select({ t0: match.averageBadgeTeam0, t1: match.averageBadgeTeam1 })
      .from(match)
      .where(and(eq(match.matchId, row.matchId)))
      .get(),
  ]);
  const mine = players.filter((p) => p.team === row.team);
  const theirs = players.filter((p) => p.team !== row.team);
  return {
    teams: players.length ? [mine, theirs] : [],
    bans: bans ? bans.map((b) => b.heroId) : null,
    averageBadgeTeams: [badges?.t0 ?? null, badges?.t1 ?? null],
  };
}
