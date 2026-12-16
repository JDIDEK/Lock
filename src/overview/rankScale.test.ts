import { describe, expect, it } from 'vitest';
import type { RankPoint } from './rank';
import { ordinalScale, pointsScale } from './rankScale';

const XP = [1000, 1000, 1000, 1000, 1000, 1500];
const at = (badge: number, points?: number): RankPoint =>
  points === undefined ? { t: 0, badge } : { t: 0, badge, points };

describe('échelles de la courbe de rang', () => {
  it('en crans : bandes de palier entières, palier suivant en haut', () => {
    const s = ordinalScale([at(104), at(111)]);
    expect(s.tiers.map((b) => b.tier)).toEqual([10, 11]);
    expect(s.lines.map((l) => l.tier)).toEqual([10, 11]); // pas de palier 12
    expect(s.subs).toHaveLength(10);
  });

  it('en points : grille de la saison, Eternus sans divisions, haut au millier', () => {
    const s = pointsScale([at(103, 61_075), at(116, 86_725)], XP);
    expect([s.lo, s.hi]).toEqual([58_500, 87_000]);
    expect(s.tiers).toEqual([
      { tier: 10, from: 58_500, to: 65_000 },
      { tier: 11, from: 65_000, to: 87_000 },
    ]);
    expect(s.subs).toEqual([59_500, 60_500, 61_500, 62_500, 63_500]);
  });

  it('en points sous Eternus : le palier suivant borne le haut', () => {
    const s = pointsScale([at(104, 61_500), at(105, 62_900)], XP);
    expect(s.hi).toBe(65_000);
    expect(s.lines.at(-1)).toEqual({ tier: 11, at: 65_000 });
  });
});
