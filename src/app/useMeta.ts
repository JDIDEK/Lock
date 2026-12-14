// Calcul de la vue Meta pour l'interface : à la demande, gardé en mémoire tant
// que les données importées ne changent pas.
import { useEffect, useState } from 'react';
import type { Relation } from '../meta/cells';
import { computeMeta, DEFAULT_PERIOD_DAYS, type MetaResult } from '../meta/compute';
import { type Hero, loadHeroes } from '../meta/heroes';
import { appDb } from './useImport';

/** Résultats déjà calculés, partagés entre les onglets (les erreurs ne sont pas gardées). */
const cache = new Map<string, MetaState>();

export type MetaState =
  | { status: 'loading'; done: number; total: number }
  | { status: 'error' }
  | { status: 'ready'; result: MetaResult; heroes: Map<number, Hero>; days: number };

/**
 * `dataVersion` change quand un import se termine : le calcul est alors refait
 * (les références déjà téléchargées viennent du cache local).
 */
export function useMeta(accountId: number, relation: Relation, dataVersion: string, retry: number) {
  const [state, setState] = useState<MetaState>(
    () =>
      cache.get(`${accountId}|${relation}|${dataVersion}`) ?? {
        status: 'loading',
        done: 0,
        total: 0,
      },
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `retry` relance volontairement le calcul après une erreur.
  useEffect(() => {
    const key = `${accountId}|${relation}|${dataVersion}`;
    const hit = cache.get(key);
    if (hit) {
      setState(hit);
      return;
    }
    let cancelled = false;
    setState({ status: 'loading', done: 0, total: 0 });
    void (async () => {
      try {
        const db = await appDb();
        const [heroes, result] = await Promise.all([
          loadHeroes(db),
          computeMeta(db, accountId, relation, {
            onProgress: (done, pending) => {
              if (!cancelled) setState({ status: 'loading', done, total: done + pending });
            },
          }),
        ]);
        const ready: MetaState = { status: 'ready', result, heroes, days: DEFAULT_PERIOD_DAYS };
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
  }, [accountId, relation, dataVersion, retry]);

  return state;
}
