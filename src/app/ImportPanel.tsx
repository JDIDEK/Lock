import { invoke, isTauri } from '@tauri-apps/api/core';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { apiGet } from '../api/client';
import { parseEach, type SteamProfile, steamProfile } from '../api/schemas';
import { type LocalSteamAccount, mergeLoginUsers } from '../domain/login-users';
import { parseSteamInput } from '../domain/steam-id';
import type { Dictionary } from '../i18n/fr';
import type { Coverage } from '../ingest/coverage';
import { type ImportStatus, importStatus } from '../ingest/status';
import { Icon } from './ui/Icon';
import type { ImportState } from './useImport';

type Props = {
  t: Dictionary;
  state: ImportState;
  onImport: (accountId: number) => void;
  onDemo?: () => void;
  onPause: () => void;
  onResume: () => void;
};

export function ImportPanel({ t, state, onImport, onDemo, onPause, onResume }: Props) {
  if (state.status === 'unavailable')
    return <p className="mt-12 text-muted">{t.import.unavailable}</p>;
  if (state.status === 'loading') return null;
  if (state.status === 'no-account')
    return <AccountForm t={t} onImport={onImport} onDemo={onDemo} />;
  if (state.isDemo) return null;
  const busy = state.activity !== null;
  const status = importStatus({
    error: state.error,
    paused: state.paused,
    activity: state.activity,
    jobs: state.coverage.jobs,
  });
  const button = 'btn disabled:opacity-60';
  return (
    <section className="panel-subtle mt-4 px-5 py-4" aria-labelledby="coverage-title">
      <div className="flex items-center justify-between gap-6">
        <div>
          <h2 id="coverage-title" className="text-[15px] font-semibold tracking-[-0.02em]">
            {t.overview.data}
          </h2>
          <p className="text-xs text-muted" role="status" aria-live="polite">
            {statusText(t, status)}
            {state.coverage.lastSyncAt !== null &&
              ` ${t.import.lastSync(dateTime(state.coverage.lastSyncAt))}`}
          </p>
        </div>
        <div className="flex gap-2">
          {status.kind === 'paused' ? (
            <button type="button" onClick={onResume} className={button}>
              {t.import.resume}
            </button>
          ) : (
            (status.kind === 'running' || status.kind === 'waiting') && (
              <button type="button" onClick={onPause} className={button}>
                {t.import.pause}
              </button>
            )
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => onImport(state.accountId)}
            aria-keyshortcuts="Control+R"
            className={button}
          >
            {t.import.refresh}
            <span className="text-xs text-faint">{t.import.refreshHint}</span>
          </button>
        </div>
      </div>
      <Passes t={t} coverage={state.coverage} />
      <details className="mt-3 text-[13px]">
        <summary className="cursor-pointer text-muted hover:text-ivory">{t.coverage.title}</summary>
        <CoverageList t={t} coverage={state.coverage} />
      </details>
      {!busy &&
        state.coverage.jobs.pending === 0 &&
        // Une tâche en échec laisse des matchs jamais enrichis : on ne peut pas
        // les attribuer à l'API (les échecs sont comptés dans la liste ci-dessus).
        state.coverage.jobs.failed === 0 &&
        state.coverage.lastMissingPlayersAt !== null && (
          <p className="mt-6 max-w-xl text-sm text-muted">
            {t.coverage.missingInApi(
              num(state.coverage.matches - state.coverage.withPlayers),
              new Date(state.coverage.lastMissingPlayersAt * 1000).toLocaleDateString(locale()),
            )}
          </p>
        )}
    </section>
  );
}

function statusText(t: Dictionary, status: ImportStatus): string {
  switch (status.kind) {
    case 'error':
      return `${t.import.crashed}${status.error}`;
    case 'paused':
      return t.import.paused(num(status.pending));
    case 'running':
      return t.import.activity[status.activity as keyof Dictionary['import']['activity']] ?? '…';
    case 'waiting':
      return t.import.waiting(num(status.pending));
    case 'idle':
      return t.import.idle;
  }
}

const locale = () => document.documentElement.lang || undefined;
const dateTime = (s: number) =>
  new Date(s * 1000).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const num = (v: number) => v.toLocaleString(locale());
const pct = (part: number, total: number) =>
  `${num(part)}${total === 0 ? '' : ` (${Math.round((100 * part) / total)} %)`}`;

/** Les passes d'import (ADR 0003) en jauges : part des matchs déjà enrichis. */
function Passes({ t, coverage: c }: { t: Dictionary; coverage: Coverage }) {
  const passes: [string, number][] = [
    [t.coverage.passHistory, c.matches > 0 ? 1 : 0],
    [t.coverage.passPlayers, c.matches === 0 ? 0 : c.withPlayers / c.matches],
    [t.coverage.passItems, c.matches === 0 ? 0 : c.withItems / c.matches],
    [t.coverage.passDetail, c.matches === 0 ? 0 : c.withDetail / c.matches],
  ];
  return (
    <ol className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 @3xl:grid-cols-4">
      {passes.map(([label, share]) => (
        <li key={label} className="min-w-0">
          <p className="flex items-baseline justify-between gap-2 text-xs">
            <span className="truncate text-muted">{label}</span>
            <span className="tabular-nums">{Math.round(share * 100)} %</span>
          </p>
          <meter className="sr-only" aria-label={label} min={0} max={1} value={share} />
          <div aria-hidden="true" className="mt-1 h-1 overflow-hidden rounded-full bg-raised">
            <div className="h-full bg-muted" style={{ width: `${share * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function CoverageList({ t, coverage: c }: { t: Dictionary; coverage: Coverage }) {
  const date = (s: number | null) =>
    s === null ? '–' : new Date(s * 1000).toLocaleDateString(locale());
  const rows: [string, string][] = [
    [t.coverage.matches, num(c.matches)],
    [t.coverage.period, `${date(c.firstMatchAt)} – ${date(c.lastMatchAt)}`],
    [t.coverage.eligible, pct(c.eligible, c.matches)],
    [t.coverage.derived, pct(c.derivedOutcome, c.matches)],
    [t.coverage.players, pct(c.withPlayers, c.matches)],
    [t.coverage.bans, pct(c.withBans, c.matches)],
    [t.coverage.items, pct(c.withItems, c.matches)],
    [t.coverage.detail, pct(c.withDetail, c.matches)],
    [t.coverage.rejected, num(c.rejected)],
    [t.coverage.pending, num(c.jobs.pending + c.jobs.running)],
    [t.coverage.failed, num(c.jobs.failed)],
  ];
  return (
    <dl className="mt-6 grid max-w-xl grid-cols-[1fr_auto] gap-x-8 gap-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="text-right">{value}</dd>
        </div>
      ))}
    </dl>
  );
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
                    className="panel flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-raised"
                  >
                    <Initial name={a.personaName || String(a.accountId)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {a.personaName || a.accountId}
                      </span>
                      <span className="block text-xs text-muted">{a.accountId}</span>
                    </span>
                    {a.mostRecent && (
                      <span className="rounded-md bg-raised px-2 py-0.5 text-[11px] text-ivory">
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
            <ul className="panel divide-y divide-border overflow-hidden">
              {results.map((p) => (
                <li key={p.account_id}>
                  <button
                    type="button"
                    onClick={() => onImport(p.account_id)}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-raised"
                  >
                    {p.avatarmedium?.startsWith('https://avatars.steamstatic.com/') ? (
                      <img src={p.avatarmedium} alt="" className="size-8 rounded-md object-cover" />
                    ) : (
                      <Initial name={p.personaname} small />
                    )}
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
