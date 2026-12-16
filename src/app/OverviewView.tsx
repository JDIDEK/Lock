// Vue d'ensemble (F05, docs/06 §5) : niveau, chiffres clés, héros principaux et
// derniers résultats. Mêmes définitions et même code que le Lab.
import { useEffect, useMemo, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { profileSpec } from '../lab/profile';
import { type LabRow, runQuery } from '../lab/run';
import type { MatchRow } from '../matches/data';
import { badgeLabel } from '../meta/heroes';
import {
  loadPlayerRank,
  type PlayerRank,
  type RankPoint,
  rankChange,
  rankHistory,
} from '../overview/rank';
import { recentDecided } from '../overview/summary';
import { num, pct, RateBar } from './labShared';
import { GameIcon } from './ui/GameIcon';
import { HeroPortrait } from './ui/HeroPortrait';
import { RankChart } from './ui/RankChart';
import { legibleColor } from './ui/tierColor';
import { type Assets, useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';
import { useMatches } from './useMatches';

type Ready = Extract<ImportState, { status: 'ready' }>;

const RECENT = 20;
const TOP_HEROES = 6;

const date = (s: number) =>
  new Date(s * 1000).toLocaleDateString(document.documentElement.lang || undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export function OverviewView({
  t,
  state,
  onOpenLab,
}: {
  t: Dictionary;
  state: Ready;
  onOpenLab: () => void;
}) {
  const c = state.coverage;
  // Recalculé quand les données du compte changent, pas à chaque événement d'import.
  const version = `${c.matches}|${c.eligible}|${c.withPlayers}`;
  const assets = useAssets();
  const matches = useMatches(state.accountId, version);
  const [byHero, setByHero] = useState<{ rows: LabRow[]; overall: LabRow | null } | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    void appDb()
      .then((db) => runQuery(db, { ...profileSpec(state.accountId), groupBy: ['hero'] }))
      .then((r) => {
        if (current) setByHero({ rows: r.rows, overall: r.overall });
      });
    return () => {
      current = false;
    };
  }, [state.accountId, version]);

  const [rank, setRank] = useState<{ now: PlayerRank | null; history: RankPoint[] } | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    void appDb().then(async (db) => {
      const [now, history] = await Promise.all([
        loadPlayerRank(db, state.accountId, { now: Date.now() }),
        rankHistory(db, state.accountId),
      ]);
      if (current) setRank({ now, history });
    });
    return () => {
      current = false;
    };
  }, [state.accountId, version]);

  const recent = useMemo(() => recentDecided(matches ?? [], RECENT), [matches]);
  if (byHero === null || matches === null) return null; // lecture locale, quelques ms

  const overall = byHero.overall;
  if (overall === null) return <p className="mt-8 text-muted">{t.profile.none}</p>;
  const heroes = [...byHero.rows].sort((a, b) => b.matches - a.matches).slice(0, TOP_HEROES);
  const badge = rank?.now?.badge ?? null;
  const tierName = (tier: number) => assets.ranks.get(tier) ?? String(tier);
  const history = rank?.history ?? [];
  const official = (tier: number) => assets.tierColors.get(tier);
  // Trait : 3:1 (WCAG 1.4.11) ; nom du rang en texte : 4,5:1.
  const lineColor = (tier: number) => {
    const c = official(tier);
    return c ? legibleColor(c) : undefined;
  };
  const rankColor = badge === null ? undefined : official(Math.floor(badge / 10));

  return (
    <div className="mt-6 max-w-6xl">
      <section
        aria-label={t.overview.rank}
        className="grid items-center gap-x-10 gap-y-4 border-b border-border pb-6 lg:grid-cols-[18rem_minmax(0,1fr)]"
      >
        <div className="flex items-center gap-4">
          <LevelEmblem badge={badge} assets={assets} />
          <div className="min-w-0">
            <p className="field-label">{t.overview.rank}</p>
            <p
              className="text-xl font-semibold tracking-[-0.03em]"
              style={rankColor ? { color: legibleColor(rankColor, '#0c0d0f', 4.5) } : undefined}
            >
              {badge === null ? t.overview.noRank : badgeLabel(badge, assets.ranks)}
            </p>
            {rank?.now && (
              <p className="text-xs text-muted">
                {rank.now.source === 'api'
                  ? t.overview.rankLive(rank.now.at === null ? null : date(rank.now.at))
                  : t.overview.rankLocal(rank.now.at === null ? null : date(rank.now.at))}
              </p>
            )}
            {history.length >= 2 && (
              <dl className="mt-3 flex gap-2">
                {[30, 7].map((days) => (
                  <RankTrend
                    key={days}
                    label={t.overview.rankDays(num(days))}
                    change={rankChange(history, Date.now() / 1000, days)}
                    t={t}
                  />
                ))}
              </dl>
            )}
          </div>
        </div>
        {history.length >= 2 && (
          <RankChart
            points={history}
            tierName={tierName}
            emblem={(tier) => assets.emblems.get(tier)}
            color={lineColor}
            dateLabel={date}
            label={t.overview.rankChart(
              num(history.length),
              badgeLabel(history[0]?.badge ?? 0, assets.ranks),
              badgeLabel(history.at(-1)?.badge ?? 0, assets.ranks),
            )}
          />
        )}
      </section>
      {c.firstMatchAt !== null && c.lastMatchAt !== null && (
        <p className="pt-3 text-xs text-muted">
          {t.overview.span(num(overall.matches), date(c.firstMatchAt), date(c.lastMatchAt))}
        </p>
      )}

      <dl className="flex flex-wrap justify-between gap-x-10 gap-y-6 border-b border-border py-6">
        <Figure label={t.profile.matches} value={num(overall.matches)} />
        <Figure
          label={t.profile.winRate}
          value={pct(overall.winRate)}
          detail={t.profile.interval(pct(overall.low), pct(overall.high))}
        />
        <Figure
          label="K / D / A"
          value={`${num(overall.kills, 1)} / ${num(overall.deaths, 1)} / ${num(overall.assists, 1)}`}
        />
        <Figure label={t.profile.kda} value={num(overall.kda, 2)} />
        <Figure label={t.profile.soulsPerMin} value={num(overall.soulsPerMin)} icon />
      </dl>

      <div className="grid gap-10 py-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <HeroTable
          t={t}
          rows={heroes}
          overall={overall}
          assets={assets}
          total={byHero.rows.length}
          onOpenLab={onOpenLab}
        />
        <RecentForm t={t} rows={recent} assets={assets} />
      </div>
      <p className="max-w-2xl text-xs text-muted">{t.profile.scope}</p>
    </div>
  );
}

