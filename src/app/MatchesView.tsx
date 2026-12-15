import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Outcome } from '../db/schema';
import type { Dictionary } from '../i18n/fr';
import {
  DEFAULT_FILTERS,
  filterMatches,
  loadMatchDetail,
  type MatchDetail,
  type MatchFilters,
  type MatchRow,
  type Participant,
} from '../matches/data';
import { scrollToShow, visibleRows } from '../matches/virtual';
import { badgeLabel } from '../meta/heroes';
import type { Drilldown } from './LabView';
import { type Assets, useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';
import { useMatches } from './useMatches';

type Props = {
  t: Dictionary;
  importState: ImportState;
  drill: Drilldown | null;
  onClearDrill: () => void;
};

const ROW_HEIGHT = 36;
const OVERSCAN = 10;

const locale = () => document.documentElement.lang || undefined;
const num = (v: number) => v.toLocaleString(locale());
const kda = (k: number, d: number, a: number) => `${k} / ${d} / ${a}`;
const duration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** Année affichée seulement si ce n'est pas l'année en cours : la colonne reste étroite. */
const dateTime = (s: number) => {
  const d = new Date(s * 1000);
  return d.toLocaleString(locale(), {
    day: '2-digit',
    month: '2-digit',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: '2-digit' } : {}),
    hour: '2-digit',
    minute: '2-digit',
  });
};
/** Badge 0 = inconnu dans l'API (constaté pour les badges d'équipe). */
const badgeText = (b: number | null, ranks: ReadonlyMap<number, string>) =>
  b === null || b <= 0 ? '–' : badgeLabel(b, ranks);
const outcomeTone = (o: Outcome) =>
  o === 'win' ? 'text-jade' : o === 'loss' ? 'text-rose' : 'text-muted';

export function MatchesView({ t, importState, drill, onClearDrill }: Props) {
  const version = useRef('');
  if (importState.status !== 'ready') {
    return (
      <section className="mt-12 border-t border-border pt-6" aria-label={t.empty.title}>
        <h2 className="font-medium">{t.empty.title}</h2>
        <p className="mt-1 text-muted">{t.empty.body}</p>
      </section>
    );
  }
  const c = importState.coverage;
  if (importState.activity === null || version.current === '')
    version.current = `${c.matches}|${c.withPlayers}|${c.withItems}|${c.withDetail}`;
  return (
    <MatchesBody
      t={t}
      accountId={importState.accountId}
      dataVersion={version.current}
      drill={drill}
      onClearDrill={onClearDrill}
    />
  );
}

function MatchesBody({
  t,
  accountId,
  dataVersion,
  drill,
  onClearDrill,
}: {
  t: Dictionary;
  accountId: number;
  dataVersion: string;
  drill: Drilldown | null;
  onClearDrill: () => void;
}) {
  const rows = useMatches(accountId, dataVersion);
  const assets = useAssets();
  const [filters, setFilters] = useState<MatchFilters>(DEFAULT_FILTERS);
  const [open, setOpen] = useState<MatchRow | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  // Depuis le Lab ou la vue Meta : exactement les matchs de la ligne, sans autre filtre.
  const filtered = useMemo(() => {
    if (!rows) return [];
    if (drill) {
      const ids = new Set(drill.ids);
      return rows.filter((r) => ids.has(r.matchId));
    }
    return filterMatches(rows, filters);
  }, [rows, filters, drill]);
  const heroesPlayed = useMemo(() => {
    const ids = [...new Set((rows ?? []).map((r) => r.heroId))];
    return ids.sort((a, b) =>
      (assets.heroes.get(a)?.name ?? String(a)).localeCompare(
        assets.heroes.get(b)?.name ?? String(b),
      ),
    );
  }, [rows, assets.heroes]);

  if (!rows) return null; // lecture locale : quelques dizaines de ms, pas d'indicateur (cahier §2.2)
  if (rows.length === 0) return <p className="mt-10 text-muted">{t.matches.none}</p>;

  const close = () => {
    setOpen(null);
    returnFocus.current?.focus();
  };

  return (
    <div className={`mt-8 grid gap-8 ${open ? 'grid-cols-[minmax(0,1fr)_20rem]' : 'grid-cols-1'}`}>
      <div className="min-w-0">
        {drill ? (
          <div className="flex items-start justify-between gap-6">
            <p className="max-w-2xl">
              <span className="text-muted">
                {drill.source === 'meta' ? t.matches.fromMeta : t.matches.fromLab}
              </span>{' '}
              {drill.label}
            </p>
            <button
              type="button"
              onClick={onClearDrill}
              className="shrink-0 rounded border border-border-strong px-3 py-1.5 text-sm transition-colors duration-150 hover:bg-surface"
            >
              {t.matches.clearLab}
            </button>
          </div>
        ) : (
          <Filters
            t={t}
            filters={filters}
            onChange={setFilters}
            heroes={heroesPlayed}
            assets={assets}
          />
        )}
        <p className="mt-4 text-sm text-muted" role="status">
          {t.matches.count(num(filtered.length), num(rows.length))}
        </p>
        <MatchTable
          t={t}
          rows={filtered}
          assets={assets}
          selected={open?.matchId ?? null}
          compact={open !== null}
          onOpen={(row, from) => {
            returnFocus.current = from;
            setOpen(row);
          }}
        />
      </div>
      {open && <MatchDrawer key={open.matchId} t={t} row={open} assets={assets} onClose={close} />}
    </div>
  );
}

