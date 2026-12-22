/**
 * Rework phase 4 (2026-12-22): helmet (`head`), bag (`bag`: more inventory slots, bagSlots), dual blades (`dual`), rarity
 * grade letters (rarity.ts). Head joins the armor set.
 *
 * Equipment rework (2026-12-21, "Equipment, Blacksmithing, Level 100 and NPC AI Rework" §2, 6, 7, 8).
 *
 * One system replaces the old mix of stone / guardian weapons and three fixed gear sets:
 * - an equipment item is `eq_<base>_t<tier>`: EQ_BASES (12 weapon categories, shield, armor, hands, feet, ring, amulet) ×
 *   EQ_TIERS (10). Everything about it is DATA derived from these two tables (eqStats, eqName, recipes in smithing.ts).
 * - four SEPARATE properties of a piece, each with its own job:
 *     tier     (part of the item id)  base stats, equip level, materials;
 *     rarity   (Slot.rar, rarity.ts)  random affixes and a base multiplier (unchanged);
 *     quality  (Slot.q)               how well it was made: a small controlled multiplier (QUALITIES) and durability;
 *     upgrade  (Slot.lvl, shop.ts)    +1..+5 enhancement (unchanged).
 *   Final base = tier stat × rarity mult × quality mult × upgrade mult, once each (combat.ts pipeline).
 * - weapons are HELD (hotbar) as before; the worn slots are EQ_PARTS: offhand, armor, hands, feet, cloak, ring, amulet. The
 *   old worn "weapon" slot is gone (it duplicated the held weapon). A shield does not work with a two-handed weapon.
 * - using a piece needs character level EQ_TIERS[t].level: below it, it cannot be worn, and a weapon hits like bare hands.
 * - durability (Slot.dur; missing = full, eqMaxDur): −1 per hit that lands with a weapon (tools: per gather hit too), −1 on
 *   every worn defensive piece per monster hit taken (rings and amulets do not wear). 0 = broken: a weapon hits like bare hands,
 *   a worn piece gives nothing (no stats, no affixes). Never destroyed. Repair keeps rarity, quality, upgrade, affixes.
 */
import type { ItemId } from './types';

