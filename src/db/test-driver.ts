// Pilote de test : même contrat que le côté Rust (src-tauri/src/db.rs), sur
// node:sqlite, avec les vraies migrations. Réservé aux tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Driver, RawQuery, RawResult, SqlParam } from './client';

const MIGRATIONS_DIR = join(import.meta.dirname, '../../src-tauri/migrations');

const toSql = (p: SqlParam): SQLInputValue => (typeof p === 'boolean' ? (p ? 1 : 0) : p);

const TRANSACTION = /^\s*(begin|commit|end|rollback|savepoint|release)\b/i;

export function createTestDriver(): Driver & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    raw.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
  }

  const run = (q: RawQuery): RawResult => {
    const stmt = raw.prepare(q.sql);
    stmt.setReturnArrays(true);
    const params = q.params.map(toSql);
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
