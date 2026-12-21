// Dossier d'un héros (docs/13 §5) : mon jeu dessus, pas une fiche de statistiques.
// Ce qui va et ce qui coûte, face à mes pairs, à mes matchs d'avant, à un autre héros
// ou au rang au-dessus ; puis avec et contre qui, patch par patch, et les matchs à revoir.
import { type ReactNode, useMemo, useState } from 'react';
import { buildCoach } from '../analysis/coach';
import { compareDimensions, type ScoredMatch, splitWindows } from '../analysis/progression';
import { clusterOf } from '../analysis/sessions';
import { type BenchPoint, computeBench, summarize } from '../benchmarks/compute';
import { METRICS, type Metric } from '../benchmarks/metrics';
import { itemUsage } from '../builds/compute';
import type { MatchRow } from '../matches/data';
import type { Relation } from '../meta/cells';
import type { MetaResult } from '../meta/compute';
import { type MetaRow, presentMeta } from '../meta/present';
import { heroLines, isDecided, type Tally, tally } from '../overview/heroes';
import { clusteredMean } from '../stats/cluster';
import { useApp } from './AppContext';
import { headline } from './coachText';
import { date, num, pct, signed } from './format';
import type { Place } from './navigation';
import { type Resource, useResource } from './resource';
import { DeltaRail } from './ui/DeltaRail';
import { HeroCombobox } from './ui/HeroCombobox';
import { HeroPortrait } from './ui/HeroPortrait';
import { Img } from './ui/Img';
import { ItemTile } from './ui/ItemTile';
import { MatchLine } from './ui/MatchLine';
import { MatchMarks } from './ui/MatchMarks';
import { MetricRow } from './ui/MetricRow';
import { LinkButton, Said, Section } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { Rail, ShareRail } from './ui/Rail';
import { Segmented } from './ui/Segmented';
import { Notice, Pending } from './ui/States';
import { TrendRow } from './ui/TrendRow';
import { useItemAssets } from './useAssets';
import { type Bench, benchRows, useBench } from './useBench';
import { appDb } from './useImport';
import { useLineups } from './useLineups';
import { useMeta } from './useMeta';
import { usePurchases } from './usePurchases';

/** Fenêtre du dossier : un héros se joue moins souvent que l'ensemble. */
const WINDOW = 20;
const NO_ROWS: MatchRow[] = [];

