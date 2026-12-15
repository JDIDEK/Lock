import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { createTestDriver } from '../db/test-driver';
import { lastBigPatch, loadBigPatches } from './patches';

const NOW = Date.parse('2026-12-15T12:00:00Z');
const BODY = [
  '2026-09-29T20:25:11Z',
  'pas une date',
  '2027-01-10T00:00:00Z',
  '2026-05-22T21:51:02Z',
];

describe('gros patchs', () => {
  it('lit les dates valides, garde le cache hors ligne et prend le dernier déjà sorti', async () => {
    const db = createDb(createTestDriver());
    let calls = 0;
    const online = async () => {
      calls++;
      return new Response(JSON.stringify(BODY), { status: 200 });
    };
    const patches = await loadBigPatches(db, { now: NOW, fetch: online });
    expect(patches).toHaveLength(3);
    expect(lastBigPatch(patches, NOW / 1000)).toBe(Date.parse('2026-09-29T20:25:11Z') / 1000);

    const offline = async (): Promise<Response> => {
      throw new TypeError('Load failed');
    };
    const later = NOW + 2 * 86_400_000; // cache périmé, réseau coupé
    expect(await loadBigPatches(db, { now: later, fetch: offline })).toEqual(patches);
    expect(calls).toBe(1);
  });

  it('aucun patch connu : null, pas de date inventée', () => {
    expect(lastBigPatch([], NOW / 1000)).toBeNull();
  });
});
