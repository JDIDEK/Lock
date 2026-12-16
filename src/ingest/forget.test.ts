import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { account, myMatch, refCache, savedQuery } from '../db/schema';
import { ME, seed } from '../lab/test-fixture';
import { clearRefCache, forgetAccount } from './forget';

const count = async (db: Awaited<ReturnType<typeof seed>>, table: string) =>
  (await db.get<[number]>(sql.raw(`SELECT count(*) FROM ${table}`)))[0];

describe('suppression du profil', () => {
  it('efface le compte, ses matchs et ses requêtes, garde les références anonymes', async () => {
    const db = await seed();
    await db.insert(savedQuery).values({
      accountId: ME,
      name: 'q',
      spec: '{}',
      methodVersion: 'm1',
      createdAt: 0,
      updatedAt: 0,
    });
    await db.insert(refCache).values([
      { route: '/v1/players/steam', params: '{}', fetchedAt: 0, body: '{}' },
      { route: '/v1/analytics/hero-counter-stats', params: '{}', fetchedAt: 0, body: '{}' },
    ]);
    await forgetAccount(db, ME);
    expect(await db.select().from(account).all()).toEqual([]);
    expect(await db.select().from(myMatch).all()).toEqual([]);
    expect(await db.select().from(savedQuery).all()).toEqual([]);
    expect(await count(db, 'match')).toBe(0);
    expect(await count(db, 'match_player')).toBe(0);
    const left = await db.select({ route: refCache.route }).from(refCache).all();
    expect(left.map((r) => r.route)).toEqual(['/v1/analytics/hero-counter-stats']);
  });

  it('garde les matchs partagés avec un autre profil', async () => {
    const db = await seed();
    await db.insert(account).values({ accountId: 99, addedAt: 1 });
    const mine = await db.select().from(myMatch).limit(1).get();
    if (!mine) throw new Error('fixture vide');
    await db.insert(myMatch).values({ ...mine, accountId: 99 });
    await forgetAccount(db, ME);
    expect(await count(db, 'match')).toBe(1);
    expect((await db.select().from(account).all()).map((a) => a.accountId)).toEqual([99]);
  });

  it('vide tout le cache', async () => {
    const db = await seed();
    await db.insert(refCache).values({ route: '/x', params: '{}', fetchedAt: 0, body: '{}' });
    await clearRefCache(db);
    expect(await count(db, 'ref_cache')).toBe(0);
  });
});
