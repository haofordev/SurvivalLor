/**
 * Skill Scrolls and Skill Fragments (2026-12-18, round A of "Class, Talent & Skill Progression F → SSS").
 *
 * - Every skill has a scroll item sk_<SkillId> (ItemDef.skillScroll, generated in data.ts). Using it (C2S use, F or
 *   right click) LEARNS the skill at level 1. Learning is atomic: every check runs first (skillLearnBlock: enabled,
 *   common tree or a class of the player's LINE, character level ≥ unlockLevel, not owned yet) and the scroll is consumed only
 *   in the same step that adds the skill; a refused scroll stays in the bag untouched.
 * - A scroll of a skill already owned is a DUPLICATE: using it converts it into DUPLICATE_FRAGMENTS[tier] Skill
 *   Fragments (🧩 skill_fragment, a normal stackable item). The server asks nothing: the toast says what happened.
 *   (A scroll the player cannot learn for another reason — class locked, level — is never converted.)
 * - Upgrade (C2S skillUpgrade): level L → L + 1 (max awakening.ts rankSkillMaxLevel(rank): 5 … 8) costs skillUpgradeCost(tier, L) fragments
 *   and coins, anywhere, atomic (nothing taken on failure).
 * - Scroll crafting (C2S scrollCraft): SCROLL_CRAFT_FRAGMENTS[tier] fragments make the scroll of a chosen skill that
 *   is enabled and ownable (common or a class of the line, scrollCraftable). S / SS / SSS cannot be crafted.
 * - Bound scrolls: tiers in BOUND_TIERS (S, SS, SSS). Bound items cannot be traded, sold on the market or to the shop
 *   (ItemDef.bound). Every other scroll and the fragments are tradeable.
 * - Drops: SCROLL_DROPS per source (server rolls with rollScrollDrop). The scroll's skill leans to the receiver's
 *   class line and common skills (PREFER_OWN_CLASS), but any class can drop (to trade).
 * - Guarantees: a new character knows STARTER_SKILLS; reaching a class learns its ClassSpec.starts for free.
 */
import { SKILLS, SKILL_IDS, reachable, type SkillId } from './class';
import { skillOwnable } from './skills';
import { TIER_IDS, rollTier, tierIndex, type Tier, type TierWeights } from './tiers';
import type { ClassId, ItemId } from './types';

export const SKILL_SCROLL_PREFIX = 'sk_';

export function skillScrollItem(id: SkillId): ItemId {
  return `${SKILL_SCROLL_PREFIX}${id}` as ItemId;
}

/** The skill of a scroll item, or null. */
export function skillOfScroll(item: string): SkillId | null {
  if (!item.startsWith(SKILL_SCROLL_PREFIX)) return null;
  const id = item.slice(SKILL_SCROLL_PREFIX.length);
  return Object.prototype.hasOwnProperty.call(SKILLS, id) ? (id as SkillId) : null;
}

/** Scroll tiers that are bound to the character (no trade, market, shop). */
export const BOUND_TIERS: Tier[] = ['S', 'SS', 'SSS'];

export function scrollBound(id: SkillId): boolean {
  return BOUND_TIERS.includes(SKILLS[id].tier);
}

/** Fragments a duplicate scroll turns into. */
export const DUPLICATE_FRAGMENTS: Record<Tier, number> = { F: 2, E: 3, D: 5, C: 8, B: 12, A: 20, S: 35, SS: 45, SSS: 60 };

/** Fragments to craft a scroll of a chosen skill of this tier (missing = cannot be crafted). */
export const SCROLL_CRAFT_FRAGMENTS: Partial<Record<Tier, number>> = { F: 10, E: 15, D: 25, C: 40, B: 60, A: 100 };

/** Skills every new character knows at level 1. */
export const STARTER_SKILLS: SkillId[] = ['second_wind'];

/** Cost to raise a skill of `tier` from level `level` to level + 1. */
export function skillUpgradeCost(tier: Tier, level: number): { fragments: number; coins: number } {
  const base = [3, 4, 6, 8, 10, 14, 20, 25, 30][tierIndex(tier)];
  return { fragments: base * level, coins: 20 * level * (tierIndex(tier) + 1) };
}

/** nest_boss: the boss inside a lair (atlas.ts); the lair's claim uses lairReward instead and nest_boss is not rolled. */
export type ScrollSource = 'normal' | 'elite' | 'champion' | 'treasure' | 'nest_boss' | 'dungeon_boss' | 'world_boss';

