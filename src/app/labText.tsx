// Mots et icônes partagés par le Lab : clés de regroupement et phrase d'une requête.
import { useMemo } from 'react';
import type { Dictionary } from '../i18n/fr';
import { DURATION_BUCKETS, LOSSES_BEFORE_MAX, SESSION_POSITION_MAX } from '../lab/compile';
import { describeSpec } from '../lab/describe';
import type { GroupBy, PortableSpec } from '../lab/spec';
import { useApp } from './AppContext';
import { date, locale, num } from './format';
import { HeroPortrait } from './ui/HeroPortrait';
import { Img } from './ui/Img';
import { type Assets, useItemAssets } from './useAssets';

/** Un regroupement de moins de 10 matchs est grisé : son intervalle dit l'essentiel. */
export const FEW_MATCHES = 10;

export function keyLabel(g: GroupBy, k: number | null, t: Dictionary, assets: Assets): string {
  const l = t.lab;
  if (k === null) return l.unknown;
  switch (g) {
    case 'hero':
    case 'enemy':
    case 'ally':
      return assets.heroes.get(k)?.name ?? t.meta.unknownHero(String(k));
    case 'week':
      return l.weekOf(
        new Date(k * 1000).toLocaleDateString(locale(), {
          timeZone: 'UTC',
          day: 'numeric',
          month: 'short',
        }),
      );
    case 'duration': {
      const i = DURATION_BUCKETS.indexOf(k as (typeof DURATION_BUCKETS)[number]);
      const next = DURATION_BUCKETS[i + 1];
      return next === undefined
        ? l.minutesFrom(String(k))
        : l.minutesRange(String(k), String(next));
    }
    case 'badge_tier':
      return assets.ranks.get(k) ?? String(k);
    case 'lead_9':
      return k > 0 ? l.ahead : l.behind;
    case 'session_position':
      return l.position(num(k), k === SESSION_POSITION_MAX);
    case 'losses_before':
      return l.lossesBefore(num(k), k === LOSSES_BEFORE_MAX);
  }
}

/** Repère visuel d'une clé de regroupement : portrait du héros ou emblème du rang. */
export function KeyIcon({ g, k, assets }: { g: GroupBy; k: number | null; assets: Assets }) {
  if (k === null) return null;
  if (g === 'hero' || g === 'enemy' || g === 'ally')
    return <HeroPortrait hero={assets.heroes.get(k)} size="sm" />;
  const emblem = g === 'badge_tier' ? assets.emblems.get(k) : undefined;
  return emblem ? (
    <Img src={emblem} alt="" loading="lazy" className="size-6 shrink-0 object-contain" />
  ) : null;
}

/** Phrase d'une requête, dans la langue de l'interface. */
export function useDescribe(): (spec: PortableSpec) => string {
  const { t, heroName } = useApp();
  const catalog = useItemAssets();
  return useMemo(() => {
    const ctx = {
      p: t.lab.phrases,
      heroName,
      itemName: (id: number) => catalog.get(id)?.name ?? t.matches.build.unknownItem(String(id)),
      date: (s: number) => date(s, 'medium'),
      number: (v: number) => num(v, Number.isInteger(v) ? 0 : 1),
    };
    return (spec) => describeSpec(spec, ctx);
  }, [t, heroName, catalog]);
}
