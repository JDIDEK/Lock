// Mes héros sur la période (docs/13 §2) : résultats d'un côté, jeu individuel de
// l'autre. Mêmes définitions que le Lab : KDA et âmes par minute sommés.
import type { ScoredMatch } from '../analysis/progression';
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import type { MatchRow } from '../matches/data';
import { clusteredMean, type MeanEstimate } from '../stats/cluster';
import { wilson } from '../stats/core';

/** Matchs qui comptent dans les taux : mode normal, victoire ou défaite. */
export const isDecided = (r: MatchRow): boolean =>
  r.gameMode === NORMAL_GAME_MODE && (r.outcome === 'win' || r.outcome === 'loss');

export interface Tally {
  n: number;
  wins: number;
  rate: { value: number; low: number; high: number };
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  soulsPerMin: number;
  /** Percentile moyen de jeu, intervalle par session ; null sous deux sessions. */
  play: MeanEstimate | null;
  /** Matchs situés face à une référence. */
  playN: number;
}

/** Résumé d'une liste de matchs décidés ; null si elle est vide. */
export function tally(
  rows: readonly MatchRow[],
  scored: ReadonlyMap<number, ScoredMatch>,
): Tally | null {
  const n = rows.length;
  if (n === 0) return null;
  const sum = (f: (r: MatchRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const wins = sum((r) => (r.outcome === 'win' ? 1 : 0));
  const [kills, deaths, assists] = [
    sum((r) => r.kills),
    sum((r) => r.deaths),
    sum((r) => r.assists),
  ];
  const minutes = sum((r) => r.durationS) / 60;
  const played = rows.flatMap((r) => {
    const s = scored.get(r.matchId);
    return s && s.overall !== null ? [{ value: s.overall, cluster: s.session }] : [];
  });
  return {
    n,
    wins,
    rate: { value: wins / n, ...wilson(wins, n) },
    kills: kills / n,
    deaths: deaths / n,
    assists: assists / n,
    kda: (kills + assists) / Math.max(1, deaths),
    soulsPerMin: minutes > 0 ? sum((r) => r.netWorth) / minutes : 0,
    play: clusteredMean(played),
    playN: played.length,
  };
}

export interface HeroLine extends Tally {
  hero: number;
  ids: number[];
}

/** Un résumé par héros, le plus joué en tête. */
export function heroLines(
  rows: readonly MatchRow[],
  scored: ReadonlyMap<number, ScoredMatch>,
): HeroLine[] {
  const groups = new Map<number, MatchRow[]>();
  for (const r of rows) {
    const list = groups.get(r.heroId);
    if (list) list.push(r);
    else groups.set(r.heroId, [r]);
  }
  return [...groups]
    .flatMap(([hero, list]) => {
      const t = tally(list, scored);
      return t ? [{ ...t, hero, ids: list.map((r) => r.matchId) }] : [];
    })
    .sort((a, b) => b.n - a.n || a.hero - b.hero);
}