export interface ScrollDropRule {
  /** Chance of one scroll (per kill, per contributor for bosses). */
  scroll: number;
  /** Tier of that scroll. */
  tiers: TierWeights;
  /** Chance of fragments, and how many (inclusive). */
  fragChance: number;
  fragments: [number, number];
}

/**
 * Drop tables. Elite / champion = MonsterState.tier 1 / 2 (data.ts MONSTER_TIERS). Treasure = iron and relic chests
 * (wooden chests drop none). The server adds DUNGEON_FLOOR_SCROLL_BONUS × floor to dungeon boss scroll odds and
 * +⌊floor / 2⌋ fragments.
 */
export const SCROLL_DROPS: Record<ScrollSource, ScrollDropRule> = {
  normal: { scroll: 0.008, tiers: { F: 70, E: 30 }, fragChance: 0.04, fragments: [1, 1] },
  elite: { scroll: 0.05, tiers: { D: 50, C: 35, B: 15 }, fragChance: 0.4, fragments: [1, 2] },
  champion: { scroll: 0.15, tiers: { D: 30, C: 40, B: 30 }, fragChance: 0.7, fragments: [2, 4] },
  // Atlas 2026-12-18: random chests are low grade (RANDOM_CHEST_MAX_TIER D); the scroll chance is TreasureDef.scrollChance.
  treasure: { scroll: 0.05, tiers: { F: 30, E: 45, D: 25 }, fragChance: 0.25, fragments: [1, 2] },
  nest_boss: { scroll: 0.3, tiers: { C: 50, B: 35, A: 15 }, fragChance: 1, fragments: [4, 8] },
  dungeon_boss: { scroll: 0.25, tiers: { C: 40, B: 38, A: 20, S: 2 }, fragChance: 1, fragments: [3, 6] },
  world_boss: { scroll: 0.4, tiers: { A: 80, S: 15, SS: 5 }, fragChance: 1, fragments: [10, 10] },
};
export const DUNGEON_FLOOR_SCROLL_BONUS = 0.02;

/** Chance that a dropped scroll is picked among the receiver's own classes / common skills. */
export const PREFER_OWN_CLASS = 0.6;

/**
 * Skills that can drop / be crafted at `tier` for a receiver with class line `classes`: enabled, and not hidden unless
 * the hidden skill's class is in the line (stage 3 / legendary skills drop only for characters of that line).
 */
export function droppableSkills(tier: Tier, classes: readonly ClassId[] = []): SkillId[] {
  return SKILL_IDS.filter((id) => SKILLS[id].tier === tier && SKILLS[id].enabled !== false && (!SKILLS[id].hidden || skillOwnable(id, classes)));
}

/** Whether `id`'s scroll can be crafted by a receiver with class line `classes` (ownable, tier craftable). */
export function scrollCraftable(id: SkillId, classes: readonly ClassId[]): boolean {
  const d = SKILLS[id];
  return !!d && d.enabled !== false && skillOwnable(id, classes) && SCROLL_CRAFT_FRAGMENTS[d.tier] !== undefined;
}

/**
 * A scroll skill of `tier` for a receiver with class line `classes`: PREFER_OWN_CLASS of the time among skills it can
 * own (when there is none: of the classes still ahead of it), else any. No skill at that tier → the next lower tier that has one; none at all → null.
 */
export function pickScrollSkill(tier: Tier, classes: readonly ClassId[], rand: () => number = Math.random): SkillId | null {
  for (let i = tierIndex(tier); i >= 0; i--) {
    const all = droppableSkills(TIER_IDS[i], classes);
    if (!all.length) continue;
    let own = all.filter((id) => skillOwnable(id, classes));
    if (!own.length && classes.length) {
      const ahead = reachable(classes);
      own = all.filter((id) => ahead.has(SKILLS[id].tree));
    }
    const pool = own.length && rand() < PREFER_OWN_CLASS ? own : all;
    return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  }
  return null;
}

/** One roll of a drop rule: the scroll item (or null) and the fragment count. */
export function rollScrollDrop(
  rule: ScrollDropRule,
  classes: readonly ClassId[],
  rand: () => number = Math.random,
  scrollBonus = 0,
): { scroll: ItemId | null; fragments: number } {
  let scroll: ItemId | null = null;
  if (rand() < rule.scroll + scrollBonus) {
    const id = pickScrollSkill(rollTier(rule.tiers, rand), classes, rand);
    if (id) scroll = skillScrollItem(id);
  }
  let fragments = 0;
  if (rand() < rule.fragChance) {
    const [a, b] = rule.fragments;
    fragments = a + Math.floor(rand() * (b - a + 1));
  }
  return { scroll, fragments };
}
