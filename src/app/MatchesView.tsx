// Vue Matchs (docs/03, docs/13 §5) : la liste, ses filtres, et le compte rendu du match
// ouvert à côté. Un clic venu d'ailleurs (« drill ») montre exactement ses matchs.
import { useMemo, useState } from 'react';
import {
  DEFAULT_FILTERS,
  filterMatches,
  type Lineups,
  type MatchFilters,
  type MatchRow,
} from '../matches/data';
import { useApp } from './AppContext';
import { num } from './format';
import { MatchReport } from './MatchReport';
import { MatchTable } from './MatchTable';
import type { Place } from './navigation';
import { HeroCombobox } from './ui/HeroCombobox';
import { LinkButton, PageHeader } from './ui/Page';
import { PeriodControl } from './ui/PeriodControl';
import { Segmented } from './ui/Segmented';
import { Notice, Pending } from './ui/States';
import { useBench } from './useBench';
import { useLineups } from './useLineups';

const NO_ROWS: MatchRow[] = [];
const NO_PLAY: ReadonlyMap<number, number> = new Map();

export default function MatchesView({ place }: { place: Place }) {
  const { t, matches, since, period, setPeriod, open } = useApp();
  const rows = matches.status === 'ready' ? matches.value : NO_ROWS;
  const filters = place.filters ?? DEFAULT_FILTERS;
  const { drill } = place;
  const bench = useBench();
  const known = useLineups();
  const lineups = known.status === 'ready' ? known.value : null;
  const played = useMemo(
    () =>
      bench.status === 'ready'
        ? new Map(
            bench.value.scored.flatMap((s) =>
              s.overall === null ? [] : [[s.matchId, s.overall] as const],
            ),
          )
        : NO_PLAY,
    [bench],
  );

  const shown = useMemo(() => {
    if (drill) {
      const ids = new Set(drill.ids);
      return rows.filter((r) => ids.has(r.matchId));
    }
    const inPeriod = since === null ? rows : rows.filter((r) => r.startTime >= since);
    return filterMatches(inPeriod, filters, lineups ?? undefined);
  }, [rows, drill, filters, since, lineups]);

  const at = place.match ? rows.find((r) => r.matchId === place.match) : undefined;
  const setMatch = (match: number | null) => open.update({ match });
  const table = (compact: boolean) => (
    <MatchTable
      rows={shown}
      played={played}
      lineups={lineups}
      selected={at?.matchId ?? null}
      compact={compact}
      onOpen={(row) => setMatch(row.matchId)}
    />
  );
  const count = <span role="status">{t.matches.count(num(shown.length), num(rows.length))}</span>;

  if (at) {
    const i = shown.findIndex((r) => r.matchId === at.matchId);
    const step = (d: number) => {
      const next = shown[i + d];
      return i < 0 || !next ? null : () => setMatch(next.matchId);
    };
    return (
      <div data-split className="grid h-screen grid-cols-[19.5rem_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col border-r border-border pt-8 pl-6">
          <h1 id="view-title" className="text-[17px] leading-6 font-semibold tracking-[-0.02em]">
            {t.nav.matches}
          </h1>
          <p className="pb-2 text-[13px] text-muted">{count}</p>
          {table(true)}
        </div>
        <MatchReport
          key={at.matchId}
          row={at}
          newer={step(-1)}
          older={step(1)}
          onClose={() => setMatch(null)}
        />
      </div>
    );
  }

  return (
    <div data-fill className="flex h-[calc(100vh-2rem)] flex-col">
      <PageHeader
        title={t.nav.matches}
        subtitle={drill ? undefined : t.views.matches}
        actions={drill ? undefined : <PeriodControl />}
      />
      {matches.status !== 'ready' ? (
        <Pending t={t} resource={matches} rows={10} />
      ) : rows.length === 0 ? (
        <Notice title={t.matches.none} />
      ) : (
        <>
          {drill ? (
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
              <p className="text-[15px] font-medium first-letter:uppercase">{drill.label}</p>
              <button
                type="button"
                onClick={() => open.update({ drill: undefined })}
                className="btn"
              >
                {t.matches.clearDrill}
              </button>
            </div>
          ) : (
            <Filters filters={filters} rows={rows} lineups={lineups} />
          )}
          <p className="pb-1 text-[13px] text-muted">{count}</p>
          {shown.length === 0 ? (
            <Notice
              title={t.matches.nothing}
              action={
                period === 'all'
                  ? {
                      label: t.matches.filter.reset,
                      onClick: () => open.update({ filters: DEFAULT_FILTERS }),
                    }
                  : { label: t.states.widen, onClick: () => setPeriod('all') }
              }
            >
              {t.matches.nothingBody}
            </Notice>
          ) : (
            table(false)
          )}
        </>
      )}
    </div>
  );
}

