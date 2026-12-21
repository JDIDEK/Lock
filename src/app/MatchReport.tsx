// Compte rendu d'un match (docs/13 §3) : ce que l'équipe a obtenu et ce que j'ai fait,
// séparés, puis les équipes, l'économie, les objets et les morts.
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { type Debrief, economy, type MetricGap } from '../analysis/debrief';
import type { BenchPoint } from '../benchmarks/compute';
import {
  type MatchDetail,
  type MatchRow,
  type Participant,
  type TeamTotals,
  teamTotals,
} from '../matches/data';
import type { Timeline } from '../timeline/timeline';
import { useApp } from './AppContext';
import { clock, date, num, pct, rank100, signed } from './format';
import { BuildPanel, DeathsPanel } from './MatchDetailPanels';
import { LeadChart, MatchEconomy, mySlot } from './MatchEconomy';
import { ratio } from './MatchTable';
import { cellLabel, formatMetric, formatPct } from './metricText';
import { HeroPortrait } from './ui/HeroPortrait';
import { Icon } from './ui/Icon';
import { Img } from './ui/Img';
import { Outcome } from './ui/MatchMarks';
import { LinkButton, Section } from './ui/Page';
import { Rail, ShareRail } from './ui/Rail';
import { RankBadge } from './ui/RankBadge';
import { Pending } from './ui/States';
import { Tabs } from './ui/Tabs';
import { type MatchPlay, useMatchDetail, useMatchPlay } from './useMatchReport';

const TABS = ['debrief', 'teams', 'economy', 'build', 'deaths'] as const;
type Tab = (typeof TABS)[number];
/** Gardé d'un match au suivant : relire les morts de plusieurs matchs d'affilée. */
let lastTab: Tab = 'debrief';