/** Emblème en grand ; rien si le niveau ou l'image manque. */
/** Évolution du rang sur une fenêtre : flèche colorée (un résultat), crans en clair. */
function RankTrend({ label, change, t }: { label: string; change: number | null; t: Dictionary }) {
  return (
    <div className="rounded-md bg-surface px-2.5 py-1.5">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="text-sm font-medium tabular-nums">
        {change === null ? (
          <span className="text-muted">{t.overview.rankNoMatch}</span>
        ) : change === 0 ? (
          <span>{t.overview.rankSteps(0)}</span>
        ) : (
          <>
            <span aria-hidden="true" className={change > 0 ? 'text-jade' : 'text-rose'}>
              {change > 0 ? '▲' : '▼'}{' '}
            </span>
            <span aria-hidden="true">{t.overview.rankStepsShort(change)}</span>
            <span className="sr-only">{t.overview.rankSteps(change)}</span>
          </>
        )}
      </dd>
    </div>
  );
}

function LevelEmblem({ badge, assets }: { badge: number | null; assets: Assets }) {
  const emblem = badge === null ? undefined : assets.emblems.get(Math.floor(badge / 10));
  if (!emblem)
    return <span className="size-14 shrink-0 rounded-lg bg-surface" aria-hidden="true" />;
  return <img src={emblem} alt="" className="size-14 shrink-0 object-contain" />;
}

function Figure({
  label,
  value,
  detail,
  icon = false,
}: {
  label: string;
  value: string;
  detail?: string;
  icon?: boolean;
}) {
  return (
    <div>
      <dt className="field-label flex items-center gap-1.5">
        {icon && <GameIcon name="souls" className="h-3 w-2" />}
        {label}
      </dt>
      <dd className="text-[28px] leading-tight font-semibold tracking-[-0.035em] whitespace-nowrap">
        {value}
      </dd>
      {detail && <dd className="text-xs text-muted">{detail}</dd>}
    </div>
  );
}

