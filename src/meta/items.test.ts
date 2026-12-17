import { describe, expect, it } from 'vitest';
import { createDb } from '../db/client';
import { createTestDriver } from '../db/test-driver';
import { loadItems } from './items';

const ITEMS = [
  {
    id: 101,
    name: 'Basic Magazine',
    type: 'upgrade',
    item_slot_type: 'weapon',
    cost: 500,
    item_tier: 1,
    shop_image_small_webp: 'https://assets-bucket.deadlock-api.com/i101.webp',
  },
  {
    id: 202,
    name: 'Extra Health',
    type: 'upgrade',
    item_slot_type: 'vitality',
    cost: 500,
    item_tier: 1,
    image_webp: 'https://assets-bucket.deadlock-api.com/i202.webp',
  },
  {
    id: 999,
    name: 'Hero Ability',
    type: 'ability',
  },
];

describe('loadItems', () => {
  it('extrait un catalogue compact et le met en cache', async () => {
    const db = createDb(createTestDriver());
    let calls = 0;
    const fetch = async () => {
      calls++;
      return new Response(JSON.stringify(ITEMS), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const now = Date.UTC(2026, 11, 17);
    const map = await loadItems(db, { fetch, now });
    expect(map.size).toBe(2);
    expect(map.get(101)).toEqual({
      id: 101,
      name: 'Basic Magazine',
      icon: 'https://assets-bucket.deadlock-api.com/i101.webp',
      slot: 'weapon',
      cost: 500,
      tier: 1,
    });
    expect(map.get(202)?.slot).toBe('vitality');
    expect(map.has(999)).toBe(false);
    // Second appel : servi depuis le cache local.
    const map2 = await loadItems(db, { fetch, now });
    expect(map2.size).toBe(2);
    expect(calls).toBe(1);
  });
});
