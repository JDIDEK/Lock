// Progression (docs/13 §3) : une période contre celle d'avant. Les résultats de
// l'équipe et le jeu individuel restent séparés ; un écart n'est appelé progrès que
// s'il résiste au test, et « stable » se mérite aussi.
import { useMemo, useState } from 'react';
import {
  atypicalMatches,
  type Comparison,
  compareDimensions,
  compareResults,
  compareSpread,
  type DimensionTrend,
  rollingDimension,
  type ScoredMatch,
  splitWindows,
  spread,
} from '../analysis/progression';
import { DIMENSIONS, type Dimension } from '../benchmarks/metrics';
import type { MatchRow } from '../matches/data';
import { fromOrdinal, toOrdinal } from '../meta/badges';
import { badgeLabel } from '../meta/heroes';
import { lastBigPatch } from '../meta/patches';
import { isDecided } from '../overview/heroes';
import { useApp } from './AppContext';
import { date, num, pct, signed } from './format';
import { readStored, writeStored } from './stored';
import { ChartTooltip, chartKey } from './ui/ChartTooltip';
import { HeroPortrait } from './ui/HeroPortrait';
import { Outcome } from './ui/MatchMarks';
import { LinkButton, Method, PageHeader, Section } from './ui/Page';
import { Rail } from './ui/Rail';
import { Segmented } from './ui/Segmented';
import { Notice, Pending } from './ui/States';
import { toneOf, VerdictText } from './ui/TrendRow';
import { useWidth } from './ui/useWidth';
import { type Bench, useBench } from './useBench';

const KEYS = ['last10', 'last30', 'days7', 'days30', 'days90', 'patch'] as const;
type Key = (typeof KEYS)[number];
const STORED = 'lockiq:comparison';
const isKey = (v: unknown): v is Key => KEYS.includes(v as Key);

function comparisonOf(key: Key, patchAt: number | null): Comparison | null {
  switch (key) {
    case 'last10':
      return { kind: 'last', n: 10 };
    case 'last30':
      return { kind: 'last', n: 30 };
    case 'days7':
      return { kind: 'days', days: 7 };
    case 'days30':
      return { kind: 'days', days: 30 };
    case 'days90':
      return { kind: 'days', days: 90 };
    case 'patch':
      return patchAt === null ? null : { kind: 'patch', at: patchAt };
  }
}

export default function ProgressView() {
  const { t, matches, patches, now } = useApp();
  const patchAt = useMemo(() => lastBigPatch(patches, now), [patches, now]);
  const [stored, setKey] = useState<Key>(() => readStored(STORED, isKey, 'last30'));
  const key = stored === 'patch' && patchAt === null ? 'last30' : stored;
  // 90 jours contre 90 : seul cas qui demande six mois de références.
  const bench = useBench(key === 'days90');
  const comparison = comparisonOf(key, patchAt) ?? { kind: 'last', n: 30 };
  return (
    <>
      <PageHeader
        title={t.nav.progress}
        subtitle={t.progress.caption[key]}
        actions={
          <Segmented
            label={t.progress.compare}
            hideLabel
            value={key}
            options={KEYS.filter((k) => k !== 'patch' || patchAt !== null).map((k) => ({
              value: k,
              label: t.progress.options[k],
            }))}
            onChange={(k) => {
              writeStored(STORED, k);
              setKey(k);
            }}
          />
        }
      />
      {matches.status !== 'ready' ? (
        <Pending t={t} resource={matches} rows={6} />
      ) : (
        <div className="space-y-12">
          <Results rows={matches.value} comparison={comparison} />
          {bench.status === 'ready' ? (
            <Play bench={bench.value} comparison={comparison} />
          ) : (
            <Section id="play-title" title={t.progress.play} hint={t.progress.playBody}>
              <Pending t={t} resource={bench} rows={5} />
            </Section>
          )}
          <Method title={t.meta.methodTitle}>
            <p>{t.progress.method}</p>
          </Method>
        </div>
      )}
    </>
  );
}

/** Badge moyen d'une liste de matchs, en rang lisible. */
function meanBadge(rows: readonly MatchRow[]): number | null {
  const xs = rows.flatMap((r) => (r.averageBadge ? [toOrdinal(r.averageBadge)] : []));
  return xs.length ? fromOrdinal(Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)) : null;
}

