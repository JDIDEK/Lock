// Éditeur d'une requête du Lab (docs/13 §8) : trois lignes qui se lisent comme la
// phrase écrite au-dessus. Matchs, conditions, regroupement.
import { type ReactNode, useId, useMemo } from 'react';
import {
  type Draft,
  type DraftCondition,
  type DraftKind,
  emptyDraft,
  newCondition,
} from '../lab/draft';
import { GROUP_BY, type GroupBy, NUMBER_FIELDS, type NumberField } from '../lab/spec';
import { useApp } from './AppContext';
import { Combobox } from './ui/Combobox';
import { HeroCombobox } from './ui/HeroCombobox';
import { Icon } from './ui/Icon';
import { ItemTile } from './ui/ItemTile';
import { useItemAssets } from './useAssets';

const KINDS: readonly DraftKind[] = ['hero', 'enemy', 'ally', 'item', 'result', 'number'];
const OPS = ['gt', 'lt', 'eq', 'ne', 'between'] as const;

/** Date locale d'un champ `date`, depuis ou vers des secondes Unix. */
const toDateInput = (s: number | null) => {
  if (s === null) return '';
  const d = new Date(s * 1000);
  const two = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const fromDateInput = (value: string, end: boolean): number | null => {
  const t = new Date(`${value}T${end ? '23:59:59' : '00:00:00'}`).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
};

export function QueryEditor({
  draft,
  onChange,
  grouped,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  /** Une comparaison porte sur l'ensemble de chaque cohorte : pas de regroupement. */
  grouped: boolean;
}) {
  const { t } = useApp();
  const l = t.lab;
  const id = useId();
  if (draft.fixed)
    return (
      <div className="flex flex-wrap items-center gap-4 border-y border-border py-4">
        <p className="max-w-2xl flex-1 text-muted">{l.fixed}</p>
        <button type="button" onClick={() => onChange(emptyDraft())} className="btn">
          {l.startOver}
        </button>
      </div>
    );
  const update = (cid: number, patch: Partial<DraftCondition>) =>
    onChange({
      ...draft,
      conditions: draft.conditions.map((c) => (c.id === cid ? { ...c, ...patch } : c)),
    });
  return (
    <form
      aria-label={l.builder}
      onSubmit={(e) => e.preventDefault()}
      className="border-t border-border"
    >
      <Line label={l.population}>
        <select
          aria-label={t.matches.filter.mode}
          className="field-select"
          value={draft.mode}
          onChange={(e) => onChange({ ...draft, mode: e.target.value as Draft['mode'] })}
        >
          <option value="normal">{t.matches.filter.normal}</option>
          <option value="all">{t.matches.filter.allModes}</option>
        </select>
        <label className="flex items-center gap-2 text-muted" title={l.lastNHint}>
          {l.lastN}
          <input
            inputMode="numeric"
            placeholder={l.allMatches}
            className="field-input w-16"
            value={draft.lastN}
            onChange={(e) => onChange({ ...draft, lastN: e.target.value.replace(/\D/g, '') })}
          />
        </label>
        <span className="flex items-center gap-2 text-muted">
          {' '}
          <label className="contents">
            {l.from}
            <input
              type="date"
              className="field-input w-36"
              value={toDateInput(draft.from)}
              onChange={(e) => onChange({ ...draft, from: fromDateInput(e.target.value, false) })}
            />
          </label>
          <label className="contents">
            {l.to}
            <input
              type="date"
              className="field-input w-36"
              value={toDateInput(draft.to)}
              onChange={(e) => onChange({ ...draft, to: fromDateInput(e.target.value, true) })}
            />
          </label>
        </span>
      </Line>
      <Line label={l.conditions}>
        <ul className="contents">
          {draft.conditions.map((c, i) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <ConditionFields c={c} update={(patch) => update(c.id, patch)} />
              <button
                type="button"
                onClick={() =>
                  onChange({ ...draft, conditions: draft.conditions.filter((x) => x.id !== c.id) })
                }
                aria-label={l.removeCondition(String(i + 1))}
                title={l.remove}
                className="grid size-9 place-items-center rounded-md text-muted hover:bg-raised hover:text-ivory"
              >
                <Icon name="close" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <select
          id={`${id}-add`}
          aria-label={l.add}
          className="field-select"
          value=""
          onChange={(e) => {
            const kind = e.target.value as DraftKind;
            if (kind) onChange({ ...draft, conditions: [...draft.conditions, newCondition(kind)] });
          }}
        >
          <option value="">{l.add}</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {l.kind[k]}
            </option>
          ))}
        </select>
      </Line>
      {grouped && (
        <Line label={l.groupBy}>
          {[0, 1].map((i) =>
            i === 1 && !draft.groupBy[0] ? null : (
              <select
                key={i}
                aria-label={l.groupByN(String(i + 1))}
                className="field-select"
                value={draft.groupBy[i] ?? ''}
                onChange={(e) => {
                  const next = e.target.value as GroupBy | '';
                  const groupBy =
                    i === 0
                      ? [next, next === '' ? '' : (draft.groupBy[1] ?? '')]
                      : [draft.groupBy[0] ?? '', next];
                  onChange({ ...draft, groupBy: groupBy as Draft['groupBy'] });
                }}
              >
                <option value="">{i === 0 ? l.noGroup : l.noSecondGroup}</option>
                {GROUP_BY.map((g) => (
                  <option key={g} value={g} disabled={draft.groupBy[1 - i] === g}>
                    {l.phrases.groupBy[g]}
                  </option>
                ))}
              </select>
            ),
          )}
        </Line>
      )}
    </form>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-4 border-b border-border py-2.5">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="pt-2 text-muted">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div>
    </fieldset>
  );
}

