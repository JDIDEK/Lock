// Badge de rang en emblème (palier) et chiffre (sous-rang), comme dans le jeu.
// Le nom complet reste accessible : texte alternatif et infobulle « Eternus 4 ».
import { badgeLabel } from '../../meta/heroes';
import type { Assets } from '../useAssets';
import { useImage } from './Img';

const SIZES = { sm: 'size-5', md: 'size-7' } as const;

export function RankBadge({
  badge,
  assets,
  size = 'md',
  withName = false,
}: {
  /** Palier × 10 + sous-rang ; null ou 0 = inconnu. */
  badge: number | null;
  assets: Assets;
  size?: keyof typeof SIZES;
  /** Écrit aussi le nom du palier (tiroir, en-têtes) ; sinon le chiffre seul. */
  withName?: boolean;
}) {
  const { src: emblem, onError } = useImage(assets.emblems.get(Math.floor((badge ?? 0) / 10)));
  if (badge === null || badge <= 0) return <span className="text-faint">–</span>;
  const label = badgeLabel(badge, assets.ranks);
  return (
    <span className="inline-flex items-center gap-1.5" title={label}>
      {emblem ? (
        <img
          src={emblem}
          alt={withName ? '' : label}
          loading="lazy"
          onError={onError}
          className={`${SIZES[size]} shrink-0 object-contain`}
        />
      ) : null}
      {withName || !emblem ? (
        <span>{label}</span>
      ) : (
        <span aria-hidden="true" className="text-xs text-muted">
          {badge % 10}
        </span>
      )}
    </span>
  );
}
