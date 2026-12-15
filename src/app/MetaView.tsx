import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import type { Relation } from '../meta/cells';
import { type MetaFilter, type MetaResult, NO_FILTER } from '../meta/compute';
import type { Hero } from '../meta/heroes';
import { type MetaRow, type MetaSort, presentMeta, sortRows } from '../meta/present';
import type { Drilldown } from './LabView';
import { type Assets, useAssets } from './useAssets';
import type { ImportState } from './useImport';
import { type MetaPeriod, PERIODS, useMeta } from './useMeta';

type Props = { t: Dictionary; importState: ImportState; onDrill: (d: Drilldown) => void };

const RELATIONS: readonly Relation[] = ['enemy', 'ally'];
const SORTS: readonly MetaSort[] = ['prudent', 'raw', 'matches'];
const locale = () => document.documentElement.lang || undefined;
const fmt = (v: number, digits = 0) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Entier signé avec le vrai signe moins ; arrondi d'abord, pour ne jamais afficher « −0 ». */
const signed = (v: number) => {
  const r = Math.round(v);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${fmt(Math.abs(r))}`;
};

interface Settings {
  period: MetaPeriod;
  filter: MetaFilter;
  sort: MetaSort;
}
/** Gardés pendant la session : revenir des Matchs (Alt+←) retrouve la même vue. */
let saved: Settings = { period: 90, filter: NO_FILTER, sort: 'prudent' };
let savedRelation: Relation = 'enemy';

export function MetaView({ t, importState, onDrill }: Props) {
  const [relation, setRelationRaw] = useState<Relation>(savedRelation);
  const [settings, setSettingsRaw] = useState<Settings>(saved);
  const [options, setOptions] = useState<MetaResult['options'] | null>(null);
  const assets = useAssets();
  const baseId = useId();
  // Version des données : ne change qu'à la fin d'un import, pas à chaque lot reçu.
  const version = useRef('');
  const setRelation = (r: Relation) => {
    savedRelation = r;
    setRelationRaw(r);
  };
  const setSettings = (s: Settings) => {
    saved = s;
    setSettingsRaw(s);
  };

  if (importState.status !== 'ready') {
    return (
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    );
  }

  // Flèches gauche/droite entre les onglets (motif ARIA « tabs »).
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = relation === 'enemy' ? 'ally' : 'enemy';
    setRelation(next);
    document.getElementById(`${baseId}-tab-${next}`)?.focus();
  };

  const c = importState.coverage;
  if (importState.activity === null || version.current === '')
    version.current = `${c.matches}|${c.withPlayers}`;

  return (
    <div className="mt-10">
      <FilterBar
        t={t}
        settings={settings}
        onChange={setSettings}
        options={options}
        assets={assets}
      />
      <div
        role="tablist"
        aria-label={t.meta.tabsLabel}
        className="mt-8 flex gap-6 border-b border-border"
      >
        {RELATIONS.map((r) => (
          <button
            key={r}
            id={`${baseId}-tab-${r}`}
            type="button"
            role="tab"
            aria-selected={relation === r}
            aria-controls={`${baseId}-panel`}
            tabIndex={relation === r ? 0 : -1}
            onClick={() => setRelation(r)}
            onKeyDown={onKey}
            className={`-mb-px border-b-2 pb-2.5 transition-colors duration-150 ${
              relation === r
                ? 'border-ivory text-ivory'
                : 'border-transparent text-muted hover:text-ivory'
            }`}
          >
            {t.meta.tabs[r]}
          </button>
        ))}
      </div>
      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${relation}`}
        className="pt-6"
      >
        <MetaPanel
          key={relation}
          t={t}
          accountId={importState.accountId}
          relation={relation}
          dataVersion={version.current}
          importing={importState.activity !== null}
          settings={settings}
          assets={assets}
          onOptions={setOptions}
          onDrill={onDrill}
        />
      </div>
    </div>
  );
}

