import { en } from './en';
import { type Dictionary, fr } from './fr';

export type Locale = 'fr' | 'en';

export function detectLocale(languages: readonly string[]): Locale {
  for (const lang of languages) {
    const base = lang.toLowerCase().split('-')[0];
    if (base === 'fr' || base === 'en') return base;
  }
  return 'en';
}

export const dictionaries: Record<Locale, Dictionary> = { fr, en };
