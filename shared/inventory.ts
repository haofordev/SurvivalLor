/** Pure inventory helpers shared by server (authoritative) and client (UI checks). */
import { ITEMS } from './data';
import { eqStatePlain } from './eqslot';
import { freshOf, mergeFresh, perishable } from './freshness';
import type { Cost, Inventory, ItemId, Slot } from './types';

export function countItem(inv: Inventory, item: ItemId): number {
  let n = 0;
  for (const s of inv) if (s && s.item === item) n += s.qty;
  return n;
}

export function canAfford(inv: Inventory, cost: Cost): boolean {
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) {
    if (countItem(inv, item) < qty) return false;
  }
  return true;
}

/**
 * Adds qty of item, filling existing stacks first, then empty slots. Mutates inv. Returns the amount that did not fit.
 * Perishable items (freshness.ts): new stacks get `fresh` (default: full, freshMax); a stack it merges into keeps the
 * lower freshness (older wins).
 */
export function addItem(inv: Inventory, item: ItemId, qty: number, fresh?: number): number {
  const max = ITEMS[item].maxStack;
  const per = perishable(item);
  const f = per ? freshOf({ item, fresh }) : undefined;
  let left = qty;
  for (const s of inv) {
    if (left <= 0) break;
    if (s && s.item === item && s.qty < max) {
      const put = Math.min(max - s.qty, left);
      s.qty += put;
      left -= put;
      if (per) s.fresh = mergeFresh(item, s.fresh, f);
    }
  }
  for (let i = 0; i < inv.length && left > 0; i++) {
    if (!inv[i]) {
      const put = Math.min(max, left);
      inv[i] = per ? { item, qty: put, fresh: f } : { item, qty: put };
      left -= put;
    }
  }
  return left;
}

/** Whether qty of item would fully fit, without changing inv. */
export function canFit(inv: Inventory, item: ItemId, qty: number): boolean {
  const copy = inv.map((s) => (s ? { ...s } : null));
  return addItem(copy, item, qty) === 0;
}

/** Not upgraded, no rarity, no affixes, normal quality, not worn down (equipment rework 2026-12-21). */
function plain(s: Slot): boolean {
  return !(s.lvl && s.lvl > 0) && !(s.rar && s.rar > 0) && !(s.aff && s.aff.length) && eqStatePlain(s);
}

/**
 * Removes qty of item, taking from the last stacks first, and plain copies before upgraded (Slot.lvl) or rare
 * (Slot.rar / aff) ones. Mutates inv. Returns the amount actually removed.
 */
export function removeItem(inv: Inventory, item: ItemId, qty: number): number {
  let left = qty;
  for (const upgraded of [false, true]) {
    for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
      const s = inv[i];
      if (s && s.item === item && !plain(s) === upgraded) {
        const take = Math.min(s.qty, left);
        s.qty -= take;
        left -= take;
        if (s.qty <= 0) inv[i] = null;
      }
    }
  }
  return qty - left;
}

/** How many of item are held without an upgrade level, rarity or affixes (what the market may take). */
export function countPlain(inv: Inventory, item: ItemId): number {
  let n = 0;
  for (const s of inv) if (s && s.item === item && plain(s)) n += s.qty;
  return n;
}

/** Removes a whole cost. Caller must check canAfford first. Mutates inv. */
export function removeCost(inv: Inventory, cost: Cost): void {
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) removeItem(inv, item, qty);
}

export function emptyInventory(size: number): Inventory {
  return Array.from({ length: size }, () => null);
}
