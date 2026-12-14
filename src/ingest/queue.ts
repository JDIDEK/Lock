// File d'import persistée (ADR 0004 §6) : survit à la fermeture de l'appli.
// Les horodatages de la file sont en millisecondes (délais de reprise < 1 s).
import { and, asc, eq, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { ingestJob, type JOB_KINDS } from '../db/schema';

export type JobKind = (typeof JOB_KINDS)[number];
export type Job = typeof ingestJob.$inferSelect;

/** Ordre de traitement : chaque passe enrichit la précédente. */
const PRIORITY = sql`case ${ingestJob.kind}
  when 'history' then 0 when 'bulk_players' then 1 when 'bulk_self' then 2 else 3 end`;

/**
 * Tranche de la passe 2 : matchs du compte entre `minMatchId` et `maxMatchId`
 * (inclus, `null` = sans borne), au plus `limit`, du plus récent au plus ancien.
 */
export interface BulkRange {
  maxMatchId: number | null;
  minMatchId: number | null;
  limit: number;
}

export const bulkKey = (accountId: number, r: BulkRange) =>
  `${accountId}:${r.maxMatchId ?? '-'}:${r.minMatchId ?? '-'}:${r.limit}`;

export function parseBulkKey(key: string): BulkRange {
  const [, max, min, limit] = key.split(':');
  const bound = (v: string | undefined) => (v === undefined || v === '-' ? null : Number(v));
  return { maxMatchId: bound(max), minMatchId: bound(min), limit: Number(limit) };
}

/** Ajoute une tâche si elle n'existe pas déjà ; une tâche terminée n'est pas relancée. */
export async function enqueue(
  db: Db,
  job: { kind: JobKind; key: string; accountId: number },
  now: number,
): Promise<void> {
  await db
    .insert(ingestJob)
    .values({ ...job, state: 'pending', nextRunAt: now, createdAt: now, updatedAt: now })
    .onConflictDoNothing();
}

/** Ajout en nombre, dans l'ordre donné, par paquets (limite de paramètres de SQLite). */
export async function enqueueMany(
  db: Db,
  jobs: { kind: JobKind; key: string; accountId: number }[],
  now: number,
): Promise<void> {
  for (let i = 0; i < jobs.length; i += 500) {
    const part = jobs.slice(i, i + 500);
    await db
      .insert(ingestJob)
      .values(
        part.map((job) => ({
          ...job,
          state: 'pending' as const,
          nextRunAt: now,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .onConflictDoNothing();
  }
}

/** Relance explicite (bouton « Mettre à jour ») : la tâche repasse en attente. */
export async function requeue(
  db: Db,
  job: { kind: JobKind; key: string; accountId: number },
  now: number,
): Promise<void> {
  await db
    .insert(ingestJob)
    .values({ ...job, state: 'pending', nextRunAt: now, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [ingestJob.kind, ingestJob.key],
      set: { state: 'pending', attempts: 0, nextRunAt: now, lastError: null, updatedAt: now },
    });
}

/** Après un arrêt brutal, une tâche restée « en cours » repart. */
export async function recoverInterrupted(db: Db, now: number): Promise<void> {
  await db
    .update(ingestJob)
    .set({ state: 'pending', updatedAt: now })
    .where(eq(ingestJob.state, 'running'));
}

/** Prend la prochaine tâche prête, parmi les types autorisés. */
export async function claimNext(
  db: Db,
  now: number,
  kinds: readonly JobKind[],
): Promise<Job | null> {
  if (kinds.length === 0) return null;
  const job = await db
    .select()
    .from(ingestJob)
    .where(
      and(
        eq(ingestJob.state, 'pending'),
        lte(ingestJob.nextRunAt, now),
        sql`${ingestJob.kind} in (${sql.join(
          kinds.map((k) => sql`${k}`),
          sql`, `,
        )})`,
      ),
    )
    .orderBy(PRIORITY, asc(ingestJob.id))
    .limit(1)
    .get();
  if (!job) return null;
  await db
    .update(ingestJob)
    .set({ state: 'running', attempts: job.attempts + 1, updatedAt: now })
    .where(eq(ingestJob.id, job.id));
  return { ...job, state: 'running', attempts: job.attempts + 1 };
}

export async function complete(db: Db, id: number, now: number): Promise<void> {
  await db
    .update(ingestJob)
    .set({ state: 'done', lastError: null, updatedAt: now })
    .where(eq(ingestJob.id, id));
}

export async function retryLater(
  db: Db,
  id: number,
  at: number,
  error: string,
  now: number,
): Promise<void> {
  await db
    .update(ingestJob)
    .set({ state: 'pending', nextRunAt: at, lastError: error, updatedAt: now })
    .where(eq(ingestJob.id, id));
}

/** Tâche remplacée par une autre (tranche réduite) : terminée, avec la raison. */
export async function supersede(db: Db, id: number, note: string, now: number): Promise<void> {
  await db
    .update(ingestJob)
    .set({ state: 'done', lastError: note, updatedAt: now })
    .where(eq(ingestJob.id, id));
}

export async function fail(db: Db, id: number, error: string, now: number): Promise<void> {
  await db
    .update(ingestJob)
    .set({ state: 'failed', lastError: error, updatedAt: now })
    .where(eq(ingestJob.id, id));
}

/** Prochaine échéance parmi les tâches en attente, pour savoir combien dormir. */
export async function nextDueAt(db: Db): Promise<number | null> {
  const row = await db
    .select({ at: sql<number | null>`min(${ingestJob.nextRunAt})` })
    .from(ingestJob)
    .where(eq(ingestJob.state, 'pending'))
    .get();
  return row?.at ?? null;
}
