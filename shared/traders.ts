/**
 * Economy round (2026-12-18, agent E): NPC traders instead of the global shop, and what each currency is for.
 *
 * TRADERS
 * - The shop (key B, panel "Cửa hàng") only works within NPC_TALK_RANGE (+ slack) of a trader NPC (atlas NpcRole
 *   'trader'). C2S traderOpen { npc } → S2C trader (name, region, stock). C2S shopBuy / shopSell carry the npc id.
 * - Each trader has its own stock per item: TRADER_COMMON + TRADER_REGION_GOODS[region of its settlement] (a town's
 *   trader also carries the city goods: traderGoods hub). Stock is saved with the world (WorldExtras.traders). A new
 *   trader starts full.
 * - Restock: every item moves toward its max by `restock` units per ACTIVE world minute (traderRestock), so it only
 *   refills while someone plays. Stock above max (players sold a lot) drains back toward max at the same rate.
 * - Buy price per unit = base × (1 + TRADER_SCARCITY × (1 − stock/max)) (full stock: base; empty: 2 × base), summed
 *   unit by unit as the stock falls (traderBuyTotal), then × the bargainer talent (shopBuyMult), rounded up.
 * - Sell price per unit = base × TRADER_SELL_RATE × (1 − TRADER_GLUT × min(1, stock/max)) (empty stock: half of base,
 *   full: a quarter), summed as the stock rises, × the merchant talent (shopSellMult), rounded down, ≥ 1 per unit.
 *   A trader only buys items it trades, and not beyond TRADER_OVERSTOCK × max.
 * - Base prices: SHOP_ITEMS (shop.ts) + TRADER_EXTRA_PRICES. Never traded: traderNeverTrades (relic, gear, skill
 *   scrolls, skill fragments, reforge stones, bound items, lab key card, boat, coins).
 *
 * - Zone outposts (rework phase 5): outpostGoods(zone) instead of the region goods; zone materials and wards are priced
 *   by zone level (zoneMaterialPrice, zoneWardPrice).
 *
 * - Peoples (2026-12-23): cityGoods(zone, capital) in the cities of other peoples, folkGoods(faction) in every capital, town and
 *   village: their specialties and blueprints, some only from a reputation rank, never bought back. The server sends the final
 *   multipliers of the player with S2C trader (`buy`, `sell`).
 *
 * CURRENCIES: CURRENCY_USES is the "dùng để làm gì" tooltip line of each currency-like item.
 */
import { ITEMS } from './data';
import { SHOP_ITEMS } from './shop';
import { BLUEPRINTS, BLUEPRINT_IDS, blueprintItem } from './survival';
import type { RegionId } from './atlas';
import { EQ_FAMILIES, planItem } from './smithing';
import { eqId, eqOf, type EqBase } from './equipment';
import type { FactionId, RepRankId } from './factions';
import { FOLK_BLUEPRINTS, FOLK_BLUEPRINT_IDS, FOLK_GOODS, FOLK_PRICES } from './folk';
import type { ItemId } from './types';
import { HAZARDS, ZONES, ZONE_ORDER, type ZoneId } from './zones';

/** How much the buy price rises at empty stock (×(1 + this)). */
export const TRADER_SCARCITY = 1.0;
/** A trader pays at most this fraction of the base price (at empty stock). */
export const TRADER_SELL_RATE = 0.5;
/** At full stock the sell price drops by this fraction (0.5: a quarter of base). */
export const TRADER_GLUT = 0.5;
/** A trader stops buying an item at this multiple of its max stock. */
export const TRADER_OVERSTOCK = 2;
/** The server re-sends open trader panels at most this often when stock changed (seconds). */
export const TRADER_REFRESH_SEC = 5;

export interface TraderGood {
  item: ItemId;
  /** Max stock. */
  max: number;
  /** Units restocked per active world minute (default traderRestock). */
  restock?: number;
  /** Reputation rank with the trader's people needed to buy it (factions.ts). */
  rank?: RepRankId;
  /** The trader sells it but never buys it. */
  noBuy?: true;
}

