// Vue d'ensemble (docs/13 §2) : une phrase dit où j'en suis, puis le reste la
// justifie. Dernière session, ce qui est à travailler, la forme du moment, le rang,
// les héros, les derniers matchs. Tout chiffre mène à ses matchs.
import { useMemo } from 'react';
import { compareResults, median, splitWindows, spread } from '../analysis/progression';
import { type Session, splitSessions } from '../analysis/sessions';
import type { MatchRow } from '../matches/data';
import { badgeLabel } from '../meta/heroes';
import { heroLines, isDecided, tally } from '../overview/heroes';
import { useApp } from './AppContext';
import { findingRow, headline } from './coachText';
import { ago, clock, compact, date, num, pct, span } from './format';
import { RankPanel } from './RankPanel';
import type { Resource } from './resource';
import { GameIcon } from './ui/GameIcon';
import { HeroPortrait } from './ui/HeroPortrait';
import { Img } from './ui/Img';
import { MatchMarks, Outcome } from './ui/MatchMarks';
import { Figure, LinkButton, Said, Section } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { Rail, ShareRail } from './ui/Rail';
import { Skeleton } from './ui/Skeleton';
import { Notice, Pending } from './ui/States';
import { TrendRow } from './ui/TrendRow';
import { type Insight, useInsight } from './useInsight';
import { type RankInfo, rankMove, useRank, useRankLabels } from './useRank';

const HEROES = 6;
const RECENT = 8;

export function OverviewView() {
  const { t, matches, since, period, setPeriod, sessions, account } = useApp();
  const insight = useInsight();
  const rank = useRank();
  const rows = matches.status === 'ready' ? matches.value : null;
  const inPeriod = useMemo(
    () => (rows ?? []).filter((r) => isDecided(r) && r.startTime >= (since ?? 0)),
    [rows, since],
  );

  if (matches.status !== 'ready')
    return (
      <div className="px-10 pt-8">
        <h1 id="view-title" className="sr-only">
          {t.nav.overview}
        </h1>
        <Pending t={t} resource={matches} rows={8} />
      </div>
    );
  if (matches.value.length === 0)
    return (
      <div className="px-10 pt-8">
        <h1 id="view-title" className="text-[26px] font-semibold tracking-[-0.035em]">
          {t.nav.overview}
        </h1>
        <Notice title={t.profile.none}>
          {account?.activity !== null ? t.states.importing : undefined}
        </Notice>
      </div>
    );
  const last = sessions.at(-1);
  return (
    <div className="view-enter pb-14">
      <Header rows={inPeriod} insight={insight} rank={rank} />
      <div className="mx-auto page-width space-y-12 px-10">
        {last && <Lately last={last} />}
        <div className="grid gap-x-14 gap-y-12 xl:grid-cols-2">
          <Work insight={insight} />
          <Standing insight={insight} />
        </div>
        <div className="grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {rank.status === 'ready' ? (
            <RankPanel info={rank.value} />
          ) : (
            <Section id="rank-chart-title" title={t.overview.rankHistory}>
              <Pending t={t} resource={rank} />
            </Section>
          )}
          <Typical rows={inPeriod} insight={insight} />
        </div>
        {inPeriod.length === 0 && period !== 'all' ? (
          <Notice
            title={t.states.noMatchTitle}
            action={{ label: t.states.widen, onClick: () => setPeriod('all') }}
          >
            {t.states.noMatchBody}
          </Notice>
        ) : (
          <div className="grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Heroes rows={inPeriod} insight={insight} />
            <Recent rows={matches.value} />
          </div>
        )}
      </div>
    </div>
  );
}

const loadedOr = <T,>(r: Resource<T>): T | null => (r.status === 'ready' ? r.value : null);

