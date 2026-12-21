// Moyennes et écarts sur des matchs groupés en sessions (docs/13 §3).
// Deux matchs d'une même session se ressemblent (forme, fatigue, coéquipiers) :
// les traiter comme indépendants resserre trop les intervalles. La variance est
// donc estimée entre sessions, avec une loi de Student sur leur nombre.

/** ln Γ(x), approximation de Lanczos (g = 7, n = 9). */
function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const y = x - 1;
  let sum = c[0] ?? 0;
  for (let i = 1; i < c.length; i++) sum += (c[i] ?? 0) / (y + i);
  const t = y + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Bêta incomplète régularisée I_x(a, b), par fraction continue (Lentz). */
function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(1 - x, b, a);
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m <= 300; m++) {
    for (const num of [
      (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)),
      (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)),
    ]) {
      d = 1 + num * d;
      d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + num / c;
      if (Math.abs(c) < tiny) c = tiny;
      h *= d * c;
    }
    if (Math.abs(d * c - 1) < 1e-12) break;
  }
  return (front * h) / a;
}

/** p-valeur bilatérale de Student à `df` degrés de liberté. */
export function studentP(t: number, df: number): number {
  if (df <= 0) return 1;
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

const quantiles = new Map<number, number>();

/** Quantile bilatéral à 95 % de Student : |t| dépassé 5 fois sur 100. */
export function studentQuantile95(df: number): number {
  if (df <= 0) return Number.POSITIVE_INFINITY;
  const known = quantiles.get(df);
  if (known !== undefined) return known;
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (studentP(mid, df) > 0.05) lo = mid;
    else hi = mid;
  }
  const q = (lo + hi) / 2;
  // Presque toujours un nombre entier de sessions : peu de valeurs différentes.
  if (Number.isInteger(df)) quantiles.set(df, q);
  return q;
}

/** Une valeur et le groupe (session) dont elle vient. */
export interface Clustered {
  value: number;
  cluster: number;
}

export interface MeanEstimate {
  n: number;
  /** Nombre de sessions : c'est lui, pas `n`, qui fixe la précision. */
  clusters: number;
  mean: number;
  se: number;
  df: number;
  low: number;
  high: number;
}

/**
 * Moyenne et intervalle à 95 %, variance « sandwich » par grappe avec la
 * correction G/(G − 1) et G − 1 degrés de liberté (Cameron et Miller, 2015).
 * `null` sous deux grappes : aucune incertitude n'est estimable.
 */
export function clusteredMean(values: readonly Clustered[]): MeanEstimate | null {
  const n = values.length;
  if (n === 0) return null;
  const mean = values.reduce((a, v) => a + v.value, 0) / n;
  const sums = new Map<number, number>();
  for (const v of values) sums.set(v.cluster, (sums.get(v.cluster) ?? 0) + v.value - mean);
  const g = sums.size;
  if (g < 2) return null;
  let s = 0;
  for (const u of sums.values()) s += u * u;
  const se = Math.sqrt((g / (g - 1)) * s) / n;
  const df = g - 1;
  const half = studentQuantile95(df) * se;
  return { n, clusters: g, mean, se, df, low: mean - half, high: mean + half };
}

export interface DiffEstimate {
  diff: number;
  se: number;
  low: number;
  high: number;
  p: number;
  before: MeanEstimate;
  after: MeanEstimate;
}

/**
 * Écart après − avant de deux périodes disjointes. Degrés de liberté de
 * Welch-Satterthwaite sur les grappes. `null` si une période a moins de deux sessions.
 */
export function clusteredDifference(
  before: readonly Clustered[],
  after: readonly Clustered[],
): DiffEstimate | null {
  const b = clusteredMean(before);
  const a = clusteredMean(after);
  if (!a || !b) return null;
  const va = a.se * a.se;
  const vb = b.se * b.se;
  const se = Math.sqrt(va + vb);
  const diff = a.mean - b.mean;
  // Toutes les valeurs égales dans chaque période : l'écart est exact, mais une
  // variance nulle sur si peu de données ne prouve rien.
  if (se === 0) return { diff, se, low: diff, high: diff, p: 1, before: b, after: a };
  const df = (va + vb) ** 2 / ((va * va) / a.df + (vb * vb) / b.df);
  const half = studentQuantile95(df) * se;
  return {
    diff,
    se,
    low: diff - half,
    high: diff + half,
    p: studentP(diff / se, df),
    before: b,
    after: a,
  };
}