/** Base prices of items SHOP_ITEMS does not list (coins per unit at full stock). */
export const TRADER_EXTRA_PRICES: Partial<Record<ItemId, number>> = {
  herb: 6,
  mushroom: 4,
  hide: 8,
  bone: 3,
  iron_ore: 10,
  copper_ore: 10,
  gravel: 2,
  clay: 4,
  sand: 2,
  fish_raw: 4,
  fish_cooked: 10,
  scrap_metal: 8,
  antiseptic: 30,
  medicine: 60,
  // Blacksmithing 2026-12-21: metal for people who are not smiths (NPC smiths forge it), above the price of the ore.
  leather: 20,
  copper_ingot: 28,
  iron_ingot: 32,
  steel_ingot: 90,
};
/** Smithing plans (every trader tier 3, towns tier 4) and equipment (every trader some tier 1, towns some tier 2). */
export const TRADER_PLAN_PRICE = { 3: 400, 4: 900 } as const;
export const TRADER_EQ_PRICE = { 1: 40, 2: 160 } as const;
const EQ_SOLD: Record<1 | 2, EqBase[]> = {
  1: ['sword', 'bow', 'armor'],
  2: ['sword', 'spear', 'bow', 'staff', 'dagger', 'axe', 'shield', 'head', 'armor', 'hands', 'feet', 'ring', 'amulet'],
};
for (const t of [3, 4] as const) for (const f of EQ_FAMILIES) TRADER_EXTRA_PRICES[planItem(f, t)] = TRADER_PLAN_PRICE[t];
for (const t of [1, 2] as const) for (const b of EQ_SOLD[t]) TRADER_EXTRA_PRICES[eqId(b, t)] = TRADER_EQ_PRICE[t];
const planGoods = (t: 3 | 4): TraderGood[] => EQ_FAMILIES.map((f) => ({ item: planItem(f, t), max: 1, restock: 0.05 }));
const eqGoods = (t: 1 | 2): TraderGood[] => EQ_SOLD[t].map((b) => ({ item: eqId(b, t), max: 1, restock: 0.1 }));

/** Every trader sells these. */
export const TRADER_COMMON: TraderGood[] = [
  { item: 'water', max: 20 },
  { item: 'empty_bottle', max: 10 },
  { item: 'berries', max: 20 },
  { item: 'cooked_meat', max: 8 },
  { item: 'bandage', max: 6 },
  { item: 'arrow', max: 60 },
  { item: 'copper_ingot', max: 10, restock: 0.5 },
  ...eqGoods(1),
  ...planGoods(3),
];

const blueprintGoods: TraderGood[] = BLUEPRINT_IDS.filter((id) => BLUEPRINTS[id].price).map((id) => ({ item: blueprintItem(id), max: 2, restock: 0.1 }));

/** Region specialities (on top of TRADER_COMMON; a repeated item uses the larger max). */
export const TRADER_REGION_GOODS: Record<RegionId, TraderGood[]> = {
  forest: [
    { item: 'wood', max: 120 },
    { item: 'herb', max: 20 },
    { item: 'mushroom', max: 15 },
    { item: 'hide', max: 10 },
    { item: 'raw_meat', max: 15 },
    { item: 'charcoal', max: 20 },
    { item: 'herb_seed', max: 8 },
  ],
  mountain: [
    { item: 'stone', max: 120 },
    { item: 'iron_ore', max: 25 },
    { item: 'copper_ore', max: 20 },
    { item: 'gravel', max: 60 },
    { item: 'charcoal', max: 20 },
    { item: 'copper_ingot', max: 20 },
    { item: 'iron_ingot', max: 20 },
    { item: 'steel_ingot', max: 8, restock: 0.4 },
  ],
  grassland: [
    { item: 'fiber', max: 80 },
    { item: 'berries', max: 40 },
    { item: 'carrot_seed', max: 15 },
    { item: 'potato_seed', max: 15 },
    { item: 'herb_seed', max: 10 },
    { item: 'raw_meat', max: 15 },
    { item: 'hide', max: 8 },
  ],
  riverlands: [
    { item: 'clay', max: 50 },
    { item: 'sand', max: 60 },
    { item: 'fish_raw', max: 20 },
    { item: 'fish_cooked', max: 10 },
    { item: 'empty_bottle', max: 20 },
    { item: 'water', max: 40 },
  ],
  city: [
    { item: 'scrap_metal', max: 30 },
    { item: 'cloth', max: 30 },
    { item: 'antiseptic', max: 8 },
    { item: 'medicine', max: 5 },
    { item: 'bandage', max: 15 },
    { item: 'empty_bottle', max: 30 },
    { item: 'leather', max: 15 },
    { item: 'iron_ingot', max: 20 },
    { item: 'steel_ingot', max: 8, restock: 0.4 },
    ...eqGoods(2),
    ...planGoods(4),
    ...blueprintGoods,
    { item: 'evo_2', max: 1, restock: 0.05 },
  ],
  wild: [
    { item: 'raw_meat', max: 15 },
    { item: 'hide', max: 10 },
    { item: 'bone', max: 20 },
    { item: 'arrow', max: 100 },
    { item: 'wood', max: 40 },
    { item: 'stone', max: 40 },
  ],
};

