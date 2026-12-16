import { describe, expect, it } from 'vitest';
import { offsetsOf, scrollToShow, scrollToShowAt, visibleRange, visibleRows } from './virtual';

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

describe('hauteurs variables', () => {
  // en-tête 36, trois lignes 52, en-tête 36, deux lignes 52
  const offsets = offsetsOf([36, 52, 52, 52, 36, 52, 52]);

  it('positions cumulées', () => {
    expect(offsets).toEqual([0, 36, 88, 140, 192, 228, 280, 332]);
  });

  it('fenêtre visible, marge comprise, bornée', () => {
    expect(visibleRange(offsets, 0, 100, 0)).toEqual({ start: 0, end: 3 });
    expect(visibleRange(offsets, 150, 60, 1)).toEqual({ start: 2, end: 6 });
    expect(visibleRange(offsets, 1e6, 100, 0)).toEqual({ start: 6, end: 7 });
    expect(visibleRange([0], 0, 100, 2)).toEqual({ start: 0, end: 0 });
  });

  it('défilement minimal vers un élément', () => {
    expect(scrollToShowAt(offsets, 1, 100, 100)).toBe(36);
    expect(scrollToShowAt(offsets, 6, 0, 200)).toBe(132);
    expect(scrollToShowAt(offsets, 2, 40, 200)).toBe(40);
  });
});
