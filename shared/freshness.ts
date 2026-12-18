/**
 * Food freshness per stack (agent S, fix round 2026-12-18; replaces the per-unit random spoilage).
 *
 * - A perishable item (ItemDef.spoilMin) carries Slot.fresh: active-world seconds left. A new stack starts at
 *   freshMax(item) = spoilMin × SPOIL_TIME_MULT minutes. Missing `fresh` on a perishable = full (old saves, code that
 *   built a Slot literal): the server fills it in at its next tick.
 * - The server ages every stack every FRESH_TICK_SEC of active world time (only online players' bags; house storage,
 *   chests and structure containers always) by sec × the container's spoil multiplier (containerSpoilMult): bag, house
 *   storage, chest ×1; 🏺 clay jar ×0.6; 🧳 insulated box ×0.3; ❄️ fridge ×0.05 while powered, ×0.3 without power.
 *   Structure inputs / outputs (food on a campfire, a drying rack) age ×1.
 * - At 0 the WHOLE stack becomes spoiled_food (same slot).
 * - Merging two stacks of the same item (addItem, addSlot, dragging one onto another) keeps the LOWER freshness:
 *   older wins. Trades and market listings carry the freshness of what was given (the lowest the giver holds of that
 *   item); market escrow does not tick.
 * - Preserved food (no spoilMin: dried meat, smoked fish, spoiled food itself) has no freshness.
 */
import { BUILDINGS, ITEMS } from './data';
import { SPOIL_TIME_MULT } from './survival';
import type { BuildingType, Inventory, ItemId, Slot } from './types';

/** The server ages stacks this often (seconds of active world time). */
export const FRESH_TICK_SEC = 5;
/** The bag, house storage and plain chests. */
export const BAG_SPOIL_MULT = 1;

export function perishable(item: ItemId): boolean {
  return !!ITEMS[item]?.spoilMin;
}

/** Seconds a fresh stack of `item` lasts in the bag (0 = never spoils). */
export function freshMax(item: ItemId): number {
  const m = ITEMS[item]?.spoilMin;
  return m ? m * SPOIL_TIME_MULT * 60 : 0;
}

/** Seconds left of a stack (full when missing); Infinity for food that never spoils. */
export function freshOf(s: { item: ItemId; fresh?: number }): number {
  if (!perishable(s.item)) return Infinity;
  const max = freshMax(s.item);
  return typeof s.fresh === 'number' && Number.isFinite(s.fresh) ? Math.max(0, Math.min(max, s.fresh)) : max;
}

/** 0..1 of the full freshness (1 for food that never spoils). */
export function freshFrac(s: { item: ItemId; fresh?: number }): number {
  if (!perishable(s.item)) return 1;
  return freshOf(s) / freshMax(s.item);
}

/** Freshness after merging two stacks: the lower one (older wins). undefined for food that never spoils. */
export function mergeFresh(item: ItemId, a: number | undefined, b: number | undefined): number | undefined {
  if (!perishable(item)) return undefined;
  return Math.min(freshOf({ item, fresh: a }), freshOf({ item, fresh: b }));
}

/** The lowest freshness of `item` among the stacks of `inv` (what a trade / listing of it carries). */
export function minFresh(inv: readonly (Slot | null)[], item: ItemId): number | undefined {
  if (!perishable(item)) return undefined;
  let low: number | undefined;
  for (const s of inv) if (s && s.item === item) low = low === undefined ? freshOf(s) : Math.min(low, freshOf(s));
  return low;
}

/** Spoil rate multiplier of a container (BuildingDef.spoilMult, the fridge's unpowered fallback). */
export function containerSpoilMult(type: BuildingType | 'bag', powered = false): number {
  if (type === 'bag') return BAG_SPOIL_MULT;
  const def = BUILDINGS[type];
  if (def.spoilMultUnpowered !== undefined && !powered) return def.spoilMultUnpowered;
  return def.spoilMult ?? BAG_SPOIL_MULT;
}

/**
 * Ages every perishable stack of `slots` by `sec` × `mult` (in place). A stack that reaches 0 becomes spoiled_food in
 * the same slot. Fills in a missing `fresh`. Returns the number of units that spoiled.
 */
export function ageStacks(slots: (Slot | null)[], sec: number, mult = 1): number {
  let spoiled = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || !perishable(s.item)) continue;
    const left = freshOf(s) - sec * mult;
    if (left > 0) {
      s.fresh = Math.round(left * 100) / 100;
      continue;
    }
    spoiled += s.qty;
    slots[i] = { item: 'spoiled_food', qty: Math.min(s.qty, ITEMS.spoiled_food.maxStack) };
  }
  return spoiled;
}

/** Ages one stack-like object (structure in / out). Returns true when it spoiled (the caller swaps the item). */
export function ageStack(s: { item: ItemId; qty: number; fresh?: number }, sec: number, mult = 1): boolean {
  if (!perishable(s.item)) return false;
  const left = freshOf(s) - sec * mult;
  if (left > 0) {
    s.fresh = Math.round(left * 100) / 100;
    return false;
  }
  s.item = 'spoiled_food';
  delete s.fresh;
  return true;
}

/** "còn 42 phút", "còn 30 giây", "còn 2 giờ 5 phút" (UI). */
export function freshText(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `còn ${s} giây`;
  const m = Math.floor(s / 60);
  if (m < 60) return `còn ${m} phút`;
  const h = Math.floor(m / 60);
  return m % 60 ? `còn ${h} giờ ${m % 60} phút` : `còn ${h} giờ`;
}

/** Copies the freshness of `from` onto a slot made for the same perishable item (helper for code building Slots). */
export function withFresh<T extends { item: ItemId; fresh?: number }>(s: T, fresh: number | undefined): T {
  if (perishable(s.item) && fresh !== undefined) s.fresh = fresh;
  return s;
}

/** Sets missing freshness on every perishable stack of an inventory (e.g. after loading). */
export function fillFresh(inv: Inventory): void {
  for (const s of inv) if (s && perishable(s.item) && s.fresh === undefined) s.fresh = freshMax(s.item);
}
