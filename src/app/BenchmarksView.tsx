// Vue Repères (docs/07 §3) : mes statistiques situées parmi les joueurs du même
// héros, au même palier et le même mois. Tableau, puis deux graphes pour la
// statistique choisie : match par match, et dans la distribution des joueurs.

import { useEffect, useId, useMemo, useState } from 'react';
import {
  type BenchData,
  type BenchPoint,
  loadBenchData,
  type MetricSummary,
  rollingMedian,
  summarize,
} from '../benchmarks/compute';
import { LOWER_IS_BETTER, type Metric } from '../benchmarks/metrics';
import { LEVELS } from '../benchmarks/stats';
import type { Dictionary } from '../i18n/fr';
import { BenchRadar } from './BenchRadar';
import { HeroPortrait } from './ui/HeroPortrait';
import { useWidth } from './ui/useWidth';
import { type Assets, useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';

type Ready = Extract<ImportState, { status: 'ready' }>;
type Period = 30 | 90 | 180;
const PERIODS: readonly Period[] = [30, 90, 180];

const locale = () => document.documentElement.lang || undefined;
const fmt = (v: number, digits = 0) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Valeur d'une statistique dans son unité. */
export function formatMetric(metric: Metric, v: number): string {
  switch (metric) {
    case 'accuracy':
    case 'crit_shot_rate':
      return `${fmt(v * 100, 1)} %`;
    case 'kda':
      return fmt(v, 2);
    case 'kills':
    case 'deaths':
    case 'assists':
      return fmt(v, Number.isInteger(v) ? 0 : 1);
    default:
      return fmt(v);
  }
}

/** Percentile lisible : « < 1 », « > 99 » aux bornes. */
export const formatPct = (p: number) => (p <= 0.5 ? '< 1' : p >= 99.5 ? '> 99' : fmt(p));

const monthLabel = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale(), {
    month: 'long',
    year: 'numeric',
  });
};
/** « Eternus, novembre 2026 » pour une cellule `mois|palier`. */
export const cellLabel = (cell: string, assets: Assets) => {
  const [month = '', tier = '0'] = cell.split('|');
  return `${assets.ranks.get(Number(tier)) ?? tier}, ${monthLabel(month)}`;
};

type LoadState =
  | { status: 'loading'; done: number; total: number }
  | { status: 'error' }
  | { status: 'ready'; data: BenchData };

/** Gardés pendant la session, comme la Meta. */
let saved: { hero: number | null; period: Period; metric: Metric } = {
  hero: null,
  period: 90,
  metric: 'net_worth_per_min',
};

export function BenchmarksView({ t, state }: { t: Dictionary; state: ImportState }) {
  if (state.status !== 'ready') {
    return (
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    );
  }
  return <Benchmarks t={t} state={state} />;
}

