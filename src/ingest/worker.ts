// Worker d'import : téléchargement, validation et normalisation hors du fil
// principal, pour que l'interface garde ses 60 images par seconde.
import { createDb } from '../db/client';
import { createRemoteDriver } from '../db/remote-driver';
import { forgetAccount } from './forget';
import { ImportRunner } from './runner';
import { ensureAccount } from './store';

export type WorkerCommand =
  | { type: 'import'; accountId: number }
  | { type: 'resume' }
  | { type: 'stop' }
  | { type: 'forget'; accountId: number };

const scope = self as unknown as {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
};

const db = createDb(createRemoteDriver(scope));
const runner = new ImportRunner({
  db,
  onEvent: (event) => scope.postMessage({ channel: 'import', event }),
});

let controller: AbortController | null = null;
let running: Promise<void> | null = null;

async function runLoop(): Promise<void> {
  // Une pause demandée mais pas encore effective : on attend la fin de la tâche en cours.
  if (running && controller?.signal.aborted) await running;
  if (running) return;
  const current = new AbortController();
  controller = current;
  running = runner
    .run(current.signal)
    .then(() => {
      if (current.signal.aborted)
        scope.postMessage({ channel: 'import', event: { type: 'paused' } });
    })
    .catch((error: unknown) => {
      scope.postMessage({ channel: 'import', event: { type: 'crashed', error: String(error) } });
    })
    .finally(() => {
      running = null;
    });
}

scope.addEventListener('message', async (event) => {
  const command = event.data as WorkerCommand | { channel?: string };
  if (!('type' in command)) return;
  if (command.type === 'import') {
    await ensureAccount(db, {
      accountId: command.accountId,
      addedAt: Math.floor(Date.now() / 1000),
    });
    await runner.startImport(command.accountId);
    await runLoop();
  } else if (command.type === 'resume') {
    await runLoop();
  } else if (command.type === 'stop') {
    controller?.abort();
  } else if (command.type === 'forget') {
    // Arrêt après la tâche en cours, puis effacement : aucune écriture ne suit.
    controller?.abort();
    if (running) await running;
    await forgetAccount(db, command.accountId);
    scope.postMessage({ channel: 'import', event: { type: 'forgotten' } });
  }
});
