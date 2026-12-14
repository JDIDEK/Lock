import { type KeyboardEvent, useId, useRef, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import type { Relation } from '../meta/cells';
import type { MetaResult } from '../meta/compute';
import type { Hero } from '../meta/heroes';
import { type MetaRow, presentMeta } from '../meta/present';
import type { ImportState } from './useImport';
import { useMeta } from './useMeta';

type Props = { t: Dictionary; importState: ImportState };

const RELATIONS: readonly Relation[] = ['enemy', 'ally'];
const locale = () => document.documentElement.lang || undefined;
const fmt = (v: number, digits = 0) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Entier signé avec le vrai signe moins ; arrondi d'abord, pour ne jamais afficher « −0 ». */
const signed = (v: number) => {
  const r = Math.round(v);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${fmt(Math.abs(r))}`;
};

export function MetaView({ t, importState }: Props) {
  const [relation, setRelation] = useState<Relation>('enemy');
  const baseId = useId();
  // Version des données : ne change qu'à la fin d'un import, pas à chaque lot reçu.
  const version = useRef('');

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
      <div
        role="tablist"
        aria-label={t.meta.tabsLabel}
        className="flex gap-6 border-b border-border"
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
        />
      </div>
    </div>
  );
}

function MetaPanel({
  t,
  accountId,
  relation,
  dataVersion,
  importing,
}: {
  t: Dictionary;
  accountId: number;
  relation: Relation;
  dataVersion: string;
  importing: boolean;
}) {
  const [retry, setRetry] = useState(0);
  const state = useMeta(accountId, relation, dataVersion, retry);

  if (state.status === 'loading') {
    return (
      <p className="text-muted" role="status" aria-live="polite">
        {state.total > 0 ? t.meta.loadingRefs(fmt(state.done), fmt(state.total)) : t.meta.loading}
      </p>
    );
  }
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
  return <MetaTable t={t} relation={relation} {...state} />;
}

export function MetaTable({
  t,
  relation,
  result,
  heroes,
  days,
}: {
  t: Dictionary;
  relation: Relation;
  result: MetaResult;
  heroes: Map<number, Hero>;
  days: number;
}) {
  if (result.groups.length === 0)
    return <p className="text-muted">{t.meta.noMatches(fmt(days))}</p>;
  const table = presentMeta(result);
  const signals = table.rows.filter((r) => r.signal).length;

  return (
    <>
      <p className="max-w-2xl">{t.meta.level(signed(table.level), Math.abs(table.level) < 1)}</p>
      <p className="mt-1 max-w-2xl text-muted">
        {t.meta.scope(fmt(result.matches), fmt(days), fmt(result.excluded))}{' '}
        {signals === 0 ? t.meta.noSignal : t.meta.signals(fmt(signals))}
      </p>
      <table className="mt-8 w-full max-w-4xl border-collapse text-left">
        <caption className="sr-only">{t.meta.caption[relation]}</caption>
        <thead className="text-xs text-muted">
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-4 font-normal">
              {t.meta.col.hero}
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-normal">
              {t.meta.col.matches}
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-normal">
              {t.meta.col.wins}
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-normal">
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
          {table.rows.map((row) => (
            <Row key={row.hero} t={t} row={row} hero={heroes.get(row.hero)} axis={table.axis} />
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
}: {
  t: Dictionary;
  row: MetaRow;
  hero: Hero | undefined;
  axis: number;
}) {
  const tone = row.signal ? (row.delta > 0 ? 'text-jade' : 'text-rose') : '';
  return (
    <tr className="border-b border-border">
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
      <td className="py-2 pr-4 text-right">{fmt(row.matches)}</td>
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
        {row.signal ? t.meta.signal : t.meta.exploratory}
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
