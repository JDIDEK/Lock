import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { refCache } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { badgeLabel, loadRankColors, loadRankEmblems, loadRanks } from './heroes';

const RANKS = [
  { tier: 0, name: 'Obscurus', images: {} },
  {
    tier: 11,
    name: 'Eternus',
    images: { large_webp: 'https://assets-bucket.deadlock-api.com/r11.webp' },
    color: '#5CE9A9',
  },
];

function fakeFetch(body: unknown) {
  let calls = 0;
  const fetch = async () => {
    calls++;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fetch, calls: () => calls };
}

describe('rangs', () => {
  it('noms et emblèmes depuis un seul téléchargement', async () => {
    const db = createDb(createTestDriver());
    const api = fakeFetch(RANKS);
    const now = Date.UTC(2026, 11, 16);
    const names = await loadRanks(db, { fetch: api.fetch, now });
    const emblems = await loadRankEmblems(db, { fetch: api.fetch, now });
    expect(names.get(11)).toBe('Eternus');
    expect(emblems.get(11)).toBe('https://assets-bucket.deadlock-api.com/r11.webp');
    expect(emblems.has(0)).toBe(false);
    const colors = await loadRankColors(db, { fetch: api.fetch, now });
    expect(colors.get(11)).toBe('#5CE9A9');
    expect(colors.has(0)).toBe(false);
    expect(api.calls()).toBe(1);
    expect(badgeLabel(114, names)).toBe('Eternus 4');
  });

  it('un cache écrit avant les emblèmes est renouvelé une fois', async () => {
    const db = createDb(createTestDriver());
    const now = Date.UTC(2026, 11, 16);
    await db.insert(refCache).values({
      route: '/v1/assets/ranks',
      params: '{}',
      fetchedAt: Math.floor(now / 1000),
      body: JSON.stringify([{ tier: 11, name: 'Eternus' }]),
    });
    const api = fakeFetch(RANKS);
    const emblems = await loadRankEmblems(db, { fetch: api.fetch, now });
    expect(emblems.get(11)).toBe('https://assets-bucket.deadlock-api.com/r11.webp');
    expect(api.calls()).toBe(1);
  });
});
