// Courbe de rang (docs/07 §2, docs/08 §4) : rang affiché à chaque match classé
// sur l'axe ordinal des badges, match après match. Trait lissé sans dépassement (interpolation
// monotone), coloré par le palier traversé ; chaque début de palier est une
// ligne pointillée à sa couleur, repérée par son emblème.
import { useId } from 'react';
import { fromOrdinal, toOrdinal } from '../../meta/badges';
import type { RankPoint } from '../../overview/rank';
import { useWidth } from './useWidth';

const H = 196;
const PAD = { top: 14, right: 10, bottom: 24, left: 44 };
const STEPS = 6; // sous-rangs par palier
const MAX_TIER = 11;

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
  tierName,
  emblem,
  color,
  label,
  dateLabel,
}: {
  points: readonly RankPoint[];
  tierName: (tier: number) => string;
  emblem: (tier: number) => string | undefined;
  /** Couleur lisible du palier (déjà contrastée), ivoire à défaut. */
  color: (tier: number) => string | undefined;
  label: string;
  dateLabel: (t: number) => string;
}) {
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const ords = points.map((p) => toOrdinal(p.badge));
  // Domaine arrondi aux paliers entiers : les lignes de palier encadrent la courbe.
  const lo = Math.floor(Math.min(...ords) / STEPS) * STEPS;
  const hi = Math.ceil((Math.max(...ords) + 1) / STEPS) * STEPS;
  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = H - PAD.top - PAD.bottom;
  // Abscisse = numéro du match classé, comme un historique de parties : une
  // longue pause ne dessine pas de fausse pente entre deux matchs.
  const x = (i: number) => PAD.left + (i / Math.max(1, points.length - 1)) * innerW;
  // Un sous-rang o occupe [o − ½, o + ½] ; la limite d'un palier tombe entre deux sous-rangs.
  const y = (o: number) => PAD.top + innerH - ((o - lo + 0.5) / (hi - lo)) * innerH;
  const boundary = (o: number) => y(o - 0.5);

  const d = monotonePath(
    points.map((_, i) => x(i)),
    ords.map(y),
  );

  const tiers: number[] = [];
  for (let o = lo; o < hi; o += STEPS) tiers.push(Math.floor(fromOrdinal(o) / 10));
  const nextTier = Math.floor(fromOrdinal(hi) / 10);
  const lines = [...tiers, ...(nextTier <= MAX_TIER ? [nextTier] : [])];
  const ink = (tier: number) => color(tier) ?? 'var(--color-ivory)';
  const lastTier = Math.floor(last.badge / 10);

  return (
    <div ref={ref} className="min-w-0">
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={label} className="block">
          <defs>
            {tiers.map((tier, i) => (
              <clipPath key={tier} id={`${id}-t${tier}`}>
                <rect
                  x={0}
                  width={width}
                  y={boundary(lo + (i + 1) * STEPS)}
                  height={boundary(lo + i * STEPS) - boundary(lo + (i + 1) * STEPS)}
                />
              </clipPath>
            ))}
          </defs>

          {/* Divisions (sous-rangs) : pointillés fins et neutres. */}
          {Array.from({ length: hi - lo }, (_, k) => lo + k)
            .filter((o) => o % STEPS !== 0)
            .map((o) => (
              <line
                key={o}
                x1={PAD.left}
                x2={width - PAD.right}
                y1={boundary(o)}
                y2={boundary(o)}
                stroke="var(--color-border)"
                strokeDasharray="2 5"
              />
            ))}

          {/* Débuts de palier : pointillés à la couleur du palier, emblème en axe. */}
          {lines.map((tier, i) => {
            const by = boundary(lo + i * STEPS);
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

          {tiers.map((tier) => (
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
      )}
    </div>
  );
}
