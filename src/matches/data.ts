// Lecture des matchs pour la vue Matchs (docs/03-vue-matchs.md) : une lecture
// par version des données, puis filtres en mémoire.
import { and, asc, desc, eq, lt, lte, or, sql } from 'drizzle-orm';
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
}

/** Héros croisés dans un match : alliés (hors moi) et adversaires. */
export interface Lineup {
  allies: number[];
  enemies: number[];
}
/** Compositions importées, par match ; un match absent a une composition inconnue. */
export type Lineups = ReadonlyMap<number, Lineup>;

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

/**
 * Compositions de tous mes matchs. Lues à part (120 000 lignes pour 10 000 matchs) :
 * seules la liste des matchs et la page d'un héros en ont besoin.
 */
export async function loadLineups(db: Db, accountId: number): Promise<Lineups> {
  const rows = await db
    .select({
      matchId: matchPlayer.matchId,
      hero: myMatch.heroId,
      // Héros négatif : il joue dans mon équipe.
      encoded: sql<string>`group_concat(iif(${matchPlayer.team} = ${myMatch.team}, -${matchPlayer.heroId}, ${matchPlayer.heroId}))`,
    })
    .from(matchPlayer)
    .innerJoin(myMatch, eq(myMatch.matchId, matchPlayer.matchId))
    .where(eq(myMatch.accountId, accountId))
    .groupBy(matchPlayer.matchId)
    .all();
  return new Map(
    rows.map(({ matchId, hero, encoded }) => {
      const players = encoded.split(',').map(Number);
      const allies = players.filter((h) => h < 0).map((h) => -h);
      const me = allies.indexOf(hero);
      if (me >= 0) allies.splice(me, 1);
      return [matchId, { allies, enemies: players.filter((h) => h > 0) }];
    }),
  );
}

/** Lus par pages : 10 000 lignes décodées d'un coup figeraient l'interface 200 ms. */
const PAGE = 2000;

/** Mes matchs, du plus récent au plus ancien. */
export async function loadMyMatches(db: Db, accountId: number): Promise<MatchRow[]> {
  const all: MatchRow[] = [];
  for (;;) {
    const page = await loadPage(db, accountId, all.at(-1));
    for (const row of page) all.push(row);
    if (page.length < PAGE) return all;
  }
}

async function loadPage(
  db: Db,
  accountId: number,
  after: { startTime: number; matchId: number } | undefined,
): Promise<MatchRow[]> {
  const rows = await db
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
      and(eq(myFinalStats.accountId, myMatch.accountId), eq(myFinalStats.matchId, myMatch.matchId)),
    )
    .leftJoin(matchTimeline, eq(matchTimeline.matchId, myMatch.matchId))
    .where(
      and(
        eq(myMatch.accountId, accountId),
        after && lte(myMatch.startTime, after.startTime),
        after && or(lt(myMatch.startTime, after.startTime), lt(myMatch.matchId, after.matchId)),
      ),
    )
    .orderBy(desc(myMatch.startTime), desc(myMatch.matchId))
    .limit(PAGE)
    .all();

  return rows.map(({ outcomeSource, final, lead540, lead900, lead1200, ...r }) => {
    // En base, l'écart est celui de l'équipe 0 : retourné si je suis dans l'équipe 1.
    const mine = (lead: number | null) => (lead === null ? null : r.team === 0 ? lead : -lead);
    return {
      ...r,
      derived: outcomeSource === 'derive',
      final: parseFinal(final),
      hasItems: final !== null,
      leads: { at540: mine(lead540), at900: mine(lead900), at1200: mine(lead1200) },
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

/** Un filtre sur une composition inconnue, ou pas encore lue, ne retient jamais le match. */
export function filterMatches(
  rows: readonly MatchRow[],
  f: MatchFilters,
  lineups: Lineups = new Map(),
): MatchRow[] {
  return rows.filter(
    (r) =>
      (f.hero === null || r.heroId === f.hero) &&
      (f.mode === 'all' || r.gameMode === NORMAL_GAME_MODE) &&
      (f.result === 'all' ||
        (f.result === 'other'
          ? r.outcome !== 'win' && r.outcome !== 'loss'
          : r.outcome === f.result)) &&
      (f.ally === null || lineups.get(r.matchId)?.allies.includes(f.ally) === true) &&
      (f.enemy === null || lineups.get(r.matchId)?.enemies.includes(f.enemy) === true) &&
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

export interface TeamTotals {
  kills: number;
  deaths: number;
  netWorth: number;
}

export const teamTotals = (players: readonly Participant[]): TeamTotals => ({
  kills: players.reduce((a, p) => a + p.kills, 0),
  deaths: players.reduce((a, p) => a + p.deaths, 0),
  netWorth: players.reduce((a, p) => a + p.netWorth, 0),
});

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