function Results({ rows, comparison }: { rows: MatchRow[]; comparison: Comparison }) {
  const { t, assets, now, open } = useApp();
  const p = t.progress;
  const { before, after } = useMemo(() => {
    const asc = rows
      .filter(isDecided)
      .reverse()
      .map((r) => ({ ...r, t: r.startTime }));
    return splitWindows(asc, comparison, now);
  }, [rows, comparison, now]);
  const change = compareResults(before, after);
  const levels = [meanBadge(before), meanBadge(after)];
  if (!change.diff)
    return (
      <Section id="results-title" title={p.results} hint={p.resultsBody}>
        <Notice title={p.few} />
      </Section>
    );
  const settled = change.diff.low > 0 || change.diff.high < 0;
  const name = (b: number | null) => (b === null ? '–' : badgeLabel(b, assets.ranks));
  return (
    <Section id="results-title" title={p.results} hint={p.resultsBody}>
      <dl className="grid gap-x-14 gap-y-6 pt-5 md:grid-cols-2">
        <div>
          <dt className="text-muted">{p.winRate}</dt>
          <dd className="mt-1 text-[30px] leading-9 font-semibold tracking-[-0.045em]">
            {p.fromTo(
              pct(change.winsBefore / change.nBefore),
              pct(change.winsAfter / change.nAfter),
            )}
          </dd>
          <dd className="mt-1 text-muted">
            {p.diff(signed(change.diff.diff), signed(change.diff.low), signed(change.diff.high))}.{' '}
            {settled ? p.real : p.noise}
          </dd>
          <dd className="mt-1 flex gap-4 text-[13px] text-muted">
            {p.n(num(change.nBefore), num(change.nAfter))}
            <LinkButton
              onClick={() =>
                open.matches({ ids: after.map((r) => r.matchId).reverse(), label: p.regularAfter })
              }
            >
              {t.coach.seeAll}
            </LinkButton>
          </dd>
        </div>
        <div>
          <dt className="text-muted">{p.level}</dt>
          <dd className="mt-1 text-[22px] leading-9 font-semibold tracking-[-0.035em]">
            {levels[0] === levels[1]
              ? name(levels[1] ?? null)
              : p.fromTo(name(levels[0] ?? null), name(levels[1] ?? null))}
          </dd>
          <dd className="mt-1 text-muted">{p.levelBody}</dd>
        </div>
      </dl>
    </Section>
  );
}

function Play({ bench, comparison }: { bench: Bench; comparison: Comparison }) {
  const { t, now } = useApp();
  const p = t.progress;
  const { before, after } = useMemo(
    () => splitWindows(bench.scored, comparison, now),
    [bench, comparison, now],
  );
  const trends = useMemo(() => compareDimensions(before, after), [before, after]);
  const shown = useMemo(() => [...before, ...after], [before, after]);
  return (
    <>
      <Section id="play-title" title={p.play} hint={p.playBody}>
        <ul>
          {trends.map((trend) => (
            <DimensionRow key={trend.dimension} trend={trend} />
          ))}
        </ul>
        <p className="pt-3 text-[13px] text-muted">
          {t.rail.legend} {t.rail.legendBefore}
        </p>
        {bench.failed.length > 0 && (
          <p className="pt-1 text-[13px] text-copper">
            {t.states.partial(num(bench.failed.length))}
          </p>
        )}
      </Section>
      <div className="grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <OverTime rows={bench.scored} split={after[0]?.t ?? null} />
        <div className="space-y-12">
          <Regularity before={before} after={after} />
          <Unusual rows={shown} all={bench.scored} />
        </div>
      </div>
    </>
  );
}

function DimensionRow({ trend }: { trend: DimensionTrend }) {
  const { t } = useApp();
  const p = t.progress;
  const e = trend.estimate;
  return (
    <li className="grid grid-cols-[13rem_minmax(0,1fr)_17rem] items-center gap-x-8 border-b border-border py-4">
      <div>
        <p className="text-[15px] font-medium">{t.dims[trend.dimension]}</p>
        <p className="text-[13px] text-muted">{t.dimsOf[trend.dimension]}</p>
      </div>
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
      <div className="text-right">
        <p>
          <VerdictText verdict={trend.verdict} />
        </p>
        {e && trend.verdict !== 'insufficient' ? (
          <>
            <p className="text-[13px] text-muted">
              {p.diff(signed(e.diff), signed(e.low), signed(e.high))}
            </p>
            {trend.heroMix !== null && Math.abs(trend.heroMix) >= 2 && (
              <p className="text-[13px] text-muted">
                {/* Les deux parts affichées font toujours le total affiché. */}
                {p.mix(
                  signed(Math.round(e.diff) - Math.round(trend.heroMix)),
                  signed(trend.heroMix),
                )}
              </p>
            )}
          </>
        ) : (
          <p className="text-[13px] text-muted">{p.n(num(trend.nBefore), num(trend.nAfter))}</p>
        )}
      </div>
    </li>
  );
}

