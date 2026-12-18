/**
 * NPC shop (cửa hàng) and item upgrades (nâng cấp vật phẩm). Added 2026-12-17, same protocol version.
 *
 * Shop: usable anywhere (key B), no stock limit. It sells each SHOP_ITEMS entry at `price` coins per unit
 * and buys it back from players at shopSellPrice = price × SHOP_BUYBACK (half: the shop sells wood at 2,
 * buys it at 1). Only SHOP_ITEMS can be bought or sold there; coins and ancient shards never.
 *
 * Upgrades: a crafted tool or weapon (ITEMS kind 'tool' / 'weapon', maxStack 1) carries an upgrade level in
 * its inventory slot (Slot.lvl, 0..ITEM_MAX_LEVEL; missing = 0). Upgrading to level L pays itemUpgradeCost(L)
 * and needs the workbench, like crafting: within STATION_RANGE of one, or inside the fence of your own (or a
 * town member's) house. Each level adds ITEM_LEVEL_DAMAGE × base damage and, for a tool, ITEM_LEVEL_GATHER
 * gather power on the node kinds it is made for (the axe on trees, the pickaxe on rocks). Talents still apply
 * on top (see hitDamage / gatherPowerWith in progression.ts). The level stays with the item through swaps,
 * house storage and saves. The market never takes an upgraded item: removeItem uses plain copies first, and
 * marketPost is refused when there are not enough plain copies (countPlain).
 */
import { ITEMS, gatherPower, weaponDamage } from './data';
import { BLUEPRINTS, BLUEPRINT_IDS, blueprintItem } from './survival';
import { CLASS_SCROLLS, CLASS_SCROLL_SHOP } from './classes';
import type { ClassId, Cost, ItemId, NodeKind, Slot } from './types';
import type { TalentEffects } from './progression';
import { MARKET_MAX_LISTINGS } from './constants';

// ---------------------------------------------------------------- Shop

/** The shop buys back at this fraction of its selling price (rounded down, at least 1 coin). */
export const SHOP_BUYBACK = 0.5;
/** Most units per shopBuy / shopSell request. */
export const SHOP_MAX_QTY = 9999;

export interface ShopEntry {
  item: ItemId;
  /** Coins per unit the player pays to buy it from the shop. */
  price: number;
}

/** What the shop trades, in display order. Prices are even, so the buy-back is exactly half. */
export const SHOP_ITEMS: ShopEntry[] = [
  { item: 'wood', price: 2 },
  { item: 'stone', price: 4 },
  { item: 'fiber', price: 4 },
  { item: 'berries', price: 2 },
  { item: 'raw_meat', price: 4 },
  { item: 'cooked_meat', price: 10 },
  { item: 'arrow', price: 2 },
  { item: 'bandage', price: 16 },
  { item: 'water', price: 2 },
  // Survival 2026-12-18: bottles, seeds, cloth, charcoal, and the blueprints that have a price (BlueprintDef.price).
  { item: 'empty_bottle', price: 5 },
  { item: 'carrot_seed', price: 4 },
  { item: 'potato_seed', price: 6 },
  { item: 'herb_seed', price: 6 },
  { item: 'cloth', price: 8 },
  { item: 'charcoal', price: 6 },
  ...BLUEPRINT_IDS.filter((id) => BLUEPRINTS[id].price).map((id) => ({ item: blueprintItem(id), price: BLUEPRINTS[id].price! })),
  // Round B (2026-12-18): tier E class scrolls (classes.ts CLASS_SCROLL_SHOP).
  ...(Object.entries(CLASS_SCROLL_SHOP) as [ClassId, number][]).map(([c, price]) => ({ item: CLASS_SCROLLS[c], price })),
];

/** Coins per unit to buy `item` from the shop, or null when the shop does not trade it. */
export function shopBuyPrice(item: ItemId): number | null {
  return SHOP_ITEMS.find((e) => e.item === item)?.price ?? null;
}

/** Coins per unit the shop pays for `item` (half its price), or null when the shop does not trade it. */
export function shopSellPrice(item: ItemId): number | null {
  const price = shopBuyPrice(item);
  return price === null ? null : Math.max(1, Math.floor(price * SHOP_BUYBACK));
}

/**
 * Round B (2026-12-18): price a player pays per unit after the bargainer talent (TalentEffects.shopBuyMult):
 * ceil(price × mult), at least 1. null when the shop does not trade it. Server and client both use this.
 */
export function shopBuyPriceFor(item: ItemId, eff: Pick<TalentEffects, 'shopBuyMult'>): number | null {
  const price = shopBuyPrice(item);
  return price === null ? null : Math.max(1, Math.ceil(price * eff.shopBuyMult - 1e-9));
}

