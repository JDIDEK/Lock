// Écriture des lignes normalisées. Chaque appel est un lot atomique, et toute
// écriture est idempotente : rejouer le même import donne la même base.
import { and, eq, getTableColumns, inArray, type SQL, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Db } from '../db/client';
import {
  account,
  match,
  matchBan,
  matchPlayer,
  matchTimeline,
  myDeath,
  myFinalStats,
  myItem,
  myMatch,
} from '../db/schema';
import { leadAt, type Timeline } from '../timeline/timeline';
import type {
  AccountRow,
  MatchBanRow,
  MatchPlayerRow,
  MatchRow,
  MyDeathRow,
  MyFinalStatsRow,
  MyItemRow,
  MyMatchRow,
} from './normalize';

/** Marge sous la limite de 32 766 paramètres par requête de SQLite. */
const MAX_PARAMS = 30_000;

type Item = BatchItem<'sqlite'>;

/** `set` d'un upsert : les colonnes données prennent la valeur proposée (`excluded`). */
function excluded<T extends SQLiteTable>(table: T, keys: readonly (keyof T['_']['columns'])[]) {
  const columns = getTableColumns(table) as Record<string, { name: string }>;
  const set: Record<string, SQL> = {};
  for (const key of keys) {
    const column = columns[key as string];
    if (column) set[key as string] = sql.raw(`excluded."${column.name}"`);
  }
  return set;
}

/**
 * Découpe des insertions multi-lignes pour rester sous la limite de paramètres.
 * Drizzle lie une valeur par colonne de la table, même absente de la ligne
 * (valeurs par défaut) : la largeur est donc celle de la table.
 */
