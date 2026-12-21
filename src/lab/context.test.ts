// Ajouts de docs/13 §8 : sessions, objets et avance d'âmes dans le Lab.
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAP, sessionPlaces, splitSessions } from '../analysis/sessions';
import { createDb, type Db } from '../db/client';
import { account, match, matchTimeline, myItem, myMatch } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { testRow } from '../matches/test-row';
import { seededRandom } from '../stats/core';
import { matchIdsOf, runQuery } from './run';
import type { Node } from './spec';
import { ME, spec } from './test-fixture';

const and = (...children: Node[]): Node => ({ kind: 'group', op: 'and', children });

/** 300 matchs aux pauses, durées et résultats tirés au sort (graine fixe). */
function career() {
  const random = seededRandom(7);
  let t = 1_000_000;
  return Array.from({ length: 300 }, (_, i) => {
    const durationS = 1200 + Math.floor(random() * 1800);
    t += durationS + Math.floor(random() * (random() < 0.3 ? 40_000 : 3500));
    const roll = random();
    return testRow({
      matchId: i + 1,
      startTime: t,
      durationS,
      outcome: roll < 0.45 ? 'win' : roll < 0.95 ? 'loss' : 'abandon',
    });
  });
}

async function seedCareer(rows: ReturnType<typeof career>): Promise<Db> {
  const db = createDb(createTestDriver());
  await db.insert(account).values({ accountId: ME, addedAt: 0 });
  for (const r of rows) {
    await db.insert(match).values({
      matchId: r.matchId,
      startTime: r.startTime,
      durationS: r.durationS,
      matchMode: 1,
      gameMode: 1,
      updatedAt: 0,
    });
    await db.insert(myMatch).values({
      accountId: ME,
      matchId: r.matchId,
      startTime: r.startTime,
      heroId: 1,
      team: r.matchId % 2,
      outcome: r.outcome,
      outcomeSource: 'api',
      kills: 1,
      deaths: 1,
      assists: 1,
      netWorth: 1,
      lastHits: 0,
      denies: 0,
    });
  }
  return db;
}

describe('Lab : sessions', () => {
  it('donne à chaque match la même place que le découpage de la vue Sessions', async () => {
    const rows = career();
    const db = await seedCareer(rows);
    const places = sessionPlaces(splitSessions(rows, DEFAULT_GAP));
    const decided = rows.filter((r) => r.outcome === 'win' || r.outcome === 'loss');
    for (const [field, value] of [
      ['session_position', 1],
      ['session_position', 3],
      ['losses_before', 0],
      ['losses_before', 2],
    ] as const) {
      const ids = await matchIdsOf(
        db,
        spec({ where: and({ kind: 'number', field, op: 'eq', value }) }),
        [],
      );
      const expected = decided.filter((r) => {
        const p = places.get(r.matchId);
        return (field === 'session_position' ? p?.position : p?.lossesBefore) === value;
      });
      expect(expected.length).toBeGreaterThan(5);
      expect(new Set(ids)).toEqual(new Set(expected.map((r) => r.matchId)));
    }
  });

  it('« N derniers matchs » ne coupe pas la session du plus ancien', async () => {
    const rows = career();
    const db = await seedCareer(rows);
    const all = await runQuery(db, spec({ groupBy: ['losses_before'] }));
    const few = await runQuery(db, spec({ groupBy: ['losses_before'], lastN: 40 }));
    expect(all.rows.reduce((n, r) => n + r.matches, 0)).toBe(all.retained);
    expect(few.retained).toBe(40);
  });
});

describe('Lab : objets et avance d’âmes', () => {
  it('écarte et compte les matchs sans relevés ni objets, sans les croire vides', async () => {
    const rows = career()
      .slice(0, 6)
      .map((r) => ({ ...r, outcome: 'win' as const }));
    const db = await seedCareer(rows);
    // Équipe 0 devant de 500 à 9 min dans tous les matchs relevés ; je suis dans l'équipe
    // `matchId % 2`, donc devant dans les matchs pairs.
    for (const matchId of [1, 2, 3, 4])
      await db.insert(matchTimeline).values({ matchId, body: '{}', lead540: 500 });
    for (const [matchId, itemId] of [
      [1, 42],
      [2, 42],
      [3, 9],
    ] as const)
      await db
        .insert(myItem)
        .values({ accountId: ME, matchId, seq: 0, itemId, upgradeId: 0, gameTimeS: 60 });

    const lead = await runQuery(db, spec({ groupBy: ['lead_9'] }));
    expect(lead.excludedNoDetail).toBe(2);
    expect(lead.rows.map((r) => [r.keys[0], r.matches]).sort()).toEqual([
      [-1, 2],
      [1, 2],
    ]);

    const without = await runQuery(
      db,
      spec({ where: and({ kind: 'item', op: 'not_in', items: [42] }) }),
    );
    expect(without.excludedNoDetail).toBe(3);
    expect(without.retained).toBe(1);
  });
});
