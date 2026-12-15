// Construction des cellules de référence (docs/02-vue-meta.md §2). Pur : les
// comptes de population et mes matchs sont fournis, rien n'est téléchargé ici.
import type { Observation, ReferenceCell } from '../stats/excess';
import { BAND_STEPS, bandBadges } from './badges';

export type Relation = 'enemy' | 'ally';

/** Victoires et matchs d'une paire, pour un mois et un badge de match. */
export interface PairCount {
  wins: number;
  matches: number;
}

/**
 * Comptes de population. `pair(month, badge, hero, other)` : matchs de `hero`
 * avec `other` adverse (relation enemy) ou allié (relation ally), victoires de `hero`.
 * `undefined` = pas encore téléchargé ; `{0, 0}` = téléchargé, aucune occurrence.
 */
export interface PopulationCounts {
  pair(month: string, badge: number, hero: number, other: number): PairCount | undefined;
  /**
   * Tous les héros contre (ou avec) `other`, compté en matchs (chaque match une
   * seule fois) : repli quand la paire est trop rare.
   */
  anyHero(month: string, badge: number, other: number): PairCount | undefined;
}

/** Un de mes matchs, vu depuis un autre héros présent. */
export interface MyPairMatch {
  matchId: number;
  month: string;
  badge: number;
  hero: number;
  other: number;
  /** Victoire de mon équipe (pour retirer mes matchs de la population). */
  won: boolean;
  /** Le match entre dans la population analysée (victoire ou défaite comptée). */
  eligible: boolean;
}

export const MIN_REFERENCE = 100;

/** Observation du calcul, avec son match : la liste du drilldown en découle (F10). */
export interface MetaObservation extends Observation {
  matchId: number;
}

export interface CellResult {
  observations: MetaObservation[];
  cells: Map<string, ReferenceCell>;
  /** Couples (mois, badge) qu'il faudrait télécharger pour aller plus loin. */
  missing: { month: string; badge: number }[];
  /** Nombre de matchs passés au repli « tous héros ». */
  fallbacks: number;
}

/**
 * Pour chaque couple (mon match, autre héros) éligible, choisit la cellule :
 * bande élargie jusqu'à MIN_REFERENCE matchs (mes matchs retirés), puis période
 * entière, puis repli sur le héros contre tous. `allMine` contient tous mes
 * matchs connus des mois concernés (éligibles ou non, filtrés ou non) pour
 * l'auto-inclusion ; `observe` dit lesquels sont analysés (filtres de la vue,
 * docs/05-fin-mvp.md §2). Le retrait de mes matchs ne dépend jamais des filtres.
 */
export function buildCells<T extends MyPairMatch>(
  allMine: readonly T[],
  months: readonly string[],
  counts: PopulationCounts,
  observe: (m: T) => boolean = () => true,
): CellResult {
  const cells = new Map<string, ReferenceCell>();
  const observations: MetaObservation[] = [];
  const missing = new Map<string, { month: string; badge: number }>();
  let fallbacks = 0;

  // Mes propres matchs par (mois, badge, héros, autre) et par (mois, badge, autre).
  const minePair = new Map<string, PairCount>();
  const mineAny = new Map<string, PairCount>();
  const add = (map: Map<string, PairCount>, key: string, won: boolean) => {
    const c = map.get(key) ?? { wins: 0, matches: 0 };
    c.matches++;
    if (won) c.wins++;
    map.set(key, c);
  };
  for (const m of allMine) {
    add(minePair, `${m.month}|${m.badge}|${m.hero}|${m.other}`, m.won);
    add(mineAny, `${m.month}|${m.badge}|${m.other}`, m.won);
  }

  /** Somme population − mes matchs sur un ensemble (mois × badges) ; null si incomplet. */
  const sum = (
    scopeMonths: readonly string[],
    badges: readonly number[],
    hero: number | null,
    other: number,
  ) => {
    let wins = 0;
    let matches = 0;
    let complete = true;
    for (const month of scopeMonths) {
      for (const badge of badges) {
        const pop =
          hero === null
            ? counts.anyHero(month, badge, other)
            : counts.pair(month, badge, hero, other);
        if (!pop) {
          complete = false;
          missing.set(`${month}|${badge}`, { month, badge });
          continue;
        }
        const mine =
          hero === null
            ? mineAny.get(`${month}|${badge}|${other}`)
            : minePair.get(`${month}|${badge}|${hero}|${other}`);
        wins += pop.wins - (mine?.wins ?? 0);
        matches += pop.matches - (mine?.matches ?? 0);
      }
    }
    return complete ? { wins, matches } : null;
  };

  for (const m of allMine) {
    if (!m.eligible || !observe(m)) continue;
    let chosen: { key: string; wins: number; matches: number } | null = null;
    let incomplete = false;
    for (const width of BAND_STEPS) {
      const badges = bandBadges(m.badge, width);
      const s = sum([m.month], badges, m.hero, m.other);
      if (!s) {
        incomplete = true;
        break;
      }
      if (s.matches >= MIN_REFERENCE) {
        chosen = {
          key: `pair|${m.hero}|${m.other}|${m.month}|${badges[0]}-${badges.at(-1)}`,
          ...s,
        };
        break;
      }
    }
    if (incomplete) continue; // on attend les téléchargements manquants
    if (!chosen) {
      const badges = bandBadges(m.badge, 6);
      const s = sum(months, badges, m.hero, m.other);
      if (!s) continue;
      if (s.matches >= MIN_REFERENCE)
        chosen = { key: `pair|${m.hero}|${m.other}|*|${badges[0]}-${badges.at(-1)}`, ...s };
    }
    if (!chosen) {
      const badges = bandBadges(m.badge, 6);
      const s = sum(months, badges, null, m.other);
      if (!s) continue;
      if (s.matches > 0) {
        chosen = { key: `any|${m.other}|*|${badges[0]}-${badges.at(-1)}`, ...s };
        fallbacks++;
      }
    }
    if (!chosen || chosen.matches <= 0) continue;
    if (!cells.has(chosen.key)) {
      const pLoss = Math.min(1, Math.max(0, 1 - chosen.wins / chosen.matches));
      cells.set(chosen.key, { pLoss, n: chosen.matches });
    }
    observations.push({ group: m.other, loss: !m.won, cell: chosen.key, matchId: m.matchId });
  }
  return { observations, cells, missing: [...missing.values()], fallbacks };
}
