import { describe, expect, it } from 'vitest';
import { currentView, initialNav, type NavState, navReducer } from './navigation';

const go = (s: NavState, view: Parameters<typeof navReducer>[1] & { type: 'go' }) =>
  navReducer(s, view);

describe('navReducer', () => {
  it('démarre sur la vue demandée', () => {
    expect(currentView(initialNav())).toBe('overview');
    expect(currentView(initialNav('lab'))).toBe('lab');
  });

  it('ignore une navigation vers la vue courante (pas de doublon dans l’historique)', () => {
    const s = initialNav();
    expect(navReducer(s, { type: 'go', view: 'overview' })).toBe(s);
  });

  it('revient en arrière puis en avant', () => {
    let s = go(initialNav(), { type: 'go', view: 'meta' });
    s = go(s, { type: 'go', view: 'lab' });
    s = navReducer(s, { type: 'back' });
    expect(currentView(s)).toBe('meta');
    s = navReducer(s, { type: 'forward' });
    expect(currentView(s)).toBe('lab');
  });

  it('coupe l’historique avant quand on navigue après un retour', () => {
    let s = go(initialNav(), { type: 'go', view: 'meta' });
    s = go(s, { type: 'go', view: 'lab' });
    s = navReducer(s, { type: 'back' });
    s = go(s, { type: 'go', view: 'matches' });
    expect(s.stack).toEqual(['overview', 'meta', 'matches']);
    expect(navReducer(s, { type: 'forward' })).toBe(s);
  });

  it('reste stable aux bornes', () => {
    const s = initialNav();
    expect(navReducer(s, { type: 'back' })).toBe(s);
    expect(navReducer(s, { type: 'forward' })).toBe(s);
  });

  it('limite la taille de l’historique', () => {
    let s = initialNav();
    for (let i = 0; i < 200; i++) {
      s = go(s, { type: 'go', view: i % 2 ? 'meta' : 'lab' });
    }
    expect(s.stack.length).toBe(50);
    expect(s.index).toBe(49);
  });
});
