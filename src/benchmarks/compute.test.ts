import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { account, match, myFinalStats, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { loadMyMatches } from '../matches/data';
import { loadBenchData, matchBenchmarks, rollingMedian, summarize } from './compute';

const NOW = Date.UTC(2026, 11, 16);
const T0 = Date.UTC(2026, 10, 10) / 1000; // novembre

const quantiles = (median: number) => {
  const steps = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
  const o: Record<string, number> = {};
  for (const [i, l] of [1, 5, 10, 25, 50, 75, 90, 95, 99].entries())
    o[`percentile${l}`] = median + (steps[i] ?? 0) * (median / 100);
  return o;
};

function api() {
  const urls: string[] = [];
  const fetch = async (url: string) => {
    urls.push(url);
    const body = [
      {
        bucket: 1,
        net_worth_per_min: quantiles(1000),
        deaths: quantiles(6),
        kills: { percentile1: null },
      },
    ];
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { fetch, urls };
}

async function seed(n: number) {
  const db = createDb(createTestDriver());
  await db.insert(account).values({ accountId: 7, addedAt: 0 });
  for (let i = 0; i < n; i++) {
    const id = i + 1;
    await db.insert(match).values({
      matchId: id,
      startTime: T0 + i * 36_000,
      durationS: 1800,
      matchMode: 1,
      gameMode: 1,
      averageBadge: 113,
      updatedAt: 0,
    });
    await db.insert(myMatch).values({
      accountId: 7,
      matchId: id,
      startTime: T0 + i * 36_000,
      heroId: 1,
      team: 0,
      outcome: 'win',
      outcomeSource: 'api',
      kills: 10,
      deaths: 3,
      assists: 10,
      netWorth: 1300 * 30, // 1 300 âmes par minute : au-dessus de la médiane de 1 000
      lastHits: 100,
      denies: 0,
    });
    await db
      .insert(myFinalStats)
      .values({ accountId: 7, matchId: id, stats: { player_damage: 30000 } });
  }
  return db;
}

describe('repères', () => {
  it('une seule référence par (mois, palier), percentiles retournés pour les morts', async () => {
    const db = await seed(12);
    const a = api();
    const data = await loadBenchData(db, 7, 0, { now: NOW, fetch: a.fetch });
    expect(a.urls).toHaveLength(1);
    expect(a.urls[0]).toContain('min_average_badge=111');
    expect(a.urls[0]).toContain('max_average_badge=116');
    expect(a.urls[0]).toContain('match_mode=ranked%2Cunranked');
    const souls = data.points.filter((p) => p.metric === 'net_worth_per_min');
    expect(souls).toHaveLength(12);
    expect(souls[0]?.pct).toBe(95); // 1 300 âmes/min = P95 exactement
    // 3 morts pour une médiane de 6 : peu de morts, donc « mieux que » élevé.
    const deaths = data.points.find((p) => p.metric === 'deaths');
    expect(deaths?.pct).toBeGreaterThan(90);
    // Statistique sans référence (valeurs nulles) : ignorée, pas inventée.
    expect(data.points.some((p) => p.metric === 'kills')).toBe(false);
    expect(data.heroes.get(1)).toBe(12);

    const again = await loadBenchData(db, 7, 0, { now: NOW, fetch: a.fetch });
    expect(again.points).toHaveLength(data.points.length);
    expect(a.urls).toHaveLength(1); // novembre est terminé : cache définitif
  });

  it('écarte les modes absents de la référence (salon privé, bots)', async () => {
    const db = await seed(4);
    await db.update(match).set({ matchMode: 2 }).where(eq(match.matchId, 1));
    await db.update(match).set({ matchMode: 3 }).where(eq(match.matchId, 2));
    const data = await loadBenchData(db, 7, 0, { now: NOW, fetch: api().fetch });
    expect(data.heroes.get(1)).toBe(2);
  });

  it('signal seulement avec assez de matchs', async () => {
    const big = summarize(
      (await loadBenchData(await seed(12), 7, 0, { now: NOW, fetch: api().fetch })).points,
      1,
    );
    expect(big.find((s) => s.metric === 'net_worth_per_min')?.signal).toBe(true);
    const small = summarize(
      (await loadBenchData(await seed(6), 7, 0, { now: NOW, fetch: api().fetch })).points,
      1,
    );
    expect(small.find((s) => s.metric === 'net_worth_per_min')?.signal).toBe(false);
  });

  it('repères d’un seul match', async () => {
    const db = await seed(2);
    const rows = await loadMyMatches(db, 7);
    const row = rows.find((r) => r.matchId === 1);
    if (!row) throw new Error('match attendu');
    const one = await matchBenchmarks(db, row, { now: NOW, fetch: api().fetch });
    expect(one?.cell).toBe('2026-11|11');
    expect(one?.points.map((p) => p.metric).sort()).toEqual(['deaths', 'net_worth_per_min']);
    const unknown = { ...row, averageBadge: null };
    expect(await matchBenchmarks(db, unknown, { now: NOW, fetch: api().fetch })).toBeNull();
  });

  it('une référence en échec rend le résultat partiel, pas vide', async () => {
    const db = await seed(4);
    await db.update(match).set({ averageBadge: 93 }).where(eq(match.matchId, 1));
    const ok = api();
    const fetch = async (url: string) =>
      url.includes('min_average_badge=91') ? new Response('', { status: 400 }) : ok.fetch(url);
    const data = await loadBenchData(db, 7, 0, { now: NOW, fetch });
    expect(data.failed).toEqual(['2026-11|9']);
    expect(new Set(data.points.map((p) => p.matchId))).toEqual(new Set([2, 3, 4]));
    // Aucune référence du tout : une erreur, jamais une liste vide.
    const down = async () => new Response('', { status: 400 });
    await expect(loadBenchData(await seed(2), 7, 0, { now: NOW, fetch: down })).rejects.toThrow(
      '400',
    );
  });

  it('médiane glissante', () => {
    expect(rollingMedian([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
  });
});
