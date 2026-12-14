// Vue Meta de bout en bout : mes matchs, références de population, écarts.
import { and, eq, gte, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { Fetch } from '../api/client';
import type { Db } from '../db/client';
import { match, matchPlayer, myMatch } from '../db/schema';
import { computeExcess, type RelationResult } from '../stats/excess';
import { buildCells, type MyPairMatch, type Relation } from './cells';
import { loadPairs, monthOf, PopulationStore } from './reference';

export const DEFAULT_PERIOD_DAYS = 90;
const MAX_ROUNDS = 6;
/** Deux à la fois : à quatre, l'API répondait en 504 aux heures chargées (14/12/2026). */
const PARALLEL_DOWNLOADS = 2;

export interface MetaResult extends RelationResult {
  relation: Relation;
  /** Matchs distincts analysés. */
  matches: number;
  fallbacks: number;
  /** Matchs de la période écartés faute de composition ou de badge. */
  excluded: number;
}

/** Mes matchs de la période, vus depuis chaque autre héros (adversaire ou allié). */
async function myPairMatches(
  db: Db,
  accountId: number,
  relation: Relation,
  since: number,
): Promise<MyPairMatch[]> {
  const rows = await db
    .select({
      matchId: myMatch.matchId,
      startTime: myMatch.startTime,
      hero: myMatch.heroId,
      outcome: myMatch.outcome,
      badge: match.averageBadge,
      won: sql<number>`${match.winningTeam} = ${myMatch.team}`,
      other: matchPlayer.heroId,
    })
    .from(myMatch)
    .innerJoin(match, eq(match.matchId, myMatch.matchId))
    .innerJoin(matchPlayer, eq(matchPlayer.matchId, myMatch.matchId))
    .where(
      and(
        eq(myMatch.accountId, accountId),
        gte(myMatch.startTime, since),
        eq(match.gameMode, 1),
        eq(match.hasPlayers, true),
        isNotNull(match.averageBadge),
        or(isNull(matchPlayer.accountId), ne(matchPlayer.accountId, accountId)),
        relation === 'enemy'
          ? ne(matchPlayer.team, myMatch.team)
          : eq(matchPlayer.team, myMatch.team),
      ),
    )
    .all();
  return rows.map((r) => ({
    matchId: r.matchId,
    month: monthOf(r.startTime),
    badge: r.badge as number,
    hero: r.hero,
    other: r.other,
    won: Boolean(r.won),
    eligible: r.outcome === 'win' || r.outcome === 'loss',
  }));
}

async function countExcluded(db: Db, accountId: number, since: number): Promise<number> {
  const row = await db
    .select({ n: sql<number>`count(*)` })
    .from(myMatch)
    .innerJoin(match, eq(match.matchId, myMatch.matchId))
    .where(
      and(
        eq(myMatch.accountId, accountId),
        gte(myMatch.startTime, since),
        sql`(${match.hasPlayers} = 0 or ${match.averageBadge} is null or ${match.gameMode} != 1)`,
      ),
    )
    .get();
  return Number(row?.n ?? 0);
}

export async function computeMeta(
  db: Db,
  accountId: number,
  relation: Relation,
  options: {
    now?: number;
    fetch?: Fetch;
    sleep?: (ms: number) => Promise<void>;
    days?: number;
    /** Références chargées / à charger, pour une barre de progression. */
    onProgress?: (done: number, pending: number) => void;
  } = {},
): Promise<MetaResult> {
  const now = options.now ?? Date.now();
  const since = Math.floor(now / 1000) - (options.days ?? DEFAULT_PERIOD_DAYS) * 86_400;
  const mine = await myPairMatches(db, accountId, relation, since);
  const months = [...new Set(mine.map((m) => m.month))].sort();
  const store = new PopulationStore(relation);
  const loadOptions = {
    now,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.sleep ? { sleep: options.sleep } : {}),
  };

  // On télécharge d'abord les badges exacts, puis seulement ce que l'élargissement demande.
  let cells = buildCells(mine, months, store);
  for (let round = 0; round < MAX_ROUNDS && cells.missing.length > 0; round++) {
    const todo = cells.missing.filter(({ month, badge }) => !store.has(month, badge));
    // Quelques requêtes à la fois (0,4 à 10 s et ≈ 40 Mo lus côté serveur chacune).
    for (let i = 0; i < todo.length; i += PARALLEL_DOWNLOADS) {
      const batch = todo.slice(i, i + PARALLEL_DOWNLOADS);
      const loaded = await Promise.all(
        batch.map(({ month, badge }) => loadPairs(db, relation, month, badge, loadOptions)),
      );
      batch.forEach(({ month, badge }, j) => {
        store.add(month, badge, loaded[j] ?? []);
      });
      options.onProgress?.(store.size, store.size + todo.length - i - batch.length);
    }
    cells = buildCells(mine, months, store);
  }
  const result = computeExcess(cells.observations, cells.cells);
  return {
    ...result,
    relation,
    matches: new Set(mine.filter((m) => m.eligible).map((m) => m.matchId)).size,
    fallbacks: cells.fallbacks,
    excluded: await countExcluded(db, accountId, since),
  };
}
