// Sessions de jeu (docs/13 §3) : des matchs qui se suivent, tant que la pause
// entre la fin de l'un et le début du suivant reste sous un seuil réglable.
import type { MatchRow } from '../matches/data';
import { seededRandom, wilson } from '../stats/core';

/** Pauses maximales proposées, en minutes. */
export const SESSION_GAPS = [30, 60, 120, 180] as const;
export type SessionGap = (typeof SESSION_GAPS)[number];
export const DEFAULT_GAP: SessionGap = 60;

export interface Session {
  /** Rang chronologique, 0 pour la plus ancienne : identifie aussi la grappe statistique. */
  index: number;
  start: number;
  end: number;
  /** Du premier au dernier match joué. */
  matches: MatchRow[];
  wins: number;
  losses: number;
}

/** Place d'un match dans sa session, et ce qui l'a précédé dans la même session. */
export interface SessionPlace {
  session: number;
  /** 1 pour le premier match de la session. */
  position: number;
  /** Défaites (ou victoires) d'affilée juste avant ce match, dans la session. */
  lossesBefore: number;
  winsBefore: number;
}

/** Découpe en sessions, de la plus ancienne à la plus récente. L'ordre d'entrée est libre. */
export function splitSessions(rows: readonly MatchRow[], gapMinutes: number): Session[] {
  const sorted = [...rows].sort((a, b) => a.startTime - b.startTime || a.matchId - b.matchId);
  const out: Session[] = [];
  for (const row of sorted) {
    const last = out.at(-1);
    const session =
      last && row.startTime - last.end <= gapMinutes * 60
        ? last
        : {
            index: out.length,
            start: row.startTime,
            end: row.startTime,
            matches: [],
            wins: 0,
            losses: 0,
          };
    if (session !== last) out.push(session);
    session.matches.push(row);
    session.end = Math.max(session.end, row.startTime + row.durationS);
    if (row.outcome === 'win') session.wins++;
    else if (row.outcome === 'loss') session.losses++;
  }
  return out;
}

/** Place de chaque match, par identifiant. */
export function sessionPlaces(sessions: readonly Session[]): Map<number, SessionPlace> {
  const out = new Map<number, SessionPlace>();
  for (const s of sessions) {
    let lossesBefore = 0;
    let winsBefore = 0;
    s.matches.forEach((m, i) => {
      out.set(m.matchId, { session: s.index, position: i + 1, lossesBefore, winsBefore });
      // Un abandon ou un match non compté ne prolonge ni ne crée de série.
      lossesBefore = m.outcome === 'loss' ? lossesBefore + 1 : 0;
      winsBefore = m.outcome === 'win' ? winsBefore + 1 : 0;
    });
  }
  return out;
}

/** Numéro de session d'un match, pour les intervalles par grappe ; seul dans la sienne sinon. */
export const clusterOf = (places: ReadonlyMap<number, SessionPlace>, matchId: number): number =>
  places.get(matchId)?.session ?? -matchId;

export interface Share {
  wins: number;
  n: number;
  low: number;
  high: number;
}

const share = (rows: readonly MatchRow[]): Share => {
  const wins = rows.filter((r) => r.outcome === 'win').length;
  const { low, high } = wilson(wins, rows.length);
  return { wins, n: rows.length, low, high };
};

export type StreakContext = 'first' | 'afterWin' | 'afterLoss' | 'afterTwoLosses';

/**
 * Résultats selon ce qui précède dans la session. `afterTwoLosses` est inclus
 * dans `afterLoss` : ce sont des lectures différentes, pas une partition.
 */
export function resultsByContext(sessions: readonly Session[]): Record<StreakContext, Share> {
  const groups: Record<StreakContext, MatchRow[]> = {
    first: [],
    afterWin: [],
    afterLoss: [],
    afterTwoLosses: [],
  };
  const places = sessionPlaces(sessions);
  for (const s of sessions) {
    for (const m of s.matches) {
      if (m.outcome !== 'win' && m.outcome !== 'loss') continue;
      const p = places.get(m.matchId);
      if (!p) continue;
      if (p.position === 1) groups.first.push(m);
      if (p.winsBefore > 0) groups.afterWin.push(m);
      if (p.lossesBefore > 0) groups.afterLoss.push(m);
      if (p.lossesBefore > 1) groups.afterTwoLosses.push(m);
    }
  }
  return {
    first: share(groups.first),
    afterWin: share(groups.afterWin),
    afterLoss: share(groups.afterLoss),
    afterTwoLosses: share(groups.afterTwoLosses),
  };
}

