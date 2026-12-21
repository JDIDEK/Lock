// Distributions de référence des repères (docs/07 §3) : par héros, quantiles de
// chaque statistique sur des matchs isolés, pour un mois et un palier de badge
// moyen. Une entrée de cache par (mois, palier), réduite aux statistiques gardées.
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { apiGet, type Fetch } from '../api/client';
import { cacheKey } from '../api/scope';
import type { Db } from '../db/client';
import { refCache } from '../db/schema';
import { REFERENCE_MATCH_MODE } from '../ingest/normalize';
import { isFresh, monthBounds, withRetry } from '../meta/reference';
import { METRICS, type Metric } from './metrics';
import { LEVELS } from './stats';

const ROUTE = '/v1/analytics/player-stats/metrics';

const values = z.object(
  Object.fromEntries(LEVELS.map((l) => [`percentile${l}`, z.number().nullable()])) as Record<
    string,
    z.ZodNullable<z.ZodNumber>
  >,
);
const bucket = z.object({ bucket: z.number() }).catchall(z.unknown());

/** Héros → statistique → 9 quantiles (P1 à P99). */
export type Distributions = Record<number, Partial<Record<Metric, number[]>>>;

function compact(body: unknown): Distributions {
  if (!Array.isArray(body)) throw new Error('distributions illisibles');
  const out: Distributions = {};
  for (const raw of body) {
    const row = bucket.safeParse(raw);
    if (!row.success) continue;
    const hero: Partial<Record<Metric, number[]>> = {};
    for (const metric of METRICS) {
      const v = values.safeParse(row.data[metric]);
      if (!v.success) continue;
      const q = LEVELS.map((l) => v.data[`percentile${l}`]);
      // Un héros sans match dans la tranche renvoie des valeurs nulles : pas de référence.
      if (q.every((x): x is number => typeof x === 'number')) hero[metric] = q as number[];
    }
    out[row.data.bucket] = hero;
  }
  return out;
}

/** Charge (cache ou API) les distributions d'un mois et d'un palier. */
export async function loadDistributions(
  db: Db,
  month: string,
  tier: number,
  options: { now: number; fetch?: Fetch; sleep?: (ms: number) => Promise<void> },
): Promise<Distributions> {
  const params = cacheKey({ month, tier });
  const cached = await db
    .select()
    .from(refCache)
    .where(and(eq(refCache.route, ROUTE), eq(refCache.params, params)))
    .get();
  if (cached && isFresh(month, cached.fetchedAt, options.now))
    return JSON.parse(cached.body) as Distributions;

  const { start, end } = monthBounds(month);
  const response = await withRetry(
    () =>
      apiGet(
        ROUTE,
        {
          bucket: 'hero',
          game_mode: 'normal',
          match_mode: REFERENCE_MATCH_MODE,
          min_average_badge: tier * 10 + 1,
          max_average_badge: tier * 10 + 6,
          min_unix_timestamp: start,
          max_unix_timestamp: end,
        },
        options.fetch ? { fetch: options.fetch } : {},
      ),
    options.sleep,
  ).catch((error: unknown) => {
    // Hors ligne : la référence d'hier vaut mieux qu'une vue vide.
    if (cached) return null;
    throw error;
  });
  if (!response) return JSON.parse(cached?.body ?? '{}') as Distributions;
  const dist = compact(response.body);
  const row = {
    route: ROUTE,
    params,
    fetchedAt: Math.floor(options.now / 1000),
    body: JSON.stringify(dist),
  };
  await db
    .insert(refCache)
    .values(row)
    .onConflictDoUpdate({
      target: [refCache.route, refCache.params],
      set: { fetchedAt: row.fetchedAt, body: row.body },
    });
  return dist;
}
