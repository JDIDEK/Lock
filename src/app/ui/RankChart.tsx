// Courbe de rang (docs/07 §2, docs/08 §4, docs/12) : rang à chaque match classé,
// en crans de sous-rang ou en points de rang selon l'échelle reçue. Trait lissé sans dépassement (interpolation
// monotone), coloré par le palier traversé ; chaque début de palier est une
// ligne pointillée à sa couleur, repérée par son emblème.
import { type ReactNode, useId, useState } from 'react';
import type { RankPoint } from '../../overview/rank';
import type { RankScale } from '../../overview/rankScale';
import { ChartTooltip, chartKey } from './ChartTooltip';
import { useWidth } from './useWidth';

const H = 196;
const PAD = { top: 14, right: 10, bottom: 24, left: 44 };

/**
 * Tracé monotone (méthode de Steffen) : la courbe passe par chaque point et ne
 * dépasse jamais ses voisins, donc ne montre aucun rang jamais atteint.
 */
export function monotonePath(xs: readonly number[], ys: readonly number[]): string {
  const n = xs.length;
  if (n === 0) return '';
  const x = (i: number) => xs[i] ?? 0;
  const y = (i: number) => ys[i] ?? 0;
  if (n === 1) return `M${x(0)},${y(0)}`;
  const h = (i: number) => Math.max(1e-6, x(i + 1) - x(i));
  const s = (i: number) => (y(i + 1) - y(i)) / h(i);
  const m: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(s(0));
    else if (i === n - 1) m.push(s(n - 2));
    else {
      const s0 = s(i - 1);
      const s1 = s(i);
      const p = (s0 * h(i) + s1 * h(i - 1)) / (h(i - 1) + h(i));
      m.push(
        (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)),
      );
    }
  }
  let d = `M${x(0)},${y(0)}`;
  for (let i = 0; i < n - 1; i++) {
    const k = h(i) / 3;
    d += `C${x(i) + k},${y(i) + (m[i] ?? 0) * k} ${x(i + 1) - k},${y(i + 1) - (m[i + 1] ?? 0) * k} ${x(i + 1)},${y(i + 1)}`;
  }
  return d;
}

