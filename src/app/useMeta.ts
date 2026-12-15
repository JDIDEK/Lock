// Calcul de la vue Meta pour l'interface : à la demande, gardé en mémoire tant
// que les données importées ne changent pas.
import { useEffect, useState } from 'react';
import type { Relation } from '../meta/cells';
import { computeMeta, type MetaFilter, type MetaResult } from '../meta/compute';
import { type Hero, loadHeroes } from '../meta/heroes';
import { lastBigPatch, loadBigPatches } from '../meta/patches';
import { appDb } from './useImport';

/** Périodes proposées (docs/05-fin-mvp.md §2) : chaque mois en plus coûte des téléchargements. */
export type MetaPeriod = 30 | 90 | 'patch';
export const PERIODS: readonly MetaPeriod[] = [30, 90, 'patch'];

/** Résultats déjà calculés, partagés entre les onglets (les erreurs ne sont pas gardées). */
const cache = new Map<string, MetaState>();

export type MetaState =
  | { status: 'loading'; done: number; total: number }
  | { status: 'error' }
  /** Aucune date de gros patch connue (jamais en ligne depuis l'installation). */
  | { status: 'no-patch' }
  | {
      status: 'ready';
      result: MetaResult;
      heroes: Map<number, Hero>;
      period: MetaPeriod;
      /** Début de la période, secondes Unix. */
      since: number;
    };

async function sinceOf(period: MetaPeriod, now: number): Promise<number | null> {
  if (period !== 'patch') return Math.floor(now / 1000) - period * 86_400;
  return lastBigPatch(await loadBigPatches(await appDb()), now / 1000);
}

/**
 * `dataVersion` change quand un import se termine : le calcul est alors refait
 * (les références déjà téléchargées viennent du cache local).
 */
export function useMeta(
  accountId: number,
  relation: Relation,
  dataVersion: string,
  retry: number,
  period: MetaPeriod,
  filter: MetaFilter,
) {
  const key = `${accountId}|${relation}|${dataVersion}|${period}|${filter.hero}|${filter.tier}`;
  const [state, setState] = useState<MetaState>(
    () => cache.get(key) ?? { status: 'loading', done: 0, total: 0 },
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `retry` relance volontairement le calcul après une erreur ; `key` résume les autres paramètres.
  useEffect(() => {
    const hit = cache.get(key);
    if (hit) {
      setState(hit);
      return;
    }
    let cancelled = false;
    setState({ status: 'loading', done: 0, total: 0 });
    void (async () => {
      try {
        const now = Date.now();
        const since = await sinceOf(period, now);
        if (since === null) {
          if (!cancelled) setState({ status: 'no-patch' });
          return;
        }
        const db = await appDb();
        const [heroes, result] = await Promise.all([
          loadHeroes(db),
          computeMeta(db, accountId, relation, {
            now,
            since,
            filter,
            onProgress: (done, pending) => {
              if (!cancelled) setState({ status: 'loading', done, total: done + pending });
            },
          }),
        ]);
        const ready: MetaState = { status: 'ready', result, heroes, period, since };
        cache.set(key, ready);
        if (!cancelled) setState(ready);
      } catch (error) {
        console.error('vue Meta :', error);
        if (!cancelled) setState({ status: 'error' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, retry]);

  return state;
}
