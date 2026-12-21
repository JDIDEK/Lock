import { count, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import historyFixture from '../api/fixtures/match-history.json';
import { createDb } from '../db/client';
import { match, refCache } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { MATCH_MODES } from '../ingest/normalize';
import { runBulkPlayersPass, runHistoryPass } from '../ingest/passes';
import { ensureAccount } from '../ingest/store';
import { computeMeta, NO_FILTER } from './compute';
import { badgeLabel, loadHeroes, loadRanks } from './heroes';

const ACCOUNT = 1001;
const NOW = 1_800_000_000_000; // janvier 2027 : les extraits (juillet 2026) sont dans l'année
const HEROES = [...new Set(bulkPlayersFixture.flatMap((m) => m.players.map((p) => p.hero_id)))];

/** Fausse API : extraits pour l'import, population synthétique pour les références. */
function fakeApi(pairMatches: number) {
  const analytics: URL[] = [];
  const fetch = async (input: string) => {
    const url = new URL(input);
    let body: unknown = [];
    if (url.pathname.endsWith('/match-history')) body = historyFixture;
    else if (url.pathname === '/v1/matches/metadata') body = bulkPlayersFixture;
    else if (url.pathname === '/v1/analytics/hero-counter-stats') {
      analytics.push(url);
      body = HEROES.flatMap((hero_id) =>
        HEROES.filter((h) => h !== hero_id).map((enemy_hero_id) => ({
          hero_id,
          enemy_hero_id,
          wins: pairMatches / 2,
          matches_played: pairMatches,
        })),
      );
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'x-ch-read-compressed-bytes': '1000' },
    });
  };
  return { fetch, analytics };
}

async function setup(pairMatches: number) {
  const db = createDb(createTestDriver());
  await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
  const api = fakeApi(pairMatches);
  const ctx = { db, accountId: ACCOUNT, now: () => NOW, fetch: api.fetch };
  await runHistoryPass(ctx);
  await runBulkPlayersPass(ctx);
  return { db, api };
}

describe('computeMeta de bout en bout', () => {
  it('référence par badge exact quand elle suffit, sans filtre de voie, puis cache', async () => {
    const { db, api } = await setup(1000);
    const options = { now: NOW, fetch: api.fetch, days: 365 };
    const result = await computeMeta(db, ACCOUNT, 'enemy', options);

    expect(result.matches).toBeGreaterThan(0);
    expect(result.fallbacks).toBe(0);
    expect(result.groups.length).toBeGreaterThan(0);
    // Un seul badge par mois quand 1 000 matchs par paire suffisent.
    for (const url of api.analytics) {
      expect(url.searchParams.get('min_average_badge')).toBe(
        url.searchParams.get('max_average_badge'),
      );
      expect(url.searchParams.get('same_lane_filter')).toBe('false');
      expect(url.searchParams.get('min_matches')).toBe('1');
      expect(url.searchParams.get('match_mode')).toBe('ranked,unranked');
    }
    // Mes matchs retirés de la cellule : l'attendu n'est plus exactement 50 %.
    // Une défaite retirée : 500 / 999 ; une victoire retirée : 499 / 999.
    const shifted = result.groups.filter((g) => g.populationExpected !== g.matches / 2);
    expect(shifted.length).toBeGreaterThan(0);
    for (const g of result.groups)
      expect(Math.abs(g.populationExpected / g.matches - 0.5)).toBeLessThan(0.001);

    // Mois terminés : aucune nouvelle requête au second calcul.
    const before = api.analytics.length;
    await computeMeta(db, ACCOUNT, 'enemy', options);
    expect(api.analytics.length).toBe(before);
    const cached = (await db.select({ n: count() }).from(refCache).get())?.n;
    expect(cached).toBe(before);
  });

  it('élargit la bande puis passe au repli « tous héros » quand les paires sont rares', async () => {
    const { db, api } = await setup(2);
    const result = await computeMeta(db, ACCOUNT, 'enemy', {
      now: NOW,
      fetch: api.fetch,
      days: 365,
    });
    expect(result.fallbacks).toBeGreaterThan(0);
    const badges = new Set(api.analytics.map((u) => u.searchParams.get('min_average_badge')));
    expect(badges.size).toBeGreaterThan(1);
  });
});

describe('parties comparables (docs/10-methode-m2.md)', () => {
  it('un salon privé est écarté et compté parmi les matchs exclus', async () => {
    const { db, api } = await setup(1000);
    const options = { now: NOW, fetch: api.fetch, days: 365 };
    const before = await computeMeta(db, ACCOUNT, 'enemy', options);
    const victim = before.matchIds.values().next().value?.[0];
    if (victim === undefined) throw new Error('aucun match');
    await db
      .update(match)
      .set({ matchMode: MATCH_MODES.PrivateLobby })
      .where(eq(match.matchId, victim));
    const after = await computeMeta(db, ACCOUNT, 'enemy', options);
    expect(after.matches).toBe(before.matches - 1);
    expect(after.excluded).toBe(before.excluded + 1);
    for (const ids of after.matchIds.values()) expect(ids).not.toContain(victim);
  });
});

