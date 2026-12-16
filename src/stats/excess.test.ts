import { describe, expect, it } from 'vitest';
import { benjaminiHochberg, normalCdf, seededRandom, twoSidedP, wilson } from './core';
import { computeExcess, habitualLevel, type Observation, type ReferenceCell } from './excess';

describe('briques de base', () => {
  it('loi normale', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 5);
    expect(twoSidedP(-1.959964)).toBeCloseTo(0.05, 5);
  });

  it('Benjamini-Hochberg sur un exemple connu', () => {
    // Exemple classique : p triées 0.01, 0.02, 0.03, 0.04, 0.05 → q = 0.05 partout.
    expect(benjaminiHochberg([0.05, 0.01, 0.03, 0.02, 0.04]).map((q) => +q.toFixed(4))).toEqual([
      0.05, 0.05, 0.05, 0.05, 0.05,
    ]);
    expect(benjaminiHochberg([0.001, 0.9])).toEqual([0.002, 0.9]);
  });

  it('couverture de Wilson proche de 95 % (simulation)', () => {
    const rand = seededRandom(1);
    for (const n of [5, 25, 100]) {
      let covered = 0;
      const runs = 4000;
      for (let r = 0; r < runs; r++) {
        const p = 0.5;
        let s = 0;
        for (let i = 0; i < n; i++) if (rand() < p) s++;
        const ci = wilson(s, n);
        if (ci.low <= p && p <= ci.high) covered++;
      }
      expect(covered / runs).toBeGreaterThan(0.93);
      expect(covered / runs).toBeLessThan(0.99);
    }
  });
});

/** Gaussienne par Box-Muller. */
const gauss = (rand: () => number) =>
  Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

/**
 * Monde simulé : 20 héros, 3 héros joués, 6 adversaires par match. La défaite
 * suit un modèle logistique additif ; la population donne les références.
 */
function simulate(
  seed: number,
  opts: {
    population: number;
    player: number;
    penalty?: { hero: number; logit: number };
    /** Niveau général du joueur, en log-odds de défaite (négatif = meilleur). */
    skill?: number;
    /** Dispersion des effets héros contre héros (0,3 par défaut). */
    spread?: number;
    /** Dispersion de la force propre de chaque héros adverse (0 par défaut). */
    strength?: number;
  },
) {
  const rand = seededRandom(seed);
  const HEROES = 20;
  const MINE = 3;
  const effect = Array.from({ length: MINE }, () =>
    Array.from({ length: HEROES }, () => (opts.spread ?? 0.3) * gauss(rand)),
  );
  // Force propre d'un adversaire, la même quel que soit mon héros : rend certaines
  // cellules nettement plus difficiles que d'autres.
  const power = Array.from({ length: HEROES }, () =>
    opts.strength ? opts.strength * gauss(rand) : 0,
  );
  for (const row of effect)
    for (let h = 0; h < HEROES; h++) row[h] = (row[h] ?? 0) + (power[h] ?? 0);
  const draw = (extra: number) => {
    const mine = Math.floor(rand() * MINE);
    const enemies: number[] = [];
    while (enemies.length < 6) {
      const h = Math.floor(rand() * HEROES);
      if (!enemies.includes(h)) enemies.push(h);
    }
    let logit = enemies.reduce((acc, h) => acc + (effect[mine]?.[h] ?? 0), 0);
    if (opts.penalty && enemies.includes(opts.penalty.hero)) logit += extra;
    const loss = rand() < 1 / (1 + Math.exp(-logit));
    return { mine, enemies, loss };
  };
  const drawPlayer = (extra: number, skill: number) => {
    const mine = Math.floor(rand() * MINE);
    const enemies: number[] = [];
    while (enemies.length < 6) {
      const h = Math.floor(rand() * HEROES);
      if (!enemies.includes(h)) enemies.push(h);
    }
    let logit = skill + enemies.reduce((acc, h) => acc + (effect[mine]?.[h] ?? 0), 0);
    if (opts.penalty && enemies.includes(opts.penalty.hero)) logit += extra;
    const loss = rand() < 1 / (1 + Math.exp(-logit));
    return { mine, enemies, loss };
  };
  const counts = new Map<string, { n: number; losses: number }>();
  for (let i = 0; i < opts.population; i++) {
    const m = draw(0);
    for (const h of m.enemies) {
      const key = `${m.mine}:${h}`;
      const c = counts.get(key) ?? { n: 0, losses: 0 };
      c.n++;
      if (m.loss) c.losses++;
      counts.set(key, c);
    }
  }
  const observations: Observation[] = [];
  for (let i = 0; i < opts.player; i++) {
    const m = drawPlayer(opts.penalty?.logit ?? 0, opts.skill ?? 0);
    for (const h of m.enemies)
      observations.push({ group: h, loss: m.loss, cell: `${m.mine}:${h}` });
  }
  const cells = new Map<string, ReferenceCell>();
  for (const [key, c] of counts) cells.set(key, { n: c.n, pLoss: c.losses / c.n });
  // Une cellule absente de la population (rare) : on retire ces observations.
  return { observations: observations.filter((o) => cells.has(o.cell)), cells };
}

