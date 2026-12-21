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

/** Intensité : volume du jour. Bilan : plein si plus de victoires, évidé si plus de défaites. */
function cellStyle(cell: ActivityCell): string {
  if (cell.total === 0) return 'bg-surface border-border-subtle';
  const net = cell.wins - cell.losses;
  const level = cell.total >= 5 ? 2 : cell.total >= 3 ? 1 : 0;
  if (net > 0)
    return ['bg-jade/30 border-jade/30', 'bg-jade/55 border-jade/55', 'bg-jade/85 border-jade/85'][
      level
    ] as string;
  if (net < 0)
    return ['border-rose/45 bg-ink', 'border-rose/70 bg-ink', 'border-rose border-2 bg-ink'][
      level
    ] as string;
  return [
    'bg-muted/25 border-muted/25',
    'bg-muted/45 border-muted/45',
    'bg-muted/65 border-muted/65',
  ][level] as string;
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
    <div>
      <p className="min-h-5 text-[13px] text-muted" role="status" aria-live="polite">
        {hovered
          ? hovered.total === 0
            ? `${fmtDate(hovered.day)} · ${t.overview.activityEmpty}`
            : `${fmtDate(hovered.day)} · ${t.overview.recentCount(String(hovered.wins), String(hovered.losses))} (${t.overview.matchCount(String(hovered.total))})`
          : t.overview.activitySummary(
              grid.totalMatches.toLocaleString(locale()),
              grid.activeDays.toLocaleString(locale()),
              String(weeks),
            )}
      </p>
      <div className="mt-3 overflow-x-auto p-0.5">
        <div className="inline-flex flex-col gap-1">
          <div className="flex gap-1 pl-6.5">
            {monthLabels.map((m, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: colonnes calendaires fixes.
                key={i}
                className="w-5 text-left text-xs whitespace-nowrap text-muted"
              >
                {m ?? ''}
              </span>
            ))}
          </div>
          <div className="flex gap-1.5">
            <div
              aria-hidden="true"
              className="grid w-5 grid-rows-7 gap-1 text-xs leading-5 text-muted"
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
                      <span key={d} className="size-5" aria-hidden="true" />
                    ) : cell.total > 0 && onSelectDay ? (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => onSelectDay(cell)}
                        onMouseEnter={() => setHovered(cell)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(cell)}
                        onBlur={() => setHovered(null)}
                        aria-label={`${fmtDate(cell.day)}${t.common.colon}${t.overview.recentLabel(String(cell.wins), String(cell.losses))}`}
                        className={`size-5 cursor-pointer rounded-[4px] border hover:outline-2 hover:outline-ivory ${cellStyle(cell)}`}
                      />
                    ) : (
                      <span
                        key={cell.iso}
                        title={`${fmtDate(cell.day)} · ${t.overview.activityEmpty}`}
                        className={`size-5 rounded-[4px] border ${cellStyle(cell)}`}
                      />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <footer className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-[3px] bg-jade/55" />
          {t.overview.activityMoreWins}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-[3px] bg-muted/45" />
          {t.overview.activityEven}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-[3px] border border-rose/70" />
          {t.overview.activityMoreLosses}
        </span>
      </footer>
    </div>
  );
}
