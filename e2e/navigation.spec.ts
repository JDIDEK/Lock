import { expect, fr, test, VIEWS } from './app.ts';

test('chaque vue s’ouvre au clavier, avec son titre et des données', async ({ app, page }) => {
  await app.demo();
  for (const [key, view] of VIEWS.slice(1)) {
    await app.go(key);
    await expect(page.getByRole('navigation').locator('[aria-current="page"]')).toHaveText(
      new RegExp(`^${fr.nav[view]}`),
    );
    await expect(app.title).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/NaN|undefined|Infinity|\[object/);
  }
});

test('revenir en arrière rend l’écran quitté', async ({ app, page }) => {
  await app.demo();
  await app.go('5');
  await page.getByRole('radio', { name: fr.matches.outcome.win }).check({ force: true });
  const count = await page.locator('main').getByRole('status').textContent();
  await app.go('8');
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.getByRole('radio', { name: fr.matches.outcome.win })).toBeChecked();
  await expect(page.locator('main').getByRole('status')).toHaveText(count ?? '');
  await page.keyboard.press('Alt+ArrowRight');
  await expect(app.title).toHaveText(fr.nav.meta);
});

test('la liste des matchs se parcourt au clavier et ouvre un compte rendu', async ({
  app,
  page,
}) => {
  await app.demo();
  await app.go('5');
  await page.locator('tr[data-index="0"]').focus();
  const focused = page.locator('tr:focus');
  await page.keyboard.press('End');
  await expect(focused).not.toHaveAttribute('data-index', '0');
  await page.keyboard.press('Home');
  await expect(focused).toHaveAttribute('data-index', '0');
  await page.keyboard.press('ArrowDown');
  await expect(focused).toHaveAttribute('data-index', '1');
  await page.keyboard.press('Enter');
  const report = page.getByRole('article');
  await expect(report).toBeVisible();
  await expect(report.getByRole('tab', { selected: true })).toHaveCount(1);
  for (const tab of await report.getByRole('tab').all()) {
    await tab.click();
    await expect(report.getByRole('tabpanel')).toBeVisible();
    await app.settled();
  }
  await page.keyboard.press('Escape');
  await expect(report).toHaveCount(0);
});

test('la palette mène à un héros', async ({ app, page }) => {
  await app.demo();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Haze');
  await page.keyboard.press('Enter');
  await expect(app.title).toContainText('Haze');
});

test('la langue change partout et reste choisie', async ({ app, page }) => {
  await app.demo();
  await page.getByRole('button', { name: fr.nav.settings }).click();
  await page.getByRole('radio', { name: 'English' }).check({ force: true });
  await expect(page.getByRole('navigation')).toContainText('Matches');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(app.title).toContainText('You are');
});
