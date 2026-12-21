/**
 * NPC shop (cửa hàng) and item upgrades (nâng cấp vật phẩm). Added 2026-12-17, same protocol version.
 *
 * Shop: since the economy round (2026-12-18) there is no global shop: trading happens at trader NPCs with their own
 * stock (traders.ts). SHOP_ITEMS is the base price list of traders (traderBasePrice, plus TRADER_EXTRA_PRICES).
 *
 * Upgrades: a crafted tool or weapon (ITEMS kind 'tool' / 'weapon', maxStack 1) carries an upgrade level in
 * its inventory slot (Slot.lvl, 0..ITEM_MAX_LEVEL; missing = 0). Upgrading to level L pays itemUpgradeCost(L)
 * and needs the workbench, like crafting: within STATION_RANGE of one, or near a blacksmith NPC. Each level adds ITEM_LEVEL_DAMAGE × base damage and, for a tool, ITEM_LEVEL_GATHER
 * gather power on the node kinds it is made for (the axe on trees, the pickaxe on rocks). Talents still apply
 * on top (see hitDamage / gatherPowerWith in progression.ts). The level stays with the item through swaps,
 * house storage and saves. The market never takes an upgraded item: removeItem uses plain copies first, and
 * marketPost is refused when there are not enough plain copies (countPlain).
 */
import { ITEMS, gatherPower, weaponDamage } from './data';
import { eqOf } from './equipment';
import { mainMaterial } from './smithing';
import { BLUEPRINTS, BLUEPRINT_IDS, blueprintItem } from './survival';
import { EVO_SCROLLS, EVO_SCROLL_SHOP } from './awakening';
import type { EvoScrollClass, Cost, ItemId, NodeKind, Slot } from './types';
import type { TalentEffects } from './progression';
import { MARKET_MAX_LISTINGS } from './constants';

// ---------------------------------------------------------------- Shop

/** Most units per shopBuy / shopSell request (traders). */
export const SHOP_MAX_QTY = 9999;

export interface ShopEntry {
  item: ItemId;
  /** Base coins per unit (a trader's price at full stock). */
  price: number;
}

/** Base price list of traders, in display order (traders.ts picks what each trader carries). */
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
  // Awakening round (2026-12-18): evolution scrolls (awakening.ts EVO_SCROLL_SHOP).
  ...(Object.entries(EVO_SCROLL_SHOP) as [EvoScrollClass, number][]).map(([c, price]) => ({ item: EVO_SCROLLS[c], price })),
];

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
 * Cost to upgrade an item to level `to` (1..ITEM_MAX_LEVEL).
 * - Tools, clothing and tier-1 equipment: 10·L wood, 10·L stone, 10·L coins, and from level 4 on L − 3 relics.
 * - Equipment of tier t ≥ 2 (2026-12-21): 10·L stone, 10·L·t coins, ⌈L/2⌉ of the tier's main material (mainMaterial:
 *   ingots, plates, star metal), and from level 4 on (L − 3)·⌈t/3⌉ relics.
 */
export function itemUpgradeCost(to: number, item?: ItemId): Cost {
  const t = item ? (eqOf(item)?.tier ?? 1) : 1;
  const cost: Cost = t <= 1 ? { wood: 10 * to, stone: 10 * to, coin: 10 * to } : { stone: 10 * to, coin: 10 * to * t, [mainMaterial(t)]: Math.ceil(to / 2) };
  const relic = to >= 4 ? (to - 3) * Math.ceil(t / 3) : 0;
  if (relic > 0) cost.relic = relic;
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
