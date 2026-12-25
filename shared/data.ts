/**
 * Static game data: items, resource nodes, monsters, buildings, house (core) levels, recipes, story goals.
 * Balance numbers are prototype values; change them here, not in game logic.
 * Talents and XP live in progression.ts.
 */
import { BLUEPRINTS, BLUEPRINT_IDS, blueprintItem, type BlueprintId, type ProcState } from './survival';
import { FOLK_RECIPES, folkItems } from './folk';
import { SKILLS, SKILL_IDS, STAGE_LEVEL, STAGE_NAMES, type SkillId } from './class';
import { AWAKEN_LEVEL, EVO_SCROLL_STAGES, evoScrollItem, setEvolutionItemNames, type EvoScrollStage } from './awakening';
import { scrollBound, skillScrollItem } from './scrolls';
import { EQ_BASES, EQ_BASE_IDS, EQ_TIERS, EQ_TIER_IDS, eqId, eqName, eqStats, type EqBase, type EqItemId, type EqTier } from './equipment';
import { EQ_FAMILIES, PLAN_FAMILIES, PLAN_TIERS, SMITH_MATERIALS, planId, planItem, type PlanId, type PlanItemId, type SmithMaterialId } from './smithing';
import { CRAFT_STATIONS, STATIONS, type CraftStation, type MadeAt } from './stations';
import type { HazardKind, ZoneId } from './zones';
import type { Element, LayerTraits, MonsterArt, MonsterFamily } from './bestiary';
import { BESTIARY_MONSTERS } from './bestiaryMonsters';
import { Terrain } from './types';
import type { BiomeId, BuildingType, Cost, GearPart, GearTier, ItemId, MonsterKind, MonsterMod, MonsterTier, NodeKind, StatusId, TreasureTier } from './types';

// ---------------------------------------------------------------- Items

/** gear (2026-12-17): worn in an equipment slot (trang bị, gear.ts), not used from the hotbar. */
export type ItemKind = 'resource' | 'tool' | 'weapon' | 'food' | 'medical' | 'gear';

export interface ItemDef {
  id: ItemId;
  name: string;
  /** Emoji used as placeholder icon in the UI. */
  icon: string;
  kind: ItemKind;
  maxStack: number;
  /** Damage dealt to monsters when held. Missing = FIST.damage. */
  damage?: number;
  /** Seconds between hits when held. Missing = FIST.cooldown. */
  cooldown?: number;
  /** Gather power against node kinds when held. Missing kind = 1. */
  gather?: Partial<Record<NodeKind, number>>;
  /** Hunger restored when used: PERCENT of max hunger (fix round 2026-12-18; 25 = 25 %). */
  food?: number;
  /** HP restored when used: PERCENT of max hp (fix round 2026-12-18). */
  heal?: number;
  /** Stamina restored when used: PERCENT of max stamina (fix round 2026-12-18). */
  stamina?: number;
  /**
   * Ranged weapon (bow): hits monsters within `range` tiles (player center to monster center, minus the
   * monster radius); every shot takes one `ammo` from the inventory.
   * Without `ranged` a weapon is melee: HIT_RANGE.
   */
  ranged?: {
    range: number;
    /** Item used per shot; missing = no ammo (the druid's staff shoots magic bolts). */
    ammo?: ItemId;
    /** Projectile tiles / s (COMBAT.arrowSpeed if missing). */
    speed?: number;
    /** Magic bolt (staff): magic damage type (INT), cannot gather, shoots like a bow. */
    magic?: boolean;
  };
  /** Weapon tuning (combat.ts weaponStats; 2026-12-17): melee reach (HIT_RANGE if missing), stamina per hit
   * (HIT_STAMINA_COST), crit chance (COMBAT.baseCritChance), swing animation ms, knockback tiles on hit. */
  reach?: number;
  hitStamina?: number;
  crit?: number;
  animMs?: number;
  knockback?: number;
  /**
   * Gear piece (kind 'gear', maxStack 1): worn in equipment slot `part` (C2S equip, gear.ts), it adds `atk` percent to
   * the damage of every hit on a monster, `def` defense points (damage taken × 100 / (100 + def)) and `hp` max hp.
   * Held in the hand a gear piece does nothing (fist damage). Clothing (cloak) has tier 1 and no equipment.ts entry.
   */
  gear?: { part: GearPart; tier: GearTier; atk: number; def: number; hp?: number };
  /** Equipment rework 2026-12-21: base and tier of an eq_* item (equipment.ts; same as eqOf(id)). */
  eq?: { base: EqBase; tier: EqTier };
  /** Plan item (plan_*, smithing.ts): using it learns the plan (SelfState.plans); already known = kept. */
  plan?: PlanId;
  /** Using it removes poison, bleed and burn (antidote). */
  cleanse?: boolean;
  /** Evolution scroll (Cuộn tiến hóa, evo_2 / 3 / 4): the class stage it is needed for (C2S evolve); using it opens the class tree. */
  evoScroll?: EvoScrollStage;
  // ---- Survival 2026-12-18 (survival.ts)
  /** Thirst restored when used: PERCENT of max thirst (fix round 2026-12-18, was a fraction); negative = thirstier. */
  thirst?: number;
  /** Using it gives this item back (a drunk bottle gives an empty bottle). */
  returns?: ItemId;
  /** Chance that using it makes the player sick (status 'sick', SICK_SEC). */
  illness?: number;
  /** Status given on use (cooked meals: well_fed; antiseptic: clean). */
  /** Status on use; power = its strength (rage / guard / focus a fraction, regen a fraction of max hp per second; missing = 1). */
  buff?: { status: StatusId; sec: number; power?: number };
  /** Potion: all potions share a cooldown of POTION_CD_SEC. */
  potion?: boolean;
  /** Statuses removed on use (medicine). bleed for bandages. */
  cures?: StatusId[];
  /** Perishable: a fresh stack lasts spoilMin × SPOIL_TIME_MULT minutes in the bag (freshness.ts). Missing = never spoils. */
  spoilMin?: number;
  /** Clothing (gear part 'cloak'): + °C felt; and wetness gain × rain (0.2 = raincoat). */
  warmth?: number;
  rain?: number;
  /** Planting it in a farm plot (survival.ts CROPS). */
  seed?: boolean;
  /** Fertilizer for farm plots. */
  fertilizer?: boolean;
  /** Learning item of a blueprint (bp_*; blueprintOfItem). */
  blueprint?: BlueprintId;
  /** Tent: lets the player sleep away from home (C2S sleep). Not used up. */
  tent?: boolean;
  /** Fishing rod (C2S fish). */
  rod?: boolean;
  /** Skill Scroll (sk_*, scrolls.ts): using it learns the skill, or turns a duplicate into fragments. */
  skillScroll?: SkillId;
  /** Bound to the character: no trade, market or shop (S / SS / SSS skill scrolls). */
  bound?: boolean;
  /** Rework phase 5 (zones.ts): hazard ward potion; using it sets SelfState.wards[ward] = WARD_SEC (server/src/hazards.ts). */
  ward?: HazardKind;
  /** Rework phase 5: material of this zone (zones.ts ZONES[].material). */
  zoneMat?: ZoneId;
}

export const FIST = { damage: 5, cooldown: 0.5 } as const;

/** The bp_* learning items, one per blueprint (survival.ts). */
function blueprintItems(): Record<`bp_${BlueprintId}`, ItemDef> {
  const out = {} as Record<`bp_${BlueprintId}`, ItemDef>;
  for (const id of BLUEPRINT_IDS) {
    const item = blueprintItem(id) as `bp_${BlueprintId}`;
    out[item] = { id: item, name: `Bản thiết kế: ${BLUEPRINTS[id].name}`, icon: '📘', kind: 'resource', maxStack: STACK_MAX, blueprint: id };
  }
  return out;
}

/** The evolution scroll items, one per class stage 2–4; tradeable. */
function evoScrollItems(): Record<'evo_2' | 'evo_3' | 'evo_4', ItemDef> {
  const out = {} as Record<'evo_2' | 'evo_3' | 'evo_4', ItemDef>;
  for (const s of EVO_SCROLL_STAGES) {
    const item = evoScrollItem(s);
    out[item] = { id: item, name: `Cuộn tiến hóa ${STAGE_NAMES[s]} (cấp ${STAGE_LEVEL[s]})`, icon: '📜', kind: 'resource', maxStack: STACK_MAX, evoScroll: s };
  }
  return out;
}

/** The sk_* Skill Scroll items, one per skill (scrolls.ts). */
function skillScrollItems(): Record<`sk_${SkillId}`, ItemDef> {
  const out = {} as Record<`sk_${SkillId}`, ItemDef>;
  for (const id of SKILL_IDS) {
    const item = skillScrollItem(id) as `sk_${SkillId}`;
    const d = SKILLS[id];
    out[item] = {
      id: item, name: `Cuộn kỹ năng: ${d.name}`, icon: '📃', kind: 'resource', maxStack: STACK_MAX, skillScroll: id,
      ...(scrollBound(id) ? { bound: true } : {}),
    };
  }
  return out;
}

/** Swing / shot animation length (ms) per weapon category. */
const EQ_ANIM_MS: Partial<Record<EqBase, number>> = { sword: 220, greatsword: 380, axe: 300, spear: 300, hammer: 400, dagger: 160, dual: 180, bow: 250, crossbow: 300, staff: 300, wand: 180, holy_staff: 300, grimoire: 280 };

/** Every equipment item (equipment.ts EQ_BASES × EQ_TIERS): weapons are held, the rest is worn in its part's slot. */
function equipmentItems(): Record<EqItemId, ItemDef> {
  const out = {} as Record<EqItemId, ItemDef>;
  for (const base of EQ_BASE_IDS) {
    const b = EQ_BASES[base];
    for (const tier of EQ_TIER_IDS) {
      const id = eqId(base, tier);
      const st = eqStats(base, tier);
      const common = { id, name: eqName(base, tier), icon: b.icon, maxStack: 1, eq: { base, tier } };
      const w = b.weapon;
      if (w) {
        out[id] = {
          ...common, kind: 'weapon', damage: st.damage, cooldown: w.cooldown, crit: w.crit, hitStamina: w.stamina, animMs: EQ_ANIM_MS[base],
          ...(w.type === 'melee' ? { reach: w.range } : { ranged: { range: w.range, ...(w.ammo ? { ammo: w.ammo } : {}), speed: w.speed, ...(w.type === 'magic' ? { magic: true } : {}) } }),
          ...(w.knockback ? { knockback: w.knockback } : {}),
        };
      } else out[id] = { ...common, kind: 'gear', gear: { part: b.part!, tier, atk: st.atk, def: st.def, hp: st.hp } };
    }
  }
  return out;
}

/** Smithing materials (smithing.ts SMITH_MATERIALS). */
function smithMaterialItems(): Record<SmithMaterialId, ItemDef> {
  const out = {} as Record<SmithMaterialId, ItemDef>;
  for (const [id, m] of Object.entries(SMITH_MATERIALS) as [SmithMaterialId, { name: string; icon: string }][]) out[id] = { id, name: m.name, icon: m.icon, kind: 'resource', maxStack: STACK_MAX };
  return out;
}

/** Equipment plans, one per family and tier from PLAN_MIN_TIER (lower ones are known by everyone: no item). */
function planItems(): Record<PlanItemId, ItemDef> {
  const out = {} as Record<PlanItemId, ItemDef>;
  for (const f of EQ_FAMILIES) for (const t of PLAN_TIERS) {
    const id = planItem(f, t);
    out[id] = { id, name: `Bản vẽ: ${PLAN_FAMILIES[f].name} (${EQ_TIERS[t].name})`, icon: '📐', kind: 'resource', maxStack: STACK_MAX, plan: planId(f, t) };
  }
  return out;
}

/** Max stack of every stackable item. Since 2026-12-17 (before: 99 resources, 999 coins, 50 shards, 30 / 20 / 10 food and bandages). */
export const STACK_MAX = 9999;

