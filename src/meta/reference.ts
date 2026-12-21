// Téléchargement et cache des références de population (docs/02-vue-meta.md §2).
// Une entrée par (route, mois, badge), gardée sous forme compacte.
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { ApiError, type ApiErrorKind, apiGet, type Fetch } from '../api/client';
import { cacheKey } from '../api/scope';
import type { Db } from '../db/client';
import { refCache } from '../db/schema';
import { REFERENCE_MATCH_MODE } from '../ingest/normalize';
import type { PairCount, PopulationCounts, Relation } from './cells';

const ROUTES: Record<Relation, string> = {
  enemy: '/v1/analytics/hero-counter-stats',
  ally: '/v1/analytics/hero-synergy-stats',
};

const counterRow = z.object({
  hero_id: z.number(),
  enemy_hero_id: z.number(),
  wins: z.number(),
  matches_played: z.number(),
});
const synergyRow = z.object({
  hero_id1: z.number(),
  hero_id2: z.number(),
  wins: z.number(),
  matches_played: z.number(),
});

/** Paires compactes : [héros, autre, victoires, matchs]. */
export type Compact = [number, number, number, number][];

/** « 2026-11 » → bornes du mois en secondes UTC (fin incluse). */
export function monthBounds(month: string): { start: number; end: number } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const start = Date.UTC(y, m - 1, 1) / 1000;
  const end = Date.UTC(y, m, 1) / 1000 - 1;
  return { start, end };
}

export const monthOf = (unixSeconds: number): string =>
  new Date(unixSeconds * 1000).toISOString().slice(0, 7);

const DAY_MS = 86_400_000;

/**
 * Un mois lu après sa fin ne change plus. Lu en cours de mois, il est incomplet :
 * à relire une fois par jour, et une dernière fois après sa fin.
 */
export function isFresh(month: string, fetchedAt: number, nowMs: number): boolean {
  return fetchedAt > monthBounds(month).end || nowMs - fetchedAt * 1000 < DAY_MS;
}

export type CachedRef = typeof refCache.$inferSelect;

/** Références d'une route déjà en cache, par paramètres. */
export async function readRefs(
  db: Db,
  route: string,
  params: readonly string[],
): Promise<Map<string, CachedRef>> {
  if (params.length === 0) return new Map();
  const rows = await db
    .select()
    .from(refCache)
    .where(and(eq(refCache.route, route), inArray(refCache.params, [...params])))
    .all();
  return new Map(rows.map((r) => [r.params, r]));
}

/** Contenu du cache s'il est encore à jour, sinon null. */
export const freshRef = (cached: CachedRef | undefined, month: string, nowMs: number): unknown =>
  cached && isFresh(month, cached.fetchedAt, nowMs) ? JSON.parse(cached.body) : null;

function compact(relation: Relation, body: unknown): Compact {
  if (!Array.isArray(body)) throw new Error('référence de population illisible');
  const out: Compact = [];
  for (const raw of body) {
    if (relation === 'enemy') {
      const r = counterRow.safeParse(raw);
      if (r.success)
        out.push([r.data.hero_id, r.data.enemy_hero_id, r.data.wins, r.data.matches_played]);
    } else {
      const r = synergyRow.safeParse(raw);
      // Paire non ordonnée : on la range dans les deux sens.
      if (r.success) {
        out.push([r.data.hero_id1, r.data.hero_id2, r.data.wins, r.data.matches_played]);
        out.push([r.data.hero_id2, r.data.hero_id1, r.data.wins, r.data.matches_played]);
      }
    }
  }
  return out;
}

/**
 * Attentes entre deux essais d'une référence. L'API répond parfois en 10 s et
 * renvoie alors des 504 (sans CORS, donc vus comme des coupures réseau dans la
 * webview) : constaté le 14/12/2026. Seule une requête refusée (4xx) est définitive.
 */
const FINAL: ReadonlySet<ApiErrorKind> = new Set(['client', 'offline']);
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000];
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function withRetry<T>(
  run: () => Promise<T>,
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt];
      const final = error instanceof ApiError && FINAL.has(error.kind);
      // PC hors ligne : attendre 17 s ne ramènerait rien, autant le dire tout de suite.
      if (delay === undefined || final || globalThis.navigator?.onLine === false) throw error;
      const retryAfter = error instanceof ApiError ? (error.retryAfterS ?? 0) * 1000 : 0;
      await sleep(Math.max(delay, retryAfter));
    }
  }
}

