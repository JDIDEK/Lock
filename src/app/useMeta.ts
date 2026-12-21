// Calcul de la vue Meta pour l'interface : adversaires ou alliés, sur la période
// partagée, plafonnée à 180 jours (une référence par mois et par badge).
import { referenceStart } from '../domain/period';
import type { Relation } from '../meta/cells';
import { computeMeta, type MetaFilter, type MetaResult, NO_FILTER } from '../meta/compute';
import { useApp } from './AppContext';
import { type Resource, useResource } from './resource';
import { appDb } from './useImport';

export function useMeta(relation: Relation, filter: MetaFilter = NO_FILTER): Resource<MetaResult> {
  const { account, version, since, now, matches } = useApp();
  // Compositions importées : seules données dont ce calcul dépend.
  const start = since === null ? null : referenceStart(since, now).since;
  const id = account?.accountId ?? null;
  const ready = id !== null && start !== null && matches.status === 'ready' && !matches.stale;
  return useResource(
    ready ? `meta|${version}|${relation}|${start}|${filter.hero}|${filter.tier}` : null,
    `meta|${id}|${relation}`,
    async (report) =>
      computeMeta(await appDb(), id ?? 0, relation, {
        now: now * 1000,
        since: start ?? 0,
        filter,
        onProgress: (done, pending) => report(done, done + pending),
      }),
  );
}
