// Lecture des matchs pour la vue Matchs (docs/03-vue-matchs.md) : une lecture
// par version des données, puis filtres en mémoire.
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  match,
  matchBan,
  matchPlayer,
  matchTimeline,
  myDeath,
  myFinalStats,
  myItem,
  myMatch,
  type Outcome,
} from '../db/schema';
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import { parseTimeline, type Timeline } from '../timeline/timeline';

export interface MatchRow {
  accountId: number;
  matchId: number;
  startTime: number;
  heroId: number;
  team: number;
  outcome: Outcome;
  derived: boolean;
  kills: number;
  deaths: number;
  assists: number;
  netWorth: number;
  lastHits: number;
  denies: number;
  heroLevel: number | null;
  /** Rang affiché après le match ; null hors classé. */
  badge: number | null;
  rankedDelta: number | null;
  usedDemotionProtection: boolean | null;
  durationS: number;
  gameMode: number;
  matchMode: number;
  averageBadge: number | null;
  hasPlayers: boolean;
  bansKnown: boolean;
  hasItems: boolean;
  hasDetail: boolean;
  /** Statistiques finales utiles aux analyses (`FINAL_KEYS`) ; null si non importées. */
  final: Record<string, unknown> | null;
  /** Écart d'âmes de mon équipe à 9, 15 et 20 min ; null sans déroulé ou match plus court. */
  leads: { at540: number | null; at900: number | null; at1200: number | null };
  /** Héros alliés (hors moi) et adverses pour la miniature de composition. */
  allies?: number[];
  enemies?: number[];
  /** Totaux des deux équipes, moi compris. */
  teams?: { mine: TeamTotals; theirs: TeamTotals };
}

export interface TeamTotals {
  kills: number;
  deaths: number;
  netWorth: number;
}

/** Champs de `final_stats` lus par les analyses, extraits en une fois par SQLite. */
export const FINAL_KEYS = [
  'player_damage',
  'boss_damage',
  'neutral_damage',
  'player_healing',
  'player_damage_taken',
  'shots_hit',
  'shots_missed',
  'hero_bullets_hit',
  'hero_bullets_hit_crit',
] as const;

const finalColumn = sql<
  string | null
>`json_extract(${myFinalStats.stats}, ${sql.raw(FINAL_KEYS.map((k) => `'$.${k}'`).join(', '))})`;

function parseFinal(encoded: string | null): Record<string, unknown> | null {
  if (encoded === null) return null;
  const values = JSON.parse(encoded) as unknown[];
  return Object.fromEntries(FINAL_KEYS.map((k, i) => [k, values[i] ?? null]));
}

/** Décode `équipe:héros:kills:morts:âmes,…` : alliés (hors moi), adversaires et totaux. */
function parseLineup(
  encoded: string | null,
  myTeam: number,
  myHeroId: number,
): Required<Pick<MatchRow, 'allies' | 'enemies' | 'teams'>> | null {
  if (!encoded) return null;
  const allies: number[] = [];
  const enemies: number[] = [];
  const mine: TeamTotals = { kills: 0, deaths: 0, netWorth: 0 };
  const theirs: TeamTotals = { kills: 0, deaths: 0, netWorth: 0 };
  let skippedSelf = false;
  for (const part of encoded.split(',')) {
    const [team = Number.NaN, hero = Number.NaN, k = 0, d = 0, nw = 0] = part
      .split(':')
      .map(Number);
    if (!Number.isFinite(team) || !Number.isFinite(hero)) continue;
    const total = team === myTeam ? mine : theirs;
    total.kills += k;
    total.deaths += d;
    total.netWorth += nw;
    if (team !== myTeam) enemies.push(hero);
    else if (!skippedSelf && hero === myHeroId) skippedSelf = true;
    else allies.push(hero);
  }
  return { allies, enemies, teams: { mine, theirs } };
}

