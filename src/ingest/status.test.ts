import { describe, expect, it } from 'vitest';
import { importStatus } from './status';

const jobs = (pending: number, running = 0) => ({ pending, running, failed: 0, done: 3 });

describe('statut de l’import', () => {
  it('n’affiche « à jour » que si la file est vide', () => {
    expect(importStatus({ error: null, paused: false, activity: null, jobs: jobs(0) })).toEqual({
      kind: 'idle',
    });
    // Le cas du 15/12 : rien en cours, 210 tâches en attente.
    expect(importStatus({ error: null, paused: false, activity: null, jobs: jobs(210) })).toEqual({
      kind: 'waiting',
      pending: 210,
    });
  });

  it('priorité : erreur, pause, activité', () => {
    const base = { activity: 'detail', jobs: jobs(5, 1) };
    expect(importStatus({ ...base, error: 'x', paused: true })).toEqual({
      kind: 'error',
      error: 'x',
    });
    expect(importStatus({ ...base, error: null, paused: true })).toEqual({
      kind: 'paused',
      pending: 6,
    });
    expect(importStatus({ ...base, error: null, paused: false })).toEqual({
      kind: 'running',
      activity: 'detail',
    });
  });
});