export function RankChart({
  points,
  scale,
  endLabel,
  tierName,
  emblem,
  color,
  label,
  dateLabel,
  tooltip,
  describe,
  patches = [],
  patchLabel = 'Patch',
  onSelect,
}: {
  points: readonly RankPoint[];
  scale: RankScale;
  /** Valeur écrite au bout de la courbe (total de points), facultative. */
  endLabel?: string | undefined;
  tierName: (tier: number) => string;
  emblem: (tier: number) => string | undefined;
  /** Couleur lisible du palier (déjà contrastée), ivoire à défaut. */
  color: (tier: number) => string | undefined;
  label: string;
  dateLabel: (t: number) => string;
  /** Contenu de l'infobulle d'un match. */
  tooltip: (p: RankPoint) => ReactNode;
  /** Même contenu en une phrase, lue au clavier. */
  describe: (p: RankPoint) => string;
  /** Dates des gros patchs (secondes Unix) pour annoter la courbe. */
  patches?: readonly number[];
  patchLabel?: string;
  /** Clic ou Entrée sur le point actif : ouvre le match correspondant. */
  onSelect?: (p: RankPoint) => void;
}) {
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const { values: ords, lo, hi } = scale;
  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = H - PAD.top - PAD.bottom;
  // Abscisse = numéro du match classé, comme un historique de parties : une
  // longue pause ne dessine pas de fausse pente entre deux matchs.
  const x = (i: number) => PAD.left + (i / Math.max(1, points.length - 1)) * innerW;
  const y = (v: number) => PAD.top + innerH - ((v - lo) / (hi - lo)) * innerH;

  const d = monotonePath(
    points.map((_, i) => x(i)),
    ords.map(y),
  );

  const patchMarks: { idx: number; t: number }[] = [];
  for (const pt of patches) {
    if (pt <= first.t || pt >= last.t) continue;
    const idx = points.findIndex((p) => p.t >= pt);
    if (idx > 0) patchMarks.push({ idx, t: pt });
  }

  const ink = (tier: number) => color(tier) ?? 'var(--color-ivory)';
  const lastTier = Math.floor(last.badge / 10);
  const bottom = H - PAD.bottom;
  const area = `${d}L${x(points.length - 1)},${bottom}L${x(0)},${bottom}Z`;
  const activePoint = active === null ? undefined : points[active];
  const nearest = (px: number) =>
    Math.round(((px - PAD.left) / Math.max(1, innerW)) * (points.length - 1));

  return (
    <div ref={ref} className="relative min-w-0">
      {width > 0 && (
        // Navigable aux flèches comme un curseur : chaque cran est un match classé
        // et sa description est lue à chaque déplacement (docs/09 §3).
        <div
          role="slider"
          aria-label={label}
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={(active ?? points.length - 1) + 1}
          aria-valuetext={describe(points[active ?? points.length - 1] ?? last)}
          tabIndex={0}
          className={`rounded-md focus-visible:outline-offset-4 ${onSelect ? 'cursor-pointer' : ''}`}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setActive(Math.min(points.length - 1, Math.max(0, nearest(e.clientX - box.left))));
          }}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onClick={() => {
            if (activePoint && onSelect) onSelect(activePoint);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && activePoint && onSelect) {
              e.preventDefault();
              onSelect(activePoint);
              return;
            }
            const next = chartKey(e.key, active, points.length);
            if (next === null) return;
            e.preventDefault();
            setActive(next);
          }}
        >
          <svg width={width} height={H} aria-hidden="true" className="block">
            <defs>
              {scale.tiers.map((b) => (
                <clipPath key={b.tier} id={`${id}-t${b.tier}`}>
                  <rect x={0} width={width} y={y(b.to)} height={y(b.from) - y(b.to)} />
                </clipPath>
              ))}
            </defs>

            {/* Divisions (sous-rangs) : pointillés fins et neutres. */}
            {scale.subs.map((v) => (
              <line
                key={v}
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--color-border)"
                strokeDasharray="2 5"
              />
            ))}

            {/* Repères verticaux des gros patchs sur la période affichée. */}
            {patchMarks.map((pm) => {
              const px = (x(pm.idx - 1) + x(pm.idx)) / 2;
              return (
                <g key={pm.t}>
                  <line
                    x1={px}
                    x2={px}
                    y1={PAD.top}
                    y2={bottom}
                    stroke="var(--color-copper)"
                    strokeOpacity={0.45}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={px + 3}
                    y={PAD.top + 9}
                    className="fill-copper font-mono text-[9px] uppercase"
                  >
                    {patchLabel}
                  </text>
                </g>
              );
            })}

            {/* Débuts de palier : pointillés à la couleur du palier, emblème en axe. */}
            {scale.lines.map(({ tier, at }) => {
              const by = y(at);
              const src = emblem(tier);
              return (
                <g key={tier}>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={by}
                    y2={by}
                    stroke={ink(tier)}
                    strokeOpacity={0.75}
                    strokeDasharray="7 6"
                  />
                  {src ? (
                    <image href={src} x={4} y={by - 13} width={26} height={26}>
                      <title>{tierName(tier)}</title>
                    </image>
                  ) : (
                    <text x={4} y={by + 4} className="fill-muted font-mono text-[11px] uppercase">
                      {tierName(tier)}
                    </text>
                  )}
                </g>
              );
            })}

            {scale.tiers.map(({ tier }) => (
              <path
                key={`a${tier}`}
                d={area}
                fill={ink(tier)}
                fillOpacity={0.07}
                clipPath={`url(#${id}-t${tier})`}
              />
            ))}
            {scale.tiers.map(({ tier }) => (
              <path
                key={tier}
                d={d}
                fill="none"
                stroke={ink(tier)}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                clipPath={`url(#${id}-t${tier})`}
              />
            ))}
            <circle
              cx={x(points.length - 1)}
              cy={y(ords.at(-1) ?? 0)}
              r={4}
              fill={ink(lastTier)}
              stroke="var(--color-ink)"
              strokeWidth={2}
            />
            {endLabel && (
              <text
                x={x(points.length - 1) - 8}
                y={y(ords.at(-1) ?? 0) - 10}
                textAnchor="end"
                className="fill-ivory font-mono text-[11px] tabular-nums"
              >
                {endLabel}
              </text>
            )}

            {activePoint && active !== null && (
              <g>
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1={PAD.top}
                  y2={bottom}
                  stroke="var(--color-muted)"
                  strokeDasharray="2 3"
                />
                <circle
                  cx={x(active)}
                  cy={y(ords[active] ?? 0)}
                  r={5}
                  fill={ink(Math.floor(activePoint.badge / 10))}
                  stroke="var(--color-ink)"
                  strokeWidth={2}
                />
              </g>
            )}

            <text x={PAD.left} y={H - 4} className="fill-muted font-mono text-[11px]">
              {dateLabel(first.t)}
            </text>
            <text
              x={width - PAD.right}
              y={H - 4}
              textAnchor="end"
              className="fill-muted font-mono text-[11px]"
            >
              {dateLabel(last.t)}
            </text>
          </svg>
        </div>
      )}
      {activePoint && active !== null && (
        <ChartTooltip x={x(active)} y={y(ords[active] ?? 0)} width={width}>
          {tooltip(activePoint)}
        </ChartTooltip>
      )}
    </div>
  );
}
