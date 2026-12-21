// Lecture d'ensemble partagée par la Vue d'ensemble et le Coach : tendances des 30
// derniers matchs, priorités, points forts. Mêmes calculs, donc mêmes conclusions.
import { useMemo } from 'react';
import { buildCoach, type CoachReport } from '../analysis/coach';
import { compareDimensions, type DimensionTrend, splitWindows } from '../analysis/progression';
import { useApp } from './AppContext';
import type { Resource } from './resource';
import { type Bench, useBench } from './useBench';
import { useMeta } from './useMeta';

export interface Insight {
  bench: Bench;
  trends: DimensionTrend[];
  coach: CoachReport;
  /** Adversaires pris en compte, encore en calcul, ou indisponibles. */
  matchups: 'ready' | 'loading' | 'error';
}

export function useInsight(): Resource<Insight> {
  const { since, now } = useApp();
  const bench = useBench();
  const enemies = useMeta('enemy');
  const value = bench.status === 'ready' ? bench.value : null;
  const groups = enemies.status === 'ready' ? enemies.value : null;
  const insight = useMemo<Insight | null>(() => {
    if (!value) return null;
    const { before, after } = splitWindows(value.scored, { kind: 'last', n: 30 }, now);
    const trends = compareDimensions(before, after);
    return {
      bench: value,
      trends,
      coach: buildCoach({
        points: value.points.filter((p) => p.t >= (since ?? 0)),
        trends,
        ...(groups ? { matchups: { groups: groups.groups, matchIds: groups.matchIds } } : {}),
      }),
      matchups: groups ? 'ready' : enemies.status === 'error' ? 'error' : 'loading',
    };
  }, [value, groups, enemies.status, since, now]);
  if (bench.status !== 'ready') return bench;
  return insight
    ? { status: 'ready', value: insight, stale: bench.stale }
    : { status: 'loading', done: 0, total: 0 };
}
