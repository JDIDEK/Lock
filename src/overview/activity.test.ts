import { describe, expect, it } from 'vitest';
import { buildActivityGrid } from './activity';

describe('buildActivityGrid', () => {
  it('regroupe les matchs par jour local et exclut les jours futurs', () => {
    // Jeudi 17 décembre 2026 à 14h UTC
    const now = Date.UTC(2026, 11, 17, 14, 0, 0) / 1000;
    const matches = [
      { matchId: 1, startTime: now - 3600, outcome: 'win' as const },
      { matchId: 2, startTime: now - 7200, outcome: 'loss' as const },
      { matchId: 3, startTime: now - 86_400 * 3, outcome: 'win' as const },
      // Hors fenêtre (il y a 200 jours)
      { matchId: 4, startTime: now - 86_400 * 200, outcome: 'win' as const },
    ];
    const grid = buildActivityGrid(matches, now, 12);
    expect(grid.weeks).toHaveLength(12);
    expect(grid.totalMatches).toBe(3);
    expect(grid.activeDays).toBe(2);
    expect(grid.maxTotal).toBe(2);
    const lastWeek = grid.weeks.at(-1);
    expect(lastWeek?.some((c) => c === null)).toBe(true);
    const todayCell = lastWeek?.find((c) => c !== null && c.total === 2);
    expect(todayCell?.wins).toBe(1);
    expect(todayCell?.losses).toBe(1);
    expect(todayCell?.matchIds).toEqual([1, 2]);
  });
});
