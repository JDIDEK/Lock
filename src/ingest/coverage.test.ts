import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import bulkSelfFixture from '../api/fixtures/bulk-self.json';
import historyFixture from '../api/fixtures/match-history.json';
import { createDb } from '../db/client';
import { account, matchTimeline } from '../db/schema';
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

  it('lit la date de dernière synchronisation gardée sur le compte', async () => {
    const db = createDb(createTestDriver());
    await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
    await db.update(account).set({ lastSyncAt: 1_700_000_000 });
    expect((await getCoverage(db, ACCOUNT)).lastSyncAt).toBe(1_700_000_000);
  });

  it('change quand un déroulé complète un match déjà détaillé', async () => {
    const db = createDb(createTestDriver());
    await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
    await runHistoryPass({ db, accountId: ACCOUNT, now: () => 0, fetch });
    expect((await getCoverage(db, ACCOUNT)).withTimeline).toBe(0);
    const matchId = historyFixture[0]?.match_id ?? 0;
    await db.insert(matchTimeline).values({ matchId, body: '{}' });
    expect((await getCoverage(db, ACCOUNT)).withTimeline).toBe(1);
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
