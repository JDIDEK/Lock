// Moteur d'import : prend les tâches de la file une par une, respecte les
// quotas, applique la politique de reprise et enchaîne les tranches.
import { and, desc, eq, gte, isNull, max, or, sql } from 'drizzle-orm';
import { ApiError, type Fetch } from '../api/client';
import type { Db } from '../db/client';
import { account, match, matchTimeline, myFinalStats, myMatch } from '../db/schema';
import {
  ANALYTICS_QUOTA,
  BULK_COST_MULTIPLIER,
  CostBudget,
  decideRetry,
  estimateBulkBytes,
  QUOTA_SHARE,
  SlidingWindow,
} from './limits';
import {
  BULK_LIMIT,
  type PassContext,
  runBulkPlayersPass,
  runBulkSelfPass,
  runDetailPass,
  runHistoryPass,
} from './passes';
import {
  type BulkRange,
  bulkKey,
  claimNext,
  complete,
  enqueue,
  enqueueMany,
  fail,
  type Job,
  type JobKind,
  nextDueAt,
  parseBulkKey,
  recoverInterrupted,
  requeue,
  retryLater,
  supersede,
} from './queue';

/** Taille minimale d'une tranche réduite après des 504. */
export const MIN_BULK_LIMIT = 25;
/**
 * Passe 3 : les 100 matchs les plus récents, et tous ceux de la période
 * d'analyse par défaut (90 jours). Au-delà, le détail se télécharge à la
 * demande : environ 230 Ko par match, inutile pour des matchs jamais consultés.
 */
export const DETAIL_RECENT = 100;
export const DETAIL_DAYS = 90;
/** 80 requêtes / 10 s, sous la limite de 100 / 10 s de l'API pour le détail. */
const DETAIL_RATE = { limit: 80, windowMs: 10_000 };

export type RunnerEvent =
  | { type: 'job_started'; job: Job }
  | { type: 'job_done'; job: Job; stored: number; rejected: number }
  | { type: 'job_retry'; job: Job; delayMs: number; error: string }
  | { type: 'job_failed'; job: Job; error: string }
  | { type: 'idle' };

export interface RunnerOptions {
  db: Db;
  fetch?: Fetch;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  onEvent?: (event: RunnerEvent) => void;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

export class ImportRunner {
  private readonly db: Db;
  private readonly fetch: Fetch | undefined;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly random: () => number;
  private readonly emit: (event: RunnerEvent) => void;
  private readonly perMinute = new CostBudget(ANALYTICS_QUOTA.perMinute * QUOTA_SHARE, 60_000);
  private readonly perHour = new CostBudget(ANALYTICS_QUOTA.perHour * QUOTA_SHARE, 3_600_000);
  private readonly detailRate = new SlidingWindow(DETAIL_RATE.limit, DETAIL_RATE.windowMs);

  constructor(options: RunnerOptions) {
    this.db = options.db;
    this.fetch = options.fetch;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
    this.emit = options.onEvent ?? (() => {});
  }

  /** Demande une mise à jour complète d'un compte : l'historique, puis le reste en découle. */
  async startImport(accountId: number): Promise<void> {
    await requeue(this.db, { kind: 'history', key: String(accountId), accountId }, this.now());
  }

  /** Traite les tâches jusqu'à ce que la file soit vide ou que `signal` soit levé. */
  async run(signal?: AbortSignal): Promise<void> {
    await recoverInterrupted(this.db, this.now());
    while (!signal?.aborted) {
      const now = this.now();
      const bulkWait = this.bulkWaitMs(now);
      const detailWait = this.detailRate.waitMs(now);
      const kinds: JobKind[] = ['history'];
      if (bulkWait === 0) kinds.push('bulk_players', 'bulk_self');
      if (detailWait === 0) kinds.push('detail');
      const job = await claimNext(this.db, now, kinds);
      if (job) {
        await this.execute(job);
        continue;
      }
      const due = await nextDueAt(this.db);
      if (due === null) {
        this.emit({ type: 'idle' });
        return;
      }
      // Rien de prêt : soit la prochaine tâche est dans le futur, soit les tâches
      // prêtes attendent que le budget du quota se libère.
      const blocked = Math.min(...[bulkWait, detailWait].filter((w) => w > 0), Infinity);
      await this.sleep(
        Math.max(10, due > now ? due - now : Number.isFinite(blocked) ? blocked : 10),
        signal,
      );
    }
  }

