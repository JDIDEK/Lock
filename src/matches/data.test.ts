import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import bulkSelfFixture from '../api/fixtures/bulk-self.json';
import historyFixture from '../api/fixtures/match-history.json';
import { createDb } from '../db/client';
import { match, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { runBulkPlayersPass, runBulkSelfPass, runHistoryPass } from '../ingest/passes';
import { ensureAccount } from '../ingest/store';
import {
  DEFAULT_FILTERS,
  filterMatches,
  loadLineups,
  loadMatchDetail,
  loadMyMatches,
  type MatchFilters,
} from './data';
import { testRow } from './test-row';

const ACCOUNT = 1001;

async function setup({ players }: { players: boolean }) {
  const db = createDb(createTestDriver());
  await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
  const fetch = async (input: string) => {
    const url = new URL(input);
    let body: unknown = [];
    if (url.pathname.endsWith('/match-history')) body = historyFixture;
    else if (url.pathname === '/v1/matches/metadata')
      body =
        url.searchParams.get('only_filtered_players') === 'false'
          ? bulkPlayersFixture
          : bulkSelfFixture;
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const ctx = { db, accountId: ACCOUNT, now: () => 1_800_000_000_000, fetch };
  await runHistoryPass(ctx);
  if (players) {
    await runBulkPlayersPass(ctx);
    await runBulkSelfPass(ctx);
  }
  return db;
}

describe('vue Matchs : données', () => {
  it('historique seul : matchs listés, rien d’inventé sur la composition', async () => {
    const db = await setup({ players: false });
    const rows = await loadMyMatches(db, ACCOUNT);
    expect(rows).toHaveLength(historyFixture.length);
    expect(rows.every((r) => !r.hasPlayers && !r.hasItems && !r.bansKnown)).toBe(true);
    // Du plus récent au plus ancien.
    const times = rows.map((r) => r.startTime);
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const detail = await loadMatchDetail(db, rows[0] as (typeof rows)[0]);
    expect(detail.teams).toEqual([]);
    expect(detail.bans).toBeNull();
  });

  it('au-delà d’une page : chaque match une fois, même à la même seconde', async () => {
    const db = createDb(createTestDriver());
    await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
    const ids = Array.from({ length: 4100 }, (_, i) => i + 1);
    for (let i = 0; i < ids.length; i += 500) {
      const slice = ids.slice(i, i + 500);
      // 30 matchs par instant : les limites de page tombent au milieu d'une égalité.
      const at = (id: number) => Math.floor(id / 30);
      await db.insert(match).values(
        slice.map((matchId) => ({
          matchId,
          startTime: at(matchId),
          durationS: 1800,
          matchMode: 1,
          gameMode: 1,
          updatedAt: 0,
        })),
      );
      await db.insert(myMatch).values(
        slice.map((matchId) => ({
          accountId: ACCOUNT,
          matchId,
          startTime: at(matchId),
          heroId: 1,
          team: 0,
          outcome: 'win' as const,
          outcomeSource: 'api' as const,
          kills: 0,
          deaths: 0,
          assists: 0,
          netWorth: 0,
          lastHits: 0,
          denies: 0,
        })),
      );
    }
    const rows = await loadMyMatches(db, ACCOUNT);
    expect(rows.map((r) => r.matchId)).toEqual([...ids].reverse());
  });

  it('composition connue : mon équipe d’abord, 6 contre 6, moi inclus, objets chargés', async () => {
    const db = await setup({ players: true });
    const rows = await loadMyMatches(db, ACCOUNT);
    const full = rows.find((r) => r.hasPlayers && r.gameMode === 1);
    expect(full).toBeDefined();
    if (!full) return;
    expect(full.hasItems).toBe(true);
    const lineup = (await loadLineups(db, ACCOUNT)).get(full.matchId);
    expect(lineup?.allies).toHaveLength(5);
    expect(lineup?.enemies).toHaveLength(6);
    const detail = await loadMatchDetail(db, full);
    expect(detail.teams.map((t) => t.length)).toEqual([6, 6]);
    expect(detail.teams[0]?.some((p) => p.accountId === ACCOUNT)).toBe(true);
    expect(detail.teams[0]?.every((p) => p.team === full.team)).toBe(true);
    expect(detail.items.length).toBeGreaterThan(0);
    expect(Array.isArray(detail.deaths)).toBe(true);
  });

  it('filtres : héros, résultat, mode', async () => {
    const db = await setup({ players: false });
    const rows = await loadMyMatches(db, ACCOUNT);
    const hero = rows[0]?.heroId ?? 0;
    const byHero = filterMatches(rows, { ...DEFAULT_FILTERS, mode: 'all', hero });
    expect(byHero.every((r) => r.heroId === hero)).toBe(true);
    const wins = filterMatches(rows, { ...DEFAULT_FILTERS, mode: 'all', result: 'win' });
    const losses = filterMatches(rows, { ...DEFAULT_FILTERS, mode: 'all', result: 'loss' });
    const other = filterMatches(rows, { ...DEFAULT_FILTERS, mode: 'all', result: 'other' });
    expect(wins.length + losses.length + other.length).toBe(rows.length);
    expect(other.some((r) => r.outcome === 'penalized')).toBe(true);
    expect(filterMatches(rows, DEFAULT_FILTERS).every((r) => r.gameMode === 1)).toBe(true);
  });

  it('filtres avancés : allié, adversaire, durée, avance ; l’inconnu n’est jamais retenu', () => {
    const rows = [
      testRow({ matchId: 1, durationS: 1499 }),
      testRow({
        matchId: 2,
        durationS: 1500,
        leads: { at540: 900, at900: null, at1200: null },
      }),
      testRow({
        matchId: 3,
        durationS: 2100,
        leads: { at540: -1, at900: null, at1200: null },
      }),
    ];
    // Composition du match 3 jamais importée : ni alliés ni adversaires.
    const lineups = new Map([
      [1, { allies: [2], enemies: [3] }],
      [2, { allies: [3], enemies: [2] }],
    ]);
    const ids = (f: Partial<MatchFilters>) =>
      filterMatches(rows, { ...DEFAULT_FILTERS, ...f }, lineups).map((r) => r.matchId);
    expect(ids({ ally: 2 })).toEqual([1]);
    expect(ids({ enemy: 2 })).toEqual([2]);
    expect(ids({ duration: 'short' })).toEqual([1]);
    expect(ids({ duration: 'medium' })).toEqual([2]);
    expect(ids({ duration: 'long' })).toEqual([3]);
    expect(ids({ lead: 'ahead' })).toEqual([2]);
    expect(ids({ lead: 'behind' })).toEqual([3]);
  });
});
