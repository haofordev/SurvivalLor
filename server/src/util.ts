/** Small validation / math helpers. */
import { ITEMS, addItem, isUpgradeable, slotLevel, type Cost, type Inventory, type ItemId, type Slot } from '../../shared/index';

export function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/** Own-property check that also narrows `key` to the object's keys. */
export function hasKey<T extends object>(obj: T, key: unknown): key is keyof T {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

/** Numeric part of an entity id like "b42" (NaN if malformed). */
export function idNumber(id: string): number {
  return /^[a-z]\d+$/.test(id) ? Number(id.slice(1)) : NaN;
}

// ---------------------------------------------------------------- Phase 2 helpers


export function isItemId(v: unknown): v is ItemId {
  return hasKey(ITEMS, v);
}

/** A valid slot { item, qty } with 1 ≤ qty (not capped). */
export function parseSlot(v: unknown): Slot | null {
  const s = v as { item?: unknown; qty?: unknown } | null;
  if (!s || typeof s !== 'object' || !isItemId(s.item) || !isInt(s.qty) || s.qty < 1) return null;
  return { item: s.item, qty: s.qty };
}

/**
 * Slot array of exactly `size`, dropping invalid entries and capping stacks at maxStack.
 * An upgrade level (Slot.lvl) is kept only on upgradeable items, as an integer 1..ITEM_MAX_LEVEL.
 */
export function sanitizeSlots(raw: unknown, size: number): (Slot | null)[] {
  const out: (Slot | null)[] = Array.from({ length: size }, () => null);
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < size && i < raw.length; i++) {
    const s = parseSlot(raw[i]);
    if (!s) continue;
    const slot: Slot = { item: s.item, qty: Math.min(s.qty, ITEMS[s.item].maxStack) };
    const lvl = isUpgradeable(s.item) ? slotLevel(raw[i] as Slot) : 0;
    if (lvl > 0) slot.lvl = lvl;
    out[i] = slot;
  }
  return out;
}

/**
 * Puts a whole slot's contents into `inv`: plain items stack like addItem; an upgraded item keeps its level
 * and only goes into an empty slot. Mutates inv. Returns the amount that did not fit.
 */
export function addSlot(inv: Inventory, s: Slot): number {
  const lvl = slotLevel(s);
  if (lvl <= 0) return addItem(inv, s.item, s.qty);
  const i = inv.findIndex((x) => !x);
  if (i < 0) return s.qty;
  inv[i] = { item: s.item, qty: s.qty, lvl };
  return 0;
}

export function sanitizeCost(raw: unknown): Cost | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Cost = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isItemId(k) && isInt(v) && v > 0) out[k] = v;
  }
  return out;
}

export function itemLabel(item: ItemId, qty: number): string {
  return `${qty} ${ITEMS[item].icon} ${ITEMS[item].name}`;
}
