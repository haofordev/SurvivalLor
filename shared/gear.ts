/**
 * Worn equipment (trang bị). Since the equipment rework (2026-12-21) every piece comes from equipment.ts (EQ_BASES ×
 * EQ_TIERS); this file turns the worn slots into numbers. The slots are EQ_PARTS: offhand (khiên), armor, hands, feet,
 * cloak (clothing, no tiers), ring, amulet. The old worn "weapon" slot is gone.
 *
 * - công (atk): +atk % damage on every hit on a monster (gearAtkMult), on top of the held weapon.
 * - thủ (def): damage taken from monsters × 100 / (100 + def) (gearDefMult).
 * - hp: + max hp points (after the attribute multiplier; power.ts withPower).
 * - A piece gives round(tier base × rarity × quality × (1 + GEAR_LEVEL_BONUS · upgrade)). A broken piece, or one above the
 *   character's level, gives nothing: no stats, no affixes, no set (wornActive). A shield gives nothing while a usable
 *   two-handed weapon is held.
 * - armor + hands + feet of one tier, all active: + eqSetBonus(tier).
 */
import { ITEMS } from './data';
import { EQ_PARTS, EQ_PART_INFO, EQ_SET_PARTS, INV_MAX, bagSlots, eqSetBonus, type EqPart, type EqTier } from './equipment';
import { INV_SIZE } from './constants';
import { isTwoHanded, qualityMult, usableSlot } from './eqslot';
import { slotLevel } from './shop';
import { rarityMult } from './rarity';
import type { Equipment, ItemId, Slot } from './types';

/** Display order, names and icons of the equipment slots (equipment.ts). */
export const GEAR_PARTS: EqPart[] = EQ_PARTS;
export const GEAR_PART_INFO = EQ_PART_INFO;

/** Each upgrade level of a gear piece adds this fraction of its base atk, def and hp (+5: ×2). */
export const GEAR_LEVEL_BONUS = 0.2;

/** Whether `item` is a gear piece (worn, not held). */
export function isGear(item: ItemId): boolean {
  return !!ITEMS[item].gear;
}

/** The equipment slot a gear piece goes into, or null for other items. */
export function gearPart(item: ItemId): EqPart | null {
  return ITEMS[item].gear?.part ?? null;
}

/** atk / def / hp of one gear piece at its rarity, quality and upgrade level (whole points); zeros for anything else. */
export function gearPieceStats(slot: Slot | null | undefined): { atk: number; def: number; hp: number } {
  const g = slot ? ITEMS[slot.item].gear : undefined;
  if (!g) return { atk: 0, def: 0, hp: 0 };
  const mult = rarityMult(slot) * qualityMult(slot) * (1 + GEAR_LEVEL_BONUS * slotLevel(slot));
  return { atk: Math.round(g.atk * mult), def: Math.round(g.def * mult), hp: Math.round((g.hp ?? 0) * mult) };
}

export interface WornView {
  /** Character level (missing = no level check). */
  level?: number;
  /** The held inventory slot: a usable two-handed weapon turns the shield off. */
  held?: Slot | null;
}

/** The worn pieces that count right now: right slot, level reached, not broken, no shield with a two-handed weapon. */
export function wornActive(equip: Equipment | null | undefined, v: WornView = {}): Equipment {
  const out: Equipment = {};
  if (!equip) return out;
  const level = v.level ?? Infinity;
  const twoHanded = isTwoHanded(usableSlot(v.held, level));
  for (const part of EQ_PARTS) {
    const s = equip[part];
    if (!s || ITEMS[s.item].gear?.part !== part || !usableSlot(s, level)) continue;
    if (part === 'offhand' && twoHanded) continue;
    out[part] = s;
  }
  return out;
}

/** The tier of a full set (EQ_SET_PARTS of one tier) among active pieces, or null. */
export function gearSetTier(active: Equipment | null | undefined): EqTier | null {
  let tier: EqTier | null = null;
  for (const part of EQ_SET_PARTS) {
    const s = active?.[part];
    const g = s ? ITEMS[s.item].gear : undefined;
    if (!g || g.part !== part) return null;
    if (tier === null) tier = g.tier;
    else if (g.tier !== tier) return null;
  }
  return tier;
}

/** Totals of the worn gear that counts (wornActive), set bonus included. */
export interface GearStats {
  atk: number;
  def: number;
  hp: number;
  set: EqTier | null;
}

export function gearStats(equip: Equipment | null | undefined, v: WornView = {}): GearStats {
  const active = wornActive(equip, v);
  const out: GearStats = { atk: 0, def: 0, hp: 0, set: gearSetTier(active) };
  for (const s of Object.values(active)) {
    const st = gearPieceStats(s);
    out.atk += st.atk;
    out.def += st.def;
    out.hp += st.hp;
  }
  if (out.set) {
    const b = eqSetBonus(out.set);
    out.atk += b.atk;
    out.def += b.def;
  }
  return out;
}

/** Inventory size with `equip` worn: INV_SIZE + bagSlots of the worn bag (any tier, no level need), at most INV_MAX. */
export function invSizeFor(equip: Equipment | null | undefined): number {
  const g = equip?.bag ? ITEMS[equip.bag.item].gear : undefined;
  return g?.part === 'bag' ? Math.min(INV_MAX, INV_SIZE + bagSlots(g.tier)) : INV_SIZE;
}

/** Index of the first slot at or after `from` that holds something, or -1 (the bag slots that would vanish). */
export function firstUsedFrom(inv: readonly (Slot | null)[], from: number): number {
  for (let i = from; i < inv.length; i++) if (inv[i]) return i;
  return -1;
}

/** Damage multiplier on hits against monsters from `atk` công points: 1 + atk / 100. */
export function gearAtkMult(atk: number): number {
  return 1 + Math.max(0, atk) / 100;
}

/** Damage-taken multiplier from `def` thủ points: 100 / (100 + def) (50 → ×0.67, 100 → ×0.5). */
export function gearDefMult(def: number): number {
  return 100 / (100 + Math.max(0, def));
}
