import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import historyFixture from '../api/fixtures/match-history.json';
import { bulkMatch, historyEntry } from '../api/schemas';
import {
  deriveOutcome,
  fromBulkPlayers,
  fromHistory,
  NormalizeError,
  parseBulkTime,
} from './normalize';

const history = historyFixture.map((m) => historyEntry.parse(m));
const bulk = bulkPlayersFixture.map((m) => bulkMatch.parse(m));

describe('résultat dérivé', () => {
  it("garde l'outcome officiel quand il existe", () => {
    expect(deriveOutcome({ apiOutcome: 2, winningTeam: 0, team: 0, abandonedTimeS: 0 })).toEqual({
      outcome: 'loss',
      source: 'api',
    });
  });

  it("dérive victoire, défaite et abandon quand l'outcome vaut 0", () => {
    const base = { apiOutcome: 0, winningTeam: 1, abandonedTimeS: null };
    expect(deriveOutcome({ ...base, team: 1 })).toEqual({ outcome: 'win', source: 'derive' });
    expect(deriveOutcome({ ...base, team: 0 })).toEqual({ outcome: 'loss', source: 'derive' });
    expect(deriveOutcome({ ...base, team: 1, abandonedTimeS: 600 })).toEqual({
      outcome: 'abandon',
      source: 'derive',
    });
  });

  it('refuse un outcome hors de la liste connue', () => {
    expect(() =>
      deriveOutcome({ apiOutcome: 9, winningTeam: 0, team: 0, abandonedTimeS: 0 }),
    ).toThrow(NormalizeError);
  });

  it("la règle dérivée reproduit l'outcome officiel sur les matchs de l'extrait", () => {
    for (const entry of history.filter(
      (m) => m.player_match_outcome === 1 || m.player_match_outcome === 2,
    )) {
      const derived = deriveOutcome({
        apiOutcome: 0,
        winningTeam: entry.match_result,
        team: entry.player_team,
        abandonedTimeS: entry.abandoned_time_s,
      });
      expect(derived.outcome).toBe(entry.player_match_outcome === 1 ? 'win' : 'loss');
    }
  });
});

describe('cohérence historique / lot sur les mêmes matchs', () => {
  const byId = new Map(history.map((m) => [m.match_id, m]));

  it('même date, même mode, même équipe gagnante', () => {
    let compared = 0;
    for (const raw of bulk) {
      const h = byId.get(raw.match_id);
      if (!h) continue;
      compared++;
      const { match } = fromBulkPlayers(raw, 0);
      const fromH = fromHistory(h, 0).match;
      expect(match.startTime).toBe(fromH.startTime);
      expect(match.matchMode).toBe(fromH.matchMode);
      expect(match.gameMode).toBe(fromH.gameMode);
      expect(match.winningTeam).toBe(fromH.winningTeam);
    }
    expect(compared).toBe(5);
  });
});

describe('normalisation du lot', () => {
  it('convertit la date texte en secondes UTC', () => {
    expect(parseBulkTime('2026-12-04 19:05:53')).toBe(Date.UTC(2026, 11, 4, 19, 5, 53) / 1000);
  });

  it('une liste de bans vide veut dire « inconnu »', () => {
    const raw = { ...bulk[0], banned_hero_ids: [] } as (typeof bulk)[number];
    const { match, bans } = fromBulkPlayers(raw, 0);
    expect(match.bansKnown).toBe(false);
    expect(bans).toEqual([]);
  });

  it('rejette une composition incomplète', () => {
    const raw = { ...bulk[0], players: bulk[0]?.players.slice(0, 11) } as (typeof bulk)[number];
    expect(() => fromBulkPlayers(raw, 0)).toThrow(/incomplète/);
  });

  it('rejette un mode de match inconnu au lieu de le deviner', () => {
    const raw = { ...bulk[0], match_mode: 'Brawl' } as (typeof bulk)[number];
    expect(() => fromBulkPlayers(raw, 0)).toThrow(/mode de match inconnu/);
  });

  it('garde un Street Brawl à 8 joueurs, avec son mode', () => {
    const raw = {
      ...bulk[0],
      game_mode: 'StreetBrawl',
      players: bulk[0]?.players.slice(0, 8),
    } as (typeof bulk)[number];
    const { match, players } = fromBulkPlayers(raw, 0);
    expect(match.gameMode).toBe(4);
    expect(players).toHaveLength(8);
  });
});
