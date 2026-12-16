// Rang réel du joueur (docs/07-rang-et-reperes.md §2) : l'API d'abord, mise en
// cache une heure, sinon le dernier rang affiché dans un match importé.

import { and, desc, eq, gt, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { apiGet, type Fetch } from '../api/client';
import type { Db } from '../db/client';
import { myMatch, refCache } from '../db/schema';
import { toOrdinal } from '../meta/badges';

const ROUTE = '/v1/players/rank';
const HOUR_MS = 3_600_000;

const rankBody = z.object({
  badge: z.number().int(),
  last_match: z.object({ match_id: z.number(), start_time: z.number() }).nullable().optional(),
});

export interface PlayerRank {
  /** `palier × 10 + sous-rang`. */
  badge: number;
  /** Début du match classé d'où vient le rang, secondes Unix ; null si inconnu. */
  at: number | null;
  /** `api` : rang à jour ; `local` : dernier match classé importé (hors ligne). */
  source: 'api' | 'local';
}

interface Cached {
  badge: number;
  at: number | null;
}

async function fromApi(
  db: Db,
  accountId: number,
  options: { now: number; fetch?: Fetch },
): Promise<Cached | null> {
  const params = JSON.stringify({ account: accountId });
  const cached = await db
    .select()
    .from(refCache)
    .where(and(eq(refCache.route, ROUTE), eq(refCache.params, params)))
    .get();
  const parsed = (body: string): Cached | null => {
    const value = JSON.parse(body) as Cached;
    return value.badge > 0 ? value : null;
  };
  if (cached && options.now - cached.fetchedAt * 1000 < HOUR_MS) return parsed(cached.body);
  try {
    const response = await apiGet(
      `/v1/players/${accountId}/rank`,
      {},
      options.fetch ? { fetch: options.fetch } : {},
    );
    const body = rankBody.parse(response.body);
    const value: Cached = { badge: body.badge, at: body.last_match?.start_time ?? null };
    const row = {
      route: ROUTE,
      params,
      fetchedAt: Math.floor(options.now / 1000),
      body: JSON.stringify(value),
    };
    await db
      .insert(refCache)
      .values(row)
      .onConflictDoUpdate({
        target: [refCache.route, refCache.params],
        set: { fetchedAt: row.fetchedAt, body: row.body },
      });
    return parsed(row.body);
  } catch {
    // Hors ligne ou API indisponible : la dernière réponse, même ancienne, vaut mieux que rien.
    return cached ? parsed(cached.body) : null;
  }
}

/** Rang actuel ; null si le joueur n'a jamais joué de match classé connu. */
export async function loadPlayerRank(
  db: Db,
  accountId: number,
  options: { now: number; fetch?: Fetch },
): Promise<PlayerRank | null> {
  const api = await fromApi(db, accountId, options);
  if (api) return { ...api, source: 'api' };
  const last = await db
    .select({ badge: myMatch.badge, at: myMatch.startTime })
    .from(myMatch)
    .where(and(eq(myMatch.accountId, accountId), isNotNull(myMatch.badge), gt(myMatch.badge, 0)))
    .orderBy(desc(myMatch.startTime))
    .get();
  return last?.badge ? { badge: last.badge, at: last.at, source: 'local' } : null;
}

export interface RankPoint {
  t: number;
  badge: number;
  /** Match, héros joué et résultat : pour l'infobulle de la courbe. */
  matchId?: number;
  heroId?: number;
  outcome?: 'win' | 'loss' | 'other';
}

/** Rang affiché à chaque match classé, du plus ancien au plus récent. */
export async function rankHistory(db: Db, accountId: number): Promise<RankPoint[]> {
  const rows = await db
    .select({
      t: myMatch.startTime,
      badge: myMatch.badge,
      matchId: myMatch.matchId,
      heroId: myMatch.heroId,
      outcome: myMatch.outcome,
    })
    .from(myMatch)
    .where(and(eq(myMatch.accountId, accountId), isNotNull(myMatch.badge), gt(myMatch.badge, 0)))
    .orderBy(myMatch.startTime);
  return rows.map((r) => ({
    t: r.t,
    badge: r.badge ?? 0,
    matchId: r.matchId,
    heroId: r.heroId,
    outcome: r.outcome === 'win' || r.outcome === 'loss' ? r.outcome : 'other',
  }));
}

/**
 * Évolution du rang sur les `days` derniers jours, en crans de sous-rang
 * (docs/08 §4). Base : dernier rang connu avant la fenêtre, sinon le premier
 * de la fenêtre. null si aucun match classé dans la fenêtre.
 */
export function rankChange(
  points: readonly RankPoint[],
  nowSec: number,
  days: number,
): number | null {
  const last = points.at(-1);
  const since = nowSec - days * 86_400;
  if (!last || last.t < since) return null;
  let base = points[0] ?? last;
  for (const p of points) {
    if (p.t > since) break;
    base = p;
  }
  return toOrdinal(last.badge) - toOrdinal(base.badge);
}
