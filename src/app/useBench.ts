// Percentiles de mes matchs (docs/07, docs/13 §3), calculés une fois pour toutes
// les vues : Vue d'ensemble, Coach, Progression, Dossier héros, Repères, Débrief.
import { useMemo } from 'react';
import { type ScoredMatch, scoreMatches } from '../analysis/progression';
import { type BenchData, computeBench, isBenchable } from '../benchmarks/compute';
import { REFERENCE_MAX_DAYS } from '../domain/period';
import type { MatchRow } from '../matches/data';
import { useApp } from './AppContext';
import { type Resource, useResource } from './resource';
import { appDb } from './useImport';

const DAY = 86_400;
/** « 30 derniers contre 30 d'avant » : toujours couvert, même après une longue pause. */
const ALWAYS = 60;

/** Matchs à situer : les 90 derniers jours (180 si demandé), et au moins 60 matchs. */
export function benchRows(
  rows: readonly MatchRow[],
  since: number,
  now: number,
  wide: boolean,
): MatchRow[] {
  const floor = now - REFERENCE_MAX_DAYS * DAY;
  const start = wide ? floor : Math.max(floor, Math.min(since, now - 90 * DAY));
  const kept = rows.filter(isBenchable);
  return kept.filter((r, i) => i < ALWAYS || r.startTime >= start);
}

export interface Bench extends BenchData {
  scored: ScoredMatch[];
}

/** `wide` : remonte à 180 jours, pour comparer 90 jours aux 90 d'avant. */
export function useBench(wide = false): Resource<Bench> {
  const { matches, version, since, now, account } = useApp();
  const rows = matches.status === 'ready' && !matches.stale ? matches.value : null;
  const kept = useMemo(
    () => (rows ? benchRows(rows, since ?? now, now, wide) : null),
    [rows, since, now, wide],
  );
  const first = kept?.at(-1)?.matchId ?? 0;
  return useResource(
    kept === null ? null : `bench|${version}|${kept.length}|${first}`,
    `bench|${account?.accountId}`,
    async (report) => {
      const data = await computeBench(await appDb(), kept ?? [], {
        now: now * 1000,
        onProgress: report,
      });
      return { ...data, scored: scoreMatches(data.points) };
    },
  );
}
