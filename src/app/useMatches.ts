// Mes matchs pour la vue Matchs : une lecture par version des données.
import { useEffect, useState } from 'react';
import { loadMyMatches, type MatchRow } from '../matches/data';
import { appDb } from './useImport';

const cache = new Map<string, MatchRow[]>();

export function useMatches(accountId: number, dataVersion: string): MatchRow[] | null {
  const key = `${accountId}|${dataVersion}`;
  const [rows, setRows] = useState<MatchRow[] | null>(() => cache.get(key) ?? null);
  useEffect(() => {
    const hit = cache.get(key);
    if (hit) {
      setRows(hit);
      return;
    }
    let cancelled = false;
    void appDb()
      .then((db) => loadMyMatches(db, accountId))
      .then((loaded) => {
        cache.set(key, loaded);
        if (!cancelled) setRows(loaded);
      });
    return () => {
      cancelled = true;
    };
  }, [key, accountId]);
  return rows;
}
