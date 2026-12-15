import { describe, expect, it } from 'vitest';
import { profileOf, profileSpec } from './profile';
import { runQuery } from './run';
import { querySpec } from './spec';
import { ME, seed, spec } from './test-fixture';

describe('Profil de la vue d’ensemble', () => {
  it('la requête est une QuerySpec valide du Lab', () => {
    expect(querySpec.safeParse(profileSpec(ME)).success).toBe(true);
  });

  it('mêmes chiffres que le Lab sans condition', async () => {
    const db = await seed();
    const profile = await profileOf(db, ME);
    const lab = await runQuery(db, spec());
    expect(profile).toEqual(lab.overall);
    expect(profile?.matches).toBe(9); // Street Brawl exclu
    expect(profile?.wins).toBe(6);
  });

  it('compte sans match : pas de profil plutôt que des zéros', async () => {
    const db = await seed();
    expect(await profileOf(db, ME + 1)).toBeNull();
  });
});
