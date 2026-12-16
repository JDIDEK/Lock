import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import type { Relation } from '../meta/cells';
import { type MetaFilter, type MetaResult, NO_FILTER } from '../meta/compute';
import type { Hero } from '../meta/heroes';
import { type MetaRow, type MetaSort, presentMeta, sortRows } from '../meta/present';
import type { Drilldown } from './LabView';
import { ChartTooltip } from './ui/ChartTooltip';
import { HeroPortrait } from './ui/HeroPortrait';
import { KpiTile } from './ui/Panel';
import { Segmented } from './ui/Segmented';
import { NeutralBadge, SignalBadge } from './ui/SignalBadge';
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
    <div className="@container mt-5 space-y-4">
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
        className="inline-flex h-9 rounded-lg border border-border-strong p-0.5"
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
            className={`rounded-md px-4 text-[13px] transition-colors duration-150 ${
              relation === r ? 'bg-raised font-medium text-ivory' : 'text-muted hover:text-ivory'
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
        className="space-y-4"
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
  const select = 'field-select mt-1.5 block';
  const num = (v: string) => (v === '' ? null : Number(v));
  return (
    <fieldset>
      <legend className="sr-only">{t.meta.filters.label}</legend>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <Segmented
          label={t.meta.filters.period}
          value={String(period) as '30' | '90' | 'patch'}
          options={PERIODS.map((p) => ({
            value: String(p) as '30' | '90' | 'patch',
            label: p === 'patch' ? t.meta.filters.patchShort : t.bench.daysShort(fmt(p)),
          }))}
          onChange={(v) =>
            onChange({ ...settings, period: v === 'patch' ? 'patch' : (Number(v) as 30 | 90) })
          }
        />
        <label className="field-label mb-0" htmlFor={`${id}-hero`}>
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
        <label className="field-label mb-0" htmlFor={`${id}-tier`}>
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
        <Segmented
          label={t.meta.filters.sort}
          value={sort}
          options={SORTS.map((s) => ({ value: s, label: t.meta.sortsShort[s] }))}
          onChange={(v) => onChange({ ...settings, sort: v })}
        />
      </div>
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
  const signals = table.rows.filter((r) => r.signal);
  const heroName = (h: number) => heroes.get(h)?.name ?? t.meta.unknownHero(String(h));

  return (
    <>
      <section aria-label={t.overview.kpi} className="panel p-5">
        <dl className="grid gap-x-8 gap-y-6 @2xl:grid-cols-3">
          <KpiTile
            label={t.meta.levelLabel}
            value={Math.abs(table.level) < 1 ? t.meta.even : t.meta.points(signed(table.level))}
            context={t.meta.levelHint}
          />
          <KpiTile
            label={t.meta.analysed}
            value={fmt(result.matches)}
            context={`${span}, ${t.meta.excluded(fmt(result.excluded))}`}
          />
          <KpiTile
            label={t.meta.signalsLabel}
            value={fmt(signals.length)}
            context={signals.length === 0 ? t.meta.noSignal : t.meta.someSignals}
          />
        </dl>
        {signals.length > 0 && (
          <ul
            className="mt-5 flex flex-wrap gap-2 border-t border-border-subtle pt-4"
            aria-label={t.meta.signalsLabel}
          >
            {signals.map((row) => (
              <li key={row.hero}>
                <button
                  type="button"
                  onClick={() => onDrill(row)}
                  aria-label={t.meta.openMatches(fmt(row.matches), rowLabel(row))}
                  className={`flex items-center gap-2 rounded-lg py-1 pr-3 pl-1 transition-colors ${
                    row.delta > 0 ? 'bg-jade-tint' : 'bg-rose-tint'
                  } hover:bg-raised`}
                >
                  <HeroPortrait hero={heroes.get(row.hero)} size="sm" />
                  <span className="font-medium">{heroName(row.hero)}</span>
                  <span className={`tabular-nums ${row.delta > 0 ? 'text-jade' : 'text-rose'}`}>
                    <span aria-hidden="true">{row.delta > 0 ? '▲ ' : '▼ '}</span>
                    {t.meta.points(signed(row.delta))}
                  </span>
                  <span aria-hidden="true" className="text-muted">
                    →
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t.meta.caption[relation]} className="panel p-5">
        <table className="w-full border-collapse text-left text-[13px]">
          <caption className="pb-3 text-left text-sm text-muted">
            {t.meta.caption[relation]}
          </caption>
          <thead className="sticky top-0 z-[1] bg-surface text-muted">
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
                className="py-2 pr-4 text-right font-normal whitespace-nowrap"
              >
                {t.meta.col.delta}
              </th>
              <th scope="col" className="py-2 font-normal">
                <span className="sr-only">{t.meta.col.chart}</span>
                <Axis axis={table.axis} />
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
        <p className="mt-3 text-xs text-muted">{t.meta.legend}</p>
      </section>
      <details className="panel px-5 py-3 text-sm text-muted">
        <summary className="cursor-pointer hover:text-ivory">{t.meta.methodTitle}</summary>
        <div className="mt-3 max-w-3xl space-y-2">
          <p>
            {t.meta.method}
            {result.fallbacks > 0 && ` ${t.meta.fallbacks(fmt(result.fallbacks))}`}
          </p>
          <p>{t.meta.filters.note}</p>
        </div>
      </details>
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
  const [tip, setTip] = useState(false);
  return (
    <tr
      className={`border-b border-border-subtle hover:bg-raised/40 ${row.few ? 'text-muted' : ''}`}
    >
      <th scope="row" className="py-2 pr-4 font-normal">
        <span className="flex items-center gap-3">
          <HeroPortrait hero={hero} />
          <span className="leading-tight">
            <span className="block font-medium">
              {hero?.name ?? t.meta.unknownHero(String(row.hero))}
            </span>
            {row.signal ? (
              <SignalBadge up={row.delta > 0}>{t.meta.signal}</SignalBadge>
            ) : row.few ? (
              <NeutralBadge>{t.meta.few}</NeutralBadge>
            ) : null}
          </span>
        </span>
      </th>
      <td className="py-2 pr-4 text-right tabular-nums">
        <button
          type="button"
          onClick={onDrill}
          aria-label={t.meta.openMatches(fmt(row.matches), label)}
          className="rounded-full whitespace-nowrap border border-border-strong px-2.5 py-0.5 text-xs transition-colors hover:bg-raised"
        >
          {fmt(row.matches)} <span aria-hidden="true">→</span>
        </button>
      </td>
      <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">
        {fmt(row.wins)} <span className="text-muted">/ {fmt(row.expectedWins, 1)}</span>
      </td>
      <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">
        <span className={`block font-medium ${tone}`}>{t.meta.points(signed(row.delta))}</span>
        <span className="block text-xs text-muted">
          {signed(row.low)} ; {signed(row.high)}
        </span>
      </td>
      <td
        className="relative py-2"
        onPointerEnter={() => setTip(true)}
        onPointerLeave={() => setTip(false)}
      >
        <Interval row={row} axis={axis} />
        {tip && (
          <ChartTooltip x={xOf(row.delta, axis)} y={52} width={W}>
            <p className="font-medium">{hero?.name ?? row.hero}</p>
            <p className="mt-1 text-muted">
              {t.meta.tipDelta(signed(row.delta), signed(row.low), signed(row.high))}
            </p>
            <p className="text-muted">
              {t.meta.tipWins(fmt(row.wins), fmt(row.expectedWins, 1), fmt(row.matches))}
            </p>
            <p className="mt-1">
              {row.signal ? t.meta.tipSignal : row.few ? t.meta.tipFew : t.meta.tipNoSignal}
            </p>
          </ChartTooltip>
        )}
      </td>
    </tr>
  );
}

/** Largeur du graphe en forêt et position d'une valeur sur l'axe commun. */
const W = 288;
const PAD = 12;
const xOf = (v: number, axis: number) =>
  PAD + ((W - 2 * PAD) / 2) * (1 + Math.max(-axis, Math.min(axis, v)) / axis);
const ticksOf = (axis: number) => [-axis, -axis / 2, 0, axis / 2, axis];

/** Graduations de l'axe, en en-tête de la colonne du graphe. */
function Axis({ axis }: { axis: number }) {
  return (
    <span aria-hidden="true" className="relative block h-4" style={{ width: W }}>
      {ticksOf(axis).map((v) => (
        <span
          key={v}
          className="field-label absolute top-0 -translate-x-1/2 tabular-nums"
          style={{ left: xOf(v, axis) }}
        >
          {v === 0 ? '0' : signed(v)}
        </span>
      ))}
    </span>
  );
}

/** Graphe en forêt : intervalle à 95 % et point estimé, zéro = votre niveau habituel. */
function Interval({ row, axis }: { row: MetaRow; axis: number }) {
  const H = 20;
  const color = row.signal
    ? row.delta > 0
      ? 'var(--color-jade)'
      : 'var(--color-rose)'
    : row.few
      ? 'var(--color-border-strong)'
      : 'var(--color-muted)';
  const x = (v: number) => xOf(v, axis);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="block">
      {ticksOf(axis).map((v) => (
        <line
          key={v}
          x1={x(v)}
          x2={x(v)}
          y1={0}
          y2={H}
          stroke={v === 0 ? 'var(--color-border-strong)' : 'var(--color-border)'}
        />
      ))}
      <line
        x1={x(row.low)}
        x2={x(row.high)}
        y1={H / 2}
        y2={H / 2}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle cx={x(row.delta)} cy={H / 2} r={4} fill={color} />
    </svg>
  );
}
