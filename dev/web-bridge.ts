// Banc navigateur (`pnpm dev:web`) : l'application réelle, dans un navigateur, sans
// Tauri. Un faux `__TAURI_INTERNALS__` envoie chaque `invoke` à ce greffon, qui répond
// depuis node:sqlite. Servi seulement en développement : rien n'entre dans le build.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Connect, Plugin } from 'vite';
import type { Driver, RawQuery } from '../src/db/client';
import { openDatabase } from './sqlite.ts';

const DATA = join(import.meta.dirname, '../.dev-data');

/** Base choisie par `?db=nom`, gardée pour la session (une base par test possible). */
const SHIM = `
(() => {
  const asked = new URLSearchParams(location.search).get('db');
  if (asked) sessionStorage.setItem('lockiq:web-db', asked);
  const db = sessionStorage.getItem('lockiq:web-db') ?? 'demo';
  let callbacks = 0;
  window.isTauri = true;
  window.__LOCKIQ_WEB__ = { queries: 0, pending: 0 };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback: () => ++callbacks,
    unregisterCallback: () => {},
    invoke: async (cmd, args) => {
      if (cmd.startsWith('plugin:')) return null;
      if (cmd === 'db_query') window.__LOCKIQ_WEB__.queries++;
      window.__LOCKIQ_WEB__.pending++;
      try {
        const r = await fetch('/__lockiq/' + cmd + '?db=' + encodeURIComponent(db), {
          method: 'POST', body: JSON.stringify(args ?? {}),
        });
        const body = await r.json();
        if (!r.ok) throw body.error;
        return body.value;
      } finally {
        window.__LOCKIQ_WEB__.pending--;
      }
    },
  };
})();`;

export function webBridge(): Plugin {
  const open = new Map<string, Driver>();
  const driverOf = (name: string) => {
    if (!/^[\w-]{1,64}$/.test(name)) throw new Error('nom de base refusé');
    let driver = open.get(name);
    if (!driver) {
      mkdirSync(DATA, { recursive: true });
      driver = openDatabase(name.startsWith('mem-') ? ':memory:' : join(DATA, `${name}.sqlite`));
      open.set(name, driver);
    }
    return driver;
  };
  const answer = async (cmd: string, db: string, args: Record<string, unknown>) => {
    switch (cmd) {
      case 'db_query':
        return driverOf(db).query(args.query as RawQuery);
      case 'db_batch':
        return driverOf(db).batch(args.queries as RawQuery[]);
      case 'steam_login_users':
        return [];
      case 'app_version':
        return 'web';
      case 'smoke_mode':
      case 'export_file':
        return false;
      default:
        return null;
    }
  };
  const bridge = (middlewares: Connect.Server) => {
    middlewares.use('/__lockiq/', (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        Promise.resolve()
          .then(() =>
            answer(
              url.pathname.slice(1),
              url.searchParams.get('db') ?? 'demo',
              JSON.parse(Buffer.concat(chunks).toString() || '{}'),
            ),
          )
          .then(
            (value) => send(200, { value }),
            (error: unknown) => send(500, { error: String(error) }),
          );
      });
    });
  };
  return {
    name: 'lockiq-web-bridge',
    // `serve` couvre aussi `vite preview` : le build de production, servi avec le pont.
    apply: 'serve',
    transformIndexHtml: () => [{ tag: 'script', children: SHIM, injectTo: 'head-prepend' }],
    configureServer: (server) => bridge(server.middlewares),
    configurePreviewServer(server) {
      bridge(server.middlewares);
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        if (path !== '/' && path !== '/index.html') return next();
        const html = readFileSync(join(import.meta.dirname, '../dist/index.html'), 'utf8');
        res.setHeader('content-type', 'text/html');
        res.end(html.replace('<head>', `<head><script>${SHIM}</script>`));
      });
    },
  };
}
