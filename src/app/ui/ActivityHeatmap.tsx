// Calendrier d'activité (faits purs : volume quotidien et bilan V/D exact).
// Jamais d'interprétation : chaque case cliquable ouvre les matchs de ce jour.
import { useMemo, useState } from 'react';
import type { Outcome } from '../../db/schema';
import type { Dictionary } from '../../i18n/fr';
import { type ActivityCell, buildActivityGrid } from '../../overview/activity';

const locale = () => document.documentElement.lang || undefined;
const fmtDate = (s: number) =>
  new Date(s * 1000).toLocaleDateString(locale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
const monthShort = (s: number) =>
  new Date(s * 1000).toLocaleDateString(locale(), { month: 'short' });

function cellStyle(cell: ActivityCell): string {
  if (cell.total === 0) return 'bg-raised/45 border-border-subtle';
  const net = cell.wins - cell.losses;
  // L'intensité reflète le volume, la teinte (douce) le bilan V/D exact du jour.
  const strong = cell.total >= 5;
  const medium = cell.total >= 3;
  if (net > 0) {
    return strong
      ? 'bg-jade/60 border-jade/70'
      : medium
        ? 'bg-jade/38 border-jade/45'
        : 'bg-jade/20 border-jade/30';
  }
  if (net < 0) {
    return strong
      ? 'bg-rose/60 border-rose/70'
      : medium
        ? 'bg-rose/38 border-rose/45'
        : 'bg-rose/20 border-rose/30';
  }
  return strong
    ? 'bg-muted/55 border-muted/60'
    : medium
      ? 'bg-muted/35 border-muted/45'
      : 'bg-muted/20 border-border-strong/50';
}

export function ActivityHeatmap({
  t,
  matches,
  weeks = 16,
  onSelectDay,
}: {
  t: Dictionary;
  matches: readonly { matchId: number; startTime: number; outcome: Outcome }[];
  weeks?: number;
  onSelectDay?: (cell: ActivityCell) => void;
}) {
  const nowSec = useMemo(() => Math.floor(Date.now() / 1000), []);
  const grid = useMemo(() => buildActivityGrid(matches, nowSec, weeks), [matches, nowSec, weeks]);
  const [hovered, setHovered] = useState<ActivityCell | null>(null);

  const monthLabels = useMemo(() => {
    const out: (string | null)[] = [];
    let prev = '';
    for (const col of grid.weeks) {
      const first = col.find((c) => c !== null);
      if (!first) {
        out.push(null);
        continue;
      }
      const m = monthShort(first.day);
      out.push(m !== prev ? m : null);
      prev = m;
    }
    return out;
  }, [grid.weeks]);

  return (
    <section aria-labelledby="activity-title" className="panel p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h2 id="activity-title" className="text-[15px] font-semibold tracking-[-0.02em]">
            {t.overview.activityTitle}
          </h2>
          <p className="text-xs text-muted tabular-nums">
            {t.overview.activitySummary(
              grid.totalMatches.toLocaleString(locale()),
              grid.activeDays.toLocaleString(locale()),
              String(weeks),
            )}
          </p>
        </div>
        <p className="min-h-4 text-xs text-muted tabular-nums" role="status" aria-live="polite">
          {hovered
            ? hovered.total === 0
              ? `${fmtDate(hovered.day)} · ${t.overview.activityEmpty}`
              : `${fmtDate(hovered.day)} · ${t.overview.recentCount(String(hovered.wins), String(hovered.losses))} (${t.overview.matchCount(String(hovered.total))})`
            : t.overview.activityHint}
        </p>
      </header>

      <div className="mt-4 overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1">
          <div className="flex gap-1 pl-6">
            {monthLabels.map((m, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: colonnes calendaires fixes.
                key={i}
                className="w-3.5 text-left font-mono text-[10px] text-faint"
              >
                {m ?? ''}
              </span>
            ))}
          </div>
          <div className="flex gap-1.5">
            <div
              aria-hidden="true"
              className="grid w-4 grid-rows-7 gap-1 font-mono text-[9px] leading-[14px] text-faint"
            >
              <span>{t.overview.weekdays[0]}</span>
              <span />
              <span>{t.overview.weekdays[1]}</span>
              <span />
              <span>{t.overview.weekdays[2]}</span>
              <span />
              <span />
            </div>
            <div className="flex gap-1">
              {grid.weeks.map((col, w) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: colonnes calendaires fixes.
                <div key={w} className="grid grid-rows-7 gap-1">
                  {col.map((cell, d) =>
                    cell === null ? (
                      // biome-ignore lint/suspicious/noArrayIndexKey: cases fixes.
                      <span key={d} className="size-3.5" aria-hidden="true" />
                    ) : cell.total > 0 && onSelectDay ? (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => onSelectDay(cell)}
                        onMouseEnter={() => setHovered(cell)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(cell)}
                        onBlur={() => setHovered(null)}
                        aria-label={`${fmtDate(cell.day)} : ${t.overview.recentLabel(String(cell.wins), String(cell.losses))}`}
                        className={`size-3.5 cursor-pointer rounded-[3px] border transition-transform hover:scale-110 ${cellStyle(cell)}`}
                      />
                    ) : (
                      <span
                        key={cell.iso}
                        title={`${fmtDate(cell.day)} · ${t.overview.activityEmpty}`}
                        className={`size-3.5 rounded-[3px] border ${cellStyle(cell)}`}
                      />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <footer className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-[2px] border border-jade/50 bg-jade/35"
          />
          {t.overview.activityMoreWins}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-[2px] border border-muted/50 bg-muted/35"
          />
          {t.overview.activityEven}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-[2px] border border-rose/50 bg-rose/35"
          />
          {t.overview.activityMoreLosses}
        </span>
      </footer>
    </section>
  );
}
