// Passage des réponses validées aux lignes de la base. Fonctions pures, sans
// accès réseau ni base : c'est ici que vivent les règles de données du spike.
import type { BulkMatch, BulkPlayer, HistoryEntry, MatchDetail } from '../api/schemas';
import type {
  account,
  match,
  matchBan,
  matchPlayer,
  myDeath,
  myFinalStats,
  myItem,
  myMatch,
  Outcome,
  OutcomeSource,
} from '../db/schema';

/** `match_id` est toujours connu : il vient de l'API, jamais de SQLite. */
export type MatchRow = typeof match.$inferInsert & { matchId: number };
export type MatchPlayerRow = typeof matchPlayer.$inferInsert;
export type MatchBanRow = typeof matchBan.$inferInsert;
export type MyMatchRow = typeof myMatch.$inferInsert;
export type MyItemRow = typeof myItem.$inferInsert;
export type MyFinalStatsRow = typeof myFinalStats.$inferInsert;
export type AccountRow = typeof account.$inferInsert;
export type MyDeathRow = typeof myDeath.$inferInsert;

/** Codes de l'historique (entiers) et du lot (texte), d'après la spec et le spike. */
const API_OUTCOMES: Record<number, Outcome> = {
  1: 'win',
  2: 'loss',
  3: 'penalized',
  4: 'party_penalized',
  5: 'not_scored',
};
const BULK_OUTCOMES: Record<BulkPlayer['player_match_outcome'], number> = {
  Invalid: 0,
  Win: 1,
  Loss: 2,
  Penalized: 3,
  PenalizedParty: 4,
  NotScored: 5,
};

/**
 * Modes du lot (texte) vers les entiers de l'historique. L'ordre est celui des
 * énumérations de la spec (`ActiveMatchMode`, `ActiveMatchGameMode`) ; vérifié
 * sur les mêmes matchs pour Unranked = 1, Ranked = 4, Normal = 1 et StreetBrawl = 4.
 */
export const MATCH_MODES: Record<string, number> = {
  Invalid: 0,
  Unranked: 1,
  PrivateLobby: 2,
  CoopBot: 3,
  Ranked: 4,
  ServerTest: 5,
  Tutorial: 6,
  HeroLabs: 7,
  NewPlayerPlacement: 8,
};
export const GAME_MODES: Record<string, number> = {
  Invalid: 0,
  Normal: 1,
  '1v1Test': 2,
  Sandbox: 3,
  StreetBrawl: 4,
};
/** Seul le mode normal a une composition fixe connue (6 contre 6). */
export const NORMAL_GAME_MODE = 1;
/**
 * Modes de match des références de population de l'API (`match_mode` par défaut :
 * ranked, unranked). Mes matchs ne leur sont comparés que dans ces modes :
 * salons privés, bots et tests sont écartés (docs/10-methode-m2.md).
 */
export const COMPARABLE_MATCH_MODES = [MATCH_MODES.Unranked, MATCH_MODES.Ranked] as number[];
export const REFERENCE_MATCH_MODE = 'ranked,unranked';

export class NormalizeError extends Error {}

/**
 * Résultat d'un match pour le joueur (docs/00-spike-api.md §2.1).
 * Outcome officiel 1 à 5 : gardé. Outcome 0 (non renseigné avant le 31/07/2026) :
 * abandon si le joueur a quitté, sinon victoire ou défaite selon l'équipe gagnante.
 * Cette règle donne le même résultat que l'outcome officiel dans 284 cas sur 284.
 */
export function deriveOutcome(input: {
  apiOutcome: number;
  winningTeam: number;
  team: number;
  abandonedTimeS: number | null;
}): { outcome: Outcome; source: OutcomeSource } {
  const official = API_OUTCOMES[input.apiOutcome];
  if (official) return { outcome: official, source: 'api' };
  if (input.apiOutcome !== 0) throw new NormalizeError(`outcome inconnu : ${input.apiOutcome}`);
  if ((input.abandonedTimeS ?? 0) > 0) return { outcome: 'abandon', source: 'derive' };
  return { outcome: input.winningTeam === input.team ? 'win' : 'loss', source: 'derive' };
}

/** « 2026-12-04 19:05:53 » (UTC) vers secondes Unix. */
export function parseBulkTime(text: string): number {
  const ms = Date.parse(`${text.replace(' ', 'T')}Z`);
  if (Number.isNaN(ms)) throw new NormalizeError(`date illisible : ${text}`);
  return ms / 1000;
}

const teamIndex = (team: 'Team0' | 'Team1'): number => (team === 'Team0' ? 0 : 1);

function lookup(table: Record<string, number>, value: string, label: string): number {
  const found = table[value];
  if (found === undefined) throw new NormalizeError(`${label} inconnu : ${value}`);
  return found;
}

export function fromHistory(
  entry: HistoryEntry,
  now: number,
): { match: MatchRow; myMatch: MyMatchRow } {
  const { outcome, source } = deriveOutcome({
    apiOutcome: entry.player_match_outcome,
    winningTeam: entry.match_result,
    team: entry.player_team,
    abandonedTimeS: entry.abandoned_time_s,
  });
  // Badge 0 = match de calibration, pas un rang : gardé tel quel, la colonne
  // `calibrationLeft` permet de l'écarter.
  return {
    match: {
      matchId: entry.match_id,
      startTime: entry.start_time,
      durationS: entry.match_duration_s,
      matchMode: entry.match_mode,
      gameMode: entry.game_mode,
      winningTeam: entry.match_result,
      lowPriPool: entry.low_pri_pool,
      updatedAt: now,
    },
    myMatch: {
      accountId: entry.account_id,
      matchId: entry.match_id,
      startTime: entry.start_time,
      heroId: entry.hero_id,
      team: entry.player_team,
      outcome,
      outcomeSource: source,
      badge: entry.ranked_display_badge,
      rankedDelta: entry.ranked_delta,
      calibrationLeft: entry.ranked_calibration_match,
      usedDemotionProtection: entry.ranked_used_demotion_protection,
      kills: entry.player_kills,
      deaths: entry.player_deaths,
      assists: entry.player_assists,
      netWorth: entry.net_worth,
      lastHits: entry.last_hits,
      denies: entry.denies,
      heroLevel: entry.hero_level,
      abandonedTimeS: entry.abandoned_time_s,
    },
  };
}

