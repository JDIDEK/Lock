// Objets (docs/13 §5) : ce que j'achète avec un héros, quand, et ce que font les autres.
// Un taux de victoire brut par objet serait trompeur (un objet cher s'achète surtout
// quand on gagne) : seul l'écart aux autres acheteurs du même objet est montré.
import { type ReactNode, useMemo, useState } from 'react';
import { clusterOf } from '../analysis/sessions';
import {
  type ItemUsage,
  itemUsage,
  overlookedItems,
  PHASES,
  type Purchase,
  phaseOf,
} from '../builds/compute';
import { type ItemPopulation, loadItemPopulation } from '../builds/reference';
import type { MatchRow } from '../matches/data';
import { heroLines, isDecided } from '../overview/heroes';
import { useApp } from './AppContext';
import { clock, num, pct, signed } from './format';
import type { Place } from './navigation';
import { useResource } from './resource';
import { DeltaRail } from './ui/DeltaRail';
import { HeroCombobox } from './ui/HeroCombobox';
import { ItemTile } from './ui/ItemTile';
import { LinkButton, Method, PageHeader, Section } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { ShareRail } from './ui/Rail';
import { Skeleton } from './ui/Skeleton';
import { Notice, Pending } from './ui/States';
import { useItemAssets } from './useAssets';
import { appDb } from './useImport';
import { usePurchases } from './usePurchases';

const NO_ROWS: MatchRow[] = [];
/** Objets montrés par phase avant « Tous les objets ». */
const FOLD = 6;

export default function ItemsView({ place }: { place: Place }) {
  const { t, assets, heroName, matches, since, open, period, setPeriod } = useApp();
  const rows = matches.status === 'ready' ? matches.value : NO_ROWS;
  const inPeriod = useMemo(
    () => rows.filter((r) => isDecided(r) && r.startTime >= (since ?? 0)),
    [rows, since],
  );
  const lines = useMemo(() => heroLines(rows.filter(isDecided), new Map()), [rows]);
  const hero = place.hero ?? lines[0]?.hero ?? null;
  const mine = useMemo(() => inPeriod.filter((r) => r.heroId === hero), [inPeriod, hero]);
  const purchases = usePurchases(hero);
  const known = mine.filter((r) => r.hasItems).length;
  return (
    <>
      <PageHeader
        title={t.nav.items}
        subtitle={t.views.items}
        actions={
          <>
            <HeroCombobox
              label={t.items.hero}
              value={hero}
              options={lines.map((h) => ({
                id: h.hero,
                count: h.n,
                name: heroName(h.hero),
                hero: assets.heroes.get(h.hero),
              }))}
              searchPlaceholder={t.common.searchHero}
              noResultLabel={t.common.noHeroMatch}
              onChange={(id) => id !== null && open.update({ hero: id })}
            />
            <PeriodControl />
          </>
        }
      />
      {matches.status !== 'ready' ? (
        <Pending t={t} resource={matches} rows={8} />
      ) : hero !== null && purchases.status !== 'ready' ? (
        <Pending t={t} resource={purchases} rows={8} />
      ) : hero === null || purchases.status !== 'ready' || known === 0 ? (
        <Notice
          title={t.items.none}
          action={
            period === 'all'
              ? undefined
              : { label: t.states.widen, onClick: () => setPeriod('all') }
          }
        />
      ) : (
        <Body key={hero} hero={hero} rows={mine} purchases={purchases.value} />
      )}
    </>
  );
}

