/**
 * Navigation de l'application : une pile d'historique typée, sans routeur
 * (ADR 0002). Alt+← et Alt+→ parcourent la pile comme un navigateur. Chaque lieu
 * garde ses paramètres (héros, matchs filtrés, match ouvert) : revenir en arrière
 * rend exactement l'écran quitté.
 */
import type { Metric } from '../benchmarks/metrics';
import type { LabWork } from '../lab/draft';
import type { MatchFilters } from '../matches/data';
import type { Relation } from '../meta/cells';
import type { MetaSort } from '../meta/present';

/** « Suivre » : où j'en suis. « Comprendre » : pourquoi, héros par héros. */
export const FOLLOW_VIEWS = ['overview', 'coach', 'progress', 'sessions', 'matches'] as const;
export const UNDERSTAND_VIEWS = ['hero', 'benchmarks', 'meta', 'items', 'lab'] as const;

/** Vues principales, dans l'ordre de la barre latérale : Ctrl+1 à Ctrl+9, puis Ctrl+0. */
export const PRIMARY_VIEWS = [...FOLLOW_VIEWS, ...UNDERSTAND_VIEWS] as const;
export const VIEWS = [...PRIMARY_VIEWS, 'settings'] as const;
export type View = (typeof VIEWS)[number];

/** Touche du raccourci d'une vue : « 1 »… « 9 », « 0 » pour la dixième. */
export function shortcutOf(view: View): string | null {
  const i = (PRIMARY_VIEWS as readonly View[]).indexOf(view);
  return i < 0 ? null : String((i + 1) % 10);
}
export function viewOfShortcut(key: string): View | null {
  return PRIMARY_VIEWS.find((v) => shortcutOf(v) === key) ?? null;
}

/** Matchs précis à montrer dans la vue Matchs, et la question dont ils viennent. */
export interface Drilldown {
  ids: number[];
  label: string;
}

/** Un lieu de l'application : une vue et ce qu'elle montre. */
export interface Place {
  view: View;
  hero?: number | null;
  metric?: Metric;
  relation?: Relation;
  /** Palier et tri de la vue Meta. */
  tier?: number | null;
  sort?: MetaSort;
  drill?: Drilldown | undefined;
  /** Match ouvert dans le tiroir. */
  match?: number | null;
  /** Filtres de la vue Matchs. */
  filters?: MatchFilters;
  /** Question ouverte dans le Lab ; absente : le catalogue. */
  lab?: LabWork | undefined;
}

export type NavState = { readonly stack: readonly Place[]; readonly index: number };

export type NavAction =
  | { type: 'go'; place: Place }
  /** Le même lieu, avec d'autres paramètres : pas de nouvelle entrée. */
  | { type: 'update'; patch: Omit<Partial<Place>, 'view'> }
  | { type: 'back' }
  | { type: 'forward' };

const MAX_HISTORY = 50;

export const initialNav = (view: View = 'overview'): NavState => ({ stack: [{ view }], index: 0 });

export const currentPlace = (state: NavState): Place =>
  state.stack[state.index] ?? { view: 'overview' };

export function navReducer(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case 'go': {
      // Rouvrir la vue courante sans rien préciser ne change rien.
      const bare = Object.keys(action.place).length === 1;
      if (bare && currentPlace(state).view === action.place.view) return state;
      const stack = [...state.stack.slice(0, state.index + 1), action.place].slice(-MAX_HISTORY);
      return { stack, index: stack.length - 1 };
    }
    case 'update':
      return {
        ...state,
        stack: state.stack.map((p, i) => (i === state.index ? { ...p, ...action.patch } : p)),
      };
    case 'back':
      return state.index > 0 ? { ...state, index: state.index - 1 } : state;
    case 'forward':
      return state.index < state.stack.length - 1 ? { ...state, index: state.index + 1 } : state;
  }
}
