// Premier lancement et ajout d'un compte : comptes Steam du PC, recherche, démo.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { apiGet } from '../api/client';
import { parseEach, type SteamProfile, steamProfile } from '../api/schemas';
import { type LocalSteamAccount, mergeLoginUsers } from '../domain/login-users';
import { parseSteamInput } from '../domain/steam-id';
import type { Dictionary } from '../i18n/fr';
import { Icon } from './ui/Icon';
import { Img } from './ui/Img';
import { Notice } from './ui/States';
import type { ImportState } from './useImport';

export function Onboarding({
  t,
  state,
  onImport,
  onDemo,
}: {
  t: Dictionary;
  state: ImportState;
  onImport: (accountId: number) => void;
  onDemo: () => void;
}) {
  if (state.status === 'unavailable')
    return (
      <>
        <h1 id="view-title" className="text-[26px] font-semibold tracking-[-0.035em]">
          {t.appName}
        </h1>
        <p className="mt-2 text-muted">{t.import.unavailable}</p>
      </>
    );
  if (state.status === 'failed')
    return (
      <div role="alert">
        <h1 id="view-title" className="text-[26px] font-semibold tracking-[-0.035em]">
          {t.appName}
        </h1>
        <Notice
          title={t.states.dbTitle}
          action={{ label: t.states.retry, onClick: () => window.location.reload() }}
        >
          {t.states.dbBody}
        </Notice>
      </div>
    );
  return <AccountForm t={t} onImport={onImport} onDemo={onDemo} />;
}

