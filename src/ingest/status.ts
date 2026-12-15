// Statut de l'import affiché en permanence (docs/05-fin-mvp.md §1) : « à jour »
// seulement si la file est vide, jamais par défaut.
import type { Coverage } from './coverage';

export type ImportStatus =
  | { kind: 'error'; error: string }
  | { kind: 'paused'; pending: number }
  | { kind: 'running'; activity: string }
  | { kind: 'waiting'; pending: number }
  | { kind: 'idle' };

export function importStatus(input: {
  error: string | null;
  paused: boolean;
  activity: string | null;
  jobs: Coverage['jobs'];
}): ImportStatus {
  const pending = input.jobs.pending + input.jobs.running;
  if (input.error) return { kind: 'error', error: input.error };
  if (input.paused) return { kind: 'paused', pending };
  if (input.activity) return { kind: 'running', activity: input.activity };
  // Rien en cours mais des tâches restent : reprise programmée (quota, erreur temporaire).
  if (pending > 0) return { kind: 'waiting', pending };
  return { kind: 'idle' };
}
