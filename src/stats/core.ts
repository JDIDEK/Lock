// Briques statistiques de base, sans dépendance.

/** Fonction de répartition de la loi normale centrée réduite (Abramowitz et Stegun 7.1.26, erreur < 1,5e-7). */
export function normalCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const poly =
    t *
    (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/** Version de la méthode statistique (docs/01-methodologie-statistique.md). */
export const METHOD_VERSION = 'm3';
/** Versions de méthode dont les fichiers .lockiq restent lisibles : le calcul du Data Lab n'a pas changé depuis m1. */
export const READABLE_METHOD_VERSIONS = ['m1', 'm2', 'm3'] as const;

/** p-valeur bilatérale d'un score z. */
export const twoSidedP = (z: number): number => 2 * (1 - normalCdf(Math.abs(z)));

/**
 * q-valeurs de Benjamini-Hochberg (1995) : pour chaque test, le plus petit taux
 * de fausses découvertes auquel il serait retenu. Même ordre que l'entrée.
 */
export function benjaminiHochberg(pValues: readonly number[]): number[] {
  const m = pValues.length;
  const order = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m);
  let running = 1;
  for (let rank = m; rank >= 1; rank--) {
    const item = order[rank - 1];
    if (!item) continue;
    running = Math.min(running, (item.p * m) / rank);
    q[item.i] = running;
  }
  return q;
}

/** Intervalle de Wilson (1927) pour une proportion, niveau 95 % par défaut. */
export function wilson(successes: number, n: number, z = 1.959964): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 };
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/**
 * Écart p1 − p2 de deux proportions indépendantes et son intervalle de Newcombe
 * (1998, méthode 10, hybride score), construit à partir des deux intervalles de Wilson.
 * À n'utiliser que sur des échantillons disjoints (docs/01 §3, docs/04 §6.4).
 */
export function newcombe(
  s1: number,
  n1: number,
  s2: number,
  n2: number,
  z = 1.959964,
): { diff: number; low: number; high: number } {
  const p1 = n1 ? s1 / n1 : 0;
  const p2 = n2 ? s2 / n2 : 0;
  const w1 = wilson(s1, n1, z);
  const w2 = wilson(s2, n2, z);
  const diff = p1 - p2;
  return {
    diff,
    low: diff - Math.hypot(p1 - w1.low, w2.high - p2),
    high: diff + Math.hypot(w1.high - p1, p2 - w2.low),
  };
}

/** Générateur pseudo-aléatoire à graine (mulberry32), pour des simulations reproductibles. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
