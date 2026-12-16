// Radar des repères (docs/08 §4) : chaque axe est un percentile 0–100 face aux
// joueurs du même héros, du même palier et du même mois. Le cercle pointillé à 50
// est la médiane de ces joueurs, par construction. La bande claire est
// l'intervalle à 95 % ; seuls les sommets « Signal » prennent une couleur.
import type { MetricSummary } from '../benchmarks/compute';
import type { Metric } from '../benchmarks/metrics';
import type { Dictionary } from '../i18n/fr';

/** Thèmes du tableau et du radar, dans l'ordre des axes. */
export const THEMES: readonly {
  key: 'economy' | 'combat' | 'survival' | 'precision' | 'objectives';
  metrics: readonly Metric[];
}[] = [
  { key: 'economy', metrics: ['net_worth_per_min', 'last_hits'] },
  { key: 'combat', metrics: ['player_damage_per_min', 'kills', 'assists', 'kda'] },
  { key: 'survival', metrics: ['deaths'] },
  { key: 'precision', metrics: ['accuracy', 'crit_shot_rate'] },
  { key: 'objectives', metrics: ['boss_damage_per_min'] },
];

/** Ordre fixe et thématique : économie, combat, survie, précision, objectifs. */
export const RADAR_ORDER: readonly Metric[] = THEMES.flatMap((g) => g.metrics);

const R = 150;
const W = 2 * R + 260; // place des libellés à gauche et à droite
const H = 2 * R + 92;
const CX = W / 2;
const C = H / 2;
const RINGS = [25, 50, 75, 100];

const point = (k: number, n: number, pct: number) => {
  const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
  const r = (pct / 100) * R;
  return [CX + r * Math.cos(a), C + r * Math.sin(a)] as const;
};

const polygon = (values: readonly number[]) =>
  `${values.map((v, k) => point(k, values.length, v).join(',')).join('L')}Z`;

export function BenchRadar({
  t,
  rows,
  active,
  onActive,
  onSelect,
  tooltip,
}: {
  t: Dictionary;
  rows: MetricSummary[];
  /** Statistique survolée, ici ou dans le tableau. */
  active: Metric | null;
  onActive: (m: Metric | null) => void;
  onSelect: (m: Metric) => void;
  tooltip: (row: MetricSummary) => React.ReactNode;
}) {
  const byMetric = new Map(rows.map((r) => [r.metric, r]));
  const axes = RADAR_ORDER.flatMap((m) => {
    const r = byMetric.get(m);
    return r ? [r] : [];
  });
  const n = axes.length;
  if (n < 3) return null;

  const median = axes.map((a) => a.pct.median);
  const activeIndex = axes.findIndex((a) => a.metric === active);
  const activeRow = axes[activeIndex];
  const band = `M${polygon(axes.map((a) => a.pct.high))}M${polygon(axes.map((a) => a.pct.low))}`;

  return (
    <figure className="relative m-0">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        style={{ maxWidth: '100%', height: 'auto' }}
        role="img"
        aria-label={t.bench.radarLabel(n)}
        className="block max-w-full"
      >
        {RINGS.map((ring) => (
          <path
            key={ring}
            d={`M${polygon(axes.map(() => ring))}`}
            fill="none"
            stroke={ring === 50 ? 'var(--color-muted)' : 'var(--color-border)'}
            strokeDasharray={ring === 50 ? '5 5' : undefined}
            strokeWidth={ring === 50 ? 1.25 : 1}
          />
        ))}
        {axes.map((a, k) => {
          const [x, y] = point(k, n, 100);
          return <line key={a.metric} x1={CX} y1={C} x2={x} y2={y} stroke="var(--color-border)" />;
        })}
        {[25, 50, 75].map((ring) => {
          const [x, y] = point(0, n, ring);
          return (
            <text key={ring} x={x + 4} y={y + 3} className="fill-faint font-mono text-[10px]">
              {ring}
            </text>
          );
        })}

        <path d={band} fill="var(--color-ivory)" fillOpacity={0.07} fillRule="evenodd" />
        <path
          d={`M${polygon(median)}`}
          fill="var(--color-ivory)"
          fillOpacity={0.14}
          stroke="var(--color-ivory)"
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {axes.map((a, k) => {
          const [x, y] = point(k, n, a.pct.median);
          const tone = !a.signal
            ? 'var(--color-ivory)'
            : a.pct.median > 50
              ? 'var(--color-jade)'
              : 'var(--color-rose)';
          return (
            <circle
              key={a.metric}
              cx={x}
              cy={y}
              r={a.metric === active ? 6 : a.signal ? 5 : 3}
              fill={tone}
              stroke="var(--color-ink)"
              strokeWidth={2}
            />
          );
        })}

        {axes.map((a, k) => {
          const [x, y] = point(k, n, 100);
          const dx = x - CX;
          const anchor = Math.abs(dx) < 8 ? 'middle' : dx > 0 ? 'start' : 'end';
          const lx = x + Math.sign(dx) * (Math.abs(dx) < 8 ? 0 : 10);
          const ly = y + (y < C - 8 ? -16 : y > C + 8 ? 18 : 0);
          return (
            <text key={a.metric} x={lx} y={ly} textAnchor={anchor} className="text-[12px]">
              <tspan className={a.metric === active ? 'fill-ivory' : 'fill-muted'}>
                {t.bench.metricShort[a.metric]}
              </tspan>
              <tspan x={lx} dy={14} className="fill-ivory font-medium tabular-nums">
                {Math.round(a.pct.median)}
              </tspan>
            </text>
          );
        })}

        {/* Zones de survol : un secteur par axe. Le tableau reste l'accès clavier. */}
        {axes.map((a, k) => {
          const [x1, y1] = point(k - 0.5, n, 112);
          const [x2, y2] = point(k + 0.5, n, 112);
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: survol décoratif, doublé par le tableau.
            <path
              key={`hit-${a.metric}`}
              d={`M${CX},${C}L${x1},${y1}L${x2},${y2}Z`}
              fill="transparent"
              className="cursor-pointer"
              onPointerEnter={() => onActive(a.metric)}
              onPointerLeave={() => onActive(null)}
              onClick={() => onSelect(a.metric)}
            />
          );
        })}
      </svg>
      {activeRow && activeIndex >= 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-10 w-56 rounded-lg border border-border bg-elevated px-3 py-2 text-xs shadow-[0_8px_24px_rgb(0_0_0/0.45)]"
          style={{
            left: `${(Math.min(W - 230, Math.max(0, point(activeIndex, n, activeRow.pct.median)[0] + 12)) / W) * 100}%`,
            top: `${(Math.max(0, point(activeIndex, n, activeRow.pct.median)[1] - 20) / H) * 100}%`,
          }}
        >
          {tooltip(activeRow)}
        </div>
      )}
      <figcaption className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-2">
          <svg width="18" height="10" aria-hidden="true">
            <rect width="18" height="10" rx="2" fill="var(--color-ivory)" fillOpacity={0.3} />
          </svg>
          {t.bench.radarYou}
        </span>
        <span className="inline-flex items-center gap-2">
          <svg width="18" height="10" aria-hidden="true">
            <line x1="0" x2="18" y1="5" y2="5" stroke="var(--color-muted)" strokeDasharray="4 3" />
          </svg>
          {t.bench.radarMedian}
        </span>
        <span className="inline-flex items-center gap-2">
          <svg width="18" height="10" aria-hidden="true">
            <rect width="18" height="10" rx="2" fill="var(--color-ivory)" fillOpacity={0.1} />
          </svg>
          {t.bench.radarBand}
        </span>
      </figcaption>
    </figure>
  );
}
