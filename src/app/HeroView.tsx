// Dossier Héros unifié : rassemble profil, radar des 10 repères, matchups Meta
// et derniers matchs d'un héros en une seule vue cohérente, sans nouveau calcul.
import { useEffect, useMemo, useState } from 'react';
import {
  type BenchData,
  loadBenchData,
  type MetricSummary,
  summarize,
} from '../benchmarks/compute';
import type { Metric } from '../benchmarks/metrics';
import type { Dictionary } from '../i18n/fr';
import { profileSpec } from '../lab/profile';
import { type LabRow, runQuery } from '../lab/run';
import { presentMeta } from '../meta/present';
import { formatMetric, formatPct } from './BenchmarksView';
import { BenchRadar } from './BenchRadar';
import type { Drilldown } from './LabView';
import { num, pct, RateBar } from './labShared';
import { GameIcon } from './ui/GameIcon';
import { HeroCombobox } from './ui/HeroCombobox';
import { HeroPortrait } from './ui/HeroPortrait';
import { Icon } from './ui/Icon';
import { KpiTile } from './ui/Panel';
import { SignalBadge } from './ui/SignalBadge';
import { OverviewSkeleton } from './ui/Skeleton';
import { useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';
import { useMatches } from './useMatches';
import { useMeta } from './useMeta';

const DAYS = 90;
const locale = () => document.documentElement.lang || undefined;
const fmt = (v: number, digits = 0) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (v: number) => {
  const r = Math.round(v);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${fmt(Math.abs(r))}`;
};
const shortDate = (s: number) =>
  new Date(s * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
const duration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function HeroView({
  t,
  state,
  heroId,
  onSelectHero,
  onOpenBenchmarks,
  onOpenMeta,
  onDrill,
  onOpenMatch,
}: {
  t: Dictionary;
  state: ImportState;
  heroId: number | null;
  onSelectHero: (heroId: number) => void;
  onOpenBenchmarks: (heroId: number, metric?: Metric) => void;
  onOpenMeta: (heroId: number, relation?: 'enemy' | 'ally') => void;
  onDrill: (d: Drilldown) => void;
  onOpenMatch: (matchId: number) => void;
}) {
  if (state.status !== 'ready') {
    return (
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    );
  }
  return (
    <HeroDossier
      t={t}
      state={state}
      heroId={heroId}
      onSelectHero={onSelectHero}
      onOpenBenchmarks={onOpenBenchmarks}
      onOpenMeta={onOpenMeta}
      onDrill={onDrill}
      onOpenMatch={onOpenMatch}
    />
  );
}

function HeroDossier({
  t,
  state,
  heroId,
  onSelectHero,
  onOpenBenchmarks,
  onOpenMeta,
  onDrill,
  onOpenMatch,
}: {
  t: Dictionary;
  state: Extract<ImportState, { status: 'ready' }>;
  heroId: number | null;
  onSelectHero: (heroId: number) => void;
  onOpenBenchmarks: (heroId: number, metric?: Metric) => void;
  onOpenMeta: (heroId: number, relation?: 'enemy' | 'ally') => void;
  onDrill: (d: Drilldown) => void;
  onOpenMatch: (matchId: number) => void;
}) {
  const c = state.coverage;
  const version = `${c.matches}|${c.eligible}|${c.withPlayers}`;
  const assets = useAssets();
  const matches = useMatches(state.accountId, version);
  const [byHero, setByHero] = useState<{ rows: LabRow[]; overall: LabRow | null } | null>(null);
  const [bench, setBench] = useState<BenchData | null>(null);
  const [hoverMetric, setHoverMetric] = useState<Metric | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    void appDb()
      .then((db) => runQuery(db, { ...profileSpec(state.accountId), groupBy: ['hero'] }))
      .then((r) => current && setByHero({ rows: r.rows, overall: r.overall }));
    return () => {
      current = false;
    };
  }, [state.accountId, version]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    const now = Date.now();
    void appDb()
      .then((db) =>
        loadBenchData(db, state.accountId, Math.floor(now / 1000) - DAYS * 86_400, { now }),
      )
      .then((d) => current && setBench(d))
      .catch(() => current && setBench(null));
    return () => {
      current = false;
    };
  }, [state.accountId, c.matches, c.withItems]);

  const sortedHeroes = useMemo(
    () => [...(byHero?.rows ?? [])].sort((a, b) => b.matches - a.matches),
    [byHero],
  );
  const effectiveHeroId = heroId ?? sortedHeroes[0]?.keys[0] ?? null;

  const metaFilter = useMemo(() => ({ hero: effectiveHeroId, tier: null }), [effectiveHeroId]);
  const enemyMeta = useMeta(
    state.accountId,
    'enemy',
    `${c.matches}|${c.withPlayers}`,
    0,
    DAYS,
    metaFilter,
  );
  const allyMeta = useMeta(
    state.accountId,
    'ally',
    `${c.matches}|${c.withPlayers}`,
    0,
    DAYS,
    metaFilter,
  );

  if (byHero === null || matches === null) return <OverviewSkeleton label={t.meta.loading} />;
  if (effectiveHeroId === null) return <p className="mt-8 text-muted">{t.profile.none}</p>;

  const heroRow = byHero.rows.find((r) => r.keys[0] === effectiveHeroId) ?? null;
  const hero = assets.heroes.get(effectiveHeroId);
  const heroName = hero?.name ?? t.meta.unknownHero(String(effectiveHeroId));
  const benchRows = bench ? summarize(bench.points, effectiveHeroId) : [];
  const strong = benchRows.filter((r) => r.signal && r.pct.median > 50);
  const weak = benchRows.filter((r) => r.signal && r.pct.median < 50);

  const heroMatches = matches.filter((m) => m.heroId === effectiveHeroId);
  const recentHeroMatches = heroMatches.slice(0, 10);

  const enemyRows =
    enemyMeta.status === 'ready'
      ? presentMeta(enemyMeta.result)
          .rows.filter((r) => !r.few)
          .slice(0, 5)
      : [];
  const allyRows =
    allyMeta.status === 'ready'
      ? presentMeta(allyMeta.result)
          .rows.filter((r) => !r.few)
          .slice(0, 5)
      : [];

  const comboboxOptions = sortedHeroes
    .map((r) => {
      const id = r.keys[0];
      if (id === null || id === undefined) return null;
      return {
        id,
        name: assets.heroes.get(id)?.name ?? t.meta.unknownHero(String(id)),
        hero: assets.heroes.get(id),
        count: r.matches,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const rowTooltip = (r: MetricSummary) => (
    <>
      <p className="font-medium">{t.bench.metric[r.metric]}</p>
      <p className="mt-1 text-muted">
        {t.bench.col.value} : <span className="text-ivory">{formatMetric(r.metric, r.value)}</span>
      </p>
      <p className="text-muted">
        {t.bench.betterThan(formatPct(r.pct.median))} ·{' '}
        {t.bench.interval(formatPct(r.pct.low), formatPct(r.pct.high))}
      </p>
    </>
  );

  return (
    <div className="@container mt-5 space-y-4">
      {/* En-tête vedette du héros avec artwork de fond et sélecteur rapide */}
      <section
        aria-labelledby="hero-dossier-title"
        className="panel-hero relative overflow-hidden p-6"
      >
        {hero?.card && (
          <img
            src={hero.card}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 right-0 h-72 w-56 object-cover opacity-[0.15] [mask-image:linear-gradient(to_left,black_15%,transparent_100%)]"
          />
        )}
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <HeroPortrait hero={hero} size="lg" />
            <div>
              <h2 id="hero-dossier-title" className="text-2xl font-semibold tracking-[-0.035em]">
                {heroName}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {t.hero.subtitle(num(heroMatches.length))}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <HeroCombobox
              label={t.hero.switchHero}
              value={effectiveHeroId}
              options={comboboxOptions}
              searchPlaceholder={t.common.searchHero}
              noResultLabel={t.common.noHeroMatch}
              onChange={(id) => id !== null && onSelectHero(id)}
              className="min-w-48"
            />
            <button
              type="button"
              onClick={() => onOpenBenchmarks(effectiveHeroId)}
              className="btn h-9"
            >
              <Icon name="benchmarks" className="size-3.5" />
              {t.nav.benchmarks}
            </button>
            <button type="button" onClick={() => onOpenMeta(effectiveHeroId)} className="btn h-9">
              <Icon name="meta" className="size-3.5" />
              {t.nav.meta}
            </button>
            <button
              type="button"
              onClick={() =>
                onDrill({
                  ids: heroMatches.map((m) => m.matchId),
                  label: heroName,
                  source: 'hero',
                })
              }
              className="btn h-9"
            >
              <Icon name="matches" className="size-3.5" />
              {t.hero.allMatches}
            </button>
          </div>
        </div>

        {heroRow && (
          <dl className="relative mt-6 grid grid-cols-2 gap-x-8 gap-y-5 border-t border-border-subtle pt-5 @3xl:grid-cols-[1fr_1.2fr_1.4fr_1fr_1fr]">
            <KpiTile label={t.profile.matches} value={num(heroRow.matches)} />
            <KpiTile
              label={t.profile.winRate}
              value={pct(heroRow.winRate)}
              context={
                <>
                  <span className="block">
                    {t.profile.interval(pct(heroRow.low), pct(heroRow.high))}
                  </span>
                  <span className="mt-1.5 block">
                    <RateBar
                      row={heroRow}
                      reference={byHero.overall?.winRate ?? null}
                      width={140}
                      ticks
                    />
                  </span>
                </>
              }
            />
            <KpiTile
              label="K / D / A"
              value={
                <span className="text-[24px] whitespace-nowrap">
                  {num(heroRow.kills, 1)} / {num(heroRow.deaths, 1)} / {num(heroRow.assists, 1)}
                </span>
              }
              context={t.overview.perMatch}
            />
            <KpiTile label={t.profile.kda} value={num(heroRow.kda, 2)} />
            <KpiTile
              label={t.profile.soulsPerMin}
              value={num(heroRow.soulsPerMin)}
              icon={<GameIcon name="souls" className="h-3 w-2" />}
            />
          </dl>
        )}
      </section>

      {/* Radar des repères + Matchups Meta */}
      <div className="grid gap-4 @5xl:grid-cols-12">
        <section aria-labelledby="hero-radar-title" className="panel p-5 @5xl:col-span-6">
          <header className="flex items-baseline justify-between gap-4">
            <h2 id="hero-radar-title" className="text-[15px] font-semibold tracking-[-0.02em]">
              {t.hero.radarTitle(String(DAYS))}
            </h2>
            <button
              type="button"
              onClick={() => onOpenBenchmarks(effectiveHeroId)}
              className="text-xs text-muted underline decoration-border-strong underline-offset-4 hover:text-ivory"
            >
              {t.overview.toBenchmarks}
            </button>
          </header>
          {benchRows.length >= 3 ? (
            <div className="mt-3">
              <BenchRadar
                t={t}
                rows={benchRows}
                active={hoverMetric}
                onActive={setHoverMetric}
                onSelect={(m) => onOpenBenchmarks(effectiveHeroId, m)}
                tooltip={rowTooltip}
              />
              {(strong.length > 0 || weak.length > 0) && (
                <dl className="mt-4 grid gap-3 border-t border-border-subtle pt-3 text-xs sm:grid-cols-2">
                  {strong.length > 0 && (
                    <div>
                      <dt className="field-label">{t.bench.strengths}</dt>
                      <dd className="text-jade">
                        {strong.map((r) => t.bench.metricShort[r.metric]).join(', ')}
                      </dd>
                    </div>
                  )}
                  {weak.length > 0 && (
                    <div>
                      <dt className="field-label">{t.bench.weaknesses}</dt>
                      <dd className="text-rose">
                        {weak.map((r) => t.bench.metricShort[r.metric]).join(', ')}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">{t.hero.noBench}</p>
          )}
        </section>

        <section aria-labelledby="hero-meta-title" className="panel p-5 @5xl:col-span-6">
          <header className="flex items-baseline justify-between gap-4">
            <h2 id="hero-meta-title" className="text-[15px] font-semibold tracking-[-0.02em]">
              {t.hero.matchupsTitle(String(DAYS))}
            </h2>
            <button
              type="button"
              onClick={() => onOpenMeta(effectiveHeroId)}
              className="text-xs text-muted underline decoration-border-strong underline-offset-4 hover:text-ivory"
            >
              {t.overview.toMeta}
            </button>
          </header>

          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="field-label">{t.meta.tabs.enemy}</h3>
              {enemyRows.length === 0 ? (
                <p className="mt-2 text-xs text-muted">{t.hero.noMatchups}</p>
              ) : (
                <ul className="mt-2 divide-y divide-border-subtle text-[13px]">
                  {enemyRows.map((row) => {
                    const h = assets.heroes.get(row.hero);
                    return (
                      <li key={row.hero} className="flex items-center justify-between gap-2 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectHero(row.hero)}
                          className="flex min-w-0 items-center gap-2 text-left hover:underline"
                        >
                          <HeroPortrait hero={h} size="sm" />
                          <span className="truncate">{h?.name ?? String(row.hero)}</span>
                        </button>
                        <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                          {row.signal && (
                            <SignalBadge up={row.delta > 0}>{t.meta.signal}</SignalBadge>
                          )}
                          <span
                            className={
                              row.signal
                                ? row.delta > 0
                                  ? 'font-medium text-jade'
                                  : 'font-medium text-rose'
                                : 'text-muted'
                            }
                          >
                            {t.meta.points(signed(row.delta))}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div>
              <h3 className="field-label">{t.meta.tabs.ally}</h3>
              {allyRows.length === 0 ? (
                <p className="mt-2 text-xs text-muted">{t.hero.noMatchups}</p>
              ) : (
                <ul className="mt-2 divide-y divide-border-subtle text-[13px]">
                  {allyRows.map((row) => {
                    const h = assets.heroes.get(row.hero);
                    return (
                      <li key={row.hero} className="flex items-center justify-between gap-2 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectHero(row.hero)}
                          className="flex min-w-0 items-center gap-2 text-left hover:underline"
                        >
                          <HeroPortrait hero={h} size="sm" />
                          <span className="truncate">{h?.name ?? String(row.hero)}</span>
                        </button>
                        <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                          {row.signal && (
                            <SignalBadge up={row.delta > 0}>{t.meta.signal}</SignalBadge>
                          )}
                          <span
                            className={
                              row.signal
                                ? row.delta > 0
                                  ? 'font-medium text-jade'
                                  : 'font-medium text-rose'
                                : 'text-muted'
                            }
                          >
                            {t.meta.points(signed(row.delta))}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          <p className="mt-4 text-xs text-muted">{t.hero.matchupsNote}</p>
        </section>
      </div>

      {/* Derniers matchs joués sur ce héros */}
      <section aria-labelledby="hero-recent-title" className="panel p-5">
        <header className="flex items-baseline justify-between gap-4">
          <h2 id="hero-recent-title" className="text-[15px] font-semibold tracking-[-0.02em]">
            {t.hero.recentTitle(num(recentHeroMatches.length))}
          </h2>
          {heroMatches.length > recentHeroMatches.length && (
            <button
              type="button"
              onClick={() =>
                onDrill({
                  ids: heroMatches.map((m) => m.matchId),
                  label: heroName,
                  source: 'hero',
                })
              }
              className="text-xs text-muted underline decoration-border-strong underline-offset-4 hover:text-ivory"
            >
              {t.hero.allMatches}
            </button>
          )}
        </header>
        {recentHeroMatches.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t.overview.recentNone}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border-subtle text-[13px]">
            {recentHeroMatches.map((m) => {
              const win = m.outcome === 'win';
              const loss = m.outcome === 'loss';
              return (
                <li key={m.matchId}>
                  <button
                    type="button"
                    onClick={() => onOpenMatch(m.matchId)}
                    className={`group flex w-full items-center gap-4 px-3 py-2.5 text-left transition-colors hover:bg-raised/60 ${
                      win
                        ? 'shadow-[inset_3px_0_0_var(--color-jade)]'
                        : loss
                          ? 'shadow-[inset_3px_0_0_var(--color-rose)]'
                          : 'shadow-[inset_3px_0_0_var(--color-border-strong)]'
                    }`}
                  >
                    <span
                      className={`w-16 font-medium ${win ? 'text-jade' : loss ? 'text-rose' : 'text-muted'}`}
                    >
                      {t.matches.outcome[m.outcome]}
                    </span>
                    <span className="w-24 font-semibold tabular-nums">
                      {m.kills} / {m.deaths} / {m.assists}
                    </span>
                    <span className="w-20 text-muted tabular-nums">{duration(m.durationS)}</span>
                    <span className="flex-1 text-right text-muted tabular-nums">
                      {shortDate(m.startTime)}
                    </span>
                    <Icon
                      name="chevronRight"
                      className="size-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
