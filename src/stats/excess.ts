// Écart observé / attendu par héros, rétrécissement et étiquette « Signal »
// (docs/02-vue-meta.md §3 à §5).
import { benjaminiHochberg, twoSidedP } from './core';

/** Un de mes matchs dans un groupe (par exemple « contre Haze »). */
export interface Observation {
  group: number;
  loss: boolean;
  /** Cellule de référence utilisée pour ce match. */
  cell: string;
}

/** Estimation de population d'une cellule, mes propres matchs déjà retirés. */
export interface ReferenceCell {
  pLoss: number;
  n: number;
}

export const SIGNAL_Q = 0.1;
export const SIGNAL_MIN_POINTS = 5;
export const SIGNAL_MIN_MATCHES = 10;

export interface GroupResult {
  group: number;
  matches: number;
  observed: number;
  expected: number;
  /** Écart brut en points : 100·(O − E)/N. */
  excess: number;
  /** Erreur type de l'écart, en points (aléa des matchs + incertitude de la référence). */
  se: number;
  /** Écart rétréci vers le niveau général μ : sert au classement, estimation prudente. */
  shrunk: number;
  z: number;
  q: number;
  signal: boolean;
}

export interface RelationResult {
  /** Niveau général : écart moyen pondéré, en points. */
  mu: number;
  /** Variance des écarts vrais entre héros (points²). */
  tau2: number;
  groups: GroupResult[];
}

export function computeExcess(
  observations: readonly Observation[],
  cells: ReadonlyMap<string, ReferenceCell>,
): RelationResult {
  const byGroup = new Map<
    number,
    { n: number; o: number; e: number; v: number; perCell: Map<string, number> }
  >();
  for (const obs of observations) {
    const cell = cells.get(obs.cell);
    if (!cell) throw new Error(`cellule de référence absente : ${obs.cell}`);
    let g = byGroup.get(obs.group);
    if (!g) {
      g = { n: 0, o: 0, e: 0, v: 0, perCell: new Map() };
      byGroup.set(obs.group, g);
    }
    g.n++;
    g.o += obs.loss ? 1 : 0;
    g.e += cell.pLoss;
    g.v += cell.pLoss * (1 - cell.pLoss);
    g.perCell.set(obs.cell, (g.perCell.get(obs.cell) ?? 0) + 1);
  }

  const raw = [...byGroup.entries()].map(([group, g]) => {
    // Incertitude de la référence : par cellule, au carré du nombre de matchs qui la partagent.
    let refVar = 0;
    for (const [key, m] of g.perCell) {
      const cell = cells.get(key) as ReferenceCell;
      refVar += (m * m * cell.pLoss * (1 - cell.pLoss)) / cell.n;
    }
    const excess = (100 * (g.o - g.e)) / g.n;
    const se = (100 * Math.sqrt(g.v + refVar)) / g.n;
    return { group, matches: g.n, observed: g.o, expected: g.e, excess, se };
  });

  // Effets aléatoires, DerSimonian et Laird (1986).
  const usable = raw.filter((r) => r.se > 0);
  const w = usable.map((r) => 1 / (r.se * r.se));
  const sw = w.reduce((a, b) => a + b, 0);
  const mu = sw > 0 ? usable.reduce((acc, r, i) => acc + (w[i] ?? 0) * r.excess, 0) / sw : 0;
  const qStat = usable.reduce((acc, r, i) => acc + (w[i] ?? 0) * (r.excess - mu) ** 2, 0);
  const sw2 = w.reduce((a, b) => a + b * b, 0);
  const tau2 =
    usable.length > 1 && sw > 0 ? Math.max(0, (qStat - (usable.length - 1)) / (sw - sw2 / sw)) : 0;

  const withZ = raw.map((r) => {
    const z = r.se > 0 ? (r.excess - mu) / r.se : 0;
    const shrink = r.se > 0 ? tau2 / (tau2 + r.se * r.se) : 0;
    return { ...r, z, p: twoSidedP(z), shrunk: mu + shrink * (r.excess - mu) };
  });
  const qValues = benjaminiHochberg(withZ.map((r) => r.p));

  return {
    mu,
    tau2,
    groups: withZ.map(({ p: _p, ...r }, i) => {
      const q = qValues[i] ?? 1;
      return {
        ...r,
        q,
        signal:
          q < SIGNAL_Q &&
          Math.abs(r.excess - mu) >= SIGNAL_MIN_POINTS &&
          r.matches >= SIGNAL_MIN_MATCHES,
      };
    }),
  };
}