describe('écart observé / attendu (simulation, graine fixe)', () => {
  it('joueur identique à la population : z ≈ N(0, 1) et peu de faux signaux', () => {
    const zs: number[] = [];
    let runsWithSignal = 0;
    const runs = 150;
    for (let s = 0; s < runs; s++) {
      // Population mince (≈ 80 matchs par cellule, comme à Eternus).
      const { observations, cells } = simulate(100 + s, { population: 800, player: 300 });
      const result = computeExcess(observations, cells);
      for (const g of result.groups) if (g.matches >= 10) zs.push(g.z);
      if (result.groups.some((g) => g.signal)) runsWithSignal++;
    }
    const mean = zs.reduce((a, b) => a + b, 0) / zs.length;
    const sd = Math.sqrt(zs.reduce((a, b) => a + (b - mean) ** 2, 0) / zs.length);
    expect(Math.abs(mean)).toBeLessThan(0.1);
    expect(sd).toBeGreaterThan(0.85);
    expect(sd).toBeLessThan(1.15);
    expect(runsWithSignal / runs).toBeLessThan(0.15);
  });

  it('vrai écart contre un héros : détecté dans la plupart des cas', () => {
    let detected = 0;
    const runs = 60;
    for (let s = 0; s < runs; s++) {
      const { observations, cells } = simulate(500 + s, {
        population: 20_000,
        player: 400,
        penalty: { hero: 7, logit: 1.2 },
      });
      const g = computeExcess(observations, cells).groups.find((x) => x.group === 7);
      if (g?.signal && g.excess > 0) detected++;
    }
    // Écart vrai ≈ +24 points sur ≈ 120 matchs : puissance mesurée 0,83 (docs/02-vue-meta.md §6).
    expect(detected / runs).toBeGreaterThan(0.7);
  });

  it('le rétrécissement réduit l’erreur quadratique moyenne', () => {
    const rand = seededRandom(9);
    let mseRaw = 0;
    let mseShrunk = 0;
    for (let s = 0; s < 100; s++) {
      const truth = new Map<number, number>();
      const observations: Observation[] = [];
      const cells = new Map<string, ReferenceCell>([['c', { pLoss: 0.5, n: 1e9 }]]);
      for (let g = 0; g < 30; g++) {
        const delta = 4 * gauss(rand); // écarts vrais, en points
        truth.set(g, delta);
        const n = 5 + Math.floor(rand() * 55);
        for (let i = 0; i < n; i++)
          observations.push({ group: g, loss: rand() < 0.5 + delta / 100, cell: 'c' });
      }
      for (const g of computeExcess(observations, cells).groups) {
        const t = truth.get(g.group) ?? 0;
        mseRaw += (g.excess - t) ** 2;
        mseShrunk += (g.shrunk - t) ** 2;
      }
    }
    expect(mseShrunk).toBeLessThan(mseRaw * 0.7);
  });

  it('compte l’incertitude de la référence une fois par cellule partagée', () => {
    const cells = new Map<string, ReferenceCell>([['a', { pLoss: 0.5, n: 100 }]]);
    const observations: Observation[] = Array.from({ length: 20 }, (_, i) => ({
      group: 1,
      loss: i < 10,
      cell: 'a',
    }));
    const [g] = computeExcess(observations, cells).groups;
    // V = 20·0,25 + 20²·0,25/100 = 5 + 1 = 6 → se = 100·√6/20.
    expect(g?.se).toBeCloseTo((100 * Math.sqrt(6)) / 20, 6);
  });

  it('joueur bien meilleur que la population : le niveau habituel en log-odds ne crée pas de faux écart', () => {
    const zs: number[] = [];
    let runsWithSignal = 0;
    const runs = 100;
    const z1: number[] = [];
    let s1 = 0;
    for (let s = 0; s < runs; s++) {
      const { observations, cells } = simulate(900 + s, {
        population: 20_000,
        player: 600,
        skill: -1.2,
        strength: 1,
      });
      const result = computeExcess(observations, cells);
      for (const g of result.groups) if (g.matches >= 10) zs.push(g.z);
      if (result.groups.some((g) => g.signal)) runsWithSignal++;
      const r1 = pointsWitness(observations, cells);
      for (const g of r1.groups) if (g.matches >= 10) z1.push(g.z);
      if (r1.groups.some((g) => g.signal)) s1++;
    }
    const mean = zs.reduce((a, b) => a + b, 0) / zs.length;
    const sd = Math.sqrt(zs.reduce((a, b) => a + (b - mean) ** 2, 0) / zs.length);
    expect(Math.abs(mean)).toBeLessThan(0.1);
    expect(sd).toBeLessThan(1.15);
    expect(runsWithSignal / runs).toBeLessThan(0.05);
    // Témoin m1 (niveau retiré en points) : mesuré à 21 % des simulations avec un faux Signal.
    expect(s1 / runs).toBeGreaterThan(0.15);
    expect(z1.length).toBeGreaterThan(0);
  });
});

