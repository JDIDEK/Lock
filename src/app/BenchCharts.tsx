// Graphes des repères (docs/07 §3) : une statistique match par match, et mes matchs
// dans la distribution des joueurs.
import { useState } from 'react';
import { type BenchData, type BenchPoint, rollingMedian } from '../benchmarks/compute';
import type { Metric } from '../benchmarks/metrics';
import { LEVELS } from '../benchmarks/stats';
import { useApp } from './AppContext';
import { date, num } from './format';
import { cellLabel, formatMetric, formatPct } from './metricText';
import { ChartTooltip, chartKey } from './ui/ChartTooltip';
import { useWidth } from './ui/useWidth';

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

/** Percentile de chaque match dans le temps, et la médiane glissante sur 10 matchs. */
export function TimeChart({ metric, points }: { metric: Metric; points: BenchPoint[] }) {
  const { t, patches, heroName, open } = useApp();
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
    t.bench.pointText(date(p.t), heroName(p.hero), formatMetric(metric, p.value), formatPct(p.pct));
  const current = active === null ? undefined : sorted[active];
  return (
    <div ref={ref} className="relative mt-3 min-w-0">
      {width > 0 && sorted.length > 0 && (
        <div
          role="slider"
          aria-label={t.bench.timeLabel(name, num(sorted.length))}
          aria-valuemin={1}
          aria-valuemax={sorted.length}
          aria-valuenow={(active ?? sorted.length - 1) + 1}
          aria-valuetext={describe(
            sorted[active ?? sorted.length - 1] ?? (sorted[0] as BenchPoint),
          )}
          tabIndex={0}
          className="cursor-pointer rounded-md focus-visible:outline-offset-4"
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
            if (current) open.match(current.matchId);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && current) {
              e.preventDefault();
              open.match(current.matchId);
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
                  className="fill-muted text-xs"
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
                  <text x={px + 3} y={CPAD.top + 9} className="fill-copper text-xs">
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
          <p className="text-xs text-muted">{date(current.t)}</p>
          <p className="mt-1 font-medium">{formatMetric(metric, current.value)}</p>
          <p className="text-muted">
            {t.bench.betterThan(formatPct(current.pct))} · {heroName(current.hero)}
          </p>
          <p className="mt-1 text-muted">{t.common.clickToOpenMatch}</p>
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
export function Distribution({
  metric,
  points,
  data,
  hero,
}: {
  metric: Metric;
  points: BenchPoint[];
  data: BenchData;
  hero: number;
}) {
  const { t, assets } = useApp();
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
            <text x={CPAD.left} y={CH - 4} className="fill-muted text-xs">
              {formatMetric(metric, lo)}
            </text>
            <text x={width - CPAD.right} y={CH - 4} textAnchor="end" className="fill-muted text-xs">
              {formatMetric(metric, hi)}
            </text>
          </svg>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-5 gap-2 border-t border-border pt-3 text-[13px]">
        {QUANTILES.map(([lvl, i]) => (
          <div key={lvl}>
            <dt className="text-muted">P{lvl}</dt>
            <dd className="tabular-nums">{formatMetric(metric, q[i] ?? 0)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[13px] text-muted">
        {t.bench.distNote(label, num(mine.length), num(points.length))}
      </p>
    </>
  );
}
