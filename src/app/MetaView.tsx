// Meta personnelle (docs/02) : contre qui et avec qui je gagne moins, ou plus, que
// d'habitude. L'écart est mesuré à mon propre niveau ; seul un signal prend une couleur.
import { useId, useMemo, useState } from 'react';
import { REFERENCE_MAX_DAYS, referenceStart } from '../domain/period';
import type { Relation } from '../meta/cells';
import type { MetaResult } from '../meta/compute';
import { type MetaRow, type MetaSort, presentMeta, sortRows } from '../meta/present';
import { useApp } from './AppContext';
import { num, signed } from './format';
import type { Place } from './navigation';
import { DeltaRail } from './ui/DeltaRail';
import { HeroCombobox } from './ui/HeroCombobox';
import { HeroPortrait } from './ui/HeroPortrait';
import { Icon } from './ui/Icon';
import { Method, PageHeader, Said } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { TONE_TEXT, type Tone } from './ui/Rail';
import { Segmented } from './ui/Segmented';
import { Notice, Pending } from './ui/States';
import { Tabs } from './ui/Tabs';
import { useMeta } from './useMeta';

const RELATIONS: readonly Relation[] = ['enemy', 'ally'];
const SORTS: readonly MetaSort[] = ['prudent', 'raw', 'matches'];

