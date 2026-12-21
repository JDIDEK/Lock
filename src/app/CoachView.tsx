// Coach local (docs/13 §3) : trois priorités au plus, chacune avec son constat, sa
// référence, sa solidité, une piste à vérifier et ses matchs. Si rien n'est établi,
// la vue le dit au lieu d'inventer une faiblesse.
import { useMemo } from 'react';
import {
  COACH_MIN_MATCHES,
  type Finding,
  GOAL_MIN_MATCHES,
  type Goal,
  goalProgress,
  type MetricFinding,
} from '../analysis/coach';
import { closeGoal, deleteGoal, loadGoals, startGoal } from '../analysis/goals';
import type { RatedMetric } from '../benchmarks/metrics';
import { useAccount, useApp } from './AppContext';
import { findingRow } from './coachText';
import { date, num, rank100, signed } from './format';
import { useResource } from './resource';
import { Icon } from './ui/Icon';
import { Figure, LinkButton, Method, PageHeader, Section } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { Rail, TONE_TEXT } from './ui/Rail';
import { Notice, Pending } from './ui/States';
import { appDb } from './useImport';
import { type Insight, useInsight } from './useInsight';

type Goals = {
  list: Goal[];
  change: (run: 'start' | 'close' | 'delete', x: Goal | MetricFinding) => void;
};

function useGoals(): Goals {
  const account = useAccount();
  const goals = useResource(`goals|${account.accountId}`, `goals|${account.accountId}`, async () =>
    loadGoals(await appDb(), account.accountId),
  );
  return {
    list: goals.status === 'ready' ? goals.value : [],
    change: (run, x) => {
      void (async () => {
        const db = await appDb();
        const nowSec = Math.floor(Date.now() / 1000);
        if (run === 'start') await startGoal(db, account.accountId, x as MetricFinding, nowSec);
        else if (run === 'close') await closeGoal(db, (x as Goal).id, nowSec);
        else await deleteGoal(db, (x as Goal).id);
        goals.refresh();
      })();
    },
  };
}

export default function CoachView() {
  const { t } = useApp();
  const insight = useInsight();
  const goals = useGoals();
  return (
    <>
      <PageHeader title={t.nav.coach} subtitle={t.views.coach} actions={<PeriodControl />} />
      {insight.status === 'ready' ? (
        <Report insight={insight.value} goals={goals} />
      ) : (
        <Pending t={t} resource={insight} rows={6} />
      )}
    </>
  );
}