/** Méthode m1, témoin seulement : écart brut en points, niveau général retiré en points. */
function pointsWitness(observations: readonly Observation[], cells: Map<string, ReferenceCell>) {
  const by = new Map<
    number,
    { n: number; o: number; e: number; v: number; cell: Map<string, number> }
  >();
  for (const obs of observations) {
    const c = cells.get(obs.cell) as ReferenceCell;
    const g = by.get(obs.group) ?? { n: 0, o: 0, e: 0, v: 0, cell: new Map() };
    g.n++;
    g.o += obs.loss ? 1 : 0;
    g.e += c.pLoss;
    g.v += c.pLoss * (1 - c.pLoss);
    g.cell.set(obs.cell, (g.cell.get(obs.cell) ?? 0) + 1);
    by.set(obs.group, g);
  }
  const raw = [...by.values()].map((g) => {
    let ref = 0;
    for (const [k, m] of g.cell) {
      const c = cells.get(k) as ReferenceCell;
      ref += (m * m * c.pLoss * (1 - c.pLoss)) / c.n;
    }
    return { n: g.n, d: (100 * (g.o - g.e)) / g.n, se: (100 * Math.sqrt(g.v + ref)) / g.n };
  });
  const w = raw.map((r) => 1 / (r.se * r.se));
  const sw = w.reduce((a, b) => a + b, 0);
  const mu = raw.reduce((a, r, i) => a + (w[i] ?? 0) * r.d, 0) / sw;
  const zs = raw.map((r) => (r.d - mu) / r.se);
  const q = benjaminiHochberg(zs.map(twoSidedP));
  return {
    groups: raw.map((r, i) => ({
      matches: r.n,
      z: zs[i] ?? 0,
      signal: (q[i] ?? 1) < 0.1 && Math.abs(r.d - mu) >= 5 && r.n >= 10,
    })),
  };
}

describe('niveau habituel : convergence', () => {
  it('converge loin de la référence (Newton protégé)', () => {
    // q = 0,1 partout, 50 défaites sur 100 : δ = logit(0,5) − logit(0,1) = ln 9.
    const obs = Array.from({ length: 100 }, (_, i) => ({ loss: i < 50, q: 0.1 }));
    expect(habitualLevel(obs)).toBeCloseTo(Math.log(9), 8);
  });
});
