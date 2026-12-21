// Non-régression visuelle : `pnpm e2e --update-snapshots` après un changement voulu,
// puis relire chaque image modifiée avant de la valider.
import { expect, fr, test, VIEWS } from './app.ts';

test.describe('images de référence @visuel', () => {
  for (const [key, view] of VIEWS)
    test(view, async ({ app, page }) => {
      await app.demo();
      await app.go(key);
      await expect(page).toHaveScreenshot(`${view}.png`);
    });

  test('compte rendu et paramètres', async ({ app, page }) => {
    await app.demo();
    await app.go('5');
    await page.locator('tr[data-index="0"]').click();
    await app.settled();
    await expect(page).toHaveScreenshot('report.png');
    await page.getByRole('button', { name: fr.nav.settings }).click();
    await app.settled();
    await expect(page).toHaveScreenshot('settings.png');
  });
});
