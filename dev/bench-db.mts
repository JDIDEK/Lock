// Bases synthétiques pour les mesures : node dev/bench-db.mts <dossier> <n>[,n…] [--v2]
// `--v2` écrit au schéma de la v0.2.0 (sans déroulé), pour mesurer l'ancienne version.
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'vite';

const [dir = '.dev-data', sizes = '0,10,100,1000,5000,10000', old] = process.argv.slice(2);
/** Compte fictif, distinct de la démo : l'application se comporte comme avec un vrai profil. */
const ACCOUNT = 4242;

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
const load = (path: string) => vite.ssrLoadModule(path);
const { openDatabase } = await load('/dev/sqlite.ts');
const { createDb } = await load('/src/db/client.ts');
const { account, refCache } = await load('/src/db/schema.ts');
const { generateCareer } = await load('/src/demo/career.ts');
const { storeCareer, careerReferences } = await load('/src/demo/seed.ts');
const { loadCatalog } = await load('/src/demo/catalog.ts');
const { SUB_RANK_XP } = await load('/src/demo/career.ts');

mkdirSync(dir, { recursive: true });
const catalog = await loadCatalog();
const nowSec = Math.floor(Date.now() / 1000);
for (const n of sizes.split(',').map(Number)) {
  const file = resolve(join(dir, `bench-${n}.sqlite`));
  for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
  const driver = openDatabase(file);
  const db = createDb(driver);
  await db.insert(account).values({ accountId: ACCOUNT, addedAt: nowSec, lastSyncAt: nowSec });
  const career = generateCareer({
    accountId: ACCOUNT,
    nowSec,
    matches: n,
    seed: n + 1,
    patchAt: nowSec - 40 * 86_400,
    catalog,
  });
  // Le détail n'est importé que pour les matchs récents : mêmes proportions qu'en vrai.
  career.timelines = career.timelines.slice(-300);
  await storeCareer(db, career);
  const image = (path: string) => catalog.cdn + path;
  const refs = [
    ...careerReferences(career, catalog, nowSec, false),
    ...Object.entries({
      '/v1/assets/heroes': catalog.heroes.map((h: Record<string, string>) => ({
        ...h,
        icon: image(h.icon ?? ''),
        card: image(h.card ?? ''),
        background: image(h.background ?? ''),
      })),
      '/v1/assets/ranks': catalog.ranks.map((r: Record<string, string>) => ({
        ...r,
        image: image(r.image ?? ''),
      })),
      '/v1/assets/items': catalog.items.map((i: Record<string, string>) => ({
        ...i,
        icon: image(i.icon ?? ''),
      })),
      '/v1/patches/big-days': [nowSec - 40 * 86_400],
      '/v1/assets/ranked-seasons': [
        { interval: 2, start: nowSec - 60 * 86_400, end: nowSec + 9e6, subRankXp: SUB_RANK_XP },
      ],
    }).map(([route, body]) => ({
      route,
      params: '{}',
      fetchedAt: nowSec,
      body: JSON.stringify(body),
    })),
    {
      route: '/v1/players/steam',
      params: JSON.stringify({ account: ACCOUNT }),
      fetchedAt: nowSec,
      body: 'null',
    },
  ];
  for (const ref of refs) await db.insert(refCache).values(ref).onConflictDoNothing();
  driver.raw.close();
  if (old === '--v2') {
    const raw = new DatabaseSync(file);
    raw.exec('DROP TABLE match_timeline; DROP TABLE coach_goal; PRAGMA user_version = 3;');
    raw.close();
  }
  console.log(n, 'matchs');
}
await vite.close();
process.exit(0);
