// Liste des matchs, virtualisée (docs/03 §4, docs/13 §5) : hauteurs fixes, en-têtes de
// jour, parcours complet au clavier. 10 000 matchs coûtent le même rendu que 50.
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Lineups, MatchRow } from '../matches/data';
import { type DaySummary, groupByDay } from '../matches/days';
import { offsetsOf, scrollToShowAt, visibleRange } from '../matches/virtual';
import { useApp } from './AppContext';
import { clock, date, num, signed } from './format';
import { HeroPortrait } from './ui/HeroPortrait';
import { Outcome } from './ui/MatchMarks';
import { Rail } from './ui/Rail';
import { RankBadge } from './ui/RankBadge';

const OVERSCAN = 10;
const ROW_H = 56;
const DAY_H = 44;
const HEAD_H = 36;

/** Résultat à gauche de la ligne : trait plein ou évidé, doublé du mot. */
const edge = (r: MatchRow) =>
  r.outcome === 'win'
    ? 'bg-jade'
    : r.outcome === 'loss'
      ? 'border border-rose'
      : 'bg-border-strong';

export function MatchTable({
  rows,
  played,
  lineups,
  selected,
  compact,
  onOpen,
}: {
  rows: readonly MatchRow[];
  /** Percentile moyen de chaque match situé. */
  played: ReadonlyMap<number, number>;
  /** Compositions ; null tant qu'elles ne sont pas lues. */
  lineups: Lineups | null;
  selected: number | null;
  /** Compte rendu ouvert à côté : héros, résultat et K/D/A seulement. */
  compact: boolean;
  onOpen: (row: MatchRow) => void;
}) {
  const { t, assets, heroName } = useApp();
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);
  const [active, setActive] = useState(0);
  const pendingFocus = useRef(false);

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

  const show = useCallback(
    (index: number) => {
      const el = scroller.current;
      if (!el) return;
      // L'en-tête collant des colonnes masque le haut : on le retranche.
      const item = itemOf[index] ?? 0;
      const top = scrollToShowAt(offsets, item, el.scrollTop, el.clientHeight - HEAD_H);
      if (top !== el.scrollTop) el.scrollTop = top;
    },
    [itemOf, offsets],
  );

  // Liste filtrée : on repart du haut, ou du match ouvert s'il est dans la liste.
  useEffect(() => {
    const at = selected === null ? -1 : rows.findIndex((r) => r.matchId === selected);
    if (at >= 0) {
      setActive(at);
      show(at);
      return;
    }
    if (selected !== null) return;
    setActive((a) => Math.min(a, Math.max(0, rows.length - 1)));
  }, [rows, selected, show]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: réagit au changement de liste uniquement.
  useEffect(() => {
    if (selected !== null) return;
    setActive(0);
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [rows]);

  // La ligne ciblée au clavier est rendue au tour suivant : le focus suit alors.
  useEffect(() => {
    if (!pendingFocus.current) return;
    const row = scroller.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!row) return;
    row.focus({ preventScroll: true });
    pendingFocus.current = false;
  });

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
      const target = Math.max(0, Math.min(rows.length - 1, next));
      setActive(target);
      pendingFocus.current = true;
      show(target);
    } else if (e.key === 'Enter' || e.key === ' ') {
      const row = rows[active];
      if (!row) return;
      e.preventDefault();
      onOpen(row);
    }
  };

  const { start, end } = visibleRange(offsets, scrollTop, viewport, OVERSCAN);
  const total = offsets[offsets.length - 1] ?? 0;
  const before = offsets[start] ?? 0;
  const after = total - (offsets[end] ?? total);
  const columns = compact ? 2 : 8;
  const c = t.matches.col;
  const th = `sticky top-0 z-10 h-9 bg-ink text-left font-normal text-muted shadow-[inset_0_-1px_0_var(--color-border)]`;
  const cell = 'pr-5';
  return (
    <div
      ref={scroller}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <table className="w-full table-fixed border-collapse" aria-rowcount={items.length + 1}>
        <caption className="sr-only">{t.matches.caption}</caption>
        <colgroup>
          <col className={compact ? undefined : 'w-44 min-[1440px]:w-[13.5rem]'} />
          <col className={compact ? 'w-28' : 'w-28 min-[1440px]:w-32'} />
          {!compact && (
            <>
              <col className="w-28 min-[1440px]:w-32" />
              <col />
              <col className="w-28" />
              <col className="w-16 min-[1440px]:w-20" />
              <col className="w-[11.5rem] max-xl:w-0 min-[1440px]:w-[12.5rem]" />
              <col className="w-20" />
            </>
          )}
        </colgroup>
        <thead className={compact ? 'sr-only' : ''}>
          <tr aria-rowindex={1}>
            <th scope="col" className={`${th} pr-5`}>
              {c.hero}
            </th>
            <th scope="col" className={`${th} pr-5`}>
              {c.result}
            </th>
            {!compact && (
              <>
                <th scope="col" className={`${th} pr-5`}>
                  {c.kda}
                </th>
                <th scope="col" className={`${th} pr-5`} title={t.home.heroPlayHint}>
                  {c.play}
                </th>
                <th scope="col" className={`${th} pr-5 text-right`}>
                  {c.netWorth}
                </th>
                <th scope="col" className={`${th} pr-5`}>
                  {c.badge}
                </th>
                <th scope="col" className={`${th} pr-5 max-xl:hidden`}>
                  {c.lineup}
                </th>
                <th scope="col" className={`${th} pr-2 text-right`}>
                  {c.time}
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody onKeyDown={onKey}>
          {before > 0 && <Spacer height={before} columns={columns} />}
          {items.slice(start, end).map((item, i) => {
            const rowIndex = start + i + 2;
            if (item.kind === 'day')
              return (
                <tr
                  key={`d${item.summary.day}`}
                  aria-rowindex={rowIndex}
                  className="h-11 align-bottom"
                >
                  <th
                    scope="colgroup"
                    colSpan={columns}
                    className="pb-2 text-left text-[13px] font-normal"
                  >
                    <DayTitle day={item.summary} compact={compact} />
                  </th>
                </tr>
              );
            const { row, index } = item;
            const isSelected = selected === row.matchId;
            const play = played.get(row.matchId);
            const enemies = lineups?.get(row.matchId)?.enemies;
            return (
              <tr
                key={row.matchId}
                data-index={index}
                aria-rowindex={rowIndex}
                aria-selected={isSelected}
                tabIndex={index === active ? 0 : -1}
                onClick={() => {
                  setActive(index);
                  onOpen(row);
                }}
                onFocus={() => setActive(index)}
                className={`h-14 cursor-pointer border-t border-border-subtle focus-visible:-outline-offset-2 ${
                  isSelected ? 'bg-raised' : 'hover:bg-surface'
                }`}
              >
                <td className={cell}>
                  <span className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`h-9 w-[3px] shrink-0 rounded-full ${edge(row)}`}
                    />
                    <HeroPortrait hero={assets.heroes.get(row.heroId)} size="row" />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">
                        {heroName(row.heroId)}
                      </span>
                      {compact && (
                        <span className="block text-[13px] text-muted">
                          {row.kills} / {row.deaths} / {row.assists}
                        </span>
                      )}
                    </span>
                  </span>
                </td>
                <td className={`${cell} leading-tight`}>
                  <span className="font-medium">
                    <Outcome outcome={row.outcome} />
                  </span>
                  <span className="block text-[13px] text-muted">
                    {clock(row.durationS)}
                    {row.rankedDelta ? `, ${signed(row.rankedDelta)}` : ''}
                  </span>
                </td>
                {!compact && (
                  <>
                    <td className={`${cell} leading-tight`}>
                      <span className="block text-[15px] font-medium">
                        {row.kills} / {row.deaths} / {row.assists}
                      </span>
                      <span className="block text-[13px] text-muted">{ratio(t, row)}</span>
                    </td>
                    <td className={cell}>
                      {play === undefined ? (
                        <span className="text-faint">–</span>
                      ) : (
                        <span className="flex items-center gap-3">
                          <span className="w-6 text-right font-medium" aria-hidden="true">
                            {num(Math.round(play))}
                          </span>
                          <Rail t={t} value={play} className="max-w-48 flex-1" />
                        </span>
                      )}
                    </td>
                    <td className={`${cell} text-right leading-tight`}>
                      <span className="block">{num(row.netWorth)}</span>
                      <span className="block text-[13px] text-muted">
                        {t.matches.perMin(
                          num(Math.round((row.netWorth * 60) / Math.max(1, row.durationS))),
                        )}
                      </span>
                    </td>
                    <td className={cell}>
                      <RankBadge badge={row.averageBadge} assets={assets} />
                    </td>
                    <td className={`${cell} max-xl:hidden`}>
                      {enemies?.length ? (
                        <span
                          className="flex items-center gap-1"
                          title={enemies.map(heroName).join(', ')}
                        >
                          <span className="sr-only">{enemies.map(heroName).join(', ')}</span>
                          {enemies.slice(0, 6).map((h, k) => (
                            // biome-ignore lint/suspicious/noArrayIndexKey: ordre fixe de la composition.
                            <HeroPortrait key={k} hero={assets.heroes.get(h)} size="sm" />
                          ))}
                        </span>
                      ) : (
                        lineups && <span className="text-faint">–</span>
                      )}
                    </td>
                    <td className="pr-2 text-right text-muted">{date(row.startTime, 'time')}</td>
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

function DayTitle({ day, compact }: { day: DaySummary; compact: boolean }) {
  const { t } = useApp();
  const old = new Date(day.day * 1000).getFullYear() !== new Date().getFullYear();
  return (
    <span className="flex items-baseline gap-3">
      <span className="font-medium first-letter:uppercase">
        {date(day.day, compact ? 'short' : old ? 'long' : 'weekday')}
      </span>
      <span className="text-muted">
        <span aria-hidden="true">{t.home.record(num(day.wins), num(day.losses))}</span>
        <span className="sr-only">{t.matches.dayLabel(num(day.wins), num(day.losses))}</span>
        {day.others > 0 && `, ${t.matches.others(num(day.others))}`}
        {day.rankedDelta ? `, ${t.matches.points(signed(day.rankedDelta))}` : ''}
      </span>
    </span>
  );
}

/** KDA du match ; sans mort, on le dit au lieu d'afficher un infini. */
export function ratio(
  t: ReturnType<typeof useApp>['t'],
  r: { kills: number; deaths: number; assists: number },
): string {
  if (r.deaths === 0) return t.matches.deathless;
  return t.matches.kdaRatio(num((r.kills + r.assists) / r.deaths, 2));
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
