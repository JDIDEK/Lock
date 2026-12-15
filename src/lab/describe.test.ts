import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import { type DescribeContext, describeSpec } from './describe';
import { type QuerySpec, querySpec } from './spec';

const names: Record<number, string> = { 13: 'Haze', 50: 'Pocket', 7: 'Wraith' };
const ctx = (p: DescribeContext['p']): DescribeContext => ({
  p,
  heroName: (id) => names[id] ?? `#${id}`,
  date: (s) => new Date(s * 1000).toISOString().slice(0, 10),
  number: (v) => String(v),
});

const example: QuerySpec = querySpec.parse({
  version: 1,
  population: { accountId: 1, mode: 'normal', from: null, to: null, lastN: 100 },
  where: {
    kind: 'group',
    op: 'and',
    children: [
      { kind: 'hero', op: 'in', heroes: [50] },
      { kind: 'enemy', op: 'in', heroes: [13] },
      { kind: 'number', field: 'duration_min', op: 'gt', value: 25 },
      {
        kind: 'group',
        op: 'or',
        not: true,
        children: [
          { kind: 'ally', op: 'in', heroes: [7] },
          { kind: 'result', value: 'loss' },
        ],
      },
    ],
  },
  groupBy: ['enemy'],
});

describe('phrase en langage naturel', () => {
  it('reprend l’exemple du cahier (§8.3), en français', () => {
    expect(describeSpec(example, ctx(fr.lab.phrases))).toBe(
      'Taux de victoire sur vos 100 derniers matchs en mode normal, quand vous jouez Pocket et quand Haze est adverse et durée (min) > 25 et sauf si (quand Wraith est allié ou en défaite), par héros adverse.',
    );
  });

  it('en anglais, sans condition ni regroupement', () => {
    const plain = querySpec.parse({
      ...example,
      where: { kind: 'group', op: 'and', children: [] },
      groupBy: [],
    });
    expect(describeSpec(plain, ctx(en.lab.phrases))).toBe(
      'Win rate over your last 100 matches in normal mode.',
    );
  });
});
