// Sessions (docs/13 §3) : les soirées de jeu, leur déroulé, et ce qui change selon
// la place d'un match, le résultat d'avant et l'heure. Des associations, jamais une
// lecture de l'état du joueur.
import { type ReactNode, useMemo, useState } from 'react';
import { median } from '../analysis/progression';
import {
  DAY_PARTS,
  resultsByContext,
  resultsByDayPart,
  resultsByPosition,
  SESSION_GAPS,
  type Session,
  type Share,
  type StreakContext,
  streakTest,
} from '../analysis/sessions';
import { clusteredMean } from '../stats/cluster';
import { useApp } from './AppContext';
import { date, num, pct, signed, span } from './format';
import { ActivityHeatmap } from './ui/ActivityHeatmap';
import { MatchMarks } from './ui/MatchMarks';
import { Method, PageHeader, Section } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { Rail, ShareRail } from './ui/Rail';
import { Segmented } from './ui/Segmented';
import { Notice, Pending } from './ui/States';
import { useBench } from './useBench';

const POSITIONS = 5;
const PAGE = 12;
const CONTEXTS: StreakContext[] = ['first', 'afterWin', 'afterLoss', 'afterTwoLosses'];

export default function SessionsView() {
  const { t, matches, sessions, since, gap, setGap, period, setPeriod } = useApp();
  const s = t.sessions;
  const shown = useMemo(() => sessions.filter((x) => x.start >= (since ?? 0)), [sessions, since]);
  return (
    <>
      <PageHeader
        title={t.nav.sessions}
        subtitle={t.views.sessions}
        actions={
          <>
            <Segmented
              label={s.gap}
              value={String(gap)}
              options={SESSION_GAPS.map((g) => ({
                value: String(g),
                label: g < 120 ? s.minutes(num(g)) : s.hours(num(g / 60)),
              }))}
              onChange={(v) => {
                const next = SESSION_GAPS.find((g) => String(g) === v);
                if (next) setGap(next);
              }}
            />
            <PeriodControl />
          </>
        }
      />
      {matches.status !== 'ready' ? (
        <Pending t={t} resource={matches} rows={8} />
      ) : shown.length === 0 ? (
        <Notice
          title={s.none}
          action={
            period === 'all'
              ? undefined
              : { label: t.states.widen, onClick: () => setPeriod('all') }
          }
        />
      ) : (
        <Body sessions={shown} />
      )}
    </>
  );
}

