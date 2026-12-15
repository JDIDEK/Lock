import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import bulkPlayersFixture from '../api/fixtures/bulk-players.json';
import bulkSelfFixture from '../api/fixtures/bulk-self.json';
import detailFixture from '../api/fixtures/match-detail.json';
import historyFixture from '../api/fixtures/match-history.json';
import { createDb, type Db } from '../db/client';
import { account, ingestJob, match, myDeath, myFinalStats } from '../db/schema';
import { createTestDriver } from '../db/test-driver';
import { bulkKey, requeue } from './queue';
import { ImportRunner, type RunnerEvent } from './runner';
import { ensureAccount } from './store';

const ACCOUNT = 1001;

type Responder = (url: URL, call: number) => Response | null;

/** Fausse API : sert les extraits en respectant les bornes et la limite demandées. */
function fakeApi(override?: Responder) {
  const calls: URL[] = [];
  const fetch = async (input: string) => {
    const url = new URL(input);
    calls.push(url);
    const forced = override?.(url, calls.length);
    if (forced) return forced;
    let body: unknown = [];
    const detail = url.pathname.match(/^\/v1\/matches\/(\d+)\/metadata$/);
    if (detail) {
      if (Number(detail[1]) !== detailFixture.match_info.match_id)
        return new Response('', { status: 404 });
      body = detailFixture;
    } else if (url.pathname.endsWith('/match-history')) body = historyFixture;
    else if (url.pathname === '/v1/matches/metadata') {
      const source =
        url.searchParams.get('only_filtered_players') === 'false'
          ? bulkPlayersFixture
          : bulkSelfFixture;
      const maxId = Number(url.searchParams.get('max_match_id') ?? Infinity);
      const minId = Number(url.searchParams.get('min_match_id') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 1000);
      body = [...source]
        .filter((m) => m.match_id <= maxId && m.match_id >= minId)
        .sort((a, b) => b.match_id - a.match_id)
        .slice(0, limit);
    }
    return new Response(JSON.stringify(body), {
      headers: { 'x-ch-read-compressed-bytes': '1000' },
    });
  };
  return { fetch, calls };
}

async function setup(override?: Responder) {
  const db = createDb(createTestDriver());
  await ensureAccount(db, { accountId: ACCOUNT, addedAt: 0 });
  let clock = 1_000_000;
  const api = fakeApi(override);
  const events: RunnerEvent[] = [];
  const runner = new ImportRunner({
    db,
    fetch: api.fetch,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    random: () => 0.5,
    onEvent: (e) => events.push(e),
  });
  return { db, runner, api, events, clock: () => clock };
}

const jobs = (db: Db) => db.select().from(ingestJob).orderBy(asc(ingestJob.id)).all();

