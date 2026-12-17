// Vue Repères (docs/07 §3) : mes statistiques situées parmi les joueurs du même
// héros, au même palier et le même mois. Tableau, puis deux graphes pour la
// statistique choisie : match par match, et dans la distribution des joueurs.

import { useEffect, useMemo, useState } from 'react';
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
import { BenchRadar, THEMES } from './BenchRadar';
import { ChartTooltip, chartKey } from './ui/ChartTooltip';
import { HeroCombobox } from './ui/HeroCombobox';
import { Segmented } from './ui/Segmented';
import { SignalBadge } from './ui/SignalBadge';
import { TablePanelSkeleton } from './ui/Skeleton';
import { useWidth } from './ui/useWidth';
import { type Assets, useAssets, useBigPatches } from './useAssets';
import { appDb, type ImportState } from './useImport';

export interface BenchPreset {
  hero?: number | null;
  metric?: Metric;
  seq: number;
}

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

export function BenchmarksView({
  t,
  state,
  preset,
  onOpenMatch,
}: {
  t: Dictionary;
  state: ImportState;
  preset?: BenchPreset | null;
  onOpenMatch?: (matchId: number) => void;
}) {
  if (state.status !== 'ready') {
    return (
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    );
  }
  return <Benchmarks t={t} state={state} preset={preset} onOpenMatch={onOpenMatch} />;
}