export default function MetaView({ place }: { place: Place }) {
  const { t, assets, heroName, since, now, open, matches } = useApp();
  const id = useId();
  const relation = place.relation ?? 'enemy';
  const hero = place.hero ?? null;
  const tier = place.tier ?? null;
  const filter = useMemo(() => ({ hero, tier }), [hero, tier]);
  const meta = useMeta(relation, filter);
  const options = meta.status === 'ready' ? meta.value.options : { heroes: [], tiers: [] };
  // Un choix absent de la nouvelle période reste affiché : la vue dira « aucun match ».
  const heroes = [...new Set([...options.heroes, ...(hero === null ? [] : [hero])])].sort((a, b) =>
    heroName(a).localeCompare(heroName(b)),
  );
  const tiers = [...new Set([...options.tiers, ...(tier === null ? [] : [tier])])].sort(
    (a, b) => a - b,
  );
  return (
    <>
      <PageHeader
        title={t.nav.meta}
        subtitle={t.views.meta}
        actions={
          <>
            <HeroCombobox
              label={t.meta.filters.hero}
              value={hero}
              options={heroes.map((h) => ({
                id: h,
                name: heroName(h),
                hero: assets.heroes.get(h),
              }))}
              allLabel={t.meta.filters.all}
              searchPlaceholder={t.common.searchHero}
              noResultLabel={t.common.noHeroMatch}
              onChange={(next) => open.update({ hero: next })}
            />
            <div>
              <label className="field-label mb-1.5" htmlFor={`${id}-tier`}>
                {t.meta.filters.tier}
              </label>
              <select
                id={`${id}-tier`}
                value={tier ?? ''}
                onChange={(e) =>
                  open.update({ tier: e.target.value === '' ? null : Number(e.target.value) })
                }
                className="field-select block"
              >
                <option value="">{t.meta.filters.all}</option>
                {tiers.map((x) => (
                  <option key={x} value={x}>
                    {assets.ranks.get(x) ?? String(x)}
                  </option>
                ))}
              </select>
            </div>
            <PeriodControl />
          </>
        }
      />
      <div className="border-b border-border">
        <Tabs
          id={id}
          label={t.meta.tabsLabel}
          value={relation}
          options={RELATIONS.map((r) => ({ value: r, label: t.meta.tabs[r] }))}
          onChange={(r) => open.update({ relation: r })}
        />
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${relation}`}>
        {since === null ? (
          <Notice title={t.meta.noPatch} />
        ) : matches.status === 'error' ? (
          <Pending t={t} resource={matches} rows={8} />
        ) : meta.status !== 'ready' ? (
          <Pending t={t} resource={meta} rows={8} />
        ) : (
          <Body
            place={place}
            relation={relation}
            result={meta.value}
            capped={referenceStart(since, now).capped}
          />
        )}
      </div>
    </>
  );
}

const toneOf = (row: MetaRow): Tone => (!row.signal ? 'neutral' : row.delta > 0 ? 'good' : 'bad');

function Body({
  place,
  relation,
  result,
  capped,
}: {
  place: Place;
  relation: Relation;
  result: MetaResult;
  capped: boolean;
}) {
  const { t, account, heroName, open, period, setPeriod, assets } = useApp();
  const m = t.meta;
  const [search, setSearch] = useState('');
  const table = useMemo(() => presentMeta(result), [result]);
  const sort = place.sort ?? 'prudent';
  const sorted = useMemo(() => sortRows(table.rows, sort), [table.rows, sort]);

  if (result.groups.length === 0) {
    const importing = account?.activity != null;
    const filtered = place.hero != null || place.tier != null;
    return (
      <Notice
        title={importing ? m.waitingImport : m.none}
        action={
          filtered
            ? { label: m.clear, onClick: () => open.update({ hero: null, tier: null }) }
            : period === 'all' || importing
              ? undefined
              : { label: t.states.widen, onClick: () => setPeriod('all') }
        }
      >
        {importing ? null : m.noneBody}
      </Notice>
    );
  }

  const q = search.trim().toLowerCase();
  const rows = q ? sorted.filter((r) => heroName(r.hero).toLowerCase().includes(q)) : sorted;
  const signals = table.rows.filter((r) => r.signal);
  const context = [
    place.hero != null && m.as(heroName(place.hero)),
    place.tier != null && (assets.ranks.get(place.tier) ?? String(place.tier)),
  ].filter(Boolean);
  const label = (r: MetaRow) => [m.drill[relation](heroName(r.hero)), ...context].join(', ');
  const drill = (r: MetaRow) =>
    open.matches({ ids: result.matchIds.get(r.hero) ?? [], label: label(r) });
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 pt-7 pb-8">
        <div className="max-w-2xl">
          <Verdict relation={relation} signals={signals} />
          <p className="mt-2 text-muted">
            {Math.abs(table.level) < 1 ? m.levelEven : m.level(signed(table.level))}
          </p>
        </div>
        <p className="text-[13px] text-muted">
          {m.basis(num(result.matches), num(result.excluded))}
          {capped && <span className="block">{t.period.capped}</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <Segmented
          label={m.filters.sort}
          hideLabel
          value={sort}
          options={SORTS.map((s) => ({ value: s, label: m.sortsShort[s], title: m.sorts[s] }))}
          onChange={(v) => open.update({ sort: v })}
        />
        <div className="relative">
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.searchHero}
            aria-label={t.common.searchHero}
            className="h-9 w-56 rounded-md border border-border-strong bg-surface pr-2.5 pl-8 text-[13px] placeholder:text-muted"
          />
        </div>
      </div>
      <Rows
        rows={rows}
        axis={table.axis}
        sort={sort}
        relation={relation}
        label={label}
        onDrill={drill}
      />
      {rows.length === 0 && <p className="py-6 text-muted">{t.common.noHeroMatch}</p>}
      <p className="pt-4 text-[13px] text-muted">{m.legend}</p>
      <div className="pt-8">
        <Method title={m.methodTitle}>
          <p>
            {m.method}
            {result.fallbacks > 0 && ` ${m.fallbacks(num(result.fallbacks))}`}
          </p>
          <p>{m.filters.note}</p>
          {capped && <p>{m.cappedNote(num(REFERENCE_MAX_DAYS))}</p>}
        </Method>
      </div>
    </>
  );
}

/** Une phrase : le signal le plus fort, ou l'absence de signal, qui est aussi un résultat. */
function Verdict({ relation, signals }: { relation: Relation; signals: MetaRow[] }) {
  const { t, heroName } = useApp();
  const v = t.meta.verdict;
  const top = [...signals].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  const tone = top && (top.delta > 0 ? 'good' : 'bad');
  return (
    <h2 className="text-[22px] leading-8 font-semibold tracking-[-0.025em]">
      {!top ? (
        v.none[relation]
      ) : (
        <Said
          text={v[relation](
            heroName(top.hero),
            num(Math.abs(Math.round(top.delta))),
            top.delta > 0,
          )}
          tones={[undefined, tone]}
        />
      )}
      {signals.length > 1 && ` ${v.others(num(signals.length - 1), signals.length - 1)}`}
    </h2>
  );
}

function Rows({
  rows,
  axis,
  sort,
  relation,
  label,
  onDrill,
}: {
  rows: MetaRow[];
  axis: number;
  sort: MetaSort;
  relation: Relation;
  label: (row: MetaRow) => string;
  onDrill: (row: MetaRow) => void;
}) {
  const { t, assets, heroName, open } = useApp();
  const m = t.meta;
  const th = 'h-10 font-normal text-muted';
  if (rows.length === 0) return null;
  return (
    <table className="w-full table-fixed border-collapse">
      <caption className="sr-only">{m.caption[relation]}</caption>
      <thead className="sticky top-0 z-[1] bg-ink">
        <tr>
          <th scope="col" className={`${th} w-[24%] text-left`}>
            {m.col.hero}
          </th>
          <th
            scope="col"
            aria-sort={sort === 'matches' ? 'descending' : undefined}
            className={`${th} w-[11%] pr-6 text-right`}
          >
            {m.col.matches}
          </th>
          <th scope="col" className={`${th} w-[17%] pr-8 text-left`}>
            {m.col.wins}
          </th>
          <th scope="col" className={`${th} relative`}>
            <span className="sr-only">{m.col.chart}</span>
            <Axis axis={axis} />
          </th>
          <th
            scope="col"
            aria-sort={sort === 'raw' ? 'ascending' : undefined}
            className={`${th} w-[14%] text-right`}
          >
            {m.col.delta}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const tone = toneOf(r);
          return (
            <tr
              key={r.hero}
              className={`h-12 border-t border-border hover:bg-surface ${r.few ? 'text-muted' : ''}`}
            >
              <th scope="row" className="text-left font-normal">
                <button
                  type="button"
                  onClick={() => open.hero(r.hero)}
                  className="group flex max-w-full items-center gap-3 rounded"
                >
                  <HeroPortrait hero={assets.heroes.get(r.hero)} size="md" />
                  <span className="truncate font-medium group-hover:underline">
                    {heroName(r.hero)}
                  </span>
                </button>
              </th>
              <td className="pr-6 text-right">
                <button
                  type="button"
                  onClick={() => onDrill(r)}
                  aria-label={m.openMatches(num(r.matches), label(r))}
                  className="rounded underline decoration-border-strong underline-offset-4 hover:decoration-ivory"
                >
                  {num(r.matches)}
                </button>
              </td>
              <td className="pr-8 whitespace-nowrap">
                {num(r.wins)}{' '}
                <span className="text-muted">{m.expected(num(r.expectedWins, 1))}</span>
              </td>
              <td>
                <DeltaRail value={r.delta} low={r.low} high={r.high} axis={axis} tone={tone} />
              </td>
              <td className="text-right leading-tight">
                <span className={`block ${TONE_TEXT[tone]}`}>{m.points(signed(r.delta))}</span>
                <span className="block text-[13px] text-muted">
                  {tone !== 'neutral' ? m.signal : r.few ? m.few : null}
                  <span className="sr-only">
                    {` ${m.tipDelta(signed(r.delta), signed(r.low), signed(r.high))}`}
                  </span>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Graduations de l'axe commun, au-dessus des rails. */
function Axis({ axis }: { axis: number }) {
  return (
    <span aria-hidden="true" className="absolute inset-x-0 top-2.5 block h-5 text-[13px]">
      {[-axis, -axis / 2, 0, axis / 2, axis].map((v, i) => (
        <span
          key={v}
          className={`absolute ${i === 0 ? '' : i === 4 ? '-translate-x-full' : '-translate-x-1/2'}`}
          style={{ left: `${i * 25}%` }}
        >
          {v === 0 ? '0' : signed(v)}
        </span>
      ))}
    </span>
  );
}
