// Calendrier d'activité (faits purs : matchs joués, victoires et défaites par jour).
// Pur et testé : construit une grille alignée par semaine (lundi → dimanche).
import type { Outcome } from '../db/schema';
import { localDay } from '../matches/days';

export interface ActivityCell {
  /** Minuit local en secondes Unix. */
  day: number;
  /** Date locale au format YYYY-MM-DD, clé stable. */
  iso: string;
  wins: number;
  losses: number;
  others: number;
  total: number;
  matchIds: number[];
}

export interface ActivityGrid {
  /** Colonnes de 7 jours (lundi = 0 … dimanche = 6). */
  weeks: (ActivityCell | null)[][];
  maxTotal: number;
  totalMatches: number;
  activeDays: number;
}

const DAY_S = 86_400;

function isoKey(daySec: number): string {
  const d = new Date(daySec * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Construit un calendrier de `weekCount` semaines se terminant à la semaine de `nowSec`.
 * Les jours futurs de la dernière semaine valent `null`.
 */
export function buildActivityGrid(
  matches: readonly { matchId: number; startTime: number; outcome: Outcome }[],
  nowSec: number,
  weekCount = 16,
): ActivityGrid {
  const today = localDay(nowSec);
  const todayDate = new Date(today * 1000);
  // Lundi = 0, dimanche = 6.
  const dow = (todayDate.getDay() + 6) % 7;
  const endMonday = today - dow * DAY_S;
  const startMonday = endMonday - (weekCount - 1) * 7 * DAY_S;

  const byDay = new Map<number, ActivityCell>();
  for (const m of matches) {
    const day = localDay(m.startTime);
    if (day < startMonday || day > today) continue;
    let cell = byDay.get(day);
    if (!cell) {
      cell = {
        day,
        iso: isoKey(day),
        wins: 0,
        losses: 0,
        others: 0,
        total: 0,
        matchIds: [],
      };
      byDay.set(day, cell);
    }
    cell.total++;
    cell.matchIds.push(m.matchId);
    if (m.outcome === 'win') cell.wins++;
    else if (m.outcome === 'loss') cell.losses++;
    else cell.others++;
  }

  const weeks: (ActivityCell | null)[][] = [];
  let maxTotal = 0;
  let totalMatches = 0;
  let activeDays = 0;

  for (let w = 0; w < weekCount; w++) {
    const col: (ActivityCell | null)[] = [];
    for (let d = 0; d < 7; d++) {
      // Calcul calendaire pour résister aux changements d'heure (DST).
      const dt = new Date(startMonday * 1000);
      dt.setDate(dt.getDate() + w * 7 + d);
      dt.setHours(0, 0, 0, 0);
      const daySec = Math.floor(dt.getTime() / 1000);
      if (daySec > today) {
        col.push(null);
        continue;
      }
      const cell = byDay.get(daySec) ?? {
        day: daySec,
        iso: isoKey(daySec),
        wins: 0,
        losses: 0,
        others: 0,
        total: 0,
        matchIds: [],
      };
      if (cell.total > maxTotal) maxTotal = cell.total;
      if (cell.total > 0) {
        activeDays++;
        totalMatches += cell.total;
      }
      col.push(cell);
    }
    weeks.push(col);
  }

  return { weeks, maxTotal, totalMatches, activeDays };
}
