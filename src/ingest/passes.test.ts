import { count, eq, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import bulkSelfFixture from '../api/fixtures/bulk-self.json';
import historyFixture from '../api/fixtures/match-history.json';
import { createDb, type Db } from '../db/client';
import {
  ingestReject,
  match,
  matchBan,
  matchPlayer,
  myFinalStats,
  myItem,
  myMatch,
} from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { runBulkPlayersPass, runBulkSelfPass, runHistoryPass } from './passes';
import { ensureAccount } from './store';

const ACCOUNT = 1001; // compte suivi dans les extraits anonymisés

/** Fausse API qui sert les extraits selon la route et les paramètres. */
function fixtureFetch(overrides: { history?: unknown } = {}) {
  const calls: URL[] = [];
  const fetch = async (input: string) => {
    const url = new URL(input);
    calls.push(url);
    let body: unknown = [];
    if (url.pathname.endsWith('/match-history')) body = overrides.history ?? historyFixture;
    else if (url.pathname === '/v1/matches/metadata') {
      body =
        url.searchParams.get('only_filtered_players') === 'false'
          ? bulkPlayersFixture
          : bulkSelfFixture;
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'x-ch-read-compressed-bytes': '1000' },
    });
  };
  return { fetch, calls };
}

async function setup(overrides: { history?: unknown } = {}) {
  const db = createDb(createTestDriver());
  await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
  const api = fixtureFetch(overrides);
  const ctx = { db, accountId: ACCOUNT, now: () => 1_800_000_000_000, fetch: api.fetch };
  return { db, ctx, calls: api.calls };
}

const total = async (db: Db, table: SQLiteTable) =>
  (await db.select({ n: count() }).from(table).get())?.n ?? 0;

describe("passes 1 et 2 sur l'extrait réel", () => {
  it('passe 2 : une tranche vide (404 « No matches found ») est un succès sans match', async () => {
    const { ctx } = await setup();
    const empty = async () =>
      new Response(JSON.stringify({ status: 404, error: 'No matches found' }), { status: 404 });
    for (const pass of [runBulkPlayersPass, runBulkSelfPass]) {
      const report = await pass({ ...ctx, fetch: empty }, { minMatchId: 999_999_999 });
      expect(report).toMatchObject({ received: 0, stored: 0, full: false });
    }
  });


  it('passe 1 : un match et un résultat par entrée, avec la source du résultat', async () => {
    const { db, ctx, calls } = await setup();
    const report = await runHistoryPass(ctx);
    expect(report).toMatchObject({ received: 5, stored: 5, rejected: [], costBytes: 1000 });
    expect(calls[0]?.pathname).toBe(`/v1/players/${ACCOUNT}/match-history`);
    const rows = await db.select().from(myMatch).all();
    expect(rows).toHaveLength(5);
    const sources = rows.map((r) => `${r.outcome}/${r.outcomeSource}`).sort();
    expect(sources).toContain('penalized/api');
    expect(rows.some((r) => r.outcomeSource === 'derive')).toBe(true);
  });

  it('passe 2a : 12 joueurs par match et bans seulement quand ils sont connus', async () => {
    const { db, ctx, calls } = await setup();
    await runHistoryPass(ctx);
    const report = await runBulkPlayersPass(ctx);
    expect(report.stored).toBe(5);
    expect(report.full).toBe(false);
    const params = calls[1]?.searchParams;
    expect(params?.get('only_filtered_players')).toBe('false');
    expect(params?.get('include_player_info')).toBe('true');
    expect(await total(db, matchPlayer)).toBe(60);
    const withBans = await db.select().from(match).where(eq(match.bansKnown, true)).all();
    const banRows = await total(db, matchBan);
    expect(banRows > 0).toBe(withBans.length > 0);
    // Les badges moyens arrivent avec le lot, le reste de l'historique est conservé.
    const one = await db.select().from(match).limit(1).get();
    expect(one?.averageBadge).not.toBeUndefined();
    expect(one?.hasPlayers).toBe(true);
  });

  it("passe 2b : objets et stats finales, sans écraser le résultat de l'historique", async () => {
    const { db, ctx, calls } = await setup();
    await runHistoryPass(ctx);
    const before = await db.select().from(myMatch).orderBy(myMatch.matchId).all();
    const report = await runBulkSelfPass(ctx);
    expect(report.stored).toBe(5);
    const params = calls.at(-1)?.searchParams;
    for (const option of [
      'include_player_info',
      'include_player_items',
      'include_player_final_stats',
    ]) {
      expect(params?.get(option)).toBe('true');
    }
    expect(await total(db, myItem)).toBeGreaterThan(0);
    expect(await total(db, myFinalStats)).toBe(5);
    const after = await db.select().from(myMatch).orderBy(myMatch.matchId).all();
    expect(after).toEqual(before);
  });

  it("la passe 2b crée le match manquant si l'historique est incomplet", async () => {
    const { db, ctx } = await setup({ history: historyFixture.slice(0, 2) });
    await runHistoryPass(ctx);
    await runBulkSelfPass(ctx);
    expect(await total(db, myMatch)).toBe(5);
  });

  it('rejouer les passes donne la même base (idempotence)', async () => {
    const { db, ctx } = await setup();
    const snapshot = async () => ({
      match: await db.select().from(match).orderBy(match.matchId).all(),
      players: await total(db, matchPlayer),
      bans: await total(db, matchBan),
      mine: await db.select().from(myMatch).orderBy(myMatch.matchId).all(),
      items: await total(db, myItem),
      stats: await total(db, myFinalStats),
    });
    for (const pass of [runHistoryPass, runBulkPlayersPass, runBulkSelfPass]) await pass(ctx);
    const first = await snapshot();
    for (const pass of [runHistoryPass, runBulkPlayersPass, runBulkSelfPass]) await pass(ctx);
    expect(await snapshot()).toEqual(first);
  });

  it('un enregistrement invalide est rejeté, consigné, et les autres sont écrits', async () => {
    const broken = structuredClone(historyFixture) as Record<string, unknown>[];
    // biome-ignore lint/style/noNonNullAssertion: l'extrait contient 5 matchs
    broken[0]!.match_duration_s = 'longue';
    const { db, ctx } = await setup({ history: broken });
    const report = await runHistoryPass(ctx);
    expect(report.stored).toBe(4);
    expect(report.rejected).toHaveLength(1);
    const logged = await db.select().from(ingestReject).all();
    expect(logged).toHaveLength(1);
    expect(logged[0]?.reason).toMatch(/match_duration_s/);
  });

  it("le résultat dérivé ne concerne que l'historique sans outcome officiel", async () => {
    const { db, ctx } = await setup();
    await runHistoryPass(ctx);
    const derived = await db
      .select({ n: count() })
      .from(myMatch)
      .where(sql`${myMatch.outcomeSource} = 'derive'`)
      .get();
    const zeros = historyFixture.filter((m) => m.player_match_outcome === 0).length;
    expect(derived?.n).toBe(zeros);
  });
});

describe('volumes réels', () => {
  it('écrit un historique de 4 000 matchs sans dépasser la limite de paramètres de SQLite', async () => {
    const { db, ctx } = await setup({
      history: Array.from({ length: 4000 }, (_, i) => ({ ...historyFixture[0], match_id: i + 1 })),
    });
    const report = await runHistoryPass(ctx);
    expect(report.stored).toBe(4000);
    expect(await total(db, match)).toBe(4000);
  });
});
