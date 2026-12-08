import { describe, expect, it } from 'vitest';
import { MAX_ACCOUNT_ID, parseSteamInput, STEAMID64_BASE, toSteamId64 } from './steam-id';

const ACCOUNT = 928837664;
const ID64 = '76561198889103392';

describe('parseSteamInput : formats valides (T01)', () => {
  it.each([
    ['928837664', 'account-id'],
    [ID64, 'steamid64'],
    ['STEAM_0:0:464418832', 'steamid2'],
    ['STEAM_1:0:464418832', 'steamid2'],
    ['steam_0:0:464418832', 'steamid2'],
    ['[U:1:928837664]', 'steamid3'],
    ['U:1:928837664', 'steamid3'],
    [`https://steamcommunity.com/profiles/${ID64}`, 'profile-url'],
    [`steamcommunity.com/profiles/${ID64}/`, 'profile-url'],
    [`  ${ID64}  `, 'steamid64'],
  ])('%s → %i', (input, source) => {
    expect(parseSteamInput(input)).toEqual({ kind: 'account', accountId: ACCOUNT, source });
  });

  it('applique accountId = 2 × Z + Y pour le SteamID2', () => {
    expect(parseSteamInput('STEAM_0:1:464418832')).toMatchObject({ accountId: ACCOUNT + 1 });
  });

  it('accepte les bornes 1 et 2^32 − 1', () => {
    expect(parseSteamInput('1')).toMatchObject({ accountId: 1 });
    expect(parseSteamInput(String(MAX_ACCOUNT_ID))).toMatchObject({ accountId: MAX_ACCOUNT_ID });
    expect(parseSteamInput((STEAMID64_BASE + 4294967295n).toString())).toMatchObject({
      accountId: MAX_ACCOUNT_ID,
    });
  });
});

describe('parseSteamInput : rejets contrôlés', () => {
  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['0', 'out-of-range'],
    ['4294967296', 'out-of-range'],
    ['12345678901234', 'out-of-range'],
    [STEAMID64_BASE.toString(), 'out-of-range'],
    ['STEAM_0:0:2147483648', 'out-of-range'],
    ['[U:1:0]', 'out-of-range'],
    ['STEAM_0:2:1', 'malformed-steamid2'],
    ['STEAM_0:0:', 'malformed-steamid2'],
    ['[U:1:abc]', 'malformed-steamid3'],
    ['[G:1:4]', 'search'],
  ])('%s → %s', (input, reason) => {
    const result = parseSteamInput(input);
    if (reason === 'search') expect(result.kind).toBe('search');
    else expect(result).toEqual({ kind: 'invalid', reason });
  });

  it('refuse un SteamID64 qui n’est pas un compte individuel (groupe, autre univers)', () => {
    expect(parseSteamInput('103582791429521412')).toEqual({
      kind: 'invalid',
      reason: 'not-individual',
    });
  });

  it('ne perd aucune précision au-delà de 2^53 (aucun Number intermédiaire)', () => {
    const big = '76561198889103393';
    expect(parseSteamInput(big)).toMatchObject({ accountId: ACCOUNT + 1 });
  });
});

describe('parseSteamInput : recherche à résoudre par l’API', () => {
  it('renvoie le nom d’une URL personnalisée', () => {
    expect(parseSteamInput('https://steamcommunity.com/id/gabelogannewell/')).toEqual({
      kind: 'search',
      query: 'gabelogannewell',
    });
  });

  it('décode une URL personnalisée encodée', () => {
    expect(parseSteamInput('steamcommunity.com/id/caf%C3%A9')).toEqual({
      kind: 'search',
      query: 'café',
    });
  });

  it.each(['100%', '%FF', '%E0%A4%A'])(
    'garde le texte brut si l’échappement est invalide (%s)',
    (slug) => {
      expect(parseSteamInput(`https://steamcommunity.com/id/${slug}/`)).toEqual({
        kind: 'search',
        query: slug,
      });
    },
  );

  it('renvoie un pseudo tel quel', () => {
    expect(parseSteamInput('  Haze main ')).toEqual({ kind: 'search', query: 'Haze main' });
  });
});

describe('toSteamId64', () => {
  it('est l’inverse de la conversion', () => {
    expect(toSteamId64(ACCOUNT)).toBe(ID64);
  });

  it('fait un aller-retour exact sur des valeurs aléatoires', () => {
    let seed = 42;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed;
    };
    for (let i = 0; i < 1000; i++) {
      const id = (next() * 2 + (next() % 2)) % MAX_ACCOUNT_ID || 1;
      expect(parseSteamInput(toSteamId64(id))).toMatchObject({ accountId: id });
    }
  });
});