// ---------------------------------------------------------------- Zone outposts (rework phase 5, zones.ts)

/** Base price of a zone material: 6 + 1.2 × zone.min (Gỗ lõi 18 … Mảnh sao 108). */
export function zoneMaterialPrice(z: ZoneId): number {
  return Math.round(6 + 1.2 * ZONES[z].min);
}
/** Base price of a zone's ward potion: 20 + 2 × zone.min (bog 70 … air 190). */
export function zoneWardPrice(z: ZoneId): number {
  return Math.round(20 + 2 * ZONES[z].min);
}
for (const z of ZONE_ORDER) {
  const m = ZONES[z].material;
  if (m) TRADER_EXTRA_PRICES[m] = zoneMaterialPrice(z);
  const w = HAZARDS[ZONES[z].hazard].ward;
  // Several zones share a hazard: its ward costs what the lowest of them asks.
  if (w) TRADER_EXTRA_PRICES[w] = Math.min(TRADER_EXTRA_PRICES[w] ?? Infinity, zoneWardPrice(z));
}
/** What every outpost trader carries besides its zone's ward and material. */
export const OUTPOST_SUPPLIES: TraderGood[] = [
  { item: 'water', max: 30 },
  { item: 'empty_bottle', max: 15 },
  { item: 'cooked_meat', max: 15 },
  { item: 'bandage', max: 12 },
  { item: 'antiseptic', max: 6 },
  { item: 'medicine', max: 4 },
  { item: 'arrow', max: 150 },
  { item: 'charcoal', max: 20 },
  { item: 'herb', max: 20 },
];
/**
 * Goods of the trader of a zone outpost (LocationKind 'outpost'): OUTPOST_SUPPLIES + the zone's ward (20 in stock) + its
 * material (small stock, so the trader mostly BUYS it from players: it takes up to TRADER_OVERSTOCK × max).
 */
export function outpostGoods(z: ZoneId): TraderGood[] {
  const out: TraderGood[] = [...OUTPOST_SUPPLIES];
  const w = HAZARDS[ZONES[z].hazard].ward;
  if (w) out.push({ item: w, max: 20, restock: 1 });
  const m = ZONES[z].material;
  if (m) out.push({ item: m, max: 10, restock: 0.3 });
  return out.filter((g) => traderBasePrice(g.item) !== null);
}

for (const [item, price] of Object.entries(FOLK_PRICES) as [ItemId, number][]) TRADER_EXTRA_PRICES[item] = price;
for (const id of FOLK_BLUEPRINT_IDS) TRADER_EXTRA_PRICES[blueprintItem(id)] = FOLK_BLUEPRINTS[id].price;

/** Larger max wins; only priced goods. */
function mergeGoods(...lists: TraderGood[][]): TraderGood[] {
  const out = new Map<ItemId, TraderGood>();
  for (const g of lists.flat()) {
    if (traderBasePrice(g.item) === null) continue;
    const old = out.get(g.item);
    if (!old || g.max > old.max) out.set(g.item, g);
  }
  return [...out.values()];
}

/** Specialties of a people: ready-made goods (all but the first from rank friendly) and its two blueprints. */
export function folkGoods(f: FactionId): TraderGood[] {
  return mergeGoods(
    FOLK_GOODS[f].map((item, i) => ({ item, max: i ? 3 : 6, restock: i ? 0.1 : 0.3, noBuy: true as const, ...(i ? { rank: 'friendly' as const } : {}) })),
    FOLK_BLUEPRINT_IDS.filter((id) => FOLK_BLUEPRINTS[id].faction === f).map((id) => ({ item: blueprintItem(id), max: 1, restock: 0.05, noBuy: true as const, rank: FOLK_BLUEPRINTS[id].rank })),
  );
}

/** The trader of a village or capital of another people: what its zone needs and gives, common goods, city goods in a capital. */
export function cityGoods(z: ZoneId, capital: boolean): TraderGood[] {
  return mergeGoods(outpostGoods(z), TRADER_COMMON, capital ? TRADER_REGION_GOODS.city : []);
}

