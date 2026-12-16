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
  /** Défaites attendues à mon niveau habituel (référence décalée de δ). */
  expected: number;
  /** Défaites attendues d'après la population seule, sans δ : ne dépend pas des filtres. */
  populationExpected: number;
  /** Écart à mon niveau habituel, en points : 100·(O − E′)/N. */
  excess: number;
  /** Erreur type de l'écart, en points (aléa des matchs + incertitude de la référence). */
  se: number;
  /** Écart rétréci vers le centre de la famille : sert au classement, estimation prudente. */
  shrunk: number;
  z: number;
  q: number;
  signal: boolean;
}

export interface RelationResult {
  /** Niveau général : écart global observé − attendu, en points (descriptif). */
  mu: number;
  /** Niveau habituel en log-odds (docs/10-methode-m2.md) : décale chaque attendu. */
  delta: number;
  /** Variance des écarts vrais entre héros (points²). */
  tau2: number;
  groups: GroupResult[];
}

const EPS = 1e-6;
const clamp = (p: number) => Math.min(1 - EPS, Math.max(EPS, p));
const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/**
 * Niveau habituel δ en log-odds, par maximum de vraisemblance :
 * Σ (yᵢ − σ(logit qᵢ + δ)) = 0, fonction décroissante de δ (Newton).
 */
export function habitualLevel(observations: readonly { loss: boolean; q: number }[]): number {
  if (observations.length === 0) return 0;
  const offsets = observations.map((o) => logit(clamp(o.q)));
  const losses = observations.reduce((a, o) => a + (o.loss ? 1 : 0), 0);
  // Toutes perdues ou toutes gagnées : pas de maximum fini, on borne.
  if (losses === 0) return -6;
  if (losses === observations.length) return 6;
  // Newton protégé par un encadrement : le score décroît en δ, donc chaque
  // évaluation resserre [lo, hi] ; un pas qui en sort est remplacé par la bissection.
  const scoreAt = (d: number) => {
    let score = losses;
    let info = 0;
    for (const off of offsets) {
      const p = sigmoid(off + d);
      score -= p;
      info += p * (1 - p);
    }
    return { score, info };
  };
  let lo = -6;
  let hi = 6;
  if (scoreAt(lo).score <= 0) return lo;
  if (scoreAt(hi).score >= 0) return hi;
  let delta = 0;
  for (let it = 0; it < 100; it++) {
    const { score, info } = scoreAt(delta);
    if (score > 0) lo = delta;
    else hi = delta;
    const newton = delta + score / info;
    const next = info > 0 && newton > lo && newton < hi ? newton : (lo + hi) / 2;
    if (Math.abs(next - delta) < 1e-10 || hi - lo < 1e-10) return next;
    delta = next;
  }
  return delta;
}

export function computeExcess(
  observations: readonly Observation[],
  cells: ReadonlyMap<string, ReferenceCell>,
): RelationResult {
  const q = (obs: Observation) => {
    const cell = cells.get(obs.cell);
    if (!cell) throw new Error(`cellule de référence absente : ${obs.cell}`);
    return cell.pLoss;
  };
  const delta = habitualLevel(observations.map((o) => ({ loss: o.loss, q: q(o) })));
  /** Probabilité de défaite attendue à mon niveau habituel. */
  const shifted = (p: number) => sigmoid(logit(clamp(p)) + delta);

  const byGroup = new Map<
    number,
    { n: number; o: number; e: number; e0: number; v: number; perCell: Map<string, number> }
  >();
  let allO = 0;
  let allE = 0;
  for (const obs of observations) {
    const p = q(obs);
    const pp = shifted(p);
    allO += obs.loss ? 1 : 0;
    allE += p;
    let g = byGroup.get(obs.group);
    if (!g) {
      g = { n: 0, o: 0, e: 0, e0: 0, v: 0, perCell: new Map() };
      byGroup.set(obs.group, g);
    }
    g.n++;
    g.o += obs.loss ? 1 : 0;
    g.e += pp;
    g.e0 += p;
    g.v += pp * (1 - pp);
    g.perCell.set(obs.cell, (g.perCell.get(obs.cell) ?? 0) + 1);
  }
  const mu = observations.length > 0 ? (100 * (allO - allE)) / observations.length : 0;

  const raw = [...byGroup.entries()].map(([group, g]) => {
    // Incertitude de la référence, par cellule (méthode delta, docs/10 §2) :
    // m² · [q′(1 − q′)]² / (q(1 − q) · n). Avec δ = 0, c'est m² · q(1 − q) / n.
    let refVar = 0;
    for (const [key, m] of g.perCell) {
      const cell = cells.get(key) as ReferenceCell;
      const p = clamp(cell.pLoss);
      const pp = shifted(p);
      refVar += (m * m * (pp * (1 - pp)) ** 2) / (p * (1 - p) * cell.n);
    }
    const excess = (100 * (g.o - g.e)) / g.n;
    const se = (100 * Math.sqrt(g.v + refVar)) / g.n;
    return {
      group,
      matches: g.n,
      observed: g.o,
      expected: g.e,
      populationExpected: g.e0,
      excess,
      se,
    };
  });

  // Effets aléatoires, DerSimonian et Laird (1986), autour d'un centre proche de 0.
  const usable = raw.filter((r) => r.se > 0);
  const w = usable.map((r) => 1 / (r.se * r.se));
  const sw = w.reduce((a, b) => a + b, 0);
  const center = sw > 0 ? usable.reduce((acc, r, i) => acc + (w[i] ?? 0) * r.excess, 0) / sw : 0;
  const qStat = usable.reduce((acc, r, i) => acc + (w[i] ?? 0) * (r.excess - center) ** 2, 0);
  const sw2 = w.reduce((a, b) => a + b * b, 0);
  const tau2 =
    usable.length > 1 && sw > 0 ? Math.max(0, (qStat - (usable.length - 1)) / (sw - sw2 / sw)) : 0;

  const withZ = raw.map((r) => {
    const z = r.se > 0 ? (r.excess - center) / r.se : 0;
    const shrink = r.se > 0 ? tau2 / (tau2 + r.se * r.se) : 0;
    return { ...r, z, p: twoSidedP(z), shrunk: center + shrink * (r.excess - center) };
  });
  const qValues = benjaminiHochberg(withZ.map((r) => r.p));

  return {
    mu,
    delta,
    tau2,
    groups: withZ.map(({ p: _p, ...r }, i) => {
      const q = qValues[i] ?? 1;
      return {
        ...r,
        q,
        signal:
          q < SIGNAL_Q &&
          Math.abs(r.excess - center) >= SIGNAL_MIN_POINTS &&
          r.matches >= SIGNAL_MIN_MATCHES,
      };
    }),
  };
}
