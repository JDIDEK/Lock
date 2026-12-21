// Badges de rang : palier × 10 + sous-rang (1 à 6). 116 = Eternus 6.
// Le rang ordinal (palier × 6 + sous-rang − 1) permet d'élargir une bande
// d'un nombre fixe de crans, y compris à cheval sur deux paliers.

export const toOrdinal = (badge: number): number => Math.floor(badge / 10) * 6 + ((badge % 10) - 1);
export const fromOrdinal = (ordinal: number): number =>
  Math.floor(ordinal / 6) * 10 + (ordinal % 6) + 1;

/** Plus haut palier, Eternus : ses sous-rangs ne suivent pas les points (docs/12 §2). */
export const TOP_TIER = 11;

/** Plus haut rang ordinal (Eternus 6). */
export const MAX_ORDINAL = toOrdinal(116);

/** Badges de la bande centrée sur `badge`, à ± `width` crans, bornée au classement réel. */
export function bandBadges(badge: number, width: number): number[] {
  const centre = toOrdinal(badge);
  const out: number[] = [];
  for (let o = Math.max(0, centre - width); o <= Math.min(MAX_ORDINAL, centre + width); o++) {
    out.push(fromOrdinal(o));
  }
  return out;
}

/** Pas d'élargissement de la bande (docs/02-vue-meta.md §2) : même badge, ± 1, ± 3, ± 1 palier. */
export const BAND_STEPS = [0, 1, 3, 6] as const;
