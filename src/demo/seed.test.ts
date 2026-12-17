import { describe, expect, it } from 'vitest';
import { loadBenchData, summarize } from '../benchmarks/compute';
import { createDb } from '../db/client';
import { createTestDriver } from '../db/test-driver';
import { forgetAccount } from '../ingest/forget';
import { loadMatchDetail, loadMyMatches } from '../matches/data';
import { computeMeta } from '../meta/compute';
import { loadPlayerRank, loadRankedSeasons, rankHistory, rankPoints } from '../overview/rank';
import { DEMO_ACCOUNT_ID, seedDemoAccount } from './seed';

describe('mode démo', () => {
  it('alimente toutes les vues sans aucun appel réseau et se nettoie proprement', async () => {
    const db = createDb(createTestDriver());
    const now = Date.UTC(2026, 11, 17, 14, 0, 0);
    await seedDemoAccount(db, now);

    const matches = await loadMyMatches(db, DEMO_ACCOUNT_ID);
    expect(matches.length).toBeGreaterThan(50);
    const first = matches[0];
    expect(first).toBeDefined();
    if (!first) return;
    expect(first.allies).toHaveLength(5);
    expect(first.enemies).toHaveLength(6);

    const detail = await loadMatchDetail(db, first);
    expect(detail.teams.map((t) => t.length)).toEqual([6, 6]);
    expect(detail.items.length).toBeGreaterThan(0);

    // Points de rang reconstruits sur la saison en cours.
    const [rank, history, seasons] = await Promise.all([
      loadPlayerRank(db, DEMO_ACCOUNT_ID, { now }),
      rankHistory(db, DEMO_ACCOUNT_ID),
      loadRankedSeasons(db, { now }),
    ]);
    expect(rank?.anchor).not.toBeNull();
    const season = rankPoints(history, rank?.anchor ?? null, seasons);
    expect(season?.points.length).toBeGreaterThan(10);

    // Repères et Meta lisent les références depuis le cache local sans fetch.
    const since = Math.floor(now / 1000) - 90 * 86_400;
    const bench = await loadBenchData(db, DEMO_ACCOUNT_ID, since, { now });
    expect(summarize(bench.points, null).length).toBe(10);

    const meta = await computeMeta(db, DEMO_ACCOUNT_ID, 'enemy', { now, since });
    expect(meta.groups.length).toBeGreaterThan(5);

    // Sortie de la démo : effacement propre.
    await forgetAccount(db, DEMO_ACCOUNT_ID);
    expect(await loadMyMatches(db, DEMO_ACCOUNT_ID)).toEqual([]);
  });
});
