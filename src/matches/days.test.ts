import { describe, expect, it } from 'vitest';
import { groupByDay, localDay } from './days';

const at = (y: number, m: number, d: number, h: number) =>
  Math.floor(new Date(y, m - 1, d, h).getTime() / 1000);

describe('groupByDay', () => {
  it('un en-tête par jour local, avec le bilan exact et le delta de points', () => {
    const rows = [
      { startTime: at(2026, 12, 12, 23), outcome: 'win' as const, rankedDelta: 350 },
      { startTime: at(2026, 12, 12, 1), outcome: 'loss' as const, rankedDelta: -200 },
      { startTime: at(2026, 12, 11, 22), outcome: 'win' as const },
      { startTime: at(2026, 12, 11, 20), outcome: 'abandon' as const },
    ];
    const items = groupByDay(rows);
    expect(items.map((i) => i.kind)).toEqual(['day', 'match', 'match', 'day', 'match', 'match']);
    expect(items[0]).toEqual({
      kind: 'day',
      summary: {
        day: localDay(at(2026, 12, 12, 23)),
        wins: 1,
        losses: 1,
        others: 0,
        rankedDelta: 150,
      },
    });
    expect(items[3]).toMatchObject({
      summary: { wins: 1, losses: 0, others: 1, rankedDelta: null },
    });
    // L'index renvoie à la liste d'origine (clavier, sélection).
    expect(items[5]).toMatchObject({ kind: 'match', index: 3 });
  });

  it('liste vide', () => {
    expect(groupByDay([])).toEqual([]);
  });
});
