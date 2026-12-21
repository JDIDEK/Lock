// Courbe du Lab pour les dimensions qui ont un ordre (semaine, durée, place dans la
// session). Chaque point porte son intervalle de Wilson à 95 % ; le trait pointillé est
// le taux d'ensemble. Navigable au clavier, sans couleur : rien n'est testé ici.
import { useState } from 'react';
import type { LabRow } from '../lab/run';
import { useApp } from './AppContext';
import { locale, num, pct } from './format';
import { FEW_MATCHES, keyLabel } from './labText';
import { ChartTooltip, chartKey } from './ui/ChartTooltip';
import { useWidth } from './ui/useWidth';

const H = 216;
const PAD = { top: 14, right: 16, bottom: 32, left: 38 };

export const ORDERED_DIMS = [
  'week',
  'duration',
  'badge_tier',
  'lead_9',
  'session_position',
  'losses_before',
] as const;
export type OrderedDim = (typeof ORDERED_DIMS)[number];

export function LabSeriesChart({
  dim,
  rows,
  reference,
  onDrill,
}: {
  dim: OrderedDim;
  rows: readonly LabRow[];
  reference: number | null;
  onDrill: (row: LabRow) => void;
}) {
  const { t, assets } = useApp();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  // Ordre naturel croissant (chronologique, durée croissante ou palier croissant).
  const ordered = [...rows]
    .filter((r) => r.keys[0] !== null)
    .sort((a, b) => (a.keys[0] ?? 0) - (b.keys[0] ?? 0));

  if (ordered.length < 2) return null;

  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) =>
    PAD.left + (ordered.length === 1 ? innerW / 2 : ((i + 0.5) / ordered.length) * innerW);
  const y = (rate: number) => PAD.top + innerH - Math.max(0, Math.min(1, rate)) * innerH;

  const isLine = dim === 'week';
  const labels = ordered.map((r) => keyLabel(dim, r.keys[0] ?? null, t, assets));
  // Sous l'axe, « semaine du » se répéterait à chaque date.
  const axisLabels =
    dim === 'week'
      ? ordered.map((r) =>
          new Date((r.keys[0] ?? 0) * 1000).toLocaleDateString(locale(), {
            timeZone: 'UTC',
            day: 'numeric',
            month: 'short',
          }),
        )
      : labels;
  const current = active === null ? undefined : ordered[active];
  const currentLabel = active === null ? '' : (labels[active] ?? '');

  // Courbe + ruban d'IC Wilson 95 % pour la vue semaine.
  const linePath = ordered.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(r.winRate)}`).join('');
  const bandPath =
    ordered.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(r.high)}`).join('') +
    [...ordered]
      .reverse()
      .map((r, i) => `L${x(ordered.length - 1 - i)},${y(r.low)}`)
      .join('') +
    'Z';

  const barW = Math.max(10, Math.min(34, innerW / ordered.length - 10));
  const labelStep = Math.max(1, Math.ceil(ordered.length / 7));

  return (
    <div className="pb-6">
      <div ref={ref} className="relative min-w-0">
        {width > 0 && (
          <div
            role="slider"
            aria-label={t.lab.chartTitle(t.lab.phrases.groupBy[dim])}
            aria-valuemin={1}
            aria-valuemax={ordered.length}
            aria-valuenow={(active ?? ordered.length - 1) + 1}
            aria-valuetext={
              current
                ? `${currentLabel} : ${pct(current.winRate)} (${num(current.matches)})`
                : `${labels[ordered.length - 1] ?? ''}`
            }
            tabIndex={0}
            className="cursor-pointer rounded-md focus-visible:outline-offset-4"
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const rel = (e.clientX - box.left - PAD.left) / Math.max(1, innerW);
              const idx = Math.floor(rel * ordered.length);
              setActive(Math.min(ordered.length - 1, Math.max(0, idx)));
            }}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onClick={() => current && onDrill(current)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && current) {
                e.preventDefault();
                onDrill(current);
                return;
              }
              const next = chartKey(e.key, active, ordered.length);
              if (next === null) return;
              e.preventDefault();
              setActive(next);
            }}
          >
            <svg width={width} height={H} aria-hidden="true" className="block">
              {[0, 0.25, 0.5, 0.75, 1].map((v) => (
                <g key={v}>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={y(v)}
                    y2={y(v)}
                    stroke={v === 0.5 ? 'var(--color-border-strong)' : 'var(--color-border)'}
                    strokeDasharray={v === 0.5 ? '4 4' : undefined}
                  />
                  <text
                    x={PAD.left - 8}
                    y={y(v) + 4}
                    textAnchor="end"
                    className="fill-muted text-[12px]"
                  >
                    {Math.round(v * 100)}
                  </text>
                </g>
              ))}

              {reference !== null && (
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(reference)}
                  y2={y(reference)}
                  stroke="var(--color-ivory)"
                  strokeOpacity={0.45}
                  strokeDasharray="6 4"
                />
              )}

              {isLine ? (
                <>
                  <path d={bandPath} fill="var(--color-ivory)" fillOpacity={0.08} />
                  <path
                    d={linePath}
                    fill="none"
                    stroke="var(--color-ivory)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                  {ordered.map((r, i) => {
                    const few = r.matches < FEW_MATCHES;
                    const isAct = i === active;
                    return (
                      <circle
                        key={String(r.keys[0])}
                        cx={x(i)}
                        cy={y(r.winRate)}
                        r={isAct ? 5 : 3.2}
                        fill={few ? 'var(--color-muted)' : 'var(--color-ivory)'}
                        stroke="var(--color-ink)"
                        strokeWidth={1.5}
                      />
                    );
                  })}
                </>
              ) : (
                ordered.map((r, i) => {
                  const few = r.matches < FEW_MATCHES;
                  const isAct = i === active;
                  const cx = x(i);
                  return (
                    <g key={String(r.keys[0])}>
                      <rect
                        x={cx - barW / 2}
                        y={y(r.winRate)}
                        width={barW}
                        height={Math.max(1, y(0) - y(r.winRate))}
                        rx={4}
                        fill="var(--color-ivory)"
                        fillOpacity={isAct ? 0.28 : few ? 0.08 : 0.16}
                        stroke={isAct ? 'var(--color-ivory)' : 'var(--color-border-strong)'}
                      />
                      {/* Moustache d'intervalle de confiance de Wilson à 95 %. */}
                      <line
                        x1={cx}
                        x2={cx}
                        y1={y(r.high)}
                        y2={y(r.low)}
                        stroke={few ? 'var(--color-muted)' : 'var(--color-ivory)'}
                        strokeWidth={1.5}
                      />
                      <line
                        x1={cx - 4}
                        x2={cx + 4}
                        y1={y(r.high)}
                        y2={y(r.high)}
                        stroke={few ? 'var(--color-muted)' : 'var(--color-ivory)'}
                      />
                      <line
                        x1={cx - 4}
                        x2={cx + 4}
                        y1={y(r.low)}
                        y2={y(r.low)}
                        stroke={few ? 'var(--color-muted)' : 'var(--color-ivory)'}
                      />
                    </g>
                  );
                })
              )}

              {ordered.map((r, i) =>
                i % labelStep === 0 || i === ordered.length - 1 ? (
                  <text
                    key={`lbl-${String(r.keys[0])}`}
                    x={x(i)}
                    y={H - 8}
                    textAnchor="middle"
                    className="fill-muted text-[12px]"
                  >
                    {axisLabels[i]}
                  </text>
                ) : null,
              )}
            </svg>
          </div>
        )}
        {current && active !== null && (
          <ChartTooltip x={x(active)} y={y(current.winRate)} width={width}>
            <p className="font-medium">{currentLabel}</p>
            <p className="mt-1 tabular-nums">
              {pct(current.winRate)}{' '}
              <span className="text-muted">
                {t.lab.range(num(100 * current.low), num(100 * current.high))}
              </span>
            </p>
            <p className="text-muted ">
              {t.overview.matchCount(num(current.matches))} · KDA {num(current.kda, 2)}
            </p>
            <p className="mt-1 text-[12px] text-muted">{t.common.clickToOpenMatches}</p>
          </ChartTooltip>
        )}
      </div>
    </div>
  );
}
