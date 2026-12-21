// Références de la vue Objets (docs/13 §3) : pour un héros, une fourchette de
// paliers et une période, combien de joueurs achètent chaque objet, quand, et avec
// quel résultat. Deux requêtes (≈ 40 Ko), gardées un jour.
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { apiGet, type Fetch } from '../api/client';
import { cacheKey, isDemoScope } from '../api/scope';
import type { Db } from '../db/client';
import { refCache } from '../db/schema';
import { REFERENCE_MATCH_MODE } from '../ingest/normalize';
import { withRetry } from '../meta/reference';

const ROUTE = '/v1/analytics/item-stats';
const DAY = 86_400;

export interface ItemPopulation {
  /** Matchs de ce héros dans la référence, avec ou sans l'objet. */
  matches: number;
  /** Objet → [matchs avec l'objet, défaites, instant moyen du premier achat en s]. */
  items: Record<number, [matches: number, losses: number, buyTimeS: number]>;
}

const itemRow = z.object({
  item_id: z.number(),
  losses: z.number(),
  matches: z.number(),
  avg_buy_time_s: z.number().nullable(),
});
const heroRow = z.object({ hero_id: z.number(), matches: z.number() });

export const ITEM_ROUTE = ROUTE;
export const demoItemKey = (hero: number) => cacheKey({ hero }, true);

export async function loadItemPopulation(
  db: Db,
  query: { hero: number; minTier: number; maxTier: number; since: number },
  options: { now: number; fetch?: Fetch; sleep?: (ms: number) => Promise<void> },
): Promise<ItemPopulation> {
  // Arrondi au jour : la même période relue plus tard dans la journée sert du cache.
  const since = Math.floor(query.since / DAY) * DAY;
  // La démo n'a qu'une référence par héros, quels que soient la période et le palier.
  const params = isDemoScope() ? demoItemKey(query.hero) : cacheKey({ ...query, since });
  const cached = await db
    .select()
    .from(refCache)
    .where(and(eq(refCache.route, ROUTE), eq(refCache.params, params)))
    .get();
  if (cached && options.now - cached.fetchedAt * 1000 < DAY * 1000)
    return JSON.parse(cached.body) as ItemPopulation;
  const common = {
    game_mode: 'normal',
    match_mode: REFERENCE_MATCH_MODE,
    min_average_badge: query.minTier * 10 + 1,
    max_average_badge: query.maxTier * 10 + 6,
    min_unix_timestamp: since,
  };
  const get = (path: string, extra: Record<string, number>) =>
    withRetry(
      () => apiGet(path, { ...common, ...extra }, options.fetch ? { fetch: options.fetch } : {}),
      options.sleep,
    );
  try {
    const [items, heroes] = await Promise.all([
      get(ROUTE, { hero_id: query.hero, min_matches: 1 }),
      get('/v1/analytics/hero-stats', {}),
    ]);
    const total = z
      .array(heroRow)
      .parse(heroes.body)
      .find((h) => h.hero_id === query.hero);
    const value: ItemPopulation = {
      matches: total?.matches ?? 0,
      items: Object.fromEntries(
        z
          .array(itemRow)
          .parse(items.body)
          .map((r) => [r.item_id, [r.matches, r.losses, Math.round(r.avg_buy_time_s ?? 0)]]),
      ),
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
    return value;
  } catch (error) {
    if (cached) return JSON.parse(cached.body) as ItemPopulation;
    throw error;
  }
}
