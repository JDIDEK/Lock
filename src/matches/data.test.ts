import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import bulkSelfFixture from '../api/fixtures/bulk-self.json';
import historyFixture from '../api/fixtures/match-history.json';
import { createDb } from '../db/client';
import { createTestDriver } from '../db/test-driver';
import { runBulkPlayersPass, runBulkSelfPass, runHistoryPass } from '../ingest/passes';
import { ensureAccount } from '../ingest/store';
import { DEFAULT_FILTERS, filterMatches, loadMatchDetail, loadMyMatches } from './data';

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

  it('composition connue : mon équipe d’abord, 6 contre 6, moi inclus, objets chargés', async () => {
    const db = await setup({ players: true });
    const rows = await loadMyMatches(db, ACCOUNT);
    const full = rows.find((r) => r.hasPlayers && r.gameMode === 1);
    expect(full).toBeDefined();
    if (!full) return;
    expect(full.hasItems).toBe(true);
    expect(full.allies).toHaveLength(5);
    expect(full.enemies).toHaveLength(6);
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
});
