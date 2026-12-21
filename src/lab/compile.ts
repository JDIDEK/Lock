// Compilation d'une QuerySpec validée en SQL paramétré (docs/04-lab.md §2).
// Les fragments fixes viennent de listes blanches ; toute valeur passe en paramètre.
import { type SQL, sql } from 'drizzle-orm';
import { DEFAULT_GAP } from '../analysis/sessions';
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import {
  type GroupBy,
  type Needs,
  type Node,
  type NumberField,
  needsOf,
  type QuerySpec,
} from './spec';

/**
 * Sessions en SQL, sur tout l'historique du compte : mêmes règles que
 * `analysis/sessions.ts`, avec la pause par défaut. Le réglage de la vue Sessions
 * n'y change rien, sinon une requête partagée répondrait autre chose ailleurs.
 */
const sessionCtes = (accountId: number): SQL => sql`
  gaps as (select m.match_id, m.start_time, m.outcome,
      m.start_time - lag(m.start_time + x.duration_s) over (order by m.start_time, m.match_id) as pause
    from my_match m join match x on x.match_id = m.match_id
    where m.account_id = ${accountId}),
  sessions as (select *, sum(pause is null or pause > ${sql.raw(String(DEFAULT_GAP * 60))})
      over (order by start_time, match_id rows unbounded preceding) as session from gaps),
  numbered as (select *, row_number() over (partition by session order by start_time, match_id)
      as session_position from sessions),
  place as (select match_id, session_position,
      session_position - 1 - coalesce(max(case when outcome != 'loss' then session_position end)
        over (partition by session order by session_position
          rows between unbounded preceding and 1 preceding), 0) as losses_before
    from numbered),`;

const mine = (column: string) =>
  sql.raw(`case when m.team = 0 then tl.${column} else -tl.${column} end`);

/**
 * Population : mes matchs gagnés ou perdus, dans le mode et la période, puis les
 * N plus récents. Les conditions s'appliquent ensuite (cahier §8.3).
 */
function population(spec: QuerySpec, needs: Needs): SQL {
  const p = spec.population;
  const filters: SQL[] = [sql`m.account_id = ${p.accountId}`, sql`m.outcome in ('win', 'loss')`];
  if (p.mode === 'normal') filters.push(sql`x.game_mode = ${NORMAL_GAME_MODE}`);
  if (p.from !== null) filters.push(sql`m.start_time >= ${p.from}`);
  if (p.to !== null) filters.push(sql`m.start_time <= ${p.to}`);
  const columns: SQL[] = [
    sql`m.match_id, m.start_time, m.hero_id, m.team, m.outcome, m.kills, m.deaths, m.assists,
      m.net_worth, m.last_hits, m.denies, x.duration_s, x.average_badge, x.has_players`,
  ];
  const joins: SQL[] = [];
  if (needs.items) {
    columns.push(sql`exists (select 1 from my_item i
      where i.account_id = m.account_id and i.match_id = m.match_id) as has_items`);
  }
  if (needs.leads) {
    columns.push(sql`${mine('lead_540')} as lead_9, ${mine('lead_900')} as lead_15,
      tl.match_id is not null as has_leads`);
    joins.push(sql`left join match_timeline tl on tl.match_id = m.match_id`);
  }
  if (needs.session) {
    columns.push(sql`s.session_position, s.losses_before`);
    joins.push(sql`join place s on s.match_id = m.match_id`);
  }
  return sql`select ${sql.join(columns, sql`, `)}
    from my_match m join match x on x.match_id = m.match_id ${sql.join(joins, sql` `)}
    where ${sql.join(filters, sql` and `)}
    order by m.start_time desc, m.match_id desc
    ${p.lastN !== null ? sql`limit ${p.lastN}` : sql``}`;
}

/** CTE communes : les sessions si la requête s'en sert, puis la population. */
const withPopulation = (spec: QuerySpec, needs: Needs): SQL =>
  sql`with ${needs.session ? sessionCtes(spec.population.accountId) : sql``}
    pop as (${population(spec, needs)})`;