function bulkMatchRow(raw: BulkMatch, now: number): MatchRow {
  return {
    matchId: raw.match_id,
    startTime: parseBulkTime(raw.start_time),
    durationS: raw.duration_s,
    matchMode: lookup(MATCH_MODES, raw.match_mode, 'mode de match'),
    gameMode: lookup(GAME_MODES, raw.game_mode, 'mode de jeu'),
    winningTeam: teamIndex(raw.winning_team),
    averageBadge: raw.average_badge,
    averageBadgeTeam0: raw.average_badge_team0,
    averageBadgeTeam1: raw.average_badge_team1,
    notScored: raw.not_scored,
    updatedAt: now,
  };
}

/** Passe 2a : composition des 12 joueurs et bans. */
export function fromBulkPlayers(
  raw: BulkMatch,
  now: number,
): { match: MatchRow; players: MatchPlayerRow[]; bans: MatchBanRow[] } {
  const row = bulkMatchRow(raw, now);
  // En mode normal, une composition à moins de 12 joueurs est un défaut de donnée.
  // Les autres modes (Street Brawl : 8 joueurs) sont gardés tels quels ; les
  // analyses se limitent au mode normal par défaut.
  if (row.gameMode === NORMAL_GAME_MODE && raw.players.length !== 12) {
    throw new NormalizeError(`composition incomplète : ${raw.players.length} joueurs`);
  }
  const bans = [...new Set(raw.banned_hero_ids ?? [])];
  return {
    match: { ...row, bansKnown: bans.length > 0, hasPlayers: true },
    players: raw.players.map((p) => ({
      matchId: raw.match_id,
      playerSlot: p.player_slot,
      accountId: p.account_id === 0 ? null : p.account_id,
      team: teamIndex(p.team),
      heroId: p.hero_id,
      pregameHeroId: p.pregame_hero_id ?? null,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      netWorth: p.net_worth,
      lastHits: p.last_hits,
      denies: p.denies,
      level: p.player_level,
      assignedLane: p.assigned_lane,
      abandonTimeS: p.abandon_match_time_s,
    })),
    bans: bans.map((heroId) => ({ matchId: raw.match_id, heroId })),
  };
}

/** Passe 2b : mon détail (objets, stats finales), et mon match s'il manque à l'historique. */
export function fromBulkSelf(
  raw: BulkMatch,
  accountId: number,
  now: number,
): {
  match: MatchRow;
  myMatch: MyMatchRow;
  items: MyItemRow[];
  finalStats: MyFinalStatsRow | null;
} {
  const me = raw.players.find((p) => p.account_id === accountId);
  if (!me) throw new NormalizeError(`joueur ${accountId} absent du match ${raw.match_id}`);
  const match = bulkMatchRow(raw, now);
  const team = teamIndex(me.team);
  const { outcome, source } = deriveOutcome({
    apiOutcome: BULK_OUTCOMES[me.player_match_outcome],
    winningTeam: match.winningTeam ?? -1,
    team,
    abandonedTimeS: me.abandon_match_time_s,
  });
  return {
    match,
    myMatch: {
      accountId,
      matchId: raw.match_id,
      startTime: match.startTime,
      heroId: me.hero_id,
      team,
      outcome,
      outcomeSource: source,
      kills: me.kills,
      deaths: me.deaths,
      assists: me.assists,
      netWorth: me.net_worth,
      lastHits: me.last_hits,
      denies: me.denies,
      heroLevel: me.player_level,
      abandonedTimeS: me.abandon_match_time_s,
    },
    items: (me.items ?? []).map((item, seq) => ({
      accountId,
      matchId: raw.match_id,
      seq,
      itemId: item.item_id,
      upgradeId: item.upgrade_id,
      gameTimeS: item.game_time_s,
      soldTimeS: item.sold_time_s === 0 ? null : item.sold_time_s,
      netWorthAtBuy: item.net_worth_at_buy ?? null,
      imbuedAbilityId: item.imbued_ability_id === 0 ? null : item.imbued_ability_id,
    })),
    finalStats: me.final_stats ? { accountId, matchId: raw.match_id, stats: me.final_stats } : null,
  };
}

/**
 * Passe 3 : mes morts (temps, tueur, temps pour tuer, position). Le reste du
 * détail (trajectoires, matrice de dégâts, séries) n'est pas gardé tant
 * qu'aucune vue ne s'en sert : environ 1 Mo par match, pour rien.
 */
export function fromDetail(raw: MatchDetail, accountId: number): MyDeathRow[] {
  const me = raw.match_info.players.find((p) => p.account_id === accountId);
  if (!me) throw new NormalizeError(`joueur ${accountId} absent du détail`);
  return (me.death_details ?? []).map((d, seq) => ({
    accountId,
    matchId: raw.match_info.match_id,
    seq,
    gameTimeS: d.game_time_s,
    killerSlot: d.killer_player_slot,
    timeToKillS: d.time_to_kill_s,
    deathDurationS: d.death_duration_s,
    deathX: d.death_pos.x,
    deathY: d.death_pos.y,
  }));
}