function AccountForm({
  t,
  onImport,
  onDemo,
  compact = false,
}: {
  t: Dictionary;
  onImport: (accountId: number) => void;
  onDemo?: (() => void) | undefined;
  compact?: boolean;
}) {
  const inputId = useId();
  const hintId = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SteamProfile[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [local, setLocal] = useState<LocalSteamAccount[]>([]);

  // Comptes Steam connus du PC (ADR 0005) : un raccourci, la saisie reste possible.
  useEffect(() => {
    if (!isTauri()) return;
    invoke<string[]>('steam_login_users')
      .then((texts) => setLocal(mergeLoginUsers(texts)))
      .catch(() => setLocal([]));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setResults(null);
    const parsed = parseSteamInput(value);
    if (parsed.kind === 'invalid') {
      setError(t.import.invalid[parsed.reason]);
      return;
    }
    setError(null);
    if (parsed.kind === 'account') {
      onImport(parsed.accountId);
      return;
    }
    setSearching(true);
    try {
      const response = await apiGet('/v1/players/steam-search', { search_query: parsed.query });
      const found = parseEach(steamProfile, response.body, (_r, i) => `#${i}`).valid.slice(0, 10);
      setResults(found);
      if (found.length === 0) setError(t.import.noResult);
    } catch {
      setError(t.import.searchFailed);
    } finally {
      setSearching(false);
    }
  }

  return (
    <section
      className={
        compact
          ? 'w-full text-left'
          : 'mx-auto flex max-w-2xl flex-col items-center py-14 text-center'
      }
      aria-labelledby={compact ? undefined : 'view-title'}
    >
      {!compact && (
        <>
          <svg viewBox="0 0 20 20" className="size-10" aria-hidden="true">
            <rect x="2" y="8" width="16" height="10" rx="2.5" fill="var(--color-ivory)" />
            <path
              d="M6 8V6a4 4 0 0 1 8 0v2"
              fill="none"
              stroke="var(--color-ivory)"
              strokeWidth="2"
            />
            <rect x="9" y="11.5" width="2" height="3.5" rx="1" fill="var(--color-ink)" />
          </svg>
          <h1 id="view-title" className="mt-5 text-[32px] font-semibold tracking-[-0.04em]">
            {t.import.welcome}
          </h1>
          <p className="mt-2 max-w-lg text-[15px] text-muted">{t.import.promise}</p>
          <ul className="mt-5 flex flex-wrap justify-center gap-2 text-xs text-muted">
            {t.import.promises.map((p) => (
              <li key={p} className="rounded-full border border-border px-3 py-1">
                {p}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className={compact ? 'w-full' : 'mt-10 w-full text-left'}>
        {local.length > 0 && (
          <>
            <h2 className="field-label">{t.import.detected}</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {local.map((a) => (
                <li key={a.accountId}>
                  <button
                    type="button"
                    onClick={() => onImport(a.accountId)}
                    className="rounded-lg border border-border bg-surface flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-raised"
                  >
                    <Initial name={a.personaName || String(a.accountId)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {a.personaName || a.accountId}
                      </span>
                      <span className="block text-xs text-muted">{a.accountId}</span>
                    </span>
                    {a.mostRecent && (
                      <span className="rounded-md bg-raised px-2 py-0.5 text-xs text-ivory">
                        {t.import.lastUsed}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-6 mb-2 text-sm text-muted">{t.import.orManual}</p>
          </>
        )}
        <form onSubmit={submit}>
          <label htmlFor={inputId} className="field-label">
            {t.import.label}
          </label>
          <div className="flex gap-2">
            <input
              id={inputId}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-describedby={hintId}
              aria-invalid={error !== null}
              autoComplete="off"
              spellCheck={false}
              placeholder={t.import.placeholder}
              className="h-10 min-w-0 flex-1 rounded-lg border border-border-strong bg-surface px-3 placeholder:text-faint"
            />
            <button
              type="submit"
              disabled={searching}
              className="h-10 rounded-lg bg-ivory px-4 font-medium text-ink disabled:opacity-60"
            >
              {searching ? t.import.searching : t.import.submit}
            </button>
          </div>
          <p
            id={hintId}
            className={`mt-2 text-sm ${error ? 'text-rose' : 'text-muted'}`}
            aria-live="polite"
          >
            {error ?? t.import.hint}
          </p>
        </form>
        {results && results.length > 0 && (
          <div className="mt-6">
            <h2 className="field-label">{t.import.pick}</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
              {results.map((p) => (
                <li key={p.account_id}>
                  <button
                    type="button"
                    onClick={() => onImport(p.account_id)}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-raised"
                  >
                    <Img
                      src={
                        p.avatarmedium?.startsWith('https://avatars.steamstatic.com/')
                          ? p.avatarmedium
                          : null
                      }
                      alt=""
                      className="size-8 rounded-md object-cover"
                      fallback={<Initial name={p.personaname} small />}
                    />
                    <span className="flex-1 truncate">{p.personaname}</span>
                    <span className="text-xs text-muted tabular-nums">{p.account_id}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!compact && onDemo && (
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
            <div>
              <p className="text-sm font-medium">{t.demo.ctaTitle}</p>
              <p className="text-xs text-muted">{t.demo.ctaBody}</p>
            </div>
            <button type="button" onClick={onDemo} className="btn shrink-0">
              <Icon name="sparkles" className="size-3.5 text-copper" />
              {t.demo.ctaButton}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/** Modale légère pour ajouter un second profil Steam sans effacer le premier. */
export function AddAccountDialog({
  open,
  onClose,
  t,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  t: Dictionary;
  onImport: (accountId: number) => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.profiles.addAccount}
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/70 px-4 pt-[10vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="view-enter w-full max-w-xl rounded-xl border border-border-strong bg-surface p-6 shadow-[0_24px_64px_rgb(0_0_0/0.65)]">
        <header className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t.profiles.addAccount}</h2>
          <button type="button" onClick={onClose} aria-label={t.matches.close} className="btn px-2">
            <Icon name="close" className="size-3.5" />
          </button>
        </header>
        <AccountForm
          t={t}
          compact
          onImport={(id) => {
            onImport(id);
            onClose();
          }}
        />
      </div>
    </div>
  );
}

function Initial({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-md bg-raised font-semibold ${small ? 'size-8 text-xs' : 'size-10 text-sm'}`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