const NUMBER_COLUMNS: Record<NumberField, SQL> = {
  duration_min: sql.raw('p.duration_s / 60.0'),
  kills: sql.raw('p.kills'),
  deaths: sql.raw('p.deaths'),
  assists: sql.raw('p.assists'),
  net_worth: sql.raw('p.net_worth'),
  souls_per_min: sql.raw('p.net_worth * 60.0 / max(p.duration_s, 1)'),
  last_hits: sql.raw('p.last_hits'),
  denies: sql.raw('p.denies'),
  lead_9: sql.raw('p.lead_9'),
  lead_15: sql.raw('p.lead_15'),
  session_position: sql.raw('p.session_position'),
  losses_before: sql.raw('p.losses_before'),
};

const idList = (ids: number[]) =>
  sql.join(
    ids.map((h) => sql`${h}`),
    sql`, `,
  );

function condition(n: Node, accountId: number): SQL {
  switch (n.kind) {
    case 'group': {
      if (n.children.length === 0) return n.not ? sql`0` : sql`1`;
      const joined = sql.join(
        n.children.map((c) => sql`(${condition(c, accountId)})`),
        n.op === 'and' ? sql` and ` : sql` or `,
      );
      return n.not ? sql`not (${joined})` : joined;
    }
    case 'hero':
      return n.op === 'in'
        ? sql`p.hero_id in (${idList(n.heroes)})`
        : sql`p.hero_id not in (${idList(n.heroes)})`;
    case 'enemy':
    case 'ally': {
      const side =
        n.kind === 'enemy'
          ? sql`mp.team != p.team`
          : sql`mp.team = p.team and mp.hero_id != p.hero_id`;
      // `+mp.hero_id` : empêche SQLite de choisir l'index par héros (des milliers de
      // lignes par héros) au lieu de la clé primaire par match (12 lignes). Mesuré
      // sur 10 000 matchs : 8,6 s → 21 ms.
      const exists = sql`exists (select 1 from match_player mp
        where mp.match_id = p.match_id and ${side} and +mp.hero_id in (${idList(n.heroes)}))`;
      return n.op === 'in' ? exists : sql`not ${exists}`;
    }
    case 'item': {
      const bought = sql`exists (select 1 from my_item i
        where i.account_id = ${accountId} and i.match_id = p.match_id and +i.item_id in (${idList(n.items)}))`;
      return n.op === 'in' ? bought : sql`not ${bought}`;
    }
    case 'result':
      return sql`p.outcome = ${n.value}`;
    case 'number': {
      const column = NUMBER_COLUMNS[n.field];
      switch (n.op) {
        case 'eq':
          return sql`${column} = ${n.value}`;
        case 'ne':
          return sql`${column} != ${n.value}`;
        case 'gt':
          return sql`${column} > ${n.value}`;
        case 'lt':
          return sql`${column} < ${n.value}`;
        case 'between':
          return sql`${column} between ${n.value} and ${n.value2 ?? n.value}`;
      }
    }
  }
}

/** Tranches de durée, en minutes : bornes basses incluses. */
export const DURATION_BUCKETS = [0, 20, 25, 30, 35, 40] as const;

const durationBucket = sql.raw(
  `case ${[...DURATION_BUCKETS]
    .reverse()
    .map((b) => `when p.duration_s >= ${b * 60} then ${b}`)
    .join(' ')} end`,
);

/** Au-delà, une seule ligne : « 5e match et plus », « 3 défaites et plus ». */
export const SESSION_POSITION_MAX = 5;
export const LOSSES_BEFORE_MAX = 3;

