import { useEffect, useReducer, useRef, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { importStatus } from '../ingest/status';
import { BenchmarksView } from './BenchmarksView';
import { ImportPanel } from './ImportPanel';
import { type Drilldown, LabView } from './LabView';
import { MatchesView } from './MatchesView';
import { MetaView } from './MetaView';
import { currentView, initialNav, navReducer, PRIMARY_VIEWS, VIEWS, type View } from './navigation';
import { OverviewView } from './OverviewView';
import { type ImportState, useImport } from './useImport';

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
    <div className="grid h-full grid-cols-[13rem_1fr]">
      <Sidebar
        t={t}
        view={view}
        importState={importState}
        onSelect={(v) => dispatch({ type: 'go', view: v })}
      />
      <main className="overflow-y-auto px-8 py-6" aria-labelledby="view-title">
        {view === 'overview' ? (
          <div className="view-enter">
            <PageHeader t={t} view="overview" />
            {importState.status === 'ready' && (
              <OverviewView
                t={t}
                state={importState}
                onOpenLab={() => dispatch({ type: 'go', view: 'lab' })}
              />
            )}
            <ImportPanel
              t={t}
              state={importState}
              onImport={(id) => void importAccount(id)}
              onPause={() => void pause()}
              onResume={() => void resume()}
            />
          </div>
        ) : view === 'benchmarks' ? (
          <div className="view-enter">
            <PageHeader t={t} view="benchmarks" />
            <BenchmarksView t={t} state={importState} />
          </div>
        ) : view === 'meta' ? (
          <div className="view-enter max-w-4xl">
            <PageHeader t={t} view="meta" />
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
            <PageHeader t={t} view="lab" />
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
            <PageHeader t={t} view="matches" />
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
    </div>
  );
}

function Sidebar({
  t,
  view,
  importState,
  onSelect,
}: Props & { view: View; importState: ImportState; onSelect: (v: View) => void }) {
  return (
    <nav
      aria-label={t.nav.label}
      className="flex flex-col border-r border-border bg-surface/40 py-5"
    >
      <p className="mb-6 px-5 text-lg font-semibold tracking-[-0.035em]">{t.appName}</p>
      <ul className="flex flex-1 flex-col">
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
                className={`flex h-9 w-full items-center justify-between px-5 text-left text-[13px] transition-colors duration-150 focus-visible:-outline-offset-2 ${
                  active
                    ? 'bg-raised font-medium text-ivory shadow-[inset_2px_0_0_var(--color-jade)]'
                    : 'text-muted hover:bg-raised/60 hover:text-ivory'
                }`}
              >
                <span>{t.nav[v]}</span>
                {shortcut > 0 && (
                  <span className="text-xs font-normal text-faint" aria-hidden="true">
                    Ctrl {shortcut}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <AccountStatus t={t} state={importState} />
    </nav>
  );
}

/** Compte suivi et état de l'import, visibles depuis toutes les vues. */
function AccountStatus({ t, state }: Props & { state: ImportState }) {
  if (state.status !== 'ready')
    return (
      <p className="mt-4 border-t border-border px-5 pt-4 text-xs text-faint">
        {t.status.noProfile}
      </p>
    );
  const s = importStatus({
    error: state.error,
    paused: state.paused,
    activity: state.activity,
    jobs: state.coverage.jobs,
  });
  const text =
    s.kind === 'running'
      ? t.status.running
      : s.kind === 'idle'
        ? t.import.idle
        : s.kind === 'error'
          ? t.status.error
          : s.kind === 'paused'
            ? t.status.paused
            : t.status.waiting;
  return (
    <div className="mt-4 border-t border-border px-5 pt-4 text-xs">
      <p className="text-faint">{t.status.account}</p>
      <p className="mt-0.5 truncate text-[13px]">{state.accountId}</p>
      <p className="mt-1 flex items-center gap-1.5 text-muted" role="status">
        <span
          aria-hidden="true"
          className={`size-1.5 rounded-full ${
            s.kind === 'error' ? 'bg-rose' : s.kind === 'idle' ? 'bg-jade' : 'bg-copper'
          }`}
        />
        {text}
      </p>
    </div>
  );
}

/** Titre de vue sur une ligne : la hauteur va aux données (docs/06 §4). */
function PageHeader({ t, view }: Props & { view: View }) {
  return (
    <header className="flex items-baseline gap-4">
      <h1 id="view-title" className="text-[22px] font-semibold tracking-[-0.035em]">
        {t.nav[view]}
      </h1>
      <p className="truncate text-[13px] text-muted">{t.views[view]}</p>
    </header>
  );
}

function ViewPlaceholder({ t, view }: Props & { view: View }) {
  return (
    <div className="view-enter max-w-3xl">
      <PageHeader t={t} view={view} />
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    </div>
  );
}
