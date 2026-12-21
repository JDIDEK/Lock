// QuerySpec v1 du Data Lab (docs/04-lab.md §2) : validée par Zod avant toute
// compilation. Aucun champ libre : uniquement des identifiants et des nombres.
import { z } from 'zod';

const heroIds = z.array(z.number().int().nonnegative()).min(1).max(64);

/**
 * Valeurs d'un match. Les ajouts de docs/13 §8 élargissent la v1 sans rien y changer :
 * une requête écrite avant reste valide telle quelle.
 */
export const NUMBER_FIELDS = [
  'duration_min',
  'kills',
  'deaths',
  'assists',
  'net_worth',
  'souls_per_min',
  'last_hits',
  'denies',
  /** Avance de mon équipe en âmes à 9 et 15 minutes, négative si elle est derrière. */
  'lead_9',
  'lead_15',
  /** Place du match dans sa session, 1 pour le premier. */
  'session_position',
  /** Défaites d'affilée juste avant, dans la même session. */
  'losses_before',
] as const;
export type NumberField = (typeof NUMBER_FIELDS)[number];

const heroCondition = z.strictObject({
  kind: z.literal('hero'),
  op: z.enum(['in', 'not_in']),
  heroes: heroIds,
});
/** `in` : au moins un de ces héros présent ; `not_in` : aucun d'eux présent. */
const presenceCondition = z.strictObject({
  kind: z.enum(['enemy', 'ally']),
  op: z.enum(['in', 'not_in']),
  heroes: heroIds,
});
/** Objet acheté au moins une fois pendant le match, revendu ou non. */
const itemCondition = z.strictObject({
  kind: z.literal('item'),
  op: z.enum(['in', 'not_in']),
  items: z.array(z.number().int().nonnegative()).min(1).max(64),
});
const resultCondition = z.strictObject({
  kind: z.literal('result'),
  value: z.enum(['win', 'loss']),
});
const numberCondition = z
  .strictObject({
    kind: z.literal('number'),
    field: z.enum(NUMBER_FIELDS),
    op: z.enum(['eq', 'ne', 'gt', 'lt', 'between']),
    value: z.number().finite(),
    value2: z.number().finite().optional(),
  })
  .refine((c) => c.op !== 'between' || (c.value2 !== undefined && c.value2 >= c.value), {
    message: '« entre » demande deux bornes dans l’ordre',
  });

export const condition = z.union([
  heroCondition,
  presenceCondition,
  itemCondition,
  resultCondition,
  numberCondition,
]);
export type Condition = z.infer<typeof condition>;

export interface Group {
  kind: 'group';
  op: 'and' | 'or';
  not?: boolean | undefined;
  children: Node[];
}
export type Node = Condition | Group;

const MAX_DEPTH = 4;
const MAX_CONDITIONS = 32;

export const node: z.ZodType<Node> = z.lazy(() =>
  z.union([
    condition,
    z.strictObject({
      kind: z.literal('group'),
      op: z.enum(['and', 'or']),
      not: z.boolean().optional(),
      children: z.array(node).max(MAX_CONDITIONS),
    }),
  ]),
);

export const GROUP_BY = [
  'hero',
  'enemy',
  'ally',
  'week',
  'duration',
  'badge_tier',
  'lead_9',
  'session_position',
  'losses_before',
] as const;
export type GroupBy = (typeof GROUP_BY)[number];

const populationFields = {
  mode: z.enum(['normal', 'all']),
  /** Secondes Unix, bornes incluses ; `null` = sans borne. */
  from: z.number().int().nullable(),
  to: z.number().int().nullable(),
  /** Appliqué avant les conditions (cahier §8.3). */
  lastN: z.number().int().positive().max(100_000).nullable(),
};

interface SpecBody {
  population: { from: number | null; to: number | null };
  where: Node;
  groupBy: GroupBy[];
}

// Objets stricts à tous les niveaux : un champ inconnu est refusé, pas ignoré
// (fichiers .lockiq venus d'ailleurs, docs/04-lab.md §6.2).
function checked<T extends z.ZodType<SpecBody>>(schema: T) {
  return schema
    .refine((s) => new Set(s.groupBy).size === s.groupBy.length, {
      message: 'deux regroupements identiques',
    })
    .refine((s) => depth(s.where) <= MAX_DEPTH && countConditions(s.where) <= MAX_CONDITIONS, {
      message: 'requête trop imbriquée',
    })
    .refine(
      (s) =>
        s.population.from === null ||
        s.population.to === null ||
        s.population.from <= s.population.to,
      { message: 'période inversée' },
    );
}

const specFields = {
  version: z.literal(1),
  where: node,
  groupBy: z.array(z.enum(GROUP_BY)).max(2),
};

export const querySpec = checked(
  z.strictObject({
    ...specFields,
    population: z.strictObject({ accountId: z.number().int().nonnegative(), ...populationFields }),
  }),
);
export type QuerySpec = z.infer<typeof querySpec>;

/** QuerySpec sans compte : ce qui se partage dans un fichier .lockiq. */
export const portableSpec = checked(
  z.strictObject({ ...specFields, population: z.strictObject(populationFields) }),
);
export type PortableSpec = z.infer<typeof portableSpec>;

export function toPortable(spec: QuerySpec): PortableSpec {
  const { accountId: _, ...population } = spec.population;
  return { ...spec, population };
}

export function forAccount(spec: PortableSpec, accountId: number): QuerySpec {
  return { ...spec, population: { accountId, ...spec.population } };
}

function depth(n: Node): number {
  return n.kind === 'group' ? 1 + Math.max(0, ...n.children.map(depth)) : 0;
}

function countConditions(n: Node): number {
  return n.kind === 'group' ? n.children.reduce((s, c) => s + countConditions(c), 0) : 1;
}

/** Données dont dépend la requête, au-delà de l'historique : elles peuvent manquer. */
export interface Needs {
  /** Composition des deux équipes. */
  lineup: boolean;
  items: boolean;
  /** Relevés d'âmes en cours de match. */
  leads: boolean;
  /** Place dans la session : toujours connue, mais coûteuse à calculer. */
  session: boolean;
}

export function needsOf(spec: QuerySpec): Needs {
  const needs = { lineup: false, items: false, leads: false, session: false };
  const use = (key: GroupBy | NumberField | Condition['kind']) => {
    if (key === 'enemy' || key === 'ally') needs.lineup = true;
    else if (key === 'item') needs.items = true;
    else if (key === 'lead_9' || key === 'lead_15') needs.leads = true;
    else if (key === 'session_position' || key === 'losses_before') needs.session = true;
  };
  const visit = (n: Node): void => {
    if (n.kind === 'group') n.children.forEach(visit);
    else use(n.kind === 'number' ? n.field : n.kind);
  };
  visit(spec.where);
  spec.groupBy.forEach(use);
  return needs;
}

export const emptyWhere = (): Group => ({ kind: 'group', op: 'and', children: [] });
