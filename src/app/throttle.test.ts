import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { throttleLatest } from './throttle';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('rafraîchit régulièrement pendant une suite continue de changements', () => {
  const seen: number[] = [];
  const throttle = throttleLatest<number>((v) => seen.push(v), 5000);
  // Un import qui avance chaque seconde pendant 20 s.
  for (let s = 1; s <= 20; s++) {
    throttle.push(s, false);
    vi.advanceTimersByTime(1000);
  }
  expect(seen).toEqual([5, 10, 15, 20]);
});

it('applique tout de suite un changement urgent, une seule fois', () => {
  const seen: string[] = [];
  const throttle = throttleLatest<string>((v) => seen.push(v), 5000);
  throttle.push('import', false);
  throttle.push('fini', true);
  vi.advanceTimersByTime(0);
  expect(seen).toEqual(['fini']);
  vi.advanceTimersByTime(10_000);
  expect(seen).toEqual(['fini']);
});
