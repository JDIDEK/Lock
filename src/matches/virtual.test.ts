import { describe, expect, it } from 'vitest';
import { scrollToShow, visibleRows } from './virtual';

describe('visibleRows', () => {
  it('rend les lignes visibles plus la marge, bornées à la liste', () => {
    expect(visibleRows(0, 360, 36, 10_000, 10)).toEqual({ start: 0, end: 21 });
    expect(visibleRows(36_000, 360, 36, 10_000, 10)).toEqual({ start: 990, end: 1021 });
    expect(visibleRows(359_640, 360, 36, 10_000, 10)).toEqual({ start: 9980, end: 10_000 });
  });

  it('liste vide ou défilement hors limites', () => {
    expect(visibleRows(0, 360, 36, 0, 10)).toEqual({ start: 0, end: 0 });
    expect(visibleRows(-50, 360, 36, 5, 10)).toEqual({ start: 0, end: 5 });
    expect(visibleRows(1e9, 360, 36, 5, 10)).toEqual({ start: 0, end: 5 });
  });
});

describe('scrollToShow', () => {
  it('ne bouge que si la ligne sort de la vue', () => {
    expect(scrollToShow(5, 0, 360, 36)).toBe(0);
    expect(scrollToShow(10, 0, 360, 36)).toBe(36);
    expect(scrollToShow(2, 200, 360, 36)).toBe(72);
  });
});
