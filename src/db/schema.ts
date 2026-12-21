// Schéma de la base locale. Une table par grain d'observation (ADR 0004 §5).
// Conventions : horodatages en secondes Unix UTC, booléens en entiers 0/1,
// `null` = inconnu (jamais remplacé par une valeur par défaut).
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from 'drizzle-orm/sqlite-core';

/** Résultats possibles d'un match pour le joueur suivi (voir docs/00-spike-api.md §2.1). */
export const OUTCOMES = [
  'win',
  'loss',
  'abandon',
  'penalized',
  'party_penalized',
  'not_scored',
  'invalid',
] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** `api` : outcome officiel ; `derive` : recalculé depuis l'équipe gagnante (outcome 0). */
export const OUTCOME_SOURCES = ['api', 'derive'] as const;
export type OutcomeSource = (typeof OUTCOME_SOURCES)[number];

export const JOB_KINDS = ['history', 'bulk_players', 'bulk_self', 'detail'] as const;
export const JOB_STATES = ['pending', 'running', 'done', 'failed'] as const;

const inList = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(', ')})`);

export const account = sqliteTable('account', {
  accountId: integer('account_id').primaryKey(),
  personaName: text('persona_name'),
  avatarUrl: text('avatar_url'),
  addedAt: integer('added_at').notNull(),
  /**
   * Dernière passe historique réussie (secondes Unix). Gardée ici et non lue dans
   * la file : une nouvelle synchro remet la tâche « history » en attente.
   */
  lastSyncAt: integer('last_sync_at'),
});

export const match = sqliteTable(
  'match',
  {
    matchId: integer('match_id').primaryKey(),
    startTime: integer('start_time').notNull(),
    durationS: integer('duration_s').notNull(),
    matchMode: integer('match_mode').notNull(),
    gameMode: integer('game_mode').notNull(),
    winningTeam: integer('winning_team'),
    averageBadge: integer('average_badge'),
    averageBadgeTeam0: integer('average_badge_team0'),
    averageBadgeTeam1: integer('average_badge_team1'),
    notScored: integer('not_scored', { mode: 'boolean' }),
    lowPriPool: integer('low_pri_pool', { mode: 'boolean' }),
    // Une liste de bans vide dans l'API veut dire « inconnu », pas « aucun ban ».
    bansKnown: integer('bans_known', { mode: 'boolean' }).notNull().default(false),
    hasPlayers: integer('has_players', { mode: 'boolean' }).notNull().default(false),
    hasDetail: integer('has_detail', { mode: 'boolean' }).notNull().default(false),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('match_start_time_idx').on(t.startTime)],
);

export const matchPlayer = sqliteTable(
  'match_player',
  {
    matchId: integer('match_id')
      .notNull()
      .references(() => match.matchId, { onDelete: 'cascade' }),
    playerSlot: integer('player_slot').notNull(),
    accountId: integer('account_id'),
    team: integer('team').notNull(),
    heroId: integer('hero_id').notNull(),
    pregameHeroId: integer('pregame_hero_id'),
    kills: integer('kills').notNull(),
    deaths: integer('deaths').notNull(),
    assists: integer('assists').notNull(),
    netWorth: integer('net_worth').notNull(),
    lastHits: integer('last_hits').notNull(),
    denies: integer('denies').notNull(),
    level: integer('level'),
    assignedLane: integer('assigned_lane'),
    abandonTimeS: integer('abandon_time_s'),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.playerSlot] }),
    index('match_player_hero_idx').on(t.heroId),
    index('match_player_account_idx').on(t.accountId),
  ],
);

export const matchBan = sqliteTable(
  'match_ban',
  {
    matchId: integer('match_id')
      .notNull()
      .references(() => match.matchId, { onDelete: 'cascade' }),
    heroId: integer('hero_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.heroId] })],
);

export const myMatch = sqliteTable(
  'my_match',
  {
    accountId: integer('account_id')
      .notNull()
      .references(() => account.accountId, { onDelete: 'cascade' }),
    matchId: integer('match_id')
      .notNull()
      .references(() => match.matchId, { onDelete: 'cascade' }),
    // Dupliqué depuis `match` : les filtres de période doivent rester sous 150 ms (P03).
    startTime: integer('start_time').notNull(),
    heroId: integer('hero_id').notNull(),
    team: integer('team').notNull(),
    outcome: text('outcome', { enum: OUTCOMES }).notNull(),
    outcomeSource: text('outcome_source', { enum: OUTCOME_SOURCES }).notNull(),
    badge: integer('badge'),
    rankedDelta: integer('ranked_delta'),
    calibrationLeft: integer('calibration_left'),
    usedDemotionProtection: integer('used_demotion_protection', { mode: 'boolean' }),
    kills: integer('kills').notNull(),
    deaths: integer('deaths').notNull(),
    assists: integer('assists').notNull(),
    netWorth: integer('net_worth').notNull(),
    lastHits: integer('last_hits').notNull(),
    denies: integer('denies').notNull(),
    heroLevel: integer('hero_level'),
    abandonedTimeS: integer('abandoned_time_s'),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.matchId] }),
    index('my_match_account_time_idx').on(t.accountId, t.startTime),
    check('my_match_outcome_chk', inList('outcome', OUTCOMES)),
    check('my_match_outcome_source_chk', inList('outcome_source', OUTCOME_SOURCES)),
  ],
);

export const myItem = sqliteTable(
  'my_item',
  {
    accountId: integer('account_id').notNull(),
    matchId: integer('match_id').notNull(),
    seq: integer('seq').notNull(),
    itemId: integer('item_id').notNull(),
    upgradeId: integer('upgrade_id').notNull(),
    gameTimeS: integer('game_time_s').notNull(),
    soldTimeS: integer('sold_time_s'),
    netWorthAtBuy: integer('net_worth_at_buy'),
    imbuedAbilityId: integer('imbued_ability_id'),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.matchId, t.seq] }),
    index('my_item_item_idx').on(t.itemId),
  ],
);

export const myFinalStats = sqliteTable(
  'my_final_stats',
  {
    accountId: integer('account_id').notNull(),
    matchId: integer('match_id').notNull(),
    // JSON : la liste des statistiques change avec les patchs. Les champs utilisés
    // par une vue deviendront des colonnes générées indexées.
    stats: text('stats', { mode: 'json' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.matchId] })],
);

export const myDeath = sqliteTable(
  'my_death',
  {
    accountId: integer('account_id').notNull(),
    matchId: integer('match_id').notNull(),
    seq: integer('seq').notNull(),
    gameTimeS: integer('game_time_s').notNull(),
    killerSlot: integer('killer_slot'),
    timeToKillS: real('time_to_kill_s'),
    deathDurationS: integer('death_duration_s'),
    deathX: real('death_x'),
    deathY: real('death_y'),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.matchId, t.seq] })],
);

/** File d'import. Exception à la convention : horodatages en millisecondes. */
export const ingestJob = sqliteTable(
  'ingest_job',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind', { enum: JOB_KINDS }).notNull(),
    key: text('key').notNull(),
    accountId: integer('account_id').notNull(),
    state: text('state', { enum: JOB_STATES }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextRunAt: integer('next_run_at').notNull(),
    lastError: text('last_error'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    unique('ingest_job_kind_key_uq').on(t.kind, t.key),
    index('ingest_job_ready_idx').on(t.state, t.nextRunAt),
    check('ingest_job_kind_chk', inList('kind', JOB_KINDS)),
    check('ingest_job_state_chk', inList('state', JOB_STATES)),
  ],
);

/** Enregistrements refusés par la validation : comptés dans la couverture, jamais imputés. */
export const ingestReject = sqliteTable(
  'ingest_reject',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    accountId: integer('account_id').notNull(),
    kind: text('kind', { enum: JOB_KINDS }).notNull(),
    key: text('key').notNull(),
    reason: text('reason').notNull(),
    at: integer('at').notNull(),
  },
  (t) => [index('ingest_reject_account_idx').on(t.accountId)],
);

/** Références de population, gardées pour pouvoir recalculer un résultat à l'identique. */
export const refCache = sqliteTable(
  'ref_cache',
  {
    route: text('route').notNull(),
    params: text('params').notNull(),
    fetchedAt: integer('fetched_at').notNull(),
    body: text('body').notNull(),
  },
  (t) => [primaryKey({ columns: [t.route, t.params] })],
);

/** Requêtes nommées du Data Lab, propres à un profil (docs/04-lab.md §6.1). */
export const savedQuery = sqliteTable(
  'saved_query',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    accountId: integer('account_id')
      .notNull()
      .references(() => account.accountId, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    // QuerySpec en JSON, revalidée par Zod à chaque lecture.
    spec: text('spec').notNull(),
    methodVersion: text('method_version').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [unique('saved_query_account_name_uq').on(t.accountId, t.name)],
);

/**
 * Déroulé d'un match (docs/13 §4) : relevés cumulés des 12 joueurs, objectifs et
 * mid-boss, réduits à ≈ 5 Ko depuis le détail de ≈ 1 Mo. Les écarts d'âmes à
 * 9, 15 et 20 min (équipe 0 − équipe 1) sont en colonnes : les analyses sur des
 * milliers de matchs ne doivent pas relire le JSON.
 */
export const matchTimeline = sqliteTable('match_timeline', {
  matchId: integer('match_id')
    .primaryKey()
    .references(() => match.matchId, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  lead540: integer('lead_540'),
  lead900: integer('lead_900'),
  lead1200: integer('lead_1200'),
});

/** Objectifs suivis dans la vue Coach : une statistique, sur un héros ou tous. */
export const coachGoal = sqliteTable(
  'coach_goal',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    accountId: integer('account_id')
      .notNull()
      .references(() => account.accountId, { onDelete: 'cascade' }),
    metric: text('metric').notNull(),
    heroId: integer('hero_id'),
    /** Percentile médian et effectif au départ : le point de comparaison du suivi. */
    baselinePct: real('baseline_pct').notNull(),
    baselineN: integer('baseline_n').notNull(),
    createdAt: integer('created_at').notNull(),
    closedAt: integer('closed_at'),
  },
  (t) => [index('coach_goal_account_idx').on(t.accountId)],
);