function Body({
  hero,
  rows,
  purchases,
}: {
  hero: number;
  rows: MatchRow[];
  purchases: Purchase[];
}) {
  const { t, assets, now, version, places, heroName, open } = useApp();
  const i = t.items;
  const catalog = useItemAssets();
  // Référence : mêmes paliers que mes matchs, sur les mêmes jours.
  const scope = useMemo(() => {
    const tiers = rows.flatMap((r) => (r.averageBadge ? [Math.floor(r.averageBadge / 10)] : []));
    return tiers.length === 0
      ? null
      : {
          hero,
          minTier: Math.min(...tiers),
          maxTier: Math.max(...tiers),
          since: Math.min(...rows.map((r) => r.startTime)),
        };
  }, [rows, hero]);
  const population = useResource<ItemPopulation | null>(
    `items|${version}|${hero}|${rows.length}|${scope?.since ?? 0}`,
    `items|${hero}`,
    async () => (scope ? loadItemPopulation(await appDb(), scope, { now: now * 1000 }) : null),
  );
  const ref = population.status === 'ready' ? population.value : null;
  const usage = useMemo(
    () => itemUsage(rows, purchases, ref, (id) => clusterOf(places, id)),
    [rows, purchases, ref, places],
  );
  const total = usage[0]?.total ?? 0;
  const missed = useMemo(() => overlookedItems(usage, ref, total), [usage, ref, total]);
  const name = (id: number) => catalog.get(id)?.name ?? t.matches.build.unknownItem(String(id));
  const tier = (n: number) => assets.ranks.get(n) ?? String(n);
  const tiers = !scope
    ? ''
    : scope.minTier === scope.maxTier
      ? tier(scope.minTier)
      : i.tiers(tier(scope.minTier), tier(scope.maxTier));
  return (
    <div className="space-y-12">
      {population.status === 'error' && <Pending t={t} resource={population} />}
      <Section
        id="bought-title"
        title={i.with(heroName(hero))}
        hint={`${i.count(num(total))} ${ref ? i.ref(tiers) : ''}`}
        actions={<LinkButton onClick={() => open.hero(hero)}>{t.bench.toDossier}</LinkButton>}
      >
        <UsageTable usage={usage} name={name} waiting={population.status === 'loading'} />
        <p className="pt-3 text-[13px] text-muted">{i.legend}</p>
      </Section>
      {ref && (
        <Section id="missed-title" title={i.overlooked} hint={i.overlookedHint}>
          {missed.length === 0 ? (
            <p className="py-4 text-muted">{i.overlookedNone}</p>
          ) : (
            <ul className="grid gap-x-14 lg:grid-cols-2">
              {missed.map((m) => (
                <li
                  key={m.itemId}
                  className="flex min-h-14 items-center gap-3 border-b border-border"
                >
                  <ItemTile asset={catalog.get(m.itemId)} />
                  <span className="min-w-0 flex-1 truncate font-medium">{name(m.itemId)}</span>
                  <span className="text-right text-[13px] text-muted">
                    {i.overlookedText(pct(m.mine / total), pct(m.population))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      <Method title={t.meta.methodTitle}>
        <p>{i.method}</p>
      </Method>
    </div>
  );
}

function UsageTable({
  usage,
  name,
  waiting,
}: {
  usage: ItemUsage[];
  name: (id: number) => string;
  /** Référence des autres joueurs en cours de lecture. */
  waiting: boolean;
}) {
  const { t } = useApp();
  const i = t.items;
  const [all, setAll] = useState(false);
  const groups = PHASES.map(({ id }) => ({
    id,
    list: usage.filter((u) => u.timing && phaseOf(u.timing.mean) === id).sort((a, b) => b.n - a.n),
  }));
  // Un seul match ne donne pas d'intervalle par session : l'achat reste compté.
  const rare = usage.filter((u) => !u.timing).length;
  const hidden = groups.reduce((a, g) => a + Math.max(0, g.list.length - FOLD), 0);
  const th = 'h-9 pr-6 text-left font-normal text-muted';
  return (
    <>
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            <th scope="col" className={`${th} w-[25%]`}>
              {i.col.item}
            </th>
            <th scope="col" className={`${th} w-[24%]`}>
              {i.col.share}
            </th>
            <th scope="col" className={`${th} w-[18%]`}>
              {i.col.when}
            </th>
            <th scope="col" className={`${th} w-[11%]`}>
              {i.col.result}
            </th>
            <th scope="col" className={`${th} pr-0`}>
              {i.col.gap}
            </th>
          </tr>
        </thead>
        {groups.map((g) =>
          g.list.length === 0 ? null : (
            <tbody key={g.id}>
              <tr>
                <th
                  scope="colgroup"
                  colSpan={5}
                  className="pt-5 pb-2 text-left text-[13px] font-normal text-muted"
                >
                  {i.phases[g.id]}
                </th>
              </tr>
              {(all ? g.list : g.list.slice(0, FOLD)).map((u) => (
                <UsageRow key={u.itemId} u={u} name={name(u.itemId)} waiting={waiting} />
              ))}
            </tbody>
          ),
        )}
      </table>
      {rare > 0 && all && <p className="pt-3 text-[13px] text-muted">{i.rare(num(rare))}</p>}
      {hidden > 0 && (
        <button type="button" className="btn mt-4" onClick={() => setAll((v) => !v)}>
          {all ? i.fold : i.all}
        </button>
      )}
    </>
  );
}

/** Demi-axe de l'écart, en points : au-delà, l'intervalle est de toute façon illisible. */
const AXIS = 40;

function UsageRow({ u, name, waiting }: { u: ItemUsage; name: string; waiting: boolean }) {
  const { t, open } = useApp();
  const i = t.items;
  const catalog = useItemAssets();
  const e = u.excess;
  const delta = e ? -e.excess : 0;
  const half = e ? 1.96 * e.se : 0;
  const tone = !e?.signal ? 'neutral' : delta > 0 ? 'good' : 'bad';
  let when: ReactNode = null;
  if (u.timing) {
    const gap = u.populationTiming ? u.timing.mean - u.populationTiming : null;
    // Écart d'horaire affiché seulement si l'intervalle exclut l'heure des autres.
    const clear =
      gap !== null &&
      u.populationTiming !== null &&
      (u.timing.low > u.populationTiming || u.timing.high < u.populationTiming);
    when = (
      <>
        <span className="block font-medium">{clock(u.timing.mean)}</span>
        {gap !== null && (
          <span className="block text-[13px] text-muted">
            {!clear || Math.abs(gap) < 20
              ? i.timingSame
              : gap < 0
                ? i.earlier(clock(-gap))
                : i.later(clock(gap))}
          </span>
        )}
      </>
    );
  }
  return (
    <tr className="h-14 border-t border-border">
      <th scope="row" className="pr-6 text-left font-normal">
        <button
          type="button"
          onClick={() => open.matches({ ids: u.matchIds, label: i.openMatches(name) })}
          title={i.openMatches(name)}
          className="group flex max-w-full items-center gap-3 rounded text-left"
        >
          <ItemTile asset={catalog.get(u.itemId)} />
          <span className="truncate font-medium group-hover:underline">{name}</span>
        </button>
      </th>
      <td className="pr-6">
        <span className="flex items-center gap-4">
          <span className="w-11 shrink-0 text-right font-medium">{pct(u.share.value)}</span>
          <ShareRail {...u.share} reference={u.populationShare} className="flex-1" />
          <span className="sr-only">
            {u.populationShare !== null && `${i.col.others} ${pct(u.populationShare)}`}
          </span>
        </span>
      </td>
      <td className="pr-6 leading-tight">{when}</td>
      <td className="pr-6 whitespace-nowrap">{t.home.record(num(u.wins), num(u.losses))}</td>
      <td>
        {e && e.matches >= 10 ? (
          <span className="flex items-center gap-4">
            <DeltaRail
              value={delta}
              low={delta - half}
              high={delta + half}
              axis={AXIS}
              tone={tone}
              className="flex-1"
            />
            <span
              className={`w-24 text-right text-[13px] ${
                tone === 'good'
                  ? 'font-medium text-jade'
                  : tone === 'bad'
                    ? 'font-medium text-rose'
                    : 'text-muted'
              }`}
            >
              {tone === 'neutral' ? i.noGap : t.meta.points(signed(delta))}
              <span className="sr-only">
                {`, ${t.meta.tipDelta(signed(delta), signed(delta - half), signed(delta + half))}`}
              </span>
            </span>
          </span>
        ) : waiting ? (
          <Skeleton className="h-4 w-full" />
        ) : (
          <span className="block text-right text-[13px] text-muted">
            {u.wins + u.losses < 10 ? t.verdict.insufficient : i.noRef}
          </span>
        )}
      </td>
    </tr>
  );
}