describe("moteur d'import", () => {
  it('une synchro qui échoue garde la date de la dernière synchro réussie', async () => {
    let offline = false;
    const { db, runner, clock } = await setup(() =>
      offline ? new Response('', { status: 400 }) : null,
    );
    const lastSync = async () =>
      (await db.select().from(account).where(eq(account.accountId, ACCOUNT)).get())?.lastSyncAt;
    await runner.startImport(ACCOUNT);
    await runner.run();
    const first = await lastSync();
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(Math.floor(clock() / 1000));
    offline = true;
    await runner.startImport(ACCOUNT); // remet la tâche « history » en attente
    await runner.run();
    expect(await lastSync()).toBe(first);
  });

  it("enchaîne historique, composition et détail personnel jusqu'à file vide", async () => {
    const { db, runner, events } = await setup();
    await runner.startImport(ACCOUNT);
    await runner.run();
    const all = await jobs(db);
    expect(all.slice(0, 3).map((j) => `${j.kind}:${j.state}`)).toEqual([
      'history:done',
      'bulk_players:done',
      'bulk_self:done',
    ]);
    // Détail : disponible pour un seul match de l'extrait, les autres répondent 404.
    const details = all.filter((j) => j.kind === 'detail');
    expect(details).toHaveLength(5);
    expect(details.filter((j) => j.state === 'done')).toHaveLength(1);
    expect(
      details.filter((j) => j.state === 'failed').every((j) => /4xx/.test(j.lastError ?? '')),
    ).toBe(true);
    expect((await db.select().from(myDeath).all()).length).toBeGreaterThan(0);
    expect((await db.select().from(match).where(eq(match.hasDetail, true)).all()).length).toBe(1);
    expect((await db.select().from(match).where(eq(match.hasPlayers, true)).all()).length).toBe(5);
    expect((await db.select().from(myFinalStats).all()).length).toBe(5);
    expect(events.at(-1)).toEqual({ type: 'idle' });
  });

  it('pagine une tranche pleine jusqu’à la dernière', async () => {
    const { db, runner, api } = await setup();
    await requeue(
      db,
      {
        kind: 'bulk_players',
        key: bulkKey(ACCOUNT, { maxMatchId: null, minMatchId: null, limit: 2 }),
        accountId: ACCOUNT,
      },
      0,
    );
    await runner.run();
    // 5 matchs par tranches de 2 : 2 + 2 + 1.
    expect(api.calls.map((u) => u.searchParams.get('max_match_id'))).toHaveLength(3);
    expect((await jobs(db)).every((j) => j.state === 'done')).toBe(true);
    expect((await db.select().from(match).all()).length).toBe(5);
  });

  it('une mise à jour ne redemande que les matchs plus récents que le dernier traité', async () => {
    const { runner, api } = await setup();
    await runner.startImport(ACCOUNT);
    await runner.run();
    await runner.startImport(ACCOUNT);
    await runner.run();
    const lastBulk = api.calls.filter((u) => u.pathname === '/v1/matches/metadata').at(-1);
    const newest = Math.max(...bulkSelfFixture.map((m) => m.match_id));
    expect(lastBulk?.searchParams.get('min_match_id')).toBe(String(newest + 1));
  });

  it('attend Retry-After sur un 429 puis réussit', async () => {
    const { db, runner, clock } = await setup((_url, call) =>
      call === 1 ? new Response('', { status: 429, headers: { 'retry-after': '3' } }) : null,
    );
    const start = clock();
    await runner.startImport(ACCOUNT);
    await runner.run();
    expect((await jobs(db))[0]?.state).toBe('done');
    expect((await jobs(db))[0]?.attempts).toBe(2);
    expect(clock() - start).toBeGreaterThanOrEqual(3_000);
  });

  it.each([
    ['un 504', () => new Response('', { status: 504 })],
    // Dans la webview, le 504 de Cloudflare arrive sans CORS : fetch lève une TypeError.
    [
      'un échec réseau',
      () => {
        throw new TypeError('Load failed');
      },
    ],
  ])('réduit la tranche après %s au lieu de la relancer', async (_label, failure) => {
    const { db, runner } = await setup((url) =>
      url.pathname === '/v1/matches/metadata' && url.searchParams.get('limit') === '100'
        ? failure()
        : null,
    );
    await runner.startImport(ACCOUNT);
    await runner.run();
    const all = await jobs(db);
    const players = all.filter((j) => j.kind === 'bulk_players');
    // La tranche remplacée n'est pas comptée en échec : ses matchs sont importés par la suivante.
    expect(players.map((j) => `${j.key.split(':').at(-1)}:${j.state}`)).toEqual([
      '100:done',
      '50:done',
    ]);
    expect(players[0]?.lastError).toMatch(/réduite à 50/);
  });

  it('abandonne après 5 erreurs serveur, avec le motif', async () => {
    const { db, runner } = await setup((url) =>
      url.pathname.endsWith('/match-history') ? new Response('', { status: 500 }) : null,
    );
    await runner.startImport(ACCOUNT);
    await runner.run();
    const [history] = await jobs(db);
    expect(history?.state).toBe('failed');
    expect(history?.attempts).toBe(5);
    expect(history?.lastError).toMatch(/server après 5 essais/);
  });

  it('reprend une tâche interrompue par une fermeture brutale', async () => {
    const { db, runner } = await setup();
    await runner.startImport(ACCOUNT);
    await db.update(ingestJob).set({ state: 'running' });
    await runner.run();
    expect((await jobs(db))[0]?.state).toBe('done');
  });

  it("s'arrête proprement quand on le lui demande", async () => {
    const { db, runner } = await setup();
    await runner.startImport(ACCOUNT);
    const controller = new AbortController();
    controller.abort();
    await runner.run(controller.signal);
    expect((await jobs(db))[0]?.state).toBe('pending');
  });
});
