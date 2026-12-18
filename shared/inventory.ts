/** Pure inventory helpers shared by server (authoritative) and client (UI checks). */
import { ITEMS } from './data';
import type { Cost, Inventory, ItemId } from './types';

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

/** Adds qty of item, filling existing stacks first, then empty slots. Mutates inv. Returns the amount that did not fit. */
export function addItem(inv: Inventory, item: ItemId, qty: number): number {
  const max = ITEMS[item].maxStack;
  let left = qty;
  for (const s of inv) {
    if (left <= 0) break;
    if (s && s.item === item && s.qty < max) {
      const put = Math.min(max - s.qty, left);
      s.qty += put;
      left -= put;
    }
  }
  for (let i = 0; i < inv.length && left > 0; i++) {
    if (!inv[i]) {
      const put = Math.min(max, left);
      inv[i] = { item, qty: put };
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

/**
 * Removes qty of item, taking from the last stacks first, and plain copies before upgraded ones (Slot.lvl).
 * Mutates inv. Returns the amount actually removed.
 */
export function removeItem(inv: Inventory, item: ItemId, qty: number): number {
  let left = qty;
  for (const upgraded of [false, true]) {
    for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
      const s = inv[i];
      if (s && s.item === item && !!(s.lvl && s.lvl > 0) === upgraded) {
        const take = Math.min(s.qty, left);
        s.qty -= take;
        left -= take;
        if (s.qty <= 0) inv[i] = null;
      }
    }
  }
  return qty - left;
}

/** How many of item are held without an upgrade level (what the market may take). */
export function countPlain(inv: Inventory, item: ItemId): number {
  let n = 0;
  for (const s of inv) if (s && s.item === item && !(s.lvl && s.lvl > 0)) n += s.qty;
  return n;
}

/** Removes a whole cost. Caller must check canAfford first. Mutates inv. */
export function removeCost(inv: Inventory, cost: Cost): void {
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) removeItem(inv, item, qty);
}

export function emptyInventory(size: number): Inventory {
  return Array.from({ length: size }, () => null);
}