function Benchmarks({ t, state }: { t: Dictionary; state: Ready }) {
  const assets = useAssets();
  const id = useId();
  const [settings, setSettingsRaw] = useState(saved);
  const setSettings = (s: typeof saved) => {
    saved = s;
    setSettingsRaw(s);
  };
  const [load, setLoad] = useState<LoadState>({ status: 'loading', done: 0, total: 0 });
  const [retry, setRetry] = useState(0);
  const c = state.coverage;
  const version = `${c.matches}|${c.withItems}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    setLoad({ status: 'loading', done: 0, total: 0 });
    const now = Date.now();
    const since = Math.floor(now / 1000) - settings.period * 86_400;
    appDb()
      .then((db) =>
        loadBenchData(db, state.accountId, since, {
          now,
          onProgress: (done, total) => {
            if (current) setLoad({ status: 'loading', done, total });
          },
        }),
      )
      .then(
        (data) => current && setLoad({ status: 'ready', data }),
        () => current && setLoad({ status: 'error' }),
      );
    return () => {
      current = false;
    };
  }, [state.accountId, settings.period, version, retry]);

  const data = load.status === 'ready' ? load.data : null;
  const heroes = useMemo(
    () => (data ? [...data.heroes.entries()].sort((a, b) => b[1] - a[1]) : []),
    [data],
  );
  const hero = settings.hero !== null && data?.heroes.has(settings.hero) ? settings.hero : null;
  const rows = useMemo(() => (data ? summarize(data.points, hero) : []), [data, hero]);
  const heroName = (h: number) => assets.heroes.get(h)?.name ?? String(h);
  const metricName = (m: Metric) => t.bench.metric[m];

  return (
    <div className="mt-10">
      <fieldset className="flex flex-wrap gap-x-5 gap-y-3">
        <legend className="sr-only">{t.bench.hero}</legend>
        <label className="field-label" htmlFor={`${id}-hero`}>
          {t.bench.hero}
          <select
            id={`${id}-hero`}
            className="field-select mt-1.5 block"
            value={hero ?? ''}
            onChange={(e) =>
              setSettings({
                ...settings,
                hero: e.target.value === '' ? null : Number(e.target.value),
              })
            }
          >
            <option value="">{t.bench.allHeroes}</option>
            {heroes.map(([h, n]) => (
              <option key={h} value={h}>
                {t.bench.heroOption(heroName(h), fmt(n))}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label" htmlFor={`${id}-period`}>
          {t.bench.period}
          <select
            id={`${id}-period`}
            className="field-select mt-1.5 block"
            value={settings.period}
            onChange={(e) => setSettings({ ...settings, period: Number(e.target.value) as Period })}
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {t.bench.days(fmt(p))}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <div className="mt-8">
        {load.status === 'loading' ? (
          <p className="text-muted" role="status" aria-live="polite">
            {load.total > 0 ? t.bench.loading(fmt(load.done), fmt(load.total)) : t.meta.loading}
          </p>
        ) : load.status === 'error' ? (
          <div role="alert">
            <p>{t.bench.error}</p>
            <button type="button" className="btn mt-3" onClick={() => setRetry((n) => n + 1)}>
              {t.bench.retry}
            </button>
          </div>
        ) : rows.length === 0 ? (
          <p className="text-muted">{t.bench.none}</p>
        ) : (
          <>
            {hero !== null && (
              <div className="mb-6 flex items-center gap-3">
                <HeroPortrait hero={assets.heroes.get(hero)} size="lg" />
                <p className="text-xl font-semibold tracking-[-0.03em]">{heroName(hero)}</p>
              </div>
            )}
            <div className="mb-8 grid items-center gap-x-12 gap-y-6 lg:grid-cols-[auto_minmax(0,1fr)]">
              <BenchRadar t={t} rows={rows} />
              <Signals t={t} rows={rows} name={metricName} />
            </div>
            <BenchTable
              t={t}
              rows={rows}
              selected={settings.metric}
              onSelect={(metric) => setSettings({ ...settings, metric })}
            />
            <Detail
              t={t}
              assets={assets}
              metric={settings.metric}
              points={(data?.points ?? []).filter(
                (p) => p.metric === settings.metric && (hero === null || p.hero === hero),
              )}
              data={data}
              hero={hero}
            />
            <p className="mt-8 max-w-3xl text-sm text-muted">{t.bench.method}</p>
          </>
        )}
      </div>
    </div>
  );
}

function Signals({
  t,
  rows,
  name,
}: {
  t: Dictionary;
  rows: MetricSummary[];
  name: (m: Metric) => string;
}) {
  const strong = rows.filter((r) => r.signal && r.pct.median > 50).map((r) => name(r.metric));
  const weak = rows.filter((r) => r.signal && r.pct.median < 50).map((r) => name(r.metric));
  if (strong.length === 0 && weak.length === 0)
    return <p className="max-w-md text-muted">{t.bench.noSignal}</p>;
  return (
    <dl className="flex max-w-md flex-col gap-y-6">
      {strong.length > 0 && (
        <div>
          <dt className="field-label">{t.bench.strengths}</dt>
          <dd className="text-jade">{strong.join(', ')}</dd>
        </div>
      )}
      {weak.length > 0 && (
        <div>
          <dt className="field-label">{t.bench.weaknesses}</dt>
          <dd className="text-rose">{weak.join(', ')}</dd>
        </div>
      )}
    </dl>
  );
}

const STRIP_W = 280;
const STRIP_PAD = 8;
const stripX = (p: number) => STRIP_PAD + (p / 100) * (STRIP_W - 2 * STRIP_PAD);
const TICKS = [0, 25, 50, 75, 100];

function BenchTable({
  t,
  rows,
  selected,
  onSelect,
}: {
  t: Dictionary;
  rows: MetricSummary[];
  selected: Metric;
  onSelect: (m: Metric) => void;
}) {
  return (
    <table className="w-full max-w-5xl border-collapse text-left">
      <caption className="pb-3 text-left text-sm text-muted">{t.bench.caption}</caption>
      <thead className="text-muted">
        <tr className="border-b border-border">
          <th scope="col" className="py-2 pr-4 font-normal">
            {t.bench.col.metric}
          </th>
          <th scope="col" className="py-2 pr-6 text-right font-normal whitespace-nowrap">
            {t.bench.col.value}
          </th>
          <th scope="col" className="py-2 pr-6 text-right font-normal whitespace-nowrap">
            {t.bench.col.better}
          </th>
          <th scope="col" className="py-2 pr-6 font-normal">
            <span className="sr-only">{t.bench.col.chart}</span>
            <span aria-hidden="true" className="relative block h-4" style={{ width: STRIP_W }}>
              {TICKS.map((v) => (
                <span
                  key={v}
                  className="field-label absolute top-0 -translate-x-1/2 tabular-nums"
                  style={{ left: stripX(v) }}
                >
                  {v}
                </span>
              ))}
            </span>
          </th>
          <th scope="col" className="py-2 text-right font-normal">
            {t.bench.col.matches}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const tone = r.signal ? (r.pct.median > 50 ? 'text-jade' : 'text-rose') : '';
          const name = t.bench.metric[r.metric];
          return (
            <tr
              key={r.metric}
              className={`border-b border-border ${r.metric === selected ? 'bg-raised' : ''}`}
            >
              <th scope="row" className="py-2.5 pr-4 pl-2 font-normal">
                <button
                  type="button"
                  onClick={() => onSelect(r.metric)}
                  aria-pressed={r.metric === selected}
                  aria-label={t.bench.show(name)}
                  className="text-left hover:underline hover:underline-offset-4"
                >
                  <span className="block leading-tight">{name}</span>
                  {r.signal ? (
                    <span className={`field-label mb-0 ${tone}`}>{t.bench.signal}</span>
                  ) : LOWER_IS_BETTER.has(r.metric) ? (
                    <span className="field-label mb-0">{t.bench.fewer}</span>
                  ) : null}
                </button>
              </th>
              <td className="py-2.5 pr-6 text-right tabular-nums">
                {formatMetric(r.metric, r.value)}
              </td>
              <td className="py-2.5 pr-6 text-right tabular-nums whitespace-nowrap">
                <span className={`block font-medium ${tone}`}>
                  {t.bench.betterThan(formatPct(r.pct.median))}
                </span>
                <span className="block text-xs text-muted">
                  {t.bench.interval(formatPct(r.pct.low), formatPct(r.pct.high))}
                </span>
              </td>
              <td className="py-2.5 pr-6">
                <Strip row={r} />
              </td>
              <td className="py-2.5 text-right tabular-nums">{fmt(r.n)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Bande de percentile : repère à 50, intervalle et médiane de mes percentiles. */
function Strip({ row }: { row: MetricSummary }) {
  const H = 20;
  const color = row.signal
    ? row.pct.median > 50
      ? 'var(--color-jade)'
      : 'var(--color-rose)'
    : row.n < 10
      ? 'var(--color-border-strong)'
      : 'var(--color-muted)';
  return (
    <svg width={STRIP_W} height={H} aria-hidden="true" className="block">
      {TICKS.map((v) => (
        <line
          key={v}
          x1={stripX(v)}
          x2={stripX(v)}
          y1={0}
          y2={H}
          stroke={v === 50 ? 'var(--color-border-strong)' : 'var(--color-border)'}
        />
      ))}
      <line
        x1={stripX(row.pct.low)}
        x2={stripX(row.pct.high)}
        y1={H / 2}
        y2={H / 2}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle cx={stripX(row.pct.median)} cy={H / 2} r={4} fill={color} />
    </svg>
  );
}

function Detail({
  t,
  assets,
  metric,
  points,
  data,
  hero,
}: {
  t: Dictionary;
  assets: Assets;
  metric: Metric;
  points: BenchPoint[];
  data: BenchData | null;
  hero: number | null;
}) {
  const name = t.bench.metric[metric];
  if (points.length === 0) return null;
  return (
    <div className="mt-10 grid gap-10 xl:grid-cols-2">
      <section aria-label={t.bench.timeTitle(name)}>
        <h2 className="font-medium">{t.bench.timeTitle(name)}</h2>
        <TimeChart label={t.bench.timeLabel(name, fmt(points.length))} points={points} />
        <p className="mt-2 text-xs text-muted">{t.bench.timeNote}</p>
      </section>
      <section aria-label={t.bench.distTitle(name)}>
        <h2 className="font-medium">{t.bench.distTitle(name)}</h2>
        {hero === null || !data ? (
          <p className="mt-3 text-sm text-muted">{t.bench.pickHero}</p>
        ) : (
          <Distribution
            t={t}
            assets={assets}
            metric={metric}
            points={points}
            data={data}
            hero={hero}
          />
        )}
      </section>
    </div>
  );
}

const CH = 200;
const CPAD = { top: 10, right: 10, bottom: 22, left: 34 };

/** Percentile de chaque match dans le temps, et la médiane glissante sur 10 matchs. */
function TimeChart({ label, points }: { label: string; points: BenchPoint[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const roll = rollingMedian(sorted.map((p) => p.pct));
  const innerW = Math.max(0, width - CPAD.left - CPAD.right);
  const innerH = CH - CPAD.top - CPAD.bottom;
  // Abscisse au rang du match : les matchs comptent également, les trous de calendrier n'écrasent rien.
  const x = (i: number) =>
    CPAD.left + (sorted.length < 2 ? innerW / 2 : (i / (sorted.length - 1)) * innerW);
  const y = (p: number) => CPAD.top + innerH - (p / 100) * innerH;
  let d = '';
  roll.forEach((v, i) => {
    if (v === null) return;
    d += `${d === '' ? 'M' : 'L'}${x(i)},${y(v)}`;
  });
  return (
    <div ref={ref} className="mt-3 min-w-0">
      {width > 0 && (
        <svg width={width} height={CH} role="img" aria-label={label} className="block">
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line
                x1={CPAD.left}
                x2={width - CPAD.right}
                y1={y(v)}
                y2={y(v)}
                stroke={v === 50 ? 'var(--color-border-strong)' : 'var(--color-border)'}
              />
              <text
                x={CPAD.left - 8}
                y={y(v) + 4}
                textAnchor="end"
                className="fill-muted font-mono text-[11px]"
              >
                {v}
              </text>
            </g>
          ))}
          {sorted.map((p, i) => (
            <circle
              key={p.matchId}
              cx={x(i)}
              cy={y(p.pct)}
              r={2.5}
              fill="var(--color-muted)"
              opacity={0.55}
            />
          ))}
          <path
            d={d}
            fill="none"
            stroke="var(--color-ivory)"
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}

/**
 * Distribution des joueurs, tracée depuis les quantiles connus (densité constante
 * entre deux quantiles : honnête, sans lissage inventé), et mes matchs de la même
 * tranche en traits dessous. La tranche la plus représentée parmi mes matchs.
 */
function Distribution({
  t,
  assets,
  metric,
  points,
  data,
  hero,
}: {
  t: Dictionary;
  assets: Assets;
  metric: Metric;
  points: BenchPoint[];
  data: BenchData;
  hero: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const counts = new Map<string, number>();
  for (const p of points) counts.set(p.cell, (counts.get(p.cell) ?? 0) + 1);
  const cell = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0]?.[0];
  const q = cell ? data.cells.get(cell)?.[hero]?.[metric] : undefined;
  if (!cell || !q) return null;
  const minePoints = points.filter((p) => p.cell === cell);
  const mine = minePoints.map((p) => p.value);
  const sortedMine = [...mine].sort((a, b) => a - b);
  const myMedian = sortedMine[Math.floor((sortedMine.length - 1) / 2)] ?? 0;
  const lo = Math.min(q[0] ?? 0, ...mine);
  const hi = Math.max(q.at(-1) ?? 1, ...mine);
  const innerW = Math.max(0, width - CPAD.left - CPAD.right);
  const curveH = CH - CPAD.top - CPAD.bottom - 18;
  const x = (v: number) => CPAD.left + ((v - lo) / Math.max(1e-9, hi - lo)) * innerW;
  // Densité par tranche entre quantiles consécutifs : masse / largeur.
  const bins = q.slice(0, -1).map((a, i) => {
    const b = q[i + 1] ?? a;
    const mass = ((LEVELS[i + 1] ?? 100) - (LEVELS[i] ?? 0)) / 100;
    return { a, b, density: b > a ? mass / (b - a) : 0 };
  });
  const maxD = Math.max(...bins.map((b) => b.density), 1e-9);
  const base = CPAD.top + curveH;
  let d = `M${x(q[0] ?? lo)},${base}`;
  for (const bin of bins) {
    const top = base - (bin.density / maxD) * curveH;
    d += `V${top}H${x(bin.b)}`;
  }
  d += `V${base}Z`;
  const label = cellLabel(cell, assets);
  const name = t.bench.metric[metric];
  return (
    <>
      <div ref={ref} className="mt-3 min-w-0">
        {width > 0 && (
          <svg
            width={width}
            height={CH}
            role="img"
            aria-label={t.bench.distLabel(name, label)}
            className="block"
          >
            <path d={d} fill="var(--color-raised)" stroke="var(--color-border-strong)" />
            <line
              x1={x(q[4] ?? 0)}
              x2={x(q[4] ?? 0)}
              y1={CPAD.top}
              y2={base}
              stroke="var(--color-border-strong)"
              strokeDasharray="3 3"
            />
            {minePoints.map((p) => (
              <line
                key={p.matchId}
                x1={x(p.value)}
                x2={x(p.value)}
                y1={base + 4}
                y2={base + 14}
                stroke="var(--color-muted)"
              />
            ))}
            <line
              x1={x(myMedian)}
              x2={x(myMedian)}
              y1={CPAD.top}
              y2={base + 14}
              stroke="var(--color-ivory)"
              strokeWidth={1.5}
            />
            <text x={CPAD.left} y={CH - 4} className="fill-muted font-mono text-[11px]">
              {formatMetric(metric, lo)}
            </text>
            <text
              x={width - CPAD.right}
              y={CH - 4}
              textAnchor="end"
              className="fill-muted font-mono text-[11px]"
            >
              {formatMetric(metric, hi)}
            </text>
          </svg>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        {t.bench.distNote(label, fmt(mine.length), fmt(points.length))}
      </p>
    </>
  );
}