export const ITEMS: Record<ItemId, ItemDef> = {
  wood: { id: 'wood', name: 'Gỗ', icon: '🌳', kind: 'resource', maxStack: STACK_MAX },
  stone: { id: 'stone', name: 'Đá', icon: '⛰️', kind: 'resource', maxStack: STACK_MAX },
  fiber: { id: 'fiber', name: 'Sợi', icon: '🌿', kind: 'resource', maxStack: STACK_MAX },
  coin: { id: 'coin', name: 'Xu', icon: '🟡', kind: 'resource', maxStack: STACK_MAX },
  // Economy round (2026-12-18): the one rare currency (replaces Mảnh cổ vật and Tinh thạch). Only from bosses, lair
  // claims, dungeon floors and rare chests; traders never sell it (traders.ts).
  relic: { id: 'relic', name: 'Di vật', icon: '💎', kind: 'resource', maxStack: STACK_MAX },
  omelet: { id: 'omelet', name: 'Trứng chiên', icon: '🍳', kind: 'food', maxStack: STACK_MAX, food: 28, heal: 10, stamina: 25, spoilMin: 60 },
  egg: { id: 'egg', name: 'Trứng', icon: '🥚', kind: 'food', maxStack: STACK_MAX, food: 6, stamina: 5, illness: 0.1, spoilMin: 60 },
  berries: { id: 'berries', name: 'Quả mọng', icon: '🍇', kind: 'food', maxStack: STACK_MAX, food: 8, stamina: 10, thirst: 3, spoilMin: 40 },
  raw_meat: { id: 'raw_meat', name: 'Thịt sống', icon: '🥩', kind: 'food', maxStack: STACK_MAX, food: 8, stamina: 5, illness: 0.3, spoilMin: 20 },
  cooked_meat: { id: 'cooked_meat', name: 'Thịt nướng', icon: '🍖', kind: 'food', maxStack: STACK_MAX, food: 25, heal: 10, stamina: 30, spoilMin: 60 },
  bouquet: { id: 'bouquet', name: 'Bó hoa', icon: '💐', kind: 'resource', maxStack: STACK_MAX },
  promise_ring: { id: 'promise_ring', name: 'Nhẫn ước hẹn', icon: '💞', kind: 'resource', maxStack: STACK_MAX },
  bandage: { id: 'bandage', name: 'Băng gạc', icon: '🩹', kind: 'medical', maxStack: STACK_MAX, heal: 25, cures: ['bleed'] },
  stone_axe: { id: 'stone_axe', name: 'Rìu đá', icon: '🪓', kind: 'tool', maxStack: 1, damage: 8, cooldown: 0.6, gather: { tree: 3, elder_tree: 1, sun_cactus: 1, kelp_forest: 1, ambrosia_tree: 1 } },
  stone_pickaxe: { id: 'stone_pickaxe', name: 'Cuốc đá', icon: '⛏️', kind: 'tool', maxStack: 1, damage: 7, cooldown: 0.6, gather: { rock: 3, iron_vein: 1, copper_vein: 1, silver_vein: 1, frost_crystal: 1, coral: 1, obsidian_vein: 1, star_crystal: 1, mithril_vein: 1, prism_cluster: 1, orichalcum_vein: 1, sky_ore_vein: 1, brimstone_vein: 1, ruin_crystal: 1 } },
  // Weapons and gear: generated from equipment.ts (equipment rework 2026-12-21).
  ...equipmentItems(),
  ...smithMaterialItems(),
  ...planItems(),
  arrow: { id: 'arrow', name: 'Mũi tên', icon: '➶', kind: 'resource', maxStack: STACK_MAX },
  // Water flask: drink anywhere (F). Sold in the shop; at a lake or river you can drink for free (C2S drink).
  // Survival 2026-12-18: "Nước sạch" (boiled quality; shop, boiling pot, well), drinking gives the bottle back.
  water: { id: 'water', name: 'Nước sạch', icon: '💧', kind: 'food', maxStack: STACK_MAX, stamina: 15, thirst: 20, returns: 'empty_bottle' },
  // Monster materials (biome drops), used to craft antidotes and reforge stones.
  wolf_pelt: { id: 'wolf_pelt', name: 'Da sói hóa ác', icon: '🐺', kind: 'resource', maxStack: STACK_MAX },
  venom_sac: { id: 'venom_sac', name: 'Túi độc', icon: '🧪', kind: 'resource', maxStack: STACK_MAX },
  shadow_essence: { id: 'shadow_essence', name: 'Tinh chất bóng tối', icon: '🌑', kind: 'resource', maxStack: STACK_MAX },
  golem_core: { id: 'golem_core', name: 'Lõi người đá', icon: '🗿', kind: 'resource', maxStack: STACK_MAX },
  bone_dust: { id: 'bone_dust', name: 'Bột xương', icon: '🦴', kind: 'resource', maxStack: STACK_MAX },
  // Rework phase 6 (bestiary): monster materials of the zones, each with a recipe below.
  spider_silk: { id: 'spider_silk', name: 'Tơ nhện', icon: '🕸️', kind: 'resource', maxStack: STACK_MAX },
  troll_blood: { id: 'troll_blood', name: 'Máu quỷ núi', icon: '🩸', kind: 'resource', maxStack: STACK_MAX },
  drake_scale: { id: 'drake_scale', name: 'Vảy rồng', icon: '🐉', kind: 'resource', maxStack: STACK_MAX },
  slime_gel: { id: 'slime_gel', name: 'Gel nhờn', icon: '🟢', kind: 'resource', maxStack: STACK_MAX },
  ectoplasm: { id: 'ectoplasm', name: 'Tinh chất ma', icon: '👻', kind: 'resource', maxStack: STACK_MAX },
  /** Antidote: removes poison, bleed and burn from the user (C2S use). */
  antidote: { id: 'antidote', name: 'Thuốc giải', icon: '🧴', kind: 'medical', maxStack: STACK_MAX, heal: 10, cleanse: true },
  /** Reforge stone: re-rolls the affixes of one weapon / gear piece (C2S reforge, rarity.ts). */
  reforge_stone: { id: 'reforge_stone', name: 'Đá rèn', icon: '💠', kind: 'resource', maxStack: STACK_MAX },
  // Evolution scrolls (Cuộn tiến hóa, awakening round 2026-12-18): one per class stage 2–4.
  ...evoScrollItems(),
  // ---- Survival 2026-12-18 (survival.ts). Water ladder: dirty < filtered < water (clean) < pure.
  empty_bottle: { id: 'empty_bottle', name: 'Bình rỗng', icon: '🍶', kind: 'resource', maxStack: STACK_MAX },
  water_dirty: { id: 'water_dirty', name: 'Nước chưa lọc', icon: '🥤', kind: 'food', maxStack: STACK_MAX, thirst: 15, stamina: 5, illness: 0.25, returns: 'empty_bottle' },
  water_filtered: { id: 'water_filtered', name: 'Nước lọc', icon: '🚰', kind: 'food', maxStack: STACK_MAX, thirst: 18, stamina: 10, illness: 0.03, returns: 'empty_bottle' },
  water_pure: { id: 'water_pure', name: 'Nước tinh khiết', icon: '🧊', kind: 'food', maxStack: STACK_MAX, thirst: 40, stamina: 25, heal: 5, returns: 'empty_bottle' },
  sand: { id: 'sand', name: 'Cát', icon: '⏳', kind: 'resource', maxStack: STACK_MAX },
  gravel: { id: 'gravel', name: 'Sỏi', icon: '🔘', kind: 'resource', maxStack: STACK_MAX },
  clay: { id: 'clay', name: 'Đất sét', icon: '🟤', kind: 'resource', maxStack: STACK_MAX },
  charcoal: { id: 'charcoal', name: 'Than củi', icon: '⚫', kind: 'resource', maxStack: STACK_MAX },
  cloth: { id: 'cloth', name: 'Vải', icon: '🧵', kind: 'resource', maxStack: STACK_MAX },
  herb: { id: 'herb', name: 'Thảo dược', icon: '🌱', kind: 'resource', maxStack: STACK_MAX, spoilMin: 90 },
  hide: { id: 'hide', name: 'Da thú', icon: '🟫', kind: 'resource', maxStack: STACK_MAX },
  bone: { id: 'bone', name: 'Xương', icon: '🦴', kind: 'resource', maxStack: STACK_MAX },
  fertilizer: { id: 'fertilizer', name: 'Phân bón', icon: '💩', kind: 'resource', maxStack: STACK_MAX, fertilizer: true },
  fish_raw: { id: 'fish_raw', name: 'Cá sống', icon: '🐟', kind: 'food', maxStack: STACK_MAX, food: 7, stamina: 5, illness: 0.2, spoilMin: 15 },
  fish_cooked: { id: 'fish_cooked', name: 'Cá nướng', icon: '🍣', kind: 'food', maxStack: STACK_MAX, food: 22, heal: 8, stamina: 25, spoilMin: 45 },
  smoked_fish: { id: 'smoked_fish', name: 'Cá hun khói', icon: '🐠', kind: 'food', maxStack: STACK_MAX, food: 18, heal: 5, stamina: 20 },
  dried_meat: { id: 'dried_meat', name: 'Thịt khô', icon: '🥓', kind: 'food', maxStack: STACK_MAX, food: 20, heal: 5, stamina: 20, thirst: -5 },
  mushroom: { id: 'mushroom', name: 'Nấm', icon: '🍄', kind: 'food', maxStack: STACK_MAX, food: 5, stamina: 5, illness: 0.15, spoilMin: 30 },
  carrot: { id: 'carrot', name: 'Cà rốt', icon: '🥕', kind: 'food', maxStack: STACK_MAX, food: 8, stamina: 8, thirst: 3, spoilMin: 90 },
  potato: { id: 'potato', name: 'Khoai tây', icon: '🥔', kind: 'food', maxStack: STACK_MAX, food: 6, stamina: 5, spoilMin: 120 },
  baked_potato: { id: 'baked_potato', name: 'Khoai nướng', icon: '🍠', kind: 'food', maxStack: STACK_MAX, food: 22, heal: 8, stamina: 25, spoilMin: 60, buff: { status: 'well_fed', sec: 180 } },
  vegetable_soup: {
    id: 'vegetable_soup', name: 'Súp rau', icon: '🥣', kind: 'food', maxStack: STACK_MAX, food: 35, heal: 15, stamina: 35, thirst: 15, spoilMin: 45,
    buff: { status: 'well_fed', sec: 300 },
  },
  fish_stew: {
    id: 'fish_stew', name: 'Canh cá', icon: '🍲', kind: 'food', maxStack: STACK_MAX, food: 35, heal: 18, stamina: 35, thirst: 12, spoilMin: 45,
    buff: { status: 'well_fed', sec: 360 },
  },
  spoiled_food: { id: 'spoiled_food', name: 'Đồ ôi', icon: '🤮', kind: 'food', maxStack: STACK_MAX, food: 3, illness: 0.8 },
  carrot_seed: { id: 'carrot_seed', name: 'Hạt cà rốt', icon: '🌰', kind: 'resource', maxStack: STACK_MAX, seed: true },
  potato_seed: { id: 'potato_seed', name: 'Củ giống khoai', icon: '🟤', kind: 'resource', maxStack: STACK_MAX, seed: true },
  herb_seed: { id: 'herb_seed', name: 'Hạt thảo dược', icon: '🌾', kind: 'resource', maxStack: STACK_MAX, seed: true },
  herbal_medicine: { id: 'herbal_medicine', name: 'Thuốc thảo dược', icon: '🍵', kind: 'medical', maxStack: STACK_MAX, heal: 15, cures: ['sick', 'poison'] },
  antiseptic: { id: 'antiseptic', name: 'Thuốc sát trùng', icon: '🧪', kind: 'medical', maxStack: STACK_MAX, heal: 5, cures: ['infected', 'bleed'], buff: { status: 'clean', sec: 300 } },
  medicine: { id: 'medicine', name: 'Thuốc', icon: '💊', kind: 'medical', maxStack: STACK_MAX, heal: 30, cures: ['sick', 'infected', 'poison', 'bleed', 'burn'] },
  medkit: {
    id: 'medkit', name: 'Bộ sơ cứu', icon: '🧰', kind: 'medical', maxStack: STACK_MAX, heal: 60, cures: ['sick', 'infected', 'poison', 'bleed', 'burn'],
    buff: { status: 'clean', sec: 300 },
  },
  // Alchemy and cooking (rework phase 2).
  potion_health: { id: 'potion_health', name: 'Bình máu', icon: '🍷', kind: 'medical', maxStack: STACK_MAX, heal: 45, potion: true, returns: 'empty_bottle' },
  potion_stamina: { id: 'potion_stamina', name: 'Bình thể lực', icon: '🍹', kind: 'medical', maxStack: STACK_MAX, stamina: 70, potion: true, returns: 'empty_bottle' },
  potion_rage: { id: 'potion_rage', name: 'Bình cuồng nộ', icon: '🍾', kind: 'medical', maxStack: STACK_MAX, potion: true, returns: 'empty_bottle', buff: { status: 'rage', sec: 120, power: 0.12 } },
  potion_guard: { id: 'potion_guard', name: 'Bình hộ thể', icon: '🍼', kind: 'medical', maxStack: STACK_MAX, potion: true, returns: 'empty_bottle', buff: { status: 'guard', sec: 120, power: 0.12 } },
  potion_focus: { id: 'potion_focus', name: 'Bình tập trung', icon: '🍸', kind: 'medical', maxStack: STACK_MAX, potion: true, returns: 'empty_bottle', buff: { status: 'focus', sec: 120, power: 0.12 } },
  elixir_life: {
    id: 'elixir_life', name: 'Tiên dược sinh mệnh', icon: '⚱️', kind: 'medical', maxStack: STACK_MAX, heal: 60, potion: true, returns: 'empty_bottle',
    cures: ['sick', 'infected', 'poison', 'bleed', 'burn'], buff: { status: 'regen', sec: 20, power: 0.02 },
  },
  meat_skewer: { id: 'meat_skewer', name: 'Xiên nướng', icon: '🍢', kind: 'food', maxStack: STACK_MAX, food: 32, heal: 12, stamina: 30, spoilMin: 60 },
  berry_juice: { id: 'berry_juice', name: 'Nước quả', icon: '🧃', kind: 'food', maxStack: STACK_MAX, thirst: 35, stamina: 30, food: 4, returns: 'empty_bottle', spoilMin: 60 },
  herb_tea: { id: 'herb_tea', name: 'Trà thảo dược', icon: '☕', kind: 'food', maxStack: STACK_MAX, thirst: 35, stamina: 20, heal: 8, cures: ['sick'], returns: 'empty_bottle' },
  hunter_stew: {
    id: 'hunter_stew', name: 'Món hầm thợ săn', icon: '🥘', kind: 'food', maxStack: STACK_MAX, food: 48, heal: 22, stamina: 45, thirst: 10, spoilMin: 60,
    buff: { status: 'well_fed', sec: 600 },
  },
  spicy_wrap: { id: 'spicy_wrap', name: 'Bánh cuốn cay', icon: '🌯', kind: 'food', maxStack: STACK_MAX, food: 35, heal: 10, stamina: 40, thirst: -5, spoilMin: 60, buff: { status: 'rage', sec: 300, power: 0.06 } },
  feast: {
    id: 'feast', name: 'Đại tiệc', icon: '🍱', kind: 'food', maxStack: STACK_MAX, food: 100, heal: 50, stamina: 100, thirst: 30, spoilMin: 90,
    buff: { status: 'well_fed', sec: 1200 },
  },
  fishing_rod: { id: 'fishing_rod', name: 'Cần câu', icon: '🎣', kind: 'tool', maxStack: 1, damage: 3, cooldown: 0.8, rod: true },
  tent: { id: 'tent', name: 'Lều', icon: '⛺', kind: 'tool', maxStack: 1, tent: true },
  warm_cloak: { id: 'warm_cloak', name: 'Áo ấm', icon: '🧥', kind: 'gear', maxStack: 1, gear: { part: 'cloak', tier: 1, atk: 0, def: 2 }, warmth: 8, rain: 0.8 },
  raincoat: { id: 'raincoat', name: 'Áo mưa', icon: '🥼', kind: 'gear', maxStack: 1, gear: { part: 'cloak', tier: 1, atk: 0, def: 1 }, warmth: 3, rain: 0.15 },
  winter_coat: { id: 'winter_coat', name: 'Áo lông mùa đông', icon: '🧣', kind: 'gear', maxStack: 1, gear: { part: 'cloak', tier: 1, atk: 0, def: 4 }, warmth: 16, rain: 0.5 },
  // Blueprint items (bp_*): generated below from BLUEPRINTS.
  ...blueprintItems(),
  // Skill progression 2026-12-18 (scrolls.ts).
  skill_fragment: { id: 'skill_fragment', name: 'Mảnh kỹ năng', icon: '🧩', kind: 'resource', maxStack: STACK_MAX },
  ...skillScrollItems(),
  // Atlas 2026-12-18 (atlas.ts): mountain ores, city salvage, iron tools, the boat, the lab key card, old maps.
  iron_ore: { id: 'iron_ore', name: 'Quặng sắt', icon: '🔩', kind: 'resource', maxStack: STACK_MAX },
  copper_ore: { id: 'copper_ore', name: 'Quặng đồng', icon: '🟠', kind: 'resource', maxStack: STACK_MAX },
  // Rework phase 5 (zones.ts): one material per ring / island zone, from that zone's node; gear of tier 3+ needs them
  // (smithing.ts zoneMatsForTier) and the wards below are brewed from them.
  heartwood: { id: 'heartwood', name: 'Gỗ lõi', icon: '🟤', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'greenwood' },
  silver_ore: { id: 'silver_ore', name: 'Quặng bạc', icon: '🥈', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'stonefall' },
  bog_resin: { id: 'bog_resin', name: 'Nhựa đầm', icon: '🍯', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'swamp' },
  frost_shard: { id: 'frost_shard', name: 'Mảnh băng', icon: '❄️', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'frozen' },
  sunstone: { id: 'sunstone', name: 'Đá mặt trời', icon: '🌞', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'desert' },
  pearl: { id: 'pearl', name: 'Ngọc trai', icon: '🦪', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'coast' },
  obsidian: { id: 'obsidian', name: 'Đá vỏ chai', icon: '⬛', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'volcano' },
  void_shard: { id: 'void_shard', name: 'Mảnh hư không', icon: '🌌', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'shadow' },
  starshard: { id: 'starshard', name: 'Mảnh sao', icon: '🌟', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'celestial' },
  // Layer zones (2026-12-23, layers.ts): an alternative to the surface material of the same gear tier (zones.ts layerMatsForTier).
  moonleaf: { id: 'moonleaf', name: 'Lá trăng', icon: '🍃', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'canopy' },
  glowcap: { id: 'glowcap', name: 'Nấm sáng', icon: '🔆', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'ironroot' },
  mithril_ore: { id: 'mithril_ore', name: 'Quặng mithril', icon: '💿', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'stonehalls' },
  prism_shard: { id: 'prism_shard', name: 'Mảnh lăng kính', icon: '🔹', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'grotto' },
  serpent_scale: { id: 'serpent_scale', name: 'Vảy rắn thần', icon: '🐍', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'serpent' },
  sea_silk: { id: 'sea_silk', name: 'Tơ biển', icon: '🧶', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'reef' },
  orichalcum: { id: 'orichalcum', name: 'Quặng orichalcum', icon: '🔱', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'atlantis' },
  dragon_ore: { id: 'dragon_ore', name: 'Quặng long huyết', icon: '🐲', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'dragonsky' },
  soul_ash: { id: 'soul_ash', name: 'Tro linh hồn', icon: '🌫️', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'crypts' },
  hellstone: { id: 'hellstone', name: 'Đá hỏa ngục', icon: '🔥', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'abyss' },
  ambrosia: { id: 'ambrosia', name: 'Quả ambrosia', icon: '🍑', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'divine' },
  fallen_halo: { id: 'fallen_halo', name: 'Vầng quang vỡ', icon: '⭕', kind: 'resource', maxStack: STACK_MAX, zoneMat: 'fallen' },
  // Hazard wards (zones.ts HAZARDS): WARD_SEC each, not potions (no shared potion cooldown), bottle back.
  ward_bog: { id: 'ward_bog', name: 'Thuốc chống độc đầm', icon: '🐸', kind: 'medical', maxStack: STACK_MAX, ward: 'poison', returns: 'empty_bottle' },
  ward_frost: { id: 'ward_frost', name: 'Thuốc giữ ấm', icon: '♨️', kind: 'medical', maxStack: STACK_MAX, ward: 'cold', returns: 'empty_bottle' },
  ward_sun: { id: 'ward_sun', name: 'Thuốc giải nhiệt', icon: '🍧', kind: 'medical', maxStack: STACK_MAX, ward: 'heat', returns: 'empty_bottle' },
  ward_ember: { id: 'ward_ember', name: 'Thuốc kháng lửa', icon: '🧯', kind: 'medical', maxStack: STACK_MAX, ward: 'lava', returns: 'empty_bottle' },
  ward_light: { id: 'ward_light', name: 'Thuốc soi sáng', icon: '💡', kind: 'medical', maxStack: STACK_MAX, ward: 'dark', returns: 'empty_bottle' },
  ward_air: { id: 'ward_air', name: 'Thuốc thở sâu', icon: '🎈', kind: 'medical', maxStack: STACK_MAX, ward: 'thin_air', returns: 'empty_bottle' },
  ward_tide: { id: 'ward_tide', name: 'Thuốc thở dưới nước', icon: '🐚', kind: 'medical', maxStack: STACK_MAX, ward: 'water', returns: 'empty_bottle' },
  ward_grace: { id: 'ward_grace', name: 'Nước thánh', icon: '🕊️', kind: 'medical', maxStack: STACK_MAX, ward: 'corrupt', returns: 'empty_bottle' },
  ...folkItems(STACK_MAX),
  // Diving gear (underwater.ts DIVE_GEAR): cloak slot.
  diving_suit: { id: 'diving_suit', name: 'Đồ lặn', icon: '🤿', kind: 'gear', maxStack: 1, gear: { part: 'cloak', tier: 1, atk: 0, def: 3 }, warmth: 4, rain: 0 },
  tide_mantle: { id: 'tide_mantle', name: 'Áo choàng thủy triều', icon: '👘', kind: 'gear', maxStack: 1, gear: { part: 'cloak', tier: 1, atk: 0, def: 6 }, warmth: 10, rain: 0 },
  scrap_metal: { id: 'scrap_metal', name: 'Sắt vụn', icon: '⚙️', kind: 'resource', maxStack: STACK_MAX },
  iron_axe: { id: 'iron_axe', name: 'Rìu sắt', icon: '🪓', kind: 'tool', maxStack: 1, damage: 11, cooldown: 0.55, gather: { tree: 5, elder_tree: 2, sun_cactus: 2, kelp_forest: 2, ambrosia_tree: 2 } },
  iron_pickaxe: { id: 'iron_pickaxe', name: 'Cuốc sắt', icon: '⛏️', kind: 'tool', maxStack: 1, damage: 10, cooldown: 0.55, gather: { rock: 5, iron_vein: 2, copper_vein: 2, silver_vein: 2, frost_crystal: 2, coral: 2, obsidian_vein: 2, star_crystal: 2, mithril_vein: 2, prism_cluster: 2, orichalcum_vein: 2, sky_ore_vein: 2, brimstone_vein: 2, ruin_crystal: 2 } },
  /** In the bag: deep water and broken bridges are walkable (collision.ts Mover.boat). */
  boat: { id: 'boat', name: 'Thuyền gỗ', icon: '🛶', kind: 'tool', maxStack: 1 },
  /** Opens the locked doors of the research lab (SiteBuilding.key). Bound: no trade, market or shop. */
  lab_keycard: { id: 'lab_keycard', name: 'Thẻ từ phòng thí nghiệm', icon: '💳', kind: 'resource', maxStack: 1, bound: true },
  /** Using it reveals one undiscovered hidden location (atlas.ts) and is used up. */
  old_map: { id: 'old_map', name: 'Bản đồ cũ', icon: '🗺️', kind: 'resource', maxStack: STACK_MAX },
  // Electricity (agent S, fix round 2026-12-18; electric.ts): copper wire is smelted from copper ore at a campfire;
  // electronic parts and fuel cans come from city / industrial chests and factory lairs.
  copper_wire: { id: 'copper_wire', name: 'Dây đồng', icon: '🔌', kind: 'resource', maxStack: STACK_MAX },
  electronic_parts: { id: 'electronic_parts', name: 'Linh kiện điện tử', icon: '📟', kind: 'resource', maxStack: STACK_MAX },
  fuel_can: { id: 'fuel_can', name: 'Can xăng', icon: '⛽', kind: 'resource', maxStack: STACK_MAX },
};

