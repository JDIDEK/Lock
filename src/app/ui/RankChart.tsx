// Courbe de rang (docs/07 §2) : rang affiché à chaque match classé, en escalier,
// sur l'axe ordinal des badges. Un fait, sans estimation : aucune couleur.
import { useLayoutEffect, useRef, useState } from 'react';
import { fromOrdinal, toOrdinal } from '../../meta/badges';
import type { RankPoint } from '../../overview/rank';

const H = 132;
const PAD = { top: 10, right: 12, bottom: 22, left: 88 };

/** Largeur réelle du conteneur, pour un SVG net à toute taille. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function RankChart({
  points,
  tierName,
  emblem,
  label,
  dateLabel,
}: {
  points: readonly RankPoint[];
  tierName: (tier: number) => string;
  emblem: (tier: number) => string | undefined;
  label: string;
  dateLabel: (t: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const ords = points.map((p) => toOrdinal(p.badge));
  // Domaine arrondi aux paliers entiers : les lignes de palier encadrent la courbe.
  const lo = Math.floor(Math.min(...ords) / 6) * 6;
  const hi = Math.ceil((Math.max(...ords) + 1) / 6) * 6;
  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = H - PAD.top - PAD.bottom;
  const span = Math.max(1, last.t - first.t);
  const x = (t: number) => PAD.left + ((t - first.t) / span) * innerW;
  const y = (o: number) => PAD.top + innerH - ((o - lo + 0.5) / (hi - lo)) * innerH;

  let d = '';
  points.forEach((p, i) => {
    const px = x(p.t);
    const py = y(ords[i] ?? 0);
    d += i === 0 ? `M${px},${py}` : `H${px}V${py}`;
  });

  const tiers: number[] = [];
  for (let o = lo; o < hi; o += 6) tiers.push(Math.floor(fromOrdinal(o) / 10));

  return (
    <div ref={ref} className="min-w-0">
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={label} className="block">
          {tiers.map((tier, i) => {
            const top = y(lo + (i + 1) * 6 - 0.5);
            const bottom = y(lo + i * 6 - 0.5);
            const src = emblem(tier);
            return (
              <g key={tier}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={bottom}
                  y2={bottom}
                  stroke="var(--color-border)"
                />
                {src && (
                  <image href={src} x={0} y={(top + bottom) / 2 - 9} width={18} height={18} />
                )}
                <text
                  x={24}
                  y={(top + bottom) / 2 + 4}
                  className="fill-muted font-mono text-[11px] uppercase"
                >
                  {tierName(tier)}
                </text>
              </g>
            );
          })}
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={PAD.top}
            y2={PAD.top}
            stroke="var(--color-border)"
          />
          <path
            d={d}
            fill="none"
            stroke="var(--color-ivory)"
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <circle cx={x(last.t)} cy={y(ords.at(-1) ?? 0)} r={3.5} fill="var(--color-ivory)" />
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
