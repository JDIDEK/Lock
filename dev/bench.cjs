// Mesures sur le build de production, dans Chromium : node dev/bench.cjs <url> <tailles> <sortie.json>
// Prérequis : bases de dev/bench-db.mts, `pnpm build`, `vite preview --mode web`.
// « Stable » = dernier changement du DOM (barre latérale exclue) avant 400 ms de calme, aucune
// requête en cours. API et images bloquées.
const { writeFileSync } = require('node:fs');
const { chromium } = require('playwright');

const [url = 'http://localhost:4173', sizes = '0,10,100,1000,5000,10000', out] =
  process.argv.slice(2);
const VIEWS = (process.env.VIEWS ?? '1,2,3,4,5').split(',');
const RUNS = Number(process.env.RUNS ?? 3);
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const watch = () => {
  window.__last = performance.now();
  window.__long = [];
  const start = () =>
    new MutationObserver((changes) => {
      // La barre latérale suit l'import en tâche de fond : elle ne fait pas attendre la vue.
      if (
        changes.some(
          (c) =>
            // React réécrit `name` et `type` des boutons radio à chaque rendu : rien ne change à l'écran.
            c.attributeName !== 'name' &&
            c.attributeName !== 'type' &&
            !(c.target.closest ? c.target : c.target.parentElement)?.closest('nav'),
        )
      )
        window.__last = performance.now();
    }).observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
  if (document.documentElement) start();
  else document.addEventListener('readystatechange', start, { once: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) window.__long.push(e.duration);
  }).observe({ type: 'longtask', buffered: true });
};
const stable = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const tick = () => {
          const quiet = performance.now() - window.__last;
          if (quiet > 400 && window.__LOCKIQ_WEB__.pending === 0) resolve(window.__last);
          else setTimeout(tick, 50);
        };
        setTimeout(tick, 100);
      }),
  );

(async () => {
  const browser = await chromium.launch();
  const results = [];
  for (const n of sizes.split(',').map(Number)) {
    const runs = [];
    for (let r = 0; r < RUNS; r++) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: 'fr-FR',
      });
      await context.route(/deadlock-api\.com|steamstatic/, (route) => route.abort());
      const page = await context.newPage();
      await page.addInitScript(watch);
      await page.goto(`${url}/?db=bench-${n}`);
      const run = { start: await stable(page) };
      run.queries = await page.evaluate(() => window.__LOCKIQ_WEB__.queries);
      for (const key of VIEWS) {
        const before = await page.evaluate(() => performance.now());
        await page.keyboard.press(`Control+${key}`);
        run[`view${key}`] = Math.max(0, (await stable(page)) - before);
      }
      // Retour à la première vue : mesure du cache.
      const back = await page.evaluate(() => performance.now());
      await page.keyboard.press('Control+1');
      run.back = Math.max(0, (await stable(page)) - back);
      run.longest = Math.max(0, ...(await page.evaluate(() => window.__long)));
      const cdp = await context.newCDPSession(page);
      await cdp.send('HeapProfiler.collectGarbage');
      run.heapMb = (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6;
      runs.push(run);
      await context.close();
    }
    const row = { matches: n };
    for (const k of Object.keys(runs[0]))
      row[k] = Math.round(median(runs.map((x) => x[k])) * 10) / 10;
    results.push(row);
    console.log(JSON.stringify(row));
  }
  await browser.close();
  if (out) writeFileSync(out, JSON.stringify(results, null, 1));
})();
