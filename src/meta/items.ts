// Référentiel compact des objets Deadlock (/v1/assets/items) : nom, icône,
// catégorie (weapon / vitality / spirit), coût et palier. Mis en cache localement
// une semaine ; hors ligne, le cache reste utilisable.
import { z } from 'zod';
import type { Db } from '../db/client';
import { type AssetOptions, cachedAsset } from './heroes';

export type ItemSlot = 'weapon' | 'vitality' | 'spirit' | 'other';

export interface ItemAsset {
  id: number;
  name: string;
  icon: string | null;
  slot: ItemSlot;
  cost: number | null;
  tier: number | null;
}

const rawItem = z.object({
  id: z.number(),
  name: z.string().min(1),
  type: z.string().optional(),
  item_slot_type: z.string().optional(),
  cost: z.number().nullable().optional(),
  item_tier: z.number().nullable().optional(),
  shop_image_small_webp: z.string().url().optional(),
  shop_image_webp: z.string().url().optional(),
  image_webp: z.string().url().optional(),
});

function normalizeSlot(raw?: string): ItemSlot {
  const s = (raw ?? '').toLowerCase();
  if (s === 'weapon') return 'weapon';
  if (s === 'vitality') return 'vitality';
  if (s === 'spirit') return 'spirit';
  return 'other';
}

export async function loadItems(
  db: Db,
  options: AssetOptions = {},
): Promise<Map<number, ItemAsset>> {
  const items = await cachedAsset(
    db,
    '/v1/assets/items',
    (list) =>
      list.flatMap((raw) => {
        const r = rawItem.safeParse(raw);
        if (!r.success) return [];
        // On garde les améliorations achetables (upgrades) et tout objet nommé.
        if (r.data.type && r.data.type !== 'upgrade' && !r.data.item_slot_type) return [];
        return [
          {
            id: r.data.id,
            name: r.data.name,
            icon:
              r.data.shop_image_small_webp ?? r.data.shop_image_webp ?? r.data.image_webp ?? null,
            slot: normalizeSlot(r.data.item_slot_type),
            cost: r.data.cost ?? null,
            tier: r.data.item_tier ?? null,
          },
        ];
      }),
    options,
  );
  return new Map(items.map((item) => [item.id, item]));
}
