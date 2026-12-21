// Déroulé d'un match : relevés cumulés des 12 joueurs, objectifs et mid-boss,
// extraits du détail de l'API et réduits à l'essentiel (docs/13 §4).
import { z } from 'zod';

const n = z.number();
const sample = z.object({
  time_stamp_s: n,
  net_worth: n,
  player_damage: n,
  boss_damage: n,
  player_healing: n,
  player_damage_taken: n,
  kills: n,
  deaths: n,
  assists: n,
});
const rawTimeline = z.object({
  match_info: z.object({
    players: z.array(
      z.object({
        player_slot: n,
        team: z.union([z.literal(0), z.literal(1)]),
        stats: z.array(sample).min(1),
      }),
    ),
    objectives: z.array(z.object({ team: n, team_objective_id: n, destroyed_time_s: n })).nullish(),
    mid_boss: z.array(z.object({ team_killed: n, team_claimed: n, destroyed_time_s: n })).nullish(),
  }),
});

/** Relevés d'un joueur : chaque série est cumulée et suit `Timeline.t`. */
export interface PlayerSeries {
  slot: number;
  team: number;
  /** Âmes. */
  nw: number[];
  /** Dégâts aux héros, aux objectifs, soins, dégâts subis. */
  pd: number[];
  bd: number[];
  hl: number[];
  dt: number[];
  k: number[];
  d: number[];
  a: number[];
}

export interface Timeline {
  v: 1;
  /** Instants des relevés, en secondes de jeu. */
  t: number[];
  players: PlayerSeries[];
  /** Objectifs détruits : équipe qui le perd, identifiant, instant. */
  objectives: [team: number, id: number, at: number][];
  /** Mid-boss : équipe qui le tue, équipe qui prend le bonus, instant. */
  midBoss: [killed: number, claimed: number, at: number][];
}

/**
 * Réduit le détail brut ; `null` si les relevés manquent ou ne sont pas alignés
 * entre joueurs. Ne rejette jamais le match : le déroulé est un supplément.
 */
export function toTimeline(body: unknown): Timeline | null {
  const parsed = rawTimeline.safeParse(body);
  if (!parsed.success) return null;
  const { players, objectives, mid_boss } = parsed.data.match_info;
  const t = players[0]?.stats.map((s) => s.time_stamp_s) ?? [];
  if (t.length === 0) return null;
  // Un joueur parti tôt peut avoir moins de relevés : son dernier état est gardé,
  // seulement si les instants présents sont bien ceux des autres.
  const reference = players.reduce(
    (best, p) => (p.stats.length > best.length ? p.stats.map((s) => s.time_stamp_s) : best),
    t,
  );
  const series: PlayerSeries[] = [];
  for (const p of players) {
    if (p.stats.some((s, i) => s.time_stamp_s !== reference[i])) return null;
    const at = (key: keyof z.infer<typeof sample>) =>
      reference.map((_, i) => p.stats[Math.min(i, p.stats.length - 1)]?.[key] ?? 0);
    series.push({
      slot: p.player_slot,
      team: p.team,
      nw: at('net_worth'),
      pd: at('player_damage'),
      bd: at('boss_damage'),
      hl: at('player_healing'),
      dt: at('player_damage_taken'),
      k: at('kills'),
      d: at('deaths'),
      a: at('assists'),
    });
  }
  return {
    v: 1,
    t: reference,
    players: series,
    objectives: (objectives ?? [])
      .filter((o) => o.destroyed_time_s > 0)
      .map((o): [number, number, number] => [o.team, o.team_objective_id, o.destroyed_time_s])
      .sort((a, b) => a[2] - b[2]),
    midBoss: (mid_boss ?? [])
      .filter((m) => m.destroyed_time_s > 0)
      .map((m): [number, number, number] => [m.team_killed, m.team_claimed, m.destroyed_time_s])
      .sort((a, b) => a[2] - b[2]),
  };
}

/** Écart d'âmes équipe 0 − équipe 1 à chaque relevé. */
export function leadSeries(tl: Timeline): number[] {
  return tl.t.map((_, i) =>
    tl.players.reduce((sum, p) => sum + (p.team === 0 ? 1 : -1) * (p.nw[i] ?? 0), 0),
  );
}

/** Écart (équipe 0 − équipe 1) au relevé pris exactement à `second` ; null si absent. */
export function leadAt(tl: Timeline, second: number): number | null {
  const i = tl.t.indexOf(second);
  // Le dernier relevé est celui de la fin du match : ce n'est pas une avance « en cours ».
  return i < 0 || i === tl.t.length - 1 ? null : (leadSeries(tl)[i] ?? null);
}

/** Familles d'objectifs (`ECitadelTeamObjective`), vérifiées sur des matchs réels. */
export type ObjectiveKind = 'guardian' | 'walker' | 'base_guardian' | 'shrine' | 'patron';

export function objectiveKind(id: number): ObjectiveKind | null {
  if (id >= 1 && id <= 4) return 'guardian';
  if (id >= 5 && id <= 8) return 'walker';
  if (id >= 12 && id <= 15) return 'base_guardian';
  if (id === 10 || id === 11) return 'shrine';
  if (id === 9 || id === 0) return 'patron';
  return null;
}

export const parseTimeline = (body: string): Timeline => JSON.parse(body) as Timeline;
