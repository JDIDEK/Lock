// Vue d'ensemble (F05, docs/06 §5) : niveau, chiffres clés, héros principaux et
// derniers résultats. Mêmes définitions et même code que le Lab.
import { useEffect, useMemo, useState } from 'react';
import type { Metric } from '../benchmarks/metrics';
import type { Dictionary } from '../i18n/fr';
import { profileSpec } from '../lab/profile';
import { type LabRow, runQuery } from '../lab/run';
import type { MatchRow } from '../matches/data';
import type { Relation } from '../meta/cells';
import { badgeLabel } from '../meta/heroes';
import {
  divisionProgress,
  loadPlayerRank,
  loadRankedSeasons,
  type PlayerRank,
  pointsChange,
  type RankedInterval,
  type RankPoint,
  rankChange,
  rankHistory,
  rankPoints,
  TOP_TIER,
} from '../overview/rank';
import { ordinalScale, pointsScale } from '../overview/rankScale';
import { recentDecided } from '../overview/summary';
import type { Drilldown } from './LabView';
import { num, pct, RateBar } from './labShared';
import type { View } from './navigation';
import { QuickSignals } from './QuickSignals';
import { ActivityHeatmap } from './ui/ActivityHeatmap';
import { GameIcon } from './ui/GameIcon';
import { HeroPortrait } from './ui/HeroPortrait';
import { Icon } from './ui/Icon';
import { DeltaPill, KpiTile } from './ui/Panel';
import { RankChart } from './ui/RankChart';
import { OverviewSkeleton } from './ui/Skeleton';
import { legibleColor, SURFACE } from './ui/tierColor';
import { type Assets, useAssets, useBigPatches } from './useAssets';
import { appDb, type ImportState } from './useImport';
import { useMatches } from './useMatches';

type Ready = Extract<ImportState, { status: 'ready' }>;
type RankWindow = '7' | '30' | 'all';

const RECENT = 20;
const TOP_HEROES = 6;

