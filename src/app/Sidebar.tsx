// Barre latérale : vues en deux groupes, compte suivi, état de l'import.
import { useEffect, useRef, useState } from 'react';
import { importStatus } from '../ingest/status';
import { type Account, useApp } from './AppContext';
import { FOLLOW_VIEWS, shortcutOf, UNDERSTAND_VIEWS, type View } from './navigation';
import { Icon, type IconName } from './ui/Icon';
import { Kbd } from './ui/Panel';
import { RankBadge } from './ui/RankBadge';
import { usePlayer } from './usePlayer';
import type { Updates } from './useUpdate';

export const VIEW_ICON: Record<View, IconName> = {
  overview: 'overview',
  coach: 'coach',
  progress: 'progress',
  sessions: 'sessions',
  matches: 'matches',
  hero: 'hero',
  benchmarks: 'benchmarks',
  meta: 'meta',
  items: 'items',
  lab: 'lab',
  settings: 'settings',
};

export interface AccountActions {
  sync: () => void;
  pause: () => void;
  resume: () => void;
  select: (accountId: number) => void;
  add: () => void;
  exitDemo: () => void;
}

export function Sidebar({
  view,
  updates,
  actions,
  onPalette,
}: {
  view: View;
  updates: Updates;
  actions: AccountActions;
  onPalette: () => void;
}) {
  const { t, account, open } = useApp();
  const item = (v: View) => {
    const shortcut = shortcutOf(v);
    const active = v === view;
    return (
      <li key={v}>
        <button
          type="button"
          onClick={() => open.view(v)}
          aria-current={active ? 'page' : undefined}
          aria-keyshortcuts={shortcut ? `Control+${shortcut}` : undefined}
          title={shortcut ? `${t.nav[v]} (Ctrl ${shortcut})` : undefined}
          className={`group flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left transition-colors duration-150 ${
            active
              ? 'bg-raised font-medium text-ivory'
              : 'text-muted hover:bg-raised/60 hover:text-ivory'
          }`}
        >
          <Icon name={VIEW_ICON[v]} />
          <span className="flex-1 truncate">{t.nav[v]}</span>
          {shortcut && (
            <span
              aria-hidden="true"
              className="font-mono text-xs text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              {shortcut}
            </span>
          )}
        </button>
      </li>
    );
  };
  return (
    <nav
      aria-label={t.nav.label}
      className="flex min-h-0 flex-col border-r border-border px-3 pt-5 pb-3"
    >
      <p className="mb-4 flex items-center gap-2.5 px-2.5 text-[16px] font-semibold tracking-[-0.035em]">
        <Monogram />
        {t.appName}
      </p>
      <button
        type="button"
        onClick={onPalette}
        aria-keyshortcuts="Control+K"
        className="mb-3 flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-muted transition-colors hover:bg-raised/60 hover:text-ivory"
      >
        <Icon name="search" />
        <span className="flex-1 truncate">{t.palette.trigger}</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="px-2.5 pb-1 text-xs text-faint">{t.nav.follow}</p>
        <ul className="flex flex-col gap-px">{FOLLOW_VIEWS.map(item)}</ul>
        <p className="px-2.5 pt-4 pb-1 text-xs text-faint">{t.nav.understand}</p>
        <ul className="flex flex-col gap-px">{UNDERSTAND_VIEWS.map(item)}</ul>
      </div>
      <UpdateBanner updates={updates} />
      <ul className="mt-3">{item('settings')}</ul>
      {account ? (
        <PlayerCard account={account} actions={actions} />
      ) : (
        <p className="mt-2 border-t border-border px-2.5 pt-3 text-[13px] text-muted">
          {t.status.noProfile}
        </p>
      )}
    </nav>
  );
}

