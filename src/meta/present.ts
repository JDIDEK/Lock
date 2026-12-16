// Mise en forme de la vue Meta (docs/02-vue-meta.md §8) : en victoires, par
// rapport au niveau général, triée par estimation prudente. Pur et testé.
import { type RelationResult, SIGNAL_MIN_MATCHES } from '../stats/excess';

/** z à 97,5 % : intervalle de confiance à 95 %. */
const Z95 = 1.959964;

export interface MetaRow {
  hero: number;
  matches: number;
  wins: number;
  /** Victoires attendues à mon niveau habituel : référence décalée de δ en log-odds. */
  expectedWins: number;
  /** Écart de taux de victoire à mon niveau habituel, en points (positif = mieux). */
  delta: number;
  low: number;
  high: number;
  signal: boolean;
  /** Moins de SIGNAL_MIN_MATCHES matchs : grisé, jamais « Signal » (F11). */
  few: boolean;
}

export interface MetaTable {
  /** Mon écart général de taux de victoire à la population de mes matchs, en points. */
  level: number;
  rows: MetaRow[];
  /** Demi-largeur commune de l'axe du graphe en forêt, en points (multiple de 10). */
  axis: number;
}

export function presentMeta(result: RelationResult): MetaTable {
  const { mu } = result;
  // La question est « contre qui je perds plus que d'habitude » : le moins bien en tête,
  // selon l'estimation prudente. Si elle ne départage pas (τ² = 0 : tout est ramené à μ),
  // l'écart rapporté à sa précision (z) prend le relais, pas l'écart brut d'un héros vu 3 fois.
  const ranked = [...result.groups].sort(
    (a, b) => b.shrunk - a.shrunk || b.z - a.z || a.group - b.group,
  );
  const rows = ranked.map((g) => {
    // L'écart est déjà relatif à mon niveau habituel (docs/10-methode-m2.md).
    const delta = -g.excess;
    const half = Z95 * g.se;
    return {
      hero: g.group,
      matches: g.matches,
      wins: g.matches - g.observed,
      // Cohérent avec delta : victoires − attendues = delta × N / 100.
      expectedWins: Math.min(g.matches, Math.max(0, g.matches - g.expected)),
      delta,
      low: delta - half,
      high: delta + half,
      signal: g.signal,
      few: g.matches < SIGNAL_MIN_MATCHES,
    };
  });
  const extent = rows.reduce((m, r) => Math.max(m, Math.abs(r.low), Math.abs(r.high)), 0);
  const axis = Math.min(60, Math.max(10, Math.ceil(extent / 10) * 10));
  return { level: -mu, rows, axis };
}

/** Tris de la tier list (docs/05-fin-mvp.md §4). */
export type MetaSort = 'prudent' | 'raw' | 'matches';

/**
 * `prudent` garde l'ordre de presentMeta. `raw` met le pire écart brut en tête,
 * faibles effectifs en dernier (déprioritisés, cahier F11). `matches` : volume décroissant.
 */
export function sortRows(rows: readonly MetaRow[], by: MetaSort): MetaRow[] {
  if (by === 'prudent') return [...rows];
  const rank = new Map(rows.map((r, i) => [r.hero, i]));
  const tie = (a: MetaRow, b: MetaRow) => (rank.get(a.hero) ?? 0) - (rank.get(b.hero) ?? 0);
  if (by === 'matches') return [...rows].sort((a, b) => b.matches - a.matches || tie(a, b));
  return [...rows].sort((a, b) => Number(a.few) - Number(b.few) || a.delta - b.delta || tie(a, b));
}
