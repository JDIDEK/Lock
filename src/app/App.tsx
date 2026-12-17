import { useEffect, useReducer, useRef, useState } from 'react';
import type { Metric } from '../benchmarks/metrics';
import type { Locale } from '../i18n';
import type { Dictionary } from '../i18n/fr';
import { importStatus } from '../ingest/status';
import type { QuerySpec } from '../lab/spec';
import type { Relation } from '../meta/cells';
import { METHOD_VERSION } from '../stats/core';
import { BenchmarksView, type BenchPreset } from './BenchmarksView';
import { CommandPalette } from './CommandPalette';
import { HeroView } from './HeroView';
import { AddAccountDialog, ImportPanel } from './ImportPanel';
import { type Drilldown, type LabPreset, LabView } from './LabView';
import { MatchesView } from './MatchesView';
import { type MetaPreset, MetaView } from './MetaView';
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
  const {
    state: importState,
    importAccount,
    selectAccount,
    startDemo,
    pause,
    resume,
    forget,
  } = useImport();
  const updates = useUpdate();

  // États de navigation croisée (drilldown, match ciblé, dossier héros, presets de vues).
  const [drill, setDrill] = useState<Drilldown | null>(null);
  const [focusMatch, setFocusMatch] = useState<number | null>(null);
  const [heroId, setHeroId] = useState<number | null>(null);
  const [benchPreset, setBenchPreset] = useState<BenchPreset | null>(null);
  const [metaPreset, setMetaPreset] = useState<MetaPreset | null>(null);
  const [labPreset, setLabPreset] = useState<LabPreset | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const presetSeq = useRef(0);

  // Lu par le raccourci Ctrl+R sans réabonner l'écouteur clavier à chaque état d'import.
  const sync = useRef(() => {});
  sync.current = () => {
    if (importState.status === 'ready' && !importState.isDemo && importState.activity === null)
      void importAccount(importState.accountId);
  };

  // Premier rendu inséré dans le DOM : la fenêtre native peut s'afficher.
  useEffect(() => {
    onReady?.();
  }, [onReady]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'r') {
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

  const openHero = (id: number) => {
    setHeroId(id);
    dispatch({ type: 'go', view: 'hero' });
  };
  const openMatch = (matchId: number) => {
    setDrill(null);
    setFocusMatch(matchId);
    dispatch({ type: 'go', view: 'matches' });
  };
  const openBenchmarks = (hero?: number | null, metric?: Metric) => {
    setBenchPreset({
      ...(hero !== undefined ? { hero } : {}),
      ...(metric !== undefined ? { metric } : {}),
      seq: ++presetSeq.current,
    });
    dispatch({ type: 'go', view: 'benchmarks' });
  };
  const openMeta = (hero?: number | null, relation?: Relation) => {
    setMetaPreset({
      ...(hero !== undefined ? { hero } : {}),
      ...(relation !== undefined ? { relation } : {}),
      seq: ++presetSeq.current,
    });
    dispatch({ type: 'go', view: 'meta' });
  };
  const openSavedQuery = (name: string, spec: QuerySpec) => {
    setLabPreset({ name, spec, seq: ++presetSeq.current });
    dispatch({ type: 'go', view: 'lab' });
  };

  const canGoBack = nav.index > 0;
  const demoActive = importState.status === 'ready' && importState.isDemo;

  return (
    <div className="grid h-full grid-cols-[14.5rem_1fr]">
      <Sidebar
        t={t}
        view={view}
        importState={importState}
        onSelect={(v) => dispatch({ type: 'go', view: v })}
        onOpenPalette={() => setPaletteOpen(true)}
        onSync={() => sync.current()}
        onPause={() => void pause()}
        onResume={() => void resume()}
        onSelectAccount={(id) => void selectAccount(id)}
        onAddAccount={() => setAddAccountOpen(true)}
        updates={updates}
        onOpenSettings={() => dispatch({ type: 'go', view: 'settings' })}
      />
      <main className="overflow-y-auto px-8 py-5" aria-labelledby="view-title">
        <div className="mx-auto max-w-[1440px]">
          {demoActive && (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-copper/40 bg-copper/10 px-4 py-2.5 text-[13px]"
            >
              <p className="flex items-center gap-2">
                <Icon name="sparkles" className="size-4 text-copper" />
                <span className="font-medium text-copper">{t.demo.bannerTitle}</span>
                <span className="text-muted">{t.demo.bannerBody}</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  void forget(importState.accountId);
                  dispatch({ type: 'go', view: 'overview' });
                }}
                className="btn h-7 text-xs"
              >
                {t.demo.exit}
              </button>
            </div>
          )}

          {view === 'overview' ? (
            <div className="view-enter">
              {importState.status !== 'no-account' && <PageHeader t={t} view="overview" />}
              {importState.status === 'ready' && (
                <OverviewView
                  t={t}
                  state={importState}
                  onOpenView={(v) => dispatch({ type: 'go', view: v })}
                  onOpenHero={openHero}
                  onOpenBenchMetric={(metric) => openBenchmarks(null, metric)}
                  onOpenMetaRelation={(relation) => openMeta(null, relation)}
                  onDrill={(d) => {
                    setDrill(d);
                    dispatch({ type: 'go', view: 'matches' });
                  }}
                  onOpenMatch={openMatch}
                />
              )}
              <ImportPanel
                t={t}
                state={importState}
                onImport={(id) => void importAccount(id)}
                onDemo={() => void startDemo()}
                onPause={() => void pause()}
                onResume={() => void resume()}
              />
            </div>
          ) : view === 'benchmarks' ? (
            <div className="view-enter">
              <PageHeader t={t} view="benchmarks" />
              <BenchmarksView
                t={t}
                state={importState}
                preset={benchPreset}
                onOpenMatch={openMatch}
              />
            </div>
          ) : view === 'meta' ? (
            <div className="view-enter">
              <PageHeader t={t} view="meta" />
              <MetaView
                t={t}
                importState={importState}
                preset={metaPreset}
                onOpenHero={openHero}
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
                preset={labPreset}
                onDrill={(d) => {
                  setDrill(d);
                  dispatch({ type: 'go', view: 'matches' });
                }}
              />
            </div>
          ) : view === 'matches' ? (
            <div className="view-enter">
              <PageHeader
                t={t}
                view="matches"
                actions={
                  drill && canGoBack ? (
                    <button
                      type="button"
                      onClick={() => dispatch({ type: 'back' })}
                      className="btn"
                    >
                      <Icon name="back" className="size-3.5" />
                      {t.common.back}
                    </button>
                  ) : undefined
                }
              />
              <MatchesView
                t={t}
                importState={importState}
                drill={drill}
                onClearDrill={() => setDrill(null)}
                focus={focusMatch}
                onFocused={() => setFocusMatch(null)}
                onOpenHero={openHero}
              />
            </div>
          ) : view === 'hero' ? (
            <div className="view-enter">
              <PageHeader
                t={t}
                view="hero"
                actions={
                  canGoBack ? (
                    <button
                      type="button"
                      onClick={() => dispatch({ type: 'back' })}
                      className="btn"
                    >
                      <Icon name="back" className="size-3.5" />
                      {t.common.back}
                    </button>
                  ) : undefined
                }
              />
              <HeroView
                t={t}
                state={importState}
                heroId={heroId}
                onSelectHero={setHeroId}
                onOpenBenchmarks={(id, metric) => openBenchmarks(id, metric)}
                onOpenMeta={(id, rel) => openMeta(id, rel)}
                onDrill={(d) => {
                  setDrill(d);
                  dispatch({ type: 'go', view: 'matches' });
                }}
                onOpenMatch={openMatch}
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
                onSelectAccount={(id) => void selectAccount(id)}
                onAddAccount={() => setAddAccountOpen(true)}
                onForget={(id) => {
                  void forget(id);
                  dispatch({ type: 'go', view: 'overview' });
                }}
              />
            </div>
          )}
        </div>
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        t={t}
        importState={importState}
        locale={locale}
        onSelectView={(v) => dispatch({ type: 'go', view: v })}
        onOpenHero={openHero}
        onOpenMatch={openMatch}
        onOpenSavedQuery={openSavedQuery}
        onSync={() => sync.current()}
        onToggleLocale={() => onLocale(locale === 'fr' ? 'en' : 'fr')}
        onSwitchAccount={(id) => void selectAccount(id)}
        onAddAccount={() => setAddAccountOpen(true)}
      />

      <AddAccountDialog
        open={addAccountOpen}
        onClose={() => setAddAccountOpen(false)}
        t={t}
        onImport={(id) => {
          void importAccount(id);
          dispatch({ type: 'go', view: 'overview' });
        }}
      />
    </div>
  );
}

