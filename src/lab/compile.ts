// Compilation d'une QuerySpec validée en SQL paramétré (docs/04-lab.md §2).
// Les fragments fixes viennent de listes blanches ; toute valeur passe en paramètre.
import { type SQL, sql } from 'drizzle-orm';
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import { type GroupBy, type Node, type NumberField, needsLineup, type QuerySpec } from './spec';

/**
 * Population : mes matchs gagnés ou perdus, dans le mode et la période, puis les
 * N plus récents. Les conditions s'appliquent ensuite (cahier §8.3).
 */
function population(spec: QuerySpec): SQL {
  const p = spec.population;
  const filters: SQL[] = [sql`m.account_id = ${p.accountId}`, sql`m.outcome in ('win', 'loss')`];
  if (p.mode === 'normal') filters.push(sql`x.game_mode = ${NORMAL_GAME_MODE}`);
  if (p.from !== null) filters.push(sql`m.start_time >= ${p.from}`);
  if (p.to !== null) filters.push(sql`m.start_time <= ${p.to}`);
  return sql`select m.match_id, m.start_time, m.hero_id, m.team, m.outcome, m.kills, m.deaths,
      m.assists, m.net_worth, x.duration_s, x.average_badge, x.has_players
    from my_match m join match x on x.match_id = m.match_id
    where ${sql.join(filters, sql` and `)}
    order by m.start_time desc, m.match_id desc
    ${p.lastN !== null ? sql`limit ${p.lastN}` : sql``}`;
}

const NUMBER_COLUMNS: Record<NumberField, SQL> = {
  duration_min: sql.raw('p.duration_s / 60.0'),
  kills: sql.raw('p.kills'),
  deaths: sql.raw('p.deaths'),
  assists: sql.raw('p.assists'),
  net_worth: sql.raw('p.net_worth'),
};

const heroList = (heroes: number[]) =>
  sql.join(
    heroes.map((h) => sql`${h}`),
    sql`, `,
  );

function condition(n: Node): SQL {
  switch (n.kind) {
    case 'group': {
      if (n.children.length === 0) return n.not ? sql`0` : sql`1`;
      const joined = sql.join(
        n.children.map((c) => sql`(${condition(c)})`),
        n.op === 'and' ? sql` and ` : sql` or `,
      );
      return n.not ? sql`not (${joined})` : joined;
    }
    case 'hero':
      return n.op === 'in'
        ? sql`p.hero_id in (${heroList(n.heroes)})`
        : sql`p.hero_id not in (${heroList(n.heroes)})`;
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
        where mp.match_id = p.match_id and ${side} and +mp.hero_id in (${heroList(n.heroes)}))`;
      return n.op === 'in' ? exists : sql`not ${exists}`;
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
  }
}

/** Partie commune : population, puis matchs retenus après conditions. */
function retained(spec: QuerySpec): SQL {
  const lineup = needsLineup(spec) ? sql` and p.has_players = 1` : sql``;
  return sql`with pop as (${population(spec)}),
    kept as (select p.* from pop p where (${condition(spec.where)})${lineup})`;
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
 * Effectifs : population, matchs exclus faute de composition (si la requête en a
 * besoin), matchs retenus distincts.
 */
export function compileCounts(spec: QuerySpec): SQL {
  const lineup = needsLineup(spec);
  return sql`with pop as (${population(spec)})
    select count(*),
      ${lineup ? sql`sum(has_players = 0)` : sql`0`},
      (select count(*) from pop p where (${condition(spec.where)})${lineup ? sql` and p.has_players = 1` : sql``})
    from pop`;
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