const date = (s: number) =>
  new Date(s * 1000).toLocaleDateString(document.documentElement.lang || undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export function OverviewView({
  t,
  state,
  onOpenView,
  onOpenHero,
  onOpenBenchMetric,
  onOpenMetaRelation,
  onDrill,
  onOpenMatch,
}: {
  t: Dictionary;
  state: Ready;
  onOpenView: (view: View) => void;
  onOpenHero?: (heroId: number) => void;
  onOpenBenchMetric?: (metric: Metric) => void;
  onOpenMetaRelation?: (relation: Relation, heroId: number) => void;
  /** Matchs d'un héros ou d'un jour, dans la vue Matchs. */
  onDrill: (d: Drilldown) => void;
  /** Un match ouvert dans la vue Matchs. */
  onOpenMatch: (matchId: number) => void;
}) {
  const c = state.coverage;
  // Recalculé quand les données du compte changent, pas à chaque événement d'import.
  const version = `${c.matches}|${c.eligible}|${c.withPlayers}`;
  const assets = useAssets();
  const patches = useBigPatches();
  const matches = useMatches(state.accountId, version);
  const [byHero, setByHero] = useState<{ rows: LabRow[]; overall: LabRow | null } | null>(null);
  const [rankWindow, setRankWindow] = useState<RankWindow>('all');

  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    void appDb()
      .then((db) => runQuery(db, { ...profileSpec(state.accountId), groupBy: ['hero'] }))
      .then((r) => {
        if (current) setByHero({ rows: r.rows, overall: r.overall });
      });
    return () => {
      current = false;
    };
  }, [state.accountId, version]);

  const [rank, setRank] = useState<{
    now: PlayerRank | null;
    history: RankPoint[];
    seasons: RankedInterval[];
  } | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    void appDb().then(async (db) => {
      const [now, history, seasons] = await Promise.all([
        loadPlayerRank(db, state.accountId, { now: Date.now() }),
        rankHistory(db, state.accountId),
        loadRankedSeasons(db),
      ]);
      if (current) setRank({ now, history, seasons });
    });
    return () => {
      current = false;
    };
  }, [state.accountId, version]);

  const recent = useMemo(() => recentDecided(matches ?? [], RECENT), [matches]);
  if (byHero === null || matches === null) return <OverviewSkeleton label={t.meta.loading} />;

  const overall = byHero.overall;
  if (overall === null) return <p className="mt-8 text-muted">{t.profile.none}</p>;
  const heroes = [...byHero.rows].sort((a, b) => b.matches - a.matches).slice(0, TOP_HEROES);
  const badge = rank?.now?.badge ?? null;
  const tierName = (tier: number) => assets.ranks.get(tier) ?? String(tier);
  const history = rank?.history ?? [];
  // Points de rang de la saison en cours si la reconstruction tient (docs/12), sinon des crans.
  const season = rank ? rankPoints(rank.history, rank.now?.anchor ?? null, rank.seasons) : null;
  const fullCurve = season?.points ?? history;
  const nowSec = Date.now() / 1000;
  const curve =
    rankWindow === 'all'
      ? fullCurve
      : fullCurve.filter((p) => p.t >= nowSec - Number(rankWindow) * 86_400);
  const scale =
    season && curve.length >= 2
      ? pointsScale(curve as (RankPoint & { points: number })[], season.season.subRankXp)
      : null;
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;
  // Affiché comme en jeu : rang et points dans la division, pas le total (docs/12 §4).
  const division = (points: number) => {
    const d = divisionProgress(points, season?.season.subRankXp ?? []);
    const shown = Math.floor(d.badge / 10) >= TOP_TIER ? null : d.badge;
    return { shown, text: t.overview.division(num(d.into), d.size === null ? null : num(d.size)) };
  };
  const lastPoints = season?.points.at(-1)?.points;
  /** Rang d'un match : celui des points sous Eternus (cohérent avec la division), sinon l'affiché. */
  const label = (p: RankPoint | undefined) =>
    p === undefined
      ? ''
      : badgeLabel(
          p.points === undefined ? p.badge : (division(p.points).shown ?? p.badge),
          assets.ranks,
        );
  const official = (tier: number) => assets.tierColors.get(tier);
  // Trait : 3:1 (WCAG 1.4.11) ; nom du rang en texte : 4,5:1.
  const lineColor = (tier: number) => {
    const c = official(tier);
    return c ? legibleColor(c) : undefined;
  };
  const rankColor = badge === null ? undefined : official(Math.floor(badge / 10));
  const heroName = (id: number | undefined) =>
    id === undefined ? '–' : (assets.heroes.get(id)?.name ?? t.meta.unknownHero(String(id)));
  const outcomeText = (o: RankPoint['outcome']) =>
    o === 'win' ? t.matches.outcome.win : o === 'loss' ? t.matches.outcome.loss : '';

  return (
    <div className="@container mt-6 space-y-4">
      <div className="grid gap-4 @4xl:grid-cols-12">
        <section
          aria-labelledby="rank-title"
          className="panel-hero relative flex flex-col overflow-hidden p-5 @4xl:col-span-4"
        >
          {rankColor && (
            // Halo de palier (docs/09 §3) : identité de rang, décoratif.
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -left-16 size-64 rounded-full opacity-[0.14] blur-2xl"
              style={{ background: `radial-gradient(circle, ${rankColor} 0%, transparent 70%)` }}
            />
          )}
          <p id="rank-title" className="field-label relative">
            {t.overview.rank}
          </p>
          <div className="relative mt-2 flex items-center gap-4">
            <LevelEmblem badge={badge} assets={assets} />
            <div className="min-w-0">
              <p
                className="text-[24px] leading-tight font-semibold tracking-[-0.03em]"
                style={rankColor ? { color: legibleColor(rankColor, SURFACE, 4.5) } : undefined}
              >
                {badge === null ? t.overview.noRank : badgeLabel(badge, assets.ranks)}
              </p>
              {lastPoints !== undefined && (
                <p className="mt-0.5 text-sm tabular-nums">{division(lastPoints).text}</p>
              )}
              {rank?.now && (
                <p className="mt-0.5 text-xs text-muted">
                  {rank.now.source === 'api'
                    ? t.overview.rankLive(rank.now.at === null ? null : date(rank.now.at))
                    : t.overview.rankLocal(rank.now.at === null ? null : date(rank.now.at))}
                </p>
              )}
            </div>
          </div>
          {history.length >= 2 && (
            <dl className="relative mt-auto grid grid-cols-2 gap-2 pt-5">
              {[7, 30].map((days) =>
                season ? (
                  <DeltaPill
                    key={days}
                    label={t.overview.rankDays(num(days))}
                    change={pointsChange(season.points, nowSec, days)}
                    short={(n) => t.overview.pointsShort(num(Math.abs(n)))}
                    spoken={(n) => t.overview.pointsSpoken(n, num(Math.abs(n)))}
                    empty={t.overview.rankNoMatch}
                  />
                ) : (
                  <DeltaPill
                    key={days}
                    label={t.overview.rankDays(num(days))}
                    change={rankChange(history, nowSec, days)}
                    short={t.overview.rankStepsShort}
                    spoken={t.overview.rankSteps}
                    empty={t.overview.rankNoMatch}
                  />
                ),
              )}
            </dl>
          )}
        </section>
        <section
          aria-labelledby="rank-chart-title"
          className="panel-hero min-w-0 p-5 @4xl:col-span-8"
        >
          <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="rank-chart-title" className="field-label mb-0">
                {season ? t.overview.rankHistoryPoints : t.overview.rankHistory}
              </h2>
              <p className="text-xs text-muted">{t.overview.rankHint}</p>
            </div>
            {fullCurve.length >= 2 && (
              <fieldset
                aria-label={t.overview.rankZoom}
                className="inline-flex h-7 rounded-md border border-border bg-ink/60 p-0.5"
              >
                {(
                  [
                    ['7', t.bench.daysShort('7')],
                    ['30', t.bench.daysShort('30')],
                    ['all', season ? t.overview.rankSeason : t.matches.filter.allModes],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={rankWindow === val}
                    onClick={() => setRankWindow(val)}
                    className={`rounded px-2 text-[11px] font-medium transition-colors ${
                      rankWindow === val ? 'bg-raised text-ivory' : 'text-muted hover:text-ivory'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </fieldset>
            )}
          </header>
          {curve.length >= 2 ? (
            <RankChart
              points={curve}
              scale={scale ?? ordinalScale(curve)}
              tierName={tierName}
              emblem={(tier) => assets.emblems.get(tier)}
              color={lineColor}
              dateLabel={date}
              patches={patches}
              patchLabel={t.common.patchShort}
              onSelect={(p) => {
                if (p.matchId !== undefined) onOpenMatch(p.matchId);
              }}
              label={
                season
                  ? t.overview.rankChartPoints(
                      num(curve.length),
                      label(curve[0]),
                      label(curve.at(-1)),
                    )
                  : t.overview.rankChart(
                      num(curve.length),
                      badgeLabel(curve[0]?.badge ?? 0, assets.ranks),
                      badgeLabel(curve.at(-1)?.badge ?? 0, assets.ranks),
                    )
              }
              tooltip={(p) => (
                <>
                  <p className="font-mono text-[11px] text-muted">{date(p.t)}</p>
                  <p className="mt-1 font-medium">{label(p)}</p>
                  {p.points !== undefined && p.delta != null && (
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums">
                      {t.overview.pointsMatch(signed(p.delta), division(p.points).text)}
                    </p>
                  )}
                  <p className="mt-1 flex items-center justify-between gap-2 text-muted">
                    <span className="truncate">{heroName(p.heroId)}</span>
                    {p.outcome !== 'other' && (
                      <span className={p.outcome === 'win' ? 'text-jade' : 'text-rose'}>
                        {outcomeText(p.outcome)}
                      </span>
                    )}
                  </p>
                  {p.matchId !== undefined && (
                    <p className="mt-1 text-[11px] text-faint">{t.common.clickToOpenMatch}</p>
                  )}
                </>
              )}
              describe={(p) =>
                [
                  date(p.t),
                  label(p),
                  ...(p.points !== undefined && p.delta != null
                    ? [t.overview.pointsMatch(signed(p.delta), division(p.points).text)]
                    : []),
                  heroName(p.heroId),
                  outcomeText(p.outcome),
                ].join(', ')
              }
            />
          ) : (
            <p className="py-6 text-sm text-muted">{t.overview.rankFew}</p>
          )}
        </section>
      </div>

      <section aria-labelledby="kpi-title" className="panel p-5">
        <h2 id="kpi-title" className="sr-only">
          {t.overview.kpi}
        </h2>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 @3xl:grid-cols-[1fr_1fr_1.6fr_1fr_1fr]">
          <KpiTile
            label={t.profile.matches}
            value={num(overall.matches)}
            context={
              c.firstMatchAt !== null && c.lastMatchAt !== null
                ? t.overview.period(date(c.firstMatchAt), date(c.lastMatchAt))
                : undefined
            }
          />
          <KpiTile
            label={t.profile.winRate}
            value={pct(overall.winRate)}
            context={
              <>
                <span className="block">
                  {t.profile.interval(pct(overall.low), pct(overall.high))}
                </span>
                <span className="mt-1.5 block">
                  <RateBar row={overall} reference={null} width={140} ticks />
                </span>
              </>
            }
          />
          <KpiTile
            label="K / D / A"
            value={
              <span className="text-[24px] whitespace-nowrap">
                {num(overall.kills, 1)} / {num(overall.deaths, 1)} / {num(overall.assists, 1)}
              </span>
            }
            context={t.overview.perMatch}
          />
          <KpiTile label={t.profile.kda} value={num(overall.kda, 2)} context={t.overview.kdaHint} />
          <KpiTile
            label={t.profile.soulsPerMin}
            value={num(overall.soulsPerMin)}
            icon={<GameIcon name="souls" className="h-3 w-2" />}
            context={t.overview.perMinute}
          />
        </dl>
      </section>

      <QuickSignals
        t={t}
        accountId={state.accountId}
        version={`${c.matches}|${c.withPlayers}`}
        benchVersion={`${c.matches}|${c.withItems}`}
        assets={assets}
        onOpen={onOpenView}
        onOpenBenchMetric={onOpenBenchMetric}
        onOpenMetaRelation={onOpenMetaRelation}
      />

      <ActivityHeatmap
        t={t}
        matches={matches}
        onSelectDay={(cell) =>
          onDrill({
            ids: cell.matchIds,
            label: date(cell.day),
            source: 'overview',
          })
        }
      />

      <div className="grid gap-4 @4xl:grid-cols-12">
        <HeroTable
          t={t}
          rows={heroes}
          overall={overall}
          assets={assets}
          total={byHero.rows.length}
          onOpenLab={() => onOpenView('lab')}
          onHero={(heroId) =>
            onOpenHero
              ? onOpenHero(heroId)
              : onDrill({
                  ids: (matches ?? []).filter((m) => m.heroId === heroId).map((m) => m.matchId),
                  label: heroName(heroId),
                  source: 'overview',
                })
          }
        />
        <RecentForm t={t} rows={recent} assets={assets} onOpen={onOpenMatch} />
      </div>
      <p className="max-w-2xl text-xs text-muted">{t.profile.scope}</p>
    </div>
  );
}

/** Emblème en grand ; une case vide si le niveau ou l'image manque. */
function LevelEmblem({ badge, assets }: { badge: number | null; assets: Assets }) {
  const emblem = badge === null ? undefined : assets.emblems.get(Math.floor(badge / 10));
  if (!emblem) return <span className="size-16 shrink-0 rounded-lg bg-raised" aria-hidden="true" />;
  return <img src={emblem} alt="" className="size-16 shrink-0 object-contain" />;
}

function HeroTable({
  t,
  rows,
  overall,
  assets,
  total,
  onOpenLab,
  onHero,
}: {
  t: Dictionary;
  rows: LabRow[];
  overall: LabRow;
  assets: Assets;
  total: number;
  onOpenLab: () => void;
  onHero: (heroId: number) => void;
}) {
  const th = 'h-8 pr-4 text-left font-normal text-muted';
  return (
    <section aria-labelledby="heroes-title" className="panel min-w-0 p-5 @4xl:col-span-7">
      <header className="flex items-baseline justify-between gap-4">
        <h2 id="heroes-title" className="text-[15px] font-semibold tracking-[-0.02em]">
          {t.overview.heroes}
        </h2>
        {total > rows.length && (
          <button
            type="button"
            onClick={onOpenLab}
            className="text-[13px] text-muted underline decoration-border-strong underline-offset-4 hover:text-ivory"
          >
            {t.overview.openLab}
          </button>
        )}
      </header>
      <table className="mt-3 w-full border-collapse text-[13px]">
        <caption className="sr-only">{t.overview.heroesCaption}</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className={th}>
              {t.matches.col.hero}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {t.overview.colWins}
            </th>
            <th scope="col" className={th}>
              <span className="sr-only">{t.overview.rateNote}</span>
            </th>
            <th scope="col" className={`${th} pr-0 text-right`}>
              {t.overview.colKda}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const id = r.keys[0] ?? null;
            const hero = id === null ? undefined : assets.heroes.get(id);
            const name = hero?.name ?? t.meta.unknownHero(String(id));
            return (
              <tr
                key={String(id)}
                className="group h-14 cursor-pointer border-b border-border-subtle last:border-0 hover:bg-raised/50"
                onClick={() => id !== null && onHero(id)}
              >
                <th scope="row" className="pr-4 text-left font-normal">
                  <button
                    type="button"
                    disabled={id === null}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (id !== null) onHero(id);
                    }}
                    title={t.overview.heroMatches(name)}
                    className="flex items-center gap-3 rounded-md text-left"
                  >
                    <HeroPortrait hero={hero} size="row" />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium group-hover:underline">
                        {name}
                      </span>
                      <span className="block text-xs text-muted">
                        {t.overview.matchCount(num(r.matches))}
                      </span>
                    </span>
                  </button>
                </th>
                <td className="pr-4 text-right leading-tight">
                  <span className="block font-medium">{pct(r.winRate)}</span>
                  <span className="block text-xs text-muted">
                    {pct(r.low)} – {pct(r.high)}
                  </span>
                </td>
                <td className="pr-4">
                  <RateBar row={r} reference={overall.winRate} width={160} ticks />
                </td>
                <td className="text-right font-medium">
                  <span className="inline-flex items-center justify-end gap-1.5">
                    {num(r.kda, 2)}
                    <Icon
                      name="chevronRight"
                      className="size-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100"
                    />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-muted">{t.overview.rateNote}</p>
    </section>
  );
}

/** Suite des derniers résultats, du plus récent au plus ancien : des faits, sans taux. */
function RecentForm({
  t,
  rows,
  assets,
  onOpen,
}: {
  t: Dictionary;
  rows: MatchRow[];
  assets: Assets;
  onOpen: (matchId: number) => void;
}) {
  const wins = rows.filter((r) => r.outcome === 'win').length;
  const losses = rows.length - wins;
  return (
    <section aria-labelledby="recent-title" className="panel p-5 @4xl:col-span-5">
      <header className="flex items-baseline justify-between gap-4">
        <h2 id="recent-title" className="text-[15px] font-semibold tracking-[-0.02em]">
          {t.overview.recent(num(rows.length))}
        </h2>
        {rows.length > 0 && (
          <p className="text-[13px] font-medium">
            <span aria-hidden="true">
              <span className="text-jade">
                {num(wins)} {t.overview.winShort}
              </span>
              <span className="text-muted"> · </span>
              <span className="text-rose">
                {num(losses)} {t.overview.lossShort}
              </span>
            </span>
            <span className="sr-only">{t.overview.recentLabel(num(wins), num(losses))}</span>
          </p>
        )}
      </header>
      {rows.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">{t.overview.recentNone}</p>
      ) : (
        <ol className="mt-4 grid grid-cols-5 gap-2">
          {rows.map((r) => {
            const hero = assets.heroes.get(r.heroId);
            const name = hero?.name ?? t.meta.unknownHero(String(r.heroId));
            const outcome = t.matches.outcome[r.outcome];
            const win = r.outcome === 'win';
            return (
              <li key={r.matchId} className="group relative">
                <button
                  type="button"
                  onClick={() => onOpen(r.matchId)}
                  aria-label={t.overview.openMatch(
                    name,
                    outcome,
                    `${r.kills}/${r.deaths}/${r.assists}`,
                  )}
                  className={`flex w-full flex-col items-center gap-1 rounded-lg bg-raised/60 pt-2 pb-1.5 transition-colors hover:bg-raised ${
                    win
                      ? 'shadow-[inset_0_-2px_0_var(--color-jade)]'
                      : 'shadow-[inset_0_-2px_0_var(--color-rose)]'
                  }`}
                >
                  <HeroPortrait hero={hero} />
                  <span
                    aria-hidden="true"
                    className={`text-[11px] font-medium ${win ? 'text-jade' : 'text-rose'}`}
                  >
                    {win ? t.overview.winShort : t.overview.lossShort}
                  </span>
                </button>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-40 -translate-x-1/2 rounded-lg border border-border bg-elevated px-3 py-2 text-xs shadow-[0_8px_24px_rgb(0_0_0/0.45)] group-focus-within:block group-hover:block"
                >
                  <p className="font-medium">{name}</p>
                  <p className="mt-0.5 text-muted tabular-nums">
                    {r.kills} / {r.deaths} / {r.assists} · {duration(r.durationS)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

const duration = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