const ICONS: Record<View, IconName> = {
  overview: 'overview',
  benchmarks: 'benchmarks',
  meta: 'meta',
  lab: 'lab',
  matches: 'matches',
  hero: 'hero',
  settings: 'settings',
};

function Sidebar({
  t,
  view,
  importState,
  onSelect,
  onOpenPalette,
  onSync,
  onPause,
  onResume,
  onSelectAccount,
  onAddAccount,
  updates,
  onOpenSettings,
}: Props & {
  view: View;
  importState: ImportState;
  onSelect: (v: View) => void;
  onOpenPalette: () => void;
  onSync: () => void;
  onPause: () => void;
  onResume: () => void;
  onSelectAccount: (accountId: number) => void;
  onAddAccount: () => void;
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
      <div className="mb-4 flex items-center gap-2.5 px-2.5">
        <Monogram />
        <p className="text-[15px] font-semibold tracking-[-0.035em]">{t.appName}</p>
        <span className="kbd ml-auto" title={t.nav.method}>
          {METHOD_VERSION}
        </span>
      </div>

      {/* Bouton d'accès rapide à la palette Ctrl+K */}
      <button
        type="button"
        onClick={onOpenPalette}
        aria-keyshortcuts="Control+K"
        className="mb-5 flex h-8 w-full items-center gap-2 rounded-lg border border-border bg-ink/60 px-2.5 text-left text-xs text-muted transition-colors hover:border-border-strong hover:text-ivory"
      >
        <Icon name="search" className="size-3.5" />
        <span className="flex-1 truncate">{t.palette.trigger}</span>
        <Kbd>Ctrl K</Kbd>
      </button>

      <p className="field-label px-2.5">{t.nav.analysis}</p>
      <ul className="flex flex-col gap-0.5">
        {VIEWS.filter((v) => v !== 'settings' && v !== 'hero').map(item)}
        {importState.status === 'ready' && item('hero')}
      </ul>
      <p className="field-label mt-auto px-2.5 pt-6">{t.nav.system}</p>
      <ul className="flex flex-col gap-0.5">{item('settings')}</ul>
      <UpdateBanner t={t} updates={updates} onDetails={onOpenSettings} />
      <PlayerCard
        t={t}
        state={importState}
        onSync={onSync}
        onPause={onPause}
        onResume={onResume}
        onSelectAccount={onSelectAccount}
        onAddAccount={onAddAccount}
      />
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
 * Compte suivi, bascule multi-profils et synchronisation, visibles depuis toutes
 * les vues : avatar, nom, rang actuel, état de la file et actions (Ctrl+R, pause).
 */
function PlayerCard({
  t,
  state,
  onSync,
  onPause,
  onResume,
  onSelectAccount,
  onAddAccount,
}: Props & {
  state: ImportState;
  onSync: () => void;
  onPause: () => void;
  onResume: () => void;
  onSelectAccount: (accountId: number) => void;
  onAddAccount: () => void;
}) {
  const player = usePlayer(state);
  const assets = useAssets();
  const [menuOpen, setMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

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
  const text = state.isDemo
    ? t.demo.badge
    : s.kind === 'running'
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
    <div ref={cardRef} className="relative mt-4 rounded-xl border border-border bg-ink/60 p-3">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className="flex w-full items-center gap-2.5 rounded-lg text-left transition-colors hover:bg-raised/40"
      >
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
        <Icon name="chevronDown" className="size-3.5 shrink-0 text-muted" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 bottom-full left-0 z-30 mb-2 overflow-hidden rounded-xl border border-border-strong bg-elevated py-1 shadow-[0_14px_36px_rgb(0_0_0/0.55)]"
        >
          {state.accounts.map((acc) => {
            const active = acc.accountId === state.accountId;
            return (
              <button
                key={acc.accountId}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setMenuOpen(false);
                  if (!active) onSelectAccount(acc.accountId);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-raised"
              >
                <span className="min-w-0 flex-1 truncate font-medium">
                  {acc.personaName ?? String(acc.accountId)}
                </span>
                {acc.isDemo && (
                  <span className="rounded bg-copper/15 px-1 py-0.5 font-mono text-[9px] text-copper">
                    {t.demo.badge}
                  </span>
                )}
                {active && <Icon name="check" className="size-3.5 text-jade" />}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onAddAccount();
            }}
            className="mt-1 flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-xs text-muted hover:bg-raised hover:text-ivory"
          >
            <Icon name="plus" className="size-3.5" />
            <span>{t.profiles.addAccount}</span>
          </button>
        </div>
      )}

      <div className="mt-3 flex items-center gap-1.5 text-xs text-muted" role="status">
        <span
          aria-hidden="true"
          className={`size-1.5 shrink-0 rounded-full ${
            state.isDemo
              ? 'bg-copper'
              : s.kind === 'error'
                ? 'bg-rose'
                : s.kind === 'idle'
                  ? 'bg-jade'
                  : 'bg-copper'
          }`}
        />
        <span className="flex-1 truncate">{text}</span>
        {!state.isDemo && (
          <>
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
          </>
        )}
      </div>
      {!state.isDemo && s.kind !== 'idle' && s.kind !== 'error' && (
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

/** En-tête de vue commun : titre, sous-titre et actions contextuelles. */
function PageHeader({ t, view, actions }: Props & { view: View; actions?: React.ReactNode }) {
  return <ViewHeader title={t.nav[view]} subtitle={t.views[view]} actions={actions} />;
}