  private bulkWaitMs(now: number): number {
    const estimate = estimateBulkBytes(BULK_LIMIT);
    return Math.max(this.perMinute.waitMs(now, estimate), this.perHour.waitMs(now, estimate));
  }

  private context(accountId: number): PassContext {
    return {
      db: this.db,
      accountId,
      now: this.now,
      ...(this.fetch ? { fetch: this.fetch } : {}),
    };
  }

  private async execute(job: Job): Promise<void> {
    this.emit({ type: 'job_started', job });
    const ctx = this.context(job.accountId);
    try {
      if (job.kind === 'history') {
        const report = await runHistoryPass(ctx);
        // Gardée hors de la file : relancer la synchro ne doit pas effacer cette date.
        await this.db
          .update(account)
          .set({ lastSyncAt: Math.floor(this.now() / 1000) })
          .where(eq(account.accountId, job.accountId));
        await this.enqueueBulk(job.accountId);
        await this.enqueueDetails(job.accountId);
        await this.done(job, report.stored, report.rejected.length);
      } else if (job.kind === 'bulk_players' || job.kind === 'bulk_self') {
        const range = parseBulkKey(job.key);
        const pass = job.kind === 'bulk_players' ? runBulkPlayersPass : runBulkSelfPass;
        const report = await pass(ctx, range);
        if (report.costBytes !== null) {
          const cost = report.costBytes * BULK_COST_MULTIPLIER;
          this.perMinute.record(this.now(), cost);
          this.perHour.record(this.now(), cost);
        }
        if (report.full && report.oldestMatchId !== null) {
          const next: BulkRange = { ...range, maxMatchId: report.oldestMatchId - 1 };
          await enqueue(
            this.db,
            { kind: job.kind, key: bulkKey(job.accountId, next), accountId: job.accountId },
            this.now(),
          );
        }
        await this.done(job, report.stored, report.rejected.length);
      } else {
        const matchId = Number(job.key.split(':')[1]);
        this.detailRate.record(this.now());
        const report = await runDetailPass(ctx, matchId);
        await this.done(job, report.stored, report.rejected.length);
      }
    } catch (error) {
      await this.handleError(job, error);
    }
  }

  private async done(job: Job, stored: number, rejected: number): Promise<void> {
    await complete(this.db, job.id, this.now());
    this.emit({ type: 'job_done', job, stored, rejected });
  }

  private async handleError(job: Job, error: unknown): Promise<void> {
    const now = this.now();
    if (!(error instanceof ApiError)) {
      // Erreur de programme ou de base : pas de reprise aveugle, l'erreur reste visible.
      const message = error instanceof Error ? error.message : String(error);
      await fail(this.db, job.id, message, now);
      this.emit({ type: 'job_failed', job, error: message });
      return;
    }
    const isBulk = job.kind === 'bulk_players' || job.kind === 'bulk_self';
    const range = isBulk ? parseBulkKey(job.key) : null;
    const decision = decideRetry({
      kind: error.kind,
      retryAfterS: error.retryAfterS,
      attempts: job.attempts,
      shrinkable: range !== null && range.limit > MIN_BULK_LIMIT,
      random: this.random(),
    });
    if (decision.action === 'retry') {
      await retryLater(this.db, job.id, now + decision.delayMs, error.message, now);
      this.emit({ type: 'job_retry', job, delayMs: decision.delayMs, error: error.message });
    } else if (decision.action === 'shrink' && range) {
      const smaller: BulkRange = {
        ...range,
        limit: Math.max(MIN_BULK_LIMIT, Math.floor(range.limit / 2)),
      };
      // Remplacée, pas en échec : ses matchs seront importés par la tranche réduite.
      await supersede(this.db, job.id, `tranche réduite à ${smaller.limit}`, now);
      await enqueue(
        this.db,
        { kind: job.kind, key: bulkKey(job.accountId, smaller), accountId: job.accountId },
        now,
      );
      this.emit({
        type: 'job_retry',
        job,
        delayMs: 0,
        error: `tranche réduite à ${smaller.limit}`,
      });
    } else {
      const reason = decision.action === 'fail' ? decision.reason : error.message;
      await fail(this.db, job.id, reason, now);
      this.emit({ type: 'job_failed', job, error: reason });
    }
  }

