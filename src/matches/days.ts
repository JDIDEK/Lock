// Regroupement de la liste par jour local, avec le bilan du jour (docs/06 §4).
// Pur et testé : la vue n'a plus qu'à dessiner les éléments.
import type { Outcome } from '../db/schema';

export interface DaySummary {
  /** Minuit local du jour, en secondes Unix. */
  day: number;
  wins: number;
  losses: number;
  others: number;
  /** Bilan net des points classés du jour si au moins un match classé a un delta. */
  rankedDelta: number | null;
}

export type ListItem<R> =
  | { kind: 'day'; summary: DaySummary }
  | { kind: 'match'; row: R; index: number };

/** Minuit local : deux matchs du même jour calendaire ont la même clé. */
export function localDay(startTime: number): number {
  const d = new Date(startTime * 1000);
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

/** Lignes triées du plus récent au plus ancien ; un en-tête avant chaque nouveau jour. */
export function groupByDay<
  R extends { startTime: number; outcome: Outcome; rankedDelta?: number | null },
>(rows: readonly R[]): ListItem<R>[] {
  const items: ListItem<R>[] = [];
  let current: DaySummary | null = null;
  rows.forEach((row, index) => {
    const day = localDay(row.startTime);
    if (current === null || current.day !== day) {
      current = { day, wins: 0, losses: 0, others: 0, rankedDelta: null };
      items.push({ kind: 'day', summary: current });
    }
    if (row.outcome === 'win') current.wins++;
    else if (row.outcome === 'loss') current.losses++;
    else current.others++;
    if (typeof row.rankedDelta === 'number' && Number.isFinite(row.rankedDelta)) {
      current.rankedDelta = (current.rankedDelta ?? 0) + row.rankedDelta;
    }
    items.push({ kind: 'match', row, index });
  });
  return items;
}
