import { useEffect, useReducer, useRef, useState } from 'react';
import type { Locale } from '../i18n';
import type { Dictionary } from '../i18n/fr';
import { importStatus } from '../ingest/status';
import { METHOD_VERSION } from '../stats/core';
import { BenchmarksView } from './BenchmarksView';
import { ImportPanel } from './ImportPanel';
import { type Drilldown, LabView } from './LabView';
import { MatchesView } from './MatchesView';
import { MetaView } from './MetaView';
import { currentView, initialNav, navReducer, PRIMARY_VIEWS, VIEWS, type View } from './navigation';
import { OverviewView } from './OverviewView';
import { SettingsView } from './SettingsView';
import { Icon, type IconName } from './ui/Icon';
import { Kbd, ViewHeader } from './ui/Panel';
import { RankBadge } from './ui/RankBadge';
import { useAssets } from './useAssets';
import { type ImportState, useImport } from './useImport';
import { usePlayer } from './usePlayer';
import { type Updates, useUpdate } from './useUpdate';

type Props = { t: Dictionary };

export function App({
  t,
  onReady,
  locale = 'fr',
  onLocale = () => {},
}: Props & { onReady?: () => void; locale?: Locale; onLocale?: (l: Locale) => void }) {
  const [nav, dispatch] = useReducer(navReducer, undefined, () => initialNav());
  const view = currentView(nav);
  const { state: importState, importAccount, pause, resume, forget } = useImport();
  const updates = useUpdate();
  // Matchs ouverts depuis une ligne du Lab (F16) ; Alt+← ramène au Lab intact.
  const [drill, setDrill] = useState<Drilldown | null>(null);
  // Match ouvert depuis la Vue d'ensemble (forme récente).
  const [focusMatch, setFocusMatch] = useState<number | null>(null);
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
    <div className="grid h-full grid-cols-[14.5rem_1fr]">
      <Sidebar
        t={t}
        view={view}
        importState={importState}
        onSelect={(v) => dispatch({ type: 'go', view: v })}
        onSync={() => sync.current()}
        onPause={() => void pause()}
        onResume={() => void resume()}
        updates={updates}
        onOpenSettings={() => dispatch({ type: 'go', view: 'settings' })}
      />
      <main className="overflow-y-auto px-8 py-5" aria-labelledby="view-title">
        <div className="mx-auto max-w-[1440px]">
          {view === 'overview' ? (
            <div className="view-enter">
              {importState.status !== 'no-account' && <PageHeader t={t} view="overview" />}
              {importState.status === 'ready' && (
                <OverviewView
                  t={t}
                  state={importState}
                  onOpenView={(v) => dispatch({ type: 'go', view: v })}
                  onDrill={(d) => {
                    setDrill(d);
                    dispatch({ type: 'go', view: 'matches' });
                  }}
                  onOpenMatch={(id) => {
                    setDrill(null);
                    setFocusMatch(id);
                    dispatch({ type: 'go', view: 'matches' });
                  }}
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
            <div className="view-enter">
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
                focus={focusMatch}
                onFocused={() => setFocusMatch(null)}
              />
            </div>
          ) : (
            <div className="view-enter">
              <PageHeader t={t} view="settings" />
              <SettingsView
                t={t}
                state={importState}
                updates={updates}
                locale={locale}
                onLocale={onLocale}
                onForget={(id) => {
                  void forget(id);
                  dispatch({ type: 'go', view: 'overview' });
                }}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

const ICONS: Record<View, IconName> = {
  overview: 'overview',
  benchmarks: 'benchmarks',
  meta: 'meta',
  lab: 'lab',
  matches: 'matches',
  settings: 'settings',
};

function Sidebar({
  t,
  view,
  importState,
  onSelect,
  onSync,
  onPause,
  onResume,
  updates,
  onOpenSettings,
}: Props & {
  view: View;
  importState: ImportState;
  onSelect: (v: View) => void;
  onSync: () => void;
  onPause: () => void;
  onResume: () => void;
  updates: Updates;
  onOpenSettings: () => void;
}) {
  const item = (v: View) => {
    const shortcut = (PRIMARY_VIEWS as readonly View[]).indexOf(v) + 1;
    const active = v === view;
    return (
      <li key={v}>
        <button
          type="button"
          onClick={() => onSelect(v)}
          aria-current={active ? 'page' : undefined}
          aria-keyshortcuts={shortcut > 0 ? `Control+${shortcut}` : undefined}
          className={`flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] transition-colors duration-150 ${
            active
              ? 'bg-raised font-medium text-ivory shadow-[inset_2px_0_0_var(--color-jade)]'
              : 'text-muted hover:bg-raised/60 hover:text-ivory'
          }`}
        >
          <Icon name={ICONS[v]} />
          <span className="flex-1 truncate whitespace-nowrap">{t.nav[v]}</span>
          {shortcut > 0 && (
            <span aria-hidden="true">
              <Kbd>Ctrl {shortcut}</Kbd>
            </span>
          )}
        </button>
      </li>
    );
  };
  return (
    <nav
      aria-label={t.nav.label}
      className="flex flex-col border-r border-border bg-surface px-3 py-4"
    >
      <div className="mb-6 flex items-center gap-2.5 px-2.5">
        <Monogram />
        <p className="text-[15px] font-semibold tracking-[-0.035em]">{t.appName}</p>
        <span className="kbd ml-auto" title={t.nav.method}>
          {METHOD_VERSION}
        </span>
      </div>
      <p className="field-label px-2.5">{t.nav.analysis}</p>
      <ul className="flex flex-col gap-0.5">{VIEWS.filter((v) => v !== 'settings').map(item)}</ul>
      <p className="field-label mt-auto px-2.5 pt-6">{t.nav.system}</p>
      <ul className="flex flex-col gap-0.5">{item('settings')}</ul>
      <UpdateBanner t={t} updates={updates} onDetails={onOpenSettings} />
      <PlayerCard t={t} state={importState} onSync={onSync} onPause={onPause} onResume={onResume} />
    </nav>
  );
}

/** Nouvelle version disponible : proposée, jamais imposée (docs/11). */
function UpdateBanner({
  t,
  updates,
  onDetails,
}: Props & { updates: Updates; onDetails: () => void }) {
  const { state, dismissed } = updates;
  if (dismissed || (state.status !== 'available' && state.status !== 'installing')) return null;
  const installing = state.status === 'installing';
  return (
    <section
      aria-label={t.update.title}
      className="mt-4 rounded-lg border border-border-strong bg-raised px-3 py-2.5 text-[13px]"
    >
      <p className="font-medium">{t.update.available(state.info.version)}</p>
      <p role="status" className="text-xs text-muted">
        {installing ? t.update.installing : t.update.hint}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        <button
          type="button"
          className="font-medium underline decoration-border-strong underline-offset-4 hover:decoration-ivory disabled:opacity-60"
          disabled={installing}
          onClick={() => void updates.install()}
        >
          {t.update.install}
        </button>
        <button
          type="button"
          className="text-muted hover:text-ivory"
          onClick={onDetails}
          disabled={installing}
        >
          {t.update.details}
        </button>
        <button
          type="button"
          className="text-muted hover:text-ivory"
          onClick={updates.dismiss}
          disabled={installing}
        >
          {t.update.later}
        </button>
      </div>
    </section>
  );
}

/** Monogramme LockIQ : un cadenas réduit à deux formes. */
function Monogram() {
  return (
    <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
      <rect x="2" y="8" width="16" height="10" rx="2.5" fill="var(--color-ivory)" />
      <path d="M6 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="var(--color-ivory)" strokeWidth="2" />
      <rect x="9" y="11.5" width="2" height="3.5" rx="1" fill="var(--color-ink)" />
    </svg>
  );
}

/**
 * Compte suivi et synchronisation, visibles depuis toutes les vues : avatar,
 * nom, rang actuel, état de la file et actions (Ctrl+R, pause).
 */
function PlayerCard({
  t,
  state,
  onSync,
  onPause,
  onResume,
}: Props & {
  state: ImportState;
  onSync: () => void;
  onPause: () => void;
  onResume: () => void;
}) {
  const player = usePlayer(state);
  const assets = useAssets();
  if (state.status !== 'ready')
    return (
      <p className="mt-4 border-t border-border px-2.5 pt-4 text-xs text-muted">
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
  const name = player?.profile?.name || String(state.accountId);
  const badge = player?.rank?.badge ?? null;
  const j = state.coverage.jobs;
  const total = j.done + j.pending + j.running;
  const progress = total === 0 ? 1 : j.done / total;
  const busy = state.activity !== null;
  return (
    <div className="mt-4 rounded-xl border border-border bg-ink/60 p-3">
      <div className="flex items-center gap-2.5">
        {player?.profile?.avatar ? (
          <img
            src={player.profile.avatar}
            alt=""
            className="size-9 shrink-0 rounded-lg object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-lg bg-raised text-sm font-semibold"
          >
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium" title={String(state.accountId)}>
            {name}
          </p>
          <p className="truncate text-xs text-muted">
            <span className="sr-only">{t.status.account} </span>
            {badge === null ? (
              t.overview.noRank
            ) : (
              <RankBadge badge={badge} assets={assets} size="sm" withName />
            )}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-xs text-muted" role="status">
        <span
          aria-hidden="true"
          className={`size-1.5 shrink-0 rounded-full ${
            s.kind === 'error' ? 'bg-rose' : s.kind === 'idle' ? 'bg-jade' : 'bg-copper'
          }`}
        />
        <span className="flex-1 truncate">{text}</span>
        {s.kind === 'paused' ? (
          <button
            type="button"
            onClick={onResume}
            title={t.import.resume}
            className="grid size-7 place-items-center rounded-md hover:bg-raised hover:text-ivory"
          >
            <Icon name="play" className="size-3.5" />
            <span className="sr-only">{t.import.resume}</span>
          </button>
        ) : (
          (s.kind === 'running' || s.kind === 'waiting') && (
            <button
              type="button"
              onClick={onPause}
              title={t.import.pause}
              className="grid size-7 place-items-center rounded-md hover:bg-raised hover:text-ivory"
            >
              <Icon name="pause" className="size-3.5" />
              <span className="sr-only">{t.import.pause}</span>
            </button>
          )
        )}
        <button
          type="button"
          onClick={onSync}
          disabled={busy}
          aria-keyshortcuts="Control+R"
          title={`${t.import.refresh} (Ctrl+R)`}
          className="grid size-7 place-items-center rounded-md hover:bg-raised hover:text-ivory disabled:opacity-50"
        >
          <Icon name="sync" className={`size-3.5 ${busy ? 'motion-safe:animate-spin' : ''}`} />
          <span className="sr-only">{t.import.refresh}</span>
        </button>
      </div>
      {s.kind !== 'idle' && s.kind !== 'error' && (
        <div
          role="progressbar"
          aria-label={t.status.queue}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="mt-2 h-1 overflow-hidden rounded-full bg-raised"
        >
          <div className="h-full bg-copper" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </div>
  );
}

/** En-tête de vue commun : titre et sous-titre traduits. */
function PageHeader({ t, view }: Props & { view: View }) {
  return <ViewHeader title={t.nav[view]} subtitle={t.views[view]} />;
}