function Report({ insight, goals }: { insight: Insight; goals: Goals }) {
  const { t, open } = useApp();
  const { coach, bench } = insight;
  const c = t.coach;
  return (
    <div className="space-y-12">
      <Section
        id="priorities-title"
        title={c.priorities}
        hint={
          coach.matches >= COACH_MIN_MATCHES
            ? c.basis(num(coach.matches), num(coach.tested))
            : undefined
        }
      >
        {coach.priorities.length > 0 ? (
          <ol>
            {coach.priorities.map((f) => (
              <Priority key={f.id} finding={f} goals={goals} />
            ))}
          </ol>
        ) : coach.matches < COACH_MIN_MATCHES ? (
          <Notice title={c.fewTitle}>
            {c.fewBody(num(COACH_MIN_MATCHES))}{' '}
            {t.states.needMore(num(coach.matches), num(COACH_MIN_MATCHES))}
          </Notice>
        ) : (
          <Notice title={c.noneTitle}>{c.noneBody}</Notice>
        )}
        {bench.failed.length > 0 && (
          <p className="pt-2 text-[13px] text-copper">
            {t.states.partial(num(bench.failed.length))}
          </p>
        )}
        {insight.matchups === 'error' && (
          <p className="pt-2 text-[13px] text-copper">{t.coach.matchupsFailed}</p>
        )}
      </Section>

      <Section id="goals-title" title={c.goals}>
        {goals.list.length === 0 ? (
          <p className="max-w-xl py-4 text-muted">{c.goalsNone}</p>
        ) : (
          <ul>
            {goals.list.map((g) => (
              <GoalRow key={g.id} goal={g} insight={insight} goals={goals} />
            ))}
          </ul>
        )}
      </Section>

      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <Section id="strengths-title" title={c.strengths}>
          {coach.strengths.length === 0 ? (
            <p className="py-4 text-muted">{c.strengthsNone}</p>
          ) : (
            <ul>
              {coach.strengths.map((f) => (
                <BriefFinding key={f.id} f={f} tone="good" />
              ))}
            </ul>
          )}
        </Section>
        {coach.pending.length > 0 && (
          <Section id="pending-title" title={c.pending}>
            <ul>
              {coach.pending.map((f) => (
                <BriefFinding key={f.id} f={f} tone="neutral" />
              ))}
            </ul>
            <p className="pt-3 text-[13px] text-muted">{c.pendingHint}</p>
          </Section>
        )}
      </div>

      <Method title={c.how}>
        <ul className="list-disc space-y-1.5 pl-4">
          {c.howItems.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <LinkButton onClick={() => open.view('settings')}>{t.settings.method}</LinkButton>
      </Method>
    </div>
  );
}

/** Constat court d'une statistique, pour les points forts et les écarts à confirmer. */
function BriefFinding({ f, tone }: { f: MetricFinding; tone: 'good' | 'neutral' }) {
  const { t, heroName, open } = useApp();
  const row = findingRow(t, f, heroName);
  return (
    <li className="border-b border-border">
      <button
        type="button"
        onClick={() => open.benchmarks(f.hero, f.metric)}
        className="group grid w-full grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-center gap-6 rounded py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block font-medium group-hover:underline">{row.title}</span>
          <span className="block text-[13px] text-muted">
            {t.coach.pendingRow(row.value, num(f.n))}
          </span>
        </span>
        <Rail t={t} value={f.mean} low={f.low} high={f.high} tone={tone} />
      </button>
    </li>
  );
}

/** Solidité en deux crans, fondée sur la p-valeur corrigée et l'effectif. */
const strongEvidence = (f: Finding): boolean =>
  f.kind === 'metric'
    ? f.q < 0.01 && f.n >= 30
    : f.kind === 'trend'
      ? f.trend.q < 0.01
      : f.group.q < 0.01 && f.n >= 30;

function Priority({ finding: f, goals }: { finding: Finding; goals: Goals }) {
  const { t, heroName, open, matches } = useApp();
  const c = t.coach;
  const row = findingRow(t, f, heroName);
  const lead =
    f.kind === 'metric'
      ? c.metric[f.metric as RatedMetric].lead
      : f.kind === 'trend'
        ? c.trendLead
        : c.matchupLead(heroName(f.hero));
  const tracked =
    f.kind === 'metric' &&
    goals.list.some((g) => g.closedAt === null && g.metric === f.metric && g.hero === f.hero);
  const sessions =
    f.kind === 'metric'
      ? f.sessions
      : f.kind === 'trend'
        ? f.trend.estimate.before.clusters + f.trend.estimate.after.clusters
        : null;
  // Pour une tendance, les matchs à revoir sont les 30 derniers.
  const recent = matches.status === 'ready' ? matches.value : [];
  const ids =
    f.kind === 'trend' ? recent.slice(0, f.trend.nAfter).map((r) => r.matchId) : f.matchIds;
  const same = f.kind === 'trend' ? f.trend.sameHeroes : null;
  return (
    <li className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-6 border-b border-border py-7">
      <Figure value={row.value} unit={row.unit} tone="bad" />
      <div className="grid gap-x-12 gap-y-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <h3 className="text-[19px] leading-7 font-semibold tracking-[-0.025em]">{row.title}</h3>
          <p className="mt-1 max-w-prose text-muted">
            {row.fact} {same !== null && c.trendMix(signed(same))}
          </p>
          {f.kind === 'metric' && f.improving && (
            <p className={`mt-1 ${TONE_TEXT.good}`}>
              <span aria-hidden="true">▲ </span>
              {c.improving[f.dimension]}
            </p>
          )}
          <div className="mt-4 max-w-md">
            {f.kind === 'metric' ? (
              <Rail t={t} value={f.mean} low={f.low} high={f.high} tone="bad" />
            ) : f.kind === 'trend' ? (
              <Rail
                t={t}
                value={f.trend.estimate.after.mean}
                low={f.trend.estimate.after.low}
                high={f.trend.estimate.after.high}
                before={f.trend.estimate.before.mean}
                tone="bad"
              />
            ) : null}
          </div>
          <p className="mt-2 text-[13px] text-muted">
            <span className="text-ivory">
              {c.evidence}
              {t.common.colon}
              {(strongEvidence(f) ? c.solid.high : c.solid.medium).toLowerCase()}
            </span>
            {' · '}
            {sessions === null
              ? t.overview.matchCount(num(f.n))
              : c.evidenceText(num(f.n), num(sessions))}
          </p>
        </div>
        <div className="min-w-0">
          <p className="field-label">{c.lead}</p>
          <p className="max-w-prose">{lead}</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            {f.kind === 'metric' &&
              (tracked ? (
                <span className="inline-flex h-8 items-center gap-1.5 text-[13px] text-muted">
                  <Icon name="check" className="size-3.5" />
                  {c.following}
                </span>
              ) : (
                <button type="button" className="btn" onClick={() => goals.change('start', f)}>
                  <Icon name="target" className="size-3.5" />
                  {c.follow}
                </button>
              ))}
            {ids.length > 0 && (
              <LinkButton onClick={() => open.matches({ ids, label: row.title })}>
                {f.kind === 'metric' ? c.seeMatches(num(ids.length)) : c.seeAll}
              </LinkButton>
            )}
            {f.kind === 'metric' && (
              <LinkButton onClick={() => open.benchmarks(f.hero, f.metric)}>
                {c.seeMetric}
              </LinkButton>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

const SPARK = { w: 260, h: 44 };

function GoalRow({ goal, insight, goals }: { goal: Goal; insight: Insight; goals: Goals }) {
  const { t, heroName, open } = useApp();
  const c = t.coach;
  const p = useMemo(() => goalProgress(goal, insight.bench.points), [goal, insight]);
  const words = c.metric[goal.metric as RatedMetric];
  const title = `${words?.weak ?? t.bench.metric[goal.metric]}${
    goal.hero === null ? '' : ` ${c.onHero(heroName(goal.hero))}`
  }`;
  const closed = goal.closedAt !== null;
  const x = (i: number) => 5 + (i / Math.max(1, p.since.length - 1)) * (SPARK.w - 10);
  const y = (v: number) => 4 + (1 - v / 100) * (SPARK.h - 8);
  const verdict =
    p.verdict === 'waiting'
      ? c.goalWaiting(num(Math.max(1, GOAL_MIN_MATCHES - p.n)))
      : p.verdict === 'better'
        ? c.goalBetter
        : p.verdict === 'worse'
          ? c.goalWorse
          : c.goalUnclear;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-8 border-b border-border py-5">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-[13px] text-muted">
          {c.goalStart(rank100(goal.baselinePct), date(goal.createdAt, 'medium'))}
          {p.median !== null && `. ${c.goalNow(rank100(p.median), num(p.n))}`}
        </p>
        <p
          className={`mt-1 text-[13px] ${
            p.verdict === 'better'
              ? 'font-medium text-jade'
              : p.verdict === 'worse'
                ? 'font-medium text-rose'
                : 'text-ivory'
          }`}
        >
          {closed && goal.closedAt !== null ? c.goalClosed(date(goal.closedAt, 'medium')) : verdict}
        </p>
      </div>
      <svg
        role="img"
        aria-label={c.goalChart(num(p.n))}
        width={SPARK.w}
        height={SPARK.h}
        className="shrink-0"
      >
        <line x1={0} x2={SPARK.w} y1={y(50)} y2={y(50)} stroke="var(--color-border-strong)" />
        <line
          x1={0}
          x2={SPARK.w}
          y1={y(goal.baselinePct)}
          y2={y(goal.baselinePct)}
          stroke="var(--color-muted)"
          strokeDasharray="3 4"
        />
        {p.since.map((s, i) => (
          <circle key={s.matchId} cx={x(i)} cy={y(s.pct)} r={3} fill="var(--color-ivory)" />
        ))}
      </svg>
      <div className="flex gap-4">
        {p.since.length > 0 && (
          <LinkButton
            icon={null}
            onClick={() => open.matches({ ids: p.since.map((s) => s.matchId), label: title })}
          >
            {c.seeAll}
          </LinkButton>
        )}
        <LinkButton icon={null} onClick={() => goals.change(closed ? 'delete' : 'close', goal)}>
          {closed ? c.goalDelete : c.goalClose}
        </LinkButton>
      </div>
    </li>
  );
}
