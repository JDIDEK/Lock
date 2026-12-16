import { invoke, isTauri } from '@tauri-apps/api/core';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { apiGet } from '../api/client';
import { parseEach, type SteamProfile, steamProfile } from '../api/schemas';
import { type LocalSteamAccount, mergeLoginUsers } from '../domain/login-users';
import { parseSteamInput } from '../domain/steam-id';
import type { Dictionary } from '../i18n/fr';
import type { Coverage } from '../ingest/coverage';
import { type ImportStatus, importStatus } from '../ingest/status';
import type { ImportState } from './useImport';

type Props = {
  t: Dictionary;
  state: ImportState;
  onImport: (accountId: number) => void;
  onPause: () => void;
  onResume: () => void;
};

export function ImportPanel({ t, state, onImport, onPause, onResume }: Props) {
  if (state.status === 'unavailable')
    return <p className="mt-12 text-muted">{t.import.unavailable}</p>;
  if (state.status === 'loading') return null;
  if (state.status === 'no-account') return <AccountForm t={t} onImport={onImport} />;
  const busy = state.activity !== null;
  const status = importStatus({
    error: state.error,
    paused: state.paused,
    activity: state.activity,
    jobs: state.coverage.jobs,
  });
  const button = 'btn disabled:opacity-60';
  return (
    <section
      className="mt-6 max-w-6xl border-t border-border pt-6"
      aria-labelledby="coverage-title"
    >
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

function AccountForm({ t, onImport }: { t: Dictionary; onImport: (accountId: number) => void }) {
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
    <section className="mt-12 border-t border-border pt-6" aria-labelledby="import-title">
      <h2 id="import-title" className="font-medium">
        {t.import.title}
      </h2>
      {local.length > 0 && (
        <div className="mt-4 max-w-xl">
          <h3 className="text-sm text-muted">{t.import.detected}</h3>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {local.map((a) => (
              <li key={a.accountId}>
                <button
                  type="button"
                  onClick={() => onImport(a.accountId)}
                  className="flex w-full items-baseline justify-between gap-4 px-2 py-2.5 text-left hover:bg-surface"
                >
                  <span>
                    {a.personaName || a.accountId}
                    {a.mostRecent && (
                      <span className="ml-2 text-sm text-jade">{t.import.lastUsed}</span>
                    )}
                  </span>
                  <span className="text-sm text-muted">{t.import.submit}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-muted">{t.import.orManual}</p>
        </div>
      )}
      <form onSubmit={submit} className="mt-4 flex max-w-xl flex-col gap-2">
        <label htmlFor={inputId} className="text-sm">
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
            className="min-w-0 flex-1 rounded border border-border-strong bg-surface px-3 py-2"
          />
          <button
            type="submit"
            disabled={searching}
            className="rounded bg-jade px-4 py-2 font-medium text-ink disabled:opacity-60"
          >
            {searching ? t.import.searching : t.import.submit}
          </button>
        </div>
        <p
          id={hintId}
          className={`text-sm ${error ? 'text-rose' : 'text-muted'}`}
          aria-live="polite"
        >
          {error ?? t.import.hint}
        </p>
      </form>
      {results && results.length > 0 && (
        <div className="mt-6 max-w-xl">
          <h3 className="text-sm text-muted">{t.import.pick}</h3>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {results.map((p) => (
              <li key={p.account_id}>
                <button
                  type="button"
                  onClick={() => onImport(p.account_id)}
                  className="flex w-full justify-between px-2 py-2 text-left hover:bg-surface"
                >
                  <span>{p.personaname}</span>
                  <span className="text-muted">{p.account_id}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
