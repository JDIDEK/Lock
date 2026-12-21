// Coque de l'application : navigation, raccourcis, compte, puis la vue demandée.
import {
  Component,
  type ComponentType,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type { Locale } from '../i18n';
import type { Dictionary } from '../i18n/fr';
import { AppProvider, type Openers, useApp } from './AppContext';
import { CommandPalette } from './CommandPalette';
import {
  currentPlace,
  initialNav,
  navReducer,
  type Place,
  type View,
  viewOfShortcut,
} from './navigation';
import { AddAccountDialog, Onboarding } from './Onboarding';
import { OverviewView } from './OverviewView';
import { type AccountActions, Sidebar } from './Sidebar';
import { PageHeader } from './ui/Page';
import { Notice } from './ui/States';
import { useImport } from './useImport';
import { type Updates, useUpdate } from './useUpdate';

export interface ViewProps {
  place: Place;
}

// La Vue d'ensemble est dans le paquet de démarrage ; les autres suivent dès que
// la fenêtre est au repos, avant le premier clic en pratique.
const loaders = {
  coach: () => import('./CoachView'),
  progress: () => import('./ProgressView'),
  sessions: () => import('./SessionsView'),
  matches: () => import('./MatchesView'),
  hero: () => import('./HeroView'),
  benchmarks: () => import('./BenchmarksView'),
  meta: () => import('./MetaView'),
  items: () => import('./ItemsView'),
  lab: () => import('./LabView'),
};
const VIEWS: Record<keyof typeof loaders, ComponentType<ViewProps>> = {
  coach: lazy(loaders.coach),
  progress: lazy(loaders.progress),
  sessions: lazy(loaders.sessions),
  matches: lazy(loaders.matches),
  hero: lazy(loaders.hero),
  benchmarks: lazy(loaders.benchmarks),
  meta: lazy(loaders.meta),
  items: lazy(loaders.items),
  lab: lazy(loaders.lab),
};
const SettingsView = lazy(() => import('./SettingsView'));

const preload = () => {
  for (const load of Object.values(loaders)) void load();
};

export function App({
  t,
  onReady,
  locale = 'fr',
  onLocale = () => {},
}: {
  t: Dictionary;
  onReady?: () => void;
  locale?: Locale;
  onLocale?: (l: Locale) => void;
}) {
  const [nav, dispatch] = useReducer(navReducer, undefined, () => initialNav());
  const place = currentPlace(nav);
  const imports = useImport();
  const updates = useUpdate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const { state } = imports;

  // Lu par Ctrl+R sans réabonner l'écouteur clavier à chaque état d'import.
  const sync = useRef(() => {});
  sync.current = () => {
    if (state.status === 'ready' && !state.isDemo && state.activity === null)
      void imports.importAccount(state.accountId);
  };

  // Premier rendu inséré dans le DOM : la fenêtre native peut s'afficher.
  useEffect(() => {
    onReady?.();
    const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 500));
    idle(preload);
  }, [onReady]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.shiftKey) {
        const key = e.key.toLowerCase();
        const target = viewOfShortcut(key);
        if (key === 'k') setPaletteOpen((v) => !v);
        // Ctrl+R synchronise (cahier §3.4) au lieu de recharger la page.
        else if (key === 'r') sync.current();
        else if (target) dispatch({ type: 'go', place: { view: target } });
        else return;
        e.preventDefault();
      } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        dispatch({ type: e.key === 'ArrowLeft' ? 'back' : 'forward' });
      }
    };
    // Boutons « précédent » et « suivant » de la souris.
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) dispatch({ type: 'back' });
      if (e.button === 4) dispatch({ type: 'forward' });
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  }, []);

  const canGoBack = nav.index > 0;
  const open = useMemo<Openers>(() => {
    const go = (p: Place) => dispatch({ type: 'go', place: p });
    return {
      view: (view) => go({ view }),
      match: (match) => go({ view: 'matches', match }),
      matches: (drill) => go({ view: 'matches', drill }),
      hero: (hero) => go({ view: 'hero', hero }),
      benchmarks: (hero = null, metric) =>
        go({ view: 'benchmarks', hero, ...(metric ? { metric } : {}) }),
      meta: (hero = null, relation) =>
        go({ view: 'meta', hero, ...(relation ? { relation } : {}) }),
      items: (hero = null) => go({ view: 'items', hero }),
      lab: (work) => go({ view: 'lab', lab: work }),
      update: (patch) => dispatch({ type: 'update', patch }),
      back: canGoBack ? () => dispatch({ type: 'back' }) : null,
    };
  }, [canGoBack]);

  const actions: AccountActions = {
    sync: () => sync.current(),
    pause: () => void imports.pause(),
    resume: () => void imports.resume(),
    select: (id) => void imports.selectAccount(id),
    add: () => setAddOpen(true),
    exitDemo: () => {
      if (state.status === 'ready') void imports.forget(state.accountId);
      open.view('overview');
    },
  };

  return (
    <AppProvider t={t} locale={locale} state={state} open={open}>
      <div className="grid h-full grid-cols-[13.25rem_minmax(0,1fr)]">
        <Sidebar
          view={place.view}
          updates={updates}
          actions={actions}
          onPalette={() => setPaletteOpen(true)}
        />
        <main
          // Chaque lieu repart du haut ; revenir en arrière retrouve ses paramètres.
          key={nav.index}
          className="relative min-w-0 overflow-y-auto"
          aria-labelledby="view-title"
        >
          <Boundary t={t}>
            <Suspense fallback={null}>
              <Screen
                place={place}
                updates={updates}
                actions={actions}
                onLocale={onLocale}
                onImport={(id) => void imports.importAccount(id)}
                onDemo={() => void imports.startDemo()}
                onForget={(id) => {
                  void imports.forget(id);
                  open.view('overview');
                }}
              />
            </Suspense>
          </Boundary>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={actions}
        onToggleLocale={() => onLocale(locale === 'fr' ? 'en' : 'fr')}
      />
      <AddAccountDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        t={t}
        onImport={(id) => {
          void imports.importAccount(id);
          open.view('overview');
        }}
      />
    </AppProvider>
  );
}

