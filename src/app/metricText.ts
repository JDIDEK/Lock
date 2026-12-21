// Valeurs et percentiles en toutes lettres, partagés par le débrief, les repères et
// le dossier d'un héros.
import type { Metric } from '../benchmarks/metrics';
import { locale, num, pct } from './format';
import type { Assets } from './useAssets';

/** Valeur d'une statistique dans son unité. */
export function formatMetric(metric: Metric, v: number): string {
  switch (metric) {
    case 'accuracy':
    case 'crit_shot_rate':
      return pct(v, 1);
    case 'kda':
      return num(v, 2);
    case 'kills':
    case 'deaths':
    case 'assists':
      return num(v, Number.isInteger(v) ? 0 : 1);
    default:
      return num(v);
  }
}

/** Percentile lisible : « < 1 », « > 99 » aux bornes. */
export const formatPct = (p: number): string =>
  p <= 0.5 ? '<\u00a01' : p >= 99.5 ? '>\u00a099' : num(p);

/** « Eternus, novembre 2026 » pour une cellule `mois|palier`. */
export function cellLabel(cell: string, assets: Assets): string {
  const [month = '', tier = '0'] = cell.split('|');
  const [y = 1970, m = 1] = month.split('-').map(Number);
  const name = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale(), {
    month: 'long',
    year: 'numeric',
  });
  return `${assets.ranks.get(Number(tier)) ?? tier}, ${name}`;
}