export interface PairSlice {
  month: string;
  badge: number;
}

/** Toutes les tranches déjà en cache, lues en une requête ; à passer à `loadPairs`. */
export async function cachedPairs(
  db: Db,
  relation: Relation,
  slices: readonly PairSlice[],
): Promise<(s: PairSlice) => CachedRef | undefined> {
  const params = ({ month, badge }: PairSlice) => cacheKey({ month, badge });
  const rows = await readRefs(db, ROUTES[relation], slices.map(params));
  return (s) => rows.get(params(s));
}

/** Télécharge les paires d'un mois et d'un badge ; hors ligne, l'ancien `cached` sert. */
export async function loadPairs(
  db: Db,
  relation: Relation,
  { month, badge }: PairSlice,
  cached: CachedRef | undefined,
  options: { now: number; fetch?: Fetch; sleep?: (ms: number) => Promise<void> },
): Promise<Compact> {
  const route = ROUTES[relation];
  const params = cacheKey({ month, badge });

  const { start, end } = monthBounds(month);
  const response = await withRetry(
    () =>
      apiGet(
        route,
        {
          min_average_badge: badge,
          max_average_badge: badge,
          min_unix_timestamp: start,
          max_unix_timestamp: end,
          same_lane_filter: false,
          min_matches: 1,
          game_mode: 'normal',
          match_mode: REFERENCE_MATCH_MODE,
        },
        options.fetch ? { fetch: options.fetch } : {},
      ),
    options.sleep ?? defaultSleep,
  ).catch((error: unknown) => {
    // Hors ligne : la référence d'hier vaut mieux qu'une vue vide.
    if (cached) return null;
    throw error;
  });
  if (!response) return JSON.parse(cached?.body ?? '[]') as Compact;
  const pairs = compact(relation, response.body);
  const row = {
    route,
    params,
    fetchedAt: Math.floor(options.now / 1000),
    body: JSON.stringify(pairs),
  };
  await db
    .insert(refCache)
    .values(row)
    .onConflictDoUpdate({
      target: [refCache.route, refCache.params],
      set: { fetchedAt: row.fetchedAt, body: row.body },
    });
  return pairs;
}

/**
 * Combien de fois un même match apparaît quand on somme les paires d'un héros
 * `other` sur tous les autres héros : 6 adversaires face à lui, ou 5 alliés à
 * ses côtés. Mesuré le 08/12/2026 (Emissary 4, novembre) : somme des paires =
 * 6,0 × et 5,0 × les matchs de `hero-stats`, exactement.
 */
const PAIRS_PER_MATCH: Record<Relation, number> = { enemy: 6, ally: 5 };

/** Comptes de population en mémoire, alimentés au fil des téléchargements. */
export class PopulationStore implements PopulationCounts {
  private readonly pairs = new Map<string, Map<string, PairCount>>();
  private readonly totals = new Map<string, Map<number, PairCount>>();

  constructor(private readonly relation: Relation) {}

  get size(): number {
    return this.pairs.size;
  }

  has(month: string, badge: number): boolean {
    return this.pairs.has(`${month}|${badge}`);
  }

  add(month: string, badge: number, rows: Compact): void {
    const pairs = new Map<string, PairCount>();
    const totals = new Map<number, PairCount>();
    for (const [hero, other, wins, matches] of rows) {
      pairs.set(`${hero}|${other}`, { wins, matches });
      const t = totals.get(other) ?? { wins: 0, matches: 0 };
      t.wins += wins;
      t.matches += matches;
      totals.set(other, t);
    }
    // Ramené en matchs : sinon n serait gonflé 6 fois et la variance sous-estimée.
    const k = PAIRS_PER_MATCH[this.relation];
    for (const t of totals.values()) {
      t.wins /= k;
      t.matches /= k;
    }
    this.pairs.set(`${month}|${badge}`, pairs);
    this.totals.set(`${month}|${badge}`, totals);
  }

  pair(month: string, badge: number, hero: number, other: number): PairCount | undefined {
    const table = this.pairs.get(`${month}|${badge}`);
    if (!table) return undefined;
    return table.get(`${hero}|${other}`) ?? { wins: 0, matches: 0 };
  }

  anyHero(month: string, badge: number, other: number): PairCount | undefined {
    const table = this.totals.get(`${month}|${badge}`);
    if (!table) return undefined;
    return table.get(other) ?? { wins: 0, matches: 0 };
  }
}
