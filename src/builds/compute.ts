// Mes objets comparés à ceux des joueurs du même héros et du même niveau
// (docs/13 §3). Un taux de victoire « avec cet objet » ne se compare jamais au
// taux « sans » : les objets chers s'achètent surtout dans les matchs déjà bien
// engagés. On le compare au taux des autres joueurs qui ont acheté le même objet :
// ce biais est alors présent des deux côtés. Cela reste une association.
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { myItem, myMatch } from '../db/schema';
import type { MatchRow } from '../matches/data';
import { clusteredMean, type MeanEstimate } from '../stats/cluster';
import { wilson } from '../stats/core';
import { computeExcess, type GroupResult } from '../stats/excess';
import type { ItemPopulation } from './reference';

/** Premier achat d'un objet dans un match. */
export interface Purchase {
  matchId: number;
  itemId: number;
  at: number;
  /** Âmes possédées à l'achat ; null si l'API ne les donne pas. */
  netWorth: number | null;
  soldAt: number | null;
}

/**
 * Catalogue de la boutique. L'API mêle aux achats le déblocage des quatre pouvoirs du
 * héros (présents dans 100 % des matchs) : tout identifiant hors catalogue est écarté.
 */
export type Shop = ReadonlyMap<number, unknown>;

/** Premier achat de chaque objet dans chacun de mes matchs avec ce héros. */
export async function loadPurchases(
  db: Db,
  accountId: number,
  hero: number,
  shop: Shop,
): Promise<Purchase[]> {
  const rows = await db
    .select({
      matchId: myItem.matchId,
      itemId: myItem.itemId,
      // Avec `min`, SQLite lit les autres colonnes sur la ligne du minimum.
      at: sql<number>`min(${myItem.gameTimeS})`,
      netWorth: myItem.netWorthAtBuy,
      soldAt: myItem.soldTimeS,
    })
    .from(myItem)
    .innerJoin(
      myMatch,
      and(eq(myMatch.accountId, myItem.accountId), eq(myMatch.matchId, myItem.matchId)),
    )
    .where(and(eq(myItem.accountId, accountId), eq(myMatch.heroId, hero)))
    .groupBy(myItem.matchId, myItem.itemId)
    .all();
  return rows.filter((r) => shop.has(r.itemId));
}

/** Nombre de mes matchs où chaque objet a été acheté, tous héros confondus. */
export async function countPurchases(
  db: Db,
  accountId: number,
  shop: Shop,
): Promise<Map<number, number>> {
  const rows = await db
    .select({ itemId: myItem.itemId, n: sql<number>`count(distinct ${myItem.matchId})` })
    .from(myItem)
    .where(eq(myItem.accountId, accountId))
    .groupBy(myItem.itemId)
    .all();
  return new Map(rows.filter((r) => shop.has(r.itemId)).map((r) => [r.itemId, r.n]));
}

export interface ItemUsage {
  itemId: number;
  /** Matchs du héros où je l'ai acheté, sur `total`. */
  n: number;
  total: number;
  share: { value: number; low: number; high: number };
  /** Part des autres joueurs du héros qui l'achètent ; null sans référence. */
  populationShare: number | null;
  /** Instant moyen de mon premier achat, intervalle par session. */
  timing: MeanEstimate | null;
  populationTiming: number | null;
  wins: number;
  losses: number;
  /** Résultats face aux autres acheteurs du même objet, à mon niveau habituel. */
  excess: GroupResult | null;
  matchIds: number[];
}

/**
 * Un tableau par objet pour un héros. `rows` : mes matchs de ce héros sur la
 * période ; seuls ceux dont les objets sont connus comptent dans `total`.
 */
export function itemUsage(
  rows: readonly MatchRow[],
  purchases: readonly Purchase[],
  population: ItemPopulation | null,
  sessionOf: (matchId: number) => number,
): ItemUsage[] {
  const known = new Map(rows.filter((r) => r.hasItems).map((r) => [r.matchId, r]));
  const byItem = new Map<number, Purchase[]>();
  for (const p of purchases) {
    if (!known.has(p.matchId)) continue;
    const list = byItem.get(p.itemId);
    if (list) list.push(p);
    else byItem.set(p.itemId, [p]);
  }
  const total = known.size;
  const lost = (p: Purchase) => known.get(p.matchId)?.outcome === 'loss';
  const decided = (p: Purchase) =>
    ['win', 'loss'].includes(known.get(p.matchId)?.outcome ?? 'abandon');

  // Référence moins mes propres matchs, comme pour les matchups (docs/02 §3).
  const cells = new Map<string, { pLoss: number; n: number }>();
  const observations = [];
  for (const [itemId, list] of byItem) {
    const ref = population?.items[itemId];
    if (!ref) continue;
    const mine = list.filter(decided);
    const n = ref[0] - mine.length;
    const losses = Math.max(0, ref[1] - mine.filter(lost).length);
    // Moins de 100 matchs : la référence elle-même serait trop incertaine.
    if (n < 100) continue;
    cells.set(String(itemId), { pLoss: Math.min(1, losses / n), n });
    for (const p of mine) observations.push({ group: itemId, loss: lost(p), cell: String(itemId) });
  }
  const excess = new Map(computeExcess(observations, cells).groups.map((g) => [g.group, g]));

  return [...byItem.entries()]
    .map(([itemId, list]): ItemUsage => {
      const ref = population?.items[itemId];
      const mine = list.filter(decided);
      const { low, high } = wilson(list.length, total);
      return {
        itemId,
        n: list.length,
        total,
        share: { value: list.length / total, low, high },
        populationShare: population?.matches ? (ref?.[0] ?? 0) / population.matches : null,
        timing: clusteredMean(list.map((p) => ({ value: p.at, cluster: sessionOf(p.matchId) }))),
        populationTiming: ref?.[2] ?? null,
        wins: mine.length - mine.filter(lost).length,
        losses: mine.filter(lost).length,
        excess: excess.get(itemId) ?? null,
        matchIds: list.map((p) => p.matchId).sort((a, b) => b - a),
      };
    })
    .sort((a, b) => b.n - a.n || a.itemId - b.itemId);
}

/**
 * Objets que les autres joueurs du héros achètent souvent et moi presque jamais :
 * l'intervalle de ma part doit rester sous la leur, d'au moins 20 points.
 */
export function overlookedItems(
  usage: readonly ItemUsage[],
  population: ItemPopulation | null,
  total: number,
): { itemId: number; mine: number; population: number }[] {
  if (!population?.matches || total < 10) return [];
  const mine = new Map(usage.map((u) => [u.itemId, u.n]));
  return Object.entries(population.items)
    .map(([id, [n]]) => ({
      itemId: Number(id),
      mine: mine.get(Number(id)) ?? 0,
      population: n / population.matches,
    }))
    .filter((i) => i.population - wilson(i.mine, total).high >= 0.2)
    .sort((a, b) => b.population - b.mine / total - (a.population - a.mine / total))
    .slice(0, 6);
}

/** Phases d'achat, en minutes de jeu : lane, milieu, fin de partie. */
export const PHASES = [
  { id: 'early', until: 9 * 60 },
  { id: 'mid', until: 20 * 60 },
  { id: 'late', until: Number.POSITIVE_INFINITY },
] as const;
export type Phase = (typeof PHASES)[number]['id'];

/** Phase où tombe mon achat moyen d'un objet. */
export const phaseOf = (seconds: number): Phase =>
  (PHASES.find((p) => seconds < p.until) ?? PHASES[2]).id;
