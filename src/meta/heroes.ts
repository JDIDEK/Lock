// Noms et portraits des héros (assets de l'API), gardés en cache compact.
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { apiGet, type Fetch } from '../api/client';
import type { Db } from '../db/client';
import { refCache } from '../db/schema';

export interface Hero {
  id: number;
  name: string;
  /** Petit portrait (webp), absent pour certains héros en développement. */
  icon: string | null;
}

const ROUTE = '/v1/assets/heroes';
const PARAMS = '{}';
/** Les héros changent avec les patchs : une relecture par semaine suffit. */
const MAX_AGE_MS = 7 * 86_400_000;

const heroAsset = z.object({
  id: z.number(),
  name: z.string(),
  images: z.object({ icon_image_small_webp: z.string().url().optional() }).optional(),
});

export async function loadHeroes(
  db: Db,
  options: { now?: number; fetch?: Fetch } = {},
): Promise<Map<number, Hero>> {
  const now = options.now ?? Date.now();
  const cached = await db
    .select()
    .from(refCache)
    .where(and(eq(refCache.route, ROUTE), eq(refCache.params, PARAMS)))
    .get();
  let heroes: Hero[] | null =
    cached && now - cached.fetchedAt * 1000 < MAX_AGE_MS
      ? (JSON.parse(cached.body) as Hero[])
      : null;

  if (!heroes) {
    try {
      const response = await apiGet(ROUTE, {}, options.fetch ? { fetch: options.fetch } : {});
      const list = Array.isArray(response.body) ? response.body : [];
      heroes = list.flatMap((raw) => {
        const r = heroAsset.safeParse(raw);
        return r.success
          ? [
              {
                id: r.data.id,
                name: r.data.name,
                icon: r.data.images?.icon_image_small_webp ?? null,
              },
            ]
          : [];
      });
      const row = {
        route: ROUTE,
        params: PARAMS,
        fetchedAt: Math.floor(now / 1000),
        body: JSON.stringify(heroes),
      };
      await db
        .insert(refCache)
        .values(row)
        .onConflictDoUpdate({
          target: [refCache.route, refCache.params],
          set: { fetchedAt: row.fetchedAt, body: row.body },
        });
    } catch {
      // Hors ligne : un cache périmé vaut mieux que des numéros.
      heroes = cached ? (JSON.parse(cached.body) as Hero[]) : [];
    }
  }
  return new Map(heroes.map((h) => [h.id, h]));
}