function Regularity({ before, after }: { before: ScoredMatch[]; after: ScoredMatch[] }) {
  const { t } = useApp();
  const p = t.progress;
  const [b, a] = [spread(before), spread(after)];
  const diff = compareSpread(before, after);
  // Plus la distance à la médiane est grande, moins le jeu est régulier.
  const verdict =
    !a || !b || !diff ? 'few' : diff.high < 0 ? 'tighter' : diff.low > 0 ? 'wider' : 'same';
  return (
    <Section id="regular-title" title={p.regular} hint={p.regularBody}>
      <dl className="pt-3">
        {(
          [
            [p.regularBefore, b],
            [p.regularAfter, a],
          ] as const
        ).map(([label, s]) => (
          <div key={label} className="grid h-9 grid-cols-[6rem_minmax(0,1fr)] items-center gap-4">
            <dt className="text-muted">{label}</dt>
            <dd>
              {s ? (
                <Rail t={t} value={s.median} low={s.q1} high={s.q3} band="half" />
              ) : (
                <span className="text-[13px] text-muted">{t.verdict.insufficient}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="pt-2">{p.regularVerdict[verdict]}</p>
    </Section>
  );
}

function Unusual({ rows, all }: { rows: ScoredMatch[]; all: ScoredMatch[] }) {
  const { t, assets, heroName, matches, open } = useApp();
  const p = t.progress;
  const from = rows[0]?.t ?? 0;
  const odd = useMemo(
    () =>
      atypicalMatches(all)
        .filter((o) => o.match.t >= from)
        .slice(0, 5),
    [all, from],
  );
  const byId = useMemo(
    () => new Map((matches.status === 'ready' ? matches.value : []).map((r) => [r.matchId, r])),
    [matches],
  );
  return (
    <Section id="odd-title" title={p.odd} hint={p.oddBody}>
      {all.length < 20 ? (
        <p className="py-4 text-muted">{p.oddFew}</p>
      ) : odd.length === 0 ? (
        <p className="py-4 text-muted">{p.oddNone}</p>
      ) : (
        <ul>
          {odd.map(({ match: m, z }) => {
            const row = byId.get(m.matchId);
            return (
              <li key={m.matchId} className="border-b border-border">
                <button
                  type="button"
                  onClick={() => open.match(m.matchId)}
                  className="group flex w-full items-center gap-3 rounded py-2.5 text-left"
                >
                  <HeroPortrait hero={assets.heroes.get(m.hero)} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium group-hover:underline">
                      {heroName(m.hero)}, {z > 0 ? p.above : p.below}
                    </span>
                    <span className="block text-[13px] text-muted">
                      {date(m.t)} · {row && <Outcome outcome={row.outcome} />}
                    </span>
                  </span>
                  <span className="text-right text-[13px] text-muted">
                    {t.coach.percentile}{' '}
                    <span className="text-ivory">{num(Math.round(m.overall ?? 0))}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const WINDOW = 10;
const ROW_H = 76;

/** Cinq petites courbes alignées : même axe du temps, même échelle, comparables d'un œil. */
function OverTime({ rows, split }: { rows: ScoredMatch[]; split: number | null }) {
  const { t, patches } = useApp();
  const p = t.progress;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<{ dim: Dimension; i: number } | null>(null);
  const complete = useMemo(() => rows.filter((r) => r.overall !== null), [rows]);
  const series = useMemo(
    () => new Map(DIMENSIONS.map((d) => [d, rollingDimension(complete, d, WINDOW)])),
    [complete],
  );
  const n = complete.length;
  if (n < WINDOW + 2)
    return (
      <Section id="time-title" title={p.time} hint={p.timeBody}>
        <p className="py-4 text-muted">{t.states.needMore(num(n), num(WINDOW + 2))}</p>
      </Section>
    );
  const left = 104;
  const w = Math.max(0, width - left - 8);
  const x = (i: number) => left + ((i - WINDOW + 1) / Math.max(1, n - WINDOW)) * w;
  const y = (v: number) => 8 + (1 - v / 100) * (ROW_H - 16);
  const splitAt = split === null ? -1 : complete.findIndex((r) => r.t >= split);
  const marks = patches.flatMap((at) => {
    const i = complete.findIndex((r) => r.t >= at);
    return i >= WINDOW ? [{ at, i }] : [];
  });
  return (
    <Section id="time-title" title={p.time} hint={p.timeBody}>
      <div ref={ref} className="relative pt-2">
        {width > 0 &&
          DIMENSIONS.map((d) => {
            const points = series.get(d) ?? [];
            const drawn = points.flatMap((q, i) =>
              q.value === null ? [] : [{ i, v: q.value, t: q.t, id: q.matchId }],
            );
            const [first, last] = [drawn[0], drawn.at(-1)];
            const now = active?.dim === d ? drawn[active.i] : undefined;
            const r = (v: number | undefined) => num(Math.round(v ?? 0));
            return (
              <div
                key={d}
                role="slider"
                tabIndex={0}
                aria-label={p.timeLabel(t.dims[d], r(first?.v), r(last?.v))}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round((now ?? last)?.v ?? 0)}
                aria-valuetext={now ? `${date(now.t, 'medium')}, ${r(now.v)}` : r(last?.v)}
                className="relative border-b border-border focus-visible:outline-offset-[-2px]"
                onPointerMove={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  const i = Math.round(
                    ((e.clientX - box.left - left) / Math.max(1, w)) * (drawn.length - 1),
                  );
                  setActive({ dim: d, i: Math.min(drawn.length - 1, Math.max(0, i)) });
                }}
                onPointerLeave={() => setActive(null)}
                onBlur={() => setActive(null)}
                onKeyDown={(e) => {
                  const next = chartKey(e.key, active?.dim === d ? active.i : null, drawn.length);
                  if (next === null) return;
                  e.preventDefault();
                  setActive({ dim: d, i: next });
                }}
              >
                <svg width={width} height={ROW_H} aria-hidden="true" className="block">
                  <text x={0} y={ROW_H / 2 - 2} className="fill-ivory text-sm font-medium">
                    {t.dims[d]}
                  </text>
                  <text x={0} y={ROW_H / 2 + 15} className="fill-muted text-xs">
                    {`${r(first?.v)} → ${r(last?.v)}`}
                  </text>
                  {splitAt > WINDOW && (
                    <rect
                      x={x(splitAt)}
                      y={0}
                      width={Math.max(0, width - 8 - x(splitAt))}
                      height={ROW_H}
                      fill="var(--color-surface)"
                    />
                  )}
                  <line
                    x1={left}
                    x2={width - 8}
                    y1={y(50)}
                    y2={y(50)}
                    stroke="var(--color-border-strong)"
                    strokeOpacity={0.6}
                  />
                  {marks.map((m) => (
                    <line
                      key={m.at}
                      x1={x(m.i)}
                      x2={x(m.i)}
                      y1={0}
                      y2={ROW_H}
                      stroke="var(--color-copper)"
                      strokeOpacity={0.6}
                      strokeDasharray="3 3"
                    >
                      <title>{`${t.common.patchShort}, ${date(m.at, 'medium')}`}</title>
                    </line>
                  ))}
                  <path
                    d={drawn.map((q, k) => `${k ? 'L' : 'M'}${x(q.i)},${y(q.v)}`).join('')}
                    fill="none"
                    stroke="var(--color-ivory)"
                    strokeWidth={1.75}
                    strokeLinejoin="round"
                  />
                  {(now ?? last) && (
                    <circle
                      cx={x((now ?? last)?.i ?? 0)}
                      cy={y((now ?? last)?.v ?? 0)}
                      r={3.5}
                      fill="var(--color-ivory)"
                    />
                  )}
                </svg>
                {now && (
                  <ChartTooltip x={x(now.i)} y={ROW_H / 2} width={width}>
                    <p className="flex justify-between gap-3">
                      <span className="text-muted">{date(now.t, 'medium')}</span>
                      <span className="font-medium">
                        {r(now.v)} {t.coach.percentile}
                      </span>
                    </p>
                  </ChartTooltip>
                )}
              </div>
            );
          })}
        {splitAt > WINDOW && <p className="pt-2 text-right text-xs text-muted">{p.regularAfter}</p>}
      </div>
    </Section>
  );
}
