import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { createTestDriver } from '../db/test-driver';
import { loadPlayerProfile } from './profile';

const NOW = Date.UTC(2026, 11, 16, 12);

function api(body: unknown, fail = false) {
  let calls = 0;
  const fetch = async () => {
    calls++;
    if (fail) throw new TypeError('hors ligne');
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { fetch, calls: () => calls };
}

const BODY = [
  {
    account_id: 7,
    personaname: 'Joueur',
    avatarmedium: 'https://avatars.steamstatic.com/abc_medium.jpg',
  },
];

describe('profil Steam', () => {
  it('nom et avatar, mis en cache un jour', async () => {
    const db = createDb(createTestDriver());
    const a = api(BODY);
    const p = await loadPlayerProfile(db, 7, { now: NOW, fetch: a.fetch });
    expect(p).toEqual({ name: 'Joueur', avatar: 'https://avatars.steamstatic.com/abc_medium.jpg' });
    await loadPlayerProfile(db, 7, { now: NOW + 3_600_000, fetch: a.fetch });
    expect(a.calls()).toBe(1);
  });

  it('écarte un avatar hors de l’hôte autorisé', async () => {
    const db = createDb(createTestDriver());
    const body = [{ ...BODY[0], avatarmedium: 'https://ailleurs.example/a.jpg' }];
    const p = await loadPlayerProfile(db, 7, { now: NOW, fetch: api(body).fetch });
    expect(p?.avatar).toBeNull();
  });

  it('hors ligne : dernière réponse, sinon null', async () => {
    const db = createDb(createTestDriver());
    expect(await loadPlayerProfile(db, 7, { now: NOW, fetch: api([], true).fetch })).toBeNull();
    await loadPlayerProfile(db, 7, { now: NOW, fetch: api(BODY).fetch });
    const p = await loadPlayerProfile(db, 7, {
      now: NOW + 2 * 86_400_000,
      fetch: api([], true).fetch,
    });
    expect(p?.name).toBe('Joueur');
  });
});
