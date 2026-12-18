/**
 * Gear (trang bị): four equipment slots, added 2026-12-17 (same protocol version) at the user's request
 * ("bộ trang bị vũ khí, áo giáp, tay, chân: 4 món tăng công thủ cho người chơi").
 *
 * A gear piece is an item of kind 'gear' (ItemDef.gear: part, tier, atk, def; data.ts). Worn in its part's slot
 * (C2S equip / unequip, SelfState.equip) it gives:
 * - công (atk): +atk % damage on every hit on a monster, melee and bow alike (gearAtkMult), on top of the held
 *   weapon, its upgrade level and the strength talent. Gathering is not affected.
 * - thủ (def): damage taken from monsters × 100 / (100 + def) (gearDefMult: 50 def halves it, never reaches 0),
 *   on top of the toughness talent and before the night fog.
 * Each upgrade level of a piece (Slot.lvl, shop.ts; C2S itemUpgrade in the bag or gearUpgrade when worn) adds
 * GEAR_LEVEL_BONUS of its base atk and def. Wearing all four parts of one tier adds GEAR_SET_BONUS[tier].
 * Held in the hand a gear piece is just a fist. Gear is kept on death, can be traded (the market takes it only
 * at +0, like tools), and is crafted once like tools (ownsItem counts worn gear).
 *
 * Tiers: 1 Bộ Thợ săn (crafted from wood, stone, fiber, coins), 2 Bộ Tinh thạch (dungeon crystals, workbench),
 * 3 Bộ Cổ vương (crystals and ancient shards, workbench; also dropped by deep dungeon floor bosses, dungeon.ts).
 */
import { ITEMS } from './data';
import { slotLevel } from './shop';
import { rarityMult } from './rarity';
import type { Equipment, GearPart, GearTier, ItemId, Slot } from './types';

/** Display order of the equipment slots. */
export const GEAR_PARTS: GearPart[] = ['weapon', 'armor', 'hands', 'feet', 'cloak'];
/** The four parts of a gear set (the cloak, survival 2026-12-18, is clothing and not part of any set). */
export const SET_PARTS: GearPart[] = ['weapon', 'armor', 'hands', 'feet'];

/** Slot names and placeholder icons (shown in an empty slot). */
export const GEAR_PART_INFO: Record<GearPart, { name: string; icon: string }> = {
  weapon: { name: 'Vũ khí', icon: '⚔️' },
  armor: { name: 'Áo giáp', icon: '🛡️' },
  hands: { name: 'Găng tay', icon: '🧤' },
  feet: { name: 'Giày', icon: '🥾' },
  cloak: { name: 'Áo khoác', icon: '🧥' },
};

/** Set names and their UI color (slot border, tooltip title). */
export const GEAR_TIERS: Record<GearTier, { name: string; color: string }> = {
  1: { name: 'Bộ Thợ săn', color: '#c08a4a' },
  2: { name: 'Bộ Tinh thạch', color: '#4fc3f7' },
  3: { name: 'Bộ Cổ vương', color: '#ffc940' },
};

/** Each upgrade level of a gear piece adds this fraction of its base atk and def (+5: ×2). */
export const GEAR_LEVEL_BONUS = 0.2;

/** All four parts of one tier worn at once: extra atk and def. */
export const GEAR_SET_BONUS: Record<GearTier, { atk: number; def: number }> = {
  1: { atk: 5, def: 5 },
  2: { atk: 10, def: 10 },
  3: { atk: 15, def: 15 },
};

/** Whether `item` is a gear piece (worn, not held). */
export function isGear(item: ItemId): boolean {
  return !!ITEMS[item].gear;
}

/** The equipment slot a gear piece goes into, or null for other items. */
export function gearPart(item: ItemId): GearPart | null {
  return ITEMS[item].gear?.part ?? null;
}

/** atk / def of one gear piece at its upgrade level (rounded to whole points); 0 / 0 for anything else. */
export function gearPieceStats(slot: Slot | null | undefined): { atk: number; def: number } {
  const g = slot ? ITEMS[slot.item].gear : undefined;
  if (!g) return { atk: 0, def: 0 };
  // RPG overhaul 2026-12-18: rarity multiplies the base before the upgrade level (rarity.ts).
  const mult = rarityMult(slot) * (1 + GEAR_LEVEL_BONUS * slotLevel(slot));
  return { atk: Math.round(g.atk * mult), def: Math.round(g.def * mult) };
}

/** The tier of a full set worn (all four parts of that tier), or null. */
export function gearSetTier(equip: Equipment | null | undefined): GearTier | null {
  if (!equip) return null;
  let tier: GearTier | null = null;
  for (const part of SET_PARTS) {
    const s = equip[part];
    const g = s ? ITEMS[s.item].gear : undefined;
    if (!g || g.part !== part) return null;
    if (tier === null) tier = g.tier;
    else if (g.tier !== tier) return null;
  }
  return tier;
}

/** Total công / thủ of the worn gear, set bonus included. A piece in the wrong slot counts for nothing. */
export function gearStats(equip: Equipment | null | undefined): { atk: number; def: number; set: GearTier | null } {
  let atk = 0;
  let def = 0;
  for (const part of GEAR_PARTS) {
    const s = equip?.[part];
    if (!s || ITEMS[s.item].gear?.part !== part) continue;
    const st = gearPieceStats(s);
    atk += st.atk;
    def += st.def;
  }
  const set = gearSetTier(equip);
  if (set) {
    atk += GEAR_SET_BONUS[set].atk;
    def += GEAR_SET_BONUS[set].def;
  }
  return { atk, def, set };
}

/** Damage multiplier on hits against monsters from `atk` công points: 1 + atk / 100. */
export function gearAtkMult(atk: number): number {
  return 1 + Math.max(0, atk) / 100;
}

/** Damage-taken multiplier from `def` thủ points: 100 / (100 + def) (50 → ×0.67, 100 → ×0.5). */
export function gearDefMult(def: number): number {
  return 100 / (100 + Math.max(0, def));
}
