// État de l'import pour l'interface : multi-profils, compte actif, couverture,
// activité du worker et mode démo (cahier §3.3, §5.1).
import { isTauri } from '@tauri-apps/api/core';
import { asc } from 'drizzle-orm';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isDemoScope, setDemoScope } from '../api/scope';
import { createDb, type Db, tauriDriver } from '../db/client';
import { account } from '../db/schema';
import { DEMO_ACCOUNT_ID } from '../demo/account';
import { type Coverage, getCoverage } from '../ingest/coverage';
import { type ImportEvent, type Importer, startImporter } from '../ingest/importer';
import { resetAssetCaches } from './useAssets';

export interface AccountSummary {
  accountId: number;
  personaName: string | null;
  avatarUrl: string | null;
  addedAt: number;
  isDemo: boolean;
}

export type ImportState =
  | { status: 'unavailable' } // hors de l'application de bureau
  | { status: 'loading' }
  | { status: 'no-account' }
  /** La base locale n'a pas répondu : rien à afficher, et rien n'est perdu. */
  | { status: 'failed' }
  | {
      status: 'ready';
      accountId: number;
      isDemo: boolean;
      accounts: AccountSummary[];
      coverage: Coverage;
      activity: string | null;
      error: string | null;
      /** Pause demandée pour cette session (docs/05-fin-mvp.md §1). */
      paused: boolean;
    };

const ACTIVE_KEY = 'lockiq:active-account';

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

function readStoredAccount(): number | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    const n = raw ? Number(raw) : Number.NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeStoredAccount(id: number | null): void {
  try {
    if (id === null) localStorage.removeItem(ACTIVE_KEY);
    else localStorage.setItem(ACTIVE_KEY, String(id));
  } catch {
    // Stockage local indisponible
  }
}

async function listAccounts(): Promise<AccountSummary[]> {
  const { db } = await connect();
  const rows = await db.select().from(account).orderBy(asc(account.addedAt)).all();
  return rows.map((r) => ({
    accountId: r.accountId,
    personaName: r.personaName,
    avatarUrl: r.avatarUrl,
    addedAt: r.addedAt,
    isDemo: r.accountId === DEMO_ACCOUNT_ID,
  }));
}

/** Résout le compte actif : celui mémorisé s'il existe encore, sinon le premier compte réel. */
async function resolveAccount(preferred?: number | null): Promise<{
  active: number | null;
  accounts: AccountSummary[];
}> {
  const accounts = await listAccounts();
  if (accounts.length === 0) return { active: null, accounts };
  const target = preferred ?? readStoredAccount();
  if (target !== null && accounts.some((a) => a.accountId === target)) {
    return { active: target, accounts };
  }
  const firstReal = accounts.find((a) => !a.isDemo) ?? accounts[0];
  return { active: firstReal?.accountId ?? null, accounts };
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
  const activeRef = useRef<number | null>(readStoredAccount());

  const refresh = useCallback(
    async (activity?: string | null, error?: string | null, preferred?: number | null) => {
      const { db } = await connect();
      const { active, accounts } = await resolveAccount(preferred ?? activeRef.current);
      if (active === null) {
        activeRef.current = null;
        setDemoScope(false);
        writeStoredAccount(null);
        setState({ status: 'no-account' });
        return;
      }
      activeRef.current = active;
      // La démo a ses propres références : les listes partagées sont relues au changement.
      if (isDemoScope() !== (active === DEMO_ACCOUNT_ID)) {
        setDemoScope(active === DEMO_ACCOUNT_ID);
        resetAssetCaches();
      }
      writeStoredAccount(active);
      const coverage = await getCoverage(db, active);
      setState((prev) => ({
        status: 'ready',
        accountId: active,
        isDemo: active === DEMO_ACCOUNT_ID,
        accounts,
        coverage,
        activity:
          activity !== undefined ? activity : prev.status === 'ready' ? prev.activity : null,
        error: error !== undefined ? error : prev.status === 'ready' ? prev.error : null,
        paused: paused.current,
      }));
    },
    [],
  );

  useEffect(() => {
    if (!isTauri()) return;
    let unsubscribe: (() => void) | undefined;
    const failed = (error: unknown) => {
      console.error('base locale', error);
      setState({ status: 'failed' });
    };
    connect().then(({ importer }) => {
      unsubscribe = importer.onEvent((event) => {
        const activity = activityOf(event);
        if (activity !== undefined) latestActivity.current = activity;
        const error = event.type === 'crashed' ? event.error : undefined;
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
      refresh().catch(failed);
      // Au lancement : reprise de la file et synchro incrémentale du compte actif (jamais pour la démo).
      void resolveAccount(activeRef.current).then(({ active }) => {
        if (active !== null && active !== DEMO_ACCOUNT_ID) importer.importAccount(active);
      }, failed);
    }, failed);
    return () => unsubscribe?.();
  }, [refresh]);

  const importAccount = useCallback(
    async (accountId: number) => {
      const { importer } = await connect();
      paused.current = false;
      activeRef.current = accountId;
      writeStoredAccount(accountId);
      importer.importAccount(accountId);
      setState((prev) =>
        prev.status === 'ready'
          ? { ...prev, accountId, isDemo: false, activity: 'history', paused: false, error: null }
          : { status: 'loading' },
      );
      setTimeout(() => void refresh('history', null, accountId), 300);
    },
    [refresh],
  );

  /** Bascule instantanément vers un autre profil déjà importé (cahier §3.3). */
  const selectAccount = useCallback(
    async (accountId: number) => {
      activeRef.current = accountId;
      writeStoredAccount(accountId);
      await refresh(null, null, accountId);
    },
    [refresh],
  );

  /** Démarre le mode démo sur données fictives locales. */
  const startDemo = useCallback(
    async (queries: { hero: string; duration: string }) => {
      const { db } = await connect();
      setState({ status: 'loading' });
      // Chargé seulement ici : le jeu de démonstration n'alourdit pas le démarrage.
      const { seedDemoAccount } = await import('../demo/seed');
      await seedDemoAccount(db, Date.now(), queries);
      resetAssetCaches();
      activeRef.current = DEMO_ACCOUNT_ID;
      writeStoredAccount(DEMO_ACCOUNT_ID);
      await refresh(null, null, DEMO_ACCOUNT_ID);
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

  /** Supprime un profil et ses données ; bascule vers un autre profil ou l'accueil. */
  const forget = useCallback(async (accountId: number) => {
    if (activeRef.current === accountId) {
      activeRef.current = null;
      writeStoredAccount(null);
    }
    if (accountId === DEMO_ACCOUNT_ID) resetAssetCaches();
    (await connect()).importer.forget(accountId);
  }, []);

  return { state, importAccount, selectAccount, startDemo, pause, resume, forget };
}
