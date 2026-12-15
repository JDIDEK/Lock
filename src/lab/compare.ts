// Comparaison de deux cohortes (docs/04-lab.md §6.4, F17). L'écart et son
// intervalle n'existent que pour deux cohortes disjointes.
import type { Db } from '../db/client';
import { newcombe } from '../stats/core';
import { type LabResult, matchIdsOf, runQuery } from './run';
import type { QuerySpec } from './spec';

export interface Comparison {
  a: LabResult;
  b: LabResult;
  /** Matchs présents dans les deux cohortes. */
  overlap: number;
  /** Écart de taux de victoire A − B ; `null` si recouvrement ou cohorte vide. */
  difference: { diff: number; low: number; high: number } | null;
}

/** Les regroupements sont ignorés : on compare l'ensemble de chaque cohorte. */
const ungrouped = (spec: QuerySpec): QuerySpec => ({ ...spec, groupBy: [] });

export async function compareCohorts(
  db: Db,
  specA: QuerySpec,
  specB: QuerySpec,
): Promise<Comparison> {
  const a = ungrouped(specA);
  const b = ungrouped(specB);
  const [resA, resB, idsA, idsB] = await Promise.all([
    runQuery(db, a),
    runQuery(db, b),
    matchIdsOf(db, a, []),
    matchIdsOf(db, b, []),
  ]);
  const inA = new Set(idsA);
  const overlap = idsB.reduce((n, id) => n + (inA.has(id) ? 1 : 0), 0);
  const oa = resA.overall;
  const ob = resB.overall;
  return {
    a: resA,
    b: resB,
    overlap,
    difference:
      overlap === 0 && oa && ob ? newcombe(oa.wins, oa.matches, ob.wins, ob.matches) : null,
  };
}