/**
 * Base gather power from the held item. Talents add to it: see gatherPowerWith in progression.ts.
 * 0 = the held item cannot gather this kind at all: trees and rocks need a tool (NodeDef.tool) since 2026-12-17,
 * bushes are picked with anything (power 1).
 */
export function gatherPower(held: ItemId | null, kind: NodeKind): number {
  const own = held ? ITEMS[held].gather?.[kind] : undefined;
  if (own) return own;
  return NODES[kind].tool ? 0 : 1;
}

/** Base weapon damage. Talents scale it: see hitDamage in progression.ts. */
export function weaponDamage(held: ItemId | null): number {
  return (held && ITEMS[held].damage) || FIST.damage;
}

/** The held item's ranged attack (bow), or null for melee. */
export function rangedOf(held: ItemId | null): { range: number; ammo?: ItemId; magic?: boolean } | null {
  return (held && ITEMS[held].ranged) || null;
}

/** Base hit cooldown. Talents scale it: see hitCooldown in progression.ts. */
export function weaponCooldown(held: ItemId | null): number {
  return (held && ITEMS[held].cooldown) || FIST.cooldown;
}

/**
 * Free tools (2026-12-17, user: "khi vào game phát miễn phí 1 cuốc 1 rìu"): given once per character when it enters
 * the world, each unless the character already owns one (bag, house storage). Trees and rocks need them (NodeDef.tool).
 */
export const STARTER_TOOLS: ItemId[] = ['stone_axe', 'stone_pickaxe'];

/** The held item can gather this node kind (power > 0). */
export function canGather(held: ItemId | null, kind: NodeKind): boolean {
  return gatherPower(held, kind) > 0;
}

// ---------------------------------------------------------------- Resource nodes

export interface NodeDef {
  kind: NodeKind;
  name: string;
  /** Node hp. Each hit removes `gatherPower` hp and gives drops = removed hp × perPower. */
  maxHp: number;
  blocks: boolean;
  drops: { item: ItemId; perPower: number }[];
  /** Survival 2026-12-18: extra drops, each hit that removes hp has `chance` to give `qty` more (gravel from rock, seeds from bushes). */
  bonus?: { item: ItemId; qty: number; chance: number }[];
  /**
   * Survival 2026-12-18: renewable. Gathered-out nodes of this kind come back (the server keeps each kind near its
   * target count): one new node at a random fitting spot every regrowSec / missing nodes of world time, never within
   * REGROW_PLAYER_MIN of a player or inside a home claim. Missing = never (none: the user wanted renewable sources).
   */
  regrowSec?: number;
  /** Terrain the node is generated / regrown on (survival.ts nodes; trees, rocks, bushes keep the mapgen rules). */
  on?: ('grass' | 'forest' | 'sand' | 'rocky' | 'shore')[];
  /** Layer zone nodes: exact terrain list, used instead of `on` (generation and regrowth). */
  ground?: Terrain[];
  /**
   * Needs a tool (2026-12-17, user: "tay không không thể chặt đập đá, cần có dụng cụ"): only an item with
   * `gather[kind]` gathers it (bare hands and weapons cannot). `tool` names the basic one, for hints.
   * Every character gets a free axe and pickaxe (STARTER_TOOLS).
   */
  tool?: ItemId;
  color: string;
}

export const NODES: Record<NodeKind, NodeDef> = {
  tree: { kind: 'tree', name: 'Cây', maxHp: 20, blocks: true, drops: [{ item: 'wood', perPower: 1 }], tool: 'stone_axe', regrowSec: 1800, color: '#2f6b2f' },
  rock: {
    kind: 'rock', name: 'Đá', maxHp: 20, blocks: true, drops: [{ item: 'stone', perPower: 1 }], bonus: [{ item: 'gravel', qty: 1, chance: 0.4 }],
    tool: 'stone_pickaxe', regrowSec: 3600, color: '#8a8a8a',
  },
  bush: {
    kind: 'bush',
    name: 'Bụi cây',
    maxHp: 4,
    blocks: false,
   
    drops: [
      { item: 'berries', perPower: 1 },
      { item: 'fiber', perPower: 1 },
    ],
    bonus: [
      { item: 'carrot_seed', qty: 1, chance: 0.08 },
      { item: 'potato_seed', qty: 1, chance: 0.04 },
    ],
    regrowSec: 900,
    color: '#4f9a3a',
  },
  // Survival 2026-12-18: gathered by hand or any tool.
  herb: {
    kind: 'herb', name: 'Bụi thảo dược', maxHp: 3, blocks: false, drops: [{ item: 'herb', perPower: 1 }],
    bonus: [{ item: 'herb_seed', qty: 1, chance: 0.2 }], regrowSec: 1200, on: ['grass', 'forest'], color: '#5fbf6a',
  },
  mushroom: {
    kind: 'mushroom', name: 'Cụm nấm', maxHp: 2, blocks: false, drops: [{ item: 'mushroom', perPower: 1 }], regrowSec: 1200,
    on: ['forest'], color: '#c9624a',
  },
  clay: { kind: 'clay', name: 'Mỏ đất sét', maxHp: 8, blocks: false, drops: [{ item: 'clay', perPower: 1 }], regrowSec: 1800, on: ['shore'], color: '#b07a52' },
  sand: { kind: 'sand', name: 'Đống cát', maxHp: 8, blocks: false, drops: [{ item: 'sand', perPower: 1 }], regrowSec: 1200, on: ['sand'], color: '#e0cf8f' },
  // Atlas 2026-12-18: ore veins in the mountain region (mapgen; regrow like rocks). Any pickaxe.
  iron_vein: {
    kind: 'iron_vein', name: 'Mạch quặng sắt', maxHp: 12, blocks: true, drops: [{ item: 'iron_ore', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.5 }], tool: 'stone_pickaxe', regrowSec: 3600, on: ['rocky'], color: '#8f6a5a',
  },
  copper_vein: {
    kind: 'copper_vein', name: 'Mạch quặng đồng', maxHp: 12, blocks: true, drops: [{ item: 'copper_ore', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.5 }], tool: 'stone_pickaxe', regrowSec: 3600, on: ['rocky'], color: '#c07a3a',
  },
  // Rework phase 5 (zones.ts): one node per ring / island zone (mapgen places them only in their zone). Each gives about
  // maxHp of the zone material in total (8 with a stone tool = 8 hits), plus a little common stuff.
  elder_tree: {
    kind: 'elder_tree', name: 'Cây cổ thụ', maxHp: 8, blocks: true, drops: [{ item: 'heartwood', perPower: 1 }],
    bonus: [{ item: 'wood', qty: 2, chance: 0.6 }], tool: 'stone_axe', regrowSec: 2400, on: ['forest'], color: '#1f4f28',
  },
  silver_vein: {
    kind: 'silver_vein', name: 'Mạch quặng bạc', maxHp: 8, blocks: true, drops: [{ item: 'silver_ore', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.5 }, { item: 'iron_ore', qty: 1, chance: 0.15 }], tool: 'stone_pickaxe', regrowSec: 3000, on: ['rocky'], color: '#c9cdd4',
  },
  bog_lotus: {
    kind: 'bog_lotus', name: 'Sen đầm', maxHp: 6, blocks: false, drops: [{ item: 'bog_resin', perPower: 1 }],
    bonus: [{ item: 'herb', qty: 1, chance: 0.3 }], regrowSec: 1800, on: ['shore', 'grass'], color: '#c98fb0',
  },
  frost_crystal: {
    kind: 'frost_crystal', name: 'Pha lê băng', maxHp: 8, blocks: true, drops: [{ item: 'frost_shard', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.3 }], tool: 'stone_pickaxe', regrowSec: 3000, on: ['rocky', 'grass'], color: '#9fd6f0',
  },
  sun_cactus: {
    kind: 'sun_cactus', name: 'Xương rồng nắng', maxHp: 8, blocks: true, drops: [{ item: 'sunstone', perPower: 1 }],
    bonus: [{ item: 'fiber', qty: 1, chance: 0.4 }], tool: 'stone_axe', regrowSec: 3000, on: ['sand'], color: '#5f9a3a',
  },
  coral: {
    kind: 'coral', name: 'Rạn san hô', maxHp: 8, blocks: true, drops: [{ item: 'pearl', perPower: 1 }],
    bonus: [{ item: 'sand', qty: 1, chance: 0.4 }], tool: 'stone_pickaxe', regrowSec: 3000, on: ['shore', 'sand'], color: '#e07a6a',
  },
  obsidian_vein: {
    kind: 'obsidian_vein', name: 'Mạch đá vỏ chai', maxHp: 8, blocks: true, drops: [{ item: 'obsidian', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.5 }, { item: 'charcoal', qty: 1, chance: 0.15 }], tool: 'stone_pickaxe', regrowSec: 3600, on: ['rocky'], color: '#2a2230',
  },
  shadow_bloom: {
    kind: 'shadow_bloom', name: 'Hoa bóng tối', maxHp: 6, blocks: false, drops: [{ item: 'void_shard', perPower: 1 }],
    bonus: [{ item: 'herb', qty: 1, chance: 0.25 }], regrowSec: 2400, on: ['grass', 'forest'], color: '#6a3f8f',
  },
  star_crystal: {
    kind: 'star_crystal', name: 'Pha lê sao', maxHp: 8, blocks: true, drops: [{ item: 'starshard', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.3 }], tool: 'stone_pickaxe', regrowSec: 3600, on: ['rocky', 'grass'], color: '#f2e9a8',
  },
  // Layer zone nodes (2026-12-23, layers.ts), same yields as the surface ones; `ground` instead of `on`.
  moonleaf_vine: {
    kind: 'moonleaf_vine', name: 'Dây lá trăng', maxHp: 6, blocks: false, drops: [{ item: 'moonleaf', perPower: 1 }],
    bonus: [{ item: 'fiber', qty: 1, chance: 0.5 }, { item: 'herb', qty: 1, chance: 0.2 }], regrowSec: 1800, ground: [Terrain.Platform, Terrain.Moss, Terrain.Grass, Terrain.Forest], color: '#9fe0c0',
  },
  glowcap_cluster: {
    kind: 'glowcap_cluster', name: 'Cụm nấm sáng', maxHp: 6, blocks: false, drops: [{ item: 'glowcap', perPower: 1 }],
    bonus: [{ item: 'mushroom', qty: 1, chance: 0.4 }], regrowSec: 1800, ground: [Terrain.Moss, Terrain.CaveFloor], color: '#e0b040',
  },
  mithril_vein: {
    kind: 'mithril_vein', name: 'Mạch mithril', maxHp: 8, blocks: true, drops: [{ item: 'mithril_ore', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.5 }, { item: 'iron_ore', qty: 1, chance: 0.25 }], tool: 'stone_pickaxe', regrowSec: 3000, ground: [Terrain.CaveFloor, Terrain.Rocky], color: '#cfe0ea',
  },
  prism_cluster: {
    kind: 'prism_cluster', name: 'Cụm pha lê lăng kính', maxHp: 8, blocks: true, drops: [{ item: 'prism_shard', perPower: 1 }],
    bonus: [{ item: 'slime_gel', qty: 1, chance: 0.2 }], tool: 'stone_pickaxe', regrowSec: 3000, ground: [Terrain.CaveFloor, Terrain.Moss, Terrain.Rocky], color: '#8fe0f0',
  },
  venom_orchid: {
    kind: 'venom_orchid', name: 'Lan độc', maxHp: 6, blocks: false, drops: [{ item: 'serpent_scale', perPower: 1 }],
    bonus: [{ item: 'herb', qty: 1, chance: 0.3 }, { item: 'venom_sac', qty: 1, chance: 0.12 }], regrowSec: 2400, ground: [Terrain.Moss, Terrain.CaveFloor, Terrain.Sand], color: '#a050c0',
  },
  kelp_forest: {
    kind: 'kelp_forest', name: 'Rừng tảo bẹ', maxHp: 8, blocks: false, drops: [{ item: 'sea_silk', perPower: 1 }],
    bonus: [{ item: 'fiber', qty: 1, chance: 0.4 }, { item: 'fish_raw', qty: 1, chance: 0.12 }], tool: 'stone_axe', regrowSec: 2400, ground: [Terrain.Seabed], color: '#3f8a5a',
  },
  orichalcum_vein: {
    kind: 'orichalcum_vein', name: 'Mạch orichalcum', maxHp: 8, blocks: true, drops: [{ item: 'orichalcum', perPower: 1 }],
    bonus: [{ item: 'copper_ore', qty: 1, chance: 0.3 }, { item: 'pearl', qty: 1, chance: 0.08 }], tool: 'stone_pickaxe', regrowSec: 3600, ground: [Terrain.Seabed, Terrain.Rocky], color: '#e0a050',
  },
  sky_ore_vein: {
    kind: 'sky_ore_vein', name: 'Mạch long huyết', maxHp: 8, blocks: true, drops: [{ item: 'dragon_ore', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.4 }, { item: 'iron_ore', qty: 1, chance: 0.2 }], tool: 'stone_pickaxe', regrowSec: 3600, ground: [Terrain.Rocky, Terrain.Grass], color: '#c0503a',
  },
  soul_bloom: {
    kind: 'soul_bloom', name: 'Hoa linh hồn', maxHp: 6, blocks: false, drops: [{ item: 'soul_ash', perPower: 1 }],
    bonus: [{ item: 'bone_dust', qty: 1, chance: 0.3 }, { item: 'ectoplasm', qty: 1, chance: 0.1 }], regrowSec: 2400, ground: [Terrain.CaveFloor, Terrain.Moss, Terrain.Grass], color: '#8fb8e0',
  },
  brimstone_vein: {
    kind: 'brimstone_vein', name: 'Mạch đá hỏa ngục', maxHp: 8, blocks: true, drops: [{ item: 'hellstone', perPower: 1 }],
    bonus: [{ item: 'charcoal', qty: 1, chance: 0.4 }, { item: 'stone', qty: 1, chance: 0.4 }], tool: 'stone_pickaxe', regrowSec: 3600, ground: [Terrain.CaveFloor, Terrain.Rocky], color: '#e0502a',
  },
  ambrosia_tree: {
    kind: 'ambrosia_tree', name: 'Cây ambrosia', maxHp: 8, blocks: true, drops: [{ item: 'ambrosia', perPower: 1 }],
    bonus: [{ item: 'berries', qty: 2, chance: 0.3 }, { item: 'wood', qty: 1, chance: 0.4 }], tool: 'stone_axe', regrowSec: 3600, ground: [Terrain.Grass, Terrain.Forest, Terrain.Marble], color: '#f0d080',
  },
  ruin_crystal: {
    kind: 'ruin_crystal', name: 'Pha lê tàn tích', maxHp: 8, blocks: true, drops: [{ item: 'fallen_halo', perPower: 1 }],
    bonus: [{ item: 'stone', qty: 1, chance: 0.3 }, { item: 'mana_crystal', qty: 1, chance: 0.08 }], tool: 'stone_pickaxe', regrowSec: 3600, ground: [Terrain.Corrupt, Terrain.Marble, Terrain.CaveFloor, Terrain.Rocky], color: '#8a5fb0',
  },
};