/** Le verdict : rang, ce qui va, ce qui coûte. Chaque mot souligné vient d'un calcul. */
function Header({
  rows,
  insight,
  rank,
}: {
  rows: MatchRow[];
  insight: Resource<Insight>;
  rank: Resource<RankInfo>;
}) {
  const { t, assets, matches, now, period, heroName } = useApp();
  const info = loadedOr(rank);
  const badge = info?.now?.badge ?? null;
  const main = heroLines(rows, new Map())[0];
  const art = main ? assets.heroes.get(main.hero) : undefined;
  const latest = matches.status === 'ready' ? matches.value[0] : undefined;
  const move = info ? rankMove(info, now, 30) : null;
  const tier = badge === null ? '' : badgeLabel(badge, assets.ranks);
  const lead =
    badge === null
      ? t.home.rankNone(t.overview.matchCount(num(rows.length)))
      : move === null
        ? t.home.rankIdle(tier)
        : move.value === 0
          ? t.home.rankFlat(tier)
          : move.unit === 'points'
            ? (move.value > 0 ? t.home.rankUp : t.home.rankDown)(tier, num(Math.abs(move.value)))
            : (move.value > 0 ? t.home.rankStepsUp : t.home.rankStepsDown)(
                tier,
                t.overview.rankStepsShort(move.value),
              );
  const said = insight.status === 'ready' ? headline(t, insight.value, heroName) : null;
  return (
    <header className="relative mb-8 overflow-hidden border-b border-border">
      {art?.background && (
        <Img
          src={art.background}
          alt=""
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-[46%] object-cover object-[50%_30%] opacity-30 [mask-image:linear-gradient(90deg,transparent,black_70%)]"
        />
      )}
      <div className="relative mx-auto grid page-width grid-cols-[minmax(0,1fr)_11rem] gap-8 px-10 pt-9 pb-7">
        {art?.card && (
          <Img
            src={art.card}
            alt=""
            className="pointer-events-none hero-art absolute right-[12rem] bottom-0 h-[118%] w-auto object-contain object-bottom opacity-80 max-lg:hidden"
          />
        )}
        <div className="min-w-0">
          <h1
            id="view-title"
            className="max-w-[44rem] text-[30px] leading-[1.28] font-medium tracking-[-0.035em] text-balance"
          >
            {info || rank.status === 'error' ? (
              <Said text={lead} />
            ) : (
              <>
                <span className="sr-only">{t.nav.overview}</span>
                <Skeleton className="mt-2 inline-block h-7 w-[22rem] max-w-full align-middle" />
              </>
            )}{' '}
            {said ? (
              <Said text={said.text} tones={said.tones} />
            ) : (
              insight.status === 'loading' && (
                <Skeleton className="mt-2 inline-block h-7 w-[26rem] max-w-full align-middle" />
              )
            )}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            <PeriodControl />
            <p className="text-muted">
              {t.home.scope(t.period.long[period], num(rows.length))}{' '}
              {latest && t.home.lastMatch(ago(latest.startTime + latest.durationS, now))}
            </p>
          </div>
        </div>
        <div className="flex flex-col items-center justify-center text-center">
          {badge !== null && assets.emblems.get(Math.floor(badge / 10)) && (
            <Img
              src={assets.emblems.get(Math.floor(badge / 10))}
              alt=""
              className="size-24 object-contain drop-shadow-[0_6px_18px_rgb(0_0_0/0.6)]"
            />
          )}
          <p className="mt-1 text-[17px] font-semibold tracking-[-0.02em]">
            {badge === null ? (info ? t.overview.noRank : '') : tier}
          </p>
          {info && <Division info={info} />}
        </div>
      </div>
    </header>
  );
}

function Division({ info }: { info: RankInfo }) {
  const { t } = useApp();
  const { division } = useRankLabels(info);
  const points = info.season?.points.at(-1)?.points;
  if (points === undefined)
    return info.now?.source === 'local' ? (
      <p className="text-[13px] text-muted">{t.overview.rankLocal(null)}</p>
    ) : null;
  const d = division(points);
  return (
    <>
      <p className="text-[13px] text-ivory">{d.text}</p>
      {d.size !== null && (
        <div aria-hidden="true" className="mt-1.5 h-1 w-28 overflow-hidden rounded-full bg-ink/70">
          <div className="h-full bg-ivory" style={{ width: `${(100 * d.into) / d.size}%` }} />
        </div>
      )}
    </>
  );
}

