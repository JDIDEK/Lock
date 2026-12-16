// Schémas des réponses de l'API, déduits des vraies réponses du spike
// (docs/00-spike-api.md). On ne décrit que les champs utilisés : les champs
// inconnus sont ignorés, car l'API en ajoute à chaque mise à jour du jeu.
// Un champ décrit ici mais absent ou mal typé fait rejeter l'enregistrement.
import { z } from 'zod';

const int = z.number().int();
const nullableInt = int.nullable();

/** `GET /v1/players/{id}/match-history`, un élément. */
export const historyEntry = z.object({
  account_id: int,
  match_id: int,
  hero_id: int,
  hero_level: int,
  start_time: int,
  game_mode: int,
  match_mode: int,
  player_team: z.union([z.literal(0), z.literal(1)]),
  player_kills: int,
  player_deaths: int,
  player_assists: int,
  denies: int,
  net_worth: int,
  last_hits: int,
  // `null` (historique ancien) n'est pas 0 : on garde la distinction.
  abandoned_time_s: nullableInt,
  match_duration_s: int,
  match_result: z.union([z.literal(0), z.literal(1)]),
  // 0 = non renseigné (tout l'historique avant le 31/07/2026), 1 à 5 sinon.
  player_match_outcome: int.min(0).max(5),
  ranked_display_badge: nullableInt,
  ranked_delta: nullableInt,
  ranked_calibration_match: nullableInt,
  ranked_used_demotion_protection: z.boolean().nullable(),
  low_pri_pool: z.boolean().nullable(),
});
export type HistoryEntry = z.infer<typeof historyEntry>;

const team = z.enum(['Team0', 'Team1']);
/** Le lot donne le résultat en texte, l'historique en entier (voir normalize.ts). */
export const bulkOutcome = z.enum([
  'Invalid',
  'Win',
  'Loss',
  'Penalized',
  'PenalizedParty',
  'NotScored',
]);

const item = z.object({
  game_time_s: int,
  item_id: int,
  upgrade_id: int,
  sold_time_s: int,
  imbued_ability_id: int,
  net_worth_at_buy: int.optional(),
});

const bulkPlayer = z.object({
  account_id: int,
  player_slot: int.min(1).max(12),
  team,
  hero_id: int,
  // Absent pour environ 70 % des joueurs mesurés : optionnel, jamais deviné.
  pregame_hero_id: int.optional(),
  kills: int,
  deaths: int,
  assists: int,
  net_worth: int,
  last_hits: int,
  denies: int,
  player_level: int,
  assigned_lane: int,
  abandon_match_time_s: int,
  player_match_outcome: bulkOutcome,
  items: z.array(item).optional(),
  // Liste qui change avec les patchs, et contient des objets imbriqués : gardée telle quelle.
  final_stats: z.record(z.string(), z.unknown()).optional(),
});

/** `GET /v1/matches/metadata`, un élément. */
export const bulkMatch = z.object({
  match_id: int,
  // Texte UTC « AAAA-MM-JJ HH:MM:SS », vérifié contre l'horodatage de l'historique.
  start_time: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  winning_team: team,
  duration_s: int,
  match_mode: z.string(),
  game_mode: z.string(),
  average_badge: nullableInt,
  average_badge_team0: nullableInt,
  average_badge_team1: nullableInt,
  not_scored: z.boolean(),
  // Liste vide = information absente, pas « aucun ban ».
  banned_hero_ids: z.array(int).nullable(),
  players: z.array(bulkPlayer),
});
export type BulkMatch = z.infer<typeof bulkMatch>;
export type BulkPlayer = z.infer<typeof bulkPlayer>;

const position = z.object({ x: z.number(), y: z.number(), z: z.number() });

const detailPlayer = z.object({
  account_id: int,
  player_slot: int.min(1).max(12),
  death_details: z
    .array(
      z.object({
        game_time_s: int,
        time_to_kill_s: z.number(),
        killer_player_slot: int,
        death_duration_s: int,
        death_pos: position,
      }),
    )
    .optional(),
});

/** `GET /v1/matches/{id}/metadata`. */
export const matchDetail = z.object({
  match_info: z.object({
    match_id: int,
    players: z.array(detailPlayer),
  }),
});
export type MatchDetail = z.infer<typeof matchDetail>;

export interface Rejected {
  index: number;
  key: string;
  reason: string;
}

/**
 * Valide chaque élément séparément : un enregistrement invalide est rejeté et
 * compté, les autres sont gardés. Une réponse qui n'est pas une liste est
 * rejetée en entier.
 */
export function parseEach<T>(
  schema: z.ZodType<T>,
  body: unknown,
  keyOf: (raw: unknown, index: number) => string,
): { valid: T[]; rejected: Rejected[] } {
  if (!Array.isArray(body)) {
    return {
      valid: [],
      rejected: [{ index: -1, key: '*', reason: 'réponse non conforme : liste attendue' }],
    };
  }
  const valid: T[] = [];
  const rejected: Rejected[] = [];
  body.forEach((raw, index) => {
    const result = schema.safeParse(raw);
    if (result.success) {
      valid.push(result.data);
    } else {
      const issue = result.error.issues[0];
      rejected.push({
        index,
        key: keyOf(raw, index),
        reason: issue ? `${issue.path.join('.') || '(racine)'} : ${issue.message}` : 'invalide',
      });
    }
  });
  return { valid, rejected };
}

/** Clé lisible d'un élément brut, pour les rejets. */
export const matchKey = (raw: unknown, index: number): string =>
  typeof raw === 'object' && raw !== null && 'match_id' in raw
    ? String((raw as { match_id: unknown }).match_id)
    : `#${index}`;

/** `GET /v1/players/steam-search`, un élément. */
export const steamProfile = z.object({
  account_id: int,
  personaname: z.string(),
  avatarmedium: z.string().nullable().optional(),
});
export type SteamProfile = z.infer<typeof steamProfile>;
