import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from './fixtures/bulk-players.json';
import bulkSelfFixture from './fixtures/bulk-self.json';
import detailFixture from './fixtures/match-detail.json';
import historyFixture from './fixtures/match-history.json';
import { bulkMatch, historyEntry, matchDetail, matchKey, parseEach } from './schemas';

describe('schémas sur de vraies réponses (anonymisées)', () => {
  it("valide tout l'historique", () => {
    const { valid, rejected } = parseEach(historyEntry, historyFixture, matchKey);
    expect(rejected).toEqual([]);
    expect(valid).toHaveLength(5);
    // L'extrait couvre les cas limites mesurés au spike.
    expect(valid.some((m) => m.player_match_outcome === 0)).toBe(true);
    expect(valid.some((m) => m.abandoned_time_s === null)).toBe(true);
    expect(valid.some((m) => m.ranked_display_badge === 0)).toBe(true);
  });

  it('valide le lot à 12 joueurs et le lot personnel', () => {
    const players = parseEach(bulkMatch, bulkPlayersFixture, matchKey);
    expect(players.rejected).toEqual([]);
    expect(players.valid.every((m) => m.players.length === 12)).toBe(true);

    const self = parseEach(bulkMatch, bulkSelfFixture, matchKey);
    expect(self.rejected).toEqual([]);
    const me = self.valid[0]?.players[0];
    expect(me?.items?.length).toBeGreaterThan(0);
    expect(Object.keys(me?.final_stats ?? {}).length).toBeGreaterThan(20);
  });

  it("valide le détail d'un match", () => {
    const result = matchDetail.safeParse(detailFixture);
    expect(result.success).toBe(true);
    expect(result.data?.match_info.players).toHaveLength(12);
  });

  it('rejette un enregistrement invalide sans perdre les autres', () => {
    const broken = structuredClone(historyFixture) as Record<string, unknown>[];
    // biome-ignore lint/style/noNonNullAssertion: l'extrait contient 5 matchs
    broken[1]!.player_team = 2;
    const { valid, rejected } = parseEach(historyEntry, broken, matchKey);
    expect(valid).toHaveLength(4);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.key).toBe(String(historyFixture[1]?.match_id));
    expect(rejected[0]?.reason).toMatch(/^player_team/);
  });

  it("n'invente pas de valeur pour un champ requis absent", () => {
    const { match_result: _, ...withoutResult } = historyFixture[0] as Record<string, unknown>;
    expect(historyEntry.safeParse(withoutResult).success).toBe(false);
  });

  it("rejette en entier une réponse qui n'est pas une liste", () => {
    const { valid, rejected } = parseEach(historyEntry, { error: 'x' }, matchKey);
    expect(valid).toEqual([]);
    expect(rejected[0]?.reason).toMatch(/liste attendue/);
  });

  it('ignore les champs inconnus', () => {
    const extra = { ...(historyFixture[0] as object), nouveau_champ: 1 };
    const parsed = historyEntry.parse(extra);
    expect('nouveau_champ' in parsed).toBe(false);
  });
});