function HeroTable({
  t,
  rows,
  overall,
  assets,
  total,
  onOpenLab,
}: {
  t: Dictionary;
  rows: LabRow[];
  overall: LabRow;
  assets: Assets;
  total: number;
  onOpenLab: () => void;
}) {
  const th = 'h-8 pr-4 text-left font-normal text-faint';
  return (
    <section aria-labelledby="heroes-title" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="heroes-title" className="text-[15px] font-semibold tracking-[-0.02em]">
          {t.overview.heroes}
        </h2>
        {total > rows.length && (
          <button
            type="button"
            onClick={onOpenLab}
            className="text-[13px] text-muted underline decoration-border-strong underline-offset-4 hover:text-ivory"
          >
            {t.overview.openLab}
          </button>
        )}
      </div>
      <table className="mt-3 w-full border-collapse text-[13px]">
        <caption className="sr-only">{t.overview.heroesCaption}</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className={th}>
              {t.matches.col.hero}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {t.overview.colMatches}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {t.overview.colWins}
            </th>
            <th scope="col" className={th}>
              <span className="sr-only">{t.overview.rateNote}</span>
            </th>
            <th scope="col" className={`${th} text-right`}>
              {t.overview.colKda}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const id = r.keys[0] ?? null;
            const hero = id === null ? undefined : assets.heroes.get(id);
            return (
              <tr key={String(id)} className="h-12 border-b border-border">
                <th scope="row" className="pr-4 text-left font-normal">
                  <span className="flex items-center gap-3">
                    <HeroPortrait hero={hero} />
                    <span className="truncate text-[14px] font-medium">
                      {hero?.name ?? t.meta.unknownHero(String(id))}
                    </span>
                  </span>
                </th>
                <td className="pr-4 text-right">{num(r.matches)}</td>
                <td className="pr-4 text-right leading-tight">
                  <span className="block font-medium">{pct(r.winRate)}</span>
                  <span className="block text-xs text-muted">
                    {pct(r.low)} – {pct(r.high)}
                  </span>
                </td>
                <td className="pr-4">
                  <RateBar row={r} reference={overall.winRate} />
                </td>
                <td className="text-right">{num(r.kda, 2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">{t.overview.rateNote}</p>
    </section>
  );
}

/** Suite des derniers résultats, du plus récent au plus ancien : des faits, sans taux. */
function RecentForm({ t, rows, assets }: { t: Dictionary; rows: MatchRow[]; assets: Assets }) {
  const wins = rows.filter((r) => r.outcome === 'win').length;
  const losses = rows.length - wins;
  return (
    <section aria-labelledby="recent-title">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="recent-title" className="text-[15px] font-semibold tracking-[-0.02em]">
          {t.overview.recent(num(rows.length))}
        </h2>
        {rows.length > 0 && (
          <p className="text-[13px] text-muted">
            <span aria-hidden="true">{t.overview.recentCount(num(wins), num(losses))}</span>
            <span className="sr-only">{t.overview.recentLabel(num(wins), num(losses))}</span>
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">{t.overview.recentNone}</p>
      ) : (
        <ol className="mt-3 grid grid-cols-5 gap-2">
          {rows.map((r) => {
            const hero = assets.heroes.get(r.heroId);
            const name = hero?.name ?? t.meta.unknownHero(String(r.heroId));
            const outcome = t.matches.outcome[r.outcome];
            return (
              <li
                key={r.matchId}
                title={`${name} · ${outcome}`}
                className={`flex flex-col items-center gap-1 rounded-md bg-surface pt-2 pb-1.5 ${
                  r.outcome === 'win'
                    ? 'shadow-[inset_0_-2px_0_var(--color-jade)]'
                    : 'shadow-[inset_0_-2px_0_var(--color-rose)]'
                }`}
              >
                <HeroPortrait hero={hero} />
                <span
                  className={`text-[11px] font-medium ${r.outcome === 'win' ? 'text-jade' : 'text-rose'}`}
                >
                  <span aria-hidden="true">
                    {r.outcome === 'win' ? t.overview.winShort : t.overview.lossShort}
                  </span>
                  <span className="sr-only">
                    {name}, {outcome}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
