import { describe, expect, it } from 'vitest';
import { detectLocale } from './index';

describe('detectLocale', () => {
  it('prend la première langue prise en charge', () => {
    expect(detectLocale(['de-DE', 'fr-CA', 'en-US'])).toBe('fr');
    expect(detectLocale(['EN-gb'])).toBe('en');
  });

  it('se replie sur l’anglais', () => {
    expect(detectLocale([])).toBe('en');
    expect(detectLocale(['ja-JP'])).toBe('en');
  });
});
