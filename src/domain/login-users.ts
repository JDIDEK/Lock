// Lecture de `loginusers.vdf` (ADR 0005). Format KeyValues de Valve :
//   "users" { "7656…" { "PersonaName" "Nom" "MostRecent" "1" … } }
// On ne garde que le SteamID, le pseudo, l'indicateur « plus récent » et la
// date. `AccountName` (identifiant de connexion) est volontairement ignoré.
import { parseSteamInput } from './steam-id';

export interface LocalSteamAccount {
  accountId: number;
  personaName: string;
  mostRecent: boolean;
  /** Dernière connexion, secondes Unix ; 0 si inconnue. */
  lastLogin: number;
}

type Token = { type: 'string'; value: string } | { type: 'open' } | { type: 'close' };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let value = '';
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < text.length) {
          i++;
          const escaped = text[i];
          value += escaped === 'n' ? '\n' : escaped === 't' ? '\t' : escaped;
        } else {
          value += text[i];
        }
        i++;
      }
      tokens.push({ type: 'string', value });
      i++;
    } else if (c === '{') {
      tokens.push({ type: 'open' });
      i++;
    } else if (c === '}') {
      tokens.push({ type: 'close' });
      i++;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else {
      i++;
    }
  }
  return tokens;
}

type Node = { [key: string]: string | Node };

/** Arbre KeyValues ; les clés sont mises en minuscules (la casse varie selon les versions de Steam). */
export function parseKeyValues(text: string): Node {
  const tokens = tokenize(text);
  let pos = 0;
  const parseBlock = (): Node => {
    const node: Node = {};
    while (pos < tokens.length) {
      const token = tokens[pos++];
      if (!token || token.type === 'close') break;
      if (token.type !== 'string') continue;
      const next = tokens[pos];
      if (next?.type === 'open') {
        pos++;
        node[token.value.toLowerCase()] = parseBlock();
      } else if (next?.type === 'string') {
        pos++;
        node[token.value.toLowerCase()] = next.value;
      }
    }
    return node;
  };
  return parseBlock();
}

export function parseLoginUsers(text: string): LocalSteamAccount[] {
  const users = parseKeyValues(text).users;
  if (typeof users !== 'object') return [];
  const accounts: LocalSteamAccount[] = [];
  for (const [steamId, entry] of Object.entries(users)) {
    if (typeof entry !== 'object') continue;
    const parsed = parseSteamInput(steamId);
    if (parsed.kind !== 'account' || parsed.source !== 'steamid64') continue;
    const persona = typeof entry.personaname === 'string' ? entry.personaname : '';
    const timestamp = Number(typeof entry.timestamp === 'string' ? entry.timestamp : 0);
    accounts.push({
      accountId: parsed.accountId,
      personaName: persona,
      mostRecent: entry.mostrecent === '1',
      lastLogin: Number.isFinite(timestamp) ? timestamp : 0,
    });
  }
  // Le plus récent d'abord, puis par dernière connexion.
  return accounts.sort(
    (a, b) => Number(b.mostRecent) - Number(a.mostRecent) || b.lastLogin - a.lastLogin,
  );
}

/** Fusionne plusieurs fichiers (plusieurs installations), sans doublon de compte. */
export function mergeLoginUsers(texts: string[]): LocalSteamAccount[] {
  const byId = new Map<number, LocalSteamAccount>();
  for (const account of texts.flatMap(parseLoginUsers)) {
    const known = byId.get(account.accountId);
    if (!known || account.lastLogin > known.lastLogin) byId.set(account.accountId, account);
  }
  return [...byId.values()].sort(
    (a, b) => Number(b.mostRecent) - Number(a.mostRecent) || b.lastLogin - a.lastLogin,
  );
}