/** Dernière session, puis les 10 et 30 derniers matchs face aux mêmes nombres d'avant. */
function Lately({ last }: { last: Session }) {
  const { t, matches, now, open } = useApp();
  const decided = useMemo(
    () => (matches.status === 'ready' ? matches.value.filter(isDecided) : []),
    [matches],
  );
  const asc = useMemo(
    () => [...decided].reverse().map((r) => ({ ...r, t: r.startTime })),
    [decided],
  );
  const windows = ([10, 30] as const).map((n) => {
    const { before, after } = splitWindows(asc, { kind: 'last', n }, now);
    return { n, change: compareResults(before, after), ids: after.map((r) => r.matchId) };
  });
  return (
    <section
      aria-label={t.home.lastSession}
      className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[auto_minmax(0,1fr)]"
    >
      <div className="flex items-start gap-6">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{t.home.lastSession}</h2>
          <p className="text-[13px] whitespace-nowrap text-muted">
            <span className="sr-only">{t.home.recordSpoken(num(last.wins), num(last.losses))}</span>
            <span aria-hidden="true">{t.home.record(num(last.wins), num(last.losses))}</span>
            {`, ${span(last.end - last.start)}`}
          </p>
          <LinkButton
            className="mt-1"
            onClick={() =>
              open.matches({
                ids: last.matches.map((m) => m.matchId),
                label: `${t.home.lastSession}, ${date(last.start)}`,
              })
            }
          >
            {t.coach.seeAll}
          </LinkButton>
        </div>
        <MatchMarks rows={last.matches.slice(-8)} size="lg" />
      </div>
      <div className="flex flex-wrap items-start justify-end gap-x-10 gap-y-5">
        {windows.map(({ n, change, ids }) => (
          <button
            key={n}
            type="button"
            onClick={() => open.matches({ ids, label: t.home.last(num(n)) })}
            className="group rounded text-left"
          >
            <span className="block text-[13px] text-muted group-hover:text-ivory">
              {t.home.last(num(change.nAfter))}
            </span>
            <span className="block text-[20px] leading-7 font-semibold tracking-[-0.03em] whitespace-nowrap">
              {t.home.record(num(change.winsAfter), num(change.nAfter - change.winsAfter))}
            </span>
            {change.nBefore > 0 && (
              <span className="block text-[13px] whitespace-nowrap text-muted">
                {t.home.before(num(change.winsBefore), num(change.nBefore - change.winsBefore))}
              </span>
            )}
          </button>
        ))}
        <MatchMarks rows={decided.slice(0, 20).reverse()} className="max-w-[17.5rem]" />
      </div>
    </section>
  );
}

