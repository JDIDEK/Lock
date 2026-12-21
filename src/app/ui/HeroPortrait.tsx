// Portrait d'un héros, repère principal d'une ligne (ADR 0007). Décoratif : le nom
// est toujours écrit à côté. Sans image, une pastille avec l'initiale,
// posée en CSS pour ne pas s'ajouter au texte des boutons (WCAG 2.5.3).
import type { Hero } from '../../meta/heroes';
import { Img } from './Img';

const SIZES = {
  xs: 'size-5 rounded',
  sm: 'size-6 rounded',
  md: 'size-8 rounded-md',
  row: 'size-9 rounded-md',
  lg: 'size-12 rounded-lg',
  xl: 'size-16 rounded-lg',
} as const;
const PX = { xs: 20, sm: 24, md: 32, row: 36, lg: 48, xl: 64 } as const;

export function HeroPortrait({
  hero,
  size = 'md',
}: {
  hero: Hero | undefined;
  size?: keyof typeof SIZES;
}) {
  return (
    <Img
      src={hero?.icon}
      alt=""
      width={PX[size]}
      height={PX[size]}
      loading="lazy"
      className={`portrait ${SIZES[size]} shrink-0 object-cover`}
      fallback={
        <span
          aria-hidden="true"
          data-initial={hero?.name.slice(0, 1) ?? ''}
          className={`${SIZES[size]} flex shrink-0 items-center justify-center bg-raised text-xs text-muted before:content-[attr(data-initial)]`}
        />
      }
    />
  );
}