describe('filtres et drilldown (docs/05-fin-mvp.md §2 et §3)', () => {
  it('chaque ligne liste exactement ses matchs', async () => {
    const { db, api } = await setup(1000);
    const result = await computeMeta(db, ACCOUNT, 'enemy', {
      now: NOW,
      fetch: api.fetch,
      days: 365,
    });
    expect(result.groups.length).toBeGreaterThan(0);
    for (const g of result.groups) {
      const ids = result.matchIds.get(g.group) ?? [];
      expect(ids.length).toBe(g.matches);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('une partition par palier ou par héros additionne observé et attendu : la référence ne dépend pas du filtre', async () => {
    const { db, api } = await setup(1000);
    const base = { now: NOW, fetch: api.fetch, days: 365 };
    const full = await computeMeta(db, ACCOUNT, 'enemy', base);
    for (const [key, values] of [
      ['tier', full.options.tiers],
      ['hero', full.options.heroes],
    ] as const) {
      const parts = await Promise.all(
        values.map((v) =>
          computeMeta(db, ACCOUNT, 'enemy', { ...base, filter: { ...NO_FILTER, [key]: v } }),
        ),
      );
      expect(values.length).toBeGreaterThan(1); // sinon le test ne prouverait rien
      expect(parts.reduce((s, p) => s + p.matches, 0)).toBe(full.matches);
      for (const g of full.groups) {
        const same = parts.flatMap((p) => p.groups.filter((x) => x.group === g.group));
        expect(same.reduce((s, x) => s + x.matches, 0)).toBe(g.matches);
        expect(same.reduce((s, x) => s + x.observed, 0)).toBe(g.observed);
        expect(same.reduce((s, x) => s + x.populationExpected, 0)).toBeCloseTo(
          g.populationExpected,
          9,
        );
      }
    }
  });

  it('la période commence à `since`, les options ignorent les filtres', async () => {
    const { db, api } = await setup(1000);
    const base = { now: NOW, fetch: api.fetch, days: 365 };
    const full = await computeMeta(db, ACCOUNT, 'enemy', base);
    const hero = full.options.heroes[0] as number;
    const filtered = await computeMeta(db, ACCOUNT, 'enemy', {
      ...base,
      filter: { hero, tier: null },
    });
    expect(filtered.options).toEqual(full.options);
    const late = await computeMeta(db, ACCOUNT, 'enemy', { ...base, since: NOW / 1000 });
    expect(late.matches).toBe(0);
    expect(late.groups).toEqual([]);
  });
});

describe('références : reprise après erreur', () => {
  it('relance un 504 ou une coupure, abandonne sur un 4xx', async () => {
    const { db, api } = await setup(1000);
    let failures = 2;
    const flaky = async (input: string) => {
      if (new URL(input).pathname.includes('analytics') && failures-- > 0) {
        if (failures === 1) return new Response('', { status: 504 });
        throw new TypeError('Load failed');
      }
      return api.fetch(input);
    };
    const waits: number[] = [];
    const sleep = async (ms: number) => {
      waits.push(ms);
    };
    const result = await computeMeta(db, ACCOUNT, 'enemy', {
      now: NOW,
      fetch: flaky,
      sleep,
      days: 365,
    });
    expect(result.groups.length).toBeGreaterThan(0);
    // Les deux premières requêtes (lancées ensemble) échouent une fois chacune.
    expect(waits).toEqual([2000, 2000]);

    const refused = async () => new Response('', { status: 400 });
    const fresh = await setup(1000);
    await expect(
      computeMeta(fresh.db, ACCOUNT, 'enemy', { now: NOW, fetch: refused, sleep, days: 365 }),
    ).rejects.toThrow();
  });
});

describe('loadHeroes', () => {
  it('garde nom et portrait, puis sert le cache même hors ligne', async () => {
    const db = createDb(createTestDriver());
    let calls = 0;
    const online = async () => {
      calls++;
      return new Response(
        JSON.stringify([
          {
            id: 1,
            name: 'Infernus',
            images: {
              icon_image_small_webp: 'https://a.test/i.webp',
              icon_hero_card_webp: 'https://a.test/c.webp',
            },
          },
          { id: 2, name: 'Sans image' },
          { name: 'invalide' },
        ]),
        { status: 200 },
      );
    };
    const heroes = await loadHeroes(db, { now: NOW, fetch: online });
    expect([...heroes.values()]).toEqual([
      {
        id: 1,
        name: 'Infernus',
        icon: 'https://a.test/i.webp',
        card: 'https://a.test/c.webp',
        background: null,
      },
      { id: 2, name: 'Sans image', icon: null, card: null, background: null },
    ]);
    const offline = async (): Promise<Response> => {
      throw new TypeError('hors ligne');
    };
    const later = NOW + 30 * 86_400_000; // cache périmé
    expect((await loadHeroes(db, { now: later, fetch: offline })).get(1)?.name).toBe('Infernus');
    await loadHeroes(db, { now: NOW + 1000, fetch: online });
    expect(calls).toBe(1);
  });
});

describe('rangs', () => {
  it('nomme un badge par son palier et son sous-rang', async () => {
    const db = createDb(createTestDriver());
    const fetch = async () =>
      new Response(JSON.stringify([{ tier: 7, name: 'Emissary' }, { tier: 'x' }]), { status: 200 });
    const ranks = await loadRanks(db, { now: NOW, fetch });
    expect(badgeLabel(74, ranks)).toBe('Emissary 4');
    expect(badgeLabel(116, ranks)).toBe('116');
  });
});
