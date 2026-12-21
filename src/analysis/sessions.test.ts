import { describe, expect, it } from 'vitest';
import { testRow } from '../matches/test-row';
import { seededRandom } from '../stats/core';
import {
  dayPart,
  resultsByContext,
  resultsByDayPart,
  resultsByPosition,
  sessionPlaces,
  splitSessions,
  streakTest,
} from './sessions';

/** Une session par chaîne (V, D ou x), matchs de 30 min séparés de 10 min, 10 h entre sessions. */
function history(...sessions: string[]) {
  let t = 0;
  let id = 0;
  return sessions.flatMap((s) => {
    t += 36_000;
    return [...s].map((c) => {
      t += 2400;
      const outcome = c === 'V' ? 'win' : c === 'D' ? 'loss' : 'abandon';
      return testRow({ matchId: ++id, startTime: t, durationS: 1800, outcome });
    });
  });
}

describe('sessions', () => {
  it('coupe selon la pause entre la fin d’un match et le début du suivant', () => {
    const rows = [
      testRow({ matchId: 1, startTime: 0, durationS: 1800 }),
      testRow({ matchId: 2, startTime: 1800 + 3600, durationS: 1800 }), // 60 min pile
      testRow({ matchId: 3, startTime: 7200 + 3601, durationS: 1800 }), // une seconde de trop
    ];
    expect(splitSessions([...rows].reverse(), 60).map((s) => s.matches.length)).toEqual([2, 1]);
    expect(splitSessions(rows, 30)).toHaveLength(3);
  });

  it('compte les séries dans la session seulement, un abandon les interrompt', () => {
    const places = sessionPlaces(splitSessions(history('DDV', 'DxD'), 60));
    expect([...places.values()].map((p) => [p.session, p.position, p.lossesBefore])).toEqual([
      [0, 1, 0],
      [0, 2, 1],
      [0, 3, 2],
      [1, 1, 0],
      [1, 2, 1],
      [1, 3, 0],
    ]);
  });

  it('range les résultats par contexte et par position', () => {
    const s = splitSessions(history('DDV', 'VD'), 60);
    const c = resultsByContext(s);
    expect([c.first, c.afterWin, c.afterLoss, c.afterTwoLosses].map((x) => [x.wins, x.n])).toEqual([
      [1, 2],
      [0, 1],
      [1, 2],
      [1, 1],
    ]);
    expect(resultsByPosition(s, 2).map((x) => [x.wins, x.n])).toEqual([
      [1, 2],
      [1, 3],
    ]);
  });
});

describe('effet d’une défaite, simulations à graine', () => {
  /** `level` : chance de gagner propre à chaque session ; `penalty` : effet d'une défaite. */
  const play = (rand: () => number, sessions: number, level: () => number, penalty = 0) =>
    splitSessions(
      history(
        ...Array.from({ length: sessions }, () => {
          const p = level();
          const size = 2 + Math.floor(rand() * 4);
          let s = '';
          for (let i = 0; i < size; i++)
            s += rand() < (s.at(-1) === 'D' ? p - penalty : p) ? 'V' : 'D';
          return s;
        }),
      ),
      60,
    );

  it('ne prend pas de bonnes et de mauvaises sessions pour un effet de série', () => {
    const rand = seededRandom(3);
    let naive = 0;
    let corrected = 0;
    let alarms = 0;
    const runs = 100;
    for (let r = 0; r < runs; r++) {
      // Aucun effet de série, mais des sessions à 25 % et d'autres à 75 %.
      const t = streakTest(play(rand, 40, () => (rand() < 0.5 ? 0.25 : 0.75)));
      if (!t) throw new Error('test attendu');
      naive += t.observed / runs;
      corrected += (t.observed - t.expected) / runs;
      if (t.p < 0.05) alarms++;
    }
    // L'écart brut accuserait la défaite d'une vingtaine de points de baisse.
    expect(naive).toBeLessThan(-15);
    expect(Math.abs(corrected)).toBeLessThan(3);
    expect(alarms / runs).toBeLessThanOrEqual(0.1);
  });

  it('détecte un vrai effet : 25 % de victoires après une défaite', () => {
    const t = streakTest(play(seededRandom(5), 80, () => 0.5, 0.25));
    expect(t?.p).toBeLessThan(0.05);
    expect((t?.observed ?? 0) - (t?.expected ?? 0)).toBeLessThan(-10);
  });

  it('ne conclut pas sans suite de matchs', () => {
    expect(streakTest(splitSessions(history('V', 'D', 'V'), 60))).toBeNull();
  });

  it('range un match selon l’heure locale de son début', () => {
    const at = (h: number) => new Date(2026, 11, 5, h, 30).getTime() / 1000;
    expect([5, 6, 12, 18, 23].map((h) => dayPart(at(h)))).toEqual([
      'night',
      'morning',
      'afternoon',
      'evening',
      'night',
    ]);
    const parts = resultsByDayPart([
      testRow({ matchId: 1, startTime: at(20), outcome: 'win' }),
      testRow({ matchId: 2, startTime: at(21), outcome: 'loss' }),
      testRow({ matchId: 3, startTime: at(21), outcome: 'abandon' }),
    ]);
    expect([parts.evening.wins, parts.evening.n, parts.morning.n]).toEqual([1, 2, 0]);
  });
});
