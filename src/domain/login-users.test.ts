import { describe, expect, it } from 'vitest';
import { mergeLoginUsers, parseKeyValues, parseLoginUsers } from './login-users';

// Exemple fictif, au format réel du fichier (casse variable selon les versions).
const SAMPLE = `"users"
{
	"76561198000000001"
	{
		"AccountName"		"identifiant_secret"
		"PersonaName"		"Joueur \\"un\\""
		"RememberPassword"		"1"
		"WantsOfflineMode"		"0"
		"MostRecent"		"0"
		"Timestamp"		"1796000000"
	}
	"76561198000000002"
	{
		"AccountName"		"autre_identifiant"
		"PersonaName"		"Joueur deux"
		"mostrecent"		"1"
		"Timestamp"		"1795000000"
	}
	"103582791429521408"
	{
		"PersonaName"		"Pas un joueur"
	}
}`;

describe('loginusers.vdf', () => {
  it('lit les comptes, le plus récent en premier', () => {
    expect(parseLoginUsers(SAMPLE)).toEqual([
      {
        accountId: 39_734_274,
        personaName: 'Joueur deux',
        mostRecent: true,
        lastLogin: 1_795_000_000,
      },
      {
        accountId: 39_734_273,
        personaName: 'Joueur "un"',
        mostRecent: false,
        lastLogin: 1_796_000_000,
      },
    ]);
  });

  it("ne garde jamais l'identifiant de connexion", () => {
    expect(JSON.stringify(parseLoginUsers(SAMPLE))).not.toMatch(/identifiant/);
  });

  it('écarte un identifiant qui n’est pas celui d’un joueur', () => {
    expect(parseLoginUsers(SAMPLE).some((a) => a.personaName === 'Pas un joueur')).toBe(false);
  });

  it('tolère un fichier vide, tronqué ou inattendu', () => {
    expect(parseLoginUsers('')).toEqual([]);
    expect(parseLoginUsers('"users" { "76561198000000001" { "PersonaName"')).toEqual([
      { accountId: 39_734_273, personaName: '', mostRecent: false, lastLogin: 0 },
    ]);
    expect(parseLoginUsers('"autre" { }')).toEqual([]);
  });

  it('ignore les commentaires et met les clés en minuscules', () => {
    expect(parseKeyValues('// note\n"A" { "B" "c" }')).toEqual({ a: { b: 'c' } });
  });

  it('fusionne plusieurs installations sans doublon', () => {
    const merged = mergeLoginUsers([SAMPLE, SAMPLE]);
    expect(merged).toHaveLength(2);
  });
});