/** Rework phase 5: the zone nodes (zones.ts ZONES[].node), zero in every old biome table. */
export const ZONE_NODE_KINDS: NodeKind[] = ['elder_tree', 'silver_vein', 'bog_lotus', 'frost_crystal', 'sun_cactus', 'coral', 'obsidian_vein', 'shadow_bloom', 'star_crystal',
  'moonleaf_vine', 'glowcap_cluster', 'mithril_vein', 'prism_cluster', 'venom_orchid', 'kelp_forest', 'orichalcum_vein', 'sky_ore_vein', 'soul_bloom', 'brimstone_vein', 'ambrosia_tree', 'ruin_crystal'];
const NO_ZONE_NODES = { elder_tree: 0, silver_vein: 0, bog_lotus: 0, frost_crystal: 0, sun_cactus: 0, coral: 0, obsidian_vein: 0, shadow_bloom: 0, star_crystal: 0,
  moonleaf_vine: 0, glowcap_cluster: 0, mithril_vein: 0, prism_cluster: 0, venom_orchid: 0, kelp_forest: 0, orichalcum_vein: 0, sky_ore_vein: 0, soul_bloom: 0, brimstone_vein: 0, ambrosia_tree: 0, ruin_crystal: 0 } as const;

/** Target node counts per 100 land tiles for the survival nodes (generation and regrowth; trees / rocks / bushes keep the mapgen counts). */
export const SURVIVAL_NODE_DENSITY: Partial<Record<NodeKind, number>> = { herb: 0.5, mushroom: 0.4, clay: 0.25, sand: 0.3 };
/** Atlas 2026-12-18: ore veins per 100 land tiles of the mountain region (mapgen and regrowth). */
export const ORE_DENSITY: Partial<Record<NodeKind, number>> = { iron_vein: 1.2, copper_vein: 0.8 };
/** Regrowth never happens within this many tiles of a player. */
export const REGROW_PLAYER_MIN = 12;

// ---------------------------------------------------------------- Monsters

export interface MonsterDef extends LayerTraits {
  kind: MonsterKind;
  name: string;
  maxHp: number;
  speed: number; // tiles per second
  damage: number; // per attack against players, before monsterScale (progression.ts)
  attackCooldown: number; // seconds
  /** Seconds of wind-up before a melee hit lands (MonsterState.wind). Missing = COMBAT.monsterWindupSec. */
  windup?: number;
  aggroRange: number; // tiles
  nightOnly: boolean; // burns in daylight (unless summoned by a boss)
  /** Collision / hit radius. Missing = MONSTER_RADIUS. */
  radius?: number;
  /** Multiplier on raid hits against buildings (raidBuildingDamage in build.ts). Missing = 1. */
  buildingMult?: number;
  /** World boss: special AI and loot (see BOSS_* constants). */
  boss?: boolean;
  /** Nest boss (Chúa ổ): killing it destroys its nest and rewards everyone who helped (NEST_REWARD); no normal drops. */
  nestBoss?: boolean;
  /**
   * Dungeon floor boss (Chúa hầm ngục, dungeon.ts): killing it opens the stairs of its floor (on the last floor it
   * clears the dungeon) and rewards everyone who helped (dungeonBossReward); no normal drops or XP.
   */
  dungeonBoss?: boolean;
  /** XP for the killer (boss: for every player with a loot share). */
  xp: number;
  /** chance missing = 1. */
  drops: { item: ItemId; qty: number; chance?: number }[];
  color: string;
  /**
   * RPG overhaul 2026-12-18: AI archetype (server monsters.ts state machine). Missing = 'melee'.
   * melee: chase and hit. ranged: keep `keepAway` tiles, shoot (`ranged`), back off when the target is too close.
   * caster: like ranged, plus `summon` (necromancer). ambush: hidden (MonsterState.hide) until a player is within
   * `ambushRange`, then leaps (`leap`). brute: slow, telegraphed area slam (`slam`). flyer: fast, erratic, ignores
   * other monsters' separation (bat).
   */
  behavior?: 'melee' | 'ranged' | 'caster' | 'ambush' | 'brute' | 'flyer' | 'passive' | 'static' | 'neutral' | 'healer' | 'splitter' | 'burrower' | 'charger';
  // 'static' (atlas 2026-12-18, lair objective targets): never moves, never attacks; lair_core summons guards
  // (`summon`), lair_egg hatches one (`summon` n 1), lair_totem shields the lair's monsters (LAIR_TOTEM_SHIELD).
  // 'passive' (survival 2026-12-18, deer): never attacks, flees from players within aggroRange; day and night;
  // spawns in its biomes up to PASSIVE_ANIMALS_PER_PLAYER per online player; never an elite, never a raider.
  /** Armor points (power.ts armorMult: damage × 100 / (100 + armor − pen)). Missing = 0. */
  armor?: number;
  /** Ranged attack (skeleton, necromancer): range in tiles, projectile speed, fx kind. Hits are dodgeable (they fly). */
  ranged?: { range: number; speed: number; keepAway: number };
  /** Status put on the player by its hits (poison / bleed / slow): chance, seconds, dps as a fraction of the hit. */
  onHit?: { id: StatusId; chance: number; dur: number; power: number };
  /** Area slam (rock golem, poison crawler's spit): every `every` s when the target is within `range`, a telegraph of
   * radius `r` for `warn` s at the target, then × `mult` damage (and `status` if set) to players inside. */
  slam?: { every: number; range: number; r: number; warn: number; mult: number; status?: StatusId; statusDur?: number };
  /** Ambusher: hidden until a player comes within this, then leaps `leap` tiles. */
  ambushRange?: number;
  leap?: number;
  /** Necromancer: every `every` s, raises `n` skeletons around itself while it has fewer than `max` alive minions. */
  summon?: { kind: MonsterKind; n: number; every: number; max: number };
  /** Biomes where this monster spawns in the open world (MONSTER_ECOLOGY); missing = not a wild spawn by biome. */
  biomes?: (BiomeId | 'wild')[];
  /** First day it can spawn in the wild (night or day per nightOnly). */
  minDay?: number;
  // ---- Rework phase 6 (bestiary.ts): behavior traits, elements, family, art.
  family?: MonsterFamily;
  /** Damage taken × per element (bestiary.ts resistMult). */
  resist?: Partial<Record<Element, number>>;
  /** Element of its own hits (shown; player wards / resist gear later). Missing = physical. */
  element?: Element;
  /** Spawns as a pack: min..max members, the first is `leader` if set. */
  pack?: { min: number; max: number; leader?: MonsterKind };
  /** Healer: every `every` s heals the most hurt ally within r by frac of its max hp. */
  heal?: { every: number; r: number; frac: number };
  /** Splitter: on death becomes n × kind. */
  split?: { kind: MonsterKind; n: number };
  /** Burrower: surfaces within `surface` tiles of the target, stays up `up` s. */
  burrow?: { surface: number; up: number };
  /** Charger: every `every` s at 3..range tiles, rushes at `speed` tiles/s, × mult on everyone on the line. */
  charge?: { every: number; range: number; speed: number; mult: number };
  /** Fraction of max hp regenerated per second (stopped by fire hits, REGEN_FIRE_STOP_SEC). */
  regen?: number;
  /** Frontal shield: from the front × front, from behind × back (missing back = 1). */
  shield?: { front: number; back?: number };
  /** Steals coins on hit (chance, max coins), flees below this hp fraction. */
  thief?: { chance: number; coins: number; fleeAt: number };
  /** Spawn time in ZONE_FAUNA overrides; nightBuff: × NIGHT_BUFF damage at night. */
  nightBuff?: boolean;
  /** Rare: announced to players near it on spawn. */
  rare?: boolean;
  zoneBoss?: boolean;
  worldBoss?: boolean;
  /** Trial wraith: counts as a boss for evolution trials. */
  evolution?: boolean;
  /** Client art for the new kinds (old kinds keep their own sprites). */
  art?: MonsterArt;
  // ---- Rework phase 6, server only (agent M): more traits.
  /** Heals this fraction of the damage its hits deal (leech). */
  lifesteal?: number;
  /** On death: a warned circle of r at its spot, `warn` s later × mult of its hit (+ status) to players inside (lava slime, ice golem). */
  deathBurst?: { r: number; warn: number; mult: number; status?: StatusId; statusDur?: number };
  /** Vanishes this many seconds after it spawned unless killed (treasure goblin). */
  despawnSec?: number;
}

export const MONSTERS: Record<MonsterKind, MonsterDef> = {
  zombie: {
    kind: 'zombie', name: 'Xác sống', maxHp: 45, speed: 2.0, damage: 10, attackCooldown: 1.0, aggroRange: 25, nightOnly: true, xp: 15,
    drops: [{ item: 'fiber', qty: 2, chance: 0.5 }, { item: 'coin', qty: 1 }], color: '#6b8f5e',
  },
  // Speed 3.2 since 2026-12-17 (was 3.8, when players ran 4.5): still a little slower than a player (3.5).
  wolf: {
    kind: 'wolf', name: 'Sói hoang', maxHp: 32, speed: 3.2, damage: 8, attackCooldown: 0.8, aggroRange: 7, nightOnly: false, xp: 10,
    drops: [{ item: 'raw_meat', qty: 2 }, { item: 'hide', qty: 1, chance: 0.6 }, { item: 'bone', qty: 1, chance: 0.4 }, { item: 'coin', qty: 1, chance: 0.5 }], color: '#7d7d86',
  },
  brute: {
    kind: 'brute', name: 'Xác sống khổng lồ', maxHp: 180, speed: 1.6, damage: 22, attackCooldown: 1.5, aggroRange: 20, nightOnly: true,
    radius: 0.5, buildingMult: 2, xp: 60, drops: [{ item: 'coin', qty: 5 }, { item: 'fiber', qty: 3 }], color: '#4d6b45',
  },
  // Bosses have skills (BOSS_SKILLS, bossSkills.ts). 2026-12-17: much more HP and damage, faster (user: "máu quái boss
  // quá ít", "tăng dam"). Before: guardian 1500 HP, 22 damage / 1.3 s, speed 1.7; nest lord 250 HP, 12 / 1.2 s, speed 2.0.
  guardian: {
    kind: 'guardian', name: 'Hộ vệ cổ đại', maxHp: 5000, speed: 2.2, damage: 35, attackCooldown: 1.2, aggroRange: 12, nightOnly: false,
    radius: 0.9, boss: true, xp: 400, drops: [], color: '#8c7a5a',
  },
  // Stats before monsterScale (it gets stronger every day like other non-boss monsters). XP goes to every helper.
  nest_lord: {
    kind: 'nest_lord', name: 'Chúa ổ', maxHp: 1000, speed: 2.6, damage: 18, attackCooldown: 1.1, aggroRange: 9, nightOnly: false,
    radius: 0.6, buildingMult: 2, nestBoss: true, xp: 150, drops: [], color: '#7a2f2f',
  },
  // 2026-12-17: dungeon monsters (hầm ngục). Stats before dungeonScale (floor, day, gate rank). Dungeon kills also
  // pay dungeonKillBonus (more XP per floor, coins, a relic chance); see dungeon.ts.
  // RPG overhaul 2026-12-18: skeletons are archers (keep distance, shoot bone arrows that fly and can be dodged).
  skeleton: {
    kind: 'skeleton', name: 'Bộ xương', maxHp: 40, speed: 2.4, damage: 8, attackCooldown: 1.4, aggroRange: 9, nightOnly: false, xp: 14,
    drops: [{ item: 'coin', qty: 1, chance: 0.6 }, { item: 'bone_dust', qty: 1, chance: 0.4 }], color: '#d8d2bf',
    behavior: 'ranged', ranged: { range: 6, speed: 9, keepAway: 4 }, armor: 5,
  },
  bat: {
    kind: 'bat', name: 'Dơi hang', maxHp: 18, speed: 3.8, damage: 4, attackCooldown: 0.7, aggroRange: 9, nightOnly: false, radius: 0.28, xp: 8,
    drops: [{ item: 'coin', qty: 1, chance: 0.3 }], color: '#4a3d5c',
  },
  dungeon_lord: {
    kind: 'dungeon_lord', name: 'Chúa hầm ngục', maxHp: 320, speed: 1.9, damage: 14, attackCooldown: 1.3, aggroRange: 10, nightOnly: false,
    radius: 0.6, dungeonBoss: true, xp: 0, drops: [], color: '#5b2a86', armor: 15,
  },
  // ---------------------------------------------------------------- RPG overhaul 2026-12-18: advanced monsters
  corrupted_wolf: {
    kind: 'corrupted_wolf', name: 'Sói hóa ác', maxHp: 70, speed: 3.4, damage: 11, attackCooldown: 0.8, aggroRange: 9, nightOnly: false, xp: 28,
    drops: [{ item: 'raw_meat', qty: 2 }, { item: 'wolf_pelt', qty: 1, chance: 0.6 }, { item: 'coin', qty: 2 }], color: '#5a2d4a',
    behavior: 'melee', onHit: { id: 'bleed', chance: 0.35, dur: 4, power: 0.25 }, biomes: ['forest', 'wild'], minDay: 3,
  },
  shadow_stalker: {
    kind: 'shadow_stalker', name: 'Kẻ rình bóng tối', maxHp: 80, speed: 3.0, damage: 16, attackCooldown: 1.1, aggroRange: 10, nightOnly: true, xp: 35,
    drops: [{ item: 'shadow_essence', qty: 1, chance: 0.6 }, { item: 'coin', qty: 3 }], color: '#2b2540',
    behavior: 'ambush', ambushRange: 4.5, leap: 4, biomes: ['meadow', 'wild'], minDay: 2,
  },
  poison_crawler: {
    kind: 'poison_crawler', name: 'Bọ độc', maxHp: 60, speed: 2.2, damage: 7, attackCooldown: 1.2, aggroRange: 8, nightOnly: false, xp: 24,
    radius: 0.4, drops: [{ item: 'venom_sac', qty: 1, chance: 0.7 }, { item: 'fiber', qty: 2 }], color: '#6a9a2a',
    behavior: 'melee', onHit: { id: 'poison', chance: 0.5, dur: 5, power: 0.3 },
    slam: { every: 6, range: 6, r: 1.6, warn: 1.1, mult: 1.2, status: 'poison', statusDur: 5 }, biomes: ['forest', 'meadow'], minDay: 2,
  },
  necromancer: {
    kind: 'necromancer', name: 'Pháp sư xác sống', maxHp: 110, speed: 2.0, damage: 12, attackCooldown: 1.8, aggroRange: 11, nightOnly: false, xp: 55,
    drops: [{ item: 'bone_dust', qty: 2 }, { item: 'shadow_essence', qty: 1, chance: 0.3 }, { item: 'coin', qty: 5 }], color: '#3d2a5c',
    behavior: 'caster', ranged: { range: 7, speed: 7, keepAway: 5.5 }, summon: { kind: 'skeleton', n: 2, every: 12, max: 4 },
    biomes: ['wild'], minDay: 5,
  },
  rock_golem: {
    kind: 'rock_golem', name: 'Người đá', maxHp: 220, speed: 1.4, damage: 20, attackCooldown: 1.8, aggroRange: 7, nightOnly: false, xp: 60,
    radius: 0.55, buildingMult: 2, armor: 40, drops: [{ item: 'stone', qty: 8 }, { item: 'golem_core', qty: 1, chance: 0.6 }, { item: 'coin', qty: 4 }],
    color: '#7d7468', behavior: 'brute', slam: { every: 5, range: 2.2, r: 2.2, warn: 1, mult: 1.5 }, biomes: ['rocky'], minDay: 2,
  },
  // Survival 2026-12-18: hunting (renewable meat, hides, bones).
  deer: {
    kind: 'deer', name: 'Nai', maxHp: 30, speed: 3.4, damage: 0, attackCooldown: 2, aggroRange: 6, nightOnly: false, xp: 6,
    drops: [{ item: 'raw_meat', qty: 3 }, { item: 'hide', qty: 2 }, { item: 'bone', qty: 1, chance: 0.6 }], color: '#a8743c', behavior: 'passive',
    biomes: ['forest', 'meadow', 'wild'],
  },
  // Atlas 2026-12-18: lair objective targets (atlas.ts). HP × lairPower(danger) × day scaling like other lair monsters.
  lair_core: {
    kind: 'lair_core', name: 'Lõi ổ', maxHp: 500, speed: 0, damage: 0, attackCooldown: 99, aggroRange: 8, nightOnly: false, xp: 80, radius: 0.7,
    drops: [], color: '#8a2a4a', behavior: 'static', armor: 20, summon: { kind: 'zombie', n: 2, every: 12, max: 6 },
  },
  lair_egg: {
    kind: 'lair_egg', name: 'Trứng quái', maxHp: 140, speed: 0, damage: 0, attackCooldown: 99, aggroRange: 6, nightOnly: false, xp: 20, radius: 0.45,
    drops: [], color: '#b8a86a', behavior: 'static', summon: { kind: 'wolf', n: 1, every: 25, max: 2 },
  },
  lair_totem: {
    kind: 'lair_totem', name: 'Cột tà thuật', maxHp: 260, speed: 0, damage: 0, attackCooldown: 99, aggroRange: 0, nightOnly: false, xp: 30, radius: 0.5,
    drops: [], color: '#5a3a8a', behavior: 'static', armor: 30,
  },
  // Rework phase 6 (bestiary.ts): zone fauna, zone bosses, world boss, treasure goblin, trial wraith (bestiaryMonsters.ts).
  ...BESTIARY_MONSTERS,
};
/** Each living lair_totem in a lair: the lair's other monsters take this much less damage (stacks, at most 3 totems). */
export const LAIR_TOTEM_SHIELD = 0.2;

