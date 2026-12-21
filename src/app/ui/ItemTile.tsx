// Icône d'un objet, cernée de la couleur de sa catégorie dans le jeu. Décorative :
// le nom est écrit à côté ou en infobulle.
import type { ItemAsset, ItemSlot } from '../../meta/items';
import { Img } from './Img';

export const SLOT_COLOR: Record<ItemSlot, string> = {
  weapon: '#d99a43',
  vitality: '#7fae4a',
  spirit: '#a98be0',
  other: 'var(--color-border-strong)',
};
const SIZES = { sm: 'size-7', md: 'size-9', lg: 'size-11' } as const;

export function ItemTile({
  asset,
  size = 'md',
  dim = false,
}: {
  asset: ItemAsset | undefined;
  size?: keyof typeof SIZES;
  /** Objet revendu. */
  dim?: boolean;
}) {
  return (
    <span
      title={asset?.name}
      className={`${SIZES[size]} grid shrink-0 place-items-center overflow-hidden rounded-md border-b-2 bg-elevated text-xs text-muted ${
        dim ? 'opacity-45' : ''
      }`}
      style={{ borderColor: SLOT_COLOR[asset?.slot ?? 'other'] }}
    >
      <Img
        src={asset?.icon}
        alt=""
        loading="lazy"
        className="size-full object-cover"
        fallback={<span aria-hidden="true">{asset?.name.slice(0, 2) ?? '?'}</span>}
      />
    </span>
  );
}