/** Mes matchs, du plus récent au plus ancien. */
export async function loadMyMatches(db: Db, accountId: number): Promise<MatchRow[]> {
  const [rows, lineups] = await Promise.all([
    db
      .select({
        accountId: myMatch.accountId,
        matchId: myMatch.matchId,
        startTime: myMatch.startTime,
        heroId: myMatch.heroId,
        team: myMatch.team,
        outcome: myMatch.outcome,
        outcomeSource: myMatch.outcomeSource,
        kills: myMatch.kills,
        deaths: myMatch.deaths,
        assists: myMatch.assists,
        netWorth: myMatch.netWorth,
        lastHits: myMatch.lastHits,
        denies: myMatch.denies,
        heroLevel: myMatch.heroLevel,
        badge: myMatch.badge,
        rankedDelta: myMatch.rankedDelta,
        usedDemotionProtection: myMatch.usedDemotionProtection,
        durationS: match.durationS,
        gameMode: match.gameMode,
        matchMode: match.matchMode,
        averageBadge: match.averageBadge,
        hasPlayers: match.hasPlayers,
        bansKnown: match.bansKnown,
        hasDetail: match.hasDetail,
        final: finalColumn,
        lead540: matchTimeline.lead540,
        lead900: matchTimeline.lead900,
        lead1200: matchTimeline.lead1200,
      })
      .from(myMatch)
      .innerJoin(match, eq(match.matchId, myMatch.matchId))
      .leftJoin(
        myFinalStats,
        and(
          eq(myFinalStats.accountId, myMatch.accountId),
          eq(myFinalStats.matchId, myMatch.matchId),
        ),
      )
      .leftJoin(matchTimeline, eq(matchTimeline.matchId, myMatch.matchId))
      .where(eq(myMatch.accountId, accountId))
      .orderBy(desc(myMatch.startTime), desc(myMatch.matchId))
      .all(),
    db
      .select({
        matchId: matchPlayer.matchId,
        encoded: sql<string>`group_concat(${matchPlayer.team} || ':' || ${matchPlayer.heroId} || ':' || ${matchPlayer.kills} || ':' || ${matchPlayer.deaths} || ':' || ${matchPlayer.netWorth})`,
      })
      .from(matchPlayer)
      .innerJoin(myMatch, eq(myMatch.matchId, matchPlayer.matchId))
      .where(eq(myMatch.accountId, accountId))
      .groupBy(matchPlayer.matchId)
      .all(),
  ]);

  const lineupByMatch = new Map(lineups.map((l) => [l.matchId, l.encoded]));
  return rows.map(({ outcomeSource, final, lead540, lead900, lead1200, ...r }) => {
    const lineup = r.hasPlayers
      ? parseLineup(lineupByMatch.get(r.matchId) ?? null, r.team, r.heroId)
      : null;
    // En base, l'écart est celui de l'équipe 0 : retourné si je suis dans l'équipe 1.
    const mine = (lead: number | null) => (lead === null ? null : r.team === 0 ? lead : -lead);
    return {
      ...r,
      derived: outcomeSource === 'derive',
      final: parseFinal(final),
      hasItems: final !== null,
      leads: { at540: mine(lead540), at900: mine(lead900), at1200: mine(lead1200) },
      ...(lineup ?? {}),
    };
  });
}

export type ResultFilter = 'all' | 'win' | 'loss' | 'other';
export type ModeFilter = 'normal' | 'all';

/** Bornes en minutes : court sous 25, long à partir de 35. */
export type DurationFilter = 'all' | 'short' | 'medium' | 'long';
/** Mon équipe devant ou derrière en âmes à 9 min ; demande le déroulé du match. */
export type LeadFilter = 'all' | 'ahead' | 'behind';

export interface MatchFilters {
  hero: number | null;
  result: ResultFilter;
  mode: ModeFilter;
  ally: number | null;
  enemy: number | null;
  duration: DurationFilter;
  lead: LeadFilter;
}

export const DEFAULT_FILTERS: MatchFilters = {
  hero: null,
  result: 'all',
  mode: 'normal',
  ally: null,
  enemy: null,
  duration: 'all',
  lead: 'all',
};

const durationOf = (seconds: number): DurationFilter =>
  seconds < 25 * 60 ? 'short' : seconds < 35 * 60 ? 'medium' : 'long';

export function filterMatches(rows: readonly MatchRow[], f: MatchFilters): MatchRow[] {
  return rows.filter(
    (r) =>
      (f.hero === null || r.heroId === f.hero) &&
      (f.mode === 'all' || r.gameMode === NORMAL_GAME_MODE) &&
      (f.result === 'all' ||
        (f.result === 'other'
          ? r.outcome !== 'win' && r.outcome !== 'loss'
          : r.outcome === f.result)) &&
      (f.ally === null || r.allies?.includes(f.ally) === true) &&
      (f.enemy === null || r.enemies?.includes(f.enemy) === true) &&
      (f.duration === 'all' || durationOf(r.durationS) === f.duration) &&
      (f.lead === 'all' ||
        (r.leads.at540 !== null && (f.lead === 'ahead' ? r.leads.at540 > 0 : r.leads.at540 < 0))),
  );
}

