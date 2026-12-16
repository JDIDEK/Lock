// État de l'import pour l'interface : compte suivi, couverture et activité.
// La base est lue depuis le fil principal ; l'import tourne dans le worker.
import { isTauri } from '@tauri-apps/api/core';
import { asc } from 'drizzle-orm';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createDb, type Db, tauriDriver } from '../db/client';
import { account } from '../db/schema';
import { type Coverage, getCoverage } from '../ingest/coverage';
import { type ImportEvent, type Importer, startImporter } from '../ingest/importer';

export type ImportState =
  | { status: 'unavailable' } // hors de l'application de bureau
  | { status: 'loading' }
  | { status: 'no-account' }
  | {
      status: 'ready';
      accountId: number;
      coverage: Coverage;
      activity: string | null;
      error: string | null;
      /** Pause demandée pour cette session (docs/05-fin-mvp.md §1). */
      paused: boolean;
    };

let shared: Promise<{ db: Db; importer: Importer }> | null = null;

/** Une seule base et un seul worker pour toute l'application. */
function connect() {
  shared ??= (async () => {
    const driver = await tauriDriver();
    return { db: createDb(driver), importer: await startImporter(driver) };
  })();
  return shared;
}

/** Base partagée de l'application, pour les vues d'analyse. */
export async function appDb(): Promise<Db> {
  return (await connect()).db;
}

/** Compte suivi : le premier ajouté (un seul profil pour l'instant). */
async function trackedAccount(): Promise<number | null> {
  const { db } = await connect();
  const first = await db.select().from(account).orderBy(asc(account.addedAt)).limit(1).get();
  return first?.accountId ?? null;
}

/** Tâche en cours à afficher ; `undefined` = inchangée. */
function activityOf(event: ImportEvent): string | null | undefined {
  if (event.type === 'job_started') return event.job.kind;
  if (
    event.type === 'idle' ||
    event.type === 'crashed' ||
    event.type === 'paused' ||
    event.type === 'forgotten'
  )
    return null;
  return undefined;
}

export function useImport() {
  const [state, setState] = useState<ImportState>(() =>
    isTauri() ? { status: 'loading' } : { status: 'unavailable' },
  );
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestActivity = useRef<string | null>(null);
  const paused = useRef(false);

  const refresh = useCallback(async (activity?: string | null, error?: string | null) => {
    const { db } = await connect();
    const accountId = await trackedAccount();
    if (accountId === null) {
      setState({ status: 'no-account' });
      return;
    }
    const coverage = await getCoverage(db, accountId);
    setState((prev) => ({
      status: 'ready',
      accountId,
      coverage,
      activity: activity !== undefined ? activity : prev.status === 'ready' ? prev.activity : null,
      error: error !== undefined ? error : prev.status === 'ready' ? prev.error : null,
      paused: paused.current,
    }));
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let unsubscribe: (() => void) | undefined;
    void connect().then(({ importer }) => {
      unsubscribe = importer.onEvent((event) => {
        // La tâche en cours est suivie à chaque événement : un `job_started` reçu
        // pendant l'attente du minuteur ne doit pas être perdu.
        const activity = activityOf(event);
        if (activity !== undefined) latestActivity.current = activity;
        const error = event.type === 'crashed' ? event.error : undefined;
        // Au plus une relecture de la couverture toutes les 500 ms pendant l'import.
        if (event.type === 'paused') paused.current = true;
        if (event.type === 'forgotten') paused.current = false;
        if (
          event.type === 'idle' ||
          event.type === 'crashed' ||
          event.type === 'paused' ||
          event.type === 'forgotten'
        ) {
          void refresh(null, error);
        } else if (!refreshTimer.current) {
          refreshTimer.current = setTimeout(() => {
            refreshTimer.current = null;
            void refresh(latestActivity.current);
          }, 500);
        }
      });
      void refresh();
      // Au lancement : reprise de la file et synchro incrémentale du compte suivi (F04, F07).
      void trackedAccount().then((accountId) => {
        if (accountId !== null) importer.importAccount(accountId);
      });
    });
    return () => unsubscribe?.();
  }, [refresh]);

  const importAccount = useCallback(
    async (accountId: number) => {
      const { importer } = await connect();
      paused.current = false;
      importer.importAccount(accountId);
      setState((prev) =>
        prev.status === 'ready'
          ? { ...prev, activity: 'history', paused: false, error: null }
          : { status: 'loading' },
      );
      setTimeout(() => void refresh('history'), 300);
    },
    [refresh],
  );

  /** Pause après la tâche en cours ; l'état passe à « en pause » quand le worker confirme. */
  const pause = useCallback(async () => {
    (await connect()).importer.stop();
  }, []);

  const resume = useCallback(async () => {
    paused.current = false;
    (await connect()).importer.resume();
    void refresh();
  }, [refresh]);

  /** Supprime le profil suivi et ses données ; l'accueil revient une fois fait. */
  const forget = useCallback(async (accountId: number) => {
    (await connect()).importer.forget(accountId);
  }, []);

  return { state, importAccount, pause, resume, forget };
}
