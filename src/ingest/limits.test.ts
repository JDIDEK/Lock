import { describe, expect, it } from 'vitest';
import { CostBudget, decideRetry, MAX_ATTEMPTS, SlidingWindow } from './limits';

describe('fenêtre glissante', () => {
  it('autorise `limit` événements puis fait attendre la sortie du plus ancien', () => {
    const w = new SlidingWindow(3, 10_000);
    for (const t of [0, 100, 200]) {
      expect(w.waitMs(t)).toBe(0);
      w.record(t);
    }
    expect(w.waitMs(300)).toBe(9_700);
    expect(w.waitMs(10_000)).toBe(0);
  });
});

describe('budget du quota', () => {
  it('fait attendre quand la dépense dépasserait le plafond', () => {
    const b = new CostBudget(100, 60_000);
    b.record(0, 60);
    b.record(10_000, 30);
    expect(b.waitMs(20_000, 10)).toBe(0);
    // 90 + 20 > 100 : il faut que les 60 du premier enregistrement sortent.
    expect(b.waitMs(20_000, 20)).toBe(40_000);
    expect(b.waitMs(60_000, 20)).toBe(0);
  });

  it('ne bloque jamais pour toujours une requête plus chère que le budget', () => {
    const b = new CostBudget(100, 60_000);
    expect(b.waitMs(0, 500)).toBe(0);
    b.record(0, 500);
    expect(b.waitMs(1_000, 500)).toBe(59_000);
  });
});

describe('politique de reprise', () => {
  const base = { retryAfterS: null, attempts: 1, shrinkable: false, random: 0.5 };

  it('respecte Retry-After sur 429 et 503', () => {
    expect(decideRetry({ ...base, kind: 'rate_limited', retryAfterS: 2 })).toEqual({
      action: 'retry',
      delayMs: 2_250,
    });
    expect(decideRetry({ ...base, kind: 'unavailable' })).toEqual({
      action: 'retry',
      delayMs: 1_250,
    });
  });

  it('reprend en exponentiel sur les autres 5xx, puis abandonne', () => {
    const delays = [1, 2, 3, 4].map((attempts) => {
      const d = decideRetry({ ...base, kind: 'server', attempts });
      return d.action === 'retry' ? d.delayMs : null;
    });
    expect(delays).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(decideRetry({ ...base, kind: 'server', attempts: MAX_ATTEMPTS }).action).toBe('fail');
  });

  it('ne relance jamais un 504 à l’identique', () => {
    expect(decideRetry({ ...base, kind: 'too_heavy', shrinkable: true })).toEqual({
      action: 'shrink',
    });
    expect(decideRetry({ ...base, kind: 'too_heavy' }).action).toBe('fail');
  });

  it('échec réseau sur une tranche réductible : réduite (504 sans CORS dans la webview)', () => {
    expect(decideRetry({ ...base, kind: 'network', shrinkable: true })).toEqual({
      action: 'shrink',
    });
    expect(decideRetry({ ...base, kind: 'network' }).action).toBe('retry');
    expect(decideRetry({ ...base, kind: 'network', attempts: 5 }).action).toBe('fail');
  });

  it('abandonne tout de suite sur un 4xx', () => {
    expect(decideRetry({ ...base, kind: 'client' }).action).toBe('fail');
  });
});
