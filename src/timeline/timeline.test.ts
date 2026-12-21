import { describe, expect, it } from 'vitest';
import { leadAt, leadSeries, objectiveKind, toTimeline } from './timeline';

const stat = (t: number, nw: number) => ({
  time_stamp_s: t,
  net_worth: nw,
  player_damage: nw / 2,
  boss_damage: 0,
  player_healing: 0,
  player_damage_taken: 0,
  kills: 0,
  deaths: 0,
  assists: 0,
});
const body = (over: object = {}) => ({
  match_info: {
    players: [
      { player_slot: 1, team: 0, stats: [stat(540, 5000), stat(900, 9000), stat(1000, 11000)] },
      { player_slot: 7, team: 1, stats: [stat(540, 4000), stat(900, 9500), stat(1000, 10000)] },
    ],
    objectives: [
      { team: 1, team_objective_id: 5, destroyed_time_s: 800 },
      { team: 0, team_objective_id: 1, destroyed_time_s: 0 },
      { team: 1, team_objective_id: 1, destroyed_time_s: 400 },
    ],
    mid_boss: [{ team_killed: 0, team_claimed: 1, destroyed_time_s: 700 }],
    ...over,
  },
});

describe('déroulé de match', () => {
  it('garde les relevés alignés et les objectifs détruits, dans l’ordre', () => {
    const tl = toTimeline(body());
    expect(tl?.t).toEqual([540, 900, 1000]);
    expect(tl?.objectives).toEqual([
      [1, 1, 400],
      [1, 5, 800],
    ]);
    expect(tl?.midBoss).toEqual([[0, 1, 700]]);
  });

  it('calcule l’avance de l’équipe 0, jamais sur le relevé final', () => {
    const tl = toTimeline(body());
    if (!tl) throw new Error('déroulé attendu');
    expect(leadSeries(tl)).toEqual([1000, -500, 1000]);
    expect(leadAt(tl, 540)).toBe(1000);
    expect(leadAt(tl, 1000)).toBeNull();
    expect(leadAt(tl, 1200)).toBeNull();
  });

  it('prolonge le dernier état d’un joueur parti tôt', () => {
    const b = body();
    b.match_info.players[1]?.stats.pop();
    expect(toTimeline(b)?.players[1]?.nw).toEqual([4000, 9500, 9500]);
  });

  it('refuse des relevés absents, illisibles ou désalignés sans lever d’erreur', () => {
    expect(toTimeline({})).toBeNull();
    expect(toTimeline(body({ players: [{ player_slot: 1, team: 0, stats: [] }] }))).toBeNull();
    const b = body();
    const s = b.match_info.players[1]?.stats[0];
    if (s) s.time_stamp_s = 541;
    expect(toTimeline(b)).toBeNull();
  });

  it('range les objectifs par famille', () => {
    expect([1, 6, 13, 10, 0, 9, 99].map(objectiveKind)).toEqual([
      'guardian',
      'walker',
      'base_guardian',
      'shrine',
      'patron',
      'patron',
      null,
    ]);
  });
});
