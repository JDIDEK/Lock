import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDb } from './client';
import { account, match, myMatch } from './schema';
import { createTestDriver } from './test-driver';

const setup = () => {
  const driver = createTestDriver();
  return { driver, db: createDb(driver) };
};

const baseMatch = {
  startTime: 1_796_411_153,
  durationS: 1958,
  matchMode: 4,
  gameMode: 1,
  updatedAt: 0,
};

describe('client de base', () => {
  it('écrit et relit avec les types du schéma', async () => {
    const { db } = setup();
    await db.insert(account).values({ accountId: 1, addedAt: 0 });
    await db.insert(match).values({ matchId: 10, ...baseMatch, notScored: false });
    const row = await db.select().from(match).where(eq(match.matchId, 10)).get();
    expect(row?.notScored).toBe(false);
    expect(row?.bansKnown).toBe(false);
    expect(row?.winningTeam).toBeNull();
  });

  it('get sans résultat renvoie undefined', async () => {
    const { db } = setup();
    expect(await db.select().from(account).where(eq(account.accountId, 404)).get()).toBeUndefined();
  });

  it("un lot en erreur n'écrit rien", async () => {
    const { db } = setup();
    await expect(
      db.batch([
        db.insert(account).values({ accountId: 1, addedAt: 0 }),
        db.insert(match).values({ matchId: 10, ...baseMatch }),
        db.insert(myMatch).values({
          accountId: 1,
          matchId: 10,
          startTime: 0,
          heroId: 1,
          team: 0,
          // Valeur hors liste : refusée par la contrainte CHECK.
          outcome: 'victoire' as 'win',
          outcomeSource: 'api',
          kills: 0,
          deaths: 0,
          assists: 0,
          netWorth: 0,
          lastHits: 0,
          denies: 0,
        }),
      ]),
    ).rejects.toThrow(/CHECK/);
    expect(await db.select().from(account).all()).toEqual([]);
  });

  it("un lot valide renvoie les résultats dans l'ordre", async () => {
    const { db } = setup();
    const [, , rows] = await db.batch([
      db.insert(account).values({ accountId: 1, addedAt: 0 }),
      db.insert(account).values({ accountId: 2, addedAt: 0 }),
      db.select({ id: account.accountId }).from(account).orderBy(account.accountId),
    ]);
    expect(rows).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('refuse une transaction hors lot', async () => {
    const { db } = setup();
    await expect(db.transaction(async () => undefined)).rejects.toThrow(/begin/);
  });
});
