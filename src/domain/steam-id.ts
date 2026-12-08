/**
 * Normalisation des identifiants Steam vers l'Account ID (SteamID3, entier 32 bits),
 * seul format attendu par Deadlock API.
 *
 * Formats acceptés (cahier F01, test T01) :
 * - Account ID : 928837664
 * - SteamID64 : 76561198889103392
 * - SteamID2 : STEAM_0:0:464418832 (X ∈ {0, 1}, accountId = 2 × Z + Y)
 * - SteamID3 : [U:1:928837664] (crochets facultatifs)
 * - URL de profil : https://steamcommunity.com/profiles/<SteamID64>
 *
 * Une URL personnalisée (/id/<nom>) ou un texte libre ne peut pas être converti
 * localement : on renvoie une recherche à résoudre par l'API (steam-search).
 */

/** Plus grand Account ID représentable (uint32). */
export const MAX_ACCOUNT_ID = 0xffff_ffff;

/**
 * Bits hauts d'un SteamID64 de compte individuel : univers 1 (public),
 * type 1 (individuel), instance 1 (bureau). 0x0110_0001 << 32 = 76561197960265728.
 */
const INDIVIDUAL_HIGH_BITS = 0x0110_0001n;
export const STEAMID64_BASE = INDIVIDUAL_HIGH_BITS << 32n;

export type SteamIdSource = 'account-id' | 'steamid64' | 'steamid2' | 'steamid3' | 'profile-url';

export type ParsedSteamInput =
  | { kind: 'account'; accountId: number; source: SteamIdSource }
  | { kind: 'search'; query: string }
  | { kind: 'invalid'; reason: InvalidReason };

export type InvalidReason =
  | 'empty'
  | 'out-of-range'
  | 'not-individual'
  | 'malformed-steamid2'
  | 'malformed-steamid3';

const DIGITS = /^\d+$/;
const STEAMID2 = /^STEAM_([01]):([01]):(\d+)$/i;
const STEAMID3 = /^\[?U:1:(\d+)\]?$/i;
const PROFILE_URL = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/profiles\/(\d+)\/?$/i;
const VANITY_URL = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/id\/([^/?#]+)\/?$/i;

function account(value: bigint, source: SteamIdSource): ParsedSteamInput {
  if (value < 1n || value > BigInt(MAX_ACCOUNT_ID)) {
    return { kind: 'invalid', reason: 'out-of-range' };
  }
  return { kind: 'account', accountId: Number(value), source };
}

function fromSteamId64(value: bigint, source: SteamIdSource): ParsedSteamInput {
  if (value >> 32n !== INDIVIDUAL_HIGH_BITS) {
    return { kind: 'invalid', reason: 'not-individual' };
  }
  return account(value & 0xffff_ffffn, source);
}

/**
 * Un nombre de 17 chiffres ou plus est lu comme un SteamID64, un nombre plus court
 * comme un Account ID. Il n'y a aucun recouvrement : un Account ID tient sur
 * 10 chiffres au plus, et le plus petit SteamID64 individuel en compte 17.
 */
function fromNumber(digits: string, source: SteamIdSource): ParsedSteamInput {
  const value = BigInt(digits);
  return digits.replace(/^0+/, '').length >= 17
    ? fromSteamId64(value, source === 'account-id' ? 'steamid64' : source)
    : account(value, source);
}

/** Un échappement % invalide (« 100% », « %FF ») ne doit jamais faire échouer l'analyse. */
function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseSteamInput(raw: string): ParsedSteamInput {
  const input = raw.trim();
  if (input === '') return { kind: 'invalid', reason: 'empty' };

  if (DIGITS.test(input)) return fromNumber(input, 'account-id');

  const id2 = STEAMID2.exec(input);
  if (id2) {
    const [, , y, z] = id2;
    if (y === undefined || z === undefined)
      return { kind: 'invalid', reason: 'malformed-steamid2' };
    return account(2n * BigInt(z) + BigInt(y), 'steamid2');
  }
  if (/^STEAM_/i.test(input)) return { kind: 'invalid', reason: 'malformed-steamid2' };

  const id3 = STEAMID3.exec(input);
  if (id3?.[1] !== undefined) return account(BigInt(id3[1]), 'steamid3');
  if (/^\[?U:/i.test(input)) return { kind: 'invalid', reason: 'malformed-steamid3' };

  const profile = PROFILE_URL.exec(input);
  if (profile?.[1] !== undefined) return fromSteamId64(BigInt(profile[1]), 'profile-url');

  const vanity = VANITY_URL.exec(input);
  if (vanity?.[1] !== undefined) return { kind: 'search', query: safeDecode(vanity[1]) };

  return { kind: 'search', query: input };
}

export function toSteamId64(accountId: number): string {
  return (STEAMID64_BASE + BigInt(accountId)).toString();
}
