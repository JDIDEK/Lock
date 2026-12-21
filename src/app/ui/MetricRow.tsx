// Une statistique face à mes pairs : valeur, rail de percentile, verdict écrit.
import type { MetricSummary } from '../../benchmarks/compute';
import { DIMENSION_OF } from '../../benchmarks/metrics';
import { useApp } from '../AppContext';
import { formatMetric, formatPct } from '../metricText';
import { Rail } from './Rail';

export function MetricRow({
  row,
  hollow = null,
  selected,
  onHover,
  onOpen,
}: {
  row: MetricSummary;
  /** Point creux : ce à quoi on compare. */
  hollow?: number | null;
  /** Défini quand la liste sert à choisir une statistique. */
  selected?: boolean;
  onHover?: (on: boolean) => void;
  onOpen: () => void;
}) {
  const { t } = useApp();
  // Dégâts neutres et soins décrivent un style : l'écart se dit, il ne se juge pas.
  const judged = row.metric === 'kda' || DIMENSION_OF.has(row.metric);
  const above = row.pct.median > 50;
  const tone = !row.signal || !judged ? 'neutral' : above ? 'good' : 'bad';
  const e = row.mean;
  return (
    <li
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
      className={`relative grid min-h-12 grid-cols-[minmax(0,10rem)_4rem_minmax(0,1fr)_6.5rem] items-center gap-4 border-b border-border ${
        selected
          ? 'bg-surface before:absolute before:inset-y-2 before:-left-3 before:w-0.5 before:bg-ivory'
          : ''
      }`}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-pressed={selected}
        className="truncate rounded text-left font-medium hover:underline"
        title={t.bench.metric[row.metric]}
      >
        {t.bench.metricShort[row.metric]}
      </button>
      <span className="text-right text-muted">{formatMetric(row.metric, row.value)}</span>
      {e ? (
        <Rail t={t} value={e.mean} low={e.low} high={e.high} before={hollow} tone={tone} />
      ) : (
        <Rail t={t} value={row.pct.median} before={hollow} />
      )}
      <span className="text-right text-[13px]">
        {tone === 'neutral' ? (
          row.signal ? (
            <span>{above ? t.hero.more : t.hero.less}</span>
          ) : (
            <span className="text-muted">
              {row.n < 10 ? t.verdict.insufficient : formatPct(e?.mean ?? row.pct.median)}
            </span>
          )
        ) : (
          <span className={tone === 'good' ? 'font-medium text-jade' : 'font-medium text-rose'}>
            <span aria-hidden="true">{tone === 'good' ? '▲ ' : '▼ '}</span>
            {tone === 'good' ? t.hero.above : t.hero.below}
          </span>
        )}
      </span>
    </li>
  );
}
