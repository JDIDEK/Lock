// Profil Steam du compte suivi (docs/09 §3) : nom et avatar pour la carte de
// profil. Une requête par jour au plus ; hors ligne, la dernière réponse.

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { apiGet, type Fetch } from '../api/client';
import { cacheKey } from '../api/scope';
import type { Db } from '../db/client';
import { refCache } from '../db/schema';

const ROUTE = '/v1/players/steam';
const DAY_MS = 86_400_000;
const AVATAR_HOST = 'https://avatars.steamstatic.com/';

const steamBody = z.array(
  z.object({
    account_id: z.number().int(),
    personaname: z.string(),
    avatarmedium: z.string().nullable().optional(),
  }),
);

export interface PlayerProfile {
  name: string;
  /** URL d'avatar, seulement sur l'hôte autorisé par la CSP ; sinon null. */
  avatar: string | null;
}

export async function loadPlayerProfile(
  db: Db,
  accountId: number,
  options: { now: number; fetch?: Fetch },
): Promise<PlayerProfile | null> {
  const params = cacheKey({ account: accountId });
  const cached = await db
    .select()
    .from(refCache)
    .where(and(eq(refCache.route, ROUTE), eq(refCache.params, params)))
    .get();
  const read = (body: string) => JSON.parse(body) as PlayerProfile | null;
  if (cached && options.now - cached.fetchedAt * 1000 < DAY_MS) return read(cached.body);
  try {
    const response = await apiGet(
      ROUTE,
      { account_ids: String(accountId) },
      options.fetch ? { fetch: options.fetch } : {},
    );
    const found = steamBody.parse(response.body).find((p) => p.account_id === accountId);
    const avatar = found?.avatarmedium ?? null;
    const value: PlayerProfile | null = found
      ? {
          name: found.personaname,
          avatar: avatar?.startsWith(AVATAR_HOST) ? avatar : null,
        }
      : null;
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
  } catch {
    return cached ? read(cached.body) : null;
  }
}
