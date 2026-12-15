import { useEffect, useReducer, useRef, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { ImportPanel } from './ImportPanel';
import { type Drilldown, LabView } from './LabView';
import { MatchesView } from './MatchesView';
import { MetaView } from './MetaView';
import { currentView, initialNav, navReducer, PRIMARY_VIEWS, VIEWS, type View } from './navigation';
import { ProfilePanel } from './ProfilePanel';
import { useImport } from './useImport';

type Props = { t: Dictionary };

export function App({ t, onReady }: Props & { onReady?: () => void }) {
  const [nav, dispatch] = useReducer(navReducer, undefined, () => initialNav());
  const view = currentView(nav);
  const { state: importState, importAccount, pause, resume } = useImport();
  // Matchs ouverts depuis une ligne du Lab (F16) ; Alt+← ramène au Lab intact.
  const [drill, setDrill] = useState<Drilldown | null>(null);
  // Lu par le raccourci Ctrl+R sans réabonner l'écouteur clavier à chaque état d'import.
  const sync = useRef(() => {});
  sync.current = () => {
    if (importState.status === 'ready' && importState.activity === null)
      void importAccount(importState.accountId);
  };

  // Premier rendu inséré dans le DOM : la fenêtre native peut s'afficher.
  useEffect(() => {
    onReady?.();
  }, [onReady]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'r') {
        // Ctrl+R synchronise (cahier §3.4) au lieu de recharger la page.
        e.preventDefault();
        sync.current();
      } else if (e.ctrlKey && !e.altKey && !e.shiftKey) {
        const target = PRIMARY_VIEWS[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          dispatch({ type: 'go', view: target });
        }
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        dispatch({ type: 'back' });
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        dispatch({ type: 'forward' });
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

  return (
    <div className="grid h-full grid-cols-[13.5rem_1fr] grid-rows-[1fr_auto]">
      <Sidebar t={t} view={view} onSelect={(v) => dispatch({ type: 'go', view: v })} />
      <main className="overflow-y-auto px-10 py-9" aria-labelledby="view-title">
        {view === 'overview' ? (
          <div className="view-enter max-w-3xl">
            <h1 id="view-title" className="font-display text-4xl font-semibold tracking-[-0.03em]">
              {t.nav.overview}
            </h1>
            <p className="mt-2 text-muted">{t.views.overview}</p>
            {importState.status === 'ready' && <ProfilePanel t={t} state={importState} />}
            <ImportPanel
              t={t}
              state={importState}
              onImport={(id) => void importAccount(id)}
              onPause={() => void pause()}
              onResume={() => void resume()}
            />
          </div>
        ) : view === 'meta' ? (
          <div className="view-enter max-w-4xl">
            <h1 id="view-title" className="font-display text-4xl font-semibold tracking-[-0.03em]">
              {t.nav.meta}
            </h1>
            <p className="mt-2 text-muted">{t.views.meta}</p>
            <MetaView
              t={t}
              importState={importState}
              onDrill={(d) => {
                setDrill(d);
                dispatch({ type: 'go', view: 'matches' });
              }}
            />
          </div>
        ) : view === 'lab' ? (
          <div className="view-enter">
            <h1 id="view-title" className="font-display text-4xl font-semibold tracking-[-0.03em]">
              {t.nav.lab}
            </h1>
            <p className="mt-2 text-muted">{t.views.lab}</p>
            <LabView
              t={t}
              importState={importState}
              onDrill={(d) => {
                setDrill(d);
                dispatch({ type: 'go', view: 'matches' });
              }}
            />
          </div>
        ) : view === 'matches' ? (
          <div className="view-enter">
            <h1 id="view-title" className="font-display text-4xl font-semibold tracking-[-0.03em]">
              {t.nav.matches}
            </h1>
            <p className="mt-2 text-muted">{t.views.matches}</p>
            <MatchesView
              t={t}
              importState={importState}
              drill={drill}
              onClearDrill={() => setDrill(null)}
            />
          </div>
        ) : (
          <ViewPlaceholder key={view} t={t} view={view} />
        )}
      </main>
      <footer className="col-span-2 flex h-7 items-center border-t border-border px-4 text-xs text-muted">
        {importState.status === 'ready' ? importState.accountId : t.status.noProfile}
      </footer>
    </div>
  );
}

function Sidebar({ t, view, onSelect }: Props & { view: View; onSelect: (v: View) => void }) {
  return (
    <nav aria-label={t.nav.label} className="flex flex-col border-r border-border px-3 py-5">
      <p className="mb-7 px-3 font-display text-xl font-semibold tracking-[-0.02em]">{t.appName}</p>
      <ul className="flex flex-1 flex-col gap-0.5">
        {VIEWS.map((v) => {
          const shortcut = (PRIMARY_VIEWS as readonly View[]).indexOf(v) + 1;
          const active = v === view;
          return (
            <li key={v} className={v === 'settings' ? 'mt-auto' : undefined}>
              <button
                type="button"
                onClick={() => onSelect(v)}
                aria-current={active ? 'page' : undefined}
                aria-keyshortcuts={shortcut > 0 ? `Control+${shortcut}` : undefined}
                className={`flex w-full items-center justify-between rounded px-3 py-2 text-left transition-colors duration-150 ${
                  active
                    ? 'bg-surface text-ivory'
                    : 'text-muted hover:bg-surface/60 hover:text-ivory'
                }`}
              >
                <span>{t.nav[v]}</span>
                {shortcut > 0 && (
                  <span className="text-xs text-muted" aria-hidden="true">
                    Ctrl {shortcut}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function ViewPlaceholder({ t, view }: Props & { view: View }) {
  return (
    <div className="view-enter max-w-3xl">
      <h1 id="view-title" className="font-display text-4xl font-semibold tracking-[-0.03em]">
        {t.nav[view]}
      </h1>
      <p className="mt-2 text-muted">{t.views[view]}</p>
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    </div>
  );
}
