import { afterEach, describe, expect, it } from 'vitest';
import { buildCoach } from '../analysis/coach';
import { compareDimensions, scoreMatches, splitWindows } from '../analysis/progression';
import { setDemoScope } from '../api/scope';
import { loadBenchData } from '../benchmarks/compute';
import { createDb, type Db } from '../db/client';
import { matchPlayer, refCache } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { forgetAccount } from '../ingest/forget';
import { listSaved } from '../lab/saved';
import { loadLineups, loadMatchDetail, loadMyMatches } from '../matches/data';
import { computeMeta } from '../meta/compute';
import { badgeLabel, loadHeroes, loadRanks } from '../meta/heroes';
import { loadPlayerProfile } from '../overview/profile';
import { loadPlayerRank, loadRankedSeasons, rankHistory, rankPoints } from '../overview/rank';
import { parseTimeline } from '../timeline/timeline';
import { DEMO_ACCOUNT_ID, seedDemoAccount } from './seed';

const NOW = Date.UTC(2026, 11, 17, 14);
const nowSec = NOW / 1000;

async function demo(): Promise<Db> {
  const db = createDb(createTestDriver());
  await seedDemoAccount(db, NOW);
  // Comme dans l'application : sans `fetch` fourni, toute requête échoue.
  setDemoScope(true);
  return db;
}

describe('mode démo', () => {
  afterEach(() => setDemoScope(false));

  it('alimente toutes les vues sans une seule requête', async () => {
    const db = await demo();
    const matches = await loadMyMatches(db, DEMO_ACCOUNT_ID);
    expect(matches).toHaveLength(240);
    const first = matches[0];
    if (!first) throw new Error('match attendu');
    const lineup = (await loadLineups(db, DEMO_ACCOUNT_ID)).get(first.matchId);
    expect([lineup?.allies.length, lineup?.enemies.length]).toEqual([5, 6]);
    expect(first.leads.at900).not.toBeNull();
    const detail = await loadMatchDetail(db, first);
    expect(detail.teams.map((t) => t.length)).toEqual([6, 6]);
    expect(detail.items.length).toBeGreaterThan(3);

    const history = rankHistory(matches);
    const [rank, seasons, ranks, heroes] = await Promise.all([
      loadPlayerRank(db, DEMO_ACCOUNT_ID, { now: NOW }),
      loadRankedSeasons(db, { now: NOW }),
      loadRanks(db, { now: NOW }),
      loadHeroes(db, { now: NOW }),
    ]);
    expect(rankPoints(history, rank?.anchor ?? null, seasons)?.points.length).toBeGreaterThan(100);
    expect(badgeLabel(rank?.badge ?? 0, ranks)).toMatch(/^(Emissary|Oracle|Phantom|Ascendant) \d$/);
    expect(heroes.get(13)?.name).toBe('Haze');
    expect(await loadPlayerProfile(db, DEMO_ACCOUNT_ID, { now: NOW })).toBeNull();
    // Un mois plus tard, toujours hors ligne : les mêmes données, sans erreur.
    const later = { now: NOW + 30 * 86_400_000, sleep: async () => {} };
    expect((await loadHeroes(db, later)).size).toBe(42);
    const bench = await loadBenchData(db, DEMO_ACCOUNT_ID, nowSec - 60 * 86_400, later);
    expect(bench.failed).toEqual([]);
  });

  it('raconte une histoire que les analyses retrouvent', async () => {
    const db = await demo();
    const since = nowSec - 90 * 86_400;
    const bench = await loadBenchData(db, DEMO_ACCOUNT_ID, since, { now: NOW });
    const scored = scoreMatches(bench.points);
    const { before, after } = splitWindows(scored, { kind: 'last', n: 30 }, nowSec);
    const trends = compareDimensions(before, after);
    expect(trends.find((t) => t.dimension === 'mechanics')?.verdict).toBe('up');
    const coach = buildCoach({ points: bench.points, trends });
    expect(coach.priorities.some((f) => f.kind === 'metric' && f.metric === 'deaths')).toBe(true);
    expect(coach.strengths.some((f) => f.dimension === 'economy')).toBe(true);
    const meta = await computeMeta(db, DEMO_ACCOUNT_ID, 'enemy', { now: NOW, since });
    const abrams = meta.groups.find((g) => g.group === 6);
    expect(abrams?.signal).toBe(true);
    expect(abrams?.excess).toBeGreaterThan(10);
  });

  it('kills, morts et avances sont cohérents entre les équipes', async () => {
    const db = await demo();
    const players = await db.select().from(matchPlayer).all();
    const byTeam = new Map<string, { kills: number; deaths: number }>();
    for (const p of players) {
      const key = `${p.matchId}|${p.team}`;
      const t = byTeam.get(key) ?? { kills: 0, deaths: 0 };
      byTeam.set(key, { kills: t.kills + p.kills, deaths: t.deaths + p.deaths });
    }
    expect(byTeam.size).toBe(480);
    for (const [key, t] of byTeam) {
      const [match, team] = key.split('|');
      expect(t.kills).toBe(byTeam.get(`${match}|${1 - Number(team)}`)?.deaths);
    }
    const body = await db.all<[string]>('select body from match_timeline limit 1');
    expect(parseTimeline(body[0]?.[0] ?? '').players).toHaveLength(12);
  });

  it('ne touche pas aux références d’un vrai profil, et part sans laisser de trace', async () => {
    const db = createDb(createTestDriver());
    const real = { route: '/v1/assets/heroes', params: '{}', fetchedAt: 1, body: '[]' };
    await db.insert(refCache).values(real);
    await seedDemoAccount(db, NOW);
    const rows = await db.select().from(refCache).all();
    expect(rows.filter((r) => !r.params.includes('"demo":true'))).toEqual([real]);
    expect(await listSaved(db, DEMO_ACCOUNT_ID)).toHaveLength(2);
    await forgetAccount(db, DEMO_ACCOUNT_ID);
    expect(await loadMyMatches(db, DEMO_ACCOUNT_ID)).toEqual([]);
    expect(await db.select().from(refCache).all()).toEqual([real]);
  });
});