/** Items a trader never buys nor sells. */
const NEVER: ReadonlySet<ItemId> = new Set<ItemId>(['coin', 'relic', 'skill_fragment', 'reforge_stone', 'lab_keycard', 'boat']);
export function traderNeverTrades(item: ItemId): boolean {
  const d = ITEMS[item];
  return !d || NEVER.has(item) || (d.kind === 'gear' && !eqOf(item)) || !!d.skillScroll || !!d.bound;
}

/** Base price of an item at traders (coins per unit at full stock), or null when traders do not price it. */
export function traderBasePrice(item: ItemId): number | null {
  if (traderNeverTrades(item)) return null;
  return SHOP_ITEMS.find((e) => e.item === item)?.price ?? TRADER_EXTRA_PRICES[item] ?? null;
}

/** Default restock per active minute: the max in about 15 minutes, at least 1. */
export function traderRestock(g: TraderGood): number {
  return g.restock ?? Math.max(1, Math.ceil(g.max / 15));
}

/**
 * The goods of a trader in region `region`: common + regional (merged by item, larger max wins), priced ones only.
 * `hub`: the trader of a town (LocationKind 'town') also carries the city goods (the city has no friendly NPCs).
 */
export function traderGoods(region: RegionId, hub = false): TraderGood[] {
  const out = new Map<ItemId, TraderGood>();
  const extra = hub && region !== 'city' ? TRADER_REGION_GOODS.city : [];
  for (const g of [...TRADER_COMMON, ...(TRADER_REGION_GOODS[region] ?? []), ...extra]) {
    if (traderBasePrice(g.item) === null) continue;
    const old = out.get(g.item);
    if (!old || g.max > old.max) out.set(g.item, g);
  }
  return [...out.values()];
}

function fill(stock: number, max: number): number {
  return max > 0 ? Math.max(0, Math.min(1, stock / max)) : 1;
}

/** Coins (float) for one unit bought when the trader holds `stock` of `max`. */
export function traderBuyUnit(base: number, stock: number, max: number): number {
  return base * (1 + TRADER_SCARCITY * (1 - fill(stock, max)));
}

/** Coins (float) for one unit sold to a trader holding `stock` of `max`. */
export function traderSellUnit(base: number, stock: number, max: number): number {
  return base * TRADER_SELL_RATE * (1 - TRADER_GLUT * fill(stock, max));
}

/** Total coins to buy `qty` units starting at `stock` (price rises unit by unit), × buyMult, rounded up, ≥ 1 a unit. */
export function traderBuyTotal(base: number, stock: number, max: number, qty: number, buyMult = 1): number {
  let sum = 0;
  for (let i = 0; i < qty; i++) sum += traderBuyUnit(base, stock - i, max);
  return Math.max(qty, Math.ceil(sum * buyMult - 1e-9));
}

/** Total coins for selling `qty` units starting at `stock` (price falls unit by unit), × sellMult, rounded down, ≥ 1 a unit. */
export function traderSellTotal(base: number, stock: number, max: number, qty: number, sellMult = 1): number {
  let sum = 0;
  for (let i = 0; i < qty; i++) sum += traderSellUnit(base, stock + i, max);
  return Math.max(qty, Math.floor(sum * sellMult + 1e-9));
}

/** One stock line in S2C trader. stock is whole units (the server keeps fractions for slow restocks). */
export interface TraderStockEntry {
  item: ItemId;
  stock: number;
  max: number;
  /** Rank with the trader's people needed to buy it (missing = anybody). */
  rank?: RepRankId;
  /** Sold only, never bought. */
  noBuy?: true;
}

// ---------------------------------------------------------------- Currencies

/** "Dùng để làm gì" tooltip line of currency-like items. */
export const CURRENCY_USES: Partial<Record<ItemId, string>> = {
  coin: '🟡 Dùng để: mua bán với thương nhân, chợ ([[market]]), phí y sĩ, trinh sát, nâng cấp đồ, nâng kỹ năng.',
  relic:
    '💎 Dùng để: nấu thỏi cổ đại, rèn trang bị cổ đại trở lên, xây lò rèn bậc cao, máy lọc tiên tiến, nâng cấp đồ từ +4. Có từ boss, ổ quái, hầm ngục. Thương nhân không mua bán.',
  skill_fragment: '🧩 Dùng để: nâng cấp kỹ năng hoặc chế Cuộn kỹ năng (bảng Kỹ năng, phím [[skills]]).',
  reforge_stone: '💠 Dùng để: rèn lại chỉ số phụ của vũ khí, trang bị (Túi đồ hoặc thẻ ⚒ Nâng cấp, gần bàn chế tạo).',
};
