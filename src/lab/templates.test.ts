import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import { testRow } from '../matches/test-row';
import { compareCohorts } from './compare';
import { toSpec } from './draft';
import { runQuery } from './run';
import { deathsThreshold, fromTemplate, TEMPLATES, type TemplateContext } from './templates';
import { ME, seed } from './test-fixture';

const DAY = 86_400;
const context: TemplateContext = {
  now: 11 * DAY,
  patch: 6 * DAY,
  rows: Array.from({ length: 8 }, (_, i) => testRow({ matchId: i, deaths: i })),
  item: 42,
};

describe('questions prêtes du Lab', () => {
  it('chacune s’exécute et a son texte dans les deux langues', async () => {
    const db = await seed();
    for (const key of TEMPLATES) {
      const work = fromTemplate(key, context);
      const a = work && toSpec(work.a, ME);
      if (!a) throw new Error(key);
      await runQuery(db, a);
      expect(fr.lab.templates[key].title).toMatch(/\?$/);
      expect(en.lab.templates[key].title).toMatch(/\?$/);
    }
  });

  it('avant et après le patch : deux périodes disjointes de même durée', async () => {
    const work = fromTemplate('patch', context);
    const a = work && toSpec(work.a, ME);
    const b = work?.b && toSpec(work.b, ME);
    if (!a || !b) throw new Error('requête attendue');
    expect(b.population).toMatchObject({ from: DAY, to: 6 * DAY - 1 });
    const c = await compareCohorts(await seed(), a, b);
    expect(c.overlap).toBe(0);
    // Matchs normaux : 6 à 9 depuis le patch, 1 à 5 avant.
    expect([c.a.retained, c.b.retained]).toEqual([4, 5]);
  });

  it('ne pose pas une question sans données', () => {
    expect(fromTemplate('patch', { ...context, patch: null })).toBeNull();
    expect(fromTemplate('item', { ...context, item: null })).toBeNull();
    expect(fromTemplate('deaths', { ...context, rows: [] })).toBeNull();
    expect(deathsThreshold(context.rows)).toBe(6);
  });
});
