import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import bulkSelfFixture from '../api/fixtures/bulk-self.json';
import historyFixture from '../api/fixtures/match-history.json';
import { createDb } from '../db/client';
import { ingestJob } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { getCoverage } from './coverage';
import { runBulkPlayersPass, runBulkSelfPass, runHistoryPass } from './passes';
import { ensureAccount } from './store';

const ACCOUNT = 1001;

const fetch = async (input: string) => {
  const url = new URL(input);
  const body = url.pathname.endsWith('/match-history')
    ? historyFixture
    : url.searchParams.get('only_filtered_players') === 'false'
      ? bulkPlayersFixture
      : bulkSelfFixture;
  return new Response(JSON.stringify(body));
};

describe('couverture', () => {
  it('est vide avant tout import', async () => {
    const db = createDb(createTestDriver());
    const c = await getCoverage(db, ACCOUNT);
    expect(c.matches).toBe(0);
    expect(c.firstMatchAt).toBeNull();
    expect(c.lastSyncAt).toBeNull();
  });

  it('date la dernière synchronisation par la dernière passe historique réussie', async () => {
    const db = createDb(createTestDriver());
    await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
    const job = (state: 'done' | 'failed', kind: 'history' | 'detail', updatedAt: number) => ({
      kind,
      key: `${kind}-${state}-${updatedAt}`,
      accountId: ACCOUNT,
      state,
      nextRunAt: 0,
      createdAt: 0,
      updatedAt,
    });
    await db
      .insert(ingestJob)
      .values([
        job('done', 'history', 1_700_000_000_000),
        job('failed', 'history', 1_800_000_000_000),
        job('done', 'detail', 1_900_000_000_000),
      ]);
    expect((await getCoverage(db, ACCOUNT)).lastSyncAt).toBe(1_700_000_000);
  });

  it('compte ce qui est reçu, exploitable et enrichi', async () => {
    const db = createDb(createTestDriver());
    await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
    const ctx = { db, accountId: ACCOUNT, now: () => 0, fetch };
    await runHistoryPass(ctx);
    const afterHistory = await getCoverage(db, ACCOUNT);
    expect(afterHistory.matches).toBe(5);
    expect(afterHistory.withPlayers).toBe(0);
    // Victoire ou défaite en mode normal : l'abandon pénalisé de l'extrait est exclu.
    const expected = historyFixture.filter(
      (m) => m.game_mode === 1 && m.player_match_outcome !== 3,
    ).length;
    expect(afterHistory.eligible).toBe(expected);
    expect(afterHistory.derivedOutcome).toBe(
      historyFixture.filter((m) => m.player_match_outcome === 0).length,
    );

    await runBulkPlayersPass(ctx);
    await runBulkSelfPass(ctx);
    const full = await getCoverage(db, ACCOUNT);
    expect(full.withPlayers).toBe(5);
    expect(full.withItems).toBe(5);
    expect(full.withBans).toBe(
      bulkPlayersFixture.filter((m) => (m.banned_hero_ids ?? []).length > 0).length,
    );
    expect(full.withDetail).toBe(0);
  });
});