export type EqTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export const EQ_TIER_IDS: EqTier[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export type WeaponCat =
  | 'sword'
  | 'greatsword'
  | 'axe'
  | 'spear'
  | 'hammer'
  | 'dagger'
  | 'bow'
  | 'crossbow'
  | 'staff'
  | 'wand'
  | 'holy_staff'
  | 'grimoire'
  | 'dual';
export type EqBase = WeaponCat | 'shield' | 'head' | 'armor' | 'hands' | 'feet' | 'ring' | 'amulet' | 'bag';
export type EqItemId = `eq_${EqBase}_t${EqTier}`;

export interface EqTierDef {
  name: string;
  /** Character level to use it. */
  level: number;
  /** Blacksmith level to craft it (smithing.ts). */
  smith: number;
  /** Stat multipliers over the tier-1 base: weapon damage, and defense / attack points. */
  power: number;
  def: number;
  /** Max durability before quality. */
  dur: number;
  color: string;
}

/** power grows ~×1.22 per tier (tier 10 = ×6): the rest of a level-100 character's strength is attributes and skills. */
export const EQ_TIERS: Record<EqTier, EqTierDef> = {
  1: { name: 'Thô sơ', level: 1, smith: 1, power: 1, def: 1, dur: 160, color: '#b08a5a' },
  2: { name: 'Đồng', level: 5, smith: 10, power: 1.25, def: 1.6, dur: 220, color: '#d08045' },
  3: { name: 'Sắt', level: 10, smith: 20, power: 1.55, def: 2.3, dur: 290, color: '#a9b0b8' },
  4: { name: 'Thép', level: 20, smith: 30, power: 1.95, def: 3.2, dur: 370, color: '#7f9fc0' },
  5: { name: 'Gia cường', level: 30, smith: 40, power: 2.4, def: 4.2, dur: 460, color: '#5f8f6a' },
  6: { name: 'Phù phép', level: 40, smith: 50, power: 2.95, def: 5.3, dur: 560, color: '#6f8cff' },
  7: { name: 'Cổ đại', level: 55, smith: 65, power: 3.6, def: 6.6, dur: 680, color: '#c9a24a' },
  8: { name: 'Anh hùng', level: 70, smith: 75, power: 4.3, def: 8, dur: 820, color: '#b45cff' },
  9: { name: 'Truyền kỳ', level: 85, smith: 90, power: 5.1, def: 9.6, dur: 980, color: '#ff9a2e' },
  10: { name: 'Thần khí', level: 100, smith: 100, power: 6, def: 11.5, dur: 1200, color: '#ff4d6d' },
};

/** Worn slots. cloak = clothing (survival.ts), unchanged and without tiers. */
export type EqPart = 'offhand' | 'head' | 'armor' | 'hands' | 'feet' | 'cloak' | 'ring' | 'amulet' | 'bag';
export const EQ_PARTS: EqPart[] = ['offhand', 'head', 'armor', 'hands', 'feet', 'cloak', 'ring', 'amulet', 'bag'];
export const EQ_PART_INFO: Record<EqPart, { name: string; icon: string }> = {
  offhand: { name: 'Khiên', icon: '🛡️' },
  head: { name: 'Mũ', icon: '⛑️' },
  armor: { name: 'Áo giáp', icon: '🦺' },
  hands: { name: 'Găng tay', icon: '🧤' },
  feet: { name: 'Giày', icon: '🥾' },
  cloak: { name: 'Áo khoác', icon: '🧥' },
  ring: { name: 'Nhẫn', icon: '💍' },
  amulet: { name: 'Dây chuyền', icon: '📿' },
  bag: { name: 'Túi đeo', icon: '🎒' },
};

/** Which recipe / plan family a base belongs to (one blueprint per family and tier, smithing.ts). */
export type EqFamily = 'blade' | 'heavy' | 'ranged' | 'magic' | 'armor' | 'jewel';

/** Special behavior of a weapon category; every number is at weapon level and server-authoritative. */
export type WeaponTrait =
  /** Every `every`-th consecutive hit (gaps < `window` s) × mult and hits all monsters in `arc` degrees. */
  | { kind: 'combo'; every: number; mult: number; window: number; arc: number }
  /**
   * Hold to charge. The hit is × (min + (max − min)·c), c = charged fraction. The client sends the fraction in C2S attack
   * (`charge`); the server caps it by the time since the last hit became ready / `sec`. A full charge may add `pierce` targets or
   * an `arc`.
   */
  | { kind: 'charge'; sec: number; min: number; max: number; arc?: number; pierce?: number }
  /** Each hit lowers the target's armor by `perHit` (stacks to `max`) for `sec`. */
  | { kind: 'sunder'; perHit: number; max: number; sec: number }
  /** Extended reach: hits every monster in a line `width` wide. */
  | { kind: 'thrust'; width: number }
  /** Chance to stun (status.ts diminishing returns, bosses only slowed). */
  | { kind: 'stun'; chance: number; sec: number }
  /** × mult damage from behind or on a target busy with someone else. */
  | { kind: 'backstab'; mult: number }
  /** Slow reload; the bolt ignores `pen` armor. */
  | { kind: 'reload'; pen: number }
  /** Bolts cycle fire (burn) → ice (slow) → lightning (jumps to `chain` more). */
  | { kind: 'elements'; chain: number; sec: number }
  /** Fast bolts, each hit −`cd` s on running skill cooldowns (at most once per `every` s). */
  | { kind: 'focus'; cd: number; every: number }
  /** A hit heals the most injured ally (self included) within r for `frac` of the damage. */
  | { kind: 'mend'; frac: number; r: number }
  /** Every `every`-th hit calls a spirit that strikes the target for `mult` × over `sec` s. */
  | { kind: 'spirit'; every: number; mult: number; sec: number }
  /** Every hit that lands strikes the same target again `delay` s later for × `second` (crit rolled again; no extra stamina, durability or resource). */
  | { kind: 'twin'; second: number; delay: number };

export interface EqBaseDef {
  name: string;
  icon: string;
  family: EqFamily;
  part?: EqPart;
  /** Weapon base at tier 1 (damage × EQ_TIERS.power). */
  weapon?: {
    damage: number;
    cooldown: number;
    range: number;
    stamina: number;
    crit: number;
    knockback?: number;
    twoHanded?: boolean;
    type: 'melee' | 'ranged' | 'magic';
    ammo?: 'arrow';
    speed?: number;
    /** What the skill check calls it (skills.ts `needs`). */
    skill: 'melee' | 'bow' | 'staff';
    trait: WeaponTrait;
    /** One line for the UI. */
    desc: string;
  };
  /** Worn base at tier 1: points × EQ_TIERS.def (rounded). hp: + max hp points × EQ_TIERS.def. */
  worn?: { atk: number; def: number; hp?: number };
  /** Durability multiplier (0 = does not wear). */
  dur: number;
}

/** Damage per second at tier 1 before traits is about 17–24 for all; hands-on differences come from reach, burst, control. */
export const EQ_BASES: Record<EqBase, EqBaseDef> = {
  sword: { name: 'Kiếm', icon: '🗡️', family: 'blade', dur: 1, weapon: { damage: 12, cooldown: 0.55, range: 1.7, stamina: 1, crit: 0.08, type: 'melee', skill: 'melee', trait: { kind: 'combo', every: 3, mult: 1.4, window: 1.2, arc: 110 }, desc: 'Cân bằng. Đòn thứ 3 liên tiếp chém rộng, mạnh hơn 40%.' } },
  greatsword: { name: 'Đại kiếm', icon: '⚔️', family: 'blade', dur: 1.1, weapon: { damage: 24, cooldown: 1.1, range: 2, stamina: 2, crit: 0.08, twoHanded: true, type: 'melee', skill: 'melee', trait: { kind: 'charge', sec: 1, min: 0.8, max: 2, arc: 140 }, desc: 'Giữ để tích lực: đầy lực đánh ×2 và quét rộng.' } },
  axe: { name: 'Rìu chiến', icon: '🪓', family: 'heavy', dur: 1.1, weapon: { damage: 16, cooldown: 0.8, range: 1.6, stamina: 1, crit: 0.06, type: 'melee', skill: 'melee', trait: { kind: 'sunder', perHit: 8, max: 40, sec: 6 }, desc: 'Phá giáp: mỗi đòn trừ 8 giáp mục tiêu, cộng dồn tới 40.' } },
  spear: { name: 'Giáo', icon: '🔱', family: 'heavy', dur: 1, weapon: { damage: 15, cooldown: 0.8, range: 2.6, stamina: 1, crit: 0.06, knockback: 0.4, twoHanded: true, type: 'melee', skill: 'melee', trait: { kind: 'thrust', width: 0.9 }, desc: 'Với xa, đâm xuyên mọi quái trên một đường.' } },
  hammer: { name: 'Búa chiến', icon: '🔨', family: 'heavy', dur: 1.3, weapon: { damage: 22, cooldown: 1.1, range: 1.7, stamina: 2, crit: 0.05, knockback: 0.9, twoHanded: true, type: 'melee', skill: 'melee', trait: { kind: 'stun', chance: 0.25, sec: 1 }, desc: 'Nặng: đẩy lùi, 25% làm choáng.' } },
  dagger: { name: 'Dao găm', icon: '🔪', family: 'blade', dur: 0.8, weapon: { damage: 7, cooldown: 0.36, range: 1.4, stamina: 1, crit: 0.15, type: 'melee', skill: 'melee', trait: { kind: 'backstab', mult: 1.5 }, desc: 'Rất nhanh, hay chí mạng. Đánh từ sau lưng ×1,5.' } },
  bow: { name: 'Cung', icon: '🏹', family: 'ranged', dur: 0.9, weapon: { damage: 15, cooldown: 0.75, range: 8, stamina: 1, crit: 0.1, twoHanded: true, type: 'ranged', ammo: 'arrow', speed: 14, skill: 'bow', trait: { kind: 'charge', sec: 0.8, min: 0.8, max: 1.7, pierce: 1 }, desc: 'Giữ để kéo căng: bắn mạnh ×1,7 và xuyên thêm 1 quái.' } },
  crossbow: { name: 'Nỏ', icon: '🎯', family: 'ranged', dur: 1.1, weapon: { damage: 32, cooldown: 1.9, range: 9, stamina: 2, crit: 0.12, twoHanded: true, type: 'ranged', ammo: 'arrow', speed: 20, skill: 'bow', trait: { kind: 'reload', pen: 25 }, desc: 'Một phát rất mạnh, xuyên 25 giáp, nạp tên lâu.' } },
  staff: { name: 'Trượng phép', icon: '🔮', family: 'magic', dur: 0.9, weapon: { damage: 14, cooldown: 0.9, range: 7, stamina: 1, crit: 0.05, twoHanded: true, type: 'magic', speed: 11, skill: 'staff', trait: { kind: 'elements', chain: 2, sec: 2 }, desc: 'Đạn phép luân phiên lửa, băng, sét.' } },
  wand: { name: 'Đũa phép', icon: '✨', family: 'magic', dur: 0.8, weapon: { damage: 7.5, cooldown: 0.42, range: 6, stamina: 1, crit: 0.08, type: 'magic', speed: 15, skill: 'staff', trait: { kind: 'focus', cd: 0.3, every: 1 }, desc: 'Bắn phép nhanh, mỗi phát trúng rút ngắn hồi chiêu.' } },
  holy_staff: { name: 'Thánh trượng', icon: '☀️', family: 'magic', dur: 0.9, weapon: { damage: 11, cooldown: 0.9, range: 6.5, stamina: 1, crit: 0.05, twoHanded: true, type: 'magic', speed: 11, skill: 'staff', trait: { kind: 'mend', frac: 0.35, r: 7 }, desc: 'Đánh trúng thì hồi máu cho đồng đội yếu nhất gần đó.' } },
  dual: { name: 'Song đao', icon: '🤺', family: 'blade', dur: 0.9, weapon: { damage: 8, cooldown: 0.5, range: 1.5, stamina: 1, crit: 0.1, twoHanded: true, type: 'melee', skill: 'melee', trait: { kind: 'twin', second: 0.6, delay: 0.12 }, desc: 'Hai lưỡi: mỗi đòn trúng chém thêm một nhát ×0,6.' } },
  grimoire: { name: 'Ma thư', icon: '📖', family: 'magic', dur: 0.8, weapon: { damage: 11, cooldown: 0.85, range: 6.5, stamina: 1, crit: 0.05, type: 'magic', speed: 12, skill: 'staff', trait: { kind: 'spirit', every: 4, mult: 2, sec: 3 }, desc: 'Cứ 4 đòn trúng thì gọi một linh hồn đánh mục tiêu.' } },
  shield: { name: 'Khiên', icon: '🛡️', family: 'armor', part: 'offhand', worn: { atk: 0, def: 6 }, dur: 1.3 },
  head: { name: 'Mũ', icon: '⛑️', family: 'armor', part: 'head', worn: { atk: 0, def: 5, hp: 3 }, dur: 1 },
  armor: { name: 'Áo giáp', icon: '🦺', family: 'armor', part: 'armor', worn: { atk: 0, def: 8, hp: 5 }, dur: 1.2 },
  hands: { name: 'Găng tay', icon: '🧤', family: 'armor', part: 'hands', worn: { atk: 2, def: 3 }, dur: 1 },
  feet: { name: 'Giày', icon: '🥾', family: 'armor', part: 'feet', worn: { atk: 0, def: 4 }, dur: 1 },
  ring: { name: 'Nhẫn', icon: '💍', family: 'jewel', part: 'ring', worn: { atk: 3, def: 0 }, dur: 0 },
  amulet: { name: 'Dây chuyền', icon: '📿', family: 'jewel', part: 'amulet', worn: { atk: 1, def: 1, hp: 8 }, dur: 0 },
  /** No stats: more inventory slots (bagSlots). Never wears. */
  bag: { name: 'Túi đeo', icon: '🎒', family: 'armor', part: 'bag', worn: { atk: 0, def: 0 }, dur: 0 },
};
export const EQ_BASE_IDS = Object.keys(EQ_BASES) as EqBase[];
export const WEAPON_CATS = EQ_BASE_IDS.filter((b): b is WeaponCat => !!EQ_BASES[b].weapon);

/** head + armor + hands + feet of one tier worn together: + points (× nothing else). */
export const EQ_SET_PARTS: EqPart[] = ['head', 'armor', 'hands', 'feet'];

/**
 * Inventory size: INV_SIZE (constants.ts, 24) + bagSlots of the worn bag, at most INV_MAX. The server keeps `inv.length` equal
 * to that (players.ts), so every bound check reads `inv.length`. Taking a bag off (or swapping it for a smaller one) is refused
 * while the slots it would remove hold anything. Items of a too-high tier still give their slots (a bag has no level need).
 */
export function bagSlots(tier: EqTier): number {
  return 4 + Math.floor(((tier - 1) * 4) / 3);
}
export const INV_MAX = 24 + bagSlots(10);
export function eqSetBonus(tier: EqTier): { atk: number; def: number } {
  return { atk: 2 + tier, def: 2 + tier };
}

export function eqId(base: EqBase, tier: EqTier): EqItemId {
  return `eq_${base}_t${tier}`;
}
const PARSED = new Map<string, { base: EqBase; tier: EqTier }>();
for (const b of EQ_BASE_IDS) for (const t of EQ_TIER_IDS) PARSED.set(eqId(b, t), { base: b, tier: t });

/** Base and tier of an equipment item; null for anything else. */
export function eqOf(item: ItemId | string | null | undefined): { base: EqBase; tier: EqTier } | null {
  return (item && PARSED.get(item)) || null;
}
export function eqName(base: EqBase, tier: EqTier): string {
  return `${EQ_BASES[base].name} ${EQ_TIERS[tier].name}`;
}

/** Tier base stats of an item (before rarity, quality, upgrade). */
export function eqStats(base: EqBase, tier: EqTier): { damage: number; atk: number; def: number; hp: number } {
  const b = EQ_BASES[base];
  const t = EQ_TIERS[tier];
  return {
    damage: b.weapon ? Math.round(b.weapon.damage * t.power * 10) / 10 : 0,
    atk: Math.round((b.worn?.atk ?? 0) * t.def),
    def: Math.round((b.worn?.def ?? 0) * t.def),
    hp: Math.round((b.worn?.hp ?? 0) * t.def),
  };
}

// ---------------------------------------------------------------- quality

/** Slot.q: 0 Kém … 4 Kiệt tác. Missing = 1 (Thường: drops, chests, old items). */
export type Quality = 0 | 1 | 2 | 3 | 4;
export const QUALITY_IDS: Quality[] = [0, 1, 2, 3, 4];
export const DEFAULT_QUALITY: Quality = 1;
export const QUALITIES: Record<Quality, { name: string; color: string; mult: number; dur: number }> = {
  0: { name: 'Kém', color: '#8d8478', mult: 0.92, dur: 0.75 },
  1: { name: 'Bình thường', color: '#d8d2c4', mult: 1, dur: 1 },
  2: { name: 'Khá', color: '#8fd0a0', mult: 1.05, dur: 1.15 },
  3: { name: 'Xuất sắc', color: '#7ac4ff', mult: 1.1, dur: 1.3 },
  4: { name: 'Kiệt tác', color: '#ffd84a', mult: 1.16, dur: 1.5 },
};

// ---------------------------------------------------------------- durability

/** Below this fraction the UI warns. */
export const DUR_WARN = 0.2;

/** Tools (rìu, cuốc, cần câu…) wear like tier-2 equipment. */
export const TOOL_DUR = 240;

/** Max durability of an equipment item at `quality`; 0 = never wears. */
export function eqMaxDur(base: EqBase, tier: EqTier, quality: Quality = DEFAULT_QUALITY): number {
  return Math.round(EQ_TIERS[tier].dur * EQ_BASES[base].dur * QUALITIES[quality].dur);
}
