// Côté fil principal : lance le worker d'import et lui prête l'accès à la base.
import { type Driver, tauriDriver } from '../db/client';
import { serveDriver } from '../db/remote-driver';
import type { RunnerEvent } from './runner';
import type { WorkerCommand } from './worker';

export type ImportEvent =
  | RunnerEvent
  | { type: 'crashed'; error: string }
  /** La boucle s'est arrêtée sur demande, après la tâche en cours. */
  | { type: 'paused' }
  /** Profil supprimé, données effacées (docs/09 §8). */
  | { type: 'forgotten' };

export interface Importer {
  importAccount(accountId: number): void;
  /** Reprend la file telle qu'elle est (tâches en attente ou interrompues). */
  resume(): void;
  /** Pause après la tâche en cours ; rien n'est coupé au milieu d'un lot. */
  stop(): void;
  /** Arrête l'import puis efface le profil et ses données. */
  forget(accountId: number): void;
  onEvent(listener: (event: ImportEvent) => void): () => void;
}

export async function startImporter(driver?: Driver): Promise<Importer> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  serveDriver(worker, driver ?? (await tauriDriver()));
  const listeners = new Set<(event: ImportEvent) => void>();
  worker.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { channel?: string; event?: ImportEvent };
    if (data.channel === 'import' && data.event)
      for (const listener of listeners) listener(data.event);
  });
  const send = (command: WorkerCommand) => worker.postMessage(command);
  return {
    importAccount: (accountId) => send({ type: 'import', accountId }),
    resume: () => send({ type: 'resume' }),
    stop: () => send({ type: 'stop' }),
    forget: (accountId) => send({ type: 'forget', accountId }),
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
