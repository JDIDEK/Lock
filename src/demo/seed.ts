// Mode démo (cahier §5.1) : une carrière fictive cohérente et toutes les références
// dont les vues ont besoin, dans SQLite, pour découvrir l'application sans compte
// et sans requête. Les références sont rangées à part (`api/scope.ts`).
import type { BatchItem } from 'drizzle-orm/batch';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { cacheKey } from '../api/scope';
import { LOWER_IS_BETTER, type Metric } from '../benchmarks/metrics';
import { demoItemKey, ITEM_ROUTE } from '../builds/reference';
import type { Db } from '../db/client';
import {
  account,
  match,
  matchBan,
  matchPlayer,
  matchTimeline,
  myDeath,
  myFinalStats,
  myItem,
  myMatch,
  refCache,
  savedQuery,
} from '../db/schema';
import { forgetAccount } from '../ingest/forget';
import { emptyWhere, type GroupBy, type PortableSpec } from '../lab/spec';
import { monthOf } from '../meta/reference';
import { METHOD_VERSION, seededRandom } from '../stats/core';
import { DEMO_ACCOUNT_ID } from './account';
import {
  badgeForPoints,
  type Career,
  generateCareer,
  heroBuild,
  LINEUP,
  SUB_RANK_XP,
} from './career';
import { type Catalog, loadCatalog } from './catalog';

export { DEMO_ACCOUNT_ID } from './account';

const DAY = 86_400;
const DEMO_MATCHES = 240;

type Item = BatchItem<'sqlite'>;

/** Insère une carrière par lots atomiques (limite de paramètres de SQLite respectée). */
export async function storeCareer(db: Db, career: Career): Promise<void> {
  const insert = async <T extends SQLiteTable>(
    table: T,
    rows: T['$inferInsert'][],
    size: number,
  ) => {
    const items: Item[] = [];
    for (let i = 0; i < rows.length; i += size)
      items.push(db.insert(table).values(rows.slice(i, i + size)));
    if (items.length) await db.batch(items as [Item, ...Item[]]);
  };
  await insert(match, career.matches, 500);
  await insert(myMatch, career.mine, 500);
  await insert(matchPlayer, career.players, 1000);
  await insert(matchBan, career.bans, 2000);
  await insert(myItem, career.items, 1000);
  await insert(myFinalStats, career.stats, 500);
  await insert(myDeath, career.deaths, 1000);
  await insert(matchTimeline, career.timelines, 200);
}

/** Toutes les références de population qu'une carrière fictive demande. */
export function careerReferences(
  career: Career,
  catalog: Catalog,
  nowSec: number,
  inDemo: boolean,
): (typeof refCache.$inferInsert)[] {
  const rows: (typeof refCache.$inferInsert)[] = [];
  const add = (route: string, params: object, body: unknown) =>
    rows.push({
      route,
      params: cacheKey(params, inDemo),
      fetchedAt: nowSec,
      body: JSON.stringify(body),
    });
  const months = [...new Set(career.matches.map((m) => monthOf(m.startTime)))];
  const badges = [...new Set(career.matches.map((m) => m.averageBadge ?? 0))];

  // Distributions réelles d'un palier (catalog.json), réduites aux héros des parties.
  const distributions = Object.fromEntries(
    LINEUP.map((hero) => [
      hero,
      Object.fromEntries(catalog.metrics.map((m, i) => [m, catalog.quantiles[hero]?.[i] ?? []])),
    ]),
  );
  // Le palier au-dessus sert de second repère au dossier d'un héros : fait-on déjà
  // jeu égal avec lui ? Ses joueurs produisent un peu plus et meurent un peu moins.
  const tiers = new Set(badges.map((b) => Math.floor(b / 10)));
  const above = Math.max(...tiers) + 1;
  const higher = Object.fromEntries(
    Object.entries(distributions).map(([hero, metrics]) => [
      hero,
      Object.fromEntries(
        Object.entries(metrics).map(([m, q]) => [
          m,
          q.map((v) => v * (LOWER_IS_BETTER.has(m as Metric) ? 0.95 : 1.07)),
        ]),
      ),
    ]),
  );
  for (const month of months) {
    for (const tier of tiers)
      add('/v1/analytics/player-stats/metrics', { month, tier }, distributions);
    add('/v1/analytics/player-stats/metrics', { month, tier: above }, higher);
  }

  // Matchups de population proches de 50 %, chaque héros ayant sa force propre.
  const rand = seededRandom(42);
  const strength = new Map(LINEUP.map((h) => [h, (rand() - 0.5) * 0.06]));
  const pairs = (sign: number) =>
    LINEUP.flatMap((a) =>
      LINEUP.filter((b) => b !== a).map((b) => {
        const p = 0.5 + (strength.get(a) ?? 0) + sign * (strength.get(b) ?? 0);
        return [a, b, Math.round(600 * p), 600];
      }),
    );
  const [enemies, allies] = [pairs(-1), pairs(1)];
  for (const month of months)
    for (const badge of badges) {
      add('/v1/analytics/hero-counter-stats', { month, badge }, enemies);
      add('/v1/analytics/hero-synergy-stats', { month, badge }, allies);
    }
  return rows;
}