function ConditionFields({
  c,
  update,
}: {
  c: DraftCondition;
  update: (patch: Partial<DraftCondition>) => void;
}) {
  const { t, assets } = useApp();
  const l = t.lab;
  const catalog = useItemAssets();
  const heroes = useMemo(
    () => [...assets.heroes.values()].sort((a, b) => a.name.localeCompare(b.name)),
    [assets.heroes],
  );
  const items = useMemo(
    () =>
      c.kind !== 'item'
        ? []
        : [...catalog.values()]
            .filter((x) => x.slot !== 'other' && x.cost !== null)
            .sort((a, b) => a.name.localeCompare(b.name)),
    [catalog, c.kind],
  );
  return (
    <>
      <select
        aria-label={l.keepLabel}
        className="field-select"
        value={c.negate ? 'drop' : 'keep'}
        onChange={(e) => update({ negate: e.target.value === 'drop' })}
      >
        <option value="keep">{l.keep}</option>
        <option value="drop">{l.drop}</option>
      </select>
      {c.kind !== 'number' && <span className="px-1">{l.kind[c.kind]}</span>}
      {(c.kind === 'hero' || c.kind === 'enemy' || c.kind === 'ally') && (
        <HeroCombobox
          label={l.kind[c.kind]}
          hideLabel
          value={c.hero}
          options={heroes.map((h) => ({ id: h.id, name: h.name, hero: h }))}
          searchPlaceholder={l.pickHero}
          noResultLabel={t.common.noHeroMatch}
          onChange={(hero) => update({ hero })}
        />
      )}
      {c.kind === 'item' && (
        <Combobox
          label={l.kind.item}
          hideLabel
          value={c.item}
          options={items.map((x) => ({
            id: x.id,
            name: x.name,
            icon: <ItemTile asset={x} size="sm" />,
          }))}
          searchPlaceholder={l.pickItem}
          noResultLabel={l.noItem}
          onChange={(item) => update({ item })}
          className="min-w-60"
        />
      )}
      {c.kind === 'result' && (
        <select
          aria-label={l.kind.result}
          className="field-select"
          value={c.result}
          onChange={(e) => update({ result: e.target.value as 'win' | 'loss' })}
        >
          <option value="win">{t.matches.outcome.win}</option>
          <option value="loss">{t.matches.outcome.loss}</option>
        </select>
      )}
      {c.kind === 'number' && (
        <>
          <select
            aria-label={l.field}
            className="field-select"
            value={c.field}
            onChange={(e) => update({ field: e.target.value as NumberField })}
          >
            {NUMBER_FIELDS.map((f) => (
              <option key={f} value={f}>
                {l.phrases.field[f]}
              </option>
            ))}
          </select>
          <select
            aria-label={l.operator}
            className="field-select"
            value={c.op}
            onChange={(e) => update({ op: e.target.value as DraftCondition['op'] })}
          >
            {OPS.map((op) => (
              <option key={op} value={op}>
                {l.ops[op]}
              </option>
            ))}
          </select>
          <input
            aria-label={l.value}
            inputMode="decimal"
            className="field-input w-20"
            value={c.value}
            onChange={(e) => update({ value: e.target.value })}
          />
          {c.op === 'between' && (
            <input
              aria-label={l.value2}
              inputMode="decimal"
              className="field-input w-20"
              value={c.value2}
              onChange={(e) => update({ value2: e.target.value })}
            />
          )}
        </>
      )}
    </>
  );
}