export interface Participant {
  playerSlot: number;
  accountId: number | null;
  team: number;
  heroId: number;
  pregameHeroId: number | null;
  kills: number;
  deaths: number;
  assists: number;
  netWorth: number;
  lastHits: number;
  denies: number;
  level: number | null;
  assignedLane: number | null;
}

export interface MatchItemEvent {
  seq: number;
  itemId: number;
  upgradeId: number;
  gameTimeS: number;
  soldTimeS: number | null;
  netWorthAtBuy: number | null;
  imbuedAbilityId: number | null;
}

export interface MatchDeathEvent {
  seq: number;
  gameTimeS: number;
  killerSlot: number | null;
  timeToKillS: number | null;
  deathDurationS: number | null;
  deathX: number | null;
  deathY: number | null;
}

export interface MatchDetail {
  /** Mon équipe d'abord, puis l'adverse ; vide si la composition est inconnue. */
  teams: Participant[][];
  /** `null` : bans inconnus pour ce match (jamais « aucun ban »). */
  bans: number[] | null;
  averageBadgeTeams: [number | null, number | null];
  /** Achats, améliorations et ventes d'objets du joueur pour ce match. */
  items: MatchItemEvent[];
  /** Morts détaillées du joueur (temps, tueur, TTK, coordonnées). */
  deaths: MatchDeathEvent[];
  /** Relevés des 12 joueurs ; null si le déroulé n'est pas importé. */
  timeline: Timeline | null;
}

export async function loadMatchDetail(db: Db, row: MatchRow): Promise<MatchDetail> {
  const [players, bans, badges, items, deaths, played] = await Promise.all([
    db
      .select({
        playerSlot: matchPlayer.playerSlot,
        accountId: matchPlayer.accountId,
        team: matchPlayer.team,
        heroId: matchPlayer.heroId,
        pregameHeroId: matchPlayer.pregameHeroId,
        kills: matchPlayer.kills,
        deaths: matchPlayer.deaths,
        assists: matchPlayer.assists,
        netWorth: matchPlayer.netWorth,
        lastHits: matchPlayer.lastHits,
        denies: matchPlayer.denies,
        level: matchPlayer.level,
        assignedLane: matchPlayer.assignedLane,
      })
      .from(matchPlayer)
      .where(eq(matchPlayer.matchId, row.matchId))
      .orderBy(desc(matchPlayer.netWorth), asc(matchPlayer.playerSlot))
      .all(),
    row.bansKnown
      ? db
          .select({ heroId: matchBan.heroId })
          .from(matchBan)
          .where(eq(matchBan.matchId, row.matchId))
          .all()
      : Promise.resolve(null),
    db
      .select({ t0: match.averageBadgeTeam0, t1: match.averageBadgeTeam1 })
      .from(match)
      .where(and(eq(match.matchId, row.matchId)))
      .get(),
    db
      .select({
        seq: myItem.seq,
        itemId: myItem.itemId,
        upgradeId: myItem.upgradeId,
        gameTimeS: myItem.gameTimeS,
        soldTimeS: myItem.soldTimeS,
        netWorthAtBuy: myItem.netWorthAtBuy,
        imbuedAbilityId: myItem.imbuedAbilityId,
      })
      .from(myItem)
      .where(and(eq(myItem.accountId, row.accountId), eq(myItem.matchId, row.matchId)))
      .orderBy(asc(myItem.gameTimeS), asc(myItem.seq))
      .all(),
    db
      .select({
        seq: myDeath.seq,
        gameTimeS: myDeath.gameTimeS,
        killerSlot: myDeath.killerSlot,
        timeToKillS: myDeath.timeToKillS,
        deathDurationS: myDeath.deathDurationS,
        deathX: myDeath.deathX,
        deathY: myDeath.deathY,
      })
      .from(myDeath)
      .where(and(eq(myDeath.accountId, row.accountId), eq(myDeath.matchId, row.matchId)))
      .orderBy(asc(myDeath.gameTimeS), asc(myDeath.seq))
      .all(),
    db
      .select({ body: matchTimeline.body })
      .from(matchTimeline)
      .where(eq(matchTimeline.matchId, row.matchId))
      .get(),
  ]);
  const mine = players.filter((p) => p.team === row.team);
  const theirs = players.filter((p) => p.team !== row.team);
  return {
    teams: players.length ? [mine, theirs] : [],
    bans: bans ? bans.map((b) => b.heroId) : null,
    averageBadgeTeams: [badges?.t0 ?? null, badges?.t1 ?? null],
    items,
    deaths,
    timeline: played?.body ? parseTimeline(played.body) : null,
  };
}
