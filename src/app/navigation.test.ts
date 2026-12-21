import { describe, expect, it } from 'vitest';
import {
  currentPlace,
  initialNav,
  type NavState,
  navReducer,
  type Place,
  PRIMARY_VIEWS,
  shortcutOf,
  viewOfShortcut,
} from './navigation';

const go = (s: NavState, place: Place) => navReducer(s, { type: 'go', place });
const viewOf = (s: NavState) => currentPlace(s).view;

describe('navReducer', () => {
  it('démarre sur la vue demandée', () => {
    expect(viewOf(initialNav())).toBe('overview');
    expect(viewOf(initialNav('lab'))).toBe('lab');
  });

  it('ignore une navigation vers la vue courante (pas de doublon dans l’historique)', () => {
    const s = initialNav();
    expect(go(s, { view: 'overview' })).toBe(s);
  });

  it('rouvre la vue courante si un paramètre est donné', () => {
    const s = go(go(initialNav(), { view: 'hero', hero: 13 }), { view: 'hero', hero: 6 });
    expect(currentPlace(s).hero).toBe(6);
    expect(currentPlace(navReducer(s, { type: 'back' })).hero).toBe(13);
  });

  it('retient dans le lieu ce qui y a changé, sans nouvelle entrée', () => {
    let s = go(initialNav(), { view: 'matches', drill: { ids: [1, 2], label: 'x' } });
    s = navReducer(s, { type: 'update', patch: { match: 2 } });
    expect(s.stack).toHaveLength(2);
    s = go(s, { view: 'hero', hero: 3 });
    s = navReducer(s, { type: 'back' });
    expect(currentPlace(s)).toEqual({
      view: 'matches',
      drill: { ids: [1, 2], label: 'x' },
      match: 2,
    });
  });

  it('revient en arrière puis en avant', () => {
    let s = go(go(initialNav(), { view: 'meta' }), { view: 'lab' });
    s = navReducer(s, { type: 'back' });
    expect(viewOf(s)).toBe('meta');
    s = navReducer(s, { type: 'forward' });
    expect(viewOf(s)).toBe('lab');
  });

  it('coupe l’historique avant quand on navigue après un retour', () => {
    let s = go(go(initialNav(), { view: 'meta' }), { view: 'lab' });
    s = navReducer(s, { type: 'back' });
    s = go(s, { view: 'matches' });
    expect(s.stack.map((p) => p.view)).toEqual(['overview', 'meta', 'matches']);
    expect(navReducer(s, { type: 'forward' })).toBe(s);
  });

  it('reste stable aux bornes', () => {
    const s = initialNav();
    expect(navReducer(s, { type: 'back' })).toBe(s);
    expect(navReducer(s, { type: 'forward' })).toBe(s);
  });

  it('limite la taille de l’historique', () => {
    let s = initialNav();
    for (let i = 0; i < 200; i++) s = go(s, { view: i % 2 ? 'meta' : 'lab' });
    expect(s.stack.length).toBe(50);
    expect(s.index).toBe(49);
  });

  it('donne un raccourci unique à chaque vue principale', () => {
    const keys = PRIMARY_VIEWS.map((v) => shortcutOf(v));
    expect(new Set(keys).size).toBe(PRIMARY_VIEWS.length);
    expect(PRIMARY_VIEWS.map((v) => viewOfShortcut(shortcutOf(v) ?? ''))).toEqual([
      ...PRIMARY_VIEWS,
    ]);
    expect(shortcutOf('settings')).toBeNull();
    expect(viewOfShortcut('x')).toBeNull();
  });
});
