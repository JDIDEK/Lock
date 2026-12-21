import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AxeResults } from 'axe-core';
import { expect, fr, test, VIEWS } from './app.ts';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Règles WCAG 2.2 A et AA vérifiables par un outil ; le reste se vérifie à la main (docs/13). */
async function violations(page: import('@playwright/test').Page) {
  await page.evaluate(axe);
  const { violations } = (await page.evaluate(
    `axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })`,
  )) as AxeResults;
  return violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test('aucune violation WCAG A ou AA dans les vues', async ({ app, page }) => {
  test.setTimeout(60_000);
  await app.open();
  expect(await violations(page), 'premier lancement').toEqual([]);
  await app.demo();
  for (const [key, view] of VIEWS) {
    await app.go(key);
    expect.soft(await violations(page), view).toEqual([]);
  }
  await page.getByRole('button', { name: fr.nav.settings }).click();
  expect(await violations(page), 'settings').toEqual([]);
  await app.go('5');
  await page.locator('tr[data-index="0"]').click();
  await app.settled();
  expect(await violations(page), 'compte rendu').toEqual([]);
});

test('aucun défilement horizontal, de 1280 × 720 au zoom 150 %', async ({ app, page }) => {
  await app.demo();
  // 1024 × 640 : un écran 1536 × 960 agrandi à 150 %.
  for (const [width, height] of [
    [1024, 640],
    [1280, 720],
    [2560, 1440],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const [key, view] of VIEWS) {
      await app.go(key);
      const over = await page.evaluate(() => {
        const main = document.querySelector('main');
        return Math.max(
          document.documentElement.scrollWidth - window.innerWidth,
          main ? main.scrollWidth - main.clientWidth : 0,
        );
      });
      expect(over, `${view} à ${width} px`).toBeLessThanOrEqual(0);
    }
  }
});