function Benchmarks({
  t,
  state,
  preset,
  onOpenMatch,
}: {
  t: Dictionary;
  state: Ready;
  preset?: BenchPreset | null | undefined;
  onOpenMatch?: ((matchId: number) => void) | undefined;
}) {
  const assets = useAssets();
  const patches = useBigPatches();
  const [settings, setSettingsRaw] = useState(saved);
  const setSettings = (s: typeof saved) => {
    saved = s;
    setSettingsRaw(s);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: appliqué une fois par preset entrant.
  useEffect(() => {
    if (!preset) return;
    setSettings({
      ...saved,
      ...(preset.hero !== undefined ? { hero: preset.hero } : {}),
      ...(preset.metric !== undefined ? { metric: preset.metric } : {}),
    });
  }, [preset?.seq]);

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
  const [hover, setHover] = useState<Metric | null>(null);

  const selectedRow = rows.find((r) => r.metric === settings.metric);
  const rowTooltip = (r: MetricSummary) => (
    <>
      <p className="font-medium">{t.bench.metric[r.metric]}</p>
      <p className="mt-1 text-muted">
        {t.bench.col.value} : <span className="text-ivory">{formatMetric(r.metric, r.value)}</span>
      </p>
      <p className="text-muted">
        {t.bench.betterThan(formatPct(r.pct.median))} ·{' '}
        {t.bench.interval(formatPct(r.pct.low), formatPct(r.pct.high))}
      </p>
      <p className="text-muted">{t.bench.nMatches(fmt(r.n))}</p>
    </>
  );

  return (
    <div className="@container mt-5 space-y-4">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <HeroCombobox
          label={t.bench.hero}
          value={hero}
          options={heroes.map(([h, n]) => ({
            id: h,
            name: heroName(h),
            hero: assets.heroes.get(h),
            count: n,
          }))}
          allLabel={t.bench.allHeroes}
          searchPlaceholder={t.common.searchHero}
          noResultLabel={t.common.noHeroMatch}
          onChange={(next) => setSettings({ ...settings, hero: next })}
        />
        <Segmented
          label={t.bench.period}
          value={String(settings.period) as `${Period}`}
          options={PERIODS.map((p) => ({
            value: String(p) as `${Period}`,
            label: t.bench.daysShort(fmt(p)),
          }))}
          onChange={(v) => setSettings({ ...settings, period: Number(v) as Period })}
        />
      </div>

      {load.status === 'loading' ? (
        <TablePanelSkeleton
          label={load.total > 0 ? t.bench.loading(fmt(load.done), fmt(load.total)) : t.meta.loading}
          rows={10}
        />
      ) : load.status === 'error' ? (
        <div role="alert" className="panel p-5">
          <p>{t.bench.error}</p>
          <button type="button" className="btn mt-3" onClick={() => setRetry((n) => n + 1)}>
            {t.bench.retry}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <p className="panel p-5 text-muted">{t.bench.none}</p>
      ) : (
        <>
          <div className="grid gap-4 @6xl:grid-cols-12">
            <section
              aria-labelledby="radar-title"
              className="panel-hero grid items-center gap-6 p-5 @3xl:grid-cols-[auto_minmax(0,1fr)] @6xl:col-span-5 @6xl:grid-cols-1"
            >
              <div>
                <h2 id="radar-title" className="field-label">
                  {hero === null ? t.bench.profileAll : t.bench.profileOf(heroName(hero))}
                </h2>
                <BenchRadar
                  t={t}
                  rows={rows}
                  active={hover}
                  onActive={setHover}
                  onSelect={(metric) => setSettings({ ...settings, metric })}
                  tooltip={rowTooltip}
                />
              </div>
              <Signals t={t} rows={rows} name={metricName} />
            </section>
            <section aria-labelledby="table-title" className="panel min-w-0 p-5 @6xl:col-span-7">
              <h2 id="table-title" className="text-[15px] font-semibold tracking-[-0.02em]">
                {t.bench.tableTitle}
              </h2>
              <BenchTable
                t={t}
                rows={rows}
                selected={settings.metric}
                hover={hover}
                onHover={setHover}
                onSelect={(metric) => setSettings({ ...settings, metric })}
              />
            </section>
          </div>
          <Detail
            t={t}
            assets={assets}
            metric={settings.metric}
            row={selectedRow}
            points={(data?.points ?? []).filter(
              (p) => p.metric === settings.metric && (hero === null || p.hero === hero),
            )}
            data={data}
            hero={hero}
            patches={patches}
            onOpenMatch={onOpenMatch}
          />
          <p className="max-w-3xl text-sm text-muted">{t.bench.method}</p>
        </>
      )}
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
    return <p className="max-w-md text-sm text-muted">{t.bench.noSignal}</p>;
  return (
    <dl className="flex max-w-md flex-col gap-y-5 text-[13px]">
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

const STRIP_W = 200;
const STRIP_PAD = 8;
const stripX = (p: number) => STRIP_PAD + (p / 100) * (STRIP_W - 2 * STRIP_PAD);
const TICKS = [0, 25, 50, 75, 100];

function BenchTable({
  t,
  rows,
  selected,
  hover,
  onHover,
  onSelect,
}: {
  t: Dictionary;
  rows: MetricSummary[];
  selected: Metric;
  hover: Metric | null;
  onHover: (m: Metric | null) => void;
  onSelect: (m: Metric) => void;
}) {
  const byMetric = new Map(rows.map((r) => [r.metric, r]));
  const th = 'h-8 pr-4 font-normal text-muted';
  return (
    <table className="mt-3 w-full border-collapse text-left text-[13px]">
      <caption className="sr-only">{t.bench.caption}</caption>
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className={th}>
            {t.bench.col.metric}
          </th>
          <th scope="col" className={`${th} text-right whitespace-nowrap`}>
            {t.bench.col.value}
          </th>
          <th scope="col" className={`${th} text-right whitespace-nowrap`}>
            {t.bench.col.better}
          </th>
          <th scope="col" className={th}>
            <span className="sr-only">{t.bench.col.chart}</span>
            <span aria-hidden="true" className="relative block h-4" style={{ width: STRIP_W }}>
              {TICKS.map((v) => (
                <span
                  key={v}
                  className="absolute top-0 -translate-x-1/2 tabular-nums"
                  style={{ left: stripX(v) }}
                >
                  {v}
                </span>
              ))}
            </span>
          </th>
          <th scope="col" className={`${th} pr-0 text-right`}>
            N
          </th>
        </tr>
      </thead>
      {THEMES.map((theme) => {
        const group = theme.metrics.flatMap((m) => {
          const r = byMetric.get(m);
          return r ? [r] : [];
        });
        if (group.length === 0) return null;
        return (
          <tbody key={theme.key}>
            <tr>
              <th
                scope="colgroup"
                colSpan={5}
                className="pt-4 pb-1 font-mono text-[10px] font-normal tracking-[0.06em] text-muted uppercase"
              >
                {t.bench.themes[theme.key]}
              </th>
            </tr>
            {group.map((r) => {
              const name = t.bench.metric[r.metric];
              const isSelected = r.metric === selected;
              return (
                <tr
                  key={r.metric}
                  onPointerEnter={() => onHover(r.metric)}
                  onPointerLeave={() => onHover(null)}
                  className={`border-b border-border-subtle transition-colors ${
                    isSelected
                      ? 'bg-raised shadow-[inset_2px_0_0_var(--color-ivory)]'
                      : r.metric === hover
                        ? 'bg-raised/50'
                        : ''
                  }`}
                >
                  <th scope="row" className="py-2 pr-4 pl-2 font-normal">
                    <button
                      type="button"
                      onClick={() => onSelect(r.metric)}
                      onFocus={() => onHover(r.metric)}
                      onBlur={() => onHover(null)}
                      aria-pressed={isSelected}
                      aria-label={t.bench.show(name)}
                      className="text-left"
                    >
                      <span className="block leading-tight font-medium">{name}</span>
                      <span className="mt-0.5 flex items-center gap-2">
                        {r.signal && (
                          <SignalBadge up={r.pct.median > 50}>{t.bench.signal}</SignalBadge>
                        )}
                        {LOWER_IS_BETTER.has(r.metric) && (
                          <span className="text-[11px] text-muted">{t.bench.fewer}</span>
                        )}
                      </span>
                    </button>
                  </th>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {formatMetric(r.metric, r.value)}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">
                    <span className="block font-medium">
                      {t.bench.betterThan(formatPct(r.pct.median))}
                    </span>
                    <span className="block text-xs text-muted">
                      {t.bench.interval(formatPct(r.pct.low), formatPct(r.pct.high))}
                    </span>
                  </td>
                  <td className="py-2 pr-4">
                    <Strip row={r} />
                  </td>
                  <td className="py-2 text-right text-muted tabular-nums">{fmt(r.n)}</td>
                </tr>
              );
            })}
          </tbody>
        );
      })}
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
  row,
  points,
  data,
  hero,
  patches,
  onOpenMatch,
}: {
  t: Dictionary;
  assets: Assets;
  metric: Metric;
  row: MetricSummary | undefined;
  points: BenchPoint[];
  data: BenchData | null;
  hero: number | null;
  patches: readonly number[];
  onOpenMatch?: ((matchId: number) => void) | undefined;
}) {
  const name = t.bench.metric[metric];
  if (points.length === 0) return null;
  return (
    <div className="grid gap-4 @5xl:grid-cols-2">
      <section aria-labelledby="time-title" className="panel min-w-0 p-5">
        <header className="flex items-baseline justify-between gap-4">
          <h2 id="time-title" className="text-[15px] font-semibold tracking-[-0.02em]">
            {t.bench.timeTitle(name)}
          </h2>
          {row && (
            <p className="text-xs text-muted tabular-nums">
              {t.bench.betterThan(formatPct(row.pct.median))}
            </p>
          )}
        </header>
        <TimeChart
          t={t}
          assets={assets}
          metric={metric}
          points={points}
          patches={patches}
          onOpenMatch={onOpenMatch}
        />
        <p className="mt-2 text-xs text-muted">{t.bench.timeNote}</p>
      </section>
      <section aria-labelledby="dist-title" className="panel min-w-0 p-5">
        <h2 id="dist-title" className="text-[15px] font-semibold tracking-[-0.02em]">
          {t.bench.distTitle(name)}
        </h2>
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
/** Quantiles montrés sous la distribution : niveau et indice dans LEVELS. */
const QUANTILES: readonly [number, number][] = [
  [10, 2],
  [25, 3],
  [50, 4],
  [75, 5],
  [90, 6],
];
const CPAD = { top: 10, right: 10, bottom: 22, left: 34 };

const shortDate = (s: number) =>
  new Date(s * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });

/** Percentile de chaque match dans le temps, et la médiane glissante sur 10 matchs. */
function TimeChart({
  t,
  assets,
  metric,
  points,
  patches,
  onOpenMatch,
}: {
  t: Dictionary;
  assets: Assets;
  metric: Metric;
  points: BenchPoint[];
  patches: readonly number[];
  onOpenMatch?: ((matchId: number) => void) | undefined;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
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

  // Repères de gros patchs tombant entre le premier et le dernier match affiché.
  const patchMarks: { idx: number; t: number }[] = [];
  if (sorted.length >= 2) {
    const t0 = sorted[0]?.t ?? 0;
    const t1 = sorted.at(-1)?.t ?? 0;
    for (const pt of patches) {
      if (pt <= t0 || pt >= t1) continue;
      const idx = sorted.findIndex((p) => p.t >= pt);
      if (idx > 0) patchMarks.push({ idx, t: pt });
    }
  }

  const name = t.bench.metric[metric];
  const describe = (p: BenchPoint) =>
    t.bench.pointText(
      shortDate(p.t),
      assets.heroes.get(p.hero)?.name ?? String(p.hero),
      formatMetric(metric, p.value),
      formatPct(p.pct),
    );
  const current = active === null ? undefined : sorted[active];
  return (
    <div ref={ref} className="relative mt-3 min-w-0">
      {width > 0 && sorted.length > 0 && (
        <div
          role="slider"
          aria-label={t.bench.timeLabel(name, fmt(sorted.length))}
          aria-valuemin={1}
          aria-valuemax={sorted.length}
          aria-valuenow={(active ?? sorted.length - 1) + 1}
          aria-valuetext={describe(
            sorted[active ?? sorted.length - 1] ?? (sorted[0] as BenchPoint),
          )}
          tabIndex={0}
          className={`rounded-md focus-visible:outline-offset-4 ${onOpenMatch ? 'cursor-pointer' : ''}`}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const i = Math.round(
              ((e.clientX - box.left - CPAD.left) / Math.max(1, innerW)) * (sorted.length - 1),
            );
            setActive(Math.min(sorted.length - 1, Math.max(0, i)));
          }}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onClick={() => {
            if (current && onOpenMatch) onOpenMatch(current.matchId);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && current && onOpenMatch) {
              e.preventDefault();
              onOpenMatch(current.matchId);
              return;
            }
            const next = chartKey(e.key, active, sorted.length);
            if (next === null) return;
            e.preventDefault();
            setActive(next);
          }}
        >
          <svg width={width} height={CH} aria-hidden="true" className="block">
            {[0, 25, 50, 75, 100].map((v) => (
              <g key={v}>
                <line
                  x1={CPAD.left}
                  x2={width - CPAD.right}
                  y1={y(v)}
                  y2={y(v)}
                  stroke={v === 50 ? 'var(--color-border-strong)' : 'var(--color-border)'}
                  strokeDasharray={v === 50 ? '5 4' : undefined}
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
            {patchMarks.map((pm) => {
              const px = (x(pm.idx - 1) + x(pm.idx)) / 2;
              return (
                <g key={pm.t}>
                  <line
                    x1={px}
                    x2={px}
                    y1={CPAD.top}
                    y2={CH - CPAD.bottom}
                    stroke="var(--color-copper)"
                    strokeOpacity={0.45}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={px + 3}
                    y={CPAD.top + 9}
                    className="fill-copper font-mono text-[9px] uppercase"
                  >
                    {t.common.patchShort}
                  </text>
                </g>
              );
            })}
            {sorted.map((p, i) => (
              <circle
                key={p.matchId}
                cx={x(i)}
                cy={y(p.pct)}
                r={i === active ? 4.5 : 2.5}
                fill={i === active ? 'var(--color-ivory)' : 'var(--color-muted)'}
                opacity={i === active ? 1 : 0.5}
              />
            ))}
            <path
              d={d}
              fill="none"
              stroke="var(--color-ivory)"
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {current && active !== null && (
              <line
                x1={x(active)}
                x2={x(active)}
                y1={CPAD.top}
                y2={CH - CPAD.bottom}
                stroke="var(--color-muted)"
                strokeDasharray="2 3"
              />
            )}
          </svg>
        </div>
      )}
      {current && active !== null && (
        <ChartTooltip x={x(active)} y={y(current.pct)} width={width}>
          <p className="font-mono text-[11px] text-muted">{shortDate(current.t)}</p>
          <p className="mt-1 font-medium">{formatMetric(metric, current.value)}</p>
          <p className="text-muted">
            {t.bench.betterThan(formatPct(current.pct))} ·{' '}
            {assets.heroes.get(current.hero)?.name ?? current.hero}
          </p>
          {onOpenMatch && (
            <p className="mt-1 text-[11px] text-faint">{t.common.clickToOpenMatch}</p>
          )}
        </ChartTooltip>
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
      <dl className="mt-3 grid grid-cols-5 gap-2 border-t border-border-subtle pt-3 text-xs">
        {QUANTILES.map(([lvl, i]) => (
          <div key={lvl}>
            <dt className="font-mono text-[10px] tracking-[0.06em] text-muted">P{lvl}</dt>
            <dd className="tabular-nums">{formatMetric(metric, q[i] ?? 0)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted">
        {t.bench.distNote(label, fmt(mine.length), fmt(points.length))}
      </p>
    </>
  );
}