export function MatchReport({
  row,
  newer,
  older,
  onClose,
}: {
  row: MatchRow;
  newer: (() => void) | null;
  older: (() => void) | null;
  onClose: () => void;
}) {
  const { t, assets, heroName, open } = useApp();
  const m = t.matches;
  const [tab, setTabState] = useState<Tab>(lastTab);
  const detail = useMatchDetail(row);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const hero = assets.heroes.get(row.heroId);
  const setTab = (next: Tab) => {
    lastTab = next;
    setTabState(next);
  };

  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const step = (label: string, icon: 'chevronUp' | 'chevronDown', go: (() => void) | null) => (
    <button
      type="button"
      className="btn w-8 justify-center bg-surface px-0 disabled:opacity-40"
      disabled={!go}
      onClick={go ?? undefined}
      aria-label={label}
      title={label}
    >
      <Icon name={icon} className="size-4" />
    </button>
  );
  return (
    <article
      aria-labelledby={`${id}-title`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        onClose();
      }}
      className="min-h-0 min-w-0 overflow-y-auto"
    >
      <header className="relative overflow-hidden border-b border-border bg-surface px-9 pt-8">
        {hero?.card && (
          <Img
            src={hero.card}
            alt=""
            className="pointer-events-none hero-art absolute top-0 right-2 h-[150%] max-[1399px]:hidden min-[1700px]:right-32 w-auto object-contain object-top opacity-60"
          />
        )}
        <div className="relative flex items-start justify-between gap-6">
          <div className="min-w-0">
            <h2
              id={`${id}-title`}
              ref={heading}
              tabIndex={-1}
              className="text-[26px] leading-8 font-semibold tracking-[-0.035em] focus-visible:outline-none"
            >
              <Outcome outcome={row.outcome} />
              {m.withHero(heroName(row.heroId))}
            </h2>
            <p className="mt-1 text-muted">
              <span className="inline-block first-letter:uppercase">
                {date(row.startTime, 'weekday')}
              </span>
              {`, ${date(row.startTime, 'time')}, ${clock(row.durationS)}`}
              {row.derived && ` (${m.derived})`}
            </p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            {step(m.newer, 'chevronUp', newer)}
            {step(m.older, 'chevronDown', older)}
            <button
              type="button"
              onClick={onClose}
              className="btn bg-surface"
              aria-keyshortcuts="Escape"
            >
              {m.close}
            </button>
          </div>
        </div>
        <dl className="relative mt-5 flex flex-wrap gap-x-10 gap-y-3">
          <Fact label={m.col.kda} detail={ratio(t, row)}>
            {row.kills} / {row.deaths} / {row.assists}
          </Fact>
          <Fact
            label={m.col.netWorth}
            detail={m.perMin(num(Math.round((row.netWorth * 60) / Math.max(1, row.durationS))))}
          >
            {num(row.netWorth)}
          </Fact>
          {row.averageBadge ? (
            <Fact label={m.col.badge}>
              <RankBadge badge={row.averageBadge} assets={assets} withName />
            </Fact>
          ) : null}
          {row.rankedDelta ? <Fact label={m.rankPoints}>{signed(row.rankedDelta)}</Fact> : null}
        </dl>
        <Tabs
          id={id}
          label={m.tabsLabel}
          value={tab}
          onChange={setTab}
          className="relative mt-5"
          options={TABS.map((key) => ({
            value: key,
            label:
              key === 'deaths' && row.hasDetail ? (
                <>
                  {m.tabs[key]}
                  <span className="ml-1.5 text-muted">{num(row.deaths)}</span>
                </>
              ) : (
                m.tabs[key]
              ),
          }))}
        />
      </header>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${tab}`}
        className="max-w-[60rem] px-9 pb-14"
      >
        {detail.status !== 'ready' ? (
          <div className="pt-6">
            <Pending t={t} resource={detail} rows={6} />
          </div>
        ) : tab === 'debrief' ? (
          <DebriefPanel row={row} detail={detail.value} onEconomy={() => setTab('economy')} />
        ) : tab === 'teams' ? (
          <TeamsPanel row={row} detail={detail.value} />
        ) : tab === 'economy' ? (
          detail.value.timeline ? (
            <MatchEconomy row={row} timeline={detail.value.timeline} />
          ) : (
            <p className="pt-6 text-muted">{t.debrief.noTimeline}</p>
          )
        ) : tab === 'build' ? (
          <BuildPanel row={row} items={detail.value.items} onItems={() => open.items(row.heroId)} />
        ) : (
          <DeathsPanel row={row} detail={detail.value} />
        )}
      </div>
    </article>
  );
}

function Fact({
  label,
  detail,
  children,
}: {
  label: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-lg leading-7 font-semibold tracking-[-0.02em]">
        {children}
        {detail && (
          <span className="ml-2 text-[13px] font-normal tracking-normal text-muted">{detail}</span>
        )}
      </dd>
    </div>
  );
}

function conclusion(t: ReturnType<typeof useApp>['t'], row: MatchRow, d: Debrief): string {
  const w = t.debrief;
  if (row.outcome === 'win')
    return d.level === 'above' ? w.wonAbove : d.level === 'usual' ? w.wonUsual : w.wonBelow;
  if (row.outcome === 'loss')
    return d.level === 'above' ? w.lostAbove : d.level === 'usual' ? w.lostUsual : w.lostBelow;
  return w.level[d.level];
}

function DebriefPanel({
  row,
  detail,
  onEconomy,
}: {
  row: MatchRow;
  detail: MatchDetail;
  onEconomy: () => void;
}) {
  const { t } = useApp();
  const d = t.debrief;
  const play = useMatchPlay(row);
  const { timeline } = detail;
  const eco = useMemo(() => (timeline ? economy(timeline, row.team) : null), [timeline, row.team]);
  const debrief = play.status === 'ready' ? (play.value?.debrief ?? null) : null;
  const [mine, theirs] = detail.teams.map(teamTotals);
  return (
    <div className="space-y-10 pt-7">
      {play.status !== 'ready' ? (
        <Pending t={t} resource={play} rows={1} />
      ) : (
        <div>
          <p className="max-w-2xl text-[21px] leading-7 font-medium tracking-[-0.02em] text-balance">
            {debrief ? conclusion(t, row, debrief) : d.unavailable}
          </p>
          {debrief && (
            <p className="mt-1 text-muted">
              {d.rank(num(Math.round(100 * debrief.rank)), num(debrief.n))}
            </p>
          )}
        </div>
      )}
      {debrief && (
        <div className="grid gap-x-12 gap-y-8 xl:grid-cols-2">
          <Gaps id="best-title" title={d.best} rows={debrief.best} none={d.noneBest} tone="good" />
          <Gaps
            id="worst-title"
            title={d.worst}
            rows={debrief.worst}
            none={d.noneWorst}
            tone="bad"
          />
        </div>
      )}
      <Section
        id="result-title"
        title={d.result}
        hint={
          mine && theirs
            ? d.score(
                num(mine.kills),
                num(theirs.kills),
                signed(Math.round(mine.netWorth - theirs.netWorth)),
              )
            : undefined
        }
        actions={eco && <LinkButton onClick={onEconomy}>{d.economyTab}</LinkButton>}
      >
        {eco ? (
          <LeadChart points={eco.points} height={190} />
        ) : (
          <p className="py-4 text-muted">{d.noTimeline}</p>
        )}
      </Section>
      {mine && <Shares row={row} mine={mine} timeline={timeline} />}
      {play.status === 'ready' && play.value && <AllMetrics play={play.value} row={row} />}
      <Facts row={row} detail={detail} />
    </div>
  );
}

function Gaps({
  id,
  title,
  rows,
  none,
  tone,
}: {
  id: string;
  title: string;
  rows: MetricGap[];
  none: string;
  tone: 'good' | 'bad';
}) {
  const { t } = useApp();
  return (
    <Section id={id} title={title}>
      {rows.length === 0 ? (
        <p className="py-3 text-muted">{none}</p>
      ) : (
        <ul>
          {rows.map((g) => (
            <li key={g.metric} className="border-b border-border py-3">
              <p className="flex items-baseline justify-between gap-4">
                <span className="font-medium">{t.bench.metricShort[g.metric]}</span>
                <span className="font-medium">{formatMetric(g.metric, g.value)}</span>
              </p>
              <Rail t={t} value={g.pct} before={g.habit} tone={tone} className="mt-1" />
              <p className="text-[13px] text-muted">
                {t.debrief.habit(rank100(g.pct), rank100(g.habit))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Shares({
  row,
  mine,
  timeline,
}: {
  row: MatchRow;
  mine: TeamTotals;
  timeline: Timeline | null;
}) {
  const { t } = useApp();
  const d = t.debrief;
  const slot = timeline ? mySlot(row, timeline) : null;
  const damage = (timeline?.players ?? []).filter((p) => p.team === row.team);
  const total = damage.reduce((a, p) => a + (p.pd.at(-1) ?? 0), 0);
  const me = damage.find((p) => p.slot === slot)?.pd.at(-1);
  const rows = [
    ['kills', mine.kills ? (row.kills + row.assists) / mine.kills : null],
    ['netWorth', mine.netWorth ? row.netWorth / mine.netWorth : null],
    ['damage', total && me !== undefined ? me / total : null],
    ['deaths', mine.deaths ? row.deaths / mine.deaths : null],
  ] as const;
  return (
    <Section id="shares-title" title={d.share} hint={d.shareNote}>
      <ul>
        {rows.map(([key, value]) =>
          value === null ? null : (
            <li
              key={key}
              className="grid min-h-11 grid-cols-[13rem_3rem_minmax(0,1fr)] items-center gap-4 border-b border-border"
            >
              <span>{d.shares[key]}</span>
              <span className="text-right font-medium">{pct(value)}</span>
              <ShareRail value={value} reference={key === 'kills' ? null : 1 / 6} />
            </li>
          ),
        )}
      </ul>
    </Section>
  );
}

function AllMetrics({ play, row }: { play: MatchPlay; row: MatchRow }) {
  const { t, assets, heroName, open } = useApp();
  const cell = play.points[0]?.cell;
  return (
    <Section
      id="metrics-title"
      title={t.debrief.all}
      hint={cell ? t.bench.matchNote(cellLabel(cell, assets)) : undefined}
      actions={
        <LinkButton onClick={() => open.benchmarks(row.heroId)}>
          {t.debrief.onHero(heroName(row.heroId))}
        </LinkButton>
      }
    >
      <ul className="gap-x-12 xl:columns-2">
        {play.points.map((p: BenchPoint) => (
          <li
            key={p.metric}
            className="grid h-11 break-inside-avoid grid-cols-[minmax(0,1fr)_4.5rem_7.5rem_2.5rem] items-center gap-3 border-b border-border"
          >
            <span className="truncate" title={t.bench.metric[p.metric]}>
              {t.bench.metricShort[p.metric]}
            </span>
            <span className="text-right text-muted">{formatMetric(p.metric, p.value)}</span>
            <Rail t={t} value={p.pct} />
            <span aria-hidden="true" className="text-right font-medium">
              {formatPct(p.pct)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Identifiant, bans et données présentes : utile pour vérifier, jamais au premier plan. */
function Facts({ row, detail }: { row: MatchRow; detail: MatchDetail }) {
  const { t, heroName } = useApp();
  const m = t.matches;
  const [copied, setCopied] = useState(false);
  const missing = [
    [m.data.players, row.hasPlayers],
    [m.data.bans, row.bansKnown],
    [m.data.items, row.hasItems],
    [m.data.detail, row.hasDetail],
  ].flatMap(([label, ok]) => (ok ? [] : [label as string]));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(row.matchId));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Presse-papiers refusé : l'identifiant reste sélectionnable à la main.
    }
  };
  return (
    <div className="space-y-1 text-[13px] text-muted">
      <p className="flex items-center gap-2">
        {m.matchId} {row.matchId}
        <button
          type="button"
          onClick={() => void copy()}
          className="rounded underline decoration-border-strong underline-offset-4 hover:text-ivory"
        >
          <span aria-live="polite">{copied ? t.common.copied : t.common.copy}</span>
        </button>
      </p>
      <p>
        {detail.bans === null
          ? m.bansUnknown
          : detail.bans.length === 0
            ? m.noBans
            : m.bans(detail.bans.map(heroName).join(', '))}
      </p>
      {missing.length > 0 && <p>{m.missing(missing.join(', '))}</p>}
    </div>
  );
}

function TeamsPanel({ row, detail }: { row: MatchRow; detail: MatchDetail }) {
  const { t } = useApp();
  if (detail.teams.length === 0) return <p className="pt-6 text-muted">{t.matches.noPlayers}</p>;
  const last = new Map(
    (detail.timeline?.players ?? []).map((p) => [
      p.slot,
      { damage: p.pd.at(-1) ?? 0, objectives: p.bd.at(-1) ?? 0, healing: p.hl.at(-1) ?? 0 },
    ]),
  );
  const everyone = detail.teams.flat();
  const max = {
    souls: Math.max(1, ...everyone.map((p) => p.netWorth)),
    damage: Math.max(1, ...[...last.values()].map((v) => v.damage)),
  };
  return (
    <div className="space-y-10 pt-6">
      {detail.teams.map((players, i) => (
        <TeamTable
          key={i === 0 ? 'mine' : 'theirs'}
          id={i === 0 ? 'mine-title' : 'theirs-title'}
          title={i === 0 ? t.matches.myTeam : t.matches.enemyTeam}
          badge={detail.averageBadgeTeams[i === 0 ? row.team : 1 - row.team] ?? null}
          players={players}
          last={last}
          max={max}
          row={row}
        />
      ))}
    </div>
  );
}

function TeamTable({
  id,
  title,
  badge,
  players,
  last,
  max,
  row,
}: {
  id: string;
  title: string;
  badge: number | null;
  players: Participant[];
  last: ReadonlyMap<number, { damage: number; objectives: number; healing: number }>;
  max: { souls: number; damage: number };
  row: MatchRow;
}) {
  const { t, assets, heroName, open } = useApp();
  const m = t.matches;
  const kills = players.reduce((s, p) => s + p.kills, 0);
  const souls = players.reduce((s, p) => s + p.netWorth, 0);
  const th = 'h-9 pl-5 font-normal text-muted';
  const bar = (value: number, top: number) => (
    <>
      <span className="block">{num(value)}</span>
      <span aria-hidden="true" className="mt-1 block h-[3px] rounded-full bg-border">
        <span
          className="ml-auto block h-full rounded-full bg-muted"
          style={{ width: `${(100 * value) / top}%` }}
        />
      </span>
    </>
  );
  return (
    <Section
      id={id}
      title={title}
      hint={m.teamTotals(num(kills), num(souls))}
      actions={badge ? <RankBadge badge={badge} assets={assets} withName /> : undefined}
    >
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th scope="col" className="h-9 text-left font-normal text-muted">
              {m.col.hero}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {m.col.kda}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {m.col.netWorth}
            </th>
            {last.size > 0 && (
              <>
                <th scope="col" className={`${th} text-right`}>
                  {m.col.damage}
                </th>
                <th scope="col" className={`${th} text-right`}>
                  {m.col.objectives}
                </th>
                <th scope="col" className={`${th} text-right max-xl:hidden`}>
                  {m.col.healing}
                </th>
              </>
            )}
            <th scope="col" className={`${th} text-right max-xl:hidden`} title={m.col.csLong}>
              {m.col.cs}
            </th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const isMe = p.heroId === row.heroId && p.team === row.team;
            const stats = last.get(p.playerSlot);
            return (
              <tr key={p.playerSlot} className="border-t border-border">
                <th scope="row" className="h-12 text-left font-normal">
                  <button
                    type="button"
                    onClick={() => open.hero(p.heroId)}
                    className="flex items-center gap-3 rounded text-left hover:underline"
                  >
                    <HeroPortrait hero={assets.heroes.get(p.heroId)} size="md" />
                    <span className={isMe ? 'font-semibold' : ''}>
                      {heroName(p.heroId)}
                      {isMe && <span className="font-normal text-muted">, {m.you}</span>}
                    </span>
                  </button>
                </th>
                <td className="pl-5 text-right whitespace-nowrap">
                  {p.kills} / {p.deaths} / {p.assists}
                </td>
                <td className="w-28 pl-5 text-right">{bar(p.netWorth, max.souls)}</td>
                {last.size > 0 && (
                  <>
                    <td className="w-28 pl-5 text-right">
                      {stats ? bar(stats.damage, max.damage) : '–'}
                    </td>
                    <td className="pl-5 text-right text-muted">
                      {stats ? num(stats.objectives) : '–'}
                    </td>
                    <td className="pl-5 text-right text-muted max-xl:hidden">
                      {stats ? num(stats.healing) : '–'}
                    </td>
                  </>
                )}
                <td className="pl-5 text-right whitespace-nowrap text-muted max-xl:hidden">
                  {p.lastHits} / {p.denies}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}
