// Base synthétique partagée par les tests du Lab.
import { createDb, type Db } from '../db/client';
import { account, match, matchPlayer, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { emptyWhere, type Node, type QuerySpec, querySpec } from './spec';

export const ME = 7;
export const HAZE = 13;
export const POCKET = 50;
/**
 * Base synthétique : 10 matchs, le plus récent en premier (id 10 → 1).
 * Je joue Pocket les matchs pairs, Haze est adverse dans les matchs 1 à 6,
 * le match 9 n'a pas de composition, le match 10 est en Street Brawl.
 */
export async function seed(): Promise<Db> {
  const db = createDb(createTestDriver());
  await db.insert(account).values({ accountId: ME, addedAt: 0 });
  for (let id = 1; id <= 10; id++) {
    const hasPlayers = id !== 9;
    await db.insert(match).values({
      matchId: id,
      startTime: id * 86_400,
      durationS: (20 + id) * 60,
      matchMode: 1,
      gameMode: id === 10 ? 4 : 1,
      winningTeam: 0,
      averageBadge: 70 + (id % 3),
      hasPlayers,
      updatedAt: 0,
    });
    const hero = id % 2 === 0 ? POCKET : 1;
    await db.insert(myMatch).values({
      accountId: ME,
      matchId: id,
      startTime: id * 86_400,
      heroId: hero,
      team: 0,
      outcome: id % 3 === 0 ? 'loss' : 'win',
      outcomeSource: 'api',
      kills: id,
      deaths: id % 2,
      assists: 2,
      netWorth: 30_000,
      lastHits: 0,
      denies: 0,
    });
    if (!hasPlayers) continue;
    const enemies = id <= 6 ? [HAZE, 20, 21, 22, 23, 24] : [25, 20, 21, 22, 23, 24];
    const allies = [hero, 30, 31, 32, 33, 34];
    const players = [
      ...allies.map((h, i) => ({
        heroId: h,
        team: 0,
        playerSlot: i,
        accountId: i === 0 ? ME : null,
      })),
      ...enemies.map((h, i) => ({ heroId: h, team: 1, playerSlot: 6 + i, accountId: null })),
    ];
    await db.insert(matchPlayer).values(
      players.map((p) => ({
        matchId: id,
        ...p,
        kills: 1,
        deaths: 1,
        assists: 1,
        netWorth: 1,
        lastHits: 0,
        denies: 0,
      })),
    );
  }
  return db;
}

export const spec = (
  over: { where?: Node; groupBy?: QuerySpec['groupBy']; lastN?: number | null } = {},
): QuerySpec =>
  querySpec.parse({
    version: 1,
    population: { accountId: ME, mode: 'normal', from: null, to: null, lastN: over.lastN ?? null },
    where: over.where ?? emptyWhere(),
    groupBy: over.groupBy ?? [],
  });