/** Période, héros joué, rang et tri : des listes natives, au clavier comme à la souris. */
function FilterBar({
  t,
  settings,
  onChange,
  options,
  assets,
}: {
  t: Dictionary;
  settings: Settings;
  onChange: (s: Settings) => void;
  options: MetaResult['options'] | null;
  assets: Assets;
}) {
  const id = useId();
  const { period, filter, sort } = settings;
  const heroName = (h: number) => assets.heroes.get(h)?.name ?? t.meta.unknownHero(String(h));
  // Un choix absent de la nouvelle période reste affiché : la vue dira « aucun match ».
  const heroes = [
    ...new Set([...(options?.heroes ?? []), ...(filter.hero === null ? [] : [filter.hero])]),
  ].sort((a, b) => heroName(a).localeCompare(heroName(b)));
  const tiers = [
    ...new Set([...(options?.tiers ?? []), ...(filter.tier === null ? [] : [filter.tier])]),
  ].sort((a, b) => a - b);
  const select = 'mt-1 block rounded border border-border-strong bg-surface px-2 py-1.5 text-sm';
  const num = (v: string) => (v === '' ? null : Number(v));
  return (
    <fieldset>
      <legend className="sr-only">{t.meta.filters.label}</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <label className="text-sm text-muted" htmlFor={`${id}-period`}>
          {t.meta.filters.period}
          <select
            id={`${id}-period`}
            value={String(period)}
            onChange={(e) =>
              onChange({
                ...settings,
                period: e.target.value === 'patch' ? 'patch' : (Number(e.target.value) as 30 | 90),
              })
            }
            className={select}
          >
            {PERIODS.map((p) => (
              <option key={p} value={String(p)}>
                {p === 'patch' ? t.meta.filters.patch : t.meta.filters.days(fmt(p))}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-muted" htmlFor={`${id}-hero`}>
          {t.meta.filters.hero}
          <select
            id={`${id}-hero`}
            value={filter.hero ?? ''}
            onChange={(e) =>
              onChange({ ...settings, filter: { ...filter, hero: num(e.target.value) } })
            }
            className={select}
          >
            <option value="">{t.meta.filters.all}</option>
            {heroes.map((h) => (
              <option key={h} value={h}>
                {heroName(h)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-muted" htmlFor={`${id}-tier`}>
          {t.meta.filters.tier}
          <select
            id={`${id}-tier`}
            value={filter.tier ?? ''}
            onChange={(e) =>
              onChange({ ...settings, filter: { ...filter, tier: num(e.target.value) } })
            }
            className={select}
          >
            <option value="">{t.meta.filters.all}</option>
            {tiers.map((tier) => (
              <option key={tier} value={tier}>
                {assets.ranks.get(tier) ?? String(tier)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-muted" htmlFor={`${id}-sort`}>
          {t.meta.filters.sort}
          <select
            id={`${id}-sort`}
            value={sort}
            onChange={(e) => onChange({ ...settings, sort: e.target.value as MetaSort })}
            className={select}
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t.meta.sorts[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-3 max-w-2xl text-sm text-muted">{t.meta.filters.note}</p>
    </fieldset>
  );
}

function MetaPanel({
  t,
  accountId,
  relation,
  dataVersion,
  importing,
  settings,
  assets,
  onOptions,
  onDrill,
}: {
  t: Dictionary;
  accountId: number;
  relation: Relation;
  dataVersion: string;
  importing: boolean;
  settings: Settings;
  assets: Assets;
  onOptions: (o: MetaResult['options']) => void;
  onDrill: (d: Drilldown) => void;
}) {
  const [retry, setRetry] = useState(0);
  const state = useMeta(accountId, relation, dataVersion, retry, settings.period, settings.filter);
  const ready = state.status === 'ready' ? state : null;

  useEffect(() => {
    if (ready) onOptions(ready.result.options);
  }, [ready, onOptions]);

  if (state.status === 'loading') {
    return (
      <p className="text-muted" role="status" aria-live="polite">
        {state.total > 0 ? t.meta.loadingRefs(fmt(state.done), fmt(state.total)) : t.meta.loading}
      </p>
    );
  }
  if (state.status === 'no-patch') return <p className="text-muted">{t.meta.noPatch}</p>;
  if (state.status === 'error') {
    return (
      <div role="alert">
        <p>{t.meta.error}</p>
        <button
          type="button"
          onClick={() => setRetry((n) => n + 1)}
          className="mt-3 rounded border border-border-strong px-3 py-1.5 text-sm transition-colors duration-150 hover:bg-surface"
        >
          {t.meta.retry}
        </button>
      </div>
    );
  }

  if (state.result.groups.length === 0 && importing)
    return <p className="text-muted">{t.meta.waitingImport}</p>;
  const span =
    state.period === 'patch'
      ? t.meta.span.patch(
          new Date(state.since * 1000).toLocaleDateString(locale(), { dateStyle: 'medium' }),
        )
      : t.meta.span.days(fmt(state.period));
  const { filter } = settings;
  const filtered = filter.hero !== null || filter.tier !== null;
  const heroName = (h: number) => state.heroes.get(h)?.name ?? t.meta.unknownHero(String(h));
  const rowLabel = (row: MetaRow) =>
    [
      `${t.meta.drill[relation](heroName(row.hero))}, ${span}`,
      filter.hero !== null && `${t.meta.filters.hero} : ${heroName(filter.hero)}`,
      filter.tier !== null &&
        `${t.meta.filters.tier} : ${assets.ranks.get(filter.tier) ?? String(filter.tier)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <MetaTable
      t={t}
      relation={relation}
      result={state.result}
      heroes={state.heroes}
      span={span}
      filtered={filtered}
      sort={settings.sort}
      rowLabel={rowLabel}
      onDrill={(row) =>
        onDrill({
          ids: state.result.matchIds.get(row.hero) ?? [],
          label: rowLabel(row),
          source: 'meta',
        })
      }
    />
  );
}

export function MetaTable({
  t,
  relation,
  result,
  heroes,
  span,
  filtered,
  sort,
  rowLabel,
  onDrill,
}: {
  t: Dictionary;
  relation: Relation;
  result: MetaResult;
  heroes: Map<number, Hero>;
  span: string;
  filtered: boolean;
  sort: MetaSort;
  rowLabel: (row: MetaRow) => string;
  onDrill: (row: MetaRow) => void;
}) {
  if (result.groups.length === 0)
    return <p className="text-muted">{t.meta.noMatches(span, filtered)}</p>;
  const table = presentMeta(result);
  const rows = sortRows(table.rows, sort);
  const signals = table.rows.filter((r) => r.signal).length;

  return (
    <>
      <p className="max-w-2xl">{t.meta.level(signed(table.level), Math.abs(table.level) < 1)}</p>
      <p className="mt-1 max-w-2xl text-muted">
        {t.meta.scope(fmt(result.matches), span, fmt(result.excluded))}{' '}
        {signals === 0 ? t.meta.noSignal : t.meta.signals(fmt(signals))}
      </p>
      <table className="mt-8 w-full max-w-4xl border-collapse text-left">
        <caption className="sr-only">{t.meta.caption[relation]}</caption>
        <thead className="text-xs text-muted">
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-4 font-normal">
              {t.meta.col.hero}
            </th>
            <th
              scope="col"
              aria-sort={sort === 'matches' ? 'descending' : undefined}
              className="py-2 pr-4 text-right font-normal"
            >
              {t.meta.col.matches}
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-normal">
              {t.meta.col.wins}
            </th>
            <th
              scope="col"
              aria-sort={sort === 'raw' ? 'ascending' : undefined}
              className="py-2 pr-4 text-right font-normal"
            >
              {t.meta.col.delta}
            </th>
            <th scope="col" className="w-44 py-2 pr-4 font-normal">
              <span className="sr-only">{t.meta.col.chart}</span>
            </th>
            <th scope="col" className="py-2 font-normal">
              {t.meta.col.status}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row
              key={row.hero}
              t={t}
              row={row}
              hero={heroes.get(row.hero)}
              axis={table.axis}
              label={rowLabel(row)}
              onDrill={() => onDrill(row)}
            />
          ))}
        </tbody>
      </table>
      <p className="mt-6 max-w-2xl text-sm text-muted">
        {t.meta.method}
        {result.fallbacks > 0 && ` ${t.meta.fallbacks(fmt(result.fallbacks))}`}
      </p>
    </>
  );
}

function Row({
  t,
  row,
  hero,
  axis,
  label,
  onDrill,
}: {
  t: Dictionary;
  row: MetaRow;
  hero: Hero | undefined;
  axis: number;
  label: string;
  onDrill: () => void;
}) {
  const tone = row.signal ? (row.delta > 0 ? 'text-jade' : 'text-rose') : '';
  return (
    <tr className={`border-b border-border ${row.few ? 'text-muted' : ''}`}>
      <th scope="row" className="py-2 pr-4 font-normal">
        <span className="flex items-center gap-3">
          {hero?.icon ? (
            <img
              src={hero.icon}
              alt=""
              width={28}
              height={28}
              loading="lazy"
              className="size-7 rounded-sm"
            />
          ) : (
            <span className="size-7 rounded-sm bg-surface" aria-hidden="true" />
          )}
          {hero?.name ?? t.meta.unknownHero(String(row.hero))}
        </span>
      </th>
      <td className="py-2 pr-4 text-right">
        <button
          type="button"
          onClick={onDrill}
          aria-label={t.meta.openMatches(fmt(row.matches), label)}
          className="underline decoration-border-strong underline-offset-4 hover:decoration-ivory"
        >
          {fmt(row.matches)}
        </button>
      </td>
      <td className="py-2 pr-4 text-right">
        {fmt(row.wins)} <span className="text-muted">/ {fmt(row.expectedWins, 1)}</span>
      </td>
      <td className={`py-2 pr-4 text-right whitespace-nowrap ${tone}`}>
        {t.meta.points(signed(row.delta))}{' '}
        <span className="text-muted">
          [{signed(row.low)} ; {signed(row.high)}]
        </span>
      </td>
      <td className="py-2 pr-4">
        <Interval row={row} axis={axis} />
      </td>
      <td className={`py-2 ${row.signal ? tone : 'text-muted'}`}>
        {row.signal ? t.meta.signal : row.few ? t.meta.few : t.meta.exploratory}
      </td>
    </tr>
  );
}

/** Graphe en forêt : intervalle à 95 % et point estimé, zéro au centre. */
function Interval({ row, axis }: { row: MetaRow; axis: number }) {
  const W = 160;
  const x = (v: number) => (W / 2) * (1 + Math.max(-axis, Math.min(axis, v)) / axis);
  const color = row.signal
    ? row.delta > 0
      ? 'var(--color-jade)'
      : 'var(--color-rose)'
    : 'var(--color-muted)';
  return (
    <svg width={W} height={14} viewBox={`0 0 ${W} 14`} aria-hidden="true" className="block">
      <line x1={W / 2} x2={W / 2} y1={0} y2={14} stroke="var(--color-border-strong)" />
      <line x1={x(row.low)} x2={x(row.high)} y1={7} y2={7} stroke={color} strokeWidth={2} />
      <circle cx={x(row.delta)} cy={7} r={3.5} fill={color} />
    </svg>
  );
}
