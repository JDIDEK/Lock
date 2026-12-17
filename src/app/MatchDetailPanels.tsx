// Onglets enrichis du détail d'un match : Build & Objets (my_item),
// Morts & Survie (my_death) et Scoreboard 6v6 par voie avec barres proportionnelles.
import { useMemo, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import type { MatchDeathEvent, MatchItemEvent, MatchRow, Participant } from '../matches/data';
import type { ItemAsset, ItemSlot } from '../meta/items';
import { GameIcon } from './ui/GameIcon';
import { HeroPortrait } from './ui/HeroPortrait';
import type { Assets } from './useAssets';

const locale = () => document.documentElement.lang || undefined;
const num = (v: number, digits = 0) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const clockMin = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const thousands = (v: number) => `${num(Math.round(v / 100) / 10, 1)}k`;

const SLOT_STYLE: Record<ItemSlot, { border: string; badge: string }> = {
  weapon: { border: 'border-copper/45', badge: 'text-copper' },
  vitality: { border: 'border-jade/45', badge: 'text-jade' },
  spirit: { border: 'border-[#a78bfa]/45', badge: 'text-[#c4b5fd]' },
  other: { border: 'border-border', badge: 'text-muted' },
};

/** Icône d'objet Deadlock ou initiale si l'image manque (hors ligne). */
function ItemTile({
  itemId,
  asset,
  sold = false,
  size = 'md',
}: {
  itemId: number;
  asset: ItemAsset | undefined;
  sold?: boolean;
  size?: 'sm' | 'md';
}) {
  const slot = asset?.slot ?? 'other';
  const dim = size === 'sm' ? 'size-7' : 'size-9';
  const style = SLOT_STYLE[slot];
  return (
    <span
      title={asset ? asset.name : `#${itemId}`}
      className={`relative grid ${dim} shrink-0 place-items-center overflow-hidden rounded-md border bg-raised ${style.border} ${
        sold ? 'opacity-50 grayscale' : ''
      }`}
    >
      {asset?.icon ? (
        <img src={asset.icon} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <span aria-hidden="true" className="font-mono text-[10px] text-muted">
          {(asset?.name ?? String(itemId)).slice(0, 2).toUpperCase()}
        </span>
      )}
    </span>
  );
}

/** Onglet Build & Objets : inventaire final + chronologie complète d'achats et ventes. */
export function BuildTimelinePanel({
  t,
  row,
  items,
  catalog,
  expanded,
}: {
  t: Dictionary;
  row: MatchRow;
  items: readonly MatchItemEvent[];
  catalog: ReadonlyMap<number, ItemAsset>;
  expanded: boolean;
}) {
  if (!row.hasItems) {
    return <p className="py-6 text-[13px] text-muted">{t.matches.build.unavailable}</p>;
  }
  if (items.length === 0) {
    return <p className="py-6 text-[13px] text-muted">{t.matches.build.empty}</p>;
  }

  // Objets gardés en fin de partie (jamais vendus).
  const finalItems = items.filter((it) => it.soldTimeS === null);
  const groupedSlots: ItemSlot[] = ['weapon', 'vitality', 'spirit', 'other'];

  return (
    <div className="space-y-6 py-4">
      <section aria-label={t.matches.build.finalTitle}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="field-label">{t.matches.build.finalTitle}</h3>
          <span className="text-xs text-muted tabular-nums">
            {t.matches.build.count(num(finalItems.length), num(items.length))}
          </span>
        </div>
        <div
          className={`mt-2 grid gap-2 ${expanded ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1'}`}
        >
          {groupedSlots.map((slot) => {
            const list = finalItems.filter(
              (it) => (catalog.get(it.itemId)?.slot ?? 'other') === slot,
            );
            if (list.length === 0) return null;
            return (
              <div key={slot} className="rounded-lg border border-border-subtle bg-ink/50 p-2.5">
                <p
                  className={`font-mono text-[10px] tracking-[0.06em] uppercase ${SLOT_STYLE[slot].badge}`}
                >
                  {t.matches.build.slot[slot]} ({list.length})
                </p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {list.map((it) => {
                    const asset = catalog.get(it.itemId);
                    return (
                      <li
                        key={it.seq}
                        className="flex items-center gap-1.5 rounded-md bg-surface pr-2"
                      >
                        <ItemTile itemId={it.itemId} asset={asset} size="sm" />
                        <span className="max-w-28 truncate text-xs">
                          {asset?.name ?? t.matches.build.unknownItem(String(it.itemId))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-label={t.matches.build.timelineTitle}>
        <h3 className="field-label">{t.matches.build.timelineTitle}</h3>
        <ol className="mt-2 divide-y divide-border-subtle border-y border-border-subtle text-[13px]">
          {items.map((it) => {
            const asset = catalog.get(it.itemId);
            const name = asset?.name ?? t.matches.build.unknownItem(String(it.itemId));
            const sold = it.soldTimeS !== null;
            return (
              <li key={it.seq} className="flex items-center gap-3 py-2">
                <span className="w-11 shrink-0 font-mono text-xs text-muted tabular-nums">
                  {clockMin(it.gameTimeS)}
                </span>
                <ItemTile itemId={it.itemId} asset={asset} sold={sold} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className={`truncate font-medium ${sold ? 'text-muted line-through' : ''}`}>
                    {name}
                  </p>
                  <p className="text-[11px] text-muted">
                    {asset?.slot && asset.slot !== 'other' ? t.matches.build.slot[asset.slot] : ''}
                    {asset?.cost != null ? ` · ${num(asset.cost)}` : ''}
                    {sold && it.soldTimeS !== null
                      ? ` · ${t.matches.build.soldAt(clockMin(it.soldTimeS))}`
                      : ''}
                  </p>
                </div>
                {it.netWorthAtBuy !== null && (
                  <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
                    {thousands(it.netWorthAtBuy)}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

/** Onglet Morts & Survie : faits descriptifs issus de my_death (temps, tueur, TTK, carte 2D). */
export function DeathsAnalysisPanel({
  t,
  row,
  deaths,
  teams,
  assets,
  expanded,
}: {
  t: Dictionary;
  row: MatchRow;
  deaths: readonly MatchDeathEvent[];
  teams: readonly Participant[][];
  assets: Assets;
  expanded: boolean;
}) {
  const [activeSeq, setActiveSeq] = useState<number | null>(null);

  const bySlot = useMemo(() => {
    const map = new Map<number, Participant>();
    for (const team of teams) for (const p of team) map.set(p.playerSlot, p);
    return map;
  }, [teams]);

  if (!row.hasDetail) {
    return <p className="py-6 text-[13px] text-muted">{t.matches.deaths.unavailable}</p>;
  }
  if (deaths.length === 0) {
    return <p className="py-6 text-[13px] text-muted">{t.matches.deaths.none}</p>;
  }

  const firstDeath = deaths[0]?.gameTimeS ?? 0;
  const ttks = deaths
    .map((d) => d.timeToKillS)
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);
  const medianTtk = ttks.length > 0 ? (ttks[Math.floor((ttks.length - 1) / 2)] ?? null) : null;
  const totalDowntime = deaths.reduce((s, d) => s + (d.deathDurationS ?? 0), 0);

  // Coordonnées valides pour la carte 2D descriptive.
  const plotted = deaths.filter(
    (d): d is MatchDeathEvent & { deathX: number; deathY: number } =>
      d.deathX !== null &&
      d.deathY !== null &&
      Number.isFinite(d.deathX) &&
      Number.isFinite(d.deathY),
  );
  const xs = plotted.map((d) => d.deathX);
  const ys = plotted.map((d) => d.deathY);
  const minX = Math.min(-9000, ...xs);
  const maxX = Math.max(9000, ...xs);
  const minY = Math.min(-9000, ...ys);
  const maxY = Math.max(9000, ...ys);
  const MAP = 220;
  const pad = 16;
  const px = (x: number) => pad + ((x - minX) / Math.max(1, maxX - minX)) * (MAP - 2 * pad);
  const py = (y: number) => MAP - pad - ((y - minY) / Math.max(1, maxY - minY)) * (MAP - 2 * pad);

  const killerHero = (slot: number | null) => {
    if (slot === null) return undefined;
    const p = bySlot.get(slot);
    return p ? assets.heroes.get(p.heroId) : undefined;
  };

  return (
    <div className="space-y-6 py-4">
      <dl className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-border-subtle bg-ink/50 px-3 py-2">
          <dt className="field-label">{t.matches.deaths.first}</dt>
          <dd className="text-base font-semibold tabular-nums">{clockMin(firstDeath)}</dd>
        </div>
        <div className="rounded-lg border border-border-subtle bg-ink/50 px-3 py-2">
          <dt className="field-label">{t.matches.deaths.medianTtk}</dt>
          <dd className="text-base font-semibold tabular-nums">
            {medianTtk === null ? '–' : t.matches.deaths.seconds(num(medianTtk, 1))}
          </dd>
        </div>
        <div className="rounded-lg border border-border-subtle bg-ink/50 px-3 py-2">
          <dt className="field-label">{t.matches.deaths.downtime}</dt>
          <dd className="text-base font-semibold tabular-nums">{clockMin(totalDowntime)}</dd>
        </div>
      </dl>

      <div
        className={`grid gap-6 ${expanded ? 'md:grid-cols-[15rem_minmax(0,1fr)]' : 'grid-cols-1'}`}
      >
        {plotted.length > 0 && (
          <section aria-label={t.matches.deaths.mapTitle} className="flex flex-col items-start">
            <h3 className="field-label">{t.matches.deaths.mapTitle}</h3>
            <div
              role="img"
              aria-label={t.matches.deaths.mapLabel(num(plotted.length))}
              className="relative mt-2 rounded-lg border border-border bg-ink"
              style={{ width: MAP, height: MAP }}
            >
              <svg width={MAP} height={MAP} viewBox={`0 0 ${MAP} ${MAP}`} aria-hidden="true">
                {/* Repères orthogonaux neutres (carte descriptive sans diagnostic automatique). */}
                <line
                  x1={MAP / 2}
                  x2={MAP / 2}
                  y1={pad}
                  y2={MAP - pad}
                  stroke="var(--color-border-subtle)"
                />
                <line
                  x1={pad}
                  x2={MAP - pad}
                  y1={MAP / 2}
                  y2={MAP / 2}
                  stroke="var(--color-border-subtle)"
                />
                <rect
                  x={pad}
                  y={pad}
                  width={MAP - 2 * pad}
                  height={MAP - 2 * pad}
                  fill="none"
                  stroke="var(--color-border)"
                  strokeDasharray="3 3"
                />
              </svg>
              {plotted.map((d, i) => {
                const active = activeSeq === d.seq;
                return (
                  <button
                    key={d.seq}
                    type="button"
                    aria-label={`#${i + 1} · ${clockMin(d.gameTimeS)}`}
                    onMouseEnter={() => setActiveSeq(d.seq)}
                    onMouseLeave={() => setActiveSeq(null)}
                    onFocus={() => setActiveSeq(d.seq)}
                    onBlur={() => setActiveSeq(null)}
                    style={{ left: px(d.deathX), top: py(d.deathY) }}
                    className={`absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border font-mono text-[9px] font-medium transition-transform ${
                      active
                        ? 'z-10 size-5 border-rose bg-rose/35 text-ivory scale-110'
                        : 'size-4 border-rose/80 bg-rose/20 text-ivory'
                    }`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 max-w-[220px] text-[11px] text-muted">
              {t.matches.deaths.mapNote}
            </p>
          </section>
        )}

        <section aria-label={t.matches.deaths.timelineTitle} className="min-w-0">
          <h3 className="field-label">{t.matches.deaths.timelineTitle}</h3>
          <ol className="mt-2 divide-y divide-border-subtle border-y border-border-subtle text-[13px]">
            {deaths.map((d, i) => {
              const killer = killerHero(d.killerSlot);
              const active = activeSeq === d.seq;
              return (
                <li
                  key={d.seq}
                  onMouseEnter={() => setActiveSeq(d.seq)}
                  onMouseLeave={() => setActiveSeq(null)}
                  className={`flex items-center gap-3 px-2 py-2 transition-colors ${
                    active ? 'bg-raised' : ''
                  }`}
                >
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-rose-tint font-mono text-[10px] text-rose">
                    {i + 1}
                  </span>
                  <span className="w-11 shrink-0 font-mono text-xs text-muted tabular-nums">
                    {clockMin(d.gameTimeS)}
                  </span>
                  {killer ? (
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <HeroPortrait hero={killer} size="sm" />
                      <span className="truncate">{killer.name}</span>
                    </span>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-muted">
                      {t.matches.deaths.unknownKiller}
                    </span>
                  )}
                  <span className="shrink-0 text-right font-mono text-xs text-muted tabular-nums">
                    {d.timeToKillS !== null
                      ? `TTK ${t.matches.deaths.seconds(num(d.timeToKillS, 1))}`
                      : '–'}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}

/** Tableau d'équipe 6v6 enrichi : barres proportionnelles d'âmes, voie, last hits/denies et clic héros. */
export function EnhancedTeamTable({
  t,
  title,
  players,
  maxSouls,
  assets,
  me,
  expanded,
  onHero,
}: {
  t: Dictionary;
  title: string;
  players: Participant[];
  maxSouls: number;
  assets: Assets;
  me: MatchRow;
  expanded: boolean;
  onHero?: ((heroId: number) => void) | undefined;
}) {
  const kills = players.reduce((s, p) => s + p.kills, 0);
  const souls = players.reduce((s, p) => s + p.netWorth, 0);
  return (
    <table className="mt-5 w-full table-fixed border-collapse text-[13px]">
      <caption className="mb-2 text-left">
        <span className="font-medium">{title}</span>
        <span className="ml-2 text-xs text-muted tabular-nums">
          {t.matches.teamTotals(num(kills), thousands(souls))}
        </span>
      </caption>
      <thead className="text-xs text-faint">
        <tr>
          <th scope="col" className="pb-1.5 pr-2 text-left font-normal">
            {t.matches.col.hero}
          </th>
          {expanded && (
            <th scope="col" className="w-16 pb-1.5 pr-2 text-center font-normal">
              {t.matches.col.lane}
            </th>
          )}
          <th scope="col" className="w-24 pb-1.5 pr-2 text-right font-normal">
            {t.matches.col.kda}
          </th>
          {expanded && (
            <th scope="col" className="w-20 pb-1.5 pr-2 text-right font-normal">
              {t.matches.col.cs}
            </th>
          )}
          <th scope="col" className="w-20 pb-1.5 text-right font-normal">
            <span className="inline-flex items-center gap-1" title={t.matches.col.netWorth}>
              <GameIcon name="souls" className="size-3" />
              <span className="sr-only">{t.matches.col.netWorth}</span>
            </span>
          </th>
        </tr>
      </thead>
      <tbody>
        {players.map((p) => {
          const isMe = p.heroId === me.heroId && p.team === me.team;
          const hero = assets.heroes.get(p.heroId);
          const share = maxSouls > 0 ? Math.min(100, Math.round((p.netWorth / maxSouls) * 100)) : 0;
          const heroName = hero?.name ?? t.meta.unknownHero(String(p.heroId));
          return (
            <tr
              key={p.playerSlot}
              className={`border-t border-border-subtle ${isMe ? 'bg-raised' : 'hover:bg-raised/40'}`}
            >
              <th scope="row" className="h-10 truncate pr-2 pl-1.5 text-left font-normal">
                {onHero ? (
                  <button
                    type="button"
                    onClick={() => onHero(p.heroId)}
                    className="flex max-w-full items-center gap-2 rounded text-left hover:underline"
                  >
                    <HeroPortrait hero={hero} size="sm" />
                    <span className="truncate">
                      {heroName}
                      {isMe && <span className="text-muted"> · {t.matches.you}</span>}
                    </span>
                  </button>
                ) : (
                  <span className="flex items-center gap-2">
                    <HeroPortrait hero={hero} size="sm" />
                    <span className="truncate">
                      {heroName}
                      {isMe && <span className="text-muted"> · {t.matches.you}</span>}
                    </span>
                  </span>
                )}
              </th>
              {expanded && (
                <td className="pr-2 text-center font-mono text-[11px] text-muted">
                  {p.assignedLane ? `L${p.assignedLane}` : '–'}
                </td>
              )}
              <td className="pr-2 text-right tabular-nums">
                {p.kills} / {p.deaths} / {p.assists}
              </td>
              {expanded && (
                <td className="pr-2 text-right text-xs text-muted tabular-nums">
                  {p.lastHits}/{p.denies}
                </td>
              )}
              <td className="relative pr-1.5 text-right tabular-nums">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-1.5 right-0 rounded-l bg-ivory/[0.06]"
                  style={{ width: `${share}%` }}
                />
                <span className="relative">{thousands(p.netWorth)}</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
