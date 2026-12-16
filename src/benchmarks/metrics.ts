// Statistiques comparées aux joueurs du même héros (docs/07 §3). Chaque calcul
// reprend la définition de l'API (`player_stats_metrics.rs`), vérifiée sur des
// matchs réels le 16/12/2026.

export const METRICS = [
  'net_worth_per_min',
  'player_damage_per_min',
  'kills',
  'deaths',
  'assists',
  'kda',
  'accuracy',
  'crit_shot_rate',
  'boss_damage_per_min',
  'last_hits',
] as const;
export type Metric = (typeof METRICS)[number];

/** Moins vaut mieux : le percentile est retourné pour qu'à droite veuille toujours dire mieux. */
export const LOWER_IS_BETTER: ReadonlySet<Metric> = new Set(['deaths']);

/** Ce qu'il faut d'un match pour calculer ses statistiques. */
export interface MatchStats {
  durationS: number;
  kills: number;
  deaths: number;
  assists: number;
  netWorth: number;
  lastHits: number;
  /** `final_stats` du détail du match ; null s'il n'est pas importé. */
  final: Record<string, unknown> | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Valeur d'une statistique pour un match ; null si la donnée manque. */
export function metricValue(metric: Metric, m: MatchStats): number | null {
  const minutes = m.durationS / 60;
  if (minutes <= 0) return null;
  const f = (key: string) => (m.final ? num(m.final[key]) : null);
  switch (metric) {
    case 'net_worth_per_min':
      return m.netWorth / minutes;
    case 'kills':
      return m.kills;
    case 'deaths':
      return m.deaths;
    case 'assists':
      return m.assists;
    case 'kda':
      return (m.kills + m.assists) / Math.max(1, m.deaths);
    case 'last_hits':
      return m.lastHits;
    case 'player_damage_per_min': {
      const v = f('player_damage');
      return v === null ? null : v / minutes;
    }
    case 'boss_damage_per_min': {
      const v = f('boss_damage');
      return v === null ? null : v / minutes;
    }
    case 'accuracy': {
      const hit = f('shots_hit');
      const missed = f('shots_missed');
      return hit === null || missed === null ? null : hit / Math.max(1, hit + missed);
    }
    case 'crit_shot_rate': {
      const hit = f('hero_bullets_hit');
      const crit = f('hero_bullets_hit_crit');
      return hit === null || crit === null ? null : crit / Math.max(1, hit);
    }
  }
}
