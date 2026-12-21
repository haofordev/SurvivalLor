/** Small validation / math helpers. */
import { ITEMS, addSlot as addSlotShared, copyEqState, freshMax, isUpgradeable, migrateItemId, perishable, sanitizeRarity, slotLevel, type Cost, type Inventory, type ItemId, type Slot } from '../../shared/index';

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

/** A valid slot { item, qty } with 1 ≤ qty (not capped). Old weapon / gear ids become their equipment item (LEGACY_EQUIPMENT). */
export function parseSlot(v: unknown): Slot | null {
  const s = v as { item?: unknown; qty?: unknown } | null;
  if (!s || typeof s !== 'object') return null;
  const item = migrateItemId(s.item);
  if (!isItemId(item) || !isInt(s.qty) || s.qty < 1) return null;
  return { item, qty: s.qty };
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
    // Rarity and affixes (RPG overhaul 2026-12-18): kept on weapons / gear, cleaned (rarity.ts sanitizeRarity).
    const r = raw[i] as Slot;
    if (r.rar !== undefined) slot.rar = r.rar;
    if (r.aff !== undefined) slot.aff = r.aff;
    // Freshness (agent S, freshness.ts): kept on perishables; missing = full.
    if (perishable(s.item) && isNum(r.fresh) && r.fresh >= 0) slot.fresh = Math.min(freshMax(s.item), r.fresh);
    out[i] = copyEqState(sanitizeRarity(slot), r); // quality and durability (2026-12-21, eqslot.ts)
  }
  return out;
}

/** A saved list of slots of any length (items waiting for bag room), cleaned; empty entries dropped. */
export function sanitizeSlotList(raw: unknown, max = 400): Slot[] {
  return Array.isArray(raw) ? sanitizeSlots(raw, Math.min(max, raw.length)).filter((s): s is Slot => !!s) : [];
}

/** Moved to shared/trade.ts (also used by trades); re-exported for the chest code. */
export { addSlot } from '../../shared/index';

/** Puts one whole slot (keeping level, rarity, affixes) into `inv`; false (nothing put) when it does not all fit. */
export function putSlot(inv: Inventory, s: Slot): boolean {
  const copy = inv.map((x) => (x ? { ...x } : null));
  if (addSlotShared(copy, s) > 0) return false;
  inv.splice(0, inv.length, ...copy);
  return true;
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