const MORE = ['ally', 'enemy', 'duration', 'lead'] as const;

function Filters({
  filters,
  rows,
  lineups,
}: {
  filters: MatchFilters;
  rows: readonly MatchRow[];
  lineups: Lineups | null;
}) {
  const { t, assets, heroName, open } = useApp();
  const f = t.matches.filter;
  const set = (patch: Partial<MatchFilters>) => open.update({ filters: { ...filters, ...patch } });
  const active = MORE.filter((k) => filters[k] !== DEFAULT_FILTERS[k]).length;
  const [more, setMore] = useState(active > 0);

  const options = useMemo(() => {
    const count = (of: (r: MatchRow) => readonly number[]) => {
      const n = new Map<number, number>();
      for (const r of rows) for (const h of of(r)) n.set(h, (n.get(h) ?? 0) + 1);
      return [...n]
        .sort((a, b) => b[1] - a[1])
        .map(([id, count]) => ({ id, count, name: heroName(id), hero: assets.heroes.get(id) }));
    };
    return {
      mine: count((r) => [r.heroId]),
      ally: count((r) => lineups?.get(r.matchId)?.allies ?? []),
      enemy: count((r) => lineups?.get(r.matchId)?.enemies ?? []),
    };
  }, [rows, lineups, assets.heroes, heroName]);

  const hero = (label: string, key: 'hero' | 'ally' | 'enemy', list: typeof options.mine) => (
    <HeroCombobox
      label={label}
      value={filters[key]}
      options={list}
      allLabel={f.allHeroes}
      searchPlaceholder={t.common.searchHero}
      noResultLabel={t.common.noHeroMatch}
      onChange={(id) => set({ [key]: id })}
    />
  );
  return (
    <div className="space-y-4 pb-5">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        {hero(f.hero, 'hero', options.mine)}
        <Segmented
          label={f.result}
          value={filters.result}
          onChange={(result) => set({ result })}
          options={[
            { value: 'all', label: f.allResults },
            { value: 'win', label: t.matches.outcome.win },
            { value: 'loss', label: t.matches.outcome.loss },
            { value: 'other', label: f.otherShort, title: f.otherResults },
          ]}
        />
        <Segmented
          label={f.mode}
          value={filters.mode}
          onChange={(mode) => set({ mode })}
          options={[
            { value: 'normal', label: f.normal },
            { value: 'all', label: f.allModes },
          ]}
        />
        <button
          type="button"
          className="btn h-9"
          aria-expanded={more}
          aria-controls="more-filters"
          onClick={() => setMore((v) => !v)}
        >
          {active ? f.moreActive(num(active)) : f.more}
        </button>
        {JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS) && (
          <span className="flex h-9 items-center">
            <LinkButton icon={null} onClick={() => open.update({ filters: DEFAULT_FILTERS })}>
              {f.reset}
            </LinkButton>
          </span>
        )}
      </div>
      {more && (
        <div id="more-filters" className="flex flex-wrap items-end gap-x-5 gap-y-3">
          {hero(f.ally, 'ally', options.ally)}
          {hero(f.enemy, 'enemy', options.enemy)}
          <Segmented
            label={f.duration}
            value={filters.duration}
            onChange={(duration) => set({ duration })}
            options={(['all', 'short', 'medium', 'long'] as const).map((v) => ({
              value: v,
              label: f.durations[v],
            }))}
          />
          <Segmented
            label={f.lead}
            value={filters.lead}
            onChange={(lead) => set({ lead })}
            options={(['all', 'ahead', 'behind'] as const).map((v) => ({
              value: v,
              label: f.leads[v],
              ...(v === 'all' ? {} : { title: f.leadHint }),
            }))}
          />
        </div>
      )}
    </div>
  );
}
