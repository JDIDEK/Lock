import { describe, expect, it } from 'vitest';
import { contrast, legibleColor } from './tierColor';

describe('couleur de palier lisible', () => {
  it('garde une couleur déjà assez contrastée', () => {
    expect(legibleColor('#5ce9a9', '#141518')).toBe('#5ce9a9');
  });

  it('éclaircit une couleur sombre jusqu’à 3:1, pas au-delà du nécessaire', () => {
    const c = legibleColor('#6a3e1e', '#141518');
    expect(contrast(c, '#141518')).toBeGreaterThanOrEqual(3);
    expect(contrast(c, '#141518')).toBeLessThan(3.2);
  });

  it('contraste de référence : blanc sur noir = 21', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
  });
});
