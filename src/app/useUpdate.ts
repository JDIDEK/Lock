// Mise à jour proposée (docs/11-mises-a-jour.md) : une vérification par lancement,
// côté Rust ; jamais d'installation sans geste de l'utilisateur.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useCallback, useEffect, useState } from 'react';

export interface UpdateInfo {
  version: string;
  current: string;
  notes: string | null;
}

export type UpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'none' }
  | { status: 'available'; info: UpdateInfo }
  | { status: 'installing'; info: UpdateInfo }
  | { status: 'error'; message: string };

/** Délai après le lancement : l'import et le premier rendu passent d'abord. */
const FIRST_CHECK_MS = 8000;

export function useUpdate() {
  const [state, setState] = useState<UpdateState>({ status: 'idle' });
  const [version, setVersion] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const check = useCallback(async () => {
    if (!isTauri()) return;
    setState({ status: 'checking' });
    try {
      const info = await invoke<UpdateInfo | null>('update_check');
      setState(info ? { status: 'available', info } : { status: 'none' });
    } catch (e) {
      setState({ status: 'error', message: String(e) });
    }
  }, []);

  const install = useCallback(async () => {
    if (state.status !== 'available') return;
    setState({ status: 'installing', info: state.info });
    try {
      await invoke('update_install'); // relance l'application en cas de succès
    } catch (e) {
      setState({ status: 'error', message: String(e) });
    }
  }, [state]);

  useEffect(() => {
    if (!isTauri()) return;
    void invoke<string>('app_version').then(setVersion);
    const timer = setTimeout(() => void check(), FIRST_CHECK_MS);
    return () => clearTimeout(timer);
  }, [check]);

  return { state, version, check, install, dismissed, dismiss: () => setDismissed(true) };
}

export type Updates = ReturnType<typeof useUpdate>;