/** Passive animals (deer) alive at once per online player in the open world. */
export const PASSIVE_ANIMALS_PER_PLAYER = 2;

/**
 * Monster tiers (RPG overhaul 2026-12-18). A normal monster may spawn as elite or champion (server rollTier):
 * multiplied stats, `mods` random modifiers (MONSTER_MODS), more XP, better drops (rarity.ts DROP_RARITY_WEIGHTS), and
 * a glow on clients (MonsterState.tier). Bosses, raiders on days 1–2 and summoned minions are never upgraded.
 */
export const MONSTER_TIERS: Record<MonsterTier, { name: string; hp: number; damage: number; speed: number; mods: number; xp: number; gearChance: number; coins: number; color: string }> = {
  elite: { name: 'Tinh anh', hp: 2.2, damage: 1.35, speed: 1.08, mods: 1, xp: 3, gearChance: 0.2, coins: 4, color: '#4fa3ff' },
  champion: { name: 'Vô địch', hp: 4, damage: 1.7, speed: 1.12, mods: 2, xp: 6, gearChance: 0.6, coins: 12, color: '#ff9a2e' },
};

/** Chance a wild (or dungeon) monster spawns elite / champion on `day` (dungeon: add the floor). */
export function tierChance(day: number, floor = 0): { elite: number; champion: number } {
  const elite = Math.min(0.22, 0.02 + 0.012 * Math.max(0, day - 1) + 0.015 * floor);
  const champion = day >= 4 || floor >= 3 ? Math.min(0.06, 0.005 + 0.004 * Math.max(0, day - 4) + 0.005 * floor) : 0;
  return { elite, champion };
}

export const MONSTER_MODS: Record<MonsterMod, { name: string; icon: string; desc: string }> = {
  swift: { name: 'Nhanh', icon: '💨', desc: 'chạy nhanh hơn 30%' },
  armored: { name: 'Bọc giáp', icon: '🛡️', desc: '+40 giáp' },
  vampiric: { name: 'Hút máu', icon: '🧛', desc: 'hồi máu bằng 30% sát thương gây ra' },
  venomous: { name: 'Có độc', icon: '☠️', desc: 'đòn đánh gây độc' },
  frenzied: { name: 'Điên cuồng', icon: '⚡', desc: 'đánh nhanh hơn 40%' },
  regenerating: { name: 'Tự hồi', icon: '💚', desc: 'hồi 2% máu mỗi giây khi không bị đánh 3 giây' },
};

/** Monster level shown on the name plate (MonsterState.lv): the level of its place (worldLevel.ts), + 2 elite / + 4 champion. */
export function monsterLevel(base: number, tier?: MonsterTier): number {
  return Math.max(1, Math.floor(base)) + (tier === 'elite' ? 2 : tier === 'champion' ? 4 : 0);
}

/**
 * Biome ecology of open-world spawns (RPG overhaul 2026-12-18): which kinds the server may spawn on a tile of each
 * biome (home-site biome, or 'wild' outside every home site), with weights; filtered by MonsterDef.minDay and
 * nightOnly. Night zombies / day wolves keep their old rules on top of this.
 */
export const MONSTER_ECOLOGY: Record<BiomeId | 'wild', { day: Partial<Record<MonsterKind, number>>; night: Partial<Record<MonsterKind, number>> }> = {
  forest: { day: { wolf: 5, corrupted_wolf: 2, poison_crawler: 2 }, night: { zombie: 6, corrupted_wolf: 2, poison_crawler: 2 } },
  rocky: { day: { wolf: 2, rock_golem: 3 }, night: { zombie: 5, brute: 1, rock_golem: 2 } },
  meadow: { day: { wolf: 5, poison_crawler: 2 }, night: { zombie: 6, shadow_stalker: 3 } },
  wild: { day: { wolf: 4, corrupted_wolf: 2, necromancer: 1 }, night: { zombie: 6, shadow_stalker: 2, corrupted_wolf: 1, necromancer: 1, brute: 1 } },
};

// ---------------------------------------------------------------- Buildings (all 1×1 tile)
// v3: players no longer build (BUILD_MENU is empty). The other types stay so v2 saves can be read and migrated.

export interface BuildingDef {
  type: BuildingType;
  name: string;
  icon: string;
  maxHp: number;
  cost: Cost;
  blocksPlayer: boolean;
  blocksMonster: boolean;
  /** Light radius in tiles at night. */
  light?: number;
  /** Damage per second to monsters standing on this tile. */
  damage?: number;
  /** Needs an own (or town) crafting building of this kind and level standing somewhere before it can be placed. */
  needs?: { station: CraftStation; lv: number };
  /** Storage slots (chest). */
  container?: number;
  /** Shoots the nearest monster in range (tower). Damage is scaled by the owner's engineer talent. */
  attack?: { range: number; damage: number; cooldown: number };
  /** At most one per player (core). */
  unique?: boolean;
  color: string;
  // ---- Survival structures (2026-12-18, survival.ts). Placed with C2S place (build rules: build.ts).
  /** Can be placed (C2S place). Cost = `cost`; pickup gives it all back. */
  place?: boolean;
  /** Needs this blueprint learned to place. */
  blueprint?: BlueprintId;
  /**
   * Processing: put `in` items (C2S struct put), each takes `sec` to become `out`; up to `capacity` waiting.
   * fuel: one `item` gives `units` units; each processed unit takes one. Missing fuel = none needed.
   */
  process?: { recipes: { in: ItemId; out: ItemId; sec: number }[]; capacity: number; fuel?: { item: ItemId; units: number }[] };
  /** Rain collector: while it rains, one `out` every `sec` (heavy rain / storm × 2), up to `capacity`. */
  rain?: { out: ItemId; sec: number; capacity: number };
  /** Well: one `out` every `sec`, up to `capacity`. */
  produce?: { out: ItemId; sec: number; capacity: number };
  /** Farm plot (survival.ts CROPS). */
  farm?: boolean;
  /** Only these items may be stored (water barrel). With `container`. */
  accepts?: ItemId[];
  /** Burning fire: warmth and drying within CAMPFIRE_RANGE. */
  fire?: boolean;
  /** Sleep here (C2S struct sleep, bed quality). */
  sleep?: boolean;
  /**
   * Preservation (agent S, fix round 2026-12-18; freshness.ts): food inside ages × spoilMult (missing = 1, like the
   * bag). spoilMultUnpowered: used instead while the building has no power (fridge).
   */
  spoilMult?: number;
  spoilMultUnpowered?: number;
  /**
   * Electricity (electric.ts): produce ⚡/s while running (solar: × solarFactor; fuel: generator, each item runs it
   * `sec` seconds), use ⚡/s, store ⚡·s (battery).
   */
  power?: { produce?: number; use?: number; store?: number; solar?: boolean; fuel?: { item: ItemId; sec: number }[] };
}

const WATERS: ItemId[] = ['water_dirty', 'water_filtered', 'water', 'water_pure', 'empty_bottle'];
/** What a food container (fridge, clay jar, insulated box) takes: everything that can spoil, plus any food or drink (kind 'food'). */
function fridgeItems(): ItemId[] {
  return (Object.keys(ITEMS) as ItemId[]).filter((id) => ITEMS[id].spoilMin || ITEMS[id].kind === 'food');
}

