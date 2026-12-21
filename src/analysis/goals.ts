// Objectifs du Coach, gardés dans la base locale (docs/13 §3). Le point de départ
// est figé à la création : une référence qui bougerait rendrait le suivi illisible.
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Metric } from '../benchmarks/metrics';
import type { Db } from '../db/client';
import { coachGoal } from '../db/schema';
import type { Goal, MetricFinding } from './coach';

export async function loadGoals(db: Db, accountId: number): Promise<Goal[]> {
  const rows = await db
    .select()
    .from(coachGoal)
    .where(eq(coachGoal.accountId, accountId))
    .orderBy(desc(coachGoal.createdAt), desc(coachGoal.id))
    .all();
  return rows.map((r) => ({
    id: r.id,
    metric: r.metric as Metric,
    hero: r.heroId,
    baselinePct: r.baselinePct,
    baselineN: r.baselineN,
    createdAt: r.createdAt,
    closedAt: r.closedAt,
  }));
}

/** Un seul objectif ouvert par statistique et par héros : le reprendre ne le double pas. */
export async function startGoal(
  db: Db,
  accountId: number,
  finding: Pick<MetricFinding, 'metric' | 'hero' | 'median' | 'n'>,
  nowSec: number,
): Promise<void> {
  const open = await db
    .select({ id: coachGoal.id })
    .from(coachGoal)
    .where(
      and(
        eq(coachGoal.accountId, accountId),
        eq(coachGoal.metric, finding.metric),
        finding.hero === null ? isNull(coachGoal.heroId) : eq(coachGoal.heroId, finding.hero),
        isNull(coachGoal.closedAt),
      ),
    )
    .get();
  if (open) return;
  await db.insert(coachGoal).values({
    accountId,
    metric: finding.metric,
    heroId: finding.hero,
    baselinePct: finding.median,
    baselineN: finding.n,
    createdAt: nowSec,
  });
}

export async function closeGoal(db: Db, id: number, nowSec: number): Promise<void> {
  await db.update(coachGoal).set({ closedAt: nowSec }).where(eq(coachGoal.id, id));
}

export async function deleteGoal(db: Db, id: number): Promise<void> {
  await db.delete(coachGoal).where(eq(coachGoal.id, id));
}
