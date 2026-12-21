// Repères (docs/07 §3, docs/13 §5) : chaque statistique située parmi les joueurs du
// même héros, au même palier et le même mois ; puis match par match et dans la
// distribution, pour celle qu'on choisit.
import { useMemo, useState } from 'react';
import type { BenchPoint } from '../benchmarks/compute';
import { type MetricSummary, summarize } from '../benchmarks/compute';
import { DIMENSION_METRICS, DIMENSIONS, type Metric } from '../benchmarks/metrics';
import { useApp } from './AppContext';
import { Distribution, TimeChart } from './BenchCharts';
import { BenchRadar } from './BenchRadar';
import { num } from './format';
import { formatMetric, formatPct } from './metricText';
import type { Place } from './navigation';
import { HeroCombobox } from './ui/HeroCombobox';
import { MetricRow } from './ui/MetricRow';
import { LinkButton, Method, PageHeader, Section } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { Notice, Pending } from './ui/States';
import { type Bench, useBench } from './useBench';

/** Statistiques hors facettes : un résumé (KDA) et deux marqueurs de style. */
const STYLE: readonly Metric[] = ['kda', 'neutral_damage_per_min', 'healing_per_min'];

export default function BenchmarksView({ place }: { place: Place }) {
  const { t, assets, heroName, open } = useApp();
  const bench = useBench();
  const data = bench.status === 'ready' ? bench.value : null;
  const hero = place.hero ?? null;
  const options = useMemo(() => {
    const heroes = new Map(data?.heroes ?? []);
    // Un héros choisi puis sorti de la période reste affiché : la vue dit qu'il est vide.
    if (hero !== null && !heroes.has(hero)) heroes.set(hero, 0);
    return [...heroes]
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({ id, count, name: heroName(id), hero: assets.heroes.get(id) }));
  }, [data, hero, heroName, assets.heroes]);
  return (
    <>
      <PageHeader
        title={t.nav.benchmarks}
        subtitle={t.views.benchmarks}
        actions={
          <>
            <HeroCombobox
              label={t.bench.hero}
              value={hero}
              options={options}
              allLabel={t.bench.allHeroes}
              searchPlaceholder={t.common.searchHero}
              noResultLabel={t.common.noHeroMatch}
              onChange={(id) => open.update({ hero: id })}
            />
            <PeriodControl />
          </>
        }
      />
      {data ? (
        <Body data={data} hero={hero} metric={place.metric ?? 'net_worth_per_min'} />
      ) : bench.status !== 'ready' ? (
        <Pending t={t} resource={bench} rows={10} />
      ) : null}
    </>
  );
}

function Body({ data, hero, metric }: { data: Bench; hero: number | null; metric: Metric }) {
  const { t, since, heroName, open, period, setPeriod } = useApp();
  const [hover, setHover] = useState<Metric | null>(null);
  const points = useMemo(
    () => data.points.filter((p) => p.t >= (since ?? 0) && (hero === null || p.hero === hero)),
    [data, since, hero],
  );
  const rows = useMemo(() => summarize(points, hero), [points, hero]);
  const byMetric = new Map(rows.map((r) => [r.metric, r]));
  const chosen = useMemo(() => points.filter((p) => p.metric === metric), [points, metric]);
  if (rows.length === 0)
    return (
      <Notice
        title={t.bench.none}
        action={
          period === 'all' ? undefined : { label: t.states.widen, onClick: () => setPeriod('all') }
        }
      >
        {t.bench.noneBody}
      </Notice>
    );
  const group = (id: string, title: string, metrics: readonly Metric[]) => {
    const list = metrics.flatMap((m) => byMetric.get(m) ?? []);
    if (list.length === 0) return null;
    return (
      <section key={id} aria-labelledby={`bench-${id}`}>
        <h3 id={`bench-${id}`} className="pt-5 pb-1 text-[13px] text-muted">
          {title}
        </h3>
        <ul>
          {list.map((r) => (
            <MetricRow
              key={r.metric}
              row={r}
              selected={r.metric === metric}
              onHover={(on) => setHover(on ? r.metric : null)}
              onOpen={() => open.update({ metric: r.metric })}
            />
          ))}
        </ul>
      </section>
    );
  };
  const name = t.bench.metric[metric];
  // Une distribution n'existe que héros par héros : sans choix, le plus joué.
  const shown = hero ?? mostPlayed(chosen);
  return (
    <div className="space-y-12">
      <div className="grid items-start gap-x-14 gap-y-10 xl:grid-cols-2">
        <Section
          id="bench-title"
          title={hero === null ? t.bench.profileAll : t.bench.profileOf(heroName(hero))}
          hint={t.rail.legend}
          actions={
            hero !== null && (
              <LinkButton onClick={() => open.hero(hero)}>{t.bench.toDossier}</LinkButton>
            )
          }
        >
          {DIMENSIONS.map((d) => group(d, t.dims[d], DIMENSION_METRICS[d]))}
          {group('style', t.bench.style, STYLE)}
        </Section>
        <div className="space-y-10 xl:sticky xl:top-8">
          <Section id="time-title" title={t.bench.timeTitle(name)} hint={t.bench.timeNote}>
            <TimeChart metric={metric} points={chosen} />
          </Section>
          {shown !== undefined && (
            <Section id="dist-title" title={t.bench.distTitle(heroName(shown))}>
              <Distribution
                metric={metric}
                points={chosen.filter((p) => p.hero === shown)}
                data={data}
                hero={shown}
              />
            </Section>
          )}
        </div>
      </div>
      <Section id="glance-title" title={t.bench.glance}>
        <div className="flex justify-center pt-6">
          <BenchRadar
            t={t}
            rows={rows}
            active={hover}
            onActive={setHover}
            onSelect={(m) => open.update({ metric: m })}
            tooltip={(r: MetricSummary) => (
              <>
                <p className="font-medium">{t.bench.metric[r.metric]}</p>
                <p className="mt-1">{formatMetric(r.metric, r.value)}</p>
                <p className="text-muted">
                  {t.bench.betterThan(formatPct(r.pct.median))},{' '}
                  {t.bench.interval(formatPct(r.pct.low), formatPct(r.pct.high))}
                </p>
                <p className="text-muted">{t.bench.nMatches(num(r.n))}</p>
              </>
            )}
          />
        </div>
      </Section>
      {data.failed.length > 0 && (
        <p className="text-[13px] text-copper">{t.states.partial(num(data.failed.length))}</p>
      )}
      <Method title={t.meta.methodTitle}>
        <p>{t.bench.method}</p>
      </Method>
    </div>
  );
}

function mostPlayed(points: readonly BenchPoint[]): number | undefined {
  const counts = new Map<number, number>();
  for (const p of points) counts.set(p.hero, (counts.get(p.hero) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}