/**
 * Round B (2026-12-18): coins per unit the shop pays a player after the merchant talent (TalentEffects.shopSellMult):
 * floor(buy-back × mult), at least 1. The talent caps (buy ≥ 0.7, sell ≤ 1.3 × half) keep it below the buy price.
 */
export function shopSellPriceFor(item: ItemId, eff: Pick<TalentEffects, 'shopSellMult'>): number | null {
  const back = shopSellPrice(item);
  return back === null ? null : Math.max(1, Math.floor(back * eff.shopSellMult + 1e-9));
}

/** Round B (2026-12-18): open market orders a player may have: MARKET_MAX_LISTINGS + the stall_keeper talent. */
export function marketOrderLimit(eff: Pick<TalentEffects, 'marketSlots'>): number {
  return MARKET_MAX_LISTINGS + Math.max(0, Math.floor(eff.marketSlots));
}

// ---------------------------------------------------------------- Item upgrades

export const ITEM_MAX_LEVEL = 5;
/** Each upgrade level adds this fraction of the item's base damage. */
export const ITEM_LEVEL_DAMAGE = 0.2;
/** Each upgrade level adds this much gather power on the node kinds a tool is made for. */
export const ITEM_LEVEL_GATHER = 1;
/** XP for an upgrade to level L: ITEM_UPGRADE_XP × L. */
export const ITEM_UPGRADE_XP = 10;

/** Tools, weapons and gear pieces (maxStack 1) can be upgraded. Gear since 2026-12-17 (each level: GEAR_LEVEL_BONUS, gear.ts). */
export function isUpgradeable(item: ItemId): boolean {
  const def = ITEMS[item];
  return (def.kind === 'tool' || def.kind === 'weapon' || def.kind === 'gear') && def.maxStack === 1;
}

/** The upgrade level of a slot: 0..ITEM_MAX_LEVEL (missing or invalid lvl = 0). */
export function slotLevel(s: Slot | null | undefined): number {
  const lvl = s?.lvl;
  if (typeof lvl !== 'number' || !Number.isFinite(lvl) || lvl <= 0) return 0;
  return Math.min(ITEM_MAX_LEVEL, Math.floor(lvl));
}

/**
 * Cost to upgrade an item to level `to` (1..ITEM_MAX_LEVEL): 10·L wood, 10·L stone, 10·L coins, and from
 * level 4 on also L − 3 ancient shards. Total from +0 to +5: 150 wood, 150 stone, 150 coins, 3 shards.
 * Gear of tier 2 / 3 (gear.ts, pass `item`) also takes 2·(tier − 1)·L crystals (tier 2: 30 for +0 → +5, tier 3: 60).
 */
export function itemUpgradeCost(to: number, item?: ItemId): Cost {
  const cost: Cost = { wood: 10 * to, stone: 10 * to, coin: 10 * to };
  if (to >= 4) cost.ancient_shard = to - 3;
  const tier = item ? ITEMS[item].gear?.tier ?? 0 : 0;
  if (tier >= 2) cost.crystal = 2 * (tier - 1) * to;
  return cost;
}

/**
 * Round B (2026-12-18): itemUpgradeCost after the smith talent (TalentEffects.upgradeCostMult): every entry
 * × mult, rounded up, at least 1. Server (shop.ts upgradeItem) and client (upgrade tab) both use this.
 */
export function itemUpgradeCostFor(to: number, item: ItemId | undefined, eff: Pick<TalentEffects, 'upgradeCostMult'>): Cost {
  const out: Cost = {};
  for (const [k, q] of Object.entries(itemUpgradeCost(to, item)) as [ItemId, number][]) out[k] = Math.max(1, Math.ceil(q * eff.upgradeCostMult - 1e-9));
  return out;
}

/** Base damage of `held` at upgrade level `lvl` (before talents and gear atk, gear.ts). Bare hands have no level. */
export function leveledDamage(held: ItemId | null, lvl: number): number {
  // Only items with damage of their own get stronger (an upgraded gear piece held in the hand is still a fist).
  return weaponDamage(held) * (1 + ITEM_LEVEL_DAMAGE * (held && ITEMS[held].damage ? lvl : 0));
}

/** Base gather power of `held` on `kind` at upgrade level `lvl` (before talents). */
export function leveledGatherPower(held: ItemId | null, kind: NodeKind, lvl: number): number {
  const bonus = held && lvl > 0 && ITEMS[held].gather?.[kind] ? ITEM_LEVEL_GATHER * lvl : 0;
  return gatherPower(held, kind) + bonus;
}

/** Display name with its level: "Kiếm đá +2" (no suffix at level 0). */
export function itemLabel(item: ItemId, lvl = 0): string {
  return lvl > 0 ? `${ITEMS[item].name} +${lvl}` : ITEMS[item].name;
}
