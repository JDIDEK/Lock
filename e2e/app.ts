// Ce que les parcours partagent : une base en mémoire par test, aucun accès au réseau
// réel, et un échec dès que la console signale une erreur imprévue.
import { randomUUID } from 'node:crypto';
import { test as base, expect, type Page } from '@playwright/test';
import bulkPlayers from '../src/api/fixtures/bulk-players.json' with { type: 'json' };
import bulkSelf from '../src/api/fixtures/bulk-self.json' with { type: 'json' };
import history from '../src/api/fixtures/match-history.json' with { type: 'json' };
import { fr } from '../src/i18n/fr.ts';

export { expect, fr };

/** Date des parcours : le profil de démonstration est calculé à partir d'elle. */
export const NOW = new Date('2026-12-17T21:00:00+01:00');
/** Les douze vues, par leur raccourci. */
export const VIEWS = [
  ['1', 'overview'],
  ['2', 'coach'],
  ['3', 'progress'],
  ['4', 'sessions'],
  ['5', 'matches'],
  ['6', 'hero'],
  ['7', 'benchmarks'],
  ['8', 'meta'],
  ['9', 'items'],
  ['0', 'lab'],
] as const;

export type Api = (url: URL) => { status?: number; body?: unknown } | null;

export class LockIQ {
  constructor(
    readonly page: Page,
    private readonly db: string,
  ) {}

  /** Réponses de l'API ; sans réponse prévue, la connexion est coupée. */
  async api(answer: Api) {
    await this.page.context().unrouteAll();
    await this.page.context().route(/deadlock-api\.com|steamstatic\.com/, (route) => {
      const found = answer(new URL(route.request().url()));
      if (!found) return route.abort();
      return route.fulfill({
        status: found.status ?? 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(found.body ?? []),
      });
    });
  }

  async open() {
    await this.page.goto(`/?db=${this.db}`);
  }

  /** Profil de démonstration prêt, sur la Vue d'ensemble. */
  async demo() {
    await this.open();
    await this.page.getByRole('button', { name: fr.demo.ctaButton }).click();
    await expect(this.title).toContainText('Vous êtes');
    await this.settled();
  }

  async import(account: string) {
    await this.page.getByLabel(fr.import.label).fill(account);
    await this.page.getByRole('button', { name: fr.import.submit, exact: true }).click();
  }

  get title() {
    return this.page.locator('#view-title');
  }

  async go(key: string) {
    await this.page.keyboard.press(`Control+${key}`);
    await this.settled();
  }

  /** Plus aucune lecture en cours, ni aucun « calcul en cours » à l'écran. */
  async settled() {
    await expect
      .poll(() =>
        this.page.evaluate(
          () =>
            (window as unknown as { __LOCKIQ_WEB__: { pending: number } }).__LOCKIQ_WEB__.pending,
        ),
      )
      .toBe(0);
    await expect(this.page.getByText(fr.states.computing)).toHaveCount(0);
  }
}

/** Extraits réels de l'API, réduits, pour importer un petit historique. */
export const fixtures: Api = (url) => {
  if (url.pathname.endsWith('/match-history')) return { body: history };
  if (url.pathname === '/v1/matches/metadata') {
    const source =
      url.searchParams.get('only_filtered_players') === 'false' ? bulkPlayers : bulkSelf;
    const min = Number(url.searchParams.get('min_match_id') ?? 0);
    const max = Number(url.searchParams.get('max_match_id') ?? Number.MAX_SAFE_INTEGER);
    return { body: source.filter((m) => m.match_id >= min && m.match_id <= max) };
  }
  return { status: 404 };
};

export const test = base.extend<{ app: LockIQ; errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => {
        // Les réponses en échec sont voulues par les tests d'état : seul le code compte.
        if (m.type() === 'error' && !m.text().startsWith('Failed to load resource'))
          errors.push(m.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
  app: async ({ page }, use) => {
    await page.clock.setFixedTime(NOW);
    const app = new LockIQ(page, `mem-${randomUUID()}`);
    await app.api(() => null);
    await use(app);
  },
});
