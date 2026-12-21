// Couverture des données d'un compte (ADR 0004 §6) : ce qui a été reçu, ce qui
// est exploitable, ce qui manque et pourquoi. Affichée en permanence.
import { count, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  account,
  ingestJob,
  ingestReject,
  match,
  matchTimeline,
  myFinalStats,
  myMatch,
} from '../db/schema';

export interface Coverage {
  matches: number;
  /** Mode normal, victoire ou défaite : la population par défaut des analyses. */
  eligible: number;
  /** Résultats recalculés faute d'outcome officiel (historique avant le 31/07/2026). */
  derivedOutcome: number;
  withPlayers: number;
  withBans: number;
  withItems: number;
  withDetail: number;
  /** Déroulés connus : complétés après coup pour les matchs déjà détaillés (docs/13 §4). */
  withTimeline: number;
  rejected: number;
  jobs: { pending: number; running: number; failed: number; done: number };
  firstMatchAt: number | null;
  lastMatchAt: number | null;
  /** Date du plus récent match sans composition : situe le trou de données de l'API. */
  lastMissingPlayersAt: number | null;
  /** Dernière passe historique réussie (secondes Unix) : la « dernière synchronisation ». */
  lastSyncAt: number | null;
}

const n = (v: unknown) => Number(v ?? 0);

export async function getCoverage(db: Db, accountId: number): Promise<Coverage> {
  const counts = await db
    .select({
      matches: sql<number>`count(*)`,
      eligible: sql<number>`sum(${match.gameMode} = 1 and ${myMatch.outcome} in ('win', 'loss'))`,
      derived: sql<number>`sum(${myMatch.outcomeSource} = 'derive')`,
      withPlayers: sql<number>`sum(${match.hasPlayers})`,
      withBans: sql<number>`sum(${match.bansKnown})`,
      withItems: sql<number>`sum(exists (select 1 from ${myFinalStats}
        where ${myFinalStats.accountId} = ${myMatch.accountId}
          and ${myFinalStats.matchId} = ${myMatch.matchId}))`,
      withDetail: sql<number>`sum(${match.hasDetail})`,
      withTimeline: sql<number>`sum(exists (select 1 from ${matchTimeline}
        where ${matchTimeline.matchId} = ${myMatch.matchId}))`,
      firstAt: sql<number | null>`min(${myMatch.startTime})`,
      lastAt: sql<number | null>`max(${myMatch.startTime})`,
      lastMissingAt: sql<
        number | null
      >`max(case when ${match.hasPlayers} = 0 then ${myMatch.startTime} end)`,
    })
    .from(myMatch)
    .innerJoin(match, eq(match.matchId, myMatch.matchId))
    .where(eq(myMatch.accountId, accountId))
    .get();
  const jobs = await db
    .select({ state: ingestJob.state, n: count() })
    .from(ingestJob)
    .where(eq(ingestJob.accountId, accountId))
    .groupBy(ingestJob.state)
    .all();
  const lastSync = await db
    .select({ at: account.lastSyncAt })
    .from(account)
    .where(eq(account.accountId, accountId))
    .get();
  const rejected = await db
    .select({ n: count() })
    .from(ingestReject)
    .where(eq(ingestReject.accountId, accountId))
    .get();
  const byState = Object.fromEntries(jobs.map((j) => [j.state, j.n]));
  return {
    matches: n(counts?.matches),
    eligible: n(counts?.eligible),
    derivedOutcome: n(counts?.derived),
    withPlayers: n(counts?.withPlayers),
    withBans: n(counts?.withBans),
    withItems: n(counts?.withItems),
    withDetail: n(counts?.withDetail),
    withTimeline: n(counts?.withTimeline),
    rejected: n(rejected?.n),
    jobs: {
      pending: byState.pending ?? 0,
      running: byState.running ?? 0,
      failed: byState.failed ?? 0,
      done: byState.done ?? 0,
    },
    firstMatchAt: counts?.firstAt ?? null,
    lastMatchAt: counts?.lastAt ?? null,
    lastMissingPlayersAt: counts?.lastMissingAt ?? null,
    lastSyncAt: lastSync?.at ?? null,
  };
}
