// Dates des gros patchs (filtre « depuis le dernier gros patch », docs/05-fin-mvp.md §2).
import { z } from 'zod';
import type { Db } from '../db/client';
import { type AssetOptions, cachedAsset } from './heroes';

const DAY_MS = 86_400_000;
const isoDate = z.string().datetime({ offset: true });

/** Gros patchs connus, en secondes Unix ; relus une fois par jour, cache gardé hors ligne. */
export async function loadBigPatches(db: Db, options: AssetOptions = {}): Promise<number[]> {
  return cachedAsset(
    db,
    '/v1/patches/big-days',
    (list) =>
      list.flatMap((raw) => {
        const r = isoDate.safeParse(raw);
        return r.success ? [Math.floor(Date.parse(r.data) / 1000)] : [];
      }),
    { maxAgeMs: DAY_MS, ...options },
  );
}

/** Le plus récent gros patch déjà sorti à `nowS` ; `null` si aucun n'est connu. */
export function lastBigPatch(patches: readonly number[], nowS: number): number | null {
  const past = patches.filter((p) => p <= nowS);
  return past.length ? Math.max(...past) : null;
}