/** The nine crafting buildings (stations.ts): solid, a small light, built at level 1. */
function stationBuildings(): Record<CraftStation, BuildingDef> {
  const out = {} as Record<CraftStation, BuildingDef>;
  for (const type of CRAFT_STATIONS) {
    const d = STATIONS[type];
    out[type] = { type, name: d.name, icon: d.icon, maxHp: d.hp, cost: d.cost as Cost, blocksPlayer: true, blocksMonster: true, light: 3, color: d.color };
  }
  return out;
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  /** The player's home core (build mode 2026-12-18, build.ts): given for free, never damaged, placed or demolished by players. */
  core: { type: 'core', name: 'Nhà', icon: '🏠', maxHp: 1, cost: {}, blocksPlayer: true, blocksMonster: true, light: 5, unique: true, color: '#c8a060' },
  // ---- House furniture (interiors.ts, 2026-12-23): only indoors; blocking follows furnitureBlocks, not the flags here.
  home_chest: { type: 'home_chest', name: 'Kho nhà', icon: '🧰', maxHp: 100, cost: {}, blocksPlayer: true, blocksMonster: true, unique: true, color: '#a0703c' },
  table: { type: 'table', name: 'Bàn gỗ', icon: '🍽️', maxHp: 60, cost: { wood: 10 }, blocksPlayer: true, blocksMonster: true, color: '#9c6b3c' },
  chair: { type: 'chair', name: 'Ghế gỗ', icon: '💺', maxHp: 40, cost: { wood: 5 }, blocksPlayer: true, blocksMonster: true, color: '#9c6b3c' },
  rug: { type: 'rug', name: 'Thảm', icon: '🟥', maxHp: 30, cost: { cloth: 4, fiber: 6 }, blocksPlayer: false, blocksMonster: false, color: '#a04a4a' },
  lamp: { type: 'lamp', name: 'Đèn dầu', icon: '🏮', maxHp: 30, cost: { copper_ingot: 1, cloth: 1, wood: 2 }, blocksPlayer: true, blocksMonster: true, light: 5, color: '#f0c060' },
  shelf: { type: 'shelf', name: 'Kệ gỗ', icon: '🗄️', maxHp: 60, cost: { wood: 12 }, blocksPlayer: true, blocksMonster: true, container: 8, color: '#8a5a2b' },
  bookshelf: { type: 'bookshelf', name: 'Tủ sách', icon: '📚', maxHp: 60, cost: { wood: 18, fiber: 6 }, blocksPlayer: true, blocksMonster: true, color: '#7a4a2a' },
  wardrobe: { type: 'wardrobe', name: 'Tủ quần áo', icon: '👕', maxHp: 80, cost: { wood: 24 }, blocksPlayer: true, blocksMonster: true, container: 16, color: '#7a5230' },
  plant_pot: { type: 'plant_pot', name: 'Chậu cây', icon: '🌿', maxHp: 20, cost: { clay: 3, herb: 1 }, blocksPlayer: true, blocksMonster: true, color: '#4a8a4a' },
  painting: { type: 'painting', name: 'Tranh treo tường', icon: '🖼️', maxHp: 20, cost: { wood: 3, cloth: 2, berries: 4 }, blocksPlayer: false, blocksMonster: false, color: '#c0a060' },
  fireplace: { type: 'fireplace', name: 'Lò sưởi', icon: '🔥', maxHp: 150, cost: { stone: 30, clay: 10 }, blocksPlayer: true, blocksMonster: true, light: 6, fire: true, color: '#8a5a44' },
  weapon_rack: { type: 'weapon_rack', name: 'Giá vũ khí', icon: '⚔️', maxHp: 60, cost: { wood: 14, iron_ingot: 1 }, blocksPlayer: true, blocksMonster: true, container: 6, color: '#6a5a4a' },
  armor_stand: { type: 'armor_stand', name: 'Giá áo giáp', icon: '🛡️', maxHp: 60, cost: { wood: 10, leather: 2 }, blocksPlayer: true, blocksMonster: true, container: 6, color: '#7a6a5a' },
  trophy: { type: 'trophy', name: 'Đầu thú treo tường', icon: '🦌', maxHp: 20, cost: { hide: 4, bone: 6, wood: 4 }, blocksPlayer: false, blocksMonster: false, color: '#8a6a4a' },
  /** Animal pen (outdoors): feed in, eggs out. */
  animal_pen: {
    type: 'animal_pen', name: 'Chuồng gà', icon: '🐔', maxHp: 120, cost: { wood: 30, fiber: 12 }, blocksPlayer: true, blocksMonster: true, color: '#b08850', place: true,
    process: { recipes: [{ in: 'berries', out: 'egg', sec: 40 }, { in: 'carrot', out: 'egg', sec: 30 }, { in: 'potato', out: 'egg', sec: 30 }], capacity: 20 },
  },
  floor_wood: { type: 'floor_wood', name: 'Sàn gỗ', icon: '🟫', maxHp: 50, cost: { wood: 2 }, blocksPlayer: false, blocksMonster: false, color: '#9c7a4f' },
  wall_wood: { type: 'wall_wood', name: 'Tường gỗ', icon: '🧱', maxHp: 200, cost: { wood: 6 }, blocksPlayer: true, blocksMonster: true, color: '#7a5230' },
  door_wood: { type: 'door_wood', name: 'Cửa gỗ', icon: '🚪', maxHp: 150, cost: { wood: 8 }, blocksPlayer: false, blocksMonster: true, color: '#a0703c' },
  wall_stone: { type: 'wall_stone', name: 'Tường đá', icon: '🏯', maxHp: 500, cost: { stone: 8, wood: 2 }, blocksPlayer: true, blocksMonster: true, color: '#6e6e78' },
  chest: { type: 'chest', name: 'Rương', icon: '📦', maxHp: 200, cost: { wood: 20 }, blocksPlayer: true, blocksMonster: true, container: 12, color: '#8a5a2b' },
  campfire: {
    type: 'campfire', name: 'Lửa trại', icon: '🔥', maxHp: 80, cost: { wood: 8, stone: 4 }, blocksPlayer: true, blocksMonster: true, light: 6,
    color: '#e0702a', place: true, fire: true,
    process: {
      recipes: [
        { in: 'raw_meat', out: 'cooked_meat', sec: 8 },
        { in: 'fish_raw', out: 'fish_cooked', sec: 8 },
        { in: 'potato', out: 'baked_potato', sec: 10 },
        { in: 'wood', out: 'charcoal', sec: 12 },
      ],
      capacity: 20,
      fuel: [{ item: 'wood', units: 2 }, { item: 'charcoal', units: 5 }],
    },
  },
  torch: { type: 'torch', name: 'Đuốc', icon: '🕯️', maxHp: 40, cost: { wood: 2, fiber: 1 }, blocksPlayer: false, blocksMonster: false, light: 4, color: '#f0b040' },
  bed: { type: 'bed', name: 'Giường', icon: '🛏️', maxHp: 100, cost: { wood: 12, fiber: 10 }, blocksPlayer: false, blocksMonster: false, color: '#c05050', place: true, sleep: true },
  spikes: { type: 'spikes', name: 'Bẫy gai', icon: '📌', maxHp: 120, cost: { wood: 10, stone: 4 }, blocksPlayer: false, blocksMonster: false, damage: 15, color: '#5a4a3a' },
  tower: {
    type: 'tower', name: 'Tháp canh', icon: '🗼', maxHp: 400, cost: { wood: 40, stone: 30, iron_ore: 6 }, blocksPlayer: true, blocksMonster: true, light: 3,
    attack: { range: 7, damage: 10, cooldown: 1.0 }, color: '#7c6a55', needs: { station: 'carpenter_shop', lv: 1 },
  },
  // ---- Survival structures (2026-12-18). Non-blocking, 1 tile.
  water_filter: {
    type: 'water_filter', name: 'Bộ lọc nước', icon: '🚰', maxHp: 50, cost: { wood: 6, cloth: 2, sand: 4, gravel: 4, charcoal: 2 }, blocksPlayer: false, blocksMonster: false,
    color: '#7a9cb0', place: true, blueprint: 'water_filter',
    process: { recipes: [{ in: 'water_dirty', out: 'water_filtered', sec: 15 }], capacity: 5, fuel: [{ item: 'charcoal', units: 6 }] },
  },
  charcoal_filter: {
    type: 'charcoal_filter', name: 'Bộ lọc than', icon: '🚰', maxHp: 60, cost: { wood: 12, cloth: 4, sand: 10, gravel: 10, charcoal: 6, clay: 4 }, blocksPlayer: false,
    blocksMonster: false, color: '#4f6f86', place: true, blueprint: 'charcoal_filter',
    process: { recipes: [{ in: 'water_dirty', out: 'water_filtered', sec: 6 }], capacity: 20, fuel: [{ item: 'charcoal', units: 20 }] },
  },
  rain_collector: {
    type: 'rain_collector', needs: { station: 'carpenter_shop', lv: 1 }, name: 'Thùng hứng mưa', icon: '☔', maxHp: 50, cost: { wood: 15, cloth: 4, clay: 6 }, blocksPlayer: false, blocksMonster: false,
    color: '#6b8fa8', place: true, blueprint: 'rain_collector', rain: { out: 'water_filtered', sec: 25, capacity: 10 },
  },
  // Preservation tiers (agent S, fix round 2026-12-18; freshness.ts): bag / storage / chest ×1, clay jar ×0.6,
  // insulated box ×0.3, fridge ×0.05 with power (×0.3 without). Electricity: generator, solar panel, battery.
  fridge: {
    type: 'fridge', needs: { station: 'workbench', lv: 2 }, name: 'Tủ lạnh', icon: '❄️', maxHp: 120, cost: { scrap_metal: 12, copper_wire: 6, electronic_parts: 3, stone: 6 }, blocksPlayer: true,
    blocksMonster: true, color: '#dfe7ee', place: true, blueprint: 'fridge', container: 16, accepts: fridgeItems(), spoilMult: 0.05, spoilMultUnpowered: 0.3,
    power: { use: 2 },
  },
  clay_jar: {
    type: 'clay_jar', name: 'Hũ sành', icon: '🏺', maxHp: 40, cost: { clay: 6, wood: 2 }, blocksPlayer: false, blocksMonster: false, color: '#b06a44',
    place: true, container: 8, accepts: fridgeItems(), spoilMult: 0.6,
  },
  insulated_box: {
    type: 'insulated_box', name: 'Thùng đá cách nhiệt', icon: '🧳', maxHp: 60, cost: { wood: 12, fiber: 8, cloth: 4, clay: 4 }, blocksPlayer: false,
    blocksMonster: false, color: '#9ab8c8', place: true, container: 12, accepts: fridgeItems(), spoilMult: 0.3,
  },
  generator: {
    type: 'generator', needs: { station: 'workbench', lv: 2 }, name: 'Máy phát điện', icon: '🎛️', maxHp: 150, cost: { scrap_metal: 15, iron_ore: 10, copper_wire: 6, electronic_parts: 1 }, blocksPlayer: true,
    blocksMonster: true, color: '#7a6a3a', place: true, blueprint: 'generator',
    power: { produce: 4, fuel: [{ item: 'wood', sec: 30 }, { item: 'charcoal', sec: 90 }, { item: 'fuel_can', sec: 600 }] },
  },
  solar_panel: {
    type: 'solar_panel', needs: { station: 'workbench', lv: 2 }, name: 'Tấm pin mặt trời', icon: '☀️', maxHp: 60, cost: { scrap_metal: 8, copper_wire: 4, electronic_parts: 3, sand: 10 }, blocksPlayer: false,
    blocksMonster: false, color: '#2a4a7a', place: true, blueprint: 'solar_panel', power: { produce: 3, solar: true },
  },
  battery: {
    type: 'battery', needs: { station: 'workbench', lv: 2 }, name: 'Ắc quy', icon: '🔋', maxHp: 60, cost: { scrap_metal: 6, copper_wire: 4, electronic_parts: 2 }, blocksPlayer: false, blocksMonster: false,
    color: '#3a7a4a', place: true, power: { store: 600 },
  },
  water_barrel: {
    type: 'water_barrel', needs: { station: 'carpenter_shop', lv: 1 }, name: 'Thùng chứa nước', icon: '🛢️', maxHp: 80, cost: { wood: 20, clay: 4 }, blocksPlayer: false, blocksMonster: false, color: '#7d5a36',
    place: true, blueprint: 'water_barrel', container: 8, accepts: WATERS,
  },
  boiling_pot: {
    type: 'boiling_pot', name: 'Nồi đun nước', icon: '🍲', maxHp: 60, cost: { clay: 8, stone: 10, wood: 6 }, blocksPlayer: false, blocksMonster: false, color: '#8b5a3c',
    place: true, blueprint: 'boiling_pot', fire: true,
    process: { recipes: [{ in: 'water_dirty', out: 'water', sec: 8 }], capacity: 15, fuel: [{ item: 'wood', units: 3 }, { item: 'charcoal', units: 8 }] },
  },
  purifier: {
    type: 'purifier', name: 'Máy lọc tiên tiến', icon: '⚗️', maxHp: 80, cost: { stone: 30, clay: 15, charcoal: 15, sand: 20, gravel: 20, relic: 1 },
    blocksPlayer: false, blocksMonster: false, color: '#5aa0c8', place: true, blueprint: 'purifier',
    process: { recipes: [{ in: 'water_dirty', out: 'water_pure', sec: 5 }], capacity: 30, fuel: [{ item: 'charcoal', units: 30 }] },
  },
  well: {
    type: 'well', name: 'Giếng', icon: '⛲', maxHp: 150, cost: { stone: 60, wood: 20, clay: 10, gravel: 20 }, blocksPlayer: true, blocksMonster: true, color: '#6f7a86',
    place: true, blueprint: 'well', produce: { out: 'water', sec: 40, capacity: 12 },
  },
  food_dryer: {
    type: 'food_dryer', name: 'Giàn phơi', icon: '🎋', maxHp: 50, cost: { wood: 15, fiber: 10 }, blocksPlayer: false, blocksMonster: false, color: '#a8864e',
    place: true, blueprint: 'food_dryer',
    process: {
      recipes: [
        { in: 'raw_meat', out: 'dried_meat', sec: 60 },
        { in: 'fish_raw', out: 'smoked_fish', sec: 60 },
      ],
      capacity: 20,
    },
  },
  farm_plot: {
    type: 'farm_plot', name: 'Luống đất', icon: '🟫', maxHp: 40, cost: { wood: 4, fiber: 4 }, blocksPlayer: false, blocksMonster: false, color: '#6b4a2b',
    place: true, blueprint: 'farm_plot', farm: true,
  },
  compost_bin: {
    type: 'compost_bin', name: 'Thùng ủ phân', icon: '🗑️', maxHp: 40, cost: { wood: 12 }, blocksPlayer: false, blocksMonster: false, color: '#5d4a32', place: true,
    blueprint: 'compost_bin',
    process: {
      recipes: [
        { in: 'spoiled_food', out: 'fertilizer', sec: 30 },
        { in: 'bone', out: 'fertilizer', sec: 30 },
        { in: 'bone_dust', out: 'fertilizer', sec: 20 },
      ],
      capacity: 30,
    },
  },
  ...stationBuildings(),
};

// BUILD_MENU moved to build.ts (build mode 2026-12-18).

/** Fraction of cost refunded on demolish (rounded down per item). Cores refund their placement cost only. */
export const DEMOLISH_REFUND = 0.5;

// ---------------------------------------------------------------- Recipes (instant craft)

export interface RecipeDef extends MadeAt {
  id: string;
  out: ItemId;
  qty: number;
  cost: Cost;
  /** Character level needed. */
  level?: number;
  /** Survival 2026-12-18: needs this blueprint learned (SelfState.blueprints). */
  blueprint?: BlueprintId;
  /** Survival 2026-12-18: given back after crafting (the bottle of a water ingredient). */
  returns?: Cost;
}

/**
 * Instant recipes, by building (stations.ts; crafting.ts puts them together with equipment, refining and scrolls).
 * Timed cooking, boiling, charcoal and drying stay in structures (BuildingDef.process).
 */
export const RECIPES: RecipeDef[] = [
  // Workbench
  { id: 'stone_axe', out: 'stone_axe', qty: 1, cost: { wood: 6, stone: 4 }, station: 'workbench', lv: 1 },
  { id: 'stone_pickaxe', out: 'stone_pickaxe', qty: 1, cost: { wood: 6, stone: 6 }, station: 'workbench', lv: 1 },
  { id: 'bandage', out: 'bandage', qty: 1, cost: { fiber: 6 }, station: 'workbench', lv: 1 },
  { id: 'bouquet', out: 'bouquet', qty: 1, cost: { herb: 5, fiber: 3, cloth: 1 }, station: 'workbench', lv: 1 },
  { id: 'cloth', out: 'cloth', qty: 1, cost: { fiber: 3 }, station: 'workbench', lv: 1 },
  { id: 'cloth_silk', out: 'cloth', qty: 2, cost: { spider_silk: 2 }, station: 'workbench', lv: 1 },
  { id: 'empty_bottle', out: 'empty_bottle', qty: 1, cost: { clay: 2 }, station: 'workbench', lv: 1 },
  { id: 'tent', out: 'tent', qty: 1, cost: { wood: 10, cloth: 8, hide: 2 }, blueprint: 'tent', station: 'workbench', lv: 2 },
  { id: 'electronic_parts', out: 'electronic_parts', qty: 1, cost: { copper_wire: 4, scrap_metal: 3, sand: 4 }, level: 15, station: 'workbench', lv: 3 },
  // Carpenter
  { id: 'arrow', out: 'arrow', qty: 10, cost: { wood: 3, stone: 2, fiber: 2 }, station: 'carpenter_shop', lv: 1, bench: true },
  { id: 'arrow_bundle', out: 'arrow', qty: 40, cost: { wood: 6, copper_ingot: 1, fiber: 4 }, station: 'carpenter_shop', lv: 2 },
  { id: 'fishing_rod', out: 'fishing_rod', qty: 1, cost: { wood: 6, fiber: 8 }, blueprint: 'fishing_rod', station: 'carpenter_shop', lv: 1, bench: true },
  { id: 'boat', out: 'boat', qty: 1, cost: { wood: 60, fiber: 20, iron_ingot: 5, scrap_metal: 6 }, blueprint: 'boat', level: 8, station: 'carpenter_shop', lv: 3 },
  // Blacksmith
  { id: 'copper_wire', out: 'copper_wire', qty: 2, cost: { copper_ore: 1, charcoal: 1 }, station: 'forge', lv: 1 },
  { id: 'iron_axe', out: 'iron_axe', qty: 1, cost: { wood: 10, iron_ingot: 6, copper_ingot: 2 }, level: 8, station: 'forge', lv: 3 },
  { id: 'iron_pickaxe', out: 'iron_pickaxe', qty: 1, cost: { wood: 10, iron_ingot: 7, copper_ingot: 2 }, level: 8, station: 'forge', lv: 3 },
  // Tailor
  { id: 'warm_cloak', out: 'warm_cloak', qty: 1, cost: { hide: 3, cloth: 4 }, blueprint: 'warm_cloak', station: 'tailor_shop', lv: 1, bench: true },
  { id: 'raincoat', out: 'raincoat', qty: 1, cost: { cloth: 6, hide: 2, charcoal: 2 }, blueprint: 'raincoat', station: 'tailor_shop', lv: 1 },
  { id: 'diving_suit', out: 'diving_suit', qty: 1, cost: { leather: 8, slime_gel: 6, hard_plate: 2, pearl: 4 }, level: 48, station: 'tailor_shop', lv: 5 },
  { id: 'winter_coat', out: 'winter_coat', qty: 1, cost: { hide: 8, cloth: 6, wolf_pelt: 2 }, blueprint: 'winter_coat', station: 'tailor_shop', lv: 3 },
  // Alchemist
  { id: 'herbal_medicine', out: 'herbal_medicine', qty: 1, cost: { herb: 3, water_filtered: 1 }, returns: { empty_bottle: 1 }, blueprint: 'herbal_medicine', station: 'alchemy_lab', lv: 1 },
  { id: 'antidote', out: 'antidote', qty: 1, cost: { venom_sac: 1, berries: 3 }, station: 'alchemy_lab', lv: 1 },
  { id: 'antidote_gel', out: 'antidote', qty: 2, cost: { slime_gel: 2, herb: 1 }, station: 'alchemy_lab', lv: 1 },
  { id: 'antiseptic', out: 'antiseptic', qty: 1, cost: { herb: 2, charcoal: 1, water: 1 }, returns: { empty_bottle: 1 }, blueprint: 'antiseptic', station: 'alchemy_lab', lv: 1 },
  { id: 'medicine', out: 'medicine', qty: 1, cost: { herb: 4, antiseptic: 1, water_pure: 1 }, returns: { empty_bottle: 1 }, blueprint: 'advanced_medicine', station: 'alchemy_lab', lv: 2 },
  { id: 'potion_health', out: 'potion_health', qty: 1, cost: { herb: 5, berries: 4, water: 1 }, level: 8, station: 'alchemy_lab', lv: 2 },
  { id: 'potion_health_troll', out: 'potion_health', qty: 2, cost: { troll_blood: 1, herb: 2, water: 1 }, level: 8, station: 'alchemy_lab', lv: 2 },
  { id: 'potion_stamina', out: 'potion_stamina', qty: 1, cost: { herb: 2, mushroom: 4, water: 1 }, level: 8, station: 'alchemy_lab', lv: 2 },
  { id: 'medkit', out: 'medkit', qty: 1, cost: { bandage: 2, medicine: 1, antiseptic: 1, cloth: 2 }, blueprint: 'advanced_medicine', station: 'alchemy_lab', lv: 3 },
  { id: 'potion_rage', out: 'potion_rage', qty: 1, cost: { herb: 3, venom_sac: 1, bone_dust: 2, water: 1 }, level: 18, station: 'alchemy_lab', lv: 3 },
  { id: 'potion_guard', out: 'potion_guard', qty: 1, cost: { herb: 3, golem_core: 1, clay: 3, water: 1 }, level: 18, station: 'alchemy_lab', lv: 3 },
  { id: 'potion_focus', out: 'potion_focus', qty: 1, cost: { herb: 4, shadow_essence: 1, mana_crystal: 1, water: 1 }, level: 32, station: 'alchemy_lab', lv: 4 },
  { id: 'elixir_life', out: 'elixir_life', qty: 1, cost: { herb: 10, mana_crystal: 2, golem_core: 1, relic: 1, water_pure: 1 }, level: 50, station: 'alchemy_lab', lv: 5 },
  // Hazard wards (rework phase 5, zones.ts): zone material + herbs + clean water; station level and character level by zone.
  { id: 'ward_bog', out: 'ward_bog', qty: 2, cost: { bog_resin: 2, herb: 2, water: 1 }, returns: { empty_bottle: 1 }, level: 25, station: 'alchemy_lab', lv: 2 },
  { id: 'ward_frost', out: 'ward_frost', qty: 2, cost: { frost_shard: 2, herb: 2, charcoal: 1, water: 1 }, returns: { empty_bottle: 1 }, level: 35, station: 'alchemy_lab', lv: 3 },
  { id: 'ward_sun', out: 'ward_sun', qty: 2, cost: { sunstone: 2, herb: 2, water: 1 }, returns: { empty_bottle: 1 }, level: 40, station: 'alchemy_lab', lv: 3 },
  { id: 'ward_ember', out: 'ward_ember', qty: 2, cost: { obsidian: 2, herb: 3, water: 1 }, returns: { empty_bottle: 1 }, level: 60, station: 'alchemy_lab', lv: 4 },
  { id: 'ward_light', out: 'ward_light', qty: 2, cost: { void_shard: 2, herb: 3, water: 1 }, returns: { empty_bottle: 1 }, level: 70, station: 'alchemy_lab', lv: 4 },
  { id: 'ward_air', out: 'ward_air', qty: 2, cost: { starshard: 2, herb: 3, water_pure: 1 }, returns: { empty_bottle: 1 }, level: 85, station: 'alchemy_lab', lv: 5 },
  // The first alchemy recipe of a ward uses the material a player can reach BEFORE the zone that needs it (coast pearls for the sea).
  { id: 'ward_tide', out: 'ward_tide', qty: 2, cost: { pearl: 2, herb: 3, water: 1 }, returns: { empty_bottle: 1 }, level: 50, station: 'alchemy_lab', lv: 4 },
  { id: 'ward_tide_silk', out: 'ward_tide', qty: 3, cost: { sea_silk: 2, herb: 3, water: 1 }, returns: { empty_bottle: 1 }, level: 50, station: 'alchemy_lab', lv: 4 },
  { id: 'ward_grace', out: 'ward_grace', qty: 2, cost: { ambrosia: 2, herb: 3, water_pure: 1 }, returns: { empty_bottle: 1 }, level: 88, station: 'alchemy_lab', lv: 5 },
  // The dragon peaks have thin air at level 62, long before the islands' starshards.
  { id: 'ward_air_dragon', out: 'ward_air', qty: 2, cost: { dragon_ore: 2, herb: 3, water_pure: 1 }, returns: { empty_bottle: 1 }, level: 62, station: 'alchemy_lab', lv: 5 },
  // Cook
  { id: 'meat_skewer', out: 'meat_skewer', qty: 1, cost: { cooked_meat: 1, mushroom: 1, berries: 2 }, station: 'cook_station', lv: 1 },
  { id: 'omelet', out: 'omelet', qty: 1, cost: { egg: 2, mushroom: 1 }, station: 'cook_station', lv: 1 },
  { id: 'berry_juice', out: 'berry_juice', qty: 1, cost: { berries: 6, water_filtered: 1 }, station: 'cook_station', lv: 1 },
  { id: 'vegetable_soup', out: 'vegetable_soup', qty: 1, cost: { carrot: 2, mushroom: 1, water: 1 }, returns: { empty_bottle: 1 }, blueprint: 'hearty_meals', station: 'cook_station', lv: 2 },
  { id: 'fish_stew', out: 'fish_stew', qty: 1, cost: { fish_cooked: 1, carrot: 1, potato: 1, water: 1 }, returns: { empty_bottle: 1 }, blueprint: 'hearty_meals', station: 'cook_station', lv: 2 },
  { id: 'herb_tea', out: 'herb_tea', qty: 1, cost: { herb: 2, water: 1 }, station: 'cook_station', lv: 2 },
  { id: 'hunter_stew', out: 'hunter_stew', qty: 1, cost: { cooked_meat: 2, potato: 1, carrot: 1, mushroom: 1, water: 1 }, returns: { empty_bottle: 1 }, level: 15, station: 'cook_station', lv: 3 },
  { id: 'spicy_wrap', out: 'spicy_wrap', qty: 1, cost: { cooked_meat: 2, carrot: 2, venom_sac: 1 }, level: 28, station: 'cook_station', lv: 4 },
  { id: 'feast', out: 'feast', qty: 1, cost: { cooked_meat: 3, fish_cooked: 2, potato: 2, carrot: 2, mushroom: 2, water: 2 }, returns: { empty_bottle: 2 }, level: 45, station: 'cook_station', lv: 5 },
  // Enchanter
  { id: 'promise_ring', out: 'promise_ring', qty: 1, cost: { copper_ingot: 4, relic: 1, coin: 200 }, station: 'jewel_bench', lv: 1 },
  { id: 'reforge_stone', out: 'reforge_stone', qty: 1, cost: { golem_core: 1, shadow_essence: 1, bone_dust: 2, coin: 20 }, station: 'enchant_table', lv: 1 },
  { id: 'reforge_drake', out: 'reforge_stone', qty: 1, cost: { drake_scale: 2, bone_dust: 2, coin: 20 }, station: 'enchant_table', lv: 1 },
  { id: 'shadow_ectoplasm', out: 'shadow_essence', qty: 1, cost: { ectoplasm: 3 }, station: 'enchant_table', lv: 1 },
  // Evolution scrolls (classes, rework phase 3): written at the summoning altar.
  { id: 'evo_2', out: 'evo_2', qty: 1, station: 'summon_altar', lv: 1, level: 12, cost: { skill_fragment: 12, coin: 200, bone_dust: 3 } },
  { id: 'evo_3', out: 'evo_3', qty: 1, station: 'summon_altar', lv: 3, level: 26, cost: { skill_fragment: 40, coin: 800, shadow_essence: 3, relic: 1 } },
  { id: 'evo_4', out: 'evo_4', qty: 1, station: 'summon_altar', lv: 5, level: 46, cost: { skill_fragment: 90, coin: 2500, golem_core: 4, relic: 3 } },
  // Specialties of the civilizations (folk.ts), each behind its faction's blueprint.
  ...FOLK_RECIPES,
];