function chunks<T extends object>(rows: T[], table?: SQLiteTable): T[][] {
  if (rows.length === 0) return [];
  const width = table ? Object.keys(getTableColumns(table)).length : 1;
  const size = Math.max(1, Math.floor(MAX_PARAMS / width));
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

async function runBatch(db: Db, items: Item[]): Promise<void> {
  if (items.length === 0) return;
  await db.batch(items as [Item, ...Item[]]);
}

const HISTORY_MATCH_FIELDS = [
  'startTime',
  'durationS',
  'matchMode',
  'gameMode',
  'winningTeam',
  'lowPriPool',
  'updatedAt',
] as const;
const BULK_MATCH_FIELDS = [
  'startTime',
  'durationS',
  'matchMode',
  'gameMode',
  'winningTeam',
  'averageBadge',
  'averageBadgeTeam0',
  'averageBadgeTeam1',
  'notScored',
  'updatedAt',
] as const;
const MY_MATCH_FIELDS = Object.keys(getTableColumns(myMatch)).filter(
  (k) => k !== 'accountId' && k !== 'matchId',
) as (keyof typeof myMatch._.columns)[];

export async function ensureAccount(db: Db, row: AccountRow): Promise<void> {
  await db.insert(account).values(row).onConflictDoNothing();
}

/** Passe 1. L'historique fait foi pour `my_match` (badge, delta de rang). */
export async function storeHistory(
  db: Db,
  rows: { match: MatchRow; myMatch: MyMatchRow }[],
): Promise<void> {
  const items: Item[] = [];
  for (const part of chunks(
    rows.map((r) => r.match),
    match,
  )) {
    items.push(
      db
        .insert(match)
        .values(part)
        .onConflictDoUpdate({ target: match.matchId, set: excluded(match, HISTORY_MATCH_FIELDS) }),
    );
  }
  for (const part of chunks(
    rows.map((r) => r.myMatch),
    myMatch,
  )) {
    items.push(
      db
        .insert(myMatch)
        .values(part)
        .onConflictDoUpdate({
          target: [myMatch.accountId, myMatch.matchId],
          set: excluded(myMatch, MY_MATCH_FIELDS),
        }),
    );
  }
  await runBatch(db, items);
}

/** Passe 2a. Les joueurs et les bans d'un match sont remplacés en bloc. */
export async function storeBulkPlayers(
  db: Db,
  rows: { match: MatchRow; players: MatchPlayerRow[]; bans: MatchBanRow[] }[],
): Promise<void> {
  if (rows.length === 0) return;
  const ids = rows.map((r) => r.match.matchId);
  const items: Item[] = [];
  for (const part of chunks(
    rows.map((r) => r.match),
    match,
  )) {
    items.push(
      db
        .insert(match)
        .values(part)
        .onConflictDoUpdate({
          target: match.matchId,
          set: excluded(match, [...BULK_MATCH_FIELDS, 'bansKnown', 'hasPlayers']),
        }),
    );
  }
  for (const part of chunks(ids.map((id) => ({ id })))) {
    const partIds = part.map((p) => p.id);
    items.push(db.delete(matchPlayer).where(inArray(matchPlayer.matchId, partIds)));
    items.push(db.delete(matchBan).where(inArray(matchBan.matchId, partIds)));
  }
  for (const part of chunks(
    rows.flatMap((r) => r.players),
    matchPlayer,
  )) {
    items.push(db.insert(matchPlayer).values(part));
  }
  for (const part of chunks(
    rows.flatMap((r) => r.bans),
    matchBan,
  )) {
    items.push(db.insert(matchBan).values(part));
  }
  await runBatch(db, items);
}

/**
 * Passe 2b. `my_match` n'est créé que s'il manque (historique incomplet) :
 * quand il existe, l'historique reste la source de référence.
 */
export async function storeBulkSelf(
  db: Db,
  accountId: number,
  rows: {
    match: MatchRow;
    myMatch: MyMatchRow;
    items: MyItemRow[];
    finalStats: MyFinalStatsRow | null;
  }[],
): Promise<void> {
  if (rows.length === 0) return;
  const items: Item[] = [];
  for (const part of chunks(
    rows.map((r) => r.match),
    match,
  )) {
    items.push(
      db
        .insert(match)
        .values(part)
        .onConflictDoUpdate({ target: match.matchId, set: excluded(match, BULK_MATCH_FIELDS) }),
    );
  }
  for (const part of chunks(
    rows.map((r) => r.myMatch),
    myMatch,
  )) {
    items.push(db.insert(myMatch).values(part).onConflictDoNothing());
  }
  for (const part of chunks(rows.map((r) => ({ id: r.match.matchId })))) {
    items.push(
      db.delete(myItem).where(
        sql`${myItem.accountId} = ${accountId} and ${inArray(
          myItem.matchId,
          part.map((p) => p.id),
        )}`,
      ),
    );
  }
  for (const part of chunks(
    rows.flatMap((r) => r.items),
    myItem,
  )) {
    items.push(db.insert(myItem).values(part));
  }
  const stats = rows.flatMap((r) => (r.finalStats ? [r.finalStats] : []));
  for (const part of chunks(stats, myFinalStats)) {
    items.push(
      db
        .insert(myFinalStats)
        .values(part)
        .onConflictDoUpdate({
          target: [myFinalStats.accountId, myFinalStats.matchId],
          set: excluded(myFinalStats, ['stats']),
        }),
    );
  }
  await runBatch(db, items);
}

export const timelineRow = (
  matchId: number,
  timeline: Timeline,
): typeof matchTimeline.$inferInsert => ({
  matchId,
  body: JSON.stringify(timeline),
  lead540: leadAt(timeline, 540),
  lead900: leadAt(timeline, 900),
  lead1200: leadAt(timeline, 1200),
});

/** Passe 3 : un match, une transaction (morts remplacées, détail marqué présent). */
export async function storeDetail(
  db: Db,
  accountId: number,
  matchId: number,
  deaths: MyDeathRow[],
  timeline: Timeline | null = null,
): Promise<void> {
  const items: Item[] = [
    db.delete(myDeath).where(and(eq(myDeath.accountId, accountId), eq(myDeath.matchId, matchId))),
  ];
  for (const part of chunks(deaths, myDeath)) items.push(db.insert(myDeath).values(part));
  if (timeline) {
    const row = timelineRow(matchId, timeline);
    items.push(
      db
        .insert(matchTimeline)
        .values(row)
        .onConflictDoUpdate({ target: matchTimeline.matchId, set: row }),
    );
  }
  items.push(db.update(match).set({ hasDetail: true }).where(eq(match.matchId, matchId)));
  await runBatch(db, items);
}
