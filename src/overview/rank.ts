// Rang réel du joueur (docs/07-rang-et-reperes.md §2) : l'API d'abord, mise en
// cache une heure, sinon le dernier rang affiché dans un match importé.

import { and, desc, eq, gt, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { apiGet, type Fetch } from '../api/client';
import { cacheKey } from '../api/scope';
import type { Db } from '../db/client';
import { myMatch, refCache } from '../db/schema';
import { toOrdinal } from '../meta/badges';
import { cachedAsset } from '../meta/heroes';

const ROUTE = '/v1/players/rank';
const HOUR_MS = 3_600_000;

const rankBody = z.object({
  badge: z.number().int(),
  last_match: z
    .object({
      match_id: z.number(),
      start_time: z.number(),
      player_rank_final_flat_progress: z.number().int().nullable().optional(),
      rank_interval: z.number().int().nullable().optional(),
    })
    .nullable()
    .optional(),
});

/** Total de points après le dernier match classé connu de l'API (docs/12 §1). */
export interface RankAnchor {
  matchId: number;
  points: number;
  /** Intervalle de saison (`rank_interval`). */
  interval: number;
}

export interface PlayerRank {
  /** `palier × 10 + sous-rang`. */
  badge: number;
  /** Début du match classé d'où vient le rang, secondes Unix ; null si inconnu. */
  at: number | null;
  /** `api` : rang à jour ; `local` : dernier match classé importé (hors ligne). */
  source: 'api' | 'local';
  /** Ancre des points de rang ; null hors ligne ou si l'API ne la donne pas. */
  anchor: RankAnchor | null;
}

interface Cached {
  badge: number;
  at: number | null;
  /** Absent des caches écrits avant docs/12. */
  anchor?: RankAnchor | null;
}

async function fromApi(
  db: Db,
  accountId: number,
  options: { now: number; fetch?: Fetch },
): Promise<Cached | null> {
  const params = cacheKey({ account: accountId });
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
    const last = body.last_match;
    const value: Cached = {
      badge: body.badge,
      at: last?.start_time ?? null,
      anchor:
        last && last.player_rank_final_flat_progress != null && last.rank_interval != null
          ? {
              matchId: last.match_id,
              points: last.player_rank_final_flat_progress,
              interval: last.rank_interval,
            }
          : null,
    };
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
  if (api) return { badge: api.badge, at: api.at, source: 'api', anchor: api.anchor ?? null };
  const last = await db
    .select({ badge: myMatch.badge, at: myMatch.startTime })
    .from(myMatch)
    .where(and(eq(myMatch.accountId, accountId), isNotNull(myMatch.badge), gt(myMatch.badge, 0)))
    .orderBy(desc(myMatch.startTime))
    .get();
  return last?.badge ? { badge: last.badge, at: last.at, source: 'local', anchor: null } : null;
}

export interface RankPoint {
  t: number;
  badge: number;
  /** Match, héros joué et résultat : pour l'infobulle de la courbe. */
  matchId?: number;
  heroId?: number;
  outcome?: 'win' | 'loss' | 'other';
  /** Gain ou perte de points du match (`ranked_delta`). */
  delta?: number | null;
  /** Total de points après le match, reconstruit par `rankPoints` (docs/12). */
  points?: number;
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
      delta: myMatch.rankedDelta,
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
    delta: r.delta,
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

// --- Points de rang (docs/12-points-de-rang.md) ---

/** Intervalle de saison classée et sa grille de points. */
export interface RankedInterval {
  interval: number;
  /** Bornes, secondes Unix. */
  start: number;
  end: number;
  /** Points de chaque sous-rang d'un palier (saison 2 : 1 000 × 5 puis 1 500). */
  subRankXp: number[];
}

const seasonAsset = z.object({
  intervals: z.array(
    z.object({ interval: z.number(), start_timestamp: z.number(), end_timestamp: z.number() }),
  ),
  rank_info: z.array(z.object({ sub_rank_xp: z.array(z.number()).optional() }).passthrough()),
});

/** Intervalles des saisons classées, en cache une semaine comme les autres assets. */
export async function loadRankedSeasons(
  db: Db,
  options: { now?: number; fetch?: Fetch } = {},
): Promise<RankedInterval[]> {
  return cachedAsset(
    db,
    '/v1/assets/ranked-seasons',
    (list) =>
      list.flatMap((raw) => {
        const r = seasonAsset.safeParse(raw);
        if (!r.success) return [];
        const xp = r.data.rank_info.find((i) => i.sub_rank_xp)?.sub_rank_xp;
        if (xp?.length !== 6) return [];
        return r.data.intervals.map((i) => ({
          interval: i.interval,
          start: i.start_timestamp,
          end: i.end_timestamp,
          subRankXp: xp,
        }));
      }),
    options,
  );
}

/** Premier palier dont les sous-rangs ne suivent pas les points (Eternus, docs/12 §2). */
export const TOP_TIER = 11;

/** Points au début du sous-rang `sub` (1 à 6) du palier `tier` (1 à 11). */
export function pointsAt(tier: number, sub: number, subRankXp: readonly number[]): number {
  const size = subRankXp.reduce((a, b) => a + b, 0);
  let points = (tier - 1) * size;
  for (let s = 1; s < sub; s++) points += subRankXp[s - 1] ?? 0;
  return points;
}

/** Badge que donnent `points` sous Eternus ; `TOP_TIER × 10 + 1` au-delà. */
export function badgeAt(points: number, subRankXp: readonly number[]): number {
  const size = subRankXp.reduce((a, b) => a + b, 0);
  const tier = Math.max(1, Math.floor(points / size) + 1);
  if (tier >= TOP_TIER) return TOP_TIER * 10 + 1;
  let rest = points - (tier - 1) * size;
  let sub = 1;
  while (sub < 6 && rest >= (subRankXp[sub - 1] ?? Infinity)) {
    rest -= subRankXp[sub - 1] ?? 0;
    sub++;
  }
  return tier * 10 + sub;
}

/**
 * Points acquis dans la division : sous Eternus, depuis le début du sous-rang
 * (`size` = points du sous-rang) ; dans Eternus, depuis le début du palier,
 * ses sous-rangs ne suivant pas les points (`size` = null).
 */
export function divisionProgress(
  points: number,
  subRankXp: readonly number[],
): { badge: number; into: number; size: number | null } {
  const badge = badgeAt(points, subRankXp);
  const tier = Math.floor(badge / 10);
  const sub = badge % 10;
  const into = points - pointsAt(tier, tier >= TOP_TIER ? 1 : sub, subRankXp);
  return { badge, into, size: tier >= TOP_TIER ? null : (subRankXp[sub - 1] ?? null) };
}

/**
 * Total de points après chaque match classé de l'intervalle en cours,
 * reconstruit depuis l'ancre en retranchant les `ranked_delta` (docs/12 §2).
 * null si l'ancre manque, si un écart dépasse un sous-rang sous Eternus
 * (match manquant probable) ou s'il reste moins de deux matchs.
 */
export function rankPoints(
  history: readonly RankPoint[],
  anchor: RankAnchor | null,
  seasons: readonly RankedInterval[],
): { points: RankPoint[]; season: RankedInterval } | null {
  if (!anchor) return null;
  const season = seasons.find((s) => s.interval === anchor.interval);
  if (!season) return null;
  const at = history.findIndex((p) => p.matchId === anchor.matchId);
  if (at < 0) return null;
  const inSeason = (p: RankPoint) => p.t >= season.start && p.t < season.end;

  // Du match d'ancrage vers le passé, puis vers les matchs plus récents s'il y en a.
  const total = new Map<number, number>([[at, anchor.points]]);
  for (let i = at; i > 0; i--) {
    const p = history[i];
    const prev = history[i - 1];
    if (!p || !prev || p.delta == null || !inSeason(prev)) break;
    total.set(i - 1, (total.get(i) ?? 0) - p.delta);
  }
  for (let i = at + 1; i < history.length; i++) {
    const p = history[i];
    if (!p || p.delta == null || !inSeason(p)) break;
    total.set(i, (total.get(i - 1) ?? 0) + p.delta);
  }
  const points = [...total.entries()]
    .sort((a, b) => a[0] - b[0])
    .flatMap(([i, value]) => {
      const p = history[i];
      return p ? [{ ...p, points: value }] : [];
    });
  if (points.length < 2) return null;

  const below = points.filter((p) => Math.floor(p.badge / 10) < TOP_TIER);
  const consistent = below.every(
    (p) => Math.abs(toOrdinal(badgeAt(p.points ?? 0, season.subRankXp)) - toOrdinal(p.badge)) <= 1,
  );
  return consistent ? { points, season } : null;
}

/** Points gagnés ou perdus sur les `days` derniers jours ; null sans match dans la fenêtre. */
export function pointsChange(
  points: readonly RankPoint[],
  nowSec: number,
  days: number,
): number | null {
  const since = nowSec - days * 86_400;
  const inWindow = points.filter((p) => p.t > since);
  if (inWindow.length === 0) return null;
  return inWindow.reduce((sum, p) => sum + (p.delta ?? 0), 0);
}
