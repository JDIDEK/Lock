import { describe, expect, it } from 'vitest';
import { bandBadges, fromOrdinal, toOrdinal } from './badges';
import { buildCells, type MyPairMatch, type PairCount, type PopulationCounts } from './cells';

describe('badges', () => {
  it('rang ordinal aller-retour, y compris entre deux paliers', () => {
    expect(toOrdinal(116)).toBe(71);
    expect(fromOrdinal(toOrdinal(73))).toBe(73);
    expect(bandBadges(116, 1)).toEqual([115, 116]);
    expect(bandBadges(111, 1)).toEqual([106, 111, 112]);
  });
});

/** Population fictive : `table[month|badge|hero|other]`. */
function population(table: Record<string, PairCount>, downloaded: Set<string>): PopulationCounts {
  return {
    pair: (month, badge, hero, other) =>
      downloaded.has(`${month}|${badge}`)
        ? (table[`${month}|${badge}|${hero}|${other}`] ?? { wins: 0, matches: 0 })
        : undefined,
    anyHero: (month, badge, other) => {
      if (!downloaded.has(`${month}|${badge}`)) return undefined;
      let wins = 0;
      let matches = 0;
      for (const [key, c] of Object.entries(table)) {
        const [m, b, , o] = key.split('|');
        if (m === month && Number(b) === badge && Number(o) === other) {
          wins += c.wins;
          matches += c.matches;
        }
      }
      return { wins, matches };
    },
  };
}

const mine = (over: Partial<MyPairMatch>): MyPairMatch => ({
  matchId: 1,
  month: '2026-11',
  badge: 114,
  hero: 1,
  other: 13,
  won: false,
  eligible: true,
  ...over,
});

describe('cellules de référence', () => {
  it('retire mes propres matchs de la population (auto-inclusion)', () => {
    // Population : 120 matchs, 60 victoires, dont mes 20 matchs (5 victoires).
    const myMatches = Array.from({ length: 20 }, (_, i) => mine({ matchId: i, won: i < 5 }));
    const counts = population(
      { '2026-11|114|1|13': { wins: 60, matches: 120 } },
      new Set(['2026-11|114']),
    );
    const { cells } = buildCells(myMatches, ['2026-11'], counts);
    const [cell] = [...cells.values()];
    // Sans moi : 100 matchs, 55 victoires → pLoss = 0,45 (et non 0,5).
    expect(cell?.n).toBe(100);
    expect(cell?.pLoss).toBeCloseTo(0.45, 12);
  });

  it('filtre : seuls les matchs retenus sont observés, mais tous mes matchs sont retirés', () => {
    // 20 de mes matchs avec Haze en face ; le filtre n'en retient que 5.
    const myMatches = Array.from({ length: 20 }, (_, i) => mine({ matchId: i, won: i < 5 }));
    const counts = population(
      { '2026-11|114|1|13': { wins: 60, matches: 120 } },
      new Set(['2026-11|114']),
    );
    const { cells, observations } = buildCells(
      myMatches,
      ['2026-11'],
      counts,
      (m) => m.matchId < 5,
    );
    expect(observations.map((o) => o.matchId)).toEqual([0, 1, 2, 3, 4]);
    // La référence reste « population moins mes 20 matchs », pas moins les 5 filtrés.
    expect([...cells.values()][0]?.n).toBe(100);
  });

  it('signale les badges à télécharger avant de conclure', () => {
    const counts = population({}, new Set());
    const result = buildCells([mine({})], ['2026-11'], counts);
    expect(result.observations).toEqual([]);
    expect(result.missing).toEqual([{ month: '2026-11', badge: 114 }]);
  });

  it('élargit la bande quand la paire est trop rare', () => {
    const counts = population(
      {
        '2026-11|114|1|13': { wins: 20, matches: 40 },
        '2026-11|113|1|13': { wins: 30, matches: 40 },
        '2026-11|115|1|13': { wins: 10, matches: 40 },
      },
      new Set(['2026-11|113', '2026-11|114', '2026-11|115']),
    );
    const { cells, observations } = buildCells([mine({ won: true })], ['2026-11'], counts);
    expect(observations[0]?.cell).toBe('pair|1|13|2026-11|113-115');
    // 120 matchs moins le mien (gagné) : 119 matchs, 59 victoires.
    expect(cells.get('pair|1|13|2026-11|113-115')).toEqual({ n: 119, pLoss: 1 - 59 / 119 });
  });

  it('passe au repli « tous héros » quand même la période entière ne suffit pas', () => {
    const months = ['2026-11'];
    const badges = bandBadges(114, 6);
    const table: Record<string, PairCount> = { '2026-11|114|1|13': { wins: 5, matches: 10 } };
    for (const b of badges) table[`2026-11|${b}|2|13`] = { wins: 30, matches: 50 };
    const counts = population(table, new Set(badges.map((b) => `2026-11|${b}`)));
    const result = buildCells([mine({})], months, counts);
    expect(result.fallbacks).toBe(1);
    expect(result.observations[0]?.cell.startsWith('any|13|')).toBe(true);
  });

  it('les matchs non éligibles servent à la correction mais ne sont pas analysés', () => {
    const counts = population(
      { '2026-11|114|1|13': { wins: 100, matches: 200 } },
      new Set(['2026-11|114']),
    );
    const result = buildCells(
      [mine({ matchId: 1 }), mine({ matchId: 2, eligible: false, won: true })],
      ['2026-11'],
      counts,
    );
    expect(result.observations).toHaveLength(1);
    expect([...result.cells.values()][0]).toEqual({ n: 198, pLoss: 1 - 99 / 198 });
  });
});
