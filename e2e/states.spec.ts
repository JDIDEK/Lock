import history from '../src/api/fixtures/match-history.json' with { type: 'json' };
import { expect, fixtures, fr, test } from './app.ts';

test('premier lancement : aucune vue vide, aucun chiffre inventé', async ({ app, page }) => {
  await app.open();
  await expect(app.title).toHaveText(fr.import.welcome);
  await page.keyboard.press('Control+8');
  await expect(page.locator('main').getByText(fr.states.noProfileTitle)).toBeVisible();
  await page.getByRole('button', { name: fr.states.goImport }).click();
  await app.import('');
  await expect(page.getByText(fr.import.invalid.empty)).toBeVisible();
});

test('recherche sans réseau : l’échec est dit', async ({ app, page }) => {
  await app.open();
  await app.import('un pseudo');
  await expect(page.getByText(fr.import.searchFailed)).toBeVisible();
});

test('import : les matchs arrivent, les références absentes sont annoncées', async ({
  app,
  page,
  errors,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => false });
  });
  await app.api(fixtures);
  await app.open();
  await app.import('1001');
  await app.go('5');
  await page.getByRole('radio', { name: fr.period.short.all }).check({ force: true });
  await expect(page.locator('tr[data-index="0"]')).toBeVisible();
  // Références refusées par l'API : les vues qui en dépendent le disent et proposent d'essayer.
  await app.go('7');
  await expect(page.getByRole('alert').first()).toContainText(fr.states.networkTitle);
  await expect(page.getByRole('button', { name: fr.states.retry }).first()).toBeVisible();
  // L'échec est aussi écrit dans la console : c'est voulu ici.
  errors.splice(0, errors.length);
});

test('compte sans match exploitable : Objets le dit au lieu de charger sans fin', async ({
  app,
  page,
  errors,
}) => {
  // 3 : abandon pénalisé, exclu des analyses.
  const abandoned = history.map((m) => ({ ...m, player_match_outcome: 3 }));
  await app.api((url) =>
    url.pathname.endsWith('/match-history') ? { body: abandoned } : { status: 404 },
  );
  await app.open();
  await app.import('1001');
  await expect(app.title).not.toHaveText(fr.import.welcome);
  await app.go('9');
  await expect(page.locator('main').getByText(fr.items.none)).toBeVisible();
  errors.splice(0, errors.length);
});

test('changer de profil ne mélange pas les matchs', async ({ app, page, errors }) => {
  await app.demo();
  await app.go('5');
  await page.getByRole('radio', { name: fr.period.short.all }).check({ force: true });
  await expect(page.locator('main').getByRole('status')).toContainText('240');
  await app.api(fixtures);
  await page.keyboard.press('Control+1');
  await page.getByRole('button', { name: fr.demo.name }).click();
  await page.getByText(fr.profiles.addAccount).click();
  await page.getByRole('dialog').getByLabel(fr.import.label).fill('1001');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: fr.import.submit, exact: true })
    .click();
  await page.keyboard.press('Control+5');
  await expect(page.locator('main').getByRole('status')).not.toContainText('240');
  await expect(page.locator('tr[data-index="0"]')).toBeVisible();
  errors.splice(0, errors.length);
});

test('base locale en panne : un message, pas un chargement sans fin', async ({
  app,
  page,
  errors,
}) => {
  await page.route('**/__lockiq/db_query*', (route) =>
    route.fulfill({ status: 500, json: { error: 'database is locked' } }),
  );
  await app.open();
  await expect(page.getByRole('alert')).toContainText(fr.states.dbTitle);
  errors.splice(0, errors.length);
});

test('calcul en échec dans une vue : les autres vues marchent', async ({ app, page, errors }) => {
  await app.demo();
  await page.route('**/__lockiq/db_query*', (route) =>
    (route.request().postData() ?? '').includes('hero-synergy-stats')
      ? route.fulfill({ status: 500, json: { error: 'disk I/O error' } })
      : route.fallback(),
  );
  await app.go('8');
  await page.getByRole('tab', { name: fr.meta.tabs.ally }).click();
  await expect(page.getByRole('alert')).toContainText(fr.states.failedTitle);
  await page.unrouteAll();
  await page.getByRole('button', { name: fr.states.retry }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('main table')).toBeVisible();
  errors.splice(0, errors.length);
});