export default function HeroView({ place }: { place: Place }) {
  const { t, assets, heroName, matches, since, open, period, setPeriod } = useApp();
  const rows = matches.status === 'ready' ? matches.value : NO_ROWS;
  const all = useMemo(() => heroLines(rows.filter(isDecided), new Map()), [rows]);
  const hero = place.hero ?? all[0]?.hero ?? null;
  const mine = useMemo(() => rows.filter((r) => r.heroId === hero && isDecided(r)), [rows, hero]);
  const inPeriod = useMemo(() => mine.filter((r) => r.startTime >= (since ?? 0)), [mine, since]);
  const bench = useBench();
  const h1 = 'text-[34px] leading-10 font-semibold tracking-[-0.045em]';

  if (matches.status !== 'ready' || hero === null)
    return (
      <>
        <h1 id="view-title" className={h1}>
          {t.nav.hero}
        </h1>
        {matches.status !== 'ready' ? (
          <Pending t={t} resource={matches} rows={8} />
        ) : (
          <Notice title={t.profile.none} />
        )}
      </>
    );

  const art = assets.heroes.get(hero);
  const options = all.map((h) => ({
    id: h.hero,
    count: h.n,
    name: heroName(h.hero),
    hero: assets.heroes.get(h.hero),
  }));
  if (!options.some((o) => o.id === hero))
    options.unshift({ id: hero, count: 0, name: heroName(hero), hero: art });
  return (
    <>
      <header className="relative -mx-10 -mt-8 mb-9 overflow-hidden px-10 pt-8 pb-7">
        {art?.background && (
          <Img
            src={art.background}
            alt=""
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-[52%] object-cover hero-backdrop object-[50%_30%] opacity-30"
          />
        )}
        {art?.card && (
          <Img
            src={art.card}
            alt=""
            className="pointer-events-none hero-art absolute top-0 right-40 h-[135%] min-[1440px]:right-72 w-auto object-contain object-top opacity-85 max-lg:hidden"
          />
        )}
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 max-w-[36rem]">
            <h1 id="view-title" className={h1}>
              {heroName(hero)}
            </h1>
            <Verdict hero={hero} bench={bench} mine={inPeriod} />
          </div>
          <div className="flex flex-col items-end gap-3">
            <HeroCombobox
              label={t.hero.switchHero}
              value={hero}
              options={options}
              searchPlaceholder={t.common.searchHero}
              noResultLabel={t.common.noHeroMatch}
              onChange={(id) => id !== null && open.hero(id)}
              className="w-52"
            />
            <PeriodControl />
          </div>
        </div>
        <Numbers rows={inPeriod} bench={bench} />
      </header>
      {inPeriod.length === 0 ? (
        <div className="space-y-12">
          <Notice
            title={mine.length ? t.states.noMatchTitle : t.hero.never(heroName(hero))}
            action={
              mine.length && period !== 'all'
                ? { label: t.states.widen, onClick: () => setPeriod('all') }
                : undefined
            }
          >
            {mine.length ? t.states.noMatchBody : t.hero.neverBody}
          </Notice>
          <Against hero={hero} />
        </div>
      ) : (
        <div className="space-y-12">
          <div className="grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Play hero={hero} rows={inPeriod} bench={bench} />
            <div className="space-y-12">
              <Trend hero={hero} bench={bench} />
              <Items hero={hero} rows={inPeriod} />
            </div>
          </div>
          <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
            <Matchups hero={hero} relation="enemy" />
            <Matchups hero={hero} relation="ally" />
          </div>
          <ByPatch rows={mine} bench={bench} />
          <Extremes rows={inPeriod} bench={bench} />
          <Section
            id="hero-recent-title"
            title={t.hero.recent}
            actions={
              <LinkButton
                onClick={() =>
                  open.matches({
                    ids: mine.map((r) => r.matchId),
                    label: t.hero.drill(heroName(hero)),
                  })
                }
              >
                {t.hero.allMatches(num(mine.length))}
              </LinkButton>
            }
          >
            <MatchMarks rows={mine.slice(0, 24)} size="md" className="pt-4" />
          </Section>
        </div>
      )}
    </>
  );
}

const heroPoints = (bench: Bench, hero: number, since: number | null) =>
  bench.points.filter((p) => p.hero === hero && p.t >= (since ?? 0));

const byMatch = (bench: Resource<Bench>): ReadonlyMap<number, ScoredMatch> =>
  new Map((bench.status === 'ready' ? bench.value.scored : []).map((s) => [s.matchId, s] as const));

/** Ce qui va et ce qui coûte, avec les seuils du Coach. */
function Verdict({
  hero,
  bench,
  mine,
}: {
  hero: number;
  bench: Resource<Bench>;
  mine: MatchRow[];
}) {
  const { t, heroName, since } = useApp();
  const value = bench.status === 'ready' ? bench.value : null;
  const said = useMemo(() => {
    if (!value) return null;
    const points = heroPoints(value, hero, since);
    const scored = value.scored.filter((s) => s.hero === hero);
    const { before, after } = splitWindows(scored, { kind: 'last', n: WINDOW }, 0);
    const trends = compareDimensions(before, after);
    return headline(
      t,
      { bench: value, trends, coach: buildCoach({ points, trends }), matchups: 'ready' },
      heroName,
    );
  }, [value, hero, since, t, heroName]);
  if (!said || mine.length === 0) return <p className="mt-2 h-12" />;
  return (
    <p className="mt-2 min-h-12 max-w-[30rem] text-[17px] leading-6 text-balance">
      <Said text={said.text} tones={said.tones} />
    </p>
  );
}