function Screen({
  place,
  updates,
  actions,
  onLocale,
  onImport,
  onDemo,
  onForget,
}: {
  place: Place;
  updates: Updates;
  actions: AccountActions;
  onLocale: (l: Locale) => void;
  onImport: (accountId: number) => void;
  onDemo: () => void;
  onForget: (accountId: number) => void;
}) {
  const { t, state, account, open } = useApp();
  const { view } = place;
  const frame =
    'view-enter mx-auto max-w-[1360px] px-10 pt-8 pb-14 has-[[data-fill]]:pb-0 has-[[data-split]]:max-w-none has-[[data-split]]:p-0';
  if (view === 'settings')
    return (
      <div className={frame}>
        <SettingsView updates={updates} actions={actions} onLocale={onLocale} onForget={onForget} />
      </div>
    );
  if (view === 'overview') {
    if (account) return <OverviewView />;
    return state.status === 'loading' ? (
      <h1 id="view-title" className="sr-only">
        {t.nav.overview}
      </h1>
    ) : (
      <div className={frame}>
        <Onboarding t={t} state={state} onImport={onImport} onDemo={onDemo} />
      </div>
    );
  }
  if (!account)
    return (
      <div className={frame}>
        <PageHeader title={t.nav[view]} subtitle={t.views[view]} />
        {state.status !== 'loading' && (
          <Notice
            title={t.states.noProfileTitle}
            action={{ label: t.states.goImport, onClick: () => open.view('overview') }}
          >
            {t.states.noProfileBody}
          </Notice>
        )}
      </div>
    );
  const Current = VIEWS[view as Exclude<View, 'overview' | 'settings'>];
  return (
    <div className={frame}>
      <Current key={account.accountId} place={place} />
    </div>
  );
}

/** Une erreur d'affichage reste dans sa vue : la navigation marche toujours. */
class Boundary extends Component<{ t: Dictionary; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.error('affichage :', error);
  }
  override render() {
    const { t, children } = this.props;
    if (!this.state.failed) return children;
    return (
      <div role="alert" className="px-10 pt-8">
        <h1 id="view-title" className="sr-only">
          {t.states.failedTitle}
        </h1>
        <Notice
          title={t.states.failedTitle}
          action={{ label: t.states.retry, onClick: () => this.setState({ failed: false }) }}
        >
          {t.states.failedBody}
        </Notice>
      </div>
    );
  }
}