function Work({ insight }: { insight: Resource<Insight> }) {
  const { t, heroName, open } = useApp();
  return (
    <Section
      id="work-title"
      title={t.home.work}
      hint={t.coach.prioritiesHint}
      actions={<LinkButton onClick={() => open.view('coach')}>{t.home.workAll}</LinkButton>}
    >
      {insight.status !== 'ready' ? (
        <Pending t={t} resource={insight} rows={3} />
      ) : insight.value.coach.priorities.length === 0 ? (
        <Notice title={t.home.workNone}>
          {t.home.workNoneBody(num(insight.value.coach.matches))}
        </Notice>
      ) : (
        <ol>
          {insight.value.coach.priorities.map((f) => {
            const row = findingRow(t, f, heroName);
            return (
              <li key={f.id} className="border-b border-border last:border-0">
                <button
                  type="button"
                  onClick={() => open.view('coach')}
                  className="group grid w-full grid-cols-[6.5rem_minmax(0,1fr)] gap-4 rounded py-4 text-left"
                >
                  <Figure value={row.value} unit={row.unit} />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium group-hover:underline">
                      {row.title}
                    </span>
                    <span className="mt-0.5 block text-muted">{row.fact}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}

function Standing({ insight }: { insight: Resource<Insight> }) {
  const { t, open } = useApp();
  return (
    <Section
      id="stand-title"
      title={t.home.stand}
      hint={t.home.standHint}
      actions={<LinkButton onClick={() => open.view('progress')}>{t.home.standAll}</LinkButton>}
    >
      {insight.status !== 'ready' ? (
        <Pending t={t} resource={insight} rows={5} />
      ) : (
        <>
          <ul>
            {insight.value.trends.map((trend) => (
              <TrendRow key={trend.dimension} trend={trend} />
            ))}
          </ul>
          <p className="pt-3 text-[13px] text-muted">
            {t.rail.legend} {t.rail.legendBefore}
          </p>
          {insight.value.bench.failed.length > 0 && (
            <p className="pt-1 text-[13px] text-copper">
              {t.states.partial(num(insight.value.bench.failed.length))}
            </p>
          )}
        </>
      )}
    </Section>
  );
}

/** Moyennes de la période, étendue habituelle et sessions extrêmes. */
function Typical({ rows, insight }: { rows: MatchRow[]; insight: Resource<Insight> }) {
  const { t, since, gap, open } = useApp();
  const total = tally(rows, new Map());
  const scored = insight.status === 'ready' ? insight.value.bench.scored : null;
  const range = scored ? spread(scored.filter((s) => s.t >= (since ?? 0))) : null;
  const { best, worst } = useMemo(() => {
    const value = new Map((scored ?? []).map((s) => [s.matchId, s.overall]));
    const played = splitSessions(rows, gap).flatMap((s) => {
      const xs = s.matches.flatMap((m) => value.get(m.matchId) ?? []);
      return xs.length >= 2 ? [{ session: s, play: median(xs) }] : [];
    });
    played.sort((a, b) => b.play - a.play);
    return played.length >= 4 ? { best: played[0], worst: played.at(-1) } : {};
  }, [rows, scored, gap]);
  if (!total) return null;
  const facts: [string, React.ReactNode][] = [
    [
      t.profile.winRate,
      `${pct(total.rate.value)} (${pct(total.rate.low)} – ${pct(total.rate.high)})`,
    ],
    ['K / D / A', `${num(total.kills, 1)} / ${num(total.deaths, 1)} / ${num(total.assists, 1)}`],
    [t.profile.soulsPerMin, num(total.soulsPerMin)],
  ];
  const session = (label: string, s: { session: Session; play: number } | undefined) =>
    s && (
      <div className="flex items-baseline justify-between gap-4 border-b border-border py-2.5">
        <dt className="text-muted">{label}</dt>
        <dd>
          <LinkButton
            icon={null}
            onClick={() =>
              open.matches({
                ids: s.session.matches.map((m) => m.matchId),
                label: `${label}, ${date(s.session.start)}`,
              })
            }
          >
            {date(s.session.start)}, {t.home.record(num(s.session.wins), num(s.session.losses))}
          </LinkButton>
        </dd>
      </div>
    );
  return (
    <Section id="typical-title" title={t.home.regular}>
      {range && (
        <div className="border-b border-border py-3.5">
          <Rail t={t} value={range.median} low={range.q1} high={range.q3} band="half" />
          <p className="mt-1 text-[13px] text-muted">
            {t.home.regularBody(num(Math.round(range.q1)), num(Math.round(range.q3)))}
          </p>
        </div>
      )}
      <dl>
        {facts.map(([k, v]) => (
          <div
            key={k}
            className="flex items-baseline justify-between gap-4 border-b border-border py-2.5"
          >
            <dt className="text-muted">{k}</dt>
            <dd className="font-medium whitespace-nowrap">{v}</dd>
          </div>
        ))}
        {session(t.home.bestSession, best)}
        {session(t.home.worstSession, worst)}
      </dl>
    </Section>
  );
}

function Heroes({ rows, insight }: { rows: MatchRow[]; insight: Resource<Insight> }) {
  const { t, assets, heroName, open } = useApp();
  const scored = insight.status === 'ready' ? insight.value.bench.scored : null;
  const lines = useMemo(
    () => heroLines(rows, new Map((scored ?? []).map((s) => [s.matchId, s]))).slice(0, HEROES),
    [rows, scored],
  );
  const overall = tally(rows, new Map());
  const th = 'h-9 pr-5 text-left font-normal text-muted';
  return (
    <Section
      id="heroes-title"
      title={t.home.heroes}
      actions={<LinkButton onClick={() => open.view('lab')}>{t.home.heroesAll}</LinkButton>}
    >
      <table className="w-full border-collapse">
        <caption className="sr-only">{t.overview.heroesCaption}</caption>
        <thead>
          <tr>
            <th scope="col" className={th}>
              {t.matches.col.hero}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {t.overview.colWins}
            </th>
            <th scope="col" className={th}>
              <span className="sr-only">{t.overview.rateNote}</span>
            </th>
            <th scope="col" className={th} title={t.home.heroPlayHint}>
              {t.home.heroPlay}
            </th>
            <th scope="col" className={`${th} pr-0 text-right`}>
              {t.overview.colKda}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((h) => (
            <tr
              key={h.hero}
              className="group h-14 cursor-pointer border-t border-border hover:bg-surface"
              onClick={() => open.hero(h.hero)}
            >
              <th scope="row" className="pr-5 text-left font-normal">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    open.hero(h.hero);
                  }}
                  className="flex items-center gap-3 rounded text-left"
                >
                  <HeroPortrait hero={assets.heroes.get(h.hero)} size="row" />
                  <span>
                    <span className="block font-medium group-hover:underline">
                      {heroName(h.hero)}
                    </span>
                    <span className="block text-[13px] text-muted">
                      {t.overview.matchCount(num(h.n))}
                    </span>
                  </span>
                </button>
              </th>
              <td className="pr-3 text-right font-medium">{pct(h.rate.value)}</td>
              <td className="w-[22%] pr-5">
                <ShareRail {...h.rate} reference={overall?.rate.value ?? null} />
              </td>
              <td className="w-[22%] pr-5">
                {h.play ? (
                  <Rail t={t} value={h.play.mean} low={h.play.low} high={h.play.high} />
                ) : (
                  <span className="text-[13px] text-muted">{t.verdict.insufficient}</span>
                )}
              </td>
              <td className="text-right font-medium">{num(h.kda, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function Recent({ rows }: { rows: MatchRow[] }) {
  const { t, assets, heroName, now, open } = useApp();
  return (
    <Section
      id="recent-title"
      title={t.home.recent}
      actions={<LinkButton onClick={() => open.view('matches')}>{t.home.recentAll}</LinkButton>}
    >
      <ul>
        {rows.slice(0, RECENT).map((r) => (
          <li key={r.matchId} className="border-b border-border last:border-0">
            <button
              type="button"
              onClick={() => open.match(r.matchId)}
              className="group grid h-[3.25rem] w-full grid-cols-[2.25rem_minmax(0,1.2fr)_minmax(0,1fr)_6.5rem] items-center gap-3 rounded text-left hover:bg-surface"
            >
              <HeroPortrait hero={assets.heroes.get(r.heroId)} size="row" />
              <span className="min-w-0">
                <span className="block truncate font-medium group-hover:underline">
                  {heroName(r.heroId)}
                </span>
                <span className="block text-[13px]">
                  <Outcome outcome={r.outcome} />
                </span>
              </span>
              <span className="min-w-0">
                <span className="block font-medium whitespace-nowrap">
                  {r.kills} / {r.deaths} / {r.assists}
                </span>
                <span className="flex items-center gap-1 text-[13px] text-muted">
                  <GameIcon name="souls" className="h-3 w-2" />
                  {compact(r.netWorth)}
                </span>
              </span>
              <span className="text-right text-[13px] whitespace-nowrap text-muted">
                <span className="block">{clock(r.durationS)}</span>
                <span className="block">{ago(r.startTime + r.durationS, now)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