function Numbers({ rows, bench }: { rows: MatchRow[]; bench: Resource<Bench> }) {
  const { t } = useApp();
  const total = useMemo(() => tally(rows, byMatch(bench)), [rows, bench]);
  if (!total) return null;
  const facts: [string, ReactNode, string][] = [
    [
      t.profile.winRate,
      pct(total.rate.value),
      t.hero.rate(
        num(total.n),
        num(Math.round(100 * total.rate.low)),
        num(Math.round(100 * total.rate.high)),
      ),
    ],
    [
      t.home.heroPlay,
      total.play ? num(Math.round(total.play.mean)) : '–',
      total.play ? t.hero.playUnit : t.verdict.insufficient,
    ],
    [
      'KDA',
      num(total.kda, 1),
      `${num(total.kills, 1)} / ${num(total.deaths, 1)} / ${num(total.assists, 1)}`,
    ],
    [t.profile.soulsPerMin, num(total.soulsPerMin), t.overview.perMatch],
  ];
  return (
    <dl className="relative mt-6 flex flex-wrap gap-x-12 gap-y-4">
      {facts.map(([label, value, note]) => (
        <div key={label}>
          <dt className="text-[13px] text-muted">{label}</dt>
          <dd className="text-[26px] leading-8 font-semibold tracking-[-0.04em]">{value}</dd>
          <dd className="text-[13px] text-muted">{note}</dd>
        </div>
      ))}
    </dl>
  );
}

const COMPARE = ['none', 'before', 'hero', 'tier'] as const;
type Compare = (typeof COMPARE)[number];

const meanOf = (points: readonly BenchPoint[]): ReadonlyMap<Metric, number> => {
  const out = new Map<Metric, number>();
  for (const metric of METRICS) {
    const e = clusteredMean(
      points.filter((p) => p.metric === metric).map((p) => ({ value: p.pct, cluster: p.session })),
    );
    if (e && e.n >= 5) out.set(metric, e.mean);
  }
  return out;
};

