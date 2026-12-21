// Refait src/demo/catalog.json depuis l'API publique : noms, images, rangs, objets
// et distributions réelles d'un palier. À relancer à la main après un gros patch :
//   node dev/build-demo-catalog.mjs
import { writeFileSync } from 'node:fs';

const API = 'https://api.deadlock-api.com';
const CDN = 'https://assets-bucket.deadlock-api.com/assets-api-res/';
const TIER = 8;
const METRICS =
  'net_worth_per_min player_damage_per_min kills deaths assists kda accuracy crit_shot_rate boss_damage_per_min last_hits denies neutral_damage_per_min healing_per_min'.split(
    ' ',
  );
const LEVELS = [1, 5, 10, 25, 50, 75, 90, 95, 99];

const get = async (path) => {
  const r = await fetch(API + path, { headers: { 'user-agent': 'lockiq-dev' } });
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
};
const short = (url) => (url?.startsWith(CDN) ? url.slice(CDN.length) : null);

const end = Math.floor(Date.now() / 86_400_000) * 86_400;
const [heroes, ranks, items, metrics] = await Promise.all([
  get('/v1/assets/heroes'),
  get('/v1/assets/ranks'),
  get('/v1/assets/items'),
  get(
    `/v1/analytics/player-stats/metrics?bucket=hero&game_mode=normal&match_mode=ranked,unranked&min_average_badge=${TIER * 10 + 1}&max_average_badge=${TIER * 10 + 6}&min_unix_timestamp=${end - 10 * 86_400}&max_unix_timestamp=${end}`,
  ),
]);

const catalog = {
  cdn: CDN,
  heroes: heroes
    .filter((h) => h.player_selectable && !h.disabled && !h.in_development)
    .map((h) => ({
      id: h.id,
      name: h.name,
      type: h.hero_type,
      icon: short(h.images.icon_image_small_webp),
      card: short(h.images.icon_hero_card_webp),
      background: short(h.images.background_image_webp),
    })),
  ranks: ranks.map((r) => ({
    tier: r.tier,
    name: r.name,
    color: r.color,
    image: short(r.images.large_webp),
  })),
  items: items
    .filter((i) => i.type === 'upgrade' && i.shopable && !i.disabled && i.item_tier <= 4)
    .map((i) => ({
      id: i.id,
      name: i.name,
      slot: i.item_slot_type,
      cost: i.cost,
      tier: i.item_tier,
      icon: short(i.shop_image_small_webp ?? i.shop_image_webp ?? i.image_webp),
    })),
  /** Quantiles P1 à P99 par héros, dans l'ordre de `metrics`. */
  metrics: METRICS,
  quantiles: Object.fromEntries(
    metrics.map((row) => [
      row.bucket,
      METRICS.map((m) =>
        LEVELS.map((l) => {
          const v = row[m]?.[`percentile${l}`];
          return v == null ? null : Number(v.toPrecision(4));
        }),
      ),
    ]),
  ),
};
writeFileSync(new URL('../src/demo/catalog.json', import.meta.url), `${JSON.stringify(catalog)}\n`);
console.log(catalog.heroes.length, 'héros', catalog.items.length, 'objets');
