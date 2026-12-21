import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { account, savedQuery } from '../db/schema';
import { newcombe } from '../stats/core';
import { compareCohorts } from './compare';
import { csvText, labCsv } from './csv';
import { fromSpec, toSpec } from './draft';
import { LOCKIQ_MAX_BYTES, parseLockiq, serializeLockiq } from './lockiq';
import { runQuery } from './run';
import { cleanName, deleteSaved, freeName, listSaved, loadSaved, saveQuery } from './saved';
import { forAccount, type Node } from './spec';
import { HAZE, ME, POCKET, seed, spec } from './test-fixture';

const pocket: Node = { kind: 'hero', op: 'in', heroes: [POCKET] };
const notPocket: Node = { kind: 'hero', op: 'not_in', heroes: [POCKET] };
const hazeEnemy: Node = { kind: 'enemy', op: 'in', heroes: [HAZE] };
const nested: Node = {
  kind: 'group',
  op: 'or',
  not: true,
  children: [hazeEnemy, { kind: 'number', field: 'kills', op: 'between', value: 2, value2: 5 }],
};

describe('requêtes nommées', () => {
  it('enregistre, remplace sous le même nom et sépare les profils', async () => {
    const db = await seed();
    await db.insert(account).values({ accountId: 99, addedAt: 0 });
    await saveQuery(db, '  Contre Haze ', spec({ where: hazeEnemy }), 100);
    await saveQuery(db, 'Contre Haze', spec({ where: nested, groupBy: ['hero'] }), 200);
    await saveQuery(db, 'Autre profil', {
      ...spec(),
      population: { ...spec().population, accountId: 99 },
    });

    const mine = await listSaved(db, ME);
    expect(mine.map((e) => e.name)).toEqual(['Contre Haze']);
    expect(mine[0]?.updatedAt).toBe(200);
    expect(mine[0]?.spec?.groupBy).toEqual(['hero']);
    expect(mine[0]?.spec?.population).not.toHaveProperty('accountId');
    expect((await listSaved(db, 99)).map((e) => e.name)).toEqual(['Autre profil']);
  });

  it('recharge la requête sur le profil courant, avec les mêmes résultats', async () => {
    const db = await seed();
    const original = spec({ where: nested, groupBy: ['enemy'] });
    await saveQuery(db, 'Imbriquée', original);
    const [entry] = await listSaved(db, ME);
    if (!entry?.spec) throw new Error('requête illisible');
    const reloaded = loadSaved({ ...entry, spec: entry.spec }, ME);
    expect(reloaded).toEqual(original);
    expect(await runQuery(db, reloaded)).toEqual(await runQuery(db, original));
  });

  it('garde une requête illisible, marquée, et la supprime', async () => {
    const db = await seed();
    await db.insert(savedQuery).values({
      accountId: ME,
      name: 'Future',
      spec: '{"version":2}',
      methodVersion: 'm9',
      createdAt: 0,
      updatedAt: 0,
    });
    const [entry] = await listSaved(db, ME);
    expect(entry?.spec).toBeNull();
    await deleteSaved(db, ME, entry?.id ?? -1);
    expect(await listSaved(db, ME)).toEqual([]);
  });

  it('supprime les requêtes avec le profil', async () => {
    const db = await seed();
    await saveQuery(db, 'A', spec());
    await db.delete(account).where(eq(account.accountId, ME));
    expect(await db.select().from(savedQuery)).toEqual([]);
  });

  it('valide les noms et trouve un nom libre', () => {
    expect(cleanName('  ok ')).toBe('ok');
    expect(cleanName('   ')).toBeNull();
    expect(cleanName('a\nb')).toBeNull();
    expect(cleanName('x'.repeat(81))).toBeNull();
    expect(freeName('A', new Set(['A', 'A (2)']))).toBe('A (3)');
    expect(freeName('x'.repeat(80), new Set(['x'.repeat(80)]))).toHaveLength(80);
  });
});

