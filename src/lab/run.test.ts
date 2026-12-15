import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { compileAggregate } from './compile';
import { matchIdsOf, runQuery } from './run';
import type { Node } from './spec';
import { HAZE, POCKET, seed, spec } from './test-fixture';

const and = (...children: Node[]): Node => ({ kind: 'group', op: 'and', children });

describe('Data Lab : compilation et exécution', () => {
  it('population : mode normal, victoires et défaites', async () => {
    const db = await seed();
    const r = await runQuery(db, spec());
    expect(r.population).toBe(9); // le match 10 (Street Brawl) est hors population
    expect(r.retained).toBe(9);
    expect(r.overall?.matches).toBe(9);
    expect(r.overall?.wins).toBe(6); // défaites : 3, 6, 9
  });

  it('« N derniers » s’applique avant les conditions', async () => {
    const db = await seed();
    const pocket: Node = { kind: 'hero', op: 'in', heroes: [POCKET] };
    // 4 derniers matchs normaux : 9, 8, 7, 6 ; parmi eux, Pocket : 8 et 6.
    const r = await runQuery(db, spec({ lastN: 4, where: and(pocket) }));
    expect(r.population).toBe(4);
    expect(r.retained).toBe(2);
  });

  it('condition de composition : matchs sans composition exclus et comptés, jamais « absents »', async () => {
    const db = await seed();
    const noHaze: Node = { kind: 'enemy', op: 'not_in', heroes: [HAZE] };
    const r = await runQuery(db, spec({ where: and(noHaze) }));
    expect(r.excludedNoLineup).toBe(1); // match 9
    expect(r.retained).toBe(2); // matchs 7 et 8 (le 9 n'est pas compté comme « sans Haze »)
  });

  it('regroupement par adversaire : une ligne par héros, total en matchs distincts', async () => {
    const db = await seed();
    const r = await runQuery(db, spec({ groupBy: ['enemy'] }));
    const haze = r.rows.find((row) => row.keys[0] === HAZE);
    expect(haze?.matches).toBe(6);
    const sum = r.rows.reduce((s, row) => s + row.matches, 0);
    expect(sum).toBe(8 * 6); // chaque match compté une fois par adversaire
    expect(r.overall?.matches).toBe(8);
  });

  it('OU, NON, nombres et drilldown cohérents avec les effectifs', async () => {
    const db = await seed();
    const where: Node = {
      kind: 'group',
      op: 'or',
      not: true,
      children: [
        { kind: 'number', field: 'kills', op: 'gt', value: 6 },
        { kind: 'result', value: 'loss' },
      ],
    };
    // Ni plus de 6 kills ni défaite : matchs 1, 2, 4, 5.
    const r = await runQuery(db, spec({ where, groupBy: ['hero'] }));
    expect(r.retained).toBe(4);
    const pocket = r.rows.find((row) => row.keys[0] === POCKET);
    expect(pocket?.matches).toBe(2);
    expect(await matchIdsOf(db, spec({ where, groupBy: ['hero'] }), [POCKET])).toEqual([4, 2]);
    expect(pocket?.kda).toBeCloseTo((2 + 4 + 2 + 2) / 1, 5); // morts : 0 et 0 → max(1, 0)
  });

  it('regroupements temporels et par durée', async () => {
    const db = await seed();
    const r = await runQuery(db, spec({ groupBy: ['duration', 'badge_tier'] }));
    expect(r.rows.every((row) => row.keys[1] === 7)).toBe(true);
    const buckets = r.rows.map((row) => row.keys[0]).sort();
    expect(buckets).toEqual([20, 25]); // durées de 21 à 29 min
    const weeks = await runQuery(db, spec({ groupBy: ['week'] }));
    expect(weeks.rows.every((row) => (row.keys[0] ?? 0) % 86_400 === 0)).toBe(true);
    expect(weeks.rows.reduce((s, row) => s + row.matches, 0)).toBe(9);
  });

  it('valeurs toujours en paramètres, jamais dans le texte SQL', () => {
    const s = spec({ where: and({ kind: 'number', field: 'kills', op: 'gt', value: 123_456 }) });
    const query = compileAggregate(s).toQuery({
      escapeName: (x: string) => x,
      escapeParam: () => '?',
      escapeString: (x: string) => x,
    } as never);
    expect(query.sql).not.toContain('123456');
    expect(query.params).toContain(123_456);
  });

  it('plan SQLite : présence d’un héros cherchée par match, pas par héros', async () => {
    // Régression mesurée : avec l'index par héros, 8,6 s sur 10 000 matchs au lieu de 21 ms.
    const db = await seed();
    const s = spec({ where: and({ kind: 'enemy', op: 'in', heroes: [HAZE] }), groupBy: ['enemy'] });
    const plan = await db.values<unknown[]>(sql`explain query plan ${compileAggregate(s)}`);
    const text = plan.map((r) => String(r.at(-1))).join('\n');
    expect(text).not.toContain('match_player_hero_idx');
  });

  it('refuse une spec invalide', () => {
    expect(() => spec({ groupBy: ['hero', 'hero'] })).toThrow();
    expect(() =>
      spec({ where: and({ kind: 'number', field: 'kills', op: 'between', value: 5, value2: 2 }) }),
    ).toThrow();
  });
});
