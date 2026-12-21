// Une facette du jeu, avant et maintenant : nom, rail, verdict en toutes lettres.
import type { DimensionTrend, Verdict } from '../../analysis/progression';
import { useApp } from '../AppContext';
import { Rail, type Tone } from './Rail';

export const toneOf = (v: Verdict): Tone =>
  v === 'up' ? 'good' : v === 'down' ? 'bad' : 'neutral';

export function VerdictText({ verdict }: { verdict: Verdict }) {
  const { t } = useApp();
  const tone = toneOf(verdict);
  return (
    <span
      className={
        tone === 'good'
          ? 'font-medium text-jade'
          : tone === 'bad'
            ? 'font-medium text-rose'
            : 'text-muted'
      }
    >
      {tone !== 'neutral' && <span aria-hidden="true">{tone === 'good' ? '▲ ' : '▼ '}</span>}
      {t.verdict[verdict]}
    </span>
  );
}

export function TrendRow({ trend }: { trend: DimensionTrend }) {
  const { t } = useApp();
  const e = trend.estimate;
  return (
    <li className="grid h-[3.25rem] grid-cols-[6.5rem_minmax(0,1fr)_8.5rem] items-center gap-5 border-b border-border">
      <span className="font-medium" title={t.dimsOf[trend.dimension]}>
        {t.dims[trend.dimension]}
      </span>
      {e ? (
        <Rail
          t={t}
          value={e.after.mean}
          low={e.after.low}
          high={e.after.high}
          before={e.before.mean}
          tone={toneOf(trend.verdict)}
        />
      ) : (
        <span />
      )}
      <span className="text-right text-[13px]">
        <VerdictText verdict={trend.verdict} />
      </span>
    </li>
  );
}
