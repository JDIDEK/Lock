// Calculs asynchrones partagés entre les vues (docs/13 §4). Une clé = un calcul :
// deux vues qui demandent la même chose n'en lancent qu'un. Chaque état est
// explicite, erreur comprise : une liste vide ne veut jamais dire « a échoué ».
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { ApiError } from '../api/client';

export type Resource<T> =
  | { status: 'loading'; done: number; total: number }
  /** `network` : l'API n'a pas répondu ; sinon le calcul lui-même a échoué. */
  | { status: 'error'; network: boolean; retry: () => void }
  /** `stale` : valeur précédente, affichée pendant le nouveau calcul. */
  | { status: 'ready'; value: T; stale: boolean };

/** `refresh` : relire après une écriture locale, l'ancienne valeur restant affichée. */
export type Live<T> = Resource<T> & { refresh: () => void };

type State =
  | { status: 'loading'; done: number; total: number }
  | { status: 'error'; network: boolean }
  | { status: 'ready'; value: unknown };

interface Entry {
  state: State;
  listeners: Set<() => void>;
}

const LOADING: State = { status: 'loading', done: 0, total: 0 };
/** Résultats gardés sans vue ouverte : revenir en arrière ne recalcule rien. */
const KEEP = 24;
const entries = new Map<string, Entry>();

function entryOf(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { state: LOADING, listeners: new Set() };
    entries.set(key, entry);
  }
  return entry;
}

function publish(key: string, state: State): void {
  const entry = entries.get(key);
  if (!entry) return;
  entry.state = state;
  for (const notify of entry.listeners) notify();
}

function evict(): void {
  const idle = [...entries].filter(([, e]) => !e.listeners.size && e.state.status !== 'loading');
  for (const [key] of idle.slice(0, Math.max(0, idle.length - KEEP))) entries.delete(key);
}

/** Oublie tous les résultats (vidage du cache, changement de démo). */
export function resetResources(): void {
  for (const [key, entry] of entries) if (!entry.listeners.size) entries.delete(key);
}

export type Load<T> = (report: (done: number, total: number) => void) => Promise<T>;

async function run(key: string, load: Load<unknown>): Promise<void> {
  publish(key, LOADING);
  try {
    const value = await load((done, total) => publish(key, { status: 'loading', done, total }));
    publish(key, { status: 'ready', value });
  } catch (error) {
    console.error(key, error);
    publish(key, { status: 'error', network: error instanceof ApiError });
  }
}

/**
 * `key` null : rien à calculer pour l'instant (« chargement »). `scope` : tant qu'il
 * ne change pas, la dernière valeur reste affichée pendant qu'une nouvelle arrive.
 */
export function useResource<T>(key: string | null, scope: string, load: Load<T>): Live<T> {
  const latest = useRef(load);
  latest.current = load;
  const last = useRef<{ scope: string; value: T } | null>(null);

  const subscribe = useCallback(
    (notify: () => void) => {
      if (key === null) return () => {};
      const known = entries.has(key);
      const entry = entryOf(key);
      entry.listeners.add(notify);
      if (!known) void run(key, (report) => latest.current(report));
      return () => {
        entry.listeners.delete(notify);
        evict();
      };
    },
    [key],
  );
  const state = useSyncExternalStore(subscribe, () =>
    key === null ? LOADING : (entries.get(key)?.state ?? LOADING),
  );
  const refresh = useCallback(() => {
    if (key !== null) void run(key, (report) => latest.current(report));
  }, [key]);

  useEffect(() => {
    if (state.status === 'ready') last.current = { scope, value: state.value as T };
  }, [state, scope]);

  // Même identité tant que rien ne change : les vues mémorisent leurs calculs dessus.
  const previous =
    state.status === 'loading' && last.current?.scope === scope ? last.current : null;
  return useMemo<Live<T>>(() => {
    if (state.status === 'ready')
      return { status: 'ready', value: state.value as T, stale: false, refresh };
    if (previous) return { status: 'ready', value: previous.value, stale: true, refresh };
    if (state.status === 'error') return { ...state, retry: refresh, refresh };
    return { ...state, refresh };
  }, [state, previous, refresh]);
}