// ---------------------------------------------------------------- Story (kịch bản sinh tồn)
// One goal at a time, in order (SelfState.goal is the index of the current one; STORY.length = all done).
// Completing a goal pays its reward and moves to the next.

export type StoryCheck =
  /** Have qty of item in the inventory. Progress = count held. */
  | { kind: 'have'; item: ItemId; qty: number }
  /**
   * Craft the item once, or own one (bag or house storage) when checked. An equipment weapon stands for its kind: any
   * ranged weapon (bow, crossbow, magic) counts for a ranged one, any tier.
   */
  | { kind: 'craft'; item: ItemId }
  /** Repair one of your buildings once (C2S buildRepair; build mode 2026-12-18). */
  | { kind: 'repair' }
  /** Kill qty monsters (any kind) after the goal starts. Progress = kills so far. */
  | { kind: 'kill'; qty: number }
  /** Open a hidden treasure chest. */
  | { kind: 'treasure' }
  /** Complete a trade after the goal starts: buy a market listing, have your listing bought, or finish a direct trade. */
  | { kind: 'trade' }
  /** Be in the world and alive at a dawn. */
  | { kind: 'night' }
  /** Be in the world and alive at the dawn after a Blood Moon. */
  | { kind: 'bloodMoon' }
  /** Have awakened (a class chosen at AWAKEN_LEVEL, C2S awaken); already awakened counts at once. */
  | { kind: 'awaken' }
  /**
   * Own at least `qty` (default 1) placed buildings of this type (counts when checked, so ones built earlier count).
   * Survival structures and build-mode buildings alike.
   */
  | { kind: 'place'; building: BuildingType; qty?: number }
  /** Sleep once (C2S sleep, until rested or woken after at least 5 s). */
  | { kind: 'sleep' }
  /** Harvest a farm plot once. */
  | { kind: 'harvest' }
  /** Earn a loot share from the world boss. */
  | { kind: 'boss' }
  /** Atlas 2026-12-18: be eligible for the reward of a cleared lair (any lair, before or after the goal started). */
  | { kind: 'lair' }
  /** Atlas 2026-12-18: discover this many locations (known, own; the start-known ones do not count). */
  | { kind: 'explore'; qty: number }
  /** Level-100 round 2026-12-21: have an equipment piece of at least this tier (bag, worn or house storage; crafted, bought or found). */
  | { kind: 'equip'; tier: number }
  /** Repair a worn-down weapon, tool or armor piece once (at a station or by a smith NPC). */
  | { kind: 'mend' }
  /** Get the reward of a defended settlement raid (settlementRaids.ts). */
  | { kind: 'defend' }
  /** Reach this character level. */
  | { kind: 'level'; level: number }
  /** Rework phase 5: stand in this zone (through its gate). Always met on a map without zones. */
  | { kind: 'zone'; zone: ZoneId }
  /** Interiors 2026-12-23: stand inside your own house. */
  | { kind: 'enterHouse' }
  /** Have your house at this level. Progress = its level. */
  | { kind: 'houseLevel'; level: number };

export interface StoryGoal {
  id: string;
  title: string;
  /** One-line hint shown under the title. */
  hint: string;
  check: StoryCheck;
  /** Items and blueprints (learned at once) on top of XP and coins (survival 2026-12-18). */
  reward: { xp: number; coin?: number; items?: Cost; blueprints?: BlueprintId[] };
  /** Story chapter (survival.ts CHAPTERS). Missing = 1. */
  chapter?: number;
  /** Journal page shown when the goal starts (Nhật ký, key N). */
  journal?: string;
}

export const STORY: StoryGoal[] = [
  { id: 'wood', title: 'Nhặt củi', hint: 'Đứng cạnh cây, giữ [[interact]] để chặt lấy 15 gỗ. Có Rìu đá 🪓 trong túi là đủ, không cần cầm', check: { kind: 'have', item: 'wood', qty: 15 }, reward: { xp: 10 } },
  // Was "Rìu đá: craft a stone axe" until 2026-12-17, when every character got a free axe and pickaxe (STARTER_TOOLS).
  { id: 'stone', title: 'Đập đá', hint: 'Đứng cạnh tảng đá, giữ [[interact]] để đập lấy 10 đá (cần Cuốc đá ⛏️ trong túi)', check: { kind: 'have', item: 'stone', qty: 10 }, reward: { xp: 15 } },
  { id: 'enterhouse', title: 'Vào nhà', hint: 'Đứng trước cửa nhà mình, bấm [[interact]] để vào. Bên trong có giường và Kho nhà 🧰', check: { kind: 'enterHouse' }, reward: { xp: 10 },
    journal: 'Căn nhà cũ kỹ nhưng còn mái và còn cửa. Chừng nào nhà còn vững, quái chỉ đập cửa bên ngoài.' },
  // Early since rework phase 2: everything is crafted at a building, cloth for the water filter too.
  { id: 'workbench', title: 'Bàn chế tạo', hint: 'Vào nhà, bấm [[build]], đặt Bàn chế tạo trong nhà (15 gỗ, 5 đá), rồi bấm [[interact]] vào nó: mọi món đồ đều làm ở công trình', check: { kind: 'place', building: 'workbench' }, reward: { xp: 20 } },
  // Survival 2026-12-18, chapter 1 "Những ngày đầu": fire, charcoal, the water filter, clean water.
  {
    id: 'campfire', title: 'Lửa trại', hint: 'Ra ngoài trời, mở bảng Xây dựng ([[build]]), đặt Lửa trại gần nhà (8 gỗ, 4 đá)',
    check: { kind: 'place', building: 'campfire' }, reward: { xp: 15 },
    journal: 'Lửa giữ ấm, nấu chín thịt cá và đốt gỗ thành than. Than là thứ quan trọng nhất cho bộ lọc nước.',
  },
  {
    id: 'charcoal', title: 'Than củi', hint: 'Bấm E vào lửa trại, cho gỗ vào đốt: mỗi khúc gỗ thành 1 than (cần thêm gỗ làm chất đốt)',
    check: { kind: 'have', item: 'charcoal', qty: 2 }, reward: { xp: 15 },
  },
  {
    id: 'filter', title: 'Bộ lọc nước', hint: 'Đặt Bộ lọc nước (6 gỗ, 2 vải, 4 cát, 4 sỏi, 2 than). Vải dệt từ sợi ở Bàn chế tạo, cát ở bãi cát ven hồ, sỏi rơi ra khi đập đá',
    check: { kind: 'place', building: 'water_filter' }, reward: { xp: 30 },
    journal: 'Cát và sỏi giữ cặn bẩn, than hút độc. Nước hồ qua lọc thì uống được, dù chưa sạch bằng nước đun sôi.',
  },
  {
    id: 'cleanwater', title: 'Nước sạch', hint: 'Đứng sát hồ, cầm Bình rỗng bấm [[interact]] để múc nước, rồi cho vào bộ lọc ([[interact]]). Có than làm vật lọc',
    check: { kind: 'have', item: 'water_filtered', qty: 2 }, reward: { xp: 30, blueprints: ['farm_plot'], items: { carrot_seed: 3 } },
    journal: 'Có nước sạch rồi. Tôi tìm được vài hạt cà rốt trong lều: trồng chúng, đừng chỉ trông vào hái lượm.',
  },
  // Build mode 2026-12-18: walls and a door replace the house upgrade (house2).
  { id: 'walls', title: 'Dựng tường', hint: 'Bảng Xây dựng ([[build]]): dựng 8 Tường gỗ quanh nhà trước khi trời tối', check: { kind: 'place', building: 'wall_wood', qty: 8 }, reward: { xp: 30, coin: 10 } },
  { id: 'door', title: 'Cửa gỗ', hint: 'Đặt một Cửa gỗ vào tường: người đi qua được, quái thì không', check: { kind: 'place', building: 'door_wood' }, reward: { xp: 20 } },
  { id: 'bow', title: 'Cung tên', hint: 'Bấm E vào Bàn chế tạo: làm Cung Thô sơ (hoặc vũ khí phép), rồi làm Mũi tên. Bắn quái từ sau tường', check: { kind: 'craft', item: 'eq_bow_t1' }, reward: { xp: 20 } },
  { id: 'night1', title: 'Đêm đầu tiên', hint: 'Quái sẽ đến phá tường và đập nhà. Bắn cung 🏹, sửa ([[repair]]) tới sáng. Nhà yếu dưới 40% máu thì quái vào được nếu bạn ở trong', check: { kind: 'night' }, reward: { xp: 40, coin: 10, blueprints: ['fishing_rod'] },
    journal: 'Đêm đầu tiên đã qua. Tôi để lại bản vẽ cần câu: hồ còn nhiều cá, và cá thì không bao giờ hết.' },
  // Awakening round 2026-12-18: a Survivor awakens into a basic class at AWAKEN_LEVEL (was the class scroll goal "path").
  { id: 'awaken', title: 'Thức tỉnh', hint: `Lên cấp ${AWAKEN_LEVEL}, mở bảng Nhân vật ([[character]]) và Thức tỉnh: chọn lớp, quay vòng quay để biết bậc lớp của bạn`, check: { kind: 'awaken' }, reward: { xp: 20 } },
  { id: 'house2', title: 'Nhà rộng hơn', hint: 'Đứng ở cửa hoặc trong nhà, mở bảng Nhà và nâng lên cấp 2: phòng rộng hơn, đặt được Lò rèn và Xưởng mộc', check: { kind: 'houseLevel', level: 2 }, reward: { xp: 40, coin: 10 } },
  {
    id: 'fish', title: 'Câu cá', hint: 'Làm Cần câu ở Bàn chế tạo hoặc Xưởng mộc, cầm nó đứng sát hồ bấm [[interact]] và đứng yên chờ cá cắn câu',
    check: { kind: 'have', item: 'fish_raw', qty: 1 }, reward: { xp: 25, blueprints: ['food_dryer'] },
  },
  {
    id: 'sleep', title: 'Giấc ngủ', hint: 'Mệt thì thể lực hồi chậm. Vào nhà, bấm [[interact]] vào Giường và ngủ',
    check: { kind: 'sleep' }, reward: { xp: 20, blueprints: ['warm_cloak'] },
    journal: 'Đêm ở đây lạnh hơn tôi tưởng, nhất là khi mưa. Một chiếc áo ấm bằng da thú sẽ cứu mạng bạn.',
  },
  {
    id: 'harvest', title: 'Vụ mùa đầu', hint: 'Gieo hạt vào Luống đất, tưới nước (bình nước) và chờ lớn rồi thu hoạch',
    check: { kind: 'harvest' }, reward: { xp: 40, coin: 15, blueprints: ['herbal_medicine'] },
    journal: 'Rau tự trồng thì ăn mãi không hết. Thảo dược mọc ở rìa rừng: đem về sắc thuốc chữa đau bụng.',
  },
  { id: 'repair', title: 'Sửa tường', hint: 'Quái đã đánh hỏng tường: đứng gần, bấm [[repair]] để sửa', check: { kind: 'repair' }, reward: { xp: 15 } },
  { id: 'kill5', title: 'Thợ săn', hint: 'Hạ 5 con quái', check: { kind: 'kill', qty: 5 }, reward: { xp: 30, coin: 10 } },
  { id: 'trade', title: 'Trao đổi', hint: 'Vùng của bạn thiếu thứ gì? Giao dịch với người khác (phím [[players]]) hoặc mua bán một đơn ở Chợ (phím [[market]])', check: { kind: 'trade' }, reward: { xp: 30, coin: 10 } },
  { id: 'stonewall', title: 'Tường đá', hint: 'Tường đá bền gấp đôi tường gỗ: dựng 6 Tường đá', check: { kind: 'place', building: 'wall_stone', qty: 6 }, reward: { xp: 50, coin: 15 } },
  { id: 'night2', title: 'Đêm thứ hai', hint: 'Đêm nay 2 con quái kéo đến. Hạ chúng trước khi tường vỡ', check: { kind: 'night' }, reward: { xp: 60, coin: 15 } },
  { id: 'treasure', title: 'Kho báu', hint: 'Rương báu giấu khắp bản đồ, chỉ thấy khi đến gần. Tìm và mở một cái', check: { kind: 'treasure' }, reward: { xp: 40, coin: 15 } },
  // Equipment and level 100 (2026-12-21): the first forge.
  {
    id: 'forge', title: 'Lò rèn đầu tiên', hint: 'Đặt Lò rèn trong nhà (nhà cấp 2) rồi bấm [[interact]]: nấu quặng thành thỏi, nâng cấp lò để rèn đồ đồng, đồ sắt',
    check: { kind: 'place', building: 'forge' }, reward: { xp: 60, coin: 20, items: { copper_ore: 6, charcoal: 4 } },
    journal: 'Tiếng búa đầu tiên vang lên giữa làng chết. Thợ rèn giỏi lên theo từng món đồ, không theo số quái đã hạ.',
  },
  // Atlas 2026-12-18: explore the big world, then clear a lair (it becomes a dungeon for good).
  {
    id: 'explore', title: 'Thám hiểm', hint: 'Mở bản đồ ([[map]]), đi khám phá 3 địa điểm mới: làng, trại, hang… Có thể gặp người sống sót',
    check: { kind: 'explore', qty: 3 }, reward: { xp: 60, coin: 20, items: { old_map: 1 } },
    journal: 'Thế giới ngoài kia rộng hơn tôi nghĩ. Có người còn sống ở các làng và trại: họ biết những chỗ tôi chưa biết.',
  },
  {
    id: 'lair', title: 'Dọn ổ quái', hint: 'Vào một ổ quái (E ở cửa), phá mục tiêu và hạ Chúa ổ. Ổ đã dọn mở ra hầm ngục vĩnh viễn',
    check: { kind: 'lair' }, reward: { xp: 150, coin: 40 },
    journal: 'Ổ quái không tự biến mất. Phải xuống tận nơi phá nó, và dưới mỗi ổ hình như còn một thứ gì đó sâu hơn.',
  },
  { id: 'blood', title: 'Đêm trăng máu', hint: 'Đêm thứ 3 quái kéo đến 3 đợt. Giữ nhà và sống sót', check: { kind: 'bloodMoon' }, reward: { xp: 150, coin: 40 } },
  { id: 'tower', title: 'Tháp canh', hint: 'Đặt Xưởng mộc trong nhà, rồi dựng một Tháp canh ngoài trời (cần quặng sắt từ núi): tháp tự bắn quái', check: { kind: 'place', building: 'tower' }, reward: { xp: 120, coin: 50 } },
  {
    id: 'iron', title: 'Đồ sắt', hint: 'Có một món đồ Sắt trở lên (cần nhân vật cấp 10 để dùng): rèn với bản vẽ, nhờ thợ rèn NPC, trao đổi hoặc nhặt được',
    check: { kind: 'equip', tier: 3 }, reward: { xp: 150, coin: 50 },
  },
  { id: 'mend', title: 'Giữ lưỡi bén', hint: 'Đồ dùng nhiều sẽ mòn. Sửa một món ở công trình làm ra nó hoặc chỗ thợ rèn NPC', check: { kind: 'mend' }, reward: { xp: 60, coin: 20 } },
  {
    id: 'defend', title: 'Người bảo vệ', hint: 'Ban đêm có khu dân cư bị tấn công. Ở lại làng hoặc thị trấn, cùng lính gác đẩy lùi một đợt quái',
    check: { kind: 'defend' }, reward: { xp: 200, coin: 60 },
    journal: 'Họ nhớ mặt người đã đứng cạnh họ trong đêm. Đến lúc cần, họ cũng sẽ đứng cạnh bạn.',
  },
  { id: 'level20', title: 'Kẻ dày dạn', hint: 'Đạt cấp 20: quái ở vùng xa, trên núi và trong thành phố mạnh hơn, cho nhiều kinh nghiệm hơn', check: { kind: 'level', level: 20 }, reward: { xp: 300, coin: 100 } },
  {
    id: 'gate', title: 'Vượt cổng', hint: 'Đi tới một ⛩️ Cổng vùng ở rìa Rừng khởi đầu (bản đồ M) và bước sang Rừng Xanh Thẳm (cần cấp 10)',
    check: { kind: 'zone', zone: 'greenwood' }, reward: { xp: 400, coin: 120 },
    journal: 'Bên kia cổng đá, cây cao gấp mấy lần cây ở nhà. Thế giới không dừng ở khu rừng tôi lớn lên.',
  },
  { id: 'boss', title: 'Hộ vệ cổ đại', hint: 'Boss cấp 50: cùng mọi người hạ nó ở Hang Hộ vệ cổ đại', check: { kind: 'boss' }, reward: { xp: 1500, coin: 300 } },
];

