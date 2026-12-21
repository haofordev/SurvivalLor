/**
 * Equipment instances (Slot) of the 2026-12-21 rework: quality (Slot.q), durability (Slot.dur), level requirement and
 * the "usable" rule, shared by the server and the client. Tables: equipment.ts.
 *
 * - Slot.q missing = DEFAULT_QUALITY, Slot.dur missing = full; the server stores neither when it is the default, so two
 *   equal pieces are equal slots.
 * - usableSlot(slot, level): the slot itself when it works in the hand (or worn) of a level-`level` character, else null:
 *   broken (dur 0) or below its tier's level. Everything that reads a held item as a weapon or a tool goes through it, so
 *   a broken or too-high weapon is bare hands: no damage, trait, rarity, upgrade, affix, skill use or gathering.
 */
import { ITEMS } from './data';
import { DEFAULT_QUALITY, EQ_BASES, EQ_TIERS, LEGACY_EQUIPMENT, QUALITIES, TOOL_DUR, eqMaxDur, eqOf, type Quality } from './equipment';
import type { ItemId, Slot } from './types';

/** An old weapon / gear id → its equipment item; any other id unchanged. Every raw saved item id goes through this. */
export function migrateItemId(raw: unknown): unknown {
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_EQUIPMENT, raw) ? LEGACY_EQUIPMENT[raw] : raw;
}

/** Only equipment (tiers) has a quality. */
export function hasQuality(item: ItemId): boolean {
  return !!eqOf(item);
}

export function slotQuality(s: Slot | null | undefined): Quality {
  const q = s?.q;
  return s && hasQuality(s.item) && typeof q === 'number' && Number.isInteger(q) && q >= 0 && q <= 4 ? (q as Quality) : DEFAULT_QUALITY;
}

/** Base stat multiplier of the slot's quality (1 for anything without quality). */
export function qualityMult(s: Slot | null | undefined): number {
  return s && hasQuality(s.item) ? QUALITIES[slotQuality(s)].mult : 1;
}

/** Max durability of the item at its quality; 0 = never wears (jewels, clothing, resources, tents, boats). */
export function slotMaxDur(s: Slot | null | undefined): number {
  if (!s) return 0;
  const e = eqOf(s.item);
  if (e) return eqMaxDur(e.base, e.tier, slotQuality(s));
  const d = ITEMS[s.item];
  return d?.kind === 'tool' && !!d.damage ? TOOL_DUR : 0;
}

/** Current durability (missing = full); 0 for items that never wear too: use slotBroken to tell. */
export function slotDur(s: Slot | null | undefined): number {
  const max = slotMaxDur(s);
  if (!s || max <= 0) return 0;
  const d = s.dur;
  return typeof d === 'number' && Number.isFinite(d) ? Math.max(0, Math.min(max, Math.floor(d))) : max;
}

export function slotBroken(s: Slot | null | undefined): boolean {
  return slotMaxDur(s) > 0 && slotDur(s) <= 0;
}

/** 0..1 of the durability that is gone (0 for items that never wear). */
export function slotWear(s: Slot | null | undefined): number {
  const max = slotMaxDur(s);
  return max > 0 ? 1 - slotDur(s) / max : 0;
}

/** Character level needed to use the item (1 for anything without a tier). */
export function itemLevelReq(item: ItemId): number {
  const e = eqOf(item);
  return e ? EQ_TIERS[e.tier].level : 1;
}

/** Why a slot does not work for a character of `level`, or null. */
export function slotBlock(s: Slot | null | undefined, level: number): 'broken' | 'level' | null {
  if (!s) return null;
  if (level < itemLevelReq(s.item)) return 'level';
  return slotBroken(s) ? 'broken' : null;
}

/** The slot when it works for a character of `level`, else null (see the file comment). */
export function usableSlot(s: Slot | null | undefined, level: number): Slot | null {
  return s && !slotBlock(s, level) ? s : null;
}

/** The usable held weapon needs both hands (no shield). */
export function isTwoHanded(s: Slot | null | undefined): boolean {
  const e = s ? eqOf(s.item) : null;
  return !!(e && EQ_BASES[e.base].weapon?.twoHanded);
}

/** Copies q / dur of `from` onto `to` in place (cleaned: unknown values dropped, defaults not stored). Returns `to`. */
export function copyEqState(to: Slot, from: { q?: unknown; dur?: unknown }): Slot {
  delete to.q;
  delete to.dur;
  if (hasQuality(to.item) && typeof from.q === 'number') {
    const q = slotQuality({ item: to.item, qty: 1, q: from.q as Quality });
    if (q !== DEFAULT_QUALITY) to.q = q;
  }
  const max = slotMaxDur(to);
  if (max > 0 && typeof from.dur === 'number' && Number.isFinite(from.dur)) {
    const d = Math.max(0, Math.min(max, Math.floor(from.dur)));
    if (d < max) to.dur = d;
  }
  return to;
}

/** Sets the durability of a slot in place (missing when full). */
export function setSlotDur(s: Slot, dur: number): void {
  copyEqState(s, { q: s.q, dur });
}

/** Normal quality and full durability: like a fresh drop (what the market accepts). */
export function eqStatePlain(s: Slot): boolean {
  return slotQuality(s) === DEFAULT_QUALITY && slotWear(s) === 0;
}
