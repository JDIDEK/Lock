import { useEffect, useId, useMemo, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { DURATION_BUCKETS } from '../lab/compile';
import { describeSpec } from '../lab/describe';
import { type LabResult, type LabRow, matchIdsOf, runQuery } from '../lab/run';
import {
  type Condition,
  GROUP_BY,
  type GroupBy,
  type Node,
  NUMBER_FIELDS,
  type NumberField,
  type QuerySpec,
  querySpec,
} from '../lab/spec';
import { type Assets, useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';

/** Un regroupement de moins de 10 matchs est grisé : son intervalle dit l'essentiel. */
const FEW_MATCHES = 10;

type Kind = 'hero' | 'enemy' | 'ally' | 'result' | 'number';
interface DraftCondition {
  id: number;
  kind: Kind;
  negate: boolean;
  hero: number | null;
  result: 'win' | 'loss';
  field: NumberField;
  op: 'gt' | 'lt' | 'eq' | 'ne' | 'between';
  value: string;
  value2: string;
}
interface Draft {
  mode: 'normal' | 'all';
  lastN: string;
  conditions: DraftCondition[];
  groupBy: (GroupBy | '')[];
}

/** Gardé entre deux visites du Lab (retour depuis un drilldown, Alt+←). */
let savedDraft: Draft = { mode: 'normal', lastN: '', conditions: [], groupBy: ['hero', ''] };
let nextId = 1;

const newCondition = (kind: Kind): DraftCondition => ({
  id: nextId++,
  kind,
  negate: false,
  hero: null,
  result: 'win',
  field: 'duration_min',
  op: 'gt',
  value: '',
  value2: '',
});

/** Conditions incomplètes ignorées : la requête reste valide pendant la saisie. */
function toCondition(c: DraftCondition): Condition | null {
  switch (c.kind) {
    case 'hero':
    case 'enemy':
    case 'ally':
      return c.hero === null ? null : { kind: c.kind, op: 'in', heroes: [c.hero] };
    case 'result':
      return { kind: 'result', value: c.result };
    case 'number': {
      const value = Number.parseFloat(c.value.replace(',', '.'));
      const value2 = Number.parseFloat(c.value2.replace(',', '.'));
      if (!Number.isFinite(value)) return null;
      if (c.op === 'between')
        return Number.isFinite(value2) && value2 >= value
          ? { kind: 'number', field: c.field, op: 'between', value, value2 }
          : null;
      return { kind: 'number', field: c.field, op: c.op, value };
    }
  }
}

function toSpec(draft: Draft, accountId: number): QuerySpec | null {
  const children: Node[] = draft.conditions.flatMap((c) => {
    const cond = toCondition(c);
    if (!cond) return [];
    return [
      c.negate ? { kind: 'group' as const, op: 'and' as const, not: true, children: [cond] } : cond,
    ];
  });
  const lastN = Number.parseInt(draft.lastN, 10);
  const groupBy = [...new Set(draft.groupBy.filter((g): g is GroupBy => g !== ''))];
  const parsed = querySpec.safeParse({
    version: 1,
    population: {
      accountId,
      mode: draft.mode,
      from: null,
      to: null,
      lastN: Number.isFinite(lastN) && lastN > 0 ? lastN : null,
    },
    where: { kind: 'group', op: 'and', children },
    groupBy,
  });
  return parsed.success ? parsed.data : null;
}

const locale = () => document.documentElement.lang || undefined;
const num = (v: number, digits = 0) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const pct = (v: number) => `${num(100 * v)} %`;

export interface Drilldown {
  ids: number[];
  label: string;
}

type Props = { t: Dictionary; importState: ImportState; onDrill: (d: Drilldown) => void };

export function LabView({ t, importState, onDrill }: Props) {
  if (importState.status !== 'ready') {
    return (
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    );
  }
  const c = importState.coverage;
  return (
    <LabBody
      t={t}
      accountId={importState.accountId}
      dataVersion={`${c.matches}|${c.withPlayers}`}
      onDrill={onDrill}
    />
  );
}

function LabBody({
  t,
  accountId,
  dataVersion,
  onDrill,
}: {
  t: Dictionary;
  accountId: number;
  dataVersion: string;
  onDrill: (d: Drilldown) => void;
}) {
  const [draft, setDraftState] = useState<Draft>(savedDraft);
  const setDraft = (d: Draft) => {
    savedDraft = d;
    setDraftState(d);
  };
  const assets = useAssets();
  const spec = useMemo(() => toSpec(draft, accountId), [draft, accountId]);
  const result = useLabResult(spec, dataVersion);

  const heroName = (id: number) => assets.heroes.get(id)?.name ?? t.meta.unknownHero(String(id));
  const sentence = spec
    ? describeSpec(spec, {
        p: t.lab.phrases,
        heroName,
        date: (s) => new Date(s * 1000).toLocaleDateString(locale()),
        number: (v) => num(v, Number.isInteger(v) ? 0 : 1),
      })
    : '';

  return (
    <div className="mt-8 grid grid-cols-[16rem_minmax(0,1fr)] gap-8">
      <Builder t={t} draft={draft} onChange={setDraft} assets={assets} />
      <section aria-labelledby="lab-result" className="min-w-0">
        <h2 id="lab-result" className="sr-only">
          {t.lab.result}
        </h2>
        <p className="max-w-3xl text-lg">{sentence}</p>
        {result && spec && (
          <ResultView
            t={t}
            spec={spec}
            result={result}
            assets={assets}
            onDrill={async (row) => {
              const db = await appDb();
              const ids = await matchIdsOf(db, spec, row.keys);
              const label = row.keys.length
                ? row.keys
                    .map((k, i) => keyLabel(spec.groupBy[i] as GroupBy, k, t, assets))
                    .join(' · ')
                : t.lab.allRetained;
              onDrill({ ids, label: t.lab.drillLabel(sentence.replace(/\.$/, ''), label) });
            }}
          />
        )}
      </section>
    </div>
  );
}

/** Dernière demande gagnante ; résultats mémorisés par empreinte de la spec (cahier §2.2). */
const memo = new Map<string, LabResult>();
let requestSeq = 0;

function useLabResult(spec: QuerySpec | null, dataVersion: string): LabResult | null {
  const key = spec ? `${dataVersion}|${JSON.stringify(spec)}` : null;
  const [result, setResult] = useState<LabResult | null>(() =>
    key ? (memo.get(key) ?? null) : null,
  );
  useEffect(() => {
    if (!spec || !key) return;
    const hit = memo.get(key);
    if (hit) {
      setResult(hit);
      return;
    }
    const id = ++requestSeq;
    void appDb()
      .then((db) => runQuery(db, spec))
      .then((r) => {
        memo.set(key, r);
        if (id === requestSeq) setResult(r); // une réponse plus ancienne est ignorée
      });
  }, [key, spec]);
  return result;
}

function keyLabel(g: GroupBy, k: number | null, t: Dictionary, assets: Assets): string {
  if (k === null) return t.lab.unknown;
  switch (g) {
    case 'hero':
    case 'enemy':
    case 'ally':
      return assets.heroes.get(k)?.name ?? t.meta.unknownHero(String(k));
    case 'week':
      return t.lab.weekOf(new Date(k * 1000).toLocaleDateString(locale(), { timeZone: 'UTC' }));
    case 'duration': {
      const i = DURATION_BUCKETS.indexOf(k as (typeof DURATION_BUCKETS)[number]);
      const next = DURATION_BUCKETS[i + 1];
      return next === undefined
        ? t.lab.minutesFrom(String(k))
        : t.lab.minutesRange(String(k), String(next));
    }
    case 'badge_tier':
      return assets.ranks.get(k) ?? String(k);
  }
}

function Builder({
  t,
  draft,
  onChange,
  assets,
}: {
  t: Dictionary;
  draft: Draft;
  onChange: (d: Draft) => void;
  assets: Assets;
}) {
  const id = useId();
  const field =
    'mt-1 block w-full rounded border border-border-strong bg-surface px-2 py-1.5 text-sm text-ivory';
  const heroes = [...assets.heroes.values()].sort((a, b) => a.name.localeCompare(b.name));
  const update = (cid: number, patch: Partial<DraftCondition>) =>
    onChange({
      ...draft,
      conditions: draft.conditions.map((c) => (c.id === cid ? { ...c, ...patch } : c)),
    });

  return (
    <form aria-label={t.lab.builder} onSubmit={(e) => e.preventDefault()} className="space-y-6">
      <fieldset>
        <legend className="text-sm font-medium">{t.lab.population}</legend>
        <label htmlFor={`${id}-mode`} className="mt-3 block text-xs text-muted">
          {t.matches.filter.mode}
        </label>
        <select
          id={`${id}-mode`}
          className={field}
          value={draft.mode}
          onChange={(e) => onChange({ ...draft, mode: e.target.value as Draft['mode'] })}
        >
          <option value="normal">{t.matches.filter.normal}</option>
          <option value="all">{t.matches.filter.allModes}</option>
        </select>
        <label htmlFor={`${id}-last`} className="mt-3 block text-xs text-muted">
          {t.lab.lastN}
        </label>
        <input
          id={`${id}-last`}
          inputMode="numeric"
          placeholder={t.lab.allMatches}
          className={field}
          value={draft.lastN}
          onChange={(e) => onChange({ ...draft, lastN: e.target.value.replace(/\D/g, '') })}
        />
        <p className="mt-1 text-xs text-muted">{t.lab.lastNHint}</p>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">{t.lab.conditions}</legend>
        <ul className="mt-2 space-y-4">
          {draft.conditions.map((c, i) => (
            <li key={c.id} className="border-t border-border pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted">{t.lab.kind[c.kind]}</span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...draft,
                      conditions: draft.conditions.filter((x) => x.id !== c.id),
                    })
                  }
                  aria-label={t.lab.removeCondition(String(i + 1))}
                  className="rounded px-2 text-sm text-muted hover:text-ivory"
                >
                  {t.lab.remove}
                </button>
              </div>
              {(c.kind === 'hero' || c.kind === 'enemy' || c.kind === 'ally') && (
                <select
                  aria-label={t.lab.kind[c.kind]}
                  className={field}
                  value={c.hero ?? ''}
                  onChange={(e) =>
                    update(c.id, { hero: e.target.value === '' ? null : Number(e.target.value) })
                  }
                >
                  <option value="">{t.lab.pickHero}</option>
                  {heroes.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              )}
              {c.kind === 'result' && (
                <select
                  aria-label={t.lab.kind.result}
                  className={field}
                  value={c.result}
                  onChange={(e) => update(c.id, { result: e.target.value as 'win' | 'loss' })}
                >
                  <option value="win">{t.matches.outcome.win}</option>
                  <option value="loss">{t.matches.outcome.loss}</option>
                </select>
              )}
              {c.kind === 'number' && (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label={t.lab.field}
                    className={field}
                    value={c.field}
                    onChange={(e) => update(c.id, { field: e.target.value as NumberField })}
                  >
                    {NUMBER_FIELDS.map((f) => (
                      <option key={f} value={f}>
                        {t.lab.phrases.field[f]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t.lab.operator}
                    className={field}
                    value={c.op}
                    onChange={(e) => update(c.id, { op: e.target.value as DraftCondition['op'] })}
                  >
                    {(['gt', 'lt', 'eq', 'ne', 'between'] as const).map((op) => (
                      <option key={op} value={op}>
                        {t.lab.ops[op]}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={t.lab.value}
                    inputMode="decimal"
                    className={field}
                    value={c.value}
                    onChange={(e) => update(c.id, { value: e.target.value })}
                  />
                  {c.op === 'between' && (
                    <input
                      aria-label={t.lab.value2}
                      inputMode="decimal"
                      className={field}
                      value={c.value2}
                      onChange={(e) => update(c.id, { value2: e.target.value })}
                    />
                  )}
                </div>
              )}
              <label className="mt-2 flex items-center gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  checked={c.negate}
                  onChange={(e) => update(c.id, { negate: e.target.checked })}
                  className="accent-jade"
                />
                {t.lab.negate}
              </label>
            </li>
          ))}
        </ul>
        <label htmlFor={`${id}-add`} className="mt-4 block text-xs text-muted">
          {t.lab.add}
        </label>
        <select
          id={`${id}-add`}
          className={field}
          value=""
          onChange={(e) => {
            const kind = e.target.value as Kind;
            if (kind) onChange({ ...draft, conditions: [...draft.conditions, newCondition(kind)] });
          }}
        >
          <option value="">{t.lab.addPlaceholder}</option>
          {(['hero', 'enemy', 'ally', 'result', 'number'] as const).map((k) => (
            <option key={k} value={k}>
              {t.lab.kind[k]}
            </option>
          ))}
        </select>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">{t.lab.groupBy}</legend>
        {[0, 1].map((i) => (
          <select
            key={i}
            aria-label={t.lab.groupByN(String(i + 1))}
            className={`${field} mt-2`}
            value={draft.groupBy[i] ?? ''}
            onChange={(e) => {
              const groupBy = [...draft.groupBy];
              groupBy[i] = e.target.value as GroupBy | '';
              onChange({ ...draft, groupBy });
            }}
          >
            <option value="">{t.lab.noGroup}</option>
            {GROUP_BY.map((g) => (
              <option key={g} value={g} disabled={draft.groupBy[1 - i] === g}>
                {t.lab.phrases.groupBy[g]}
              </option>
            ))}
          </select>
        ))}
      </fieldset>
    </form>
  );
}

function ResultView({
  t,
  spec,
  result,
  assets,
  onDrill,
}: {
  t: Dictionary;
  spec: QuerySpec;
  result: LabResult;
  assets: Assets;
  onDrill: (row: LabRow) => void;
}) {
  const rows = useMemo(
    () => [...result.rows].sort((a, b) => b.matches - a.matches || b.winRate - a.winRate),
    [result.rows],
  );
  const reference = result.overall?.winRate ?? null;
  const multi = spec.groupBy.some((g) => g === 'enemy' || g === 'ally');

  return (
    <>
      <p className="mt-2 text-sm text-muted" role="status">
        {t.lab.counts(num(result.population), num(result.retained))}
        {result.excludedNoLineup > 0 && ` ${t.lab.excludedNoLineup(num(result.excludedNoLineup))}`}
      </p>
      {result.retained === 0 ? (
        <p className="mt-8 text-muted">{t.lab.noMatch}</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">{t.lab.result}</caption>
            <thead className="text-xs text-muted">
              <tr className="border-b border-border">
                {spec.groupBy.map((g) => (
                  <th key={g} scope="col" className="py-2 pr-4 font-normal first-letter:uppercase">
                    {t.lab.phrases.groupBy[g]}
                  </th>
                ))}
                <th scope="col" className="py-2 pr-4 text-right font-normal">
                  {t.meta.col.matches}
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-normal">
                  {t.lab.winRate}
                </th>
                <th scope="col" className="w-32 py-2 pr-4 font-normal">
                  <span className="sr-only">{t.meta.col.chart}</span>
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-normal">
                  {t.matches.col.kda}
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-normal">
                  {t.lab.kda}
                </th>
                <th scope="col" className="py-2 text-right font-normal">
                  {t.lab.soulsPerMin}
                </th>
              </tr>
            </thead>
            <tbody>
              {(spec.groupBy.length ? rows : result.overall ? [result.overall] : []).map((row) => {
                const few = row.matches < FEW_MATCHES;
                const label = row.keys.map((k, i) =>
                  keyLabel(spec.groupBy[i] as GroupBy, k, t, assets),
                );
                return (
                  <tr
                    key={row.keys.join('|') || 'all'}
                    className={`border-b border-border ${few ? 'text-muted' : ''}`}
                  >
                    {label.map((l, i) => (
                      <th
                        key={spec.groupBy[i]}
                        scope="row"
                        className="py-2 pr-4 font-normal whitespace-nowrap"
                      >
                        {l}
                      </th>
                    ))}
                    <td className="py-2 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDrill(row)}
                        className="underline decoration-border-strong underline-offset-4 hover:decoration-ivory"
                        aria-label={t.lab.openMatches(
                          num(row.matches),
                          label.join(' · ') || t.lab.allRetained,
                        )}
                      >
                        {num(row.matches)}
                      </button>
                    </td>
                    <td className="py-2 pr-4 text-right whitespace-nowrap">
                      {pct(row.winRate)}{' '}
                      <span className="text-muted">
                        [{pct(row.low)} ; {pct(row.high)}]
                      </span>
                    </td>
                    <td className="py-2 pr-4">
                      <RateBar row={row} reference={reference} />
                    </td>
                    <td className="py-2 pr-4 text-right whitespace-nowrap">
                      {num(row.kills, 1)} / {num(row.deaths, 1)} / {num(row.assists, 1)}
                    </td>
                    <td className="py-2 pr-4 text-right">{num(row.kda, 2)}</td>
                    <td className="py-2 text-right">{num(row.soulsPerMin)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-6 max-w-3xl text-sm text-muted">
        {t.lab.method}
        {multi && ` ${t.lab.multiCount}`}
        {` ${t.lab.fewMatches(String(FEW_MATCHES))}`}
      </p>
    </>
  );
}

/** Taux de victoire sur 0–100 %, intervalle de Wilson, repère au taux d'ensemble. */
function RateBar({ row, reference }: { row: LabRow; reference: number | null }) {
  const W = 120;
  const x = (v: number) => v * W;
  return (
    <svg width={W} height={14} viewBox={`0 0 ${W} 14`} aria-hidden="true" className="block">
      <line x1={0} x2={W} y1={7} y2={7} stroke="var(--color-border)" />
      {reference !== null && (
        <line
          x1={x(reference)}
          x2={x(reference)}
          y1={0}
          y2={14}
          stroke="var(--color-border-strong)"
        />
      )}
      <line
        x1={x(row.low)}
        x2={x(row.high)}
        y1={7}
        y2={7}
        stroke="var(--color-muted)"
        strokeWidth={2}
      />
      <circle cx={x(row.winRate)} cy={7} r={3.5} fill="var(--color-ivory)" />
    </svg>
  );
}
