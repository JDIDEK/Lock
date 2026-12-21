// Exécution d'une QuerySpec : effectifs, lignes agrégées et intervalles.
import type { Db } from '../db/client';
import { wilson } from '../stats/core';
import { compileAggregate, compileCounts, compileMatchIds } from './compile';
import type { QuerySpec } from './spec';

export interface LabRow {
  /** Valeurs de regroupement, dans l'ordre de `groupBy` (`null` = inconnu). */
  keys: (number | null)[];
  matches: number;
  wins: number;
  winRate: number;
  low: number;
  high: number;
  kills: number;
  deaths: number;
  assists: number;
  /** (Σ kills + Σ assists) / max(1, Σ morts). */
  kda: number;
  soulsPerMin: number;
}

export interface LabResult {
  /** Matchs de la population (mode, période, N derniers). */
  population: number;
  /** Écartés faute de composition, quand la requête en a besoin. */
  excludedNoLineup: number;
  /** Écartés faute d'objets ou de relevés d'âmes, quand la requête en a besoin. */
  excludedNoDetail: number;
  /** Matchs distincts retenus après conditions. */
  retained: number;
  /** Une ligne sans regroupement ; une par groupe sinon. */
  rows: LabRow[];
  /** Ensemble des matchs retenus, toutes lignes confondues. */
  overall: LabRow | null;
}

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

function toRow(keys: (number | null)[], cells: unknown[]): LabRow {
  const [matches, wins, kills, deaths, assists, soulsPerMin] = cells.map(n) as number[];
  const m = matches ?? 0;
  const w = wins ?? 0;
  const { low, high } = wilson(w, m);
  return {
    keys,
    matches: m,
    wins: w,
    winRate: m ? w / m : 0,
    low,
    high,
    kills: m ? (kills ?? 0) / m : 0,
    deaths: m ? (deaths ?? 0) / m : 0,
    assists: m ? (assists ?? 0) / m : 0,
    kda: ((kills ?? 0) + (assists ?? 0)) / Math.max(1, deaths ?? 0),
    soulsPerMin: soulsPerMin ?? 0,
  };
}

export async function runQuery(db: Db, spec: QuerySpec): Promise<LabResult> {
  const keyCount = spec.groupBy.length;
  const [counts, grouped, overall] = await Promise.all([
    db.values<unknown[]>(compileCounts(spec)),
    db.values<unknown[]>(compileAggregate(spec)),
    keyCount ? db.values<unknown[]>(compileAggregate(spec, [])) : Promise.resolve(null),
  ]);
  const [population, excludedNoLineup, excludedNoDetail, retained] = (counts[0] ?? []).map(n);
  const rows = grouped
    .map((r) =>
      toRow(
        r.slice(0, keyCount).map((k) => (k === null ? null : Number(k))),
        r.slice(keyCount),
      ),
    )
    .filter((r) => r.matches > 0);
  const total = keyCount ? overall?.[0] : grouped[0];
  return {
    population: population ?? 0,
    excludedNoLineup: excludedNoLineup ?? 0,
    excludedNoDetail: excludedNoDetail ?? 0,
    retained: retained ?? 0,
    rows,
    overall: total && n(total[0]) > 0 ? toRow([], total) : null,
  };
}

export async function matchIdsOf(
  db: Db,
  spec: QuerySpec,
  keys: (number | null)[],
): Promise<number[]> {
  const rows = await db.values<[number]>(compileMatchIds(spec, keys));
  return rows.map((r) => Number(r[0]));
}
