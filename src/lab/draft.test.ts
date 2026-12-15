import { describe, expect, it } from 'vitest';
import { emptyDraft, fromSpec, newCondition, toSpec } from './draft';
import { runQuery } from './run';
import type { Node } from './spec';
import { HAZE, ME, POCKET, seed, spec } from './test-fixture';

describe('brouillon du constructeur', () => {
  it('une requête de l’éditeur se recharge à l’identique', () => {
    const draft = {
      ...emptyDraft(),
      lastN: '8',
      groupBy: ['enemy', 'duration'] as const,
      conditions: [
        { ...newCondition('hero'), hero: POCKET },
        { ...newCondition('enemy'), hero: HAZE, negate: true },
        {
          ...newCondition('number'),
          field: 'kills' as const,
          op: 'between' as const,
          value: '2',
          value2: '5',
        },
        { ...newCondition('result'), result: 'loss' as const },
      ],
    };
    const original = toSpec({ ...draft, groupBy: [...draft.groupBy] }, ME);
    if (!original) throw new Error('spec invalide');
    const reloaded = fromSpec(original);
    expect(reloaded.fixed).toBeNull();
    expect(toSpec(reloaded, ME)).toEqual(original);
  });

  it('« aucun de h » devient « NON h », avec les mêmes résultats', async () => {
    const db = await seed();
    const notIn = spec({
      where: {
        kind: 'group',
        op: 'and',
        children: [{ kind: 'enemy', op: 'not_in', heroes: [HAZE] }],
      },
    });
    const draft = fromSpec(notIn);
    expect(draft.conditions[0]).toMatchObject({ kind: 'enemy', hero: HAZE, negate: true });
    const back = toSpec(draft, ME);
    if (!back) throw new Error('spec invalide');
    expect(await runQuery(db, back)).toEqual(await runQuery(db, notIn));
  });

  it('une requête plus riche reste exécutable telle quelle', () => {
    const or: Node = {
      kind: 'group',
      op: 'or',
      children: [
        { kind: 'enemy', op: 'in', heroes: [HAZE, 20] },
        { kind: 'result', value: 'win' },
      ],
    };
    const rich = spec({ where: or });
    const draft = fromSpec(rich);
    expect(draft.fixed).not.toBeNull();
    expect(toSpec(draft, ME)).toEqual(rich);
    const dated = { ...spec(), population: { ...spec().population, from: 0 } };
    expect(fromSpec(dated).fixed).not.toBeNull();
  });
});
