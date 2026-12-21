// Déroulé d'un match (docs/13 §3) : l'écart d'âmes entre les équipes, les objectifs
// pris de chaque côté, et mes âmes face à la moyenne des deux équipes.
import { useMemo, useState } from 'react';
import { economy } from '../analysis/debrief';
import type { MatchRow } from '../matches/data';
import { type ObjectiveKind, objectiveKind, type Timeline } from '../timeline/timeline';
import { useApp } from './AppContext';
import { clock, compact, num, signed } from './format';
import { ChartTooltip, chartKey } from './ui/ChartTooltip';
import { Section } from './ui/Page';
import { useWidth } from './ui/useWidth';

interface Taken {
  at: number;
  us: boolean;
  label: string;
  kind: ObjectiveKind | 'midboss';
}

const LEFT = 52;
const RIGHT = 12;

/** Pas « rond » pour 3 à 6 graduations. */
function step(range: number): number {
  const raw = range / 4;
  const power = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
  return ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

export function MatchEconomy({ row, timeline }: { row: MatchRow; timeline: Timeline }) {
  const { t } = useApp();
  const d = t.debrief;
  const eco = useMemo(() => economy(timeline, row.team), [timeline, row.team]);
  const taken = useMemo<Taken[]>(
    () =>
      [
        ...timeline.objectives.flatMap(([team, id, at]): Taken[] => {
          const kind = objectiveKind(id);
          // `team` est l'équipe qui perd l'objectif.
          return kind ? [{ at, us: team !== row.team, kind, label: d.objective[kind] }] : [];
        }),
        ...timeline.midBoss.map(
          ([, claimed, at]): Taken => ({
            at,
            us: claimed === row.team,
            kind: 'midboss',
            label: d.midboss,
          }),
        ),
      ].sort((a, b) => a.at - b.at),
    [timeline, row.team, d],
  );
  const slot = mySlot(row, timeline);
  const souls = useMemo(() => {
    const mean = (mine: boolean) => {
      const players = timeline.players.filter(
        (p) => (p.team === row.team) === mine && p.slot !== slot,
      );
      return timeline.t.map(
        (_, i) => players.reduce((a, p) => a + (p.nw[i] ?? 0), 0) / Math.max(1, players.length),
      );
    };
    const me = timeline.players.find((p) => p.slot === slot);
    return me ? { me: me.nw, allies: mean(true), enemies: mean(false) } : null;
  }, [timeline, row.team, slot]);
  return (
    <div className="space-y-10 pt-6">
      <Section id="lead-title" title={d.timeline} hint={d.timelineHint}>
        <LeadChart points={eco.points} taken={taken} />
      </Section>
      <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">
        <Section id="moments-title" title={d.moments}>
          <Moments eco={eco} />
        </Section>
        <Section id="objectives-title" title={d.objectives}>
          <Objectives taken={taken} />
        </Section>
      </div>
      {souls && (
        <Section id="souls-title" title={d.souls} hint={d.soulsHint}>
          <SoulsChart at={timeline.t} {...souls} />
        </Section>
      )}
    </div>
  );
}

/** Ma place dans le déroulé : mon équipe et mes âmes finales, sans dépendre du compte. */
export function mySlot(row: MatchRow, timeline: Timeline): number | null {
  const mine = timeline.players.filter((p) => p.team === row.team);
  const gap = (p: (typeof mine)[number]) =>
    Math.abs((p.nw.at(-1) ?? 0) - row.netWorth) +
    1e6 * (Math.abs((p.k.at(-1) ?? 0) - row.kills) + Math.abs((p.d.at(-1) ?? 0) - row.deaths));
  return mine.length ? mine.reduce((a, b) => (gap(b) < gap(a) ? b : a)).slot : null;
}

/** Les faits marquants du score d'âmes, en phrases. */
export function Moments({ eco }: { eco: ReturnType<typeof economy> }) {
  const { t } = useApp();
  const d = t.debrief;
  const lines = [
    eco.peak.lead > 0 && d.peak(num(Math.round(eco.peak.lead)), clock(eco.peak.t)),
    eco.trough.lead < 0 && d.trough(num(Math.round(-eco.trough.lead)), clock(eco.trough.t)),
    eco.swing && d.swing(clock(eco.swing.from), clock(eco.swing.to), signed(eco.swing.change)),
    eco.lastFlip === null ? d.neverFlip : d.lastFlip(clock(eco.lastFlip)),
  ].filter((x) => typeof x === 'string');
  return (
    <ul>
      {lines.map((line) => (
        <li key={line} className="border-b border-border py-2.5">
          {line}
        </li>
      ))}
    </ul>
  );
}

function Objectives({ taken }: { taken: Taken[] }) {
  const { t } = useApp();
  const d = t.debrief;
  const kinds = ['guardian', 'walker', 'base_guardian', 'shrine', 'patron', 'midboss'] as const;
  const rows = kinds.flatMap((kind) => {
    const list = taken.filter((x) => x.kind === kind);
    if (list.length === 0) return [];
    const times = (us: boolean) =>
      list
        .filter((x) => x.us === us)
        .map((x) => clock(x.at))
        .join(', ') || '–';
    return [{ kind, label: list[0]?.label, us: times(true), them: times(false) }];
  });
  if (rows.length === 0) return <p className="py-3 text-muted">{d.noObjectives}</p>;
  const th = 'h-9 pr-4 text-left font-normal text-muted';
  return (
    <table className="w-full table-fixed border-collapse">
      <thead>
        <tr>
          <th scope="col" className={th}>
            {d.objectiveCol}
          </th>
          <th scope="col" className={th}>
            {t.matches.myTeam}
          </th>
          <th scope="col" className={`${th} pr-0`}>
            {t.matches.enemyTeam}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.kind} className="border-t border-border align-top">
            <th scope="row" className="py-2.5 pr-4 text-left font-medium">
              {r.label}
            </th>
            <td className="py-2.5 pr-4">{r.us}</td>
            <td className="py-2.5 text-muted">{r.them}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Écart d'âmes : au-dessus de zéro, mon équipe est devant. Repères : objectifs pris. */
export function LeadChart({
  points,
  taken = [],
  height = 240,
}: {
  points: { t: number; lead: number }[];
  taken?: Taken[];
  height?: number;
}) {
  const { t } = useApp();
  const d = t.debrief;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const end = points.at(-1)?.t ?? 1;
  const max = Math.max(1000, ...points.map((p) => p.lead));
  const min = Math.min(-1000, ...points.map((p) => p.lead));
  const by = step(max - min);
  const [top, bottom] = [Math.ceil(max / by) * by, Math.floor(min / by) * by];
  const PAD = taken.length ? 22 : 10;
  const x = (s: number) => LEFT + (s / end) * Math.max(0, width - LEFT - RIGHT);
  const y = (v: number) => PAD + ((top - v) / (top - bottom)) * (height - 2 * PAD - 18);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)},${y(p.lead)}`).join('');
  const area = `${line}L${x(end)},${y(0)}L${x(0)},${y(0)}Z`;
  const ticks = Array.from(
    { length: Math.round((top - bottom) / by) + 1 },
    (_, i) => bottom + i * by,
  );
  const now = active === null ? null : points[active];
  const label = d.timelineLabel(
    signed(Math.round(Math.max(...points.map((p) => p.lead)))),
    signed(Math.round(Math.min(...points.map((p) => p.lead)))),
  );
  const near = now ? taken.filter((o) => Math.abs(o.at - now.t) <= end / points.length / 2) : [];
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(end)}
      aria-valuenow={Math.round((now ?? points.at(-1))?.t ?? 0)}
      aria-valuetext={now ? `${clock(now.t)} : ${signed(Math.round(now.lead))}` : label}
      className="relative mt-3"
      style={{ height }}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const at = ((e.clientX - box.left - LEFT) / Math.max(1, width - LEFT - RIGHT)) * end;
        setActive(
          points.reduce(
            (b, p, i) => (Math.abs(p.t - at) < Math.abs((points[b]?.t ?? 0) - at) ? i : b),
            0,
          ),
        );
      }}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={(e) => {
        const next = chartKey(e.key, active, points.length);
        if (next === null) return;
        e.preventDefault();
        setActive(next);
      }}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true" className="block">
          <clipPath id="lead-up">
            <rect x="0" y="0" width={width} height={y(0)} />
          </clipPath>
          <clipPath id="lead-down">
            <rect x="0" y={y(0)} width={width} height={height} />
          </clipPath>
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={LEFT}
                x2={width - RIGHT}
                y1={y(v)}
                y2={y(v)}
                stroke={v === 0 ? 'var(--color-border-strong)' : 'var(--color-border)'}
              />
              <text x={LEFT - 10} y={y(v) + 4} textAnchor="end" className="fill-muted text-xs">
                {v === 0 ? '0' : `${v > 0 ? '+' : '−'}${compact(Math.abs(v))}`}
              </text>
            </g>
          ))}
          <Minutes end={end} x={x} y={height - 4} />
          <path d={area} fill="var(--color-jade)" fillOpacity={0.16} clipPath="url(#lead-up)" />
          <path d={area} fill="var(--color-rose)" fillOpacity={0.16} clipPath="url(#lead-down)" />
          {taken.map((o, i) => (
            <g
              // biome-ignore lint/suspicious/noArrayIndexKey: liste fixe d'un match terminé.
              key={i}
              stroke={o.us ? 'var(--color-jade)' : 'var(--color-rose)'}
            >
              <line
                x1={x(o.at)}
                x2={x(o.at)}
                y1={o.us ? 6 : height - 20 - 14}
                y2={o.us ? 18 : height - 20 - 2}
                strokeWidth={o.kind === 'guardian' || o.kind === 'base_guardian' ? 1.5 : 3.5}
              />
            </g>
          ))}
          <path
            d={line}
            fill="none"
            stroke="var(--color-ivory)"
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
          {now && (
            <>
              <line
                x1={x(now.t)}
                x2={x(now.t)}
                y1={0}
                y2={height - 18}
                stroke="var(--color-muted)"
              />
              <circle cx={x(now.t)} cy={y(now.lead)} r={4} fill="var(--color-ivory)" />
            </>
          )}
        </svg>
      )}
      {now && (
        <ChartTooltip x={x(now.t)} y={y(now.lead)} width={width}>
          <p className="flex justify-between gap-3">
            <span className="text-muted">{clock(now.t)}</span>
            <span className="font-medium">{signed(Math.round(now.lead))}</span>
          </p>
          {now.lead !== 0 && <p className="text-muted">{now.lead > 0 ? d.ahead : d.behind}</p>}
          {near.map((o) => (
            <p key={`${o.at}${o.label}`} className="mt-1">
              {o.label}, {o.us ? d.byUs : d.byThem}
            </p>
          ))}
        </ChartTooltip>
      )}
    </div>
  );
}

function Minutes({ end, x, y }: { end: number; x: (s: number) => number; y: number }) {
  const every = end > 45 * 60 ? 10 : 5;
  return Array.from({ length: Math.floor(end / 60 / every) + 1 }, (_, i) => i * every).map((m) => (
    <text key={m} x={x(m * 60)} y={y} textAnchor="middle" className="fill-muted text-xs">
      {`${m}:00`}
    </text>
  ));
}

const DASH = { me: undefined, allies: undefined, enemies: '4 4' } as const;
const STROKE = {
  me: 'var(--color-ivory)',
  allies: 'var(--color-muted)',
  enemies: 'var(--color-muted)',
} as const;
const SERIES = ['allies', 'enemies', 'me'] as const;

function SoulsChart({
  at,
  ...series
}: {
  at: number[];
  me: number[];
  allies: number[];
  enemies: number[];
}) {
  const { t } = useApp();
  const d = t.debrief;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const H = 200;
  const end = at.at(-1) ?? 1;
  const max = Math.max(...SERIES.flatMap((k) => series[k]), 1);
  const by = step(max);
  const top = Math.ceil(max / by) * by;
  const x = (s: number) => LEFT + (s / end) * Math.max(0, width - LEFT - RIGHT);
  const y = (v: number) => 10 + (1 - v / top) * (H - 38);
  const i = active ?? at.length - 1;
  const value = (k: (typeof SERIES)[number]) => num(Math.round(series[k][i] ?? 0));
  const read = `${clock(at[i] ?? 0)} : ${d.series.me} ${value('me')}, ${d.series.allies} ${value('allies')}, ${d.series.enemies} ${value('enemies')}`;
  return (
    <>
      <ul className="flex flex-wrap gap-x-6 gap-y-1 pt-3 text-[13px]">
        {(['me', 'allies', 'enemies'] as const).map((k) => (
          <li key={k} className="flex items-center gap-2">
            <svg width="18" height="2" aria-hidden="true">
              <line
                x2="18"
                y1="1"
                y2="1"
                stroke={STROKE[k]}
                strokeWidth="2"
                strokeDasharray={DASH[k]}
              />
            </svg>
            <span className={k === 'me' ? 'font-medium' : 'text-muted'}>
              {d.series[k]} {value(k)}
            </span>
          </li>
        ))}
        <li className="text-muted">{clock(at[i] ?? 0)}</li>
      </ul>
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={d.souls}
        aria-valuemin={0}
        aria-valuemax={Math.round(end)}
        aria-valuenow={Math.round(at[i] ?? 0)}
        aria-valuetext={read}
        className="mt-2"
        style={{ height: H }}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const s = ((e.clientX - box.left - LEFT) / Math.max(1, width - LEFT - RIGHT)) * end;
          setActive(
            at.reduce((b, v, k) => (Math.abs(v - s) < Math.abs((at[b] ?? 0) - s) ? k : b), 0),
          );
        }}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const next = chartKey(e.key, active, at.length);
          if (next === null) return;
          e.preventDefault();
          setActive(next);
        }}
      >
        {width > 0 && (
          <svg width={width} height={H} aria-hidden="true" className="block">
            {Array.from({ length: Math.round(top / by) + 1 }, (_, k) => k * by).map((v) => (
              <g key={v}>
                <line
                  x1={LEFT}
                  x2={width - RIGHT}
                  y1={y(v)}
                  y2={y(v)}
                  stroke="var(--color-border)"
                />
                <text x={LEFT - 10} y={y(v) + 4} textAnchor="end" className="fill-muted text-xs">
                  {compact(v)}
                </text>
              </g>
            ))}
            <Minutes end={end} x={x} y={H - 4} />
            {SERIES.map((k) => (
              <path
                key={k}
                d={`M${x(0)},${y(0)}${series[k].map((v, j) => `L${x(at[j] ?? 0)},${y(v)}`).join('')}`}
                fill="none"
                stroke={STROKE[k]}
                strokeWidth={k === 'me' ? 2.25 : 1.5}
                strokeDasharray={DASH[k]}
                strokeLinejoin="round"
              />
            ))}
            {active !== null && (
              <line
                x1={x(at[i] ?? 0)}
                x2={x(at[i] ?? 0)}
                y1={0}
                y2={H - 26}
                stroke="var(--color-muted)"
              />
            )}
          </svg>
        )}
      </div>
    </>
  );
}
