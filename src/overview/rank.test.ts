import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { account, match, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { loadMyMatches } from '../matches/data';
import {
  badgeAt,
  divisionProgress,
  loadPlayerRank,
  pointsAt,
  pointsChange,
  type RankedInterval,
  type RankPoint,
  rankChange,
  rankHistory,
  rankPoints,
} from './rank';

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
      last_match: {
        match_id: 9,
        start_time: 500,
        player_rank_final_flat_progress: 86_725,
        rank_interval: 2,
      },
    });
    expect(await loadPlayerRank(db, 7, { now: NOW, fetch: a.fetch })).toEqual({
      badge: 116,
      at: 500,
      source: 'api',
      anchor: { matchId: 9, points: 86_725, interval: 2 },
    });
    await loadPlayerRank(db, 7, { now: NOW + 30 * 60_000, fetch: a.fetch });
    expect(a.calls()).toBe(1);
    await loadPlayerRank(db, 7, { now: NOW + 2 * 3_600_000, fetch: a.fetch });
    expect(a.calls()).toBe(2);
  });

  it('hors ligne sans cache : dernier rang affiché dans un match importé', async () => {
    const db = await seed();
    const rank = await loadPlayerRank(db, 7, { now: NOW, fetch: api(null, 0).fetch });
    expect(rank).toEqual({ badge: 106, at: 300, source: 'local', anchor: null });
  });

  it('hors ligne avec un cache ancien : le cache', async () => {
    const db = await seed();
    await loadPlayerRank(db, 7, { now: NOW, fetch: api({ badge: 111, last_match: null }).fetch });
    const rank = await loadPlayerRank(db, 7, { now: NOW + 86_400_000, fetch: api(null, 0).fetch });
    expect(rank).toEqual({ badge: 111, at: null, source: 'api', anchor: null });
  });

  it('historique : matchs classés seulement, dans l’ordre', async () => {
    const db = await seed();
    const history = rankHistory(await loadMyMatches(db, 7));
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

describe('points de rang (docs/12)', () => {
  const XP = [1000, 1000, 1000, 1000, 1000, 1500];
  const season: RankedInterval = { interval: 2, start: 1000, end: 9000, subRankXp: XP };
  const p = (matchId: number, t: number, badge: number, delta: number | null): RankPoint => ({
    matchId,
    t,
    badge,
    delta,
  });

  it('grille de la saison : début de chaque sous-rang', () => {
    expect(pointsAt(1, 1, XP)).toBe(0);
    expect(pointsAt(10, 3, XP)).toBe(60_500);
    expect(pointsAt(11, 1, XP)).toBe(65_000);
    expect(badgeAt(61_075, XP)).toBe(103);
    expect(badgeAt(64_999, XP)).toBe(106);
    expect(badgeAt(80_000, XP)).toBe(111);
  });

  it('points dans la division, comme en jeu', () => {
    expect(divisionProgress(61_075, XP)).toEqual({ badge: 103, into: 575, size: 1000 });
    expect(divisionProgress(64_725, XP)).toEqual({ badge: 106, into: 1225, size: 1500 });
    // Eternus : depuis le début du palier, sans taille de sous-rang.
    expect(divisionProgress(86_725, XP)).toEqual({ badge: 111, into: 21_725, size: null });
  });

  // Saison 2 du compte public 743387086 : 61 425 → … → ancre 62 285 (docs/12 §2).
  const history = [
    p(1, 500, 98, 350), // saison précédente : hors courbe
    p(2, 1100, 104, 350), // 61 775
    p(3, 1200, 103, -350), // 61 425
    p(4, 1300, 104, 420), // 61 845
    p(5, 1400, 104, 440), // 62 285 : ancre
  ];

  it("remonte depuis l'ancre, sur l'intervalle en cours seulement", () => {
    const r = rankPoints(history, { matchId: 5, points: 62_285, interval: 2 }, [season]);
    expect(r?.points.map((x) => [x.matchId, x.points])).toEqual([
      [2, 61_775],
      [3, 61_425],
      [4, 61_845],
      [5, 62_285],
    ]);
  });

  it('prolonge vers les matchs importés après l’ancre', () => {
    const more = [...history, p(6, 1500, 104, -350)];
    const r = rankPoints(more, { matchId: 5, points: 62_285, interval: 2 }, [season]);
    expect(r?.points.at(-1)?.points).toBe(61_935);
  });

  it('rien sans ancre, sans saison connue ou si l’ancre n’est pas importée', () => {
    expect(rankPoints(history, null, [season])).toBeNull();
    expect(rankPoints(history, { matchId: 5, points: 62_285, interval: 3 }, [season])).toBeNull();
    expect(rankPoints(history, { matchId: 99, points: 62_285, interval: 2 }, [season])).toBeNull();
  });

  it('rien si les points contredisent le rang affiché (match manquant)', () => {
    // 2 000 points de trop : le rang reconstruit est à deux sous-rangs du rang affiché.
    expect(rankPoints(history, { matchId: 5, points: 64_285, interval: 2 }, [season])).toBeNull();
  });

  it('sous Eternus, seul le palier est contrôlé', () => {
    const top = [p(1, 1100, 111, 350), p(2, 1200, 115, 350)];
    const r = rankPoints(top, { matchId: 2, points: 70_000, interval: 2 }, [season]);
    expect(r?.points.map((x) => x.points)).toEqual([69_650, 70_000]);
  });

  it('évolution sur une fenêtre : somme exacte des gains et pertes', () => {
    const DAY = 86_400;
    const pts = [p(1, DAY, 104, 350), p(2, 25 * DAY, 104, -350), p(3, 28 * DAY, 104, 420)];
    expect(pointsChange(pts, 30 * DAY, 7)).toBe(70);
    expect(pointsChange(pts, 30 * DAY, 30)).toBe(420);
    expect(pointsChange(pts, 60 * DAY, 7)).toBeNull();
  });
});
