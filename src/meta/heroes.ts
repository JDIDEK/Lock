// Assets de l'API (noms et portraits des héros, noms des rangs), gardés en
// cache compact dans `ref_cache` et relus une fois par semaine.
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { apiGet, type Fetch } from '../api/client';
import { cacheKey } from '../api/scope';
import type { Db } from '../db/client';
import { refCache } from '../db/schema';

export interface Hero {
  id: number;
  name: string;
  /** Petit portrait (webp), absent pour certains héros en développement. */
  icon: string | null;
  /** Carte verticale haute résolution (webp), pour les dossiers et en-têtes. */
  card?: string | null;
  /** Décor du héros (webp), pour les en-têtes de dossier. */
  background?: string | null;
}

/** Les assets changent avec les patchs : une relecture par semaine suffit. */
const MAX_AGE_MS = 7 * 86_400_000;

export type AssetOptions = { now?: number; fetch?: Fetch; maxAgeMs?: number };

/** Lit un asset en cache, le télécharge s'il est absent ou périmé ; hors ligne, garde le cache. */
export async function cachedAsset<T>(
  db: Db,
  route: string,
  parse: (body: unknown[]) => T[],
  options: AssetOptions,
): Promise<T[]> {
  const now = options.now ?? Date.now();
  const params = cacheKey({});
  const cached = await db
    .select()
    .from(refCache)
    .where(and(eq(refCache.route, route), eq(refCache.params, params)))
    .get();
  if (cached && now - cached.fetchedAt * 1000 < (options.maxAgeMs ?? MAX_AGE_MS))
    return JSON.parse(cached.body) as T[];
  try {
    const response = await apiGet(route, {}, options.fetch ? { fetch: options.fetch } : {});
    const items = parse(Array.isArray(response.body) ? response.body : []);
    const row = {
      route,
      params,
      fetchedAt: Math.floor(now / 1000),
      body: JSON.stringify(items),
    };
    await db
      .insert(refCache)
      .values(row)
      .onConflictDoUpdate({
        target: [refCache.route, refCache.params],
        set: { fetchedAt: row.fetchedAt, body: row.body },
      });
    return items;
  } catch {
    // Hors ligne : un cache périmé vaut mieux que des numéros.
    return cached ? (JSON.parse(cached.body) as T[]) : [];
  }
}

const heroAsset = z.object({
  id: z.number(),
  name: z.string(),
  images: z
    .object({
      icon_image_small_webp: z.string().url().optional(),
      icon_hero_card_webp: z.string().url().optional(),
      background_image_webp: z.string().url().optional(),
    })
    .optional(),
});

export async function loadHeroes(db: Db, options: AssetOptions = {}): Promise<Map<number, Hero>> {
  const parse = (list: unknown[]) =>
    list.flatMap((raw) => {
      const r = heroAsset.safeParse(raw);
      return r.success
        ? [
            {
              id: r.data.id,
              name: r.data.name,
              icon: r.data.images?.icon_image_small_webp ?? null,
              card: r.data.images?.icon_hero_card_webp ?? null,
              background: r.data.images?.background_image_webp ?? null,
            },
          ]
        : [];
    });
  let heroes = await cachedAsset(db, '/v1/assets/heroes', parse, options);
  // Cache écrit avant l'ajout des décors de héros : renouvelé une fois.
  if (heroes.length > 0 && heroes.every((h) => h.background === undefined))
    heroes = await cachedAsset(db, '/v1/assets/heroes', parse, { ...options, maxAgeMs: 0 });
  return new Map(heroes.map((h) => [h.id, h]));
}

const rankAsset = z.object({
  tier: z.number(),
  name: z.string(),
  images: z.object({ large_webp: z.string().url().optional() }).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .catch(undefined),
});

interface Rank {
  tier: number;
  name: string;
  /** Emblème du palier (webp, sans le chiffre du sous-rang). */
  image?: string | null;
  /** Couleur officielle du palier (#rrggbb). */
  color?: string | null;
}

async function rankList(db: Db, options: AssetOptions): Promise<Rank[]> {
  const parse = (list: unknown[]) =>
    list.flatMap((raw) => {
      const r = rankAsset.safeParse(raw);
      return r.success
        ? [
            {
              tier: r.data.tier,
              name: r.data.name,
              image: r.data.images?.large_webp ?? null,
              color: r.data.color ?? null,
            },
          ]
        : [];
    });
  const ranks = await cachedAsset(db, '/v1/assets/ranks', parse, options);
  // Cache écrit avant l'ajout des emblèmes ou des couleurs : on le renouvelle une fois.
  if (ranks.length > 0 && ranks.every((r) => r.image === undefined || r.color === undefined))
    return cachedAsset(db, '/v1/assets/ranks', parse, { ...options, maxAgeMs: 0 });
  return ranks;
}

/** Noms des paliers de rang (0 à 11). Un badge vaut palier × 10 + sous-rang. */
export async function loadRanks(db: Db, options: AssetOptions = {}): Promise<Map<number, string>> {
  return new Map((await rankList(db, options)).map((r) => [r.tier, r.name]));
}

/** Emblèmes des paliers de rang, par palier. */
export async function loadRankEmblems(
  db: Db,
  options: AssetOptions = {},
): Promise<Map<number, string>> {
  return new Map(
    (await rankList(db, options)).flatMap((r) => (r.image ? [[r.tier, r.image] as const] : [])),
  );
}

/** Couleur officielle de chaque palier de rang (#rrggbb). */
export async function loadRankColors(
  db: Db,
  options: AssetOptions = {},
): Promise<Map<number, string>> {
  return new Map(
    (await rankList(db, options)).flatMap((r) => (r.color ? [[r.tier, r.color] as const] : [])),
  );
}

/** « Emissary 4 » ; le numéro seul si le nom du palier est inconnu. */
export function badgeLabel(badge: number, ranks: ReadonlyMap<number, string>): string {
  const name = ranks.get(Math.floor(badge / 10));
  return name ? `${name} ${badge % 10}` : String(badge);
}
