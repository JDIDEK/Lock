import { describe, expect, it } from 'vitest';
import { account } from '../db/schema';
import { forgetAccount } from '../ingest/forget';
import { ME, seed } from '../lab/test-fixture';
import { closeGoal, deleteGoal, loadGoals, startGoal } from './goals';

const deaths = { metric: 'deaths', hero: null, median: 25, n: 40 } as const;

describe('objectifs du Coach', () => {
  it('fige le point de départ et ne double pas un objectif ouvert', async () => {
    const db = await seed();
    await startGoal(db, ME, deaths, 100);
    await startGoal(db, ME, { ...deaths, median: 60 }, 200);
    await startGoal(db, ME, { ...deaths, hero: 13 }, 300);
    const goals = await loadGoals(db, ME);
    expect(goals.map((g) => [g.hero, g.baselinePct, g.createdAt])).toEqual([
      [13, 25, 300],
      [null, 25, 100],
    ]);
  });

  it('un objectif terminé peut être repris, un objectif retiré disparaît', async () => {
    const db = await seed();
    await startGoal(db, ME, deaths, 100);
    const [first] = await loadGoals(db, ME);
    await closeGoal(db, first?.id ?? -1, 150);
    await startGoal(db, ME, { ...deaths, median: 48 }, 200);
    const goals = await loadGoals(db, ME);
    expect(goals.map((g) => [g.baselinePct, g.closedAt])).toEqual([
      [48, null],
      [25, 150],
    ]);
    await deleteGoal(db, goals[0]?.id ?? -1);
    expect(await loadGoals(db, ME)).toHaveLength(1);
  });

  it('reste propre à chaque compte et part avec lui', async () => {
    const db = await seed();
    await db.insert(account).values({ accountId: 99, addedAt: 1 });
    await startGoal(db, ME, deaths, 100);
    await startGoal(db, 99, deaths, 100);
    await forgetAccount(db, ME);
    expect(await loadGoals(db, ME)).toEqual([]);
    expect(await loadGoals(db, 99)).toHaveLength(1);
  });
});
