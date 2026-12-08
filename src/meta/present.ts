// Mise en forme de la vue Meta (docs/02-vue-meta.md §8) : en victoires, par
// rapport au niveau général, triée par estimation prudente. Pur et testé.
import type { RelationResult } from '../stats/excess';

/** z à 97,5 % : intervalle de confiance à 95 %. */
const Z95 = 1.959964;

export interface MetaRow {
  hero: number;
  matches: number;
  wins: number;
  /** Victoires attendues à mon niveau habituel : référence de population décalée de μ. */
  expectedWins: number;
  /** Écart de taux de victoire à mon niveau habituel, en points (positif = mieux). */
  delta: number;
  low: number;
  high: number;
  signal: boolean;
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
    const delta = -(g.excess - mu);
    const half = Z95 * g.se;
    return {
      hero: g.group,
      matches: g.matches,
      wins: g.matches - g.observed,
      // Cohérent avec delta : victoires − attendues = delta × N / 100.
      expectedWins: Math.min(
        g.matches,
        Math.max(0, g.matches - g.expected - (mu * g.matches) / 100),
      ),
      delta,
      low: delta - half,
      high: delta + half,
      signal: g.signal,
    };
  });
  const extent = rows.reduce((m, r) => Math.max(m, Math.abs(r.low), Math.abs(r.high)), 0);
  const axis = Math.min(60, Math.max(10, Math.ceil(extent / 10) * 10));
  return { level: -mu, rows, axis };
}
