import { describe, expect, it } from 'vitest';
import type { BenchPoint } from '../benchmarks/compute';
import { METRICS, type Metric } from '../benchmarks/metrics';
import { seededRandom } from '../stats/core';
import { buildCoach, type Goal, goalProgress, isImproving } from './coach';
import type { DimensionTrend } from './progression';

/** Joueur fictif : percentile moyen par statistique, 3 matchs par session, 2 héros. */
function player(
  seed: number,
  n: number,
  level: Partial<Record<Metric, number>> = {},
  heroLevel: (hero: number, metric: Metric) => number = () => 0,
): BenchPoint[] {
  const rand = seededRandom(seed);
  const out: BenchPoint[] = [];
  let mood = 0;
  for (let i = 0; i < n; i++) {
    if (i % 3 === 0) mood = (rand() - 0.5) * 16;
    const hero = rand() < 0.7 ? 1 : 2;
    for (const metric of METRICS) {
      const base = (level[metric] ?? 50) + heroLevel(hero, metric);
      const pct = Math.min(99.5, Math.max(0.5, base + mood + (rand() - 0.5) * 80));
      out.push({
        matchId: i,
        t: i * 1000,
        hero,
        metric,
        value: 0,
        pct,
        cell: '',
        session: Math.floor(i / 3),
      });
    }
  }
  return out;
}

describe('coach', () => {
  it('nomme une vraie faiblesse, avec son effectif et ses matchs', () => {
    const report = buildCoach({ points: player(1, 60, { accuracy: 25 }), trends: [] });
    const first = report.priorities[0];
    expect(first?.kind === 'metric' && first.metric).toBe('accuracy');
    if (first?.kind !== 'metric') return;
    expect(first.hero).toBeNull();
    expect(first.n).toBe(60);
    expect(first.high).toBeLessThan(50);
    expect(first.matchIds).toHaveLength(5);
  });

  it('cite au plus trois priorités, une par facette, sans KDA ni statistique de style', () => {
    const low = Object.fromEntries(METRICS.map((m) => [m, 22]));
    const report = buildCoach({ points: player(2, 90, low), trends: [] });
    expect(report.priorities).toHaveLength(3);
    const metrics = report.priorities.map((f) => (f.kind === 'metric' ? f.dimension : ''));
    expect(new Set(metrics).size).toBe(3);
    expect(report.strengths).toEqual([]);
  });

  it('fait passer après les autres un défaut dont la facette progresse déjà', () => {
    const points = player(5, 90, { accuracy: 20, deaths: 32 });
    const order = (r: ReturnType<typeof buildCoach>) =>
      r.priorities.map((f) => (f.kind === 'metric' ? f.dimension : ''));
    expect(order(buildCoach({ points, trends: [] }))[0]).toBe('mechanics');
    const rising: DimensionTrend = {
      dimension: 'mechanics',
      nBefore: 30,
      nAfter: 30,
      estimate: null,
      q: 0.01,
      verdict: 'up',
      heroMix: null,
      sameHeroes: null,
    };
    const report = buildCoach({ points, trends: [rising] });
    expect(order(report)).toEqual(['survival', 'mechanics']);
    expect(report.priorities.map(isImproving)).toEqual([false, true]);
  });

  it('ne dit rien sur trop peu de matchs', () => {
    const report = buildCoach({ points: player(3, 8, { accuracy: 5 }), trends: [] });
    expect(report.priorities).toEqual([]);
    expect(report.pending).toEqual([]);
    expect(report.tested).toBe(0);
  });

  it('invente rarement une faiblesse à un joueur moyen (150 joueurs simulés)', () => {
    let wrong = 0;
    for (let s = 0; s < 150; s++)
      if (buildCoach({ points: player(1000 + s, 60), trends: [] }).priorities.length > 0) wrong++;
    // Une trentaine d'hypothèses par joueur ; sans contrôle, presque tous en auraient une.
    expect(wrong / 150).toBeLessThan(0.08);
  });

  it('attribue au bon héros un défaut qui n’existe que sur lui', () => {
    const report = buildCoach({
      points: player(4, 150, {}, (hero, metric) => (hero === 2 && metric === 'deaths' ? -38 : 0)),
      trends: [],
    });
    const f = report.priorities.find((p) => p.kind === 'metric' && p.metric === 'deaths');
    expect(f?.kind === 'metric' && f.hero).toBe(2);
  });

  it('range un écart incertain dans « à confirmer », pas dans les priorités', () => {
    const report = buildCoach({ points: player(5, 15, { boss_damage_per_min: 36 }), trends: [] });
    const all = [...report.priorities, ...report.pending].map((f) => f.id);
    expect(report.pending.length + report.priorities.length).toBe(new Set(all).size);
    for (const f of report.pending) expect(f.q >= 0.1 || f.high >= 50).toBe(true);
  });
});

describe('suivi d’un objectif', () => {
  const goal: Goal = {
    id: 1,
    metric: 'accuracy',
    hero: null,
    baselinePct: 25,
    baselineN: 60,
    createdAt: 60_000,
    closedAt: null,
  };
  it('attend 10 matchs avant de conclure, puis voit un vrai progrès', () => {
    const before = player(6, 60, { accuracy: 25 });
    const later = (n: number) =>
      player(7, n, { accuracy: 65 }).map((p) => ({
        ...p,
        t: p.t + 60_000,
        matchId: p.matchId + 100,
        session: p.session + 100,
      }));
    expect(goalProgress(goal, [...before, ...later(6)]).verdict).toBe('waiting');
    const done = goalProgress(goal, [...before, ...later(30)]);
    expect(done.n).toBe(30);
    expect(done.verdict).toBe('better');
    expect(goalProgress(goal, before)).toMatchObject({ n: 0, median: null, verdict: 'waiting' });
  });
});
