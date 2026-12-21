// Pilote node:sqlite du banc navigateur et des mesures : même contrat que
// src-tauri/src/db.rs (transactions seulement par lot), avec les vraies migrations.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Driver, RawQuery, RawResult } from '../src/db/client';

const MIGRATIONS = join(import.meta.dirname, '../src-tauri/migrations');
const TRANSACTION = /^\s*(begin|commit|end|rollback|savepoint|release)\b/i;

export function openDatabase(path: string): Driver & { raw: DatabaseSync } {
  const fresh = path === ':memory:' || !existsSync(path);
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const done = fresh
    ? 0
    : Number(Object.values(raw.prepare('PRAGMA user_version').get() ?? { v: 0 })[0]);
  for (const file of files.slice(done)) raw.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  raw.exec(`PRAGMA user_version = ${files.length}`);

  const run = (q: RawQuery): RawResult => {
    const stmt = raw.prepare(q.sql);
    stmt.setReturnArrays(true);
    const params = q.params.map((p): SQLInputValue => (typeof p === 'boolean' ? Number(p) : p));
    if (q.method === 'run') {
      stmt.run(...params);
      return { rows: [] };
    }
    const rows = stmt.all(...params) as unknown as unknown[][];
    return { rows: q.method === 'get' ? rows.slice(0, 1) : rows };
  };
  return {
    raw,
    async query(q) {
      if (TRANSACTION.test(q.sql)) throw new Error('transaction refusée hors lot');
      return run(q);
    },
    async batch(queries) {
      raw.exec('BEGIN');
      try {
        const results = queries.map(run);
        raw.exec('COMMIT');
        return results;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
