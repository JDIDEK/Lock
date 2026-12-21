// Rang réel, courbe et points de la saison (docs/07 §2, docs/12), pour l'en-tête
// et la courbe de la Vue d'ensemble.
import { TOP_TIER } from '../meta/badges';
import { badgeLabel } from '../meta/heroes';
import {
  divisionProgress,
  loadPlayerRank,
  loadRankedSeasons,
  type PlayerRank,
  pointsChange,
  type RankedInterval,
  type RankPoint,
  rankChange,
  rankHistory,
  rankPoints,
} from '../overview/rank';
import { useApp } from './AppContext';
import { num } from './format';
import { type Resource, useResource } from './resource';
import { appDb } from './useImport';

export interface RankInfo {
  now: PlayerRank | null;
  /** Rang à chaque match classé, du plus ancien au plus récent. */
  history: RankPoint[];
  /** Points de la saison en cours, si la reconstruction tient ; sinon null. */
  season: { points: RankPoint[]; season: RankedInterval } | null;
}

export function useRank(): Resource<RankInfo> {
  const { account, version, matches } = useApp();
  const id = account?.accountId ?? 0;
  const rows = matches.status === 'ready' && !matches.stale ? matches.value : null;
  return useResource(rows ? `rank|${version}` : null, `rank|${id}`, async () => {
    const db = await appDb();
    const history = rankHistory(rows ?? []);
    const [now, seasons] = await Promise.all([
      loadPlayerRank(db, id, { now: Date.now() }),
      loadRankedSeasons(db),
    ]);
    return { now, history, season: rankPoints(history, now?.anchor ?? null, seasons) };
  });
}

/** Évolution sur `days` jours, en points si connus, sinon en sous-rangs ; null sans match classé. */
export function rankMove(
  info: RankInfo,
  nowSec: number,
  days: number,
): { unit: 'points' | 'steps'; value: number } | null {
  const points = info.season ? pointsChange(info.season.points, nowSec, days) : null;
  if (points !== null) return { unit: 'points', value: points };
  const steps = rankChange(info.history, nowSec, days);
  return steps === null ? null : { unit: 'steps', value: steps };
}

/** Libellés du rang comme en jeu : division et points dans la division (docs/12 §4). */
export function useRankLabels(info: RankInfo) {
  const { t, assets } = useApp();
  const xp = info.season?.season.subRankXp ?? [];
  const division = (points: number) => {
    const d = divisionProgress(points, xp);
    // Dans Eternus, les sous-rangs ne suivent pas les points : on garde celui de l'API.
    const badge = Math.floor(d.badge / 10) >= TOP_TIER ? null : d.badge;
    return {
      ...d,
      shown: badge,
      text: t.overview.division(num(d.into), d.size === null ? null : num(d.size)),
    };
  };
  const label = (p: RankPoint): string =>
    badgeLabel(
      p.points === undefined ? p.badge : (division(p.points).shown ?? p.badge),
      assets.ranks,
    );
  return { division, label };
}