/** Expression de la clé de regroupement et jointure éventuelle. */
function grouping(g: GroupBy, i: number): { key: SQL; join: SQL } {
  const alias = sql.raw(`g${i}`);
  switch (g) {
    case 'hero':
      return { key: sql`p.hero_id`, join: sql`` };
    case 'enemy':
      return {
        key: sql`${alias}.hero_id`,
        join: sql`join match_player ${alias} on ${alias}.match_id = p.match_id and ${alias}.team != p.team`,
      };
    case 'ally':
      return {
        key: sql`${alias}.hero_id`,
        join: sql`join match_player ${alias} on ${alias}.match_id = p.match_id and ${alias}.team = p.team and ${alias}.hero_id != p.hero_id`,
      };
    case 'week':
      // Lundi de la semaine (UTC), en secondes Unix.
      return {
        key: sql`cast(strftime('%s', date(p.start_time, 'unixepoch', '-6 days', 'weekday 1')) as integer)`,
        join: sql``,
      };
    case 'duration':
      return { key: durationBucket, join: sql`` };
    case 'badge_tier':
      return { key: sql`p.average_badge / 10`, join: sql`` };
    case 'lead_9':
      // Égalité parfaite : jamais vue, rangée avec « derrière » pour ne perdre aucun match.
      return {
        key: sql`case when p.lead_9 is null then null when p.lead_9 > 0 then 1 else -1 end`,
        join: sql``,
      };
    case 'session_position':
      return {
        key: sql.raw(`min(p.session_position, ${SESSION_POSITION_MAX})`),
        join: sql``,
      };
    case 'losses_before':
      return { key: sql.raw(`min(p.losses_before, ${LOSSES_BEFORE_MAX})`), join: sql`` };
  }
}

/** Matchs dont les données nécessaires manquent : écartés et comptés, jamais devinés. */
function known(needs: Needs): SQL {
  const filters = [
    ...(needs.lineup ? [sql`p.has_players = 1`] : []),
    ...(needs.items ? [sql`p.has_items = 1`] : []),
    ...(needs.leads ? [sql`p.has_leads = 1`] : []),
  ];
  return filters.length ? sql.join(filters, sql` and `) : sql`1`;
}

/** Partie commune : population, puis matchs retenus après conditions. */
function retained(spec: QuerySpec): SQL {
  const needs = needsOf(spec);
  return sql`${withPopulation(spec, needs)},
    kept as (select p.* from pop p
      where (${condition(spec.where, spec.population.accountId)}) and ${known(needs)})`;
}

/**
 * Résultat agrégé. Colonnes : clés de regroupement (0 à 2), matchs, victoires,
 * Σ kills, Σ morts, Σ assists, moyenne des âmes par minute.
 */
export function compileAggregate(spec: QuerySpec, groupBy: readonly GroupBy[] = spec.groupBy): SQL {
  // `groupBy` vide donne la ligne d'ensemble, avec les mêmes matchs retenus que
  // le résultat groupé (y compris l'exigence de composition).
  const groups = groupBy.map(grouping);
  const keys = groups.map((g) => g.key);
  const select = [
    ...keys,
    sql`count(*)`,
    sql`sum(p.outcome = 'win')`,
    sql`sum(p.kills)`,
    sql`sum(p.deaths)`,
    sql`sum(p.assists)`,
    sql`avg(p.net_worth * 60.0 / max(p.duration_s, 1))`,
  ];
  return sql`${retained(spec)}
    select ${sql.join(select, sql`, `)}
    from kept p ${sql.join(
      groups.map((g) => g.join),
      sql` `,
    )}
    ${keys.length ? sql`group by ${sql.join(keys, sql`, `)}` : sql``}`;
}

/**
 * Effectifs : population, matchs exclus faute de composition, puis faute d'objets ou
 * de relevés (si la requête en a besoin), matchs retenus distincts.
 */
export function compileCounts(spec: QuerySpec): SQL {
  const needs = needsOf(spec);
  const lineup = needs.lineup ? sql`p.has_players = 1` : sql`1`;
  return sql`${withPopulation(spec, needs)}
    select count(*), sum(not (${lineup})), sum((${lineup}) and not (${known(needs)})),
      sum((${condition(spec.where, spec.population.accountId)}) and ${known(needs)})
    from pop p`;
}

/** Matchs d'une ligne du résultat, pour le drilldown (F16). */
export function compileMatchIds(spec: QuerySpec, keys: readonly (number | null)[]): SQL {
  const groups = spec.groupBy.map(grouping);
  const filters = groups.map((g, i) => {
    const value = keys[i];
    return value === null || value === undefined ? sql`${g.key} is null` : sql`${g.key} = ${value}`;
  });
  return sql`${retained(spec)}
    select distinct p.match_id from kept p ${sql.join(
      groups.map((g) => g.join),
      sql` `,
    )}
    ${filters.length ? sql`where ${sql.join(filters, sql` and `)}` : sql``}
    order by p.start_time desc`;
}
