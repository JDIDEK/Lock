// Données importées, dans les Paramètres : avancement des passes, couverture, pause.
import type { Dictionary } from '../i18n/fr';
import type { Coverage } from '../ingest/coverage';
import { type ImportStatus, importStatus } from '../ingest/status';
import { type Account, useApp } from './AppContext';
import { locale, num } from './format';
import type { AccountActions } from './Sidebar';

export function DataStatus({ account, actions }: { account: Account; actions: AccountActions }) {
  const { t } = useApp();
  const c = account.coverage;
  if (account.isDemo) return <p className="py-3 text-muted">{t.demo.bannerBody}</p>;
  const busy = account.activity !== null;
  const status = importStatus({
    error: account.error,
    paused: account.paused,
    activity: account.activity,
    jobs: c.jobs,
  });
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="text-muted" role="status" aria-live="polite">
          {statusText(t, status)}
          {c.lastSyncAt !== null && ` ${t.import.lastSync(dateTime(c.lastSyncAt))}`}
        </p>
        <div className="flex gap-2">
          {status.kind === 'paused' ? (
            <button type="button" onClick={actions.resume} className="btn">
              {t.import.resume}
            </button>
          ) : (
            (status.kind === 'running' || status.kind === 'waiting') && (
              <button type="button" onClick={actions.pause} className="btn">
                {t.import.pause}
              </button>
            )
          )}
          <button
            type="button"
            disabled={busy}
            onClick={actions.sync}
            aria-keyshortcuts="Control+R"
            className="btn disabled:opacity-60"
          >
            {t.import.refresh}
          </button>
        </div>
      </div>
      <Passes t={t} coverage={c} />
      <details className="mt-4 text-[13px]">
        <summary className="cursor-pointer text-muted hover:text-ivory">{t.coverage.title}</summary>
        <CoverageList t={t} coverage={c} />
      </details>
      {!busy &&
        c.jobs.pending === 0 &&
        // Une tâche en échec laisse des matchs jamais enrichis : on ne peut pas
        // les attribuer à l'API (les échecs sont comptés dans la liste ci-dessus).
        c.jobs.failed === 0 &&
        c.lastMissingPlayersAt !== null && (
          <p className="mt-4 max-w-xl text-[13px] text-muted">
            {t.coverage.missingInApi(
              num(c.matches - c.withPlayers),
              new Date(c.lastMissingPlayersAt * 1000).toLocaleDateString(locale()),
            )}
          </p>
        )}
    </div>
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

const dateTime = (s: number) =>
  new Date(s * 1000).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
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
    <ol className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-4">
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