/** Statistique par statistique ; le point creux change de sens selon la comparaison. */
function Play({ hero, rows, bench }: { hero: number; rows: MatchRow[]; bench: Resource<Bench> }) {
  const { t, assets, heroName, since, now, version, open } = useApp();
  const h = t.hero;
  const [compare, setCompare] = useState<Compare>('none');
  const [other, setOther] = useState<number | null>(null);
  const value = bench.status === 'ready' ? bench.value : null;
  const points = useMemo(() => (value ? heroPoints(value, hero, since) : []), [value, hero, since]);
  const summary = useMemo(() => summarize(points, hero), [points, hero]);
  const others = useMemo(
    () =>
      [...(value?.heroes ?? [])]
        .filter(([id, n]) => id !== hero && n >= 5)
        .sort((a, b) => b[1] - a[1])
        .map(([id, count]) => ({
          id,
          count,
          name: heroName(id),
          hero: assets.heroes.get(id),
        })),
    [value, hero, heroName, assets.heroes],
  );
  const versus = other !== null && other !== hero ? other : (others[0]?.id ?? null);

  // Le palier au-dessus demande ses propres distributions : chargées sur demande.
  const kept = useMemo(() => benchRows(rows, since ?? now, now, false), [rows, since, now]);
  const above = useResource(
    compare === 'tier' ? `above|${version}|${hero}|${kept.length}` : null,
    `above|${hero}`,
    async (report) => {
      const data = await computeBench(await appDb(), kept, {
        now: now * 1000,
        onProgress: report,
        tierShift: 1,
      });
      return meanOf(data.points);
    },
  );
  const hollow = useMemo<ReadonlyMap<Metric, number> | null>(() => {
    if (compare === 'before') {
      // Première moitié des matchs de la période contre la seconde.
      const times = [...new Set(points.map((p) => p.t))].sort((a, b) => a - b);
      const cut = times[Math.floor(times.length / 2)] ?? 0;
      return meanOf(points.filter((p) => p.t < cut));
    }
    if (compare === 'hero' && value && versus !== null)
      return meanOf(heroPoints(value, versus, since));
    if (compare === 'tier') return above.status === 'ready' ? above.value : null;
    return null;
  }, [compare, points, value, versus, since, above]);
  const legend = {
    none: h.legend.none,
    before: h.legend.before,
    hero: versus === null ? h.legend.noOther : h.legend.hero(heroName(versus)),
    tier: h.legend.tier,
  }[compare];
  return (
    <Section
      id="hero-play-title"
      title={h.play(heroName(hero))}
      hint={t.home.heroPlayHint}
      actions={<LinkButton onClick={() => open.benchmarks(hero)}>{h.toBenchmarks}</LinkButton>}
    >
      {bench.status !== 'ready' ? (
        <Pending t={t} resource={bench} rows={10} />
      ) : summary.length === 0 ? (
        <Notice title={h.noBench} />
      ) : (
        <>
          <div className="flex min-h-9 flex-wrap items-center gap-3 pt-3">
            <Segmented
              label={h.compareWith}
              hideLabel
              small
              value={compare}
              onChange={setCompare}
              options={COMPARE.map((c) => ({ value: c, label: h.compare[c] }))}
            />
            {compare === 'hero' && others.length > 0 && (
              <select
                aria-label={h.otherHero}
                value={versus ?? ''}
                onChange={(e) => setOther(Number(e.target.value))}
                className="field-select h-7"
              >
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.count})
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="pt-2 pb-1 text-[13px] text-muted">{legend}</p>
          {compare === 'tier' && above.status !== 'ready' && (
            <Pending t={t} resource={above} rows={1} />
          )}
          <ul>
            {summary.map((row) => (
              <MetricRow
                key={row.metric}
                row={row}
                hollow={hollow?.get(row.metric) ?? null}
                onOpen={() => open.benchmarks(hero, row.metric)}
              />
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

function Trend({ hero, bench }: { hero: number; bench: Resource<Bench> }) {
  const { t, open } = useApp();
  const trends = useMemo(() => {
    if (bench.status !== 'ready') return null;
    const scored = bench.value.scored.filter((s) => s.hero === hero);
    const { before, after } = splitWindows(scored, { kind: 'last', n: WINDOW }, 0);
    return compareDimensions(before, after);
  }, [bench, hero]);
  return (
    <Section
      id="hero-trend-title"
      title={t.nav.progress}
      hint={t.hero.trendHint(num(WINDOW))}
      actions={<LinkButton onClick={() => open.view('progress')}>{t.hero.allHeroes}</LinkButton>}
    >
      {trends ? (
        <ul>
          {trends.map((x) => (
            <TrendRow key={x.dimension} trend={x} />
          ))}
        </ul>
      ) : bench.status !== 'ready' ? (
        <Pending t={t} resource={bench} rows={5} />
      ) : null}
    </Section>
  );
}

const SHOWN = 4;

/** Les écarts les plus marqués des deux côtés, sans répéter un héros. */
function edges(rows: readonly MetaRow[]): MetaRow[] {
  const kept = rows.filter((r) => !r.few);
  if (kept.length <= 2 * SHOWN) return kept;
  return [...kept.slice(0, SHOWN), ...kept.slice(-SHOWN)];
}

function Matchups({ hero, relation }: { hero: number; relation: Relation }) {
  const { t, open } = useApp();
  const filter = useMemo(() => ({ hero, tier: null }), [hero]);
  const meta = useMeta(relation, filter);
  return (
    <Section
      id={`hero-${relation}-title`}
      title={relation === 'enemy' ? t.hero.enemies : t.hero.allies}
      hint={t.hero.matchupsHint}
      actions={<LinkButton onClick={() => open.meta(hero, relation)}>{t.hero.toMeta}</LinkButton>}
    >
      {meta.status !== 'ready' ? (
        <Pending t={t} resource={meta} rows={6} />
      ) : (
        <MatchupRows
          result={meta.value}
          rows={edges(presentMeta(meta.value).rows)}
          relation={relation}
        />
      )}
    </Section>
  );
}

export function MatchupRows({
  result,
  rows,
  relation,
}: {
  result: MetaResult;
  rows: MetaRow[];
  relation: Relation;
}) {
  const { t, assets, heroName, open } = useApp();
  if (rows.length === 0) return <p className="py-4 text-muted">{t.hero.noMatchups}</p>;
  const axis = Math.max(20, ...rows.map((r) => Math.min(60, Math.max(-r.low, r.high))));
  return (
    <ul>
      {rows.map((r) => {
        const tone = !r.signal ? 'neutral' : r.delta > 0 ? 'good' : 'bad';
        return (
          <li key={r.hero} className="border-b border-border">
            <button
              type="button"
              onClick={() =>
                open.matches({
                  ids: result.matchIds.get(r.hero) ?? [],
                  label: t.meta.drill[relation](heroName(r.hero)),
                })
              }
              className="group grid min-h-12 w-full grid-cols-[2rem_minmax(0,9rem)_minmax(0,1fr)_4.5rem] items-center gap-3 rounded text-left hover:bg-surface"
            >
              <HeroPortrait hero={assets.heroes.get(r.hero)} size="md" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-medium group-hover:underline">
                  {heroName(r.hero)}
                </span>
                <span className="block text-[13px] text-muted">
                  {t.home.record(num(r.wins), num(r.matches - r.wins))}
                </span>
              </span>
              <DeltaRail value={r.delta} low={r.low} high={r.high} axis={axis} tone={tone} />
              <span
                className={`text-right font-medium ${
                  tone === 'good' ? 'text-jade' : tone === 'bad' ? 'text-rose' : 'text-muted'
                }`}
              >
                {t.meta.points(signed(r.delta))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Un héros jamais joué : mes résultats quand il est en face ou à mes côtés. */
function Against({ hero }: { hero: number }) {
  const { t, heroName, matches, open } = useApp();
  const lineups = useLineups();
  const rows = matches.status === 'ready' ? matches.value.filter(isDecided) : [];
  const met = lineups.status === 'ready' ? lineups.value : null;
  const facing = rows.filter((r) => met?.get(r.matchId)?.enemies.includes(hero));
  const beside = rows.filter((r) => met?.get(r.matchId)?.allies.includes(hero));
  const overall = tally(rows, new Map());
  return (
    <Section id="against-title" title={t.hero.metTitle(heroName(hero))} hint={t.hero.metHint}>
      {lineups.status !== 'ready' ? (
        <Pending t={t} resource={lineups} rows={2} />
      ) : (
        <ul>
          {(
            [
              [t.meta.drill.enemy(heroName(hero)), facing],
              [t.meta.drill.ally(heroName(hero)), beside],
            ] as const
          ).map(([label, list]) => {
            const x = tally(list, new Map());
            return (
              <li
                key={label}
                className="grid min-h-12 grid-cols-[16rem_3.5rem_minmax(0,1fr)_7rem] items-center gap-4 border-b border-border"
              >
                <span>{label}</span>
                <span className="text-right font-medium">{x ? pct(x.rate.value) : '–'}</span>
                {x ? <ShareRail {...x.rate} reference={overall?.rate.value ?? null} /> : <span />}
                <span className="text-right">
                  {x && (
                    <LinkButton
                      icon={null}
                      onClick={() => open.matches({ ids: list.map((r) => r.matchId), label })}
                    >
                      {t.overview.matchCount(num(x.n))}
                    </LinkButton>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const PATCHES = 5;

/** Une ligne par intervalle entre deux gros patchs : des faits, sans attribuer l'écart au patch. */
function ByPatch({ rows, bench }: { rows: MatchRow[]; bench: Resource<Bench> }) {
  const { t, patches, now, open, heroName } = useApp();
  const lines = useMemo(() => {
    const scored = byMatch(bench);
    const cuts = [...patches].filter((p) => p <= now).sort((a, b) => b - a);
    return cuts
      .slice(0, PATCHES)
      .map((from, i) => {
        const to = cuts[i - 1] ?? now + 1;
        const list = rows.filter((r) => r.startTime >= from && r.startTime < to);
        return { from, to: i === 0 ? null : to, list, tally: tally(list, scored) };
      })
      .filter((l): l is typeof l & { tally: Tally } => l.tally !== null);
  }, [rows, bench, patches, now]);
  if (lines.length === 0) return null;
  const th = 'h-9 pr-6 text-left font-normal text-muted';
  return (
    <Section id="patch-title" title={t.hero.byPatch} hint={t.hero.byPatchHint}>
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            <th scope="col" className={`${th} w-64`}>
              {t.hero.patchCol}
            </th>
            <th scope="col" className={`${th} w-28`}>
              {t.overview.colMatches}
            </th>
            <th scope="col" className={th}>
              {t.overview.colWins}
            </th>
            <th scope="col" className={`${th} pr-0`}>
              {t.home.heroPlay}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const label =
              l.to === null
                ? t.hero.since(date(l.from, 'medium'))
                : t.hero.range(date(l.from), date(l.to, 'medium'));
            const play = l.tally.play;
            return (
              <tr key={l.from} className="h-12 border-t border-border">
                <th scope="row" className="pr-6 text-left font-medium">
                  {label}
                </th>
                <td className="pr-6">
                  <LinkButton
                    icon={null}
                    onClick={() =>
                      open.matches({
                        ids: l.list.map((r) => r.matchId),
                        label: `${heroName(l.list[0]?.heroId ?? 0)}, ${label}`,
                      })
                    }
                  >
                    {t.overview.matchCount(num(l.tally.n))}
                  </LinkButton>
                </td>
                <td className="pr-6">
                  <span className="flex items-center gap-4">
                    <span className="w-12 text-right font-medium">{pct(l.tally.rate.value)}</span>
                    <ShareRail {...l.tally.rate} reference={0.5} className="flex-1" />
                  </span>
                </td>
                <td>
                  {play ? (
                    <span className="flex items-center gap-4">
                      <span className="w-6 text-right font-medium">
                        {num(Math.round(play.mean))}
                      </span>
                      <Rail
                        t={t}
                        value={play.mean}
                        low={play.low}
                        high={play.high}
                        className="flex-1"
                      />
                    </span>
                  ) : (
                    <span className="text-[13px] text-muted">{t.hero.noRef}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

const ITEMS = 8;

function Items({ hero, rows }: { hero: number; rows: MatchRow[] }) {
  const { t, places, open } = useApp();
  const catalog = useItemAssets();
  const purchases = usePurchases(hero);
  const usage = useMemo(
    () =>
      purchases.status === 'ready'
        ? itemUsage(rows, purchases.value, null, (id) => clusterOf(places, id))
        : [],
    [purchases, rows, places],
  );
  return (
    <Section
      id="hero-items-title"
      title={t.nav.items}
      hint={t.hero.itemsHint}
      actions={<LinkButton onClick={() => open.items(hero)}>{t.hero.toItems}</LinkButton>}
    >
      {purchases.status !== 'ready' ? (
        <Pending t={t} resource={purchases} rows={2} />
      ) : usage.length === 0 ? (
        <p className="py-4 text-muted">{t.items.none}</p>
      ) : (
        <ul className="grid grid-cols-4 gap-x-4 gap-y-4 pt-4">
          {usage.slice(0, ITEMS).map((u) => {
            const asset = catalog.get(u.itemId);
            return (
              <li key={u.itemId} className="min-w-0">
                <ItemTile asset={asset} size="lg" />
                <span className="mt-1.5 block truncate text-[13px]" title={asset?.name}>
                  {asset?.name ?? t.matches.build.unknownItem(String(u.itemId))}
                </span>
                <span className="block text-[13px] text-muted">{pct(u.share.value)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const EXTREMES = 3;

/** Les matchs où j'ai le mieux et le moins bien joué, quel que soit le résultat. */
function Extremes({ rows, bench }: { rows: MatchRow[]; bench: Resource<Bench> }) {
  const { t } = useApp();
  const ranked = useMemo(() => {
    const scored = byMatch(bench);
    return rows
      .flatMap((r) => {
        const v = scored.get(r.matchId)?.overall;
        return v == null ? [] : [{ r, v }];
      })
      .sort((a, b) => b.v - a.v);
  }, [rows, bench]);
  if (ranked.length < 2 * EXTREMES) return null;
  const list = (id: string, title: string, xs: typeof ranked) => (
    <Section id={id} title={title}>
      <ul>
        {xs.map(({ r, v }) => (
          <MatchLine
            key={r.matchId}
            row={r}
            aside={
              <>
                {t.coach.percentile}{' '}
                <span className="font-medium text-ivory">{num(Math.round(v))}</span>
              </>
            }
          />
        ))}
      </ul>
    </Section>
  );
  return (
    <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
      {list('best-matches-title', t.hero.best, ranked.slice(0, EXTREMES))}
      {list('worst-matches-title', t.hero.worst, ranked.slice(-EXTREMES).reverse())}
    </div>
  );
}
