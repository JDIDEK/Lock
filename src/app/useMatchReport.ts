// Tout ce qu'il faut pour relire un match (docs/13 §3) : son détail, son déroulé et
// sa place parmi les matchs qui l'ont précédé. Un match donne toujours le même
// débrief, quelle que soit la période affichée ailleurs.
import { useMemo } from 'react';
import { type Debrief, debriefMatch, HABIT_MATCHES } from '../analysis/debrief';
import { scoreMatches } from '../analysis/progression';
import { type BenchPoint, computeBench, isBenchable } from '../benchmarks/compute';
import { loadMatchDetail, type MatchDetail, type MatchRow } from '../matches/data';
import { useApp } from './AppContext';
import { type Resource, useResource } from './resource';
import { appDb } from './useImport';

export function useMatchDetail(row: MatchRow): Resource<MatchDetail> {
  const { version } = useApp();
  return useResource(`detail|${version}|${row.matchId}`, `detail|${row.matchId}`, async () =>
    loadMatchDetail(await appDb(), row),
  );
}

export interface MatchPlay {
  /** Place parmi les matchs d'avant ; null sans assez d'historique. */
  debrief: Debrief | null;
  /** Percentiles de ce match face aux joueurs du même héros, du même rang et du même mois. */
  points: BenchPoint[];
}

/** `null` : ce match ne peut pas être situé (mode, rang ou référence absents). */
export function useMatchPlay(row: MatchRow): Resource<MatchPlay | null> {
  const { matches, version, now } = useApp();
  const rows = matches.status === 'ready' ? matches.value : null;
  const kept = useMemo(() => {
    if (!rows) return null;
    if (!isBenchable(row)) return [];
    const before = rows.filter((r) => isBenchable(r) && r.startTime < row.startTime);
    return [row, ...before.slice(0, HABIT_MATCHES)];
  }, [rows, row]);
  return useResource(
    kept === null ? null : `play|${version}|${row.matchId}`,
    `play|${row.matchId}`,
    async (report) => {
      if (!kept?.length) return null;
      const { points } = await computeBench(await appDb(), kept, {
        now: now * 1000,
        onProgress: report,
      });
      const mine = points.filter((p) => p.matchId === row.matchId);
      if (mine.length === 0) return null;
      return { debrief: debriefMatch(row.matchId, scoreMatches(points), points), points: mine };
    },
  );
}
