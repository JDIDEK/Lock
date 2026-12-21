// Mots du Coach (docs/13 §3) : une conclusion statistique devient un titre, un fait
// et une unité. Partagé par la phrase d'accueil, la Vue d'ensemble et le Coach.
import { type Finding, isImproving } from '../analysis/coach';
import type { RatedMetric } from '../benchmarks/metrics';
import type { Dictionary } from '../i18n/fr';
import { num, signed } from './format';
import type { Insight } from './useInsight';

export interface FindingRow {
  value: string;
  unit: string;
  title: string;
  fact: string;
}

const r = (v: number) => num(Math.round(v));

export function findingRow(
  t: Dictionary,
  f: Finding,
  heroName: (id: number) => string,
): FindingRow {
  switch (f.kind) {
    case 'metric': {
      const words = t.coach.metric[f.metric as RatedMetric];
      const scope = f.hero === null ? '' : ` ${t.coach.onHero(heroName(f.hero))}`;
      return {
        value: r(f.median),
        unit: t.coach.percentile,
        title: `${f.median < 50 ? words.weak : words.strong}${scope}`,
        fact: t.coach.metricFact(r(f.median), scope),
      };
    }
    case 'trend':
      return {
        value: signed(f.trend.estimate.diff),
        unit: t.coach.points,
        title: t.coach.trendTitle[f.dimension],
        fact: t.coach.trendFact(r(f.trend.estimate.before.mean), r(f.trend.estimate.after.mean)),
      };
    case 'matchup':
      return {
        value: signed(-f.group.excess),
        unit: t.coach.points,
        title: t.coach.matchupTitle(heroName(f.hero)),
        fact: t.coach.matchupFact(r(f.group.excess), num(f.n)),
      };
  }
}

/** La phrase d'accueil après le rang : ce qui va, puis ce qui coûte le plus. */
export function headline(
  t: Dictionary,
  { trends, coach }: Insight,
  heroName: (id: number) => string,
): { text: string; tones: ('good' | 'bad')[] } {
  const up = trends
    .filter((x) => x.verdict === 'up')
    .sort((a, b) => (b.estimate?.diff ?? 0) - (a.estimate?.diff ?? 0))[0];
  const strong = coach.strengths[0];
  const good = up ? t.home.up[up.dimension] : strong ? t.home.strong[strong.dimension] : null;
  // Un défaut qui se corrige déjà ne fait pas la une.
  const first = coach.priorities.find((f) => !isImproving(f));
  const bad = !first
    ? null
    : first.kind === 'metric'
      ? t.home.weak[first.metric as RatedMetric]
      : first.kind === 'trend'
        ? t.home.down[first.dimension]
        : t.home.enemy(heroName(first.hero));
  if (good && bad) return { text: t.home.but(good, bad), tones: ['good', 'bad'] };
  if (good) return { text: t.home.alone(good), tones: ['good'] };
  if (bad)
    return {
      text: t.home.alone(bad.charAt(0).toLocaleUpperCase() + bad.slice(1)),
      tones: ['bad'],
    };
  return { text: t.home.nothing, tones: [] };
}
