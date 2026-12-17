/**
 * Navigation de l'application : une pile d'historique typée, sans routeur
 * (ADR 0002). Alt+← et Alt+→ parcourent la pile comme un navigateur.
 */

export const VIEWS = [
  'overview',
  'benchmarks',
  'meta',
  'lab',
  'matches',
  'hero',
  'settings',
] as const;
export type View = (typeof VIEWS)[number];

/** Vues principales, accessibles par Ctrl+1 à Ctrl+5. */
export const PRIMARY_VIEWS = [
  'overview',
  'benchmarks',
  'meta',
  'lab',
  'matches',
] as const satisfies readonly View[];

export type NavState = { readonly stack: readonly View[]; readonly index: number };

export type NavAction = { type: 'go'; view: View } | { type: 'back' } | { type: 'forward' };

const MAX_HISTORY = 50;

export const initialNav = (view: View = 'overview'): NavState => ({ stack: [view], index: 0 });

export function currentView(state: NavState): View {
  return state.stack[state.index] ?? 'overview';
}

export function navReducer(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case 'go': {
      if (currentView(state) === action.view) return state;
      const stack = [...state.stack.slice(0, state.index + 1), action.view].slice(-MAX_HISTORY);
      return { stack, index: stack.length - 1 };
    }
    case 'back':
      return state.index > 0 ? { ...state, index: state.index - 1 } : state;
    case 'forward':
      return state.index < state.stack.length - 1 ? { ...state, index: state.index + 1 } : state;
  }
}
