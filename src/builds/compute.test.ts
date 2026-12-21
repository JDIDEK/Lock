import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { account, match, myItem, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { testRow } from '../matches/test-row';
import {
  countPurchases,
  itemUsage,
  loadPurchases,
  overlookedItems,
  type Purchase,
  phaseOf,
} from './compute';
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
  it('lit le premier achat de chaque objet, pour le héros demandé seulement', async () => {
    const db = createDb(createTestDriver());
    const mine = { accountId: 1, team: 0, outcome: 'win' as const, outcomeSource: 'api' as const };
    const zero = { kills: 0, deaths: 0, assists: 0, netWorth: 0, lastHits: 0, denies: 0 };
    await db.insert(account).values({ accountId: 1, addedAt: 0 });
    await db.insert(match).values(
      [1, 2].map((matchId) => ({
        matchId,
        startTime: 0,
        durationS: 1800,
        matchMode: 4,
        gameMode: 1,
        updatedAt: 0,
      })),
    );
    await db.insert(myMatch).values([
      { ...mine, ...zero, matchId: 1, heroId: 5, startTime: 10 },
      { ...mine, ...zero, matchId: 2, heroId: 6, startTime: 20 },
    ]);
    const bought = { accountId: 1, upgradeId: 0 };
    await db.insert(myItem).values([
      // Racheté plus tard : seul le premier achat compte, avec ses propres âmes.
      { ...bought, matchId: 1, seq: 2, itemId: 9, gameTimeS: 900, netWorthAtBuy: 9000 },
      {
        ...bought,
        matchId: 1,
        seq: 1,
        itemId: 9,
        gameTimeS: 300,
        netWorthAtBuy: 3000,
        soldTimeS: 800,
      },
      // Pouvoir du héros, débloqué à chaque match : pas un achat.
      { ...bought, matchId: 1, seq: 0, itemId: 77, gameTimeS: 5 },
      { ...bought, matchId: 2, seq: 1, itemId: 9, gameTimeS: 100, netWorthAtBuy: 1000 },
    ]);
    const shop = new Map([[9, 'objet']]);
    expect(await loadPurchases(db, 1, 5, shop)).toEqual([
      { matchId: 1, itemId: 9, at: 300, netWorth: 3000, soldAt: 800 },
    ]);
    expect([...(await countPurchases(db, 1, shop))]).toEqual([[9, 2]]);
  });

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
