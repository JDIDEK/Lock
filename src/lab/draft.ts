// Brouillon du constructeur du Lab : ce que l'éditeur sait modifier (conditions
// en ET, chacune inversable). Une requête plus riche (groupes OU, plusieurs
// héros), venue d'un fichier, reste exécutable telle quelle (`fixed`).
import {
  type Condition,
  forAccount,
  type GroupBy,
  type Node,
  type NumberField,
  type PortableSpec,
  type QuerySpec,
  querySpec,
  toPortable,
} from './spec';

export type DraftKind = 'hero' | 'enemy' | 'ally' | 'item' | 'result' | 'number';
export interface DraftCondition {
  id: number;
  kind: DraftKind;
  negate: boolean;
  hero: number | null;
  item: number | null;
  result: 'win' | 'loss';
  field: NumberField;
  op: 'gt' | 'lt' | 'eq' | 'ne' | 'between';
  value: string;
  value2: string;
}
export interface Draft {
  mode: 'normal' | 'all';
  lastN: string;
  /** Secondes Unix, bornes incluses. */
  from: number | null;
  to: number | null;
  conditions: DraftCondition[];
  groupBy: (GroupBy | '')[];
  /** Requête que l'éditeur ne sait pas représenter, exécutée telle quelle. */
  fixed: PortableSpec | null;
}

let nextId = 1;

export const emptyDraft = (): Draft => ({
  mode: 'normal',
  lastN: '',
  from: null,
  to: null,
  conditions: [],
  groupBy: ['hero', ''],
  fixed: null,
});

export const newCondition = (kind: DraftKind): DraftCondition => ({
  id: nextId++,
  kind,
  negate: false,
  hero: null,
  item: null,
  result: 'win',
  field: 'duration_min',
  op: 'gt',
  value: '',
  value2: '',
});

const parseNumber = (s: string) => Number.parseFloat(s.replace(',', '.'));

/** Conditions incomplètes ignorées : la requête reste valide pendant la saisie. */
function toCondition(c: DraftCondition): Condition | null {
  switch (c.kind) {
    case 'hero':
    case 'enemy':
    case 'ally':
      return c.hero === null ? null : { kind: c.kind, op: 'in', heroes: [c.hero] };
    case 'item':
      return c.item === null ? null : { kind: 'item', op: 'in', items: [c.item] };
    case 'result':
      return { kind: 'result', value: c.result };
    case 'number': {
      const value = parseNumber(c.value);
      const value2 = parseNumber(c.value2);
      if (!Number.isFinite(value)) return null;
      if (c.op === 'between')
        return Number.isFinite(value2) && value2 >= value
          ? { kind: 'number', field: c.field, op: 'between', value, value2 }
          : null;
      return { kind: 'number', field: c.field, op: c.op, value };
    }
  }
}

export function toSpec(draft: Draft, accountId: number): QuerySpec | null {
  if (draft.fixed) return forAccount(draft.fixed, accountId);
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
      from: draft.from,
      to: draft.to,
      lastN: Number.isFinite(lastN) && lastN > 0 ? lastN : null,
    },
    where: { kind: 'group', op: 'and', children },
    groupBy,
  });
  return parsed.success ? parsed.data : null;
}

/** Condition de l'éditeur équivalente, ou `null` si elle n'en a pas. */
function fromCondition(c: Condition, negate: boolean): DraftCondition | null {
  const base = newCondition(c.kind);
  switch (c.kind) {
    case 'hero':
    case 'enemy':
    case 'ally': {
      const [hero] = c.heroes;
      if (c.heroes.length !== 1 || hero === undefined) return null;
      // « aucun de {h} » = NON « h présent ».
      return { ...base, hero, negate: negate !== (c.op === 'not_in') };
    }
    case 'item': {
      const [item] = c.items;
      if (c.items.length !== 1 || item === undefined) return null;
      return { ...base, item, negate: negate !== (c.op === 'not_in') };
    }
    case 'result':
      return { ...base, result: c.value, negate };
    case 'number':
      return {
        ...base,
        field: c.field,
        op: c.op,
        value: String(c.value),
        value2: c.value2 === undefined ? '' : String(c.value2),
        negate,
      };
  }
}

/** Brouillon d'une requête enregistrée ou importée ; `fixed` si l'éditeur ne sait pas la représenter. */
export function fromSpec(spec: PortableSpec | QuerySpec): Draft {
  const portable =
    'accountId' in spec.population ? toPortable(spec as QuerySpec) : (spec as PortableSpec);
  const fixed: Draft = { ...emptyDraft(), fixed: portable };
  const { population: pop, where } = portable;
  if (where.kind !== 'group' || where.op !== 'and' || where.not) return fixed;
  const conditions: DraftCondition[] = [];
  for (const child of where.children) {
    let cond: DraftCondition | null = null;
    if (child.kind !== 'group') cond = fromCondition(child, false);
    else if (child.not && child.children.length === 1) {
      const [inner] = child.children;
      if (inner && inner.kind !== 'group') cond = fromCondition(inner, true);
    }
    if (!cond) return fixed;
    conditions.push(cond);
  }
  return {
    mode: pop.mode,
    lastN: pop.lastN === null ? '' : String(pop.lastN),
    from: pop.from,
    to: pop.to,
    conditions,
    groupBy: [portable.groupBy[0] ?? '', portable.groupBy[1] ?? ''],
    fixed: null,
  };
}

/** Une question ouverte dans le Lab : une requête, ou deux à comparer. */
export interface LabWork {
  a: Draft;
  /** `null` : pas de comparaison. */
  b: Draft | null;
  /** Nom de chaque requête : enregistrer B ne remplace jamais A. */
  names: { a: string; b: string };
}

export const workOf = (name: string, spec: PortableSpec | QuerySpec): LabWork => ({
  a: fromSpec(spec),
  b: null,
  names: { a: name, b: '' },
});
