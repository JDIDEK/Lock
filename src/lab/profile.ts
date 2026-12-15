// Profil de la vue d'ensemble (F05, docs/05-fin-mvp.md §5) : la requête du Lab
// sans condition, pour que les deux vues ne divergent jamais.
import type { Db } from '../db/client';
import { type LabRow, runQuery } from './run';
import { emptyWhere, type QuerySpec } from './spec';

/** Population par défaut : mode normal, victoire ou défaite, tout l'historique. */
export function profileSpec(accountId: number): QuerySpec {
  return {
    version: 1,
    population: { accountId, mode: 'normal', from: null, to: null, lastN: null },
    where: emptyWhere(),
    groupBy: [],
  };
}

/** `null` : aucun match exploitable, le profil n'a rien à dire. */
export async function profileOf(db: Db, accountId: number): Promise<LabRow | null> {
  return (await runQuery(db, profileSpec(accountId))).overall;
}
