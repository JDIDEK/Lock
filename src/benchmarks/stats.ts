// Outils statistiques des repères (docs/07 §3) : percentile interpolé dans une
// distribution connue par quantiles, médiane et son intervalle exact, test des signes.

/** Niveaux des quantiles renvoyés par l'API, en %. */
export const LEVELS = [1, 5, 10, 25, 50, 75, 90, 95, 99] as const;

/**
 * Percentile (0–100) de `x` dans une distribution connue par ses 9 quantiles.
 * Interpolation linéaire entre deux quantiles connus ; au-delà de P1 ou P99 on
 * ne sait rien de plus : 0,5 ou 99,5. Sur une suite de quantiles égaux (statistique
 * souvent nulle), le plus haut niveau qui a cette valeur l'emporte.
 */
export function percentileOf(quantiles: readonly number[], x: number): number {
  const q = (i: number) => quantiles[i] ?? Number.NaN;
  if (x < q(0)) return 0.5;
  if (x > q(LEVELS.length - 1)) return 99.5;
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    if (x === q(i)) return LEVELS[i] ?? 50;
  }
  for (let i = 0; i < LEVELS.length - 1; i++) {
    const a = q(i);
    const b = q(i + 1);
    if (x > a && x < b) {
      const la = LEVELS[i] ?? 0;
      const lb = LEVELS[i + 1] ?? 100;
      return la + ((x - a) / (b - a)) * (lb - la);
    }
  }
  return 50; // inatteignable avec des quantiles croissants
}

/** Logarithme de C(n, k). */
function logChoose(n: number, k: number): number {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/** P(X ≤ k) pour X ~ Binomiale(n, 1/2). */
export function binomCdfHalf(k: number, n: number): number {
  if (k < 0) return 0;
  if (k >= n) return 1;
  let s = 0;
  for (let i = 0; i <= k; i++) s += Math.exp(logChoose(n, i) - n * Math.LN2);
  return Math.min(1, s);
}

/** Test des signes bilatéral exact : `above` valeurs au-dessus de la médiane de référence sur `n`. */
export function signTestP(above: number, n: number): number {
  if (n === 0) return 1;
  const k = Math.min(above, n - above);
  return Math.min(1, 2 * binomCdfHalf(k, n));
}

export interface MedianCi {
  median: number;
  low: number;
  high: number;
}

/**
 * Médiane et intervalle à 95 % par les statistiques d'ordre (loi binomiale) :
 * exact, sans hypothèse de forme. Avec moins de 6 valeurs, l'intervalle couvre tout.
 */
export function medianCi(values: readonly number[]): MedianCi | null {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return null;
  const at = (i: number) => s[Math.max(0, Math.min(n - 1, i))] ?? 0;
  const median = n % 2 === 1 ? at((n - 1) / 2) : (at(n / 2 - 1) + at(n / 2)) / 2;
  // Plus grand rang l (1-indexé) tel que P(X < l) ≤ 2,5 % : [x(l), x(n − l + 1)].
  let l = 0;
  while (binomCdfHalf(l, n) <= 0.025) l++;
  if (l === 0) return { median, low: 0, high: 100 };
  return { median, low: at(l - 1), high: at(n - l) };
}