/** Objets des autres joueurs d'un héros : proches des miens, avec deux vraies différences. */
export function itemPopulation(catalog: Catalog, career: Career, hero: number) {
  const mine = heroBuild(catalog, hero);
  const ids = new Set(career.mine.filter((m) => m.heroId === hero).map((m) => m.matchId));
  const timing = (itemId: number) => {
    const at = career.items
      .filter((i) => i.itemId === itemId && ids.has(i.matchId))
      .map((i) => i.gameTimeS);
    return at.length ? at.reduce((a, b) => a + b, 0) / at.length : 900;
  };
  const rand = seededRandom(hero);
  const matches = 12_000;
  const items: Record<number, [number, number, number]> = {};
  mine.forEach((id, i) => {
    // Le 5e objet de mon ordre d'achat est un choix personnel, rare chez les autres.
    const share = i === 4 ? 0.09 : 0.86 - i * 0.045 - rand() * 0.08;
    const n = Math.round(matches * share);
    // Plus l'objet arrive tard, plus il est acheté dans des matchs déjà gagnés.
    const winRate = 0.47 + i * 0.012;
    items[id] = [n, Math.round(n * (1 - winRate)), Math.round(timing(id) * (0.94 + rand() * 0.16))];
  });
  const others = catalog.items.filter((i) => !mine.includes(i.id) && i.tier === 2).slice(0, 14);
  others.forEach((i, k) => {
    const n = Math.round(matches * (k < 2 ? 0.55 - k * 0.09 : 0.14 * rand() + 0.02));
    items[i.id] = [n, Math.round(n * 0.51), 620 + Math.round(rand() * 260)];
  });
  return { matches, items };
}

/** Insère le jeu de démonstration complet dans SQLite (idempotent). */
export async function seedDemoAccount(
  db: Db,
  nowMs = Date.now(),
  names = { hero: 'Par héros joué', duration: 'Par durée' },
): Promise<void> {
  const catalog = await loadCatalog();
  await forgetAccount(db, DEMO_ACCOUNT_ID);
  const nowSec = Math.floor(nowMs / 1000);
  const patchAt = nowSec - 38 * DAY;
  const career = generateCareer({
    accountId: DEMO_ACCOUNT_ID,
    nowSec,
    matches: DEMO_MATCHES,
    seed: 20261221,
    patchAt,
    catalog,
  });
  await db.insert(account).values({
    accountId: DEMO_ACCOUNT_ID,
    personaName: 'Profil de démonstration',
    avatarUrl: null,
    addedAt: nowSec,
    lastSyncAt: nowSec,
  });
  await storeCareer(db, career);

  const last = career.mine.at(-1);
  const seasonStart = career.mine[Math.floor(career.mine.length / 3)]?.startTime ?? nowSec;
  const image = (path: string) => catalog.cdn + path;
  const rows = careerReferences(career, catalog, nowSec, true);
  const add = (route: string, params: object, body: unknown) =>
    rows.push({
      route,
      params: cacheKey(params, true),
      fetchedAt: nowSec,
      body: JSON.stringify(body),
    });
  add(
    '/v1/assets/heroes',
    {},
    catalog.heroes.map((h) => ({
      id: h.id,
      name: h.name,
      icon: image(h.icon),
      card: image(h.card),
      background: image(h.background),
    })),
  );
  add(
    '/v1/assets/ranks',
    {},
    catalog.ranks.map((r) => ({ ...r, image: image(r.image) })),
  );
  add(
    '/v1/assets/items',
    {},
    catalog.items.map((i) => ({ ...i, icon: i.icon ? image(i.icon) : null })),
  );
  add('/v1/patches/big-days', {}, [patchAt - 84 * DAY, patchAt]);
  add('/v1/assets/ranked-seasons', {}, [
    { interval: 2, start: seasonStart, end: nowSec + 60 * DAY, subRankXp: SUB_RANK_XP },
  ]);
  for (const hero of new Set(career.mine.map((m) => m.heroId)))
    rows.push({
      route: ITEM_ROUTE,
      params: demoItemKey(hero),
      fetchedAt: nowSec,
      body: JSON.stringify(itemPopulation(catalog, career, hero)),
    });
  add('/v1/players/steam', { account: DEMO_ACCOUNT_ID }, null);
  add(
    '/v1/players/rank',
    { account: DEMO_ACCOUNT_ID },
    {
      badge: last?.badge ?? badgeForPoints(career.points),
      at: last?.startTime ?? nowSec,
      anchor: last ? { matchId: last.matchId, points: career.points, interval: 2 } : null,
    },
  );
  const inserts: Item[] = rows.map((row) => db.insert(refCache).values(row));
  await db.batch(inserts as [Item, ...Item[]]);

  const query = (name: string, groupBy: GroupBy[]) => ({
    accountId: DEMO_ACCOUNT_ID,
    name,
    methodVersion: METHOD_VERSION,
    createdAt: nowSec,
    updatedAt: nowSec,
    spec: JSON.stringify({
      version: 1,
      population: { mode: 'normal', from: null, to: null, lastN: null },
      where: emptyWhere(),
      groupBy,
    } satisfies PortableSpec),
  });
  await db
    .insert(savedQuery)
    .values([query(names.hero, ['hero']), query(names.duration, ['duration'])]);
}
