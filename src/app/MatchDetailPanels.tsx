// Onglets Objets et Morts d'un match (docs/03 §7, docs/13 §3) : les achats dans leur
// ordre, par moment de la partie ; les morts dans le temps et sur la carte.
import { useMemo, useState } from 'react';
import { PHASES, phaseOf } from '../builds/compute';
import type { MatchDeathEvent, MatchDetail, MatchItemEvent, MatchRow } from '../matches/data';
import type { ItemSlot } from '../meta/items';
import { useApp } from './AppContext';
import { clock, compact, num } from './format';
import { HeroPortrait } from './ui/HeroPortrait';
import { ItemTile } from './ui/ItemTile';
import { LinkButton, Section } from './ui/Page';
import { useItemAssets } from './useAssets';

const SLOTS: readonly ItemSlot[] = ['weapon', 'vitality', 'spirit', 'other'];

export function BuildPanel({
  row,
  items: all,
  onItems,
}: {
  row: MatchRow;
  items: readonly MatchItemEvent[];
  onItems: () => void;
}) {
  const { t, heroName } = useApp();
  const catalog = useItemAssets();
  const b = t.matches.build;
  // Les pouvoirs débloqués arrivent avec les achats : hors catalogue, ils n'en sont pas.
  const items = catalog.size ? all.filter((it) => catalog.has(it.itemId)) : all;
  if (!row.hasItems || items.length === 0)
    return <p className="pt-6 text-muted">{row.hasItems ? b.empty : b.unavailable}</p>;
  const kept = items.filter((it) => it.soldTimeS === null);
  const slotOf = (it: MatchItemEvent) => catalog.get(it.itemId)?.slot ?? 'other';
  const nameOf = (it: MatchItemEvent) =>
    catalog.get(it.itemId)?.name ?? b.unknownItem(String(it.itemId));
  return (
    <div className="space-y-10 pt-6">
      <Section
        id="final-title"
        title={b.finalTitle}
        hint={b.count(num(kept.length), num(items.length))}
        actions={<LinkButton onClick={onItems}>{b.onHero(heroName(row.heroId))}</LinkButton>}
      >
        <dl>
          {SLOTS.map((slot) => {
            const list = kept.filter((it) => slotOf(it) === slot);
            if (list.length === 0) return null;
            return (
              <div
                key={slot}
                className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4 border-b border-border py-3"
              >
                <dt className="pt-1.5 text-muted">{b.slot[slot]}</dt>
                <dd className="flex flex-wrap gap-x-5 gap-y-2">
                  {list.map((it) => (
                    <span key={it.seq} className="flex items-center gap-2">
                      <ItemTile asset={catalog.get(it.itemId)} />
                      {nameOf(it)}
                    </span>
                  ))}
                </dd>
              </div>
            );
          })}
        </dl>
      </Section>
      <Section id="purchases-title" title={b.timelineTitle}>
        <div className="grid gap-x-9 gap-y-6 pt-3 lg:grid-cols-3">
          {PHASES.map(({ id }) => {
            const list = items.filter((it) => phaseOf(it.gameTimeS) === id);
            return (
              <section key={id} aria-label={t.items.phases[id]}>
                <h3 className="pb-1 text-[13px] text-muted">{t.items.phases[id]}</h3>
                <ol>
                  {list.map((it) => (
                    <li
                      key={it.seq}
                      className="grid min-h-12 grid-cols-[2.75rem_1.75rem_minmax(0,1fr)] items-center gap-2.5 border-b border-border py-1.5"
                    >
                      <span className="text-muted">{clock(it.gameTimeS)}</span>
                      <ItemTile
                        asset={catalog.get(it.itemId)}
                        size="sm"
                        dim={it.soldTimeS !== null}
                      />
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate" title={nameOf(it)}>
                          {nameOf(it)}
                        </span>
                        <span className="block text-xs text-muted">
                          {it.soldTimeS !== null
                            ? b.soldAt(clock(it.soldTimeS))
                            : it.netWorthAtBuy !== null
                              ? b.atSouls(compact(it.netWorthAtBuy))
                              : ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
                {list.length === 0 && <p className="border-b border-border py-3 text-muted">–</p>}
              </section>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

type Placed = MatchDeathEvent & { deathX: number; deathY: number };
const isPlaced = (d: MatchDeathEvent): d is Placed =>
  Number.isFinite(d.deathX ?? Number.NaN) && Number.isFinite(d.deathY ?? Number.NaN);

/** Demi-côté de la carte de jeu, en unités du moteur. */
const WORLD = 10_500;
const MAP = 300;

export function DeathsPanel({ row, detail }: { row: MatchRow; detail: MatchDetail }) {
  const { t, assets, heroName } = useApp();
  const d = t.matches.deaths;
  const [active, setActive] = useState<number | null>(null);
  const { deaths } = detail;
  const bySlot = useMemo(
    () => new Map(detail.teams.flat().map((p) => [p.playerSlot, p.heroId])),
    [detail.teams],
  );
  if (!row.hasDetail || deaths.length === 0)
    return <p className="pt-6 text-muted">{row.hasDetail ? d.none : d.unavailable}</p>;

  const ttks = deaths
    .flatMap((x) => (x.timeToKillS === null ? [] : [x.timeToKillS]))
    .sort((a, b) => a - b);
  const ttk = ttks[Math.floor((ttks.length - 1) / 2)];
  const down = deaths.reduce((s, x) => s + (x.deathDurationS ?? 0), 0);
  const placed = deaths.filter(isPlaced);
  const at = (v: number) =>
    MAP / 2 + (Math.max(-WORLD, Math.min(WORLD, v)) / WORLD) * (MAP / 2 - 14);
  return (
    <div className="space-y-6 pt-6">
      <p className="text-[15px]">
        {d.summary(
          clock(deaths[0]?.gameTimeS ?? 0),
          clock(down),
          num((100 * down) / row.durationS),
        )}
        {ttk !== undefined && ` ${d.ttkSummary(num(ttk, 1))}`}
      </p>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[18.75rem_minmax(0,1fr)]">
        {placed.length > 0 && (
          <Section id="map-title" title={d.mapTitle}>
            <div
              role="img"
              aria-label={d.mapLabel(num(placed.length))}
              className="relative mt-3 rounded-lg bg-surface"
              style={{ width: MAP, height: MAP }}
            >
              <svg width={MAP} height={MAP} aria-hidden="true" className="block">
                <circle
                  cx={MAP / 2}
                  cy={MAP / 2}
                  r={MAP / 2 - 14}
                  fill="none"
                  stroke="var(--color-border)"
                />
                <path
                  d={`M${MAP / 2} 14V${MAP - 14}M14 ${MAP / 2}H${MAP - 14}`}
                  stroke="var(--color-border)"
                />
              </svg>
              {placed.map((x) => (
                <span
                  key={x.seq}
                  onPointerEnter={() => setActive(x.seq)}
                  onPointerLeave={() => setActive(null)}
                  style={{ left: at(x.deathX), top: MAP - at(x.deathY) }}
                  className={`absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-rose text-xs font-medium ${
                    active === x.seq ? 'z-10 bg-rose text-ink' : 'bg-ink'
                  }`}
                >
                  {deaths.indexOf(x) + 1}
                </span>
              ))}
            </div>
            <p className="mt-2 text-[13px] text-muted">{d.mapNote}</p>
          </Section>
        )}
        <Section id="deaths-title" title={d.timelineTitle}>
          <ol>
            {deaths.map((x, i) => {
              const killer = x.killerSlot === null ? undefined : bySlot.get(x.killerSlot);
              return (
                <li
                  key={x.seq}
                  onPointerEnter={() => setActive(x.seq)}
                  onPointerLeave={() => setActive(null)}
                  className={`grid min-h-12 grid-cols-[1.5rem_3rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-1 ${
                    active === x.seq ? 'bg-surface' : ''
                  }`}
                >
                  <span className="text-muted">{i + 1}</span>
                  <span className="font-medium">{clock(x.gameTimeS)}</span>
                  <span className="flex min-w-0 items-center gap-2.5">
                    {killer === undefined ? (
                      <span className="text-muted">{d.unknownKiller}</span>
                    ) : (
                      <>
                        <HeroPortrait hero={assets.heroes.get(killer)} size="sm" />
                        <span className="truncate">{d.by(heroName(killer))}</span>
                      </>
                    )}
                  </span>
                  <span className="text-right text-[13px] text-muted">
                    {[
                      x.timeToKillS !== null && d.killedIn(num(x.timeToKillS, 1)),
                      x.deathDurationS !== null && d.awayFor(num(x.deathDurationS)),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </li>
              );
            })}
          </ol>
        </Section>
      </div>
    </div>
  );
}