describe('fichier .lockiq (T07)', () => {
  it('aller-retour : même requête, mêmes résultats, aucun compte dans le fichier', async () => {
    const db = await seed();
    const original = spec({ where: nested, groupBy: ['hero', 'duration'], lastN: 8 });
    const text = serializeLockiq('Imbriquée', original);
    expect(text).not.toContain('accountId');
    const parsed = parseLockiq(text);
    if (!parsed.ok) throw new Error(parsed.error.code);
    expect(parsed.name).toBe('Imbriquée');
    const imported = forAccount(parsed.spec, ME);
    expect(imported).toEqual(original);
    expect(await runQuery(db, imported)).toEqual(await runQuery(db, original));
  });

  const valid = () => JSON.parse(serializeLockiq('Q', spec({ where: nested })));
  const errorOf = (data: unknown) => {
    const r = parseLockiq(typeof data === 'string' ? data : JSON.stringify(data));
    return r.ok ? null : r.error;
  };

  it('lit un fichier écrit par la v0.1.0, à l’octet près', () => {
    const old = `{
  "format": "lockiq",
  "formatVersion": 1,
  "kind": "query",
  "name": "Pocket après 25 min",
  "methodVersion": "m1",
  "spec": {
    "version": 1,
    "population": { "mode": "normal", "from": null, "to": null, "lastN": 200 },
    "where": {
      "kind": "group",
      "op": "and",
      "children": [
        { "kind": "hero", "op": "in", "heroes": [50] },
        { "kind": "number", "field": "duration_min", "op": "gt", "value": 25 }
      ]
    },
    "groupBy": ["enemy"]
  }
}
`;
    const parsed = parseLockiq(old);
    if (!parsed.ok) throw new Error(parsed.error.code);
    expect(parsed.name).toBe('Pocket après 25 min');
    expect(toSpec(fromSpec(parsed.spec), ME)).toEqual(forAccount(parsed.spec, ME));
  });

  it('refuse les champs inconnus, à tous les niveaux', () => {
    expect(errorOf({ ...valid(), extra: 1 })).toEqual({ code: 'invalid', path: 'extra' });
    const deep = valid();
    deep.spec.where.children[0].note = 'x';
    expect(errorOf(deep)).toEqual({ code: 'invalid', path: 'spec.where.children.0.note' });
    const withAccount = valid();
    withAccount.spec.population.accountId = 1;
    expect(errorOf(withAccount)).toEqual({ code: 'invalid', path: 'spec.population.accountId' });
  });

  it('refuse les valeurs hors domaine et les fichiers étrangers', () => {
    const bad = valid();
    bad.spec.where.children[0].heroes = ['1; drop table match'];
    expect(errorOf(bad)?.code).toBe('invalid');
    expect(errorOf('pas du json')).toEqual({ code: 'not_json' });
    expect(errorOf([1, 2])).toEqual({ code: 'not_lockiq' });
    // Le Data Lab n'a pas changé depuis m1 : ces fichiers restent lisibles (docs/10).
    expect(errorOf({ ...valid(), methodVersion: 'm1' })).toBeNull();
    expect(errorOf({ ...valid(), methodVersion: 'm4' })).toEqual({
      code: 'unsupported',
      field: 'methodVersion',
    });
    expect(errorOf({ ...valid(), formatVersion: 2 })).toEqual({
      code: 'unsupported',
      field: 'formatVersion',
    });
  });

  it('refuse un fichier trop gros ou trop imbriqué', () => {
    expect(errorOf(`${' '.repeat(LOCKIQ_MAX_BYTES)}{}`)).toEqual({ code: 'too_large' });
    let where: Node = hazeEnemy;
    for (let i = 0; i < 6; i++) where = { kind: 'group', op: 'and', children: [where] };
    expect(errorOf({ ...valid(), spec: { ...valid().spec, where } })?.code).toBe('invalid');
  });
});

describe('export CSV', () => {
  it('protège les formules et échappe les guillemets', () => {
    expect(csvText('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvText('-1')).toBe("'-1");
    expect(csvText('Grey Talon')).toBe('Grey Talon');
    expect(csvText('a,b')).toBe('"a,b"');
  });

  it('porte la définition et les mêmes effectifs que le résultat', async () => {
    const db = await seed();
    const s = spec({ where: hazeEnemy, groupBy: ['hero'] });
    const result = await runQuery(db, s);
    const text = labCsv(result, {
      sentence: '=Taux\nde victoire',
      groupBy: s.groupBy,
      keyLabel: (_, k) => (k === POCKET ? '@Pocket' : `Héros ${k}`),
      exportedAt: new Date(0),
    });
    expect(text.startsWith('﻿# query: =Taux de victoire\r\n')).toBe(true);
    expect(text).toContain('# retained: 6\r\n');
    expect(text).toContain('# method_version: m3');
    const lines = text.trim().split('\r\n');
    const header = lines.find((l) => l.startsWith('hero,'));
    expect(header).toBe(
      'hero,hero_key,matches,wins,win_rate,ci_low,ci_high,kills_avg,deaths_avg,assists_avg,kda,souls_per_min',
    );
    const data = lines.slice(lines.indexOf(header ?? '') + 1);
    expect(data.map((l) => l.split(',')[0]).sort()).toEqual(["'@Pocket", 'Héros 1']);
    const total = data.reduce((n, l) => n + Number(l.split(',')[2]), 0);
    expect(total).toBe(result.retained);
  });
});

describe('comparaison de cohortes (F17)', () => {
  it('cohortes disjointes : écart de Newcombe', async () => {
    const db = await seed();
    const c = await compareCohorts(db, spec({ where: pocket }), spec({ where: notPocket }));
    expect(c.overlap).toBe(0);
    expect(c.a.overall?.matches).toBe(4); // 2, 4, 6, 8 ; défaite en 6
    expect(c.b.overall?.matches).toBe(5); // 1, 3, 5, 7, 9 ; défaites en 3 et 9
    expect(c.difference).toEqual(newcombe(3, 4, 3, 5));
  });

  it('recouvrement : signalé, sans écart ni intervalle', async () => {
    const db = await seed();
    const c = await compareCohorts(db, spec({ where: hazeEnemy }), spec({ where: pocket }));
    expect(c.overlap).toBe(3); // 2, 4, 6
    expect(c.difference).toBeNull();
    expect(c.a.excludedNoLineup).toBe(1); // match 9, couverture propre à la cohorte A
    expect(c.b.excludedNoLineup).toBe(0);
  });

  it('ignore les regroupements', async () => {
    const db = await seed();
    const c = await compareCohorts(
      db,
      spec({ where: pocket, groupBy: ['enemy'] }),
      spec({ where: notPocket, groupBy: ['hero'] }),
    );
    expect(c.a.rows).toHaveLength(1);
    expect(c.b.excludedNoLineup).toBe(0);
  });
});