function Body({ sessions }: { sessions: Session[] }) {
  const { t, matches, open } = useApp();
  const s = t.sessions;
  const bench = useBench();
  const played = useMemo(
    () =>
      new Map(
        (bench.status === 'ready' ? bench.value.scored : []).flatMap((m) =>
          m.overall === null ? [] : [[m.matchId, m.overall] as const],
        ),
      ),
    [bench],
  );
  const position = useMemo(() => resultsByPosition(sessions, POSITIONS), [sessions]);
  const context = useMemo(() => resultsByContext(sessions), [sessions]);
  const streak = useMemo(() => streakTest(sessions), [sessions]);
  const parts = useMemo(() => resultsByDayPart(sessions.flatMap((x) => x.matches)), [sessions]);
  const play = useMemo(
    () =>
      Array.from({ length: POSITIONS }, (_, i) =>
        clusteredMean(
          sessions.flatMap((x) =>
            (i + 1 === POSITIONS ? x.matches.slice(i) : x.matches.slice(i, i + 1)).flatMap((m) => {
              const value = played.get(m.matchId);
              return value === undefined ? [] : [{ value, cluster: x.index }];
            }),
          ),
        ),
      ),
    [sessions, played],
  );
  const total = sessions.reduce((a, x) => a + x.matches.length, 0);
  const all = position.reduce((a, p) => ({ wins: a.wins + p.wins, n: a.n + p.n }), {
    wins: 0,
    n: 0,
  });
  const reference = all.n ? all.wins / all.n : null;
  const posLabel = (i: number) =>
    i === 0
      ? s.positionFirst
      : i + 1 === POSITIONS
        ? s.positionLast(num(i + 1))
        : s.positionLabel(num(i + 1));
  const shareRow = (label: string, x: Share) => (
    <Row key={label} label={label} n={x.n}>
      {x.n === 0 ? null : (
        <>
          <span className="w-12 shrink-0 text-right font-medium">{pct(x.wins / x.n)}</span>
          <ShareRail
            value={x.wins / x.n}
            low={x.low}
            high={x.high}
            reference={reference}
            className="flex-1"
          />
        </>
      )}
    </Row>
  );
  const streakText = !streak
    ? s.streakFew
    : streak.p >= 0.05
      ? s.streakNone
      : streak.observed < streak.expected
        ? s.streakWorse
        : s.streakBetter;
  return (
    <div className="space-y-12">
      <List sessions={sessions} played={played} total={total} />
      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <Section id="context-title" title={s.context}>
          <p className="pt-4 text-[15px] font-medium">{streakText}</p>
          {streak && (
            <p className="text-[13px] text-muted">
              {s.streakDetail(signed(streak.observed), signed(streak.expected), num(streak.p, 2))}
            </p>
          )}
          <ul className="pt-2">{CONTEXTS.map((c) => shareRow(s.contextLabels[c], context[c]))}</ul>
        </Section>
        <Section id="hours-title" title={s.hoursTitle} hint={s.hoursNote}>
          <ul className="pt-2">{DAY_PARTS.map((d) => shareRow(s.hoursLabels[d], parts[d]))}</ul>
        </Section>
        <Section id="position-title" title={s.position} hint={s.positionBody}>
          <ul className="pt-2">{position.map((x, i) => shareRow(posLabel(i), x))}</ul>
        </Section>
        <Section id="play-title" title={s.playTitle} hint={s.playBody}>
          {bench.status !== 'ready' ? (
            <Pending t={t} resource={bench} rows={5} />
          ) : (
            <ul className="pt-2">
              {play.map((m, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: positions fixes.
                <Row key={i} label={posLabel(i)} n={m?.n ?? 0}>
                  {m && (
                    <>
                      <span className="w-12 shrink-0 text-right font-medium">
                        {num(Math.round(m.mean))}
                      </span>
                      <Rail t={t} value={m.mean} low={m.low} high={m.high} className="flex-1" />
                    </>
                  )}
                </Row>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <Section id="calendar-title" title={s.calendar}>
        <div className="pt-4">
          <ActivityHeatmap
            t={t}
            matches={matches.status === 'ready' ? matches.value : []}
            weeks={26}
            onSelectDay={(cell) =>
              open.matches({ ids: cell.matchIds, label: date(cell.day, 'medium') })
            }
          />
        </div>
      </Section>
      <Method title={t.meta.methodTitle}>
        <p>{s.method}</p>
      </Method>
    </div>
  );
}

function Row({ label, n, children }: { label: string; n: number; children: ReactNode }) {
  const { t } = useApp();
  return (
    <li className="grid min-h-11 grid-cols-[12rem_minmax(0,1fr)_5rem] items-center gap-4 border-b border-border">
      <span>{label}</span>
      <span className="flex min-w-0 items-center gap-4">{children}</span>
      <span className="text-right text-[13px] text-muted">{t.overview.matchCount(num(n))}</span>
    </li>
  );
}

function List({
  sessions,
  played,
  total,
}: {
  sessions: Session[];
  played: ReadonlyMap<number, number>;
  total: number;
}) {
  const { t, open } = useApp();
  const s = t.sessions;
  const [count, setCount] = useState(PAGE);
  const recent = useMemo(() => [...sessions].reverse(), [sessions]);
  const sizes = sessions.map((x) => x.matches.length);
  const lengths = sessions.map((x) => x.end - x.start);
  const th = 'h-9 pr-6 text-left font-normal text-muted';
  return (
    <Section
      id="sessions-title"
      title={s.list}
      hint={`${s.count(num(sessions.length), num(total))}. ${s.typicalText(
        num(median(sizes), median(sizes) % 1 ? 1 : 0),
        span(median(lengths)),
      )}`}
    >
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th scope="col" className={th}>
              {s.col.date}
            </th>
            <th scope="col" className={th}>
              {s.col.results}
            </th>
            <th scope="col" className={th}>
              {s.col.record}
            </th>
            <th scope="col" className={th}>
              {s.col.length}
            </th>
            <th scope="col" className={`${th} pr-0`}>
              {s.col.play}
            </th>
          </tr>
        </thead>
        <tbody>
          {recent.slice(0, count).map((x) => {
            const xs = x.matches.flatMap((m) => played.get(m.matchId) ?? []);
            const mean = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
            return (
              <tr key={x.start} className="border-t border-border">
                <th scope="row" className="py-3 pr-6 text-left align-middle font-normal">
                  <button
                    type="button"
                    aria-label={s.open(date(x.start, 'medium'))}
                    onClick={() =>
                      open.matches({
                        ids: x.matches.map((m) => m.matchId),
                        label: `${s.col.date}, ${date(x.start, 'weekday')}`,
                      })
                    }
                    className="rounded text-left whitespace-nowrap hover:underline"
                  >
                    <span className="block font-medium first-letter:uppercase">
                      {date(x.start, 'weekday')}
                    </span>
                    <span className="block text-[13px] text-muted">
                      {date(x.start, 'time')} – {date(x.end, 'time')}
                    </span>
                  </button>
                </th>
                <td className="py-3 pr-6">
                  <MatchMarks rows={x.matches} size="md" />
                </td>
                <td className="pr-6 whitespace-nowrap">
                  {t.home.record(num(x.wins), num(x.losses))}
                </td>
                <td className="pr-6 whitespace-nowrap text-muted">{span(x.end - x.start)}</td>
                <td className="w-[24%]">
                  {mean === null ? (
                    <span className="text-muted">–</span>
                  ) : (
                    <span className="flex items-center gap-4">
                      <span className="w-6 text-right font-medium">{num(Math.round(mean))}</span>
                      <Rail
                        t={t}
                        value={mean}
                        low={Math.min(...xs)}
                        high={Math.max(...xs)}
                        band="range"
                        className="flex-1"
                      />
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {recent.length > count && (
        <button type="button" className="btn mt-4" onClick={() => setCount((c) => c + 24)}>
          {s.more}
        </button>
      )}
    </Section>
  );
}
