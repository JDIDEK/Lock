import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { createTestDriver } from '../db/test-driver';
import { testRow } from '../matches/test-row';
import { itemUsage, overlookedItems, type Purchase, phaseOf } from './compute';
import { type ItemPopulation, loadItemPopulation } from './reference';

const NOW = Date.UTC(2026, 11, 20);
const buy = (matchId: number, itemId: number, at = 600): Purchase => ({
  matchId,
  itemId,
  at,
  netWorth: null,
  soldAt: null,
});
const rows = Array.from({ length: 40 }, (_, i) =>
  testRow({ matchId: i + 1, outcome: i < 20 ? 'win' : 'loss' }),
);
const population: ItemPopulation = {
  matches: 10_000,
  items: { 1: [8000, 4000, 500], 2: [2000, 400, 1500], 3: [7000, 3500, 900], 4: [50, 25, 900] },
};
const session = (id: number) => Math.floor(id / 3);

describe('objets', () => {
  it('compte la part, l’instant et les résultats, sur les seuls matchs dont les objets sont connus', () => {
    const list = [...rows, testRow({ matchId: 99, hasItems: false })];
    const usage = itemUsage(
      list,
      [...rows.map((r) => buy(r.matchId, 1, 400)), buy(99, 1), buy(1000, 1)],
      population,
      session,
    );
    expect(usage).toHaveLength(1);
    const u = usage[0];
    expect([u?.n, u?.total, u?.wins, u?.losses]).toEqual([40, 40, 20, 20]);
    expect(u?.populationShare).toBe(0.8);
    expect(u?.timing?.mean).toBe(400);
    expect(u?.populationTiming).toBe(500);
  });

  it('compare aux autres acheteurs, pas à mes matchs sans l’objet', () => {
    // Objet 2 : acheté dans des matchs déjà gagnés. Les autres joueurs en gagnent 80 % aussi.
    const usage = itemUsage(
      rows,
      [
        ...rows.map((r) => buy(r.matchId, 1)),
        ...rows.slice(0, 16).map((r) => buy(r.matchId, 2)),
        ...rows.slice(20, 24).map((r) => buy(r.matchId, 2)),
      ],
      population,
      session,
    );
    const late = usage.find((u) => u.itemId === 2);
    expect([late?.wins, late?.losses]).toEqual([16, 4]);
    // 80 % de victoires, comme les autres : aucun écart, donc aucun « bon objet » annoncé.
    expect(Math.abs(late?.excess?.excess ?? 99)).toBeLessThan(2);
    expect(late?.excess?.signal).toBe(false);
  });

  it('se passe de référence, ou d’une référence trop mince, sans rien inventer', () => {
    const alone = itemUsage(rows, [buy(1, 1)], null, session)[0];
    expect([alone?.populationShare, alone?.populationTiming, alone?.excess]).toEqual([
      null,
      null,
      null,
    ]);
    expect(alone?.timing).toBeNull();
    const thin = itemUsage(rows, [buy(1, 4), buy(9, 4)], population, session)[0];
    expect(thin?.excess).toBeNull();
  });

  it('liste les objets courants que je n’achète presque jamais', () => {
    const usage = itemUsage(
      rows,
      [...rows.map((r) => buy(r.matchId, 1)), buy(1, 3)],
      population,
      session,
    );
    expect(overlookedItems(usage, population, 40).map((i) => i.itemId)).toEqual([3]);
    expect(overlookedItems(usage, population, 5)).toEqual([]);
  });

  it('range l’achat dans une phase', () => {
    expect([300, 540, 1200].map(phaseOf)).toEqual(['early', 'mid', 'late']);
  });
});

describe('référence des objets', () => {
  it('garde la réponse un jour, puis la dernière connue si l’API tombe', async () => {
    const db = createDb(createTestDriver());
    let calls = 0;
    const fetch = async (url: string) => {
      calls++;
      expect(url).toContain('min_average_badge=101');
      expect(url).toContain('max_average_badge=116');
      return new Response(
        JSON.stringify(
          url.includes('item-stats')
            ? [{ item_id: 1, wins: 6, losses: 4, matches: 10, avg_buy_time_s: 99.6 }]
            : [{ hero_id: 17, matches: 20 }],
        ),
      );
    };
    const q = { hero: 17, minTier: 10, maxTier: 11, since: 1_790_000_123 };
    const first = await loadItemPopulation(db, q, { now: NOW, fetch });
    expect(first).toEqual({ matches: 20, items: { 1: [10, 4, 100] } });
    await loadItemPopulation(db, { ...q, since: q.since + 60 }, { now: NOW, fetch });
    expect(calls).toBe(2);
    const down = async () => new Response('', { status: 400 });
    const later = { now: NOW + 2 * 86_400_000, fetch: down };
    expect(await loadItemPopulation(db, q, later)).toEqual(first);
    await expect(loadItemPopulation(db, { ...q, hero: 1 }, later)).rejects.toThrow('400');
  });
});
