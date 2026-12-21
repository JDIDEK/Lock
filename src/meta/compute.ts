// Vue Meta de bout en bout : mes matchs, références de population, écarts.
import { and, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { Fetch } from '../api/client';
import type { Db } from '../db/client';
import { match, matchPlayer, myMatch } from '../db/schema';
import { COMPARABLE_MATCH_MODES, NORMAL_GAME_MODE } from '../ingest/normalize';
import { computeExcess, type RelationResult } from '../stats/excess';
import { buildCells, type MyPairMatch, type Relation } from './cells';
import {
  type Compact,
  cachedPairs,
  freshRef,
  loadPairs,
  monthOf,
  PopulationStore,
} from './reference';

export const DEFAULT_PERIOD_DAYS = 90;
const MAX_ROUNDS = 6;
/** Deux à la fois : à quatre, l'API répondait en 504 aux heures chargées (14/12/2026). */
const PARALLEL_DOWNLOADS = 2;

/** Filtres de la vue Meta (docs/05-fin-mvp.md §2) : seulement ce que la référence conditionne. */
export interface MetaFilter {
  /** Héros que je joue ; `null` = tous. */
  hero: number | null;
  /** Palier du badge moyen du match ; `null` = tous. */
  tier: number | null;
}

export const NO_FILTER: MetaFilter = { hero: null, tier: null };

export const tierOf = (badge: number) => Math.floor(badge / 10);

export interface MetaResult extends RelationResult {
  relation: Relation;
  /** Matchs distincts analysés. */
  matches: number;
  fallbacks: number;
  /** Matchs de la période écartés faute de composition ou de badge. */
  excluded: number;
  /** Matchs qui composent chaque ligne (drilldown F10), du plus récent au plus ancien. */
  matchIds: Map<number, number[]>;
  /** Choix des filtres : héros joués et paliers rencontrés sur la période, filtres ignorés. */
  options: { heroes: number[]; tiers: number[] };
}

type PairRow = MyPairMatch & { startTime: number };

/** Mes matchs depuis `since`, vus depuis chaque autre héros (adversaire ou allié). */
async function myPairMatches(
  db: Db,
  accountId: number,
  relation: Relation,
  since: number,
): Promise<PairRow[]> {
  const rows = await db
    .select({
      matchId: myMatch.matchId,
      startTime: myMatch.startTime,
      hero: myMatch.heroId,
      outcome: myMatch.outcome,
      badge: match.averageBadge,
      won: sql<number>`${match.winningTeam} = ${myMatch.team}`,
      other: matchPlayer.heroId,
    })
    .from(myMatch)
    .innerJoin(match, eq(match.matchId, myMatch.matchId))
    .innerJoin(matchPlayer, eq(matchPlayer.matchId, myMatch.matchId))
    .where(
      and(
        eq(myMatch.accountId, accountId),
        gte(myMatch.startTime, since),
        eq(match.gameMode, NORMAL_GAME_MODE),
        inArray(match.matchMode, COMPARABLE_MATCH_MODES),
        eq(match.hasPlayers, true),
        isNotNull(match.averageBadge),
        or(isNull(matchPlayer.accountId), ne(matchPlayer.accountId, accountId)),
        relation === 'enemy'
          ? ne(matchPlayer.team, myMatch.team)
          : eq(matchPlayer.team, myMatch.team),
      ),
    )
    .orderBy(sql`${myMatch.startTime} desc`)
    .all();
  return rows.map((r) => ({
    matchId: r.matchId,
    startTime: r.startTime,
    month: monthOf(r.startTime),
    badge: r.badge as number,
    hero: r.hero,
    other: r.other,
    won: Boolean(r.won),
    eligible: r.outcome === 'win' || r.outcome === 'loss',
  }));
}

/** Matchs de la période et des filtres que le calcul ne peut pas utiliser. */
async function countExcluded(
  db: Db,
  accountId: number,
  since: number,
  filter: MetaFilter,
): Promise<number> {
  const row = await db
    .select({ n: sql<number>`count(*)` })
    .from(myMatch)
    .innerJoin(match, eq(match.matchId, myMatch.matchId))
    .where(
      and(
        eq(myMatch.accountId, accountId),
        gte(myMatch.startTime, since),
        filter.hero === null ? undefined : eq(myMatch.heroId, filter.hero),
        // Un badge inconnu ne peut pas être rangé dans un palier : il reste compté.
        filter.tier === null
          ? undefined
          : sql`(${match.averageBadge} is null or ${match.averageBadge} / 10 = ${filter.tier})`,
        sql`(${match.hasPlayers} = 0 or ${match.averageBadge} is null or ${match.gameMode} != ${NORMAL_GAME_MODE} or ${match.matchMode} not in (${sql.join(
          COMPARABLE_MATCH_MODES.map((m) => sql`${m}`),
          sql`, `,
        )}))`,
      ),
    )
    .get();
  return Number(row?.n ?? 0);
}

/** Début (UTC) du mois de `unixSeconds` : les références sont mensuelles. */
export function monthStart(unixSeconds: number): number {
  const d = new Date(unixSeconds * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
}

export async function computeMeta(
  db: Db,
  accountId: number,
  relation: Relation,
  options: {
    now?: number;
    fetch?: Fetch;
    sleep?: (ms: number) => Promise<void>;
    /** Début de la période (secondes Unix) ; sinon les DEFAULT_PERIOD_DAYS derniers jours. */
    since?: number;
    days?: number;
    filter?: MetaFilter;
    /** Références chargées / à charger, pour une barre de progression. */
    onProgress?: (done: number, pending: number) => void;
  } = {},
): Promise<MetaResult> {
  const now = options.now ?? Date.now();
  const since =
    options.since ?? Math.floor(now / 1000) - (options.days ?? DEFAULT_PERIOD_DAYS) * 86_400;
  const filter = options.filter ?? NO_FILTER;
  // Le retrait de mes matchs porte sur des mois entiers : on lit donc tout le premier
  // mois, même avant `since`, et tous les héros et paliers, même hors filtre.
  const all = await myPairMatches(db, accountId, relation, monthStart(since));
  const inPeriod = (m: PairRow) => m.startTime >= since;
  const observed = (m: PairRow) =>
    inPeriod(m) &&
    (filter.hero === null || m.hero === filter.hero) &&
    (filter.tier === null || tierOf(m.badge) === filter.tier);
  const mine = all.filter(observed);
  // Mois de la période, filtres ignorés : le repli « période entière » ne dépend pas
  // des filtres, donc une ligne filtrée est la restriction exacte de la ligne complète.
  const months = [...new Set(all.filter(inPeriod).map((m) => m.month))].sort();
  const store = new PopulationStore(relation);
  const loadOptions = {
    now,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.sleep ? { sleep: options.sleep } : {}),
  };

  // On télécharge d'abord les badges exacts, puis seulement ce que l'élargissement demande.
  let cells = buildCells(all, months, store, observed);
  for (let round = 0; round < MAX_ROUNDS && cells.missing.length > 0; round++) {
    const wanted = cells.missing.filter(({ month, badge }) => !store.has(month, badge));
    const cached = await cachedPairs(db, relation, wanted);
    const todo = wanted.filter((slice) => {
      const known = freshRef(cached(slice), slice.month, now);
      if (known) store.add(slice.month, slice.badge, known as Compact);
      return !known;
    });
    // Quelques requêtes à la fois (0,4 à 10 s et ≈ 40 Mo lus côté serveur chacune).
    for (let i = 0; i < todo.length; i += PARALLEL_DOWNLOADS) {
      const batch = todo.slice(i, i + PARALLEL_DOWNLOADS);
      const loaded = await Promise.all(
        batch.map((slice) => loadPairs(db, relation, slice, cached(slice), loadOptions)),
      );
      batch.forEach(({ month, badge }, j) => {
        store.add(month, badge, loaded[j] ?? []);
      });
      options.onProgress?.(store.size, store.size + todo.length - i - batch.length);
    }
    cells = buildCells(all, months, store, observed);
  }
  const result = computeExcess(cells.observations, cells.cells);
  // Construite depuis les observations du calcul : même effectif que la ligne (§3).
  const matchIds = new Map<number, number[]>();
  for (const o of cells.observations) {
    const ids = matchIds.get(o.group) ?? [];
    ids.push(o.matchId);
    matchIds.set(o.group, ids);
  }
  const period = all.filter(inPeriod);
  return {
    ...result,
    relation,
    matches: new Set(mine.filter((m) => m.eligible).map((m) => m.matchId)).size,
    fallbacks: cells.fallbacks,
    excluded: await countExcluded(db, accountId, since, filter),
    matchIds,
    options: {
      heroes: [...new Set(period.map((m) => m.hero))],
      tiers: [...new Set(period.map((m) => tierOf(m.badge)))].sort((a, b) => a - b),
    },
  };
}