/** Résultats au 1er, 2e, 3e… match d'une session ; le dernier groupe réunit la suite. */
export function resultsByPosition(sessions: readonly Session[], last = 5): Share[] {
  return Array.from({ length: last }, (_, i) =>
    share(
      sessions.flatMap((s) =>
        (i + 1 === last ? s.matches.slice(i) : s.matches.slice(i, i + 1)).filter(
          (m) => m.outcome === 'win' || m.outcome === 'loss',
        ),
      ),
    ),
  );
}

export const DAY_PARTS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type DayPart = (typeof DAY_PARTS)[number];

/** Moment de la journée, à l'heure locale du joueur. */
export function dayPart(startTime: number): DayPart {
  const h = new Date(startTime * 1000).getHours();
  return h < 6 || h >= 23 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}

/** Résultats selon l'heure de début du match. */
export function resultsByDayPart(rows: readonly MatchRow[]): Record<DayPart, Share> {
  const decided = rows.filter((m) => m.outcome === 'win' || m.outcome === 'loss');
  const of = (part: DayPart) => share(decided.filter((m) => dayPart(m.startTime) === part));
  return {
    morning: of('morning'),
    afternoon: of('afternoon'),
    evening: of('evening'),
    night: of('night'),
  };
}

export interface StreakTest {
  /** Taux de victoire après défaite(s) moins taux après victoire, en points. */
  observed: number;
  /** Le même écart quand l'ordre des résultats de chaque session est tiré au sort. */
  expected: number;
  p: number;
  nAfterLoss: number;
  nAfterWin: number;
}

/** Nombre de mélanges : la p-valeur est connue à ± 0,01 près autour de 0,05. */
const SHUFFLES = 2000;

/**
 * Jouer après une défaite change-t-il quelque chose ? L'écart brut des deux taux
 * trompe : les bonnes sessions fournissent surtout des « après victoire », les
 * mauvaises des « après défaite », ce qui crée un écart sans aucun effet de série ;
 * et dans une suite courte, l'ordre conditionne aussi les taux (Miller et
 * Sanjurjo, 2018). On compare donc à la distribution obtenue en mélangeant l'ordre
 * des résultats dans chaque session, à résultats de session constants.
 */
export function streakTest(sessions: readonly Session[], seed = 20261221): StreakTest | null {
  const orders = sessions
    .map((s) =>
      s.matches
        .filter((m) => m.outcome === 'win' || m.outcome === 'loss')
        .map((m) => m.outcome === 'win'),
    )
    .filter((o) => o.length > 1);
  const gap = (lists: readonly boolean[][]) => {
    let wl = 0;
    let nl = 0;
    let ww = 0;
    let nw = 0;
    for (const list of lists) {
      for (let i = 1; i < list.length; i++) {
        const won = list[i] ? 1 : 0;
        if (list[i - 1]) {
          nw++;
          ww += won;
        } else {
          nl++;
          wl += won;
        }
      }
    }
    return nl && nw ? { diff: 100 * (wl / nl - ww / nw), nl, nw } : null;
  };
  const observed = gap(orders);
  if (!observed) return null;
  const rand = seededRandom(seed);
  const shuffled = orders.map((o) => [...o]);
  const diffs: number[] = [];
  for (let r = 0; r < SHUFFLES; r++) {
    for (const o of shuffled) {
      for (let i = o.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = o[i] as boolean;
        o[i] = o[j] as boolean;
        o[j] = tmp;
      }
    }
    const g = gap(shuffled);
    if (g) diffs.push(g.diff);
  }
  if (diffs.length < SHUFFLES / 2) return null;
  const expected = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  const extreme = diffs.filter(
    (d) => Math.abs(d - expected) >= Math.abs(observed.diff - expected) - 1e-9,
  ).length;
  return {
    observed: observed.diff,
    expected,
    p: (extreme + 1) / (diffs.length + 1),
    nAfterLoss: observed.nl,
    nAfterWin: observed.nw,
  };
}
