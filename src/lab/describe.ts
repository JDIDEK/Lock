// Phrase en langage naturel d'une QuerySpec (cahier F13) : toujours visible,
// générée depuis la spec elle-même, jamais saisie.
import type { Condition, GroupBy, Node, NumberField, PortableSpec } from './spec';

export interface Phrases {
  intro: (scope: string) => string;
  lastN: (n: string) => string;
  all: string;
  modeNormal: string;
  modeAll: string;
  between: (from: string, to: string) => string;
  since: (from: string) => string;
  until: (to: string) => string;
  and: string;
  or: string;
  not: (inner: string) => string;
  heroIn: (heroes: string) => string;
  heroNotIn: (heroes: string) => string;
  enemyIn: (heroes: string) => string;
  enemyNotIn: (heroes: string) => string;
  allyIn: (heroes: string) => string;
  allyNotIn: (heroes: string) => string;
  itemIn: (items: string) => string;
  itemNotIn: (items: string) => string;
  result: { win: string; loss: string };
  field: Record<NumberField, string>;
  op: { eq: string; ne: string; gt: string; lt: string };
  rangeOp: (low: string, high: string) => string;
  heroList: (names: string[]) => string;
  groupBy: Record<GroupBy, string>;
  by: (dims: string) => string;
  where: (conditions: string) => string;
}

export interface DescribeContext {
  p: Phrases;
  heroName: (id: number) => string;
  itemName: (id: number) => string;
  date: (unixSeconds: number) => string;
  number: (v: number) => string;
}

function describeCondition(c: Condition, ctx: DescribeContext): string {
  const { p } = ctx;
  switch (c.kind) {
    case 'hero':
    case 'enemy':
    case 'ally': {
      const names = p.heroList(c.heroes.map(ctx.heroName));
      const key = `${c.kind}${c.op === 'in' ? 'In' : 'NotIn'}` as const;
      return p[key](names);
    }
    case 'item': {
      const names = p.heroList(c.items.map(ctx.itemName));
      return c.op === 'in' ? p.itemIn(names) : p.itemNotIn(names);
    }
    case 'result':
      return p.result[c.value];
    case 'number':
      return c.op === 'between'
        ? `${p.field[c.field]} ${p.rangeOp(ctx.number(c.value), ctx.number(c.value2 ?? c.value))}`
        : `${p.field[c.field]} ${p.op[c.op]} ${ctx.number(c.value)}`;
  }
}

function describeNode(n: Node, ctx: DescribeContext, top: boolean): string {
  if (n.kind !== 'group') return describeCondition(n, ctx);
  const parts = n.children.map((c) => describeNode(c, ctx, false)).filter(Boolean);
  if (parts.length === 0) return '';
  const joined = parts.join(n.op === 'and' ? ctx.p.and : ctx.p.or);
  const wrapped = !top && parts.length > 1 ? `(${joined})` : joined;
  return n.not ? ctx.p.not(wrapped) : wrapped;
}

export function describeSpec(spec: PortableSpec, ctx: DescribeContext): string {
  const { p } = ctx;
  const pop = spec.population;
  const scope = [
    pop.lastN === null ? p.all : p.lastN(ctx.number(pop.lastN)),
    pop.mode === 'normal' ? p.modeNormal : p.modeAll,
    pop.from !== null && pop.to !== null
      ? p.between(ctx.date(pop.from), ctx.date(pop.to))
      : pop.from !== null
        ? p.since(ctx.date(pop.from))
        : pop.to !== null
          ? p.until(ctx.date(pop.to))
          : '',
  ]
    .filter(Boolean)
    .join(' ');
  const conditions = describeNode(spec.where, ctx, true);
  const dims = spec.groupBy.map((g) => p.groupBy[g]).join(p.and);
  return [p.intro(scope), conditions && p.where(conditions), dims && p.by(dims)]
    .filter(Boolean)
    .join('')
    .concat('.');
}
