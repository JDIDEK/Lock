// Client Drizzle de la base locale (ADR 0004 §1).
//
// Les requêtes sont exécutées côté Rust sur une connexion unique. Règle :
// toute écriture qui doit être atomique passe par `db.batch([...])`.
// `db.transaction()` de Drizzle est inutilisable ici (BEGIN et COMMIT partiraient
// en appels séparés) et le côté Rust le refuse.
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import * as schema from './schema';

export type Method = 'run' | 'all' | 'values' | 'get';
export type SqlParam = string | number | boolean | null;
export interface RawQuery {
  sql: string;
  params: SqlParam[];
  method: Method;
}
/** Lignes en tableaux positionnels, comme les renvoie le côté Rust. */
export interface RawResult {
  rows: unknown[][];
}

/** Ce qui exécute vraiment le SQL : Tauri en production, node:sqlite en test. */
export interface Driver {
  query(query: RawQuery): Promise<RawResult>;
  batch(queries: RawQuery[]): Promise<RawResult[]>;
}

export type Db = SqliteRemoteDatabase<typeof schema>;

// Pour `get`, Drizzle attend la ligne elle-même, pas une liste de lignes.
const shape = (method: Method, result: RawResult): { rows: unknown[] } =>
  method === 'get' ? { rows: result.rows[0] as unknown[] } : result;

export function createDb(driver: Driver): Db {
  return drizzle(
    async (sql, params, method) =>
      shape(method, await driver.query({ sql, params: params as SqlParam[], method })),
    async (queries) => {
      const results = await driver.batch(
        queries.map((q) => ({ sql: q.sql, params: q.params as SqlParam[], method: q.method })),
      );
      return results.map((result, i) => shape(queries[i]?.method ?? 'all', result));
    },
    { schema },
  );
}

/** Pilote de production : commandes `db_query` et `db_batch` de src-tauri/src/db.rs. */
export async function tauriDriver(): Promise<Driver> {
  const { invoke } = await import('@tauri-apps/api/core');
  return {
    query: (query) => invoke<RawResult>('db_query', { query }),
    batch: (queries) => invoke<RawResult[]>('db_batch', { queries }),
  };
}
