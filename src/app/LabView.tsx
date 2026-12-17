import { useEffect, useId, useMemo, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { describeSpec } from '../lab/describe';
import {
  type Draft,
  type DraftCondition,
  type DraftKind,
  emptyDraft,
  fromSpec,
  newCondition,
  toSpec,
} from '../lab/draft';
import { type LabResult, type LabRow, matchIdsOf, runQuery } from '../lab/run';
import {
  forAccount,
  GROUP_BY,
  type GroupBy,
  NUMBER_FIELDS,
  type NumberField,
  type QuerySpec,
} from '../lab/spec';
import { LabSeriesChart } from './LabChart';
import { CompareView, useComparison } from './LabCompare';
import { LabToolbar, SavedList, useSaved } from './LabFiles';
import { FEW_MATCHES, KeyIcon, keyLabel, locale, num, pct, RateAxis, RateBar } from './labShared';
import { Icon } from './ui/Icon';
import { type Assets, useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';

export interface Drilldown {
  ids: number[];
  label: string;
  /** Vue d'origine, pour le bandeau de la vue Matchs. */
  source: 'lab' | 'meta' | 'overview' | 'hero';
}

export interface LabPreset {
  name: string;
  spec: QuerySpec;
  seq: number;
}

type Props = {
  t: Dictionary;
  importState: ImportState;
  onDrill: (d: Drilldown) => void;
  preset?: LabPreset | null;
};

export function LabView({ t, importState, onDrill, preset }: Props) {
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
      preset={preset}
    />
  );
}

export type Cohort = 'a' | 'b';
export interface LabState {
  a: Draft;
  /** `null` : pas de comparaison. */
  b: Draft | null;
  active: Cohort;
  /** Nom de la requête de chaque cohorte (enregistrer B ne remplace jamais A). */
  names: Record<Cohort, string>;
}

/** Gardé entre deux visites du Lab (retour depuis un drilldown, Alt+←). */
let savedState: LabState = { a: emptyDraft(), b: null, active: 'a', names: { a: '', b: '' } };

function LabBody({
  t,
  accountId,
  dataVersion,
  onDrill,
  preset,
}: {
  t: Dictionary;
  accountId: number;
  dataVersion: string;
  onDrill: (d: Drilldown) => void;
  preset?: LabPreset | null | undefined;
}) {
  const [state, setStateRaw] = useState<LabState>(savedState);
  const [copiedSentence, setCopiedSentence] = useState(false);
  const setState = (s: LabState) => {
    savedState = s;
    setStateRaw(s);
  };
  const cohort: Cohort = state.active === 'b' && state.b ? 'b' : 'a';
  const active = cohort === 'b' && state.b ? state.b : state.a;
  const setActive = (d: Draft) => setState({ ...state, [cohort]: d });
  /** Ouvre une requête (enregistrée ou importée) dans la cohorte active. */
  const openIn = (name: string, draft: Draft) =>
    setState({ ...state, [cohort]: draft, names: { ...state.names, [cohort]: name } });

  // biome-ignore lint/correctness/useExhaustiveDependencies: appliqué une fois par preset entrant.
  useEffect(() => {
    if (!preset) return;
    openIn(preset.name, fromSpec(forAccount(preset.spec, accountId)));
  }, [preset?.seq]);

  const assets = useAssets();
  const saved = useSaved(accountId);
  const specA = useMemo(() => toSpec(state.a, accountId), [state.a, accountId]);
  const specB = useMemo(() => (state.b ? toSpec(state.b, accountId) : null), [state.b, accountId]);
  const comparing = state.b !== null;
  const activeSpec = state.active === 'b' && comparing ? specB : specA;
  const result = useLabResult(comparing ? null : specA, dataVersion);
  const comparison = useComparison(comparing ? specA : null, specB, dataVersion);

  const describe = (spec: QuerySpec | null) =>
    spec
      ? describeSpec(spec, {
          p: t.lab.phrases,
          heroName: (id) => assets.heroes.get(id)?.name ?? t.meta.unknownHero(String(id)),
          date: (s) => new Date(s * 1000).toLocaleDateString(locale()),
          number: (v) => num(v, Number.isInteger(v) ? 0 : 1),
        })
      : '';
  const sentence = describe(specA);
  const drillTo = async (spec: QuerySpec, keys: (number | null)[], label: string) => {
    const db = await appDb();
    onDrill({ ids: await matchIdsOf(db, spec, keys), label, source: 'lab' });
  };
  const copySentence = async () => {
    try {
      await navigator.clipboard.writeText(sentence);
      setCopiedSentence(true);
      setTimeout(() => setCopiedSentence(false), 2000);
    } catch {
      // Presse-papiers indisponible
    }
  };

  return (
    <div className="mt-5 grid grid-cols-[18rem_minmax(0,1fr)] items-start gap-4">
      <div className="panel sticky top-0 max-h-[calc(100vh-7rem)] space-y-8 overflow-y-auto p-5">
        <SavedList t={t} saved={saved} accountId={accountId} onOpen={openIn} />
        {comparing && (
          <fieldset>
            <legend className="sr-only">{t.lab.compare}</legend>
            <div className="flex h-9 rounded-lg border border-border-strong p-0.5">
              {(['a', 'b'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={state.active === c}
                  onClick={() => setState({ ...state, active: c })}
                  className="flex-1 rounded-md text-[13px] text-muted transition-colors aria-pressed:bg-raised aria-pressed:font-medium aria-pressed:text-ivory aria-pressed:shadow-[inset_0_-2px_0_var(--color-ivory)]"
                >
                  {t.lab.cohort(c.toUpperCase())}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <Builder
          key={state.active}
          t={t}
          draft={active}
          onChange={setActive}
          assets={assets}
          comparing={comparing}
        />
      </div>
      <section aria-labelledby="lab-result" className="@container min-w-0">
        <h2 id="lab-result" className="sr-only">
          {t.lab.result}
        </h2>
        <LabToolbar
          t={t}
          saved={saved}
          accountId={accountId}
          name={state.names[cohort]}
          onName={(name) => setState({ ...state, names: { ...state.names, [cohort]: name } })}
          spec={activeSpec}
          csv={
            !comparing && specA
              ? { spec: specA, sentence, keyLabel: (g, k) => keyLabel(g, k, t, assets) }
              : null
          }
          comparing={comparing}
          onToggleCompare={() =>
            setState(
              comparing
                ? { ...state, b: null, active: 'a' }
                : {
                    ...state,
                    b: structuredClone(state.a),
                    active: 'b',
                    names: { ...state.names, b: '' },
                  },
            )
          }
          onImported={openIn}
        />
        {comparing ? (
          <CompareView
            t={t}
            sentenceA={describe(specA && { ...specA, groupBy: [] })}
            sentenceB={describe(specB && { ...specB, groupBy: [] })}
            comparison={comparison}
            onDrill={(c, sentenceOf) => {
              const spec = c === 'a' ? specA : specB;
              if (spec)
                void drillTo(
                  { ...spec, groupBy: [] },
                  [],
                  t.lab.cmp.drill(c.toUpperCase(), sentenceOf.replace(/\.$/, '')),
                );
            }}
          />
        ) : (
          <>
            <div className="panel mt-4 flex items-start justify-between gap-4 border-l-2 border-l-ivory px-5 py-4">
              <p className="text-xl font-medium tracking-[-0.02em]">{sentence}</p>
              <button
                type="button"
                onClick={() => void copySentence()}
                className="btn shrink-0 px-2.5 text-xs"
                title={t.common.copy}
              >
                <Icon
                  name={copiedSentence ? 'check' : 'copy'}
                  className={`size-3.5 ${copiedSentence ? 'text-jade' : ''}`}
                />
                <span>{copiedSentence ? t.common.copied : t.common.copy}</span>
              </button>
            </div>
            {result && specA && (
              <ResultView
                t={t}
                spec={specA}
                result={result}
                assets={assets}
                onDrill={(row) => {
                  const label = row.keys.length
                    ? row.keys
                        .map((k, i) => keyLabel(specA.groupBy[i] as GroupBy, k, t, assets))
                        .join(' · ')
                    : t.lab.allRetained;
                  void drillTo(
                    specA,
                    row.keys,
                    t.lab.drillLabel(sentence.replace(/\.$/, ''), label),
                  );
                }}
              />
            )}
          </>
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
    // Toute transition (y compris cache ou requête vide) invalide les réponses en vol.
    const id = ++requestSeq;
    if (!spec || !key) return;
    const hit = memo.get(key);
    if (hit) {
      setResult(hit);
      return;
    }
    void appDb()
      .then((db) => runQuery(db, spec))
      .then((r) => {
        memo.set(key, r);
        if (id === requestSeq) setResult(r); // une réponse plus ancienne est ignorée
      });
  }, [key, spec]);
  return result;
}

function Builder({
  t,
  draft,
  onChange,
  assets,
  comparing,
}: {
  t: Dictionary;
  draft: Draft;
  onChange: (d: Draft) => void;
  assets: Assets;
  comparing: boolean;
}) {
  const id = useId();
  const field = 'field-select mt-1 block w-full';
  const input =
    'mt-1 block h-8 w-full rounded-md border border-border-strong bg-surface px-2.5 text-[13px] text-ivory';
  const heroes = [...assets.heroes.values()].sort((a, b) => a.name.localeCompare(b.name));
  const update = (cid: number, patch: Partial<DraftCondition>) =>
    onChange({
      ...draft,
      conditions: draft.conditions.map((c) => (c.id === cid ? { ...c, ...patch } : c)),
    });

  if (draft.fixed) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">{t.lab.fixed}</p>
        <button type="button" onClick={() => onChange(emptyDraft())} className="btn">
          {t.lab.startOver}
        </button>
      </div>
    );
  }

  return (
    <form aria-label={t.lab.builder} onSubmit={(e) => e.preventDefault()} className="space-y-6">
      <fieldset>
        <legend className="field-label text-ivory">{t.lab.population}</legend>
        <label htmlFor={`${id}-mode`} className="field-label mt-3">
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
        <label htmlFor={`${id}-last`} className="field-label mt-3">
          {t.lab.lastN}
        </label>
        <input
          id={`${id}-last`}
          inputMode="numeric"
          placeholder={t.lab.allMatches}
          className={input}
          value={draft.lastN}
          onChange={(e) => onChange({ ...draft, lastN: e.target.value.replace(/\D/g, '') })}
        />
        <p className="mt-1 text-xs text-muted">{t.lab.lastNHint}</p>
      </fieldset>

      <fieldset>
        <legend className="field-label text-ivory">{t.lab.conditions}</legend>
        <ul className="mt-2 space-y-4">
          {draft.conditions.map((c, i) => (
            <li key={c.id} className="rounded-lg bg-raised/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="field-label mb-0">{t.lab.kind[c.kind]}</span>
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
                    className={input}
                    value={c.value}
                    onChange={(e) => update(c.id, { value: e.target.value })}
                  />
                  {c.op === 'between' && (
                    <input
                      aria-label={t.lab.value2}
                      inputMode="decimal"
                      className={input}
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
                  className="accent-ivory"
                />
                {t.lab.negate}
              </label>
            </li>
          ))}
        </ul>
        <label htmlFor={`${id}-add`} className="field-label mt-4">
          {t.lab.add}
        </label>
        <select
          id={`${id}-add`}
          className={field}
          value=""
          onChange={(e) => {
            const kind = e.target.value as DraftKind;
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
        <legend className="field-label text-ivory">{t.lab.groupBy}</legend>
        {comparing && <p className="mt-1 text-xs text-muted">{t.lab.groupByIgnored}</p>}
        {[0, 1].map((i) => (
          <select
            key={i}
            aria-label={t.lab.groupByN(String(i + 1))}
            className={`${field} mt-2`}
            disabled={comparing}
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

/** Largeur de la barre d'intervalle du résultat, alignée sur ses graduations. */
const RATE_W = 160;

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

  const chartDim =
    spec.groupBy.length === 1 &&
    (spec.groupBy[0] === 'week' ||
      spec.groupBy[0] === 'duration' ||
      spec.groupBy[0] === 'badge_tier')
      ? spec.groupBy[0]
      : null;

  return (
    <>
      <p className="mt-3 text-sm text-muted" role="status">
        {t.lab.counts(num(result.population), num(result.retained))}
        {result.excludedNoLineup > 0 && ` ${t.lab.excludedNoLineup(num(result.excludedNoLineup))}`}
      </p>
      {result.retained === 0 ? (
        <p className="panel mt-4 px-5 py-6 text-muted">{t.lab.noMatch}</p>
      ) : (
        <>
          {chartDim && (
            <LabSeriesChart
              t={t}
              dim={chartDim}
              rows={rows}
              reference={reference}
              assets={assets}
              onDrill={onDrill}
            />
          )}
          <div className="panel mt-4 overflow-x-auto px-4 py-2">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">{t.lab.result}</caption>
              <thead className="text-muted">
                <tr className="border-b border-border">
                  {spec.groupBy.map((g) => (
                    <th
                      key={g}
                      scope="col"
                      className="py-2 pr-3 font-normal first-letter:uppercase"
                    >
                      {t.lab.phrases.groupBy[g]}
                    </th>
                  ))}
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
                    {t.meta.col.matches}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal whitespace-nowrap">
                    {t.lab.winRate}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-normal">
                    <span className="sr-only">{t.meta.col.chart}</span>
                    <RateAxis width={RATE_W} />
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
                    {t.matches.col.kda}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
                    {t.lab.kda}
                  </th>
                  <th scope="col" className="py-2 text-right font-normal whitespace-nowrap">
                    {t.lab.soulsPerMin}
                  </th>
                </tr>
              </thead>
              <tbody>
                {(spec.groupBy.length ? rows : result.overall ? [result.overall] : []).map(
                  (row) => {
                    const few = row.matches < FEW_MATCHES;
                    const label = row.keys.map((k, i) =>
                      keyLabel(spec.groupBy[i] as GroupBy, k, t, assets),
                    );
                    return (
                      <tr
                        key={row.keys.join('|') || 'all'}
                        className={`border-b border-border-subtle last:border-b-0 ${few ? 'text-muted' : ''}`}
                      >
                        {label.map((l, i) => (
                          <th
                            key={spec.groupBy[i]}
                            scope="row"
                            className="py-2.5 pr-3 font-normal whitespace-nowrap"
                          >
                            <span className="flex items-center gap-3">
                              <KeyIcon
                                g={spec.groupBy[i] as GroupBy}
                                k={row.keys[i] ?? null}
                                assets={assets}
                              />
                              <span className="leading-tight">
                                <span className="block">{l}</span>
                                {few && i === 0 && (
                                  <span className="field-label mb-0">{t.meta.few}</span>
                                )}
                              </span>
                            </span>
                          </th>
                        ))}
                        <td className="py-2.5 pr-3 text-right tabular-nums">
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
                        <td className="py-2.5 pr-3 text-right tabular-nums whitespace-nowrap">
                          <span className="block font-medium">{pct(row.winRate)}</span>
                          <span className="block text-xs text-muted">
                            {pct(row.low)} – {pct(row.high)}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <RateBar row={row} reference={reference} width={RATE_W} ticks />
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums whitespace-nowrap">
                          {num(row.kills, 1)} / {num(row.deaths, 1)} / {num(row.assists, 1)}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{num(row.kda, 2)}</td>
                        <td className="py-2.5 text-right tabular-nums">{num(row.soulsPerMin)}</td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="mt-4 max-w-3xl text-sm text-muted">
        {t.lab.method}
        {multi && ` ${t.lab.multiCount}`}
        {` ${t.lab.fewMatches(String(FEW_MATCHES))}`}
      </p>
    </>
  );
}
