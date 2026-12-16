import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { account, match, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { loadPlayerRank, rankChange, rankHistory } from './rank';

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
    const history = await rankHistory(db, 7);
    expect(history.map((p) => [p.t, p.badge, p.matchId])).toEqual([
      [100, 104, 1],
      [300, 106, 3],
    ]);
  });
});

describe('évolution du rang', () => {
  const DAY = 86_400;
  const pts = [
    { t: 0, badge: 104 },
    { t: 10 * DAY, badge: 106 },
    { t: 25 * DAY, badge: 112 },
    { t: 28 * DAY, badge: 111 },
  ];
  it('part du dernier rang connu avant la fenêtre', () => {
    // Fenêtre de 7 j : base = jour 10 (palier 10, sous-rang 6) → palier 11, sous-rang 1 : +1 cran.
    // Fenêtre de 30 j : base = jour 0 (10.4) → 11.1 : +3 crans.
    expect(rankChange(pts, 30 * DAY, 7)).toBe(1);
    expect(rankChange(pts, 30 * DAY, 30)).toBe(3);
  });
  it('null sans match classé dans la fenêtre', () => {
    expect(rankChange(pts, 60 * DAY, 7)).toBeNull();
    expect(rankChange([], 0, 7)).toBeNull();
  });
});
