import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { matchBenchmarks } from '../benchmarks/compute';
import type { Outcome } from '../db/schema';
import type { Dictionary } from '../i18n/fr';
import {
  DEFAULT_FILTERS,
  filterMatches,
  loadMatchDetail,
  type MatchDetail,
  type MatchFilters,
  type MatchRow,
} from '../matches/data';
import { groupByDay } from '../matches/days';
import { offsetsOf, scrollToShowAt, visibleRange } from '../matches/virtual';
import { cellLabel, formatMetric, formatPct } from './BenchmarksView';
import type { Drilldown } from './LabView';
import { BuildTimelinePanel, DeathsAnalysisPanel, EnhancedTeamTable } from './MatchDetailPanels';
import { GameIcon, type GameIconName } from './ui/GameIcon';
import { HeroCombobox } from './ui/HeroCombobox';
import { HeroPortrait } from './ui/HeroPortrait';
import { Icon } from './ui/Icon';
import { RankBadge } from './ui/RankBadge';
import { Segmented } from './ui/Segmented';
import { TablePanelSkeleton } from './ui/Skeleton';
import { type Assets, useAssets, useItemAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';
import { useMatches } from './useMatches';

type Props = {
  t: Dictionary;
  importState: ImportState;
  drill: Drilldown | null;
  onClearDrill: () => void;
  /** Match à ouvrir à l'arrivée (depuis la Vue d'ensemble, Repères ou Palette), puis oublié. */
  focus?: number | null;
  onFocused?: () => void;
  /** Ouvre le dossier d'un héros depuis le tableau de scores ou l'en-tête. */
  onOpenHero?: (heroId: number) => void;
};

const OVERSCAN = 10;

const locale = () => document.documentElement.lang || undefined;
const num = (v: number) => v.toLocaleString(locale());
const kda = (k: number, d: number, a: number) => `${k} / ${d} / ${a}`;
const duration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;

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
/** Liseré haut du tiroir : le résultat, doublé du mot dans la pastille. */
const outcomeTop = (o: Outcome) =>
  o === 'win'
    ? 'shadow-[inset_0_3px_0_var(--color-jade)]'
    : o === 'loss'
      ? 'shadow-[inset_0_3px_0_var(--color-rose)]'
      : 'shadow-[inset_0_3px_0_var(--color-border-strong)]';
const outcomePill = (o: Outcome) =>
  o === 'win'
    ? 'bg-jade-tint text-jade'
    : o === 'loss'
      ? 'bg-rose-tint text-rose'
      : 'bg-elevated text-muted';
const outcomeTone = (o: Outcome) =>
  o === 'win' ? 'text-jade' : o === 'loss' ? 'text-rose' : 'text-muted';
/** Bande de résultat à gauche de la ligne, doublée du mot (la couleur ne porte rien seule). */
const outcomeEdge = (o: Outcome) =>
  o === 'win'
    ? 'shadow-[inset_3px_0_0_var(--color-jade)]'
    : o === 'loss'
      ? 'shadow-[inset_3px_0_0_var(--color-rose)]'
      : 'shadow-[inset_3px_0_0_var(--color-border-strong)]';
const clock = (s: number) =>
  new Date(s * 1000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
/** « samedi 12 décembre », année ajoutée si ce n'est pas l'année en cours. */
const dayTitle = (s: number) => {
  const d = new Date(s * 1000);
  const text = d.toLocaleDateString(locale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function MatchesView({
  t,
  importState,
  drill,
  onClearDrill,
  focus = null,
  onFocused,
  onOpenHero,
}: Props) {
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
      focus={focus}
      onFocused={onFocused}
      onOpenHero={onOpenHero}
    />
  );
}

function MatchesBody({
  t,
  accountId,
  dataVersion,
  drill,
  onClearDrill,
  focus,
  onFocused,
  onOpenHero,
}: {
  t: Dictionary;
  accountId: number;
  dataVersion: string;
  drill: Drilldown | null;
  onClearDrill: () => void;
  focus: number | null;
  onFocused: (() => void) | undefined;
  onOpenHero: ((heroId: number) => void) | undefined;
}) {
  const rows = useMatches(accountId, dataVersion);
  const assets = useAssets();
  const [filters, setFilters] = useState<MatchFilters>(DEFAULT_FILTERS);
  const [open, setOpen] = useState<MatchRow | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: ouvert une fois, à l'arrivée des données.
  useEffect(() => {
    if (focus === null || !rows) return;
    const row = rows.find((r) => r.matchId === focus);
    if (row) setOpen(row);
    onFocused?.();
  }, [focus, rows]);

  // Depuis le Lab, Meta ou Vue d'ensemble : exactement les matchs de la ligne, sans autre filtre.
  const filtered = useMemo(() => {
    if (!rows) return [];
    if (drill) {
      const ids = new Set(drill.ids);
      return rows.filter((r) => ids.has(r.matchId));
    }
    return filterMatches(rows, filters);
  }, [rows, filters, drill]);

  const heroCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const r of rows ?? []) counts.set(r.heroId, (counts.get(r.heroId) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  if (!rows) return <TablePanelSkeleton label={t.meta.loading} rows={10} />;
  if (rows.length === 0) return <p className="mt-10 text-muted">{t.matches.none}</p>;

  const close = () => {
    setOpen(null);
    returnFocus.current?.focus();
  };

  return (
    <div
      className={`mt-6 grid gap-8 ${open ? 'grid-cols-1 min-[1180px]:grid-cols-[minmax(0,1fr)_27.5rem]' : 'grid-cols-1'}`}
    >
      <div className="min-w-0">
        {drill ? (
          <div className="panel flex items-center justify-between gap-6 border-l-2 border-l-ivory px-5 py-3">
            <p className="max-w-2xl">
              <span className="text-muted">
                {drill.source === 'meta'
                  ? t.matches.fromMeta
                  : drill.source === 'overview'
                    ? t.matches.fromOverview
                    : drill.source === 'hero'
                      ? t.matches.fromHero
                      : t.matches.fromLab}
              </span>{' '}
              {drill.label}
            </p>
            <button type="button" onClick={onClearDrill} className="btn shrink-0">
              {t.matches.clearLab}
            </button>
          </div>
        ) : (
          <Filters
            t={t}
            filters={filters}
            onChange={setFilters}
            heroes={heroCounts}
            assets={assets}
          />
        )}
        <p className="mt-4 text-xs text-muted" role="status">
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
      {open && (
        <MatchDrawer
          key={open.matchId}
          t={t}
          row={open}
          accountId={accountId}
          assets={assets}
          onClose={close}
          onOpenHero={onOpenHero}
        />
      )}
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
  heroes: [number, number][];
  assets: Assets;
}) {
  const options = useMemo(
    () =>
      heroes.map(([h, count]) => ({
        id: h,
        name: assets.heroes.get(h)?.name ?? t.meta.unknownHero(String(h)),
        hero: assets.heroes.get(h),
        count,
      })),
    [heroes, assets.heroes, t.meta],
  );
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
      <HeroCombobox
        label={t.matches.filter.hero}
        value={filters.hero}
        options={options}
        allLabel={t.matches.filter.allHeroes}
        searchPlaceholder={t.common.searchHero}
        noResultLabel={t.common.noHeroMatch}
        onChange={(hero) => onChange({ ...filters, hero })}
      />
      <Segmented
        label={t.matches.filter.result}
        value={filters.result}
        onChange={(result) => onChange({ ...filters, result })}
        options={[
          { value: 'all', label: t.matches.filter.allResults },
          { value: 'win', label: t.matches.outcome.win },
          { value: 'loss', label: t.matches.outcome.loss },
          { value: 'other', label: t.matches.filter.otherShort },
        ]}
      />
      <Segmented
        label={t.matches.filter.mode}
        value={filters.mode}
        onChange={(mode) => onChange({ ...filters, mode })}
        options={[
          { value: 'normal', label: t.matches.filter.normal },
          { value: 'all', label: t.matches.filter.allModes },
        ]}
      />
    </div>
  );
}

const ROW_H = 56;
const DAY_H = 44;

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
  /** Tiroir ouvert : héros, résultat et K/D/A seulement (le reste est dans le tiroir). */
  compact: boolean;
  onOpen: (row: MatchRow, from: HTMLElement) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);
  const [active, setActive] = useState(0);
  const pendingFocus = useRef<number | null>(null);

  // En-têtes de jour et lignes de match, hauteurs fixes par type.
  const { items, offsets, itemOf } = useMemo(() => {
    const items = groupByDay(rows);
    const itemOf: number[] = [];
    items.forEach((it, i) => {
      if (it.kind === 'match') itemOf[it.index] = i;
    });
    return {
      items,
      offsets: offsetsOf(items.map((it) => (it.kind === 'day' ? DAY_H : ROW_H))),
      itemOf,
    };
  }, [rows]);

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
  const { start, end } = visibleRange(offsets, scrollTop, viewport, OVERSCAN);
  const total = offsets[offsets.length - 1] ?? 0;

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
      // L'en-tête collant des colonnes masque le haut : on le retranche.
      const item = itemOf[target] ?? 0;
      const top = scrollToShowAt(offsets, item, el.scrollTop, el.clientHeight - HEAD_H);
      if (top !== el.scrollTop) el.scrollTop = top;
    },
    [rows.length, itemOf, offsets],
  );

  const onKey = (e: KeyboardEvent<HTMLTableSectionElement>) => {
    const page = Math.max(1, Math.floor(viewport / ROW_H) - 1);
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

  const th = 'sticky top-0 z-10 h-9 bg-surface pr-4 text-left text-xs font-normal text-faint';
  const before = offsets[start] ?? 0;
  const after = total - (offsets[end] ?? total);
  return (
    <div
      ref={scroller}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="panel mt-3 h-[calc(100vh-13.5rem)] min-h-64 overflow-y-auto px-1 pb-1"
    >
      <table className="w-full table-fixed border-collapse" aria-rowcount={items.length + 1}>
        <caption className="sr-only">{t.matches.caption}</caption>
        <colgroup>
          <col className={compact ? undefined : 'w-52'} />
          <col className="w-32" />
          <col className="w-32" />
          {!compact && (
            <>
              <col className="w-28" />
              <col className="w-24" />
              <col />
              <col className="w-24" />
            </>
          )}
        </colgroup>
        <thead>
          <tr aria-rowindex={1} className="shadow-[inset_0_-1px_0_var(--color-border)]">
            <th scope="col" className={`${th} pl-4`}>
              {t.matches.col.hero}
            </th>
            <th scope="col" className={th}>
              {t.matches.col.result}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {t.matches.col.kda}
            </th>
            {!compact && (
              <>
                <th scope="col" className={`${th} text-right`}>
                  <IconLabel icon="souls" label={t.matches.col.netWorth} />
                </th>
                <th scope="col" className={`${th} pl-4`}>
                  <IconLabel icon="ranked" label={t.matches.col.badge} />
                </th>
                <th scope="col" className={`${th} hidden xl:table-cell`}>
                  {t.matches.col.lineup}
                </th>
                <th scope="col" className={`${th} text-right`}>
                  {t.matches.col.time}
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody onKeyDown={onKey}>
          {before > 0 && <Spacer height={before} columns={columns} />}
          {items.slice(start, end).map((item, i) => {
            const rowIndex = start + i + 2;
            if (item.kind === 'day') {
              const s = item.summary;
              return (
                <tr key={`d${s.day}`} aria-rowindex={rowIndex} className="h-11 align-bottom">
                  <th
                    scope="colgroup"
                    colSpan={columns}
                    className="pb-2 pl-4 text-left text-[13px] font-medium"
                  >
                    {dayTitle(s.day)}
                    <span className="ml-3 inline-flex rounded-full bg-raised px-2 py-0.5 text-xs font-medium tabular-nums">
                      <span aria-hidden="true">
                        <span className="text-jade">
                          {num(s.wins)} {t.overview.winShort}
                        </span>
                        <span className="text-muted"> · </span>
                        <span className="text-rose">
                          {num(s.losses)} {t.overview.lossShort}
                        </span>
                        {s.others > 0 && (
                          <span className="text-muted">
                            {' · '}
                            {t.matches.others(num(s.others))}
                          </span>
                        )}
                      </span>
                      <span className="sr-only">
                        {t.matches.dayLabel(num(s.wins), num(s.losses))}
                      </span>
                    </span>
                    {s.rankedDelta !== null && s.rankedDelta !== 0 && (
                      <span
                        className={`ml-2 inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                          s.rankedDelta > 0 ? 'bg-jade-tint text-jade' : 'bg-rose-tint text-rose'
                        }`}
                      >
                        {signed(s.rankedDelta)} pts
                      </span>
                    )}
                  </th>
                </tr>
              );
            }
            const { row, index } = item;
            const hero = assets.heroes.get(row.heroId);
            const isSelected = selected === row.matchId;
            return (
              <tr
                key={row.matchId}
                data-index={index}
                aria-rowindex={rowIndex}
                aria-selected={isSelected}
                tabIndex={index === active ? 0 : -1}
                onClick={(e) => {
                  setActive(index);
                  onOpen(row, e.currentTarget);
                }}
                onFocus={() => setActive(index)}
                className={`group h-14 cursor-pointer border-t border-border-subtle transition-colors duration-150 focus-visible:-outline-offset-2 ${
                  isSelected ? 'bg-raised' : 'hover:bg-raised/60'
                }`}
              >
                <td className={`truncate pr-4 pl-4 ${outcomeEdge(row.outcome)}`}>
                  <span className="flex items-center gap-3">
                    <HeroPortrait hero={hero} size="row" />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">
                        {hero?.name ?? t.meta.unknownHero(String(row.heroId))}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="pr-4 leading-tight">
                  <span className="flex items-center gap-1.5">
                    <span className={`text-[13px] font-medium ${outcomeTone(row.outcome)}`}>
                      {t.matches.outcome[row.outcome]}
                    </span>
                    {row.rankedDelta !== null && row.rankedDelta !== 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          row.rankedDelta > 0 ? 'text-jade' : 'text-rose'
                        }`}
                      >
                        {signed(row.rankedDelta)}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <GameIcon name="duration" className="size-2.5" />
                    {duration(row.durationS)}
                  </span>
                </td>
                <td className="pr-4 text-right leading-tight">
                  <span className="block text-[15px] font-semibold tracking-[-0.01em]">
                    {row.kills}
                    <Slash />
                    {row.deaths}
                    <Slash />
                    {row.assists}
                  </span>
                  <span className="block text-xs text-muted">{ratio(t, row)}</span>
                </td>
                {!compact && (
                  <>
                    <td className="pr-4 text-right leading-tight">
                      <span className="flex items-center justify-end gap-1 text-[13px]">
                        <GameIcon name="souls" className="h-3 w-2 text-muted" />
                        {num(row.netWorth)}
                      </span>
                      <span className="block text-xs text-muted">
                        {t.matches.perMin(
                          num(Math.round((row.netWorth * 60) / Math.max(1, row.durationS))),
                        )}
                      </span>
                    </td>
                    <td className="pr-4 pl-4 text-[13px]">
                      <RankBadge badge={row.averageBadge} assets={assets} />
                    </td>
                    <td className="hidden pr-4 xl:table-cell">
                      {row.enemies && row.enemies.length > 0 ? (
                        <div className="flex items-center gap-1" aria-hidden="true">
                          {row.enemies.slice(0, 6).map((hid) => (
                            <HeroPortrait key={hid} hero={assets.heroes.get(hid)} size="sm" />
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-faint">–</span>
                      )}
                    </td>
                    <td className="pr-4 text-right text-[13px] text-muted">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        {clock(row.startTime)}
                        <Icon
                          name="chevronRight"
                          className="size-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100"
                        />
                      </span>
                    </td>
                  </>
                )}
              </tr>
            );
          })}
          {after > 0 && <Spacer height={after} columns={columns} />}
        </tbody>
      </table>
    </div>
  );
}

const HEAD_H = 32;

/** En-tête en icône du jeu ; le libellé reste lu par les lecteurs d'écran et en infobulle. */
function IconLabel({ icon, label }: { icon: GameIconName; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 align-middle" title={label}>
      <GameIcon name={icon} className="size-3.5" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Séparateur discret du K/D/A : le chiffre reste le point d'entrée. */
function Slash() {
  return <span className="px-1 font-normal text-faint">/</span>;
}

/** KDA du match ; sans mort, on le dit au lieu d'afficher un infini. */
function ratio(t: Dictionary, r: { kills: number; deaths: number; assists: number }) {
  if (r.deaths === 0) return t.matches.deathless;
  return t.matches.kdaRatio(
    ((r.kills + r.assists) / r.deaths).toLocaleString(locale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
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

type DrawerTab = 'summary' | 'build' | 'deaths';
const DRAWER_TABS: readonly DrawerTab[] = ['summary', 'build', 'deaths'];

function MatchDrawer({
  t,
  row,
  accountId,
  assets,
  onClose,
  onOpenHero,
}: {
  t: Dictionary;
  row: MatchRow;
  accountId: number;
  assets: Assets;
  onClose: () => void;
  onOpenHero: ((heroId: number) => void) | undefined;
}) {
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [tab, setTab] = useState<DrawerTab>('summary');
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const itemCatalog = useItemAssets();
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const tabId = useId();

  useEffect(() => {
    let cancelled = false;
    setTab('summary');
    setCopied(false);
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

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(String(row.matchId));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Presse-papiers indisponible
    }
  };

  const hero = assets.heroes.get(row.heroId);
  const available: [string, boolean][] = [
    [t.matches.data.players, row.hasPlayers],
    [t.matches.data.bans, row.bansKnown],
    [t.matches.data.items, row.hasItems],
    [t.matches.data.detail, row.hasDetail],
  ];
  const maxSouls = Math.max(
    1,
    ...(detail?.teams.flatMap((team) => team.map((p) => p.netWorth)) ?? [row.netWorth]),
  );

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = DRAWER_TABS.indexOf(tab);
    const next =
      DRAWER_TABS[
        (idx + (e.key === 'ArrowRight' ? 1 : DRAWER_TABS.length - 1)) % DRAWER_TABS.length
      ] ?? 'summary';
    setTab(next);
    document.getElementById(`${tabId}-${next}`)?.focus();
  };

  return (
    <aside
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
      className={`view-enter fixed top-0 right-0 bottom-0 z-20 overflow-y-auto border-l border-border bg-surface shadow-[-16px_0_40px_rgb(0_0_0/0.4)] transition-[width] duration-150 ${
        expanded ? 'w-[min(92vw,60rem)]' : 'w-[27.5rem]'
      }`}
    >
      <header
        className={`relative overflow-hidden border-b border-border bg-raised px-6 pt-6 pb-5 ${outcomeTop(row.outcome)}`}
      >
        {hero?.card && (
          <img
            src={hero.card}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -top-4 right-0 h-56 w-44 object-cover opacity-[0.12] [mask-image:linear-gradient(to_left,black_20%,transparent_100%)]"
          />
        )}
        <div className="relative flex items-start gap-4">
          <HeroPortrait hero={hero} size="lg" />
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              ref={heading}
              tabIndex={-1}
              className="truncate text-2xl font-semibold tracking-[-0.035em]"
            >
              {onOpenHero ? (
                <button
                  type="button"
                  onClick={() => onOpenHero(row.heroId)}
                  className="hover:underline"
                >
                  {hero?.name ?? t.meta.unknownHero(String(row.heroId))}
                </button>
              ) : (
                (hero?.name ?? t.meta.unknownHero(String(row.heroId)))
              )}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${outcomePill(row.outcome)}`}
              >
                {t.matches.outcome[row.outcome]}
              </span>
              {row.rankedDelta !== null && row.rankedDelta !== 0 && (
                <span
                  className={`font-mono text-xs font-medium tabular-nums ${
                    row.rankedDelta > 0 ? 'text-jade' : 'text-rose'
                  }`}
                >
                  {signed(row.rankedDelta)} pts
                </span>
              )}
              <span className="text-muted">{dateTime(row.startTime)}</span>
            </p>
            {row.derived && <p className="text-xs text-muted">{t.matches.derived}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? t.matches.collapseDrawer : t.matches.expandDrawer}
              aria-label={expanded ? t.matches.collapseDrawer : t.matches.expandDrawer}
              className="btn px-2"
            >
              <Icon name={expanded ? 'collapse' : 'expand'} className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-keyshortcuts="Escape"
              className="btn shrink-0"
            >
              {t.matches.close}
            </button>
          </div>
        </div>
        <dl className="relative mt-5 grid grid-cols-3 gap-2">
          <Stat
            label={t.matches.col.kda}
            value={kda(row.kills, row.deaths, row.assists)}
            detail={ratio(t, row)}
          />
          <Stat
            label={t.matches.col.netWorth}
            icon="souls"
            value={num(row.netWorth)}
            detail={t.matches.perMin(
              num(Math.round((row.netWorth * 60) / Math.max(1, row.durationS))),
            )}
          />
          <Stat label={t.matches.col.duration} icon="duration" value={duration(row.durationS)} />
        </dl>
      </header>

      {/* Onglets internes du tiroir : Résumé & Équipes | Build & Objets | Morts & Survie */}
      <div
        role="tablist"
        aria-label={t.matches.tabsLabel}
        className="flex gap-1 border-b border-border bg-surface px-6 pt-2"
      >
        {DRAWER_TABS.map((key) => {
          const active = tab === key;
          const badge =
            key === 'build' && detail && detail.items.length > 0
              ? detail.items.length
              : key === 'deaths' && detail && detail.deaths.length > 0
                ? detail.deaths.length
                : null;
          return (
            <button
              key={key}
              id={`${tabId}-${key}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(key)}
              onKeyDown={onTabKey}
              className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] transition-colors ${
                active
                  ? 'border-ivory font-medium text-ivory'
                  : 'border-transparent text-muted hover:text-ivory'
              }`}
            >
              <span>{t.matches.tabs[key]}</span>
              {badge !== null && (
                <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-[10px] text-muted tabular-nums">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="px-6 pb-8">
        {tab === 'summary' && (
          <>
            <MatchBenchmarks t={t} accountId={accountId} matchId={row.matchId} assets={assets} />

            <dl className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-1.5 text-[13px]">
              <dt className="text-muted">{t.matches.col.badge}</dt>
              <dd>
                <RankBadge badge={row.averageBadge} assets={assets} size="sm" withName />
              </dd>
              {detail?.averageBadgeTeams.some((b) => b !== null && b > 0) && (
                <>
                  <dt className="text-muted">{t.matches.badges}</dt>
                  <dd className="flex flex-wrap gap-x-4">
                    {detail.averageBadgeTeams.map((b, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: deux équipes, ordre fixe.
                      <RankBadge key={i} badge={b} assets={assets} size="sm" withName />
                    ))}
                  </dd>
                </>
              )}
              <dt className="text-muted">{t.matches.matchId}</dt>
              <dd className="flex items-center gap-2 font-mono text-xs">
                <span>{row.matchId}</span>
                <button
                  type="button"
                  onClick={() => void copyId()}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:bg-raised hover:text-ivory"
                >
                  <Icon
                    name={copied ? 'check' : 'copy'}
                    className={`size-3 ${copied ? 'text-jade' : ''}`}
                  />
                  {copied ? t.common.copied : t.common.copy}
                </button>
              </dd>
              <dt className="text-muted">{t.matches.available}</dt>
              <dd>
                <ul className="flex flex-wrap gap-x-3">
                  {available.map(([label, ok]) => (
                    <li key={label} className={ok ? '' : 'text-faint line-through'}>
                      {label}
                      <span className="sr-only"> : {ok ? t.matches.yes : t.matches.no}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </dl>

            {detail && detail.teams.length > 0 && (
              <div className={expanded ? 'grid gap-6 md:grid-cols-2' : undefined}>
                <EnhancedTeamTable
                  t={t}
                  title={t.matches.myTeam}
                  players={detail.teams[0] ?? []}
                  maxSouls={maxSouls}
                  assets={assets}
                  me={row}
                  expanded={expanded}
                  onHero={onOpenHero}
                />
                <EnhancedTeamTable
                  t={t}
                  title={t.matches.enemyTeam}
                  players={detail.teams[1] ?? []}
                  maxSouls={maxSouls}
                  assets={assets}
                  me={row}
                  expanded={expanded}
                  onHero={onOpenHero}
                />
              </div>
            )}
            {detail && detail.teams.length === 0 && (
              <p className="mt-6 text-[13px] text-muted">{t.matches.noPlayers}</p>
            )}

            {detail && (
              <p className="mt-6 text-[13px] text-muted">
                {detail.bans === null
                  ? t.matches.bansUnknown
                  : detail.bans.length === 0
                    ? t.matches.noBans
                    : t.matches.bans(
                        detail.bans.map((b) => assets.heroes.get(b)?.name ?? String(b)).join(', '),
                      )}
              </p>
            )}
          </>
        )}

        {tab === 'build' && (
          <BuildTimelinePanel
            t={t}
            row={row}
            items={detail?.items ?? []}
            catalog={itemCatalog}
            expanded={expanded}
          />
        )}

        {tab === 'deaths' && (
          <DeathsAnalysisPanel
            t={t}
            row={row}
            deaths={detail?.deaths ?? []}
            teams={detail?.teams ?? []}
            assets={assets}
            expanded={expanded}
          />
        )}
      </div>
    </aside>
  );
}

/** Repères du match (docs/07 §3) : chaque statistique située parmi les joueurs du même héros. */
function MatchBenchmarks({
  t,
  accountId,
  matchId,
  assets,
}: {
  t: Dictionary;
  accountId: number;
  matchId: number;
  assets: Assets;
}) {
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'done'; value: Awaited<ReturnType<typeof matchBenchmarks>> }
  >({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    void appDb()
      .then((db) => matchBenchmarks(db, accountId, matchId, { now: Date.now() }))
      .then(
        (value) => !cancelled && setState({ status: 'done', value }),
        () => !cancelled && setState({ status: 'done', value: null }),
      );
    return () => {
      cancelled = true;
    };
  }, [accountId, matchId]);

  return (
    <section aria-label={t.bench.matchTitle} className="border-b border-border py-4">
      <h3 className="field-label">{t.bench.matchTitle}</h3>
      {state.status === 'loading' ? (
        <p className="text-[13px] text-muted">{t.bench.matchLoading}</p>
      ) : state.value === null ? (
        <p className="text-[13px] text-muted">{t.bench.matchNone}</p>
      ) : (
        <>
          <ul className="mt-1 space-y-1.5 text-[13px]">
            {state.value.points.map((p) => (
              <li
                key={p.metric}
                className="grid grid-cols-[minmax(0,1fr)_4.5rem_4rem_2.25rem] items-center gap-x-2"
              >
                <span className="truncate text-muted">{t.bench.metricShort[p.metric]}</span>
                <span className="text-right tabular-nums">{formatMetric(p.metric, p.value)}</span>
                <svg width="64" height="10" aria-hidden="true" className="block">
                  <line x1="0" x2="64" y1="5" y2="5" stroke="var(--color-border)" strokeWidth="2" />
                  <line x1="32" x2="32" y1="0" y2="10" stroke="var(--color-border-strong)" />
                  <circle cx={(p.pct / 100) * 60 + 2} cy="5" r="3" fill="var(--color-ivory)" />
                </svg>
                <span className="text-right tabular-nums">
                  <span className="sr-only">{t.bench.col.better} </span>
                  {formatPct(p.pct)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            {t.bench.matchNote(cellLabel(state.value.cell, assets))}
          </p>
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail?: string;
  icon?: GameIconName;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-xs text-muted">
        {icon && <GameIcon name={icon} className="size-3" />}
        {label}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tracking-[-0.01em]">{value}</dd>
      {detail && <dd className="text-xs text-muted">{detail}</dd>}
    </div>
  );
}
