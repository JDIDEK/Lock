import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { account, match, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { loadPlayerRank, rankHistory } from './rank';

const NOW = Date.UTC(2026, 11, 16, 12);

function api(body: unknown, status = 200) {
  let calls = 0;
  const fetch = async () => {
    calls++;
    if (status === 0) throw new TypeError('hors ligne');
    return new Response(JSON.stringify(body), { status });
  };
  return { fetch, calls: () => calls };
}

async function seed() {
  const db = createDb(createTestDriver());
  await db.insert(account).values({ accountId: 7, addedAt: 0 });
  const rows = [
    { id: 1, t: 100, badge: 104 },
    { id: 2, t: 200, badge: null },
    { id: 3, t: 300, badge: 106 },
    { id: 4, t: 400, badge: 0 },
  ];
  for (const r of rows) {
    await db.insert(match).values({
      matchId: r.id,
      startTime: r.t,
      durationS: 1800,
      matchMode: 1,
      gameMode: 1,
      updatedAt: 0,
    });
    await db.insert(myMatch).values({
      accountId: 7,
      matchId: r.id,
      startTime: r.t,
      heroId: 1,
      team: 0,
      outcome: 'win',
      outcomeSource: 'api',
      badge: r.badge,
      kills: 0,
      deaths: 0,
      assists: 0,
      netWorth: 0,
      lastHits: 0,
      denies: 0,
    });
  }
  return db;
}

describe('rang réel', () => {
  it("vient de l'API puis du cache pendant une heure", async () => {
    const db = await seed();
    const a = api({
      badge: 116,
      rank: 11,
      subrank: 6,
      last_match: { match_id: 9, start_time: 500 },
    });
    expect(await loadPlayerRank(db, 7, { now: NOW, fetch: a.fetch })).toEqual({
      badge: 116,
      at: 500,
      source: 'api',
    });
    await loadPlayerRank(db, 7, { now: NOW + 30 * 60_000, fetch: a.fetch });
    expect(a.calls()).toBe(1);
    await loadPlayerRank(db, 7, { now: NOW + 2 * 3_600_000, fetch: a.fetch });
    expect(a.calls()).toBe(2);
  });

  it('hors ligne sans cache : dernier rang affiché dans un match importé', async () => {
    const db = await seed();
    const rank = await loadPlayerRank(db, 7, { now: NOW, fetch: api(null, 0).fetch });
    expect(rank).toEqual({ badge: 106, at: 300, source: 'local' });
  });

  it('hors ligne avec un cache ancien : le cache', async () => {
    const db = await seed();
    await loadPlayerRank(db, 7, { now: NOW, fetch: api({ badge: 111, last_match: null }).fetch });
    const rank = await loadPlayerRank(db, 7, { now: NOW + 86_400_000, fetch: api(null, 0).fetch });
    expect(rank).toEqual({ badge: 111, at: null, source: 'api' });
  });

  it('historique : matchs classés seulement, dans l’ordre', async () => {
    const db = await seed();
    expect(await rankHistory(db, 7)).toEqual([
      { t: 100, badge: 104 },
      { t: 300, badge: 106 },
    ]);
  });
});