/** Nouvelle version disponible : proposée, jamais imposée (docs/11). */
function UpdateBanner({ updates }: { updates: Updates }) {
  const { t, open } = useApp();
  const { state, dismissed } = updates;
  if (dismissed || (state.status !== 'available' && state.status !== 'installing')) return null;
  const installing = state.status === 'installing';
  return (
    <section
      aria-label={t.update.title}
      className="mt-3 rounded-lg bg-raised px-3 py-2.5 text-[13px]"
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
          onClick={() => open.view('settings')}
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
export function Monogram({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <rect x="2" y="8" width="16" height="10" rx="2.5" fill="var(--color-ivory)" />
      <path d="M6 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="var(--color-ivory)" strokeWidth="2" />
      <rect x="9" y="11.5" width="2" height="3.5" rx="1" fill="var(--color-ink)" />
    </svg>
  );
}

const ICON_BUTTON =
  'grid size-7 shrink-0 place-items-center rounded-md hover:bg-raised hover:text-ivory disabled:opacity-50';

/** Compte suivi, bascule entre profils et import : visibles depuis toutes les vues. */
function PlayerCard({ account, actions }: { account: Account; actions: AccountActions }) {
  const { t, assets, state } = useApp();
  const player = usePlayer(state);
  const [menuOpen, setMenuOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (!cardRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      triggerRef.current?.focus();
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const s = importStatus({
    error: account.error,
    paused: account.paused,
    activity: account.activity,
    jobs: account.coverage.jobs,
  });
  const text = account.isDemo
    ? t.demo.bannerTitle
    : s.kind === 'idle'
      ? t.import.idle
      : t.status[s.kind];
  const name = player?.profile?.name || String(account.accountId);
  const label = account.isDemo ? t.demo.name : name;
  const j = account.coverage.jobs;
  const total = j.done + j.pending + j.running;
  const progress = total === 0 ? 1 : j.done / total;
  const busy = account.activity !== null;
  const running = s.kind === 'running' || s.kind === 'waiting';
  return (
    <div ref={cardRef} className="relative mt-2 border-t border-border pt-2">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised/60"
      >
        {player?.profile?.avatar ? (
          <img
            src={player.profile.avatar}
            alt=""
            className="size-8 shrink-0 rounded-md object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-md bg-raised font-semibold"
          >
            {label.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span
            className="block truncate text-[13px] font-medium"
            title={String(account.accountId)}
          >
            {label}
          </span>
          <span className="block truncate text-xs text-muted">
            {player?.rank ? (
              <RankBadge badge={player.rank.badge} assets={assets} size="sm" withName />
            ) : (
              t.overview.noRank
            )}
          </span>
        </span>
        <Icon name="chevronDown" className="size-3.5 shrink-0 text-muted" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label={t.profiles.switchTitle}
          className="absolute right-0 bottom-full left-0 z-30 mb-1 overflow-hidden rounded-lg border border-border-strong/60 bg-elevated py-1 text-[13px] shadow-[0_14px_36px_rgb(0_0_0/0.55)]"
        >
          {account.accounts.map((acc) => {
            const active = acc.accountId === account.accountId;
            return (
              <button
                key={acc.accountId}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setMenuOpen(false);
                  if (!active) actions.select(acc.accountId);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-raised"
              >
                <span className="min-w-0 flex-1 truncate">
                  {acc.isDemo ? t.demo.name : (acc.personaName ?? String(acc.accountId))}
                </span>
                {active && <Icon name="check" className="size-3.5" />}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              actions.add();
            }}
            className="mt-1 flex w-full items-center gap-2 border-t border-border-strong/40 px-3 py-2 text-left hover:bg-raised"
          >
            <Icon name="plus" className="size-3.5" />
            {t.profiles.addAccount}
          </button>
        </div>
      )}

      <div className="flex min-h-7 items-center gap-1.5 pl-2 text-xs text-muted" role="status">
        <span
          aria-hidden="true"
          className={`size-1.5 shrink-0 rounded-full ${
            s.kind === 'error'
              ? 'bg-rose'
              : s.kind === 'idle' && !account.isDemo
                ? 'bg-jade'
                : 'bg-copper'
          }`}
        />
        <span className="flex-1 truncate">{text}</span>
        {account.isDemo ? (
          <button
            type="button"
            onClick={actions.exitDemo}
            className="rounded px-1.5 py-1 underline decoration-border-strong underline-offset-4 hover:text-ivory"
          >
            {t.demo.exitShort}
          </button>
        ) : (
          <>
            {(s.kind === 'paused' || running) && (
              <button
                type="button"
                onClick={s.kind === 'paused' ? actions.resume : actions.pause}
                title={s.kind === 'paused' ? t.import.resume : t.import.pause}
                className={ICON_BUTTON}
              >
                <Icon name={s.kind === 'paused' ? 'play' : 'pause'} className="size-3.5" />
                <span className="sr-only">
                  {s.kind === 'paused' ? t.import.resume : t.import.pause}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={actions.sync}
              disabled={busy}
              aria-keyshortcuts="Control+R"
              title={`${t.import.refresh} (Ctrl+R)`}
              className={ICON_BUTTON}
            >
              <Icon name="sync" className={`size-3.5 ${busy ? 'motion-safe:animate-spin' : ''}`} />
              <span className="sr-only">{t.import.refresh}</span>
            </button>
          </>
        )}
      </div>
      {!account.isDemo && s.kind !== 'idle' && s.kind !== 'error' && (
        <div
          role="progressbar"
          aria-label={t.status.queue}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="mx-2 mt-1 h-1 overflow-hidden rounded-full bg-raised"
        >
          <div className="h-full bg-copper" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </div>
  );
}