function Filters({
  t,
  filters,
  onChange,
  heroes,
  assets,
}: {
  t: Dictionary;
  filters: MatchFilters;
  onChange: (f: MatchFilters) => void;
  heroes: number[];
  assets: Assets;
}) {
  const id = useId();
  const select =
    'mt-1 block rounded border border-border-strong bg-surface px-2 py-1.5 text-sm text-ivory';
  return (
    <div className="flex flex-wrap gap-6">
      <div>
        <label htmlFor={`${id}-hero`} className="text-xs text-muted">
          {t.matches.filter.hero}
        </label>
        <select
          id={`${id}-hero`}
          className={select}
          value={filters.hero ?? ''}
          onChange={(e) =>
            onChange({ ...filters, hero: e.target.value === '' ? null : Number(e.target.value) })
          }
        >
          <option value="">{t.matches.filter.allHeroes}</option>
          {heroes.map((h) => (
            <option key={h} value={h}>
              {assets.heroes.get(h)?.name ?? t.meta.unknownHero(String(h))}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-result`} className="text-xs text-muted">
          {t.matches.filter.result}
        </label>
        <select
          id={`${id}-result`}
          className={select}
          value={filters.result}
          onChange={(e) =>
            onChange({ ...filters, result: e.target.value as MatchFilters['result'] })
          }
        >
          <option value="all">{t.matches.filter.allResults}</option>
          <option value="win">{t.matches.outcome.win}</option>
          <option value="loss">{t.matches.outcome.loss}</option>
          <option value="other">{t.matches.filter.otherResults}</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-mode`} className="text-xs text-muted">
          {t.matches.filter.mode}
        </label>
        <select
          id={`${id}-mode`}
          className={select}
          value={filters.mode}
          onChange={(e) => onChange({ ...filters, mode: e.target.value as MatchFilters['mode'] })}
        >
          <option value="normal">{t.matches.filter.normal}</option>
          <option value="all">{t.matches.filter.allModes}</option>
        </select>
      </div>
    </div>
  );
}

function MatchTable({
  t,
  rows,
  assets,
  selected,
  compact,
  onOpen,
}: {
  t: Dictionary;
  rows: MatchRow[];
  assets: Assets;
  selected: number | null;
  /** Tiroir ouvert : seules date, héros et résultat restent (le reste est dans le tiroir). */
  compact: boolean;
  onOpen: (row: MatchRow, from: HTMLElement) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);
  const [active, setActive] = useState(0);
  const pendingFocus = useRef<number | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setViewport(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Liste filtrée : on repart du haut.
  // biome-ignore lint/correctness/useExhaustiveDependencies: réagit au changement de liste uniquement.
  useEffect(() => {
    setActive(0);
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [rows]);

  const columns = compact ? 3 : 7;
  const { start, end } = visibleRows(scrollTop, viewport, ROW_HEIGHT, rows.length, OVERSCAN);

  // La ligne ciblée au clavier est rendue au tour suivant : le focus suit alors.
  useEffect(() => {
    if (pendingFocus.current === null) return;
    const row = scroller.current?.querySelector<HTMLElement>(
      `[data-index="${pendingFocus.current}"]`,
    );
    if (row) {
      row.focus({ preventScroll: true });
      pendingFocus.current = null;
    }
  });

  const moveTo = useCallback(
    (index: number) => {
      const el = scroller.current;
      if (!el || rows.length === 0) return;
      const target = Math.max(0, Math.min(rows.length - 1, index));
      setActive(target);
      pendingFocus.current = target;
      const top = scrollToShow(target, el.scrollTop, el.clientHeight - ROW_HEIGHT, ROW_HEIGHT);
      if (top !== el.scrollTop) el.scrollTop = top;
    },
    [rows.length],
  );

  const onKey = (e: KeyboardEvent<HTMLTableSectionElement>) => {
    const page = Math.max(1, Math.floor(viewport / ROW_HEIGHT) - 1);
    const moves: Record<string, number> = {
      ArrowDown: active + 1,
      ArrowUp: active - 1,
      PageDown: active + page,
      PageUp: active - page,
      Home: 0,
      End: rows.length - 1,
    };
    const next = moves[e.key];
    if (next !== undefined) {
      e.preventDefault();
      moveTo(next);
    } else if (e.key === 'Enter' || e.key === ' ') {
      const row = rows[active];
      if (row) {
        e.preventDefault();
        onOpen(row, e.target as HTMLElement);
      }
    }
  };

  const th = 'sticky top-0 z-10 h-9 bg-ink py-2 pr-4 text-left text-xs font-normal text-muted';
  return (
    <div
      ref={scroller}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="mt-3 h-[calc(100vh-21rem)] min-h-64 overflow-y-auto border-t border-border"
    >
      <table className="w-full table-fixed border-collapse" aria-rowcount={rows.length + 1}>
        <caption className="sr-only">{t.matches.caption}</caption>
        <colgroup>
          <col className="w-36" />
          <col />
          <col className="w-24" />
          {!compact && (
            <>
              <col className="w-28" />
              <col className="w-24" />
              <col className="w-20" />
              <col className="w-36" />
            </>
          )}
        </colgroup>
        <thead>
          <tr aria-rowindex={1}>
            <th scope="col" className={th}>
              {t.matches.col.date}
            </th>
            <th scope="col" className={th}>
              {t.matches.col.hero}
            </th>
            <th scope="col" className={th}>
              {t.matches.col.result}
            </th>
            {!compact && (
              <>
                <th scope="col" className={`${th} text-right`}>
                  {t.matches.col.kda}
                </th>
                <th scope="col" className={`${th} text-right`}>
                  {t.matches.col.netWorth}
                </th>
                <th scope="col" className={`${th} text-right`}>
                  {t.matches.col.duration}
                </th>
                <th scope="col" className={`${th} pl-4`}>
                  {t.matches.col.badge}
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody onKeyDown={onKey}>
          {start > 0 && <Spacer height={start * ROW_HEIGHT} columns={columns} />}
          {rows.slice(start, end).map((row, i) => {
            const index = start + i;
            const hero = assets.heroes.get(row.heroId);
            return (
              <tr
                key={row.matchId}
                data-index={index}
                aria-rowindex={index + 2}
                aria-selected={selected === row.matchId}
                tabIndex={index === active ? 0 : -1}
                onClick={(e) => {
                  setActive(index);
                  onOpen(row, e.currentTarget);
                }}
                onFocus={() => setActive(index)}
                className={`h-9 cursor-pointer border-b border-border transition-colors duration-150 hover:bg-surface/60 ${
                  selected === row.matchId ? 'bg-surface' : ''
                }`}
              >
                <td className="truncate pr-4 text-muted">{dateTime(row.startTime)}</td>
                <td className="truncate pr-4">
                  <span className="flex items-center gap-2">
                    {hero?.icon ? (
                      <img
                        src={hero.icon}
                        alt=""
                        width={20}
                        height={20}
                        className="size-5 rounded-sm"
                      />
                    ) : (
                      <span className="size-5 rounded-sm bg-surface" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      {hero?.name ?? t.meta.unknownHero(String(row.heroId))}
                    </span>
                  </span>
                </td>
                <td className={`truncate pr-4 ${outcomeTone(row.outcome)}`}>
                  {t.matches.outcome[row.outcome]}
                </td>
                {!compact && (
                  <>
                    <td className="pr-4 text-right">{kda(row.kills, row.deaths, row.assists)}</td>
                    <td className="pr-4 text-right">{num(row.netWorth)}</td>
                    <td className="pr-4 text-right">{duration(row.durationS)}</td>
                    <td className="truncate pl-4 text-muted">
                      {badgeText(row.averageBadge, assets.ranks)}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
          {end < rows.length && (
            <Spacer height={(rows.length - end) * ROW_HEIGHT} columns={columns} />
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Hauteur des lignes non rendues, pour garder la barre de défilement juste. */
function Spacer({ height, columns }: { height: number; columns: number }) {
  return (
    <tr>
      {/* colSpan exact : un colSpan plus grand crée des colonnes fantômes qui
          prennent la largeur libre d'un tableau à disposition fixe (WebKitGTK). */}
      <td colSpan={columns} style={{ height, padding: 0 }} />
    </tr>
  );
}

function MatchDrawer({
  t,
  row,
  assets,
  onClose,
}: {
  t: Dictionary;
  row: MatchRow;
  assets: Assets;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    let cancelled = false;
    void appDb()
      .then((db) => loadMatchDetail(db, row))
      .then((d) => {
        if (!cancelled) setDetail(d);
      });
    heading.current?.focus();
    return () => {
      cancelled = true;
    };
  }, [row]);

  const hero = assets.heroes.get(row.heroId);
  const available: [string, boolean][] = [
    [t.matches.data.players, row.hasPlayers],
    [t.matches.data.bans, row.bansKnown],
    [t.matches.data.items, row.hasItems],
    [t.matches.data.detail, row.hasDetail],
  ];

  return (
    <aside
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
      className="view-enter h-[calc(100vh-14rem)] min-h-64 overflow-y-auto border-l border-border pl-6"
    >
      <div className="flex items-start justify-between gap-4">
        <h2
          id={titleId}
          ref={heading}
          tabIndex={-1}
          className="font-display text-2xl font-semibold tracking-[-0.02em]"
        >
          {hero?.name ?? t.meta.unknownHero(String(row.heroId))}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-keyshortcuts="Escape"
          className="rounded border border-border-strong px-2.5 py-1 text-sm transition-colors duration-150 hover:bg-surface"
        >
          {t.matches.close}
        </button>
      </div>
      <p className={`mt-1 ${outcomeTone(row.outcome)}`}>
        {t.matches.outcome[row.outcome]}
        {row.derived && <span className="text-muted"> · {t.matches.derived}</span>}
      </p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        <dt className="text-muted">{t.matches.col.date}</dt>
        <dd>{dateTime(row.startTime)}</dd>
        <dt className="text-muted">{t.matches.col.duration}</dt>
        <dd>{duration(row.durationS)}</dd>
        <dt className="text-muted">{t.matches.col.kda}</dt>
        <dd>{kda(row.kills, row.deaths, row.assists)}</dd>
        <dt className="text-muted">{t.matches.col.netWorth}</dt>
        <dd>{num(row.netWorth)}</dd>
        <dt className="text-muted">{t.matches.col.badge}</dt>
        <dd>{badgeText(row.averageBadge, assets.ranks)}</dd>
        {detail?.averageBadgeTeams.some((b) => b !== null && b > 0) && (
          <>
            <dt className="text-muted">{t.matches.badges}</dt>
            <dd>{detail.averageBadgeTeams.map((b) => badgeText(b, assets.ranks)).join(' · ')}</dd>
          </>
        )}
        <dt className="text-muted">{t.matches.matchId}</dt>
        <dd>{row.matchId}</dd>
      </dl>

      <h3 className="mt-6 text-sm font-medium">{t.matches.available}</h3>
      <ul className="mt-2 text-sm">
        {available.map(([label, ok]) => (
          <li key={label} className={ok ? '' : 'text-muted'}>
            {label} : {ok ? t.matches.yes : t.matches.no}
          </li>
        ))}
      </ul>

      {detail && detail.teams.length > 0 && (
        <>
          <TeamTable
            t={t}
            title={t.matches.myTeam}
            players={detail.teams[0] ?? []}
            assets={assets}
            me={row}
          />
          <TeamTable
            t={t}
            title={t.matches.enemyTeam}
            players={detail.teams[1] ?? []}
            assets={assets}
            me={row}
          />
        </>
      )}
      {detail && detail.teams.length === 0 && (
        <p className="mt-6 text-sm text-muted">{t.matches.noPlayers}</p>
      )}

      {detail && (
        <p className="mt-6 text-sm text-muted">
          {detail.bans === null
            ? t.matches.bansUnknown
            : detail.bans.length === 0
              ? t.matches.noBans
              : t.matches.bans(
                  detail.bans.map((b) => assets.heroes.get(b)?.name ?? String(b)).join(', '),
                )}
        </p>
      )}
    </aside>
  );
}

function TeamTable({
  t,
  title,
  players,
  assets,
  me,
}: {
  t: Dictionary;
  title: string;
  players: Participant[];
  assets: Assets;
  me: MatchRow;
}) {
  return (
    <table className="mt-6 w-full table-fixed border-collapse text-sm">
      <caption className="mb-2 text-left font-medium">{title}</caption>
      <thead className="text-xs text-muted">
        <tr className="border-b border-border">
          <th scope="col" className="py-1.5 pr-2 text-left font-normal">
            {t.matches.col.hero}
          </th>
          <th scope="col" className="w-24 py-1.5 pr-2 text-right font-normal">
            {t.matches.col.kda}
          </th>
          <th scope="col" className="w-16 py-1.5 text-right font-normal">
            {t.matches.col.netWorth}
          </th>
        </tr>
      </thead>
      <tbody>
        {players.map((p) => {
          const isMe = p.heroId === me.heroId && p.team === me.team;
          return (
            <tr key={p.playerSlot} className="border-b border-border">
              <th scope="row" className="truncate py-1.5 pr-2 text-left font-normal">
                {assets.heroes.get(p.heroId)?.name ?? t.meta.unknownHero(String(p.heroId))}
                {isMe && <span className="text-muted"> · {t.matches.you}</span>}
              </th>
              <td className="py-1.5 pr-2 text-right">{kda(p.kills, p.deaths, p.assists)}</td>
              <td className="py-1.5 text-right">{num(Math.round(p.netWorth / 100) / 10)}k</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