// ---------------------------------------------------------------- Home biomes (v3)
// Every home site sits in a resource region of radius HOME_BIOME_RADIUS. Sites get biomes in turn
// (shuffled), so neighbours differ and players have to trade what their region lacks.

export interface BiomeDef {
  id: BiomeId;
  name: string;
  icon: string;
  /** Short line for the UI: what is plentiful and what is scarce. */
  desc: string;
  /** Main ground terrain of the region (water stays water). */
  terrain: 0 | 2 | 3 | 4; // Terrain.Grass | Sand | Forest | Rocky
  /** Target node density in the region, nodes per 100 land tiles. */
  nodes: Record<NodeKind, number>;
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  forest: { id: 'forest', name: 'Rừng rậm', icon: '🌲', desc: 'Rất nhiều gỗ · ít sợi · gần như không có đá', terrain: 3, nodes: { tree: 12, rock: 0.5, bush: 2, herb: 0, mushroom: 0, clay: 0, sand: 0, iron_vein: 0, copper_vein: 0, ...NO_ZONE_NODES } },
  rocky: { id: 'rocky', name: 'Núi đá', icon: '⛰️', desc: 'Rất nhiều đá · ít gỗ và sợi', terrain: 4, nodes: { tree: 1.5, rock: 9, bush: 1, herb: 0, mushroom: 0, clay: 0, sand: 0, iron_vein: 0, copper_vein: 0, ...NO_ZONE_NODES } },
  meadow: { id: 'meadow', name: 'Đồng cỏ', icon: '🌾', desc: 'Rất nhiều sợi và quả mọng · ít gỗ và đá', terrain: 0, nodes: { tree: 3, rock: 1.5, bush: 10, herb: 0, mushroom: 0, clay: 0, sand: 0, iron_vein: 0, copper_vein: 0, ...NO_ZONE_NODES } },
};

export const BIOME_ORDER: BiomeId[] = ['forest', 'rocky', 'meadow'];

// ---------------------------------------------------------------- Hidden treasure chests (v3)

export interface TreasureLoot {
  item: ItemId;
  min: number;
  max: number;
  /** Chance this entry pays out when picked; missing = 1. */
  chance?: number;
}

export interface TreasureDef {
  tier: TreasureTier;
  name: string;
  icon: string;
  /** Number of random picks from `loot` (an entry may be picked twice; quantities add up). */
  rolls: number;
  loot: TreasureLoot[];
  xp: number;
  /**
   * Atlas 2026-12-18 (atlas.ts): random chests are LOW-grade only. mapgen makes a pool of spots per kind: 'common' in
   * the wild (forest clearings, roadsides); 'supply' at camps, cabins, farms, riverbank shelters; building kinds inside
   * buildings of a matching purpose (PURPOSES[p].caches). `count` = how many exist at once; an opened one comes back
   * after TREASURE_RESPAWN_SEC at a random free spot of its pool. Scroll drops capped at RANDOM_CHEST_MAX_TIER,
   * blueprints tier 1, gear at most RANDOM_CHEST_MAX_RARITY.
   */
  count: number;
  /** Chance of one skill scroll (server, capped tiers) and of one tier-1 blueprint per opening. */
  scrollChance: number;
  blueprintChance: number;
  /** Announce the find in system chat. */
  announce: boolean;
}

export const TREASURES: Record<TreasureTier, TreasureDef> = {
  common: {
    tier: 'common', name: 'Rương gỗ cũ', icon: '🧰', rolls: 2, xp: 10, count: 40, announce: false, scrollChance: 0.03, blueprintChance: 0.08,
    loot: [
      { item: 'wood', min: 10, max: 20 }, { item: 'stone', min: 8, max: 15 }, { item: 'fiber', min: 6, max: 12 },
      { item: 'berries', min: 4, max: 8 }, { item: 'bandage', min: 1, max: 2 }, { item: 'coin', min: 5, max: 12 },
      { item: 'arrow', min: 5, max: 10 },
    ],
  },
  supply: {
    tier: 'supply', name: 'Hộp tiếp tế bỏ lại', icon: '📦', rolls: 3, xp: 15, count: 30, announce: false, scrollChance: 0.05, blueprintChance: 0.1,
    loot: [
      { item: 'water_filtered', min: 1, max: 3 }, { item: 'dried_meat', min: 1, max: 3 }, { item: 'bandage', min: 1, max: 3 }, { item: 'cloth', min: 2, max: 5 },
      { item: 'arrow', min: 8, max: 15 }, { item: 'coin', min: 8, max: 18 }, { item: 'empty_bottle', min: 1, max: 2 }, { item: 'charcoal', min: 2, max: 4 },
    ],
  },
  cache: {
    tier: 'cache', name: 'Kho nhỏ sinh tồn', icon: '🗄️', rolls: 3, xp: 15, count: 30, announce: false, scrollChance: 0.05, blueprintChance: 0.1,
    loot: [
      { item: 'cloth', min: 3, max: 6 }, { item: 'coin', min: 10, max: 20 }, { item: 'water_pure', min: 1, max: 2 }, { item: 'baked_potato', min: 1, max: 3 },
      { item: 'scrap_metal', min: 1, max: 3 }, { item: 'tent', min: 1, max: 1, chance: 0.1 }, { item: 'old_map', min: 1, max: 1, chance: 0.15 },
      { item: 'electronic_parts', min: 1, max: 1, chance: 0.2 },
    ],
  },
  medical: {
    tier: 'medical', name: 'Tủ thuốc', icon: '💊', rolls: 2, xp: 15, count: 14, announce: false, scrollChance: 0.03, blueprintChance: 0.1,
    loot: [
      { item: 'bandage', min: 2, max: 4 }, { item: 'herbal_medicine', min: 1, max: 2 }, { item: 'antiseptic', min: 1, max: 1, chance: 0.5 },
      { item: 'antidote', min: 1, max: 2 }, { item: 'medicine', min: 1, max: 1, chance: 0.25 }, { item: 'water_pure', min: 1, max: 2 },
      { item: 'bp_fridge', min: 1, max: 1, chance: 0.05 },
    ],
  },
  food: {
    tier: 'food', name: 'Kệ đồ ăn', icon: '🥫', rolls: 3, xp: 12, count: 18, announce: false, scrollChance: 0.02, blueprintChance: 0.05,
    loot: [
      { item: 'dried_meat', min: 2, max: 4 }, { item: 'smoked_fish', min: 1, max: 3 }, { item: 'water_pure', min: 1, max: 3 },
      { item: 'potato', min: 2, max: 5 }, { item: 'carrot', min: 2, max: 5 }, { item: 'carrot_seed', min: 2, max: 4 }, { item: 'potato_seed', min: 1, max: 3 },
      { item: 'bp_fridge', min: 1, max: 1, chance: 0.06 },
    ],
  },
  tools: {
    tier: 'tools', name: 'Hộp đồ nghề', icon: '🧰', rolls: 3, xp: 15, count: 12, announce: false, scrollChance: 0.03, blueprintChance: 0.15,
    loot: [
      { item: 'scrap_metal', min: 2, max: 5 }, { item: 'iron_ore', min: 2, max: 5 }, { item: 'wood', min: 10, max: 20 }, { item: 'arrow', min: 10, max: 20 },
      { item: 'eq_sword_t1', min: 1, max: 1, chance: 0.2 }, { item: 'fishing_rod', min: 1, max: 1, chance: 0.2 }, { item: 'reforge_stone', min: 1, max: 1, chance: 0.1 },
      { item: 'eq_bag_t1', min: 1, max: 1, chance: 0.08 }, { item: 'electronic_parts', min: 1, max: 2, chance: 0.35 }, { item: 'copper_wire', min: 2, max: 4, chance: 0.5 }, { item: 'bp_generator', min: 1, max: 1, chance: 0.08 },
    ],
  },
  industrial: {
    tier: 'industrial', name: 'Thùng vật tư', icon: '🛢️', rolls: 3, xp: 15, count: 14, announce: false, scrollChance: 0.03, blueprintChance: 0.08,
    loot: [
      { item: 'scrap_metal', min: 4, max: 8 }, { item: 'iron_ore', min: 3, max: 6 }, { item: 'copper_ore', min: 2, max: 5 }, { item: 'charcoal', min: 3, max: 6 },
      { item: 'cloth', min: 2, max: 4 }, { item: 'coin', min: 8, max: 16 },
      { item: 'electronic_parts', min: 1, max: 3, chance: 0.6 }, { item: 'fuel_can', min: 1, max: 2, chance: 0.5 }, { item: 'copper_wire', min: 2, max: 5, chance: 0.5 },
      { item: 'bp_generator', min: 1, max: 1, chance: 0.1 }, { item: 'bp_solar_panel', min: 1, max: 1, chance: 0.05 },
    ],
  },
  police: {
    tier: 'police', name: 'Tủ đồ cảnh sát', icon: '🗃️', rolls: 3, xp: 20, count: 8, announce: false, scrollChance: 0.06, blueprintChance: 0.1,
    loot: [
      { item: 'arrow', min: 15, max: 25 }, { item: 'bandage', min: 2, max: 3 }, { item: 'coin', min: 15, max: 30 },
      { item: 'eq_armor_t2', min: 1, max: 1, chance: 0.25 }, { item: 'eq_feet_t2', min: 1, max: 1, chance: 0.25 }, { item: 'eq_hands_t2', min: 1, max: 1, chance: 0.25 }, { item: 'eq_head_t2', min: 1, max: 1, chance: 0.25 },
      { item: 'eq_spear_t2', min: 1, max: 1, chance: 0.2 }, { item: 'electronic_parts', min: 1, max: 2, chance: 0.3 },
    ],
  },
  water: {
    tier: 'water', name: 'Kho nhà máy nước', icon: '🚰', rolls: 2, xp: 15, count: 6, announce: false, scrollChance: 0.02, blueprintChance: 0.3,
    loot: [
      { item: 'water_pure', min: 2, max: 4 }, { item: 'charcoal', min: 3, max: 6 }, { item: 'sand', min: 4, max: 8 }, { item: 'gravel', min: 4, max: 8 },
      { item: 'empty_bottle', min: 2, max: 4 }, { item: 'electronic_parts', min: 1, max: 2, chance: 0.3 }, { item: 'bp_solar_panel', min: 1, max: 1, chance: 0.06 },
    ],
  },
};

// Item names for awakening.ts requirement lines (awakening.ts cannot import this file: cycle).
setEvolutionItemNames((item) => ({ name: ITEMS[item]?.name ?? item, icon: ITEMS[item]?.icon ?? '📦' }));