  /**
   * Après l'historique : tranches de la passe 2 pour les matchs pas encore
   * enrichis. Seuls les matchs plus récents que le dernier déjà traité sont
   * demandés, pour ne pas repayer le budget à chaque mise à jour.
   */
  private async enqueueBulk(accountId: number): Promise<void> {
    const now = this.now();
    const lastWithPlayers = await this.db
      .select({ id: max(myMatch.matchId) })
      .from(myMatch)
      .innerJoin(match, eq(match.matchId, myMatch.matchId))
      .where(and(eq(myMatch.accountId, accountId), eq(match.hasPlayers, true)))
      .get();
    const lastWithStats = await this.db
      .select({ id: max(myFinalStats.matchId) })
      .from(myFinalStats)
      .where(eq(myFinalStats.accountId, accountId))
      .get();
    const tranche = (last: number | null | undefined): BulkRange => ({
      maxMatchId: null,
      minMatchId: last ? last + 1 : null,
      limit: BULK_LIMIT,
    });
    await requeue(
      this.db,
      { kind: 'bulk_players', key: bulkKey(accountId, tranche(lastWithPlayers?.id)), accountId },
      now,
    );
    await requeue(
      this.db,
      { kind: 'bulk_self', key: bulkKey(accountId, tranche(lastWithStats?.id)), accountId },
      now,
    );
  }

  /** Après l'historique : détail des matchs récents qui ne l'ont pas encore. */
  private async enqueueDetails(accountId: number): Promise<void> {
    const since = Math.floor(this.now() / 1000) - DETAIL_DAYS * 86_400;
    const recent = this.db
      .select({ id: myMatch.matchId })
      .from(myMatch)
      .where(eq(myMatch.accountId, accountId))
      .orderBy(desc(myMatch.matchId))
      .limit(DETAIL_RECENT);
    const wanted = await this.db
      .select({ id: myMatch.matchId })
      .from(myMatch)
      .innerJoin(match, eq(match.matchId, myMatch.matchId))
      .where(
        and(
          eq(myMatch.accountId, accountId),
          eq(match.hasDetail, false),
          or(gte(myMatch.startTime, since), sql`${myMatch.matchId} in ${recent}`),
        ),
      )
      .orderBy(desc(myMatch.matchId))
      .all();
    // Insérés du plus récent au plus ancien : la file les prend dans cet ordre.
    await enqueueMany(
      this.db,
      wanted.map(({ id }) => ({ kind: 'detail' as const, key: `${accountId}:${id}`, accountId })),
      this.now(),
    );
    // Matchs dont le détail a été importé avant l'existence du déroulé (docs/13 §4) :
    // redemandés une fois, seulement les plus récents (≈ 230 Ko compressés chacun).
    const incomplete = await this.db
      .select({ id: myMatch.matchId })
      .from(myMatch)
      .innerJoin(match, eq(match.matchId, myMatch.matchId))
      .leftJoin(matchTimeline, eq(matchTimeline.matchId, myMatch.matchId))
      .where(
        and(
          eq(myMatch.accountId, accountId),
          eq(match.hasDetail, true),
          isNull(matchTimeline.matchId),
          sql`${myMatch.matchId} in ${recent}`,
        ),
      )
      .orderBy(desc(myMatch.matchId))
      .all();
    await enqueueMany(
      this.db,
      incomplete.map(({ id }) => ({
        kind: 'detail' as const,
        key: `${accountId}:${id}:v2`,
        accountId,
      })),
      this.now(),
    );
  }
}
