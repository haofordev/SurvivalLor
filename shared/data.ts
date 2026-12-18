/**
 * Static game data: items, resource nodes, monsters, buildings, house (core) levels, recipes, story goals.
 * Balance numbers are prototype values; change them here, not in game logic.
 * Talents and XP live in progression.ts.
 */
import type { BiomeId, ClassId, BuildingType, Cost, GearPart, GearTier, ItemId, MonsterKind, MonsterMod, MonsterTier, NodeKind, StationType, StatusId, TreasureTier } from './types';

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
  /** Hunger restored when used. */
  food?: number;
  /** HP restored when used. */
  heal?: number;
  /** Stamina restored when used (eating, drinking from a water flask). */
  stamina?: number;
  /**
   * Ranged weapon (bow): hits monsters within `range` tiles (player center to monster center, minus the
   * monster radius) and over house fences; every shot takes one `ammo` from the inventory.
   * Without `ranged` a weapon is melee: HIT_RANGE, and never across an intact fence (see fenceSeparates).
   */
  ranged?: {
    range: number;
    /** Item used per shot; missing = no ammo (the druid's staff shoots magic bolts). */
    ammo?: ItemId;
    /** Projectile tiles / s (COMBAT.arrowSpeed if missing). */
    speed?: number;
    /** Magic bolt (staff): magic damage type (INT), cannot gather, shoots over fences like a bow. */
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
   * Gear piece (kind 'gear', maxStack 1): worn in equipment slot `part` (C2S equip), it adds `atk` percent to
   * the damage of every hit on a monster and `def` defense points (damage taken × 100 / (100 + def)). Each upgrade
   * level adds GEAR_LEVEL_BONUS of the base values; a full set of one tier adds GEAR_SET_BONUS (gear.ts).
   * Held in the hand a gear piece does nothing (fist damage).
   */
  gear?: { part: GearPart; tier: GearTier; atk: number; def: number };
  /** Using it removes poison, bleed and burn (antidote). */
  cleanse?: boolean;
  /** Class scroll (Cuộn lớp): using it (F / right click) makes the player this class and uses up the scroll (classes.ts). */
  classScroll?: ClassId;
}

export const FIST = { damage: 5, cooldown: 0.5 } as const;

/** Max stack of every stackable item. Since 2026-12-17 (before: 99 resources, 999 coins, 50 shards, 30 / 20 / 10 food and bandages). */
export const STACK_MAX = 9999;

export const ITEMS: Record<ItemId, ItemDef> = {
  wood: { id: 'wood', name: 'Gỗ', icon: '🪵', kind: 'resource', maxStack: STACK_MAX },
  stone: { id: 'stone', name: 'Đá', icon: '🪨', kind: 'resource', maxStack: STACK_MAX },
  fiber: { id: 'fiber', name: 'Sợi', icon: '🌿', kind: 'resource', maxStack: STACK_MAX },
  coin: { id: 'coin', name: 'Xu', icon: '🪙', kind: 'resource', maxStack: STACK_MAX },
  ancient_shard: { id: 'ancient_shard', name: 'Mảnh cổ vật', icon: '💎', kind: 'resource', maxStack: STACK_MAX },
  berries: { id: 'berries', name: 'Quả mọng', icon: '🫐', kind: 'food', maxStack: STACK_MAX, food: 8, stamina: 15 },
  raw_meat: { id: 'raw_meat', name: 'Thịt sống', icon: '🥩', kind: 'food', maxStack: STACK_MAX, food: 5, stamina: 10 },
  cooked_meat: { id: 'cooked_meat', name: 'Thịt nướng', icon: '🍖', kind: 'food', maxStack: STACK_MAX, food: 30, heal: 10, stamina: 50 },
  bandage: { id: 'bandage', name: 'Băng gạc', icon: '🩹', kind: 'medical', maxStack: STACK_MAX, heal: 30 },
  stone_axe: { id: 'stone_axe', name: 'Rìu đá', icon: '🪓', kind: 'tool', maxStack: 1, damage: 8, cooldown: 0.6, gather: { tree: 3 } },
  stone_pickaxe: { id: 'stone_pickaxe', name: 'Cuốc đá', icon: '⛏️', kind: 'tool', maxStack: 1, damage: 7, cooldown: 0.6, gather: { rock: 3 } },
  // Weapon balance 2026-12-17 (combat.ts): sword = balanced, spear = reach + knockback but slow, guardian sword = high
  // damage late game (2 stamina a hit), bow = safe range, low damage, arrows, projectile travel time.
  spear: { id: 'spear', name: 'Giáo', icon: '🔱', kind: 'weapon', maxStack: 1, damage: 14, cooldown: 0.85, reach: 2.4, knockback: 0.7, crit: 0.05, animMs: 300 },
  stone_sword: { id: 'stone_sword', name: 'Kiếm đá', icon: '🗡️', kind: 'weapon', maxStack: 1, damage: 16, cooldown: 0.55, crit: 0.08, animMs: 220 },
  guardian_sword: { id: 'guardian_sword', name: 'Kiếm hộ vệ', icon: '⚔️', kind: 'weapon', maxStack: 1, damage: 30, cooldown: 0.6, reach: 1.8, hitStamina: 2, crit: 0.12, animMs: 260 },
  // Damage 5 since 2026-12-17 (was 10: too strong from behind the fence).
  bow: { id: 'bow', name: 'Cung gỗ', icon: '🏹', kind: 'weapon', maxStack: 1, damage: 6, cooldown: 0.8, ranged: { range: 8, ammo: 'arrow', speed: 14 }, crit: 0.1, animMs: 250 },
  arrow: { id: 'arrow', name: 'Mũi tên', icon: '🪶', kind: 'resource', maxStack: STACK_MAX },
  // Water flask: drink anywhere (F). Sold in the shop; at a lake or river you can drink for free (C2S drink).
  water: { id: 'water', name: 'Bình nước', icon: '💧', kind: 'food', maxStack: STACK_MAX, stamina: 60 },
  // 2026-12-17: dungeon resource (hầm ngục, dungeon.ts): dropped by dungeon monsters and floor bosses, used for tier 2 / 3 gear.
  crystal: { id: 'crystal', name: 'Tinh thạch', icon: '🔷', kind: 'resource', maxStack: STACK_MAX },
  // Gear sets (trang bị, gear.ts). atk = +% damage on monsters, def = defense points. Tier 1 is crafted from basic
  // resources, tier 2 needs dungeon crystals, tier 3 also ancient shards (or drops from deep floor bosses).
  hunter_knife: { id: 'hunter_knife', name: 'Dao săn', icon: '🔪', kind: 'gear', maxStack: 1, gear: { part: 'weapon', tier: 1, atk: 10, def: 0 } },
  hunter_vest: { id: 'hunter_vest', name: 'Áo da', icon: '🦺', kind: 'gear', maxStack: 1, gear: { part: 'armor', tier: 1, atk: 0, def: 10 } },
  hunter_gloves: { id: 'hunter_gloves', name: 'Găng da', icon: '🧤', kind: 'gear', maxStack: 1, gear: { part: 'hands', tier: 1, atk: 4, def: 4 } },
  hunter_boots: { id: 'hunter_boots', name: 'Ủng da', icon: '🥾', kind: 'gear', maxStack: 1, gear: { part: 'feet', tier: 1, atk: 0, def: 6 } },
  crystal_hammer: { id: 'crystal_hammer', name: 'Búa tinh thạch', icon: '🔨', kind: 'gear', maxStack: 1, gear: { part: 'weapon', tier: 2, atk: 25, def: 0 } },
  crystal_armor: { id: 'crystal_armor', name: 'Giáp tinh thạch', icon: '🥋', kind: 'gear', maxStack: 1, gear: { part: 'armor', tier: 2, atk: 0, def: 25 } },
  crystal_gloves: { id: 'crystal_gloves', name: 'Găng tinh thạch', icon: '🥊', kind: 'gear', maxStack: 1, gear: { part: 'hands', tier: 2, atk: 10, def: 10 } },
  crystal_boots: { id: 'crystal_boots', name: 'Giày tinh thạch', icon: '👟', kind: 'gear', maxStack: 1, gear: { part: 'feet', tier: 2, atk: 0, def: 15 } },
  royal_scepter: { id: 'royal_scepter', name: 'Trượng cổ vương', icon: '🪄', kind: 'gear', maxStack: 1, gear: { part: 'weapon', tier: 3, atk: 45, def: 0 } },
  royal_armor: { id: 'royal_armor', name: 'Giáp cổ vương', icon: '🛡️', kind: 'gear', maxStack: 1, gear: { part: 'armor', tier: 3, atk: 0, def: 45 } },
  royal_gloves: { id: 'royal_gloves', name: 'Găng cổ vương', icon: '🦾', kind: 'gear', maxStack: 1, gear: { part: 'hands', tier: 3, atk: 18, def: 18 } },
  royal_boots: { id: 'royal_boots', name: 'Giày cổ vương', icon: '👢', kind: 'gear', maxStack: 1, gear: { part: 'feet', tier: 3, atk: 0, def: 27 } },
  // RPG overhaul 2026-12-18. Druid staff: magic bolts (magic damage from INT), no ammo, shoots over fences like a bow.
  wood_staff: {
    id: 'wood_staff', name: 'Gậy gỗ', icon: '🔮', kind: 'weapon', maxStack: 1, damage: 7, cooldown: 0.9,
    ranged: { range: 7, speed: 11, magic: true }, crit: 0.06, animMs: 300,
  },
  // Monster materials (biome drops), used to craft antidotes and reforge stones.
  wolf_pelt: { id: 'wolf_pelt', name: 'Da sói hóa ác', icon: '🐺', kind: 'resource', maxStack: STACK_MAX },
  venom_sac: { id: 'venom_sac', name: 'Túi độc', icon: '🧪', kind: 'resource', maxStack: STACK_MAX },
  shadow_essence: { id: 'shadow_essence', name: 'Tinh chất bóng tối', icon: '🌑', kind: 'resource', maxStack: STACK_MAX },
  golem_core: { id: 'golem_core', name: 'Lõi người đá', icon: '🪨', kind: 'resource', maxStack: STACK_MAX },
  bone_dust: { id: 'bone_dust', name: 'Bột xương', icon: '🦴', kind: 'resource', maxStack: STACK_MAX },
  /** Antidote: removes poison, bleed and burn from the user (C2S use). */
  antidote: { id: 'antidote', name: 'Thuốc giải', icon: '🧴', kind: 'medical', maxStack: STACK_MAX, heal: 10, cleanse: true },
  /** Reforge stone: re-rolls the affixes of one weapon / gear piece (C2S reforge, rarity.ts). */
  reforge_stone: { id: 'reforge_stone', name: 'Đá rèn', icon: '💠', kind: 'resource', maxStack: STACK_MAX },
  // Class scrolls (2026-12-18): the story goal "Chọn con đường" gives one of the player's choice; they can be traded.
  scroll_warrior: { id: 'scroll_warrior', name: 'Cuộn Chiến binh', icon: '📜', kind: 'resource', maxStack: STACK_MAX, classScroll: 'warrior' },
  scroll_ranger: { id: 'scroll_ranger', name: 'Cuộn Xạ thủ', icon: '📜', kind: 'resource', maxStack: STACK_MAX, classScroll: 'ranger' },
  scroll_guardian: { id: 'scroll_guardian', name: 'Cuộn Hộ vệ', icon: '📜', kind: 'resource', maxStack: STACK_MAX, classScroll: 'guardian' },
  scroll_druid: { id: 'scroll_druid', name: 'Cuộn Druid', icon: '📜', kind: 'resource', maxStack: STACK_MAX, classScroll: 'druid' },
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
  /** Seconds of open-world time before a depleted node regrows (only when NODES_REGROW is on; it is off). */
  respawnSec: number;
  drops: { item: ItemId; perPower: number }[];
  /**
   * Needs a tool (2026-12-17, user: "tay không không thể chặt đập đá, cần có dụng cụ"): only an item with
   * `gather[kind]` gathers it (bare hands and weapons cannot). `tool` names the basic one, for hints.
   * Every character gets a free axe and pickaxe (STARTER_TOOLS).
   */
  tool?: ItemId;
  color: string;
}

export const NODES: Record<NodeKind, NodeDef> = {
  tree: { kind: 'tree', name: 'Cây', maxHp: 20, blocks: true, respawnSec: 300, drops: [{ item: 'wood', perPower: 1 }], tool: 'stone_axe', color: '#2f6b2f' },
  rock: { kind: 'rock', name: 'Đá', maxHp: 20, blocks: true, respawnSec: 420, drops: [{ item: 'stone', perPower: 1 }], tool: 'stone_pickaxe', color: '#8a8a8a' },
  bush: {
    kind: 'bush',
    name: 'Bụi cây',
    maxHp: 4,
    blocks: false,
    respawnSec: 180,
    drops: [
      { item: 'berries', perPower: 1 },
      { item: 'fiber', perPower: 1 },
    ],
    color: '#4f9a3a',
  },
};

// ---------------------------------------------------------------- Monsters

export interface MonsterDef {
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
  /** Multiplier on house-fence hits (see houseHitDamage in progression.ts). Missing = 1. */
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
  behavior?: 'melee' | 'ranged' | 'caster' | 'ambush' | 'brute' | 'flyer';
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
}

export const MONSTERS: Record<MonsterKind, MonsterDef> = {
  zombie: {
    kind: 'zombie', name: 'Xác sống', maxHp: 45, speed: 2.0, damage: 10, attackCooldown: 1.0, aggroRange: 25, nightOnly: true, xp: 15,
    drops: [{ item: 'fiber', qty: 2, chance: 0.5 }, { item: 'coin', qty: 1 }], color: '#6b8f5e',
  },
  // Speed 3.2 since 2026-12-17 (was 3.8, when players ran 4.5): still a little slower than a player (3.5).
  wolf: {
    kind: 'wolf', name: 'Sói hoang', maxHp: 32, speed: 3.2, damage: 8, attackCooldown: 0.8, aggroRange: 7, nightOnly: false, xp: 10,
    drops: [{ item: 'raw_meat', qty: 2 }, { item: 'coin', qty: 1, chance: 0.5 }], color: '#7d7d86',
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
  // pay dungeonKillBonus (more XP per floor, coins, crystals); see dungeon.ts.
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
};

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

/** Monster level shown on the name plate (MonsterState.lv): day, + 2 per dungeon floor, + 2 elite / + 4 champion. */
export function monsterLevel(day: number, floor = 0, tier?: MonsterTier): number {
  return Math.max(1, Math.floor(day)) + 2 * floor + (tier === 'elite' ? 2 : tier === 'champion' ? 4 : 0);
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
  /** Crafting station provided. */
  station?: StationType;
  /** Owner may respawn here (bed is preferred over core). */
  spawn?: boolean;
  /** Required effective core level (SelfState.coreLevel) to place it. Missing = 0. */
  coreLevel?: number;
  /** Storage slots (chest). */
  container?: number;
  /** Shoots the nearest monster in range (tower). Damage is scaled by the owner's engineer talent. */
  attack?: { range: number; damage: number; cooldown: number };
  /** At most one per player (core). */
  unique?: boolean;
  color: string;
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  /** The player's house (v3): given for free, never placed or demolished by players; hp = armor (see CORE_LEVELS). */
  core: { type: 'core', name: 'Nhà', icon: '🏠', maxHp: 5, cost: {}, blocksPlayer: true, blocksMonster: true, light: 5, spawn: true, unique: true, color: '#c8a060' },
  floor_wood: { type: 'floor_wood', name: 'Sàn gỗ', icon: '🟫', maxHp: 50, cost: { wood: 2 }, blocksPlayer: false, blocksMonster: false, color: '#9c7a4f' },
  wall_wood: { type: 'wall_wood', name: 'Tường gỗ', icon: '🧱', maxHp: 200, cost: { wood: 6 }, blocksPlayer: true, blocksMonster: true, color: '#7a5230' },
  door_wood: { type: 'door_wood', name: 'Cửa gỗ', icon: '🚪', maxHp: 150, cost: { wood: 8 }, blocksPlayer: false, blocksMonster: true, color: '#a0703c' },
  wall_stone: { type: 'wall_stone', name: 'Tường đá', icon: '🪨', maxHp: 500, cost: { stone: 8, wood: 2 }, blocksPlayer: true, blocksMonster: true, coreLevel: 2, color: '#6e6e78' },
  chest: { type: 'chest', name: 'Rương', icon: '📦', maxHp: 200, cost: { wood: 20 }, blocksPlayer: true, blocksMonster: true, coreLevel: 1, container: 12, color: '#8a5a2b' },
  campfire: { type: 'campfire', name: 'Lửa trại', icon: '🔥', maxHp: 80, cost: { wood: 8, stone: 4 }, blocksPlayer: true, blocksMonster: true, light: 6, station: 'campfire', color: '#e0702a' },
  torch: { type: 'torch', name: 'Đuốc', icon: '🕯️', maxHp: 40, cost: { wood: 2, fiber: 1 }, blocksPlayer: false, blocksMonster: false, light: 4, color: '#f0b040' },
  workbench: { type: 'workbench', name: 'Bàn chế tạo', icon: '🛠️', maxHp: 120, cost: { wood: 15, stone: 5 }, blocksPlayer: true, blocksMonster: true, station: 'workbench', color: '#b08850' },
  bed: { type: 'bed', name: 'Giường', icon: '🛏️', maxHp: 100, cost: { wood: 12, fiber: 10 }, blocksPlayer: false, blocksMonster: false, spawn: true, color: '#c05050' },
  spikes: { type: 'spikes', name: 'Bẫy gai', icon: '📌', maxHp: 120, cost: { wood: 10, stone: 4 }, blocksPlayer: false, blocksMonster: false, damage: 15, color: '#5a4a3a' },
  tower: {
    type: 'tower', name: 'Tháp canh', icon: '🗼', maxHp: 400, cost: { wood: 40, stone: 30 }, blocksPlayer: true, blocksMonster: true, light: 3, coreLevel: 3,
    attack: { range: 7, damage: 10, cooldown: 1.0 }, color: '#7c6a55',
  },
};

/** Order of buildings in the build menu. Empty since v3: the house replaces building. */
export const BUILD_MENU: BuildingType[] = [];

/** Fraction of cost refunded on demolish (rounded down per item). Cores refund their placement cost only. */
export const DEMOLISH_REFUND = 0.5;

// ---------------------------------------------------------------- House (core) levels

export interface CoreLevelDef {
  level: number;
  name: string;
  /** Fence radius in tiles from the house tile center (also the land claim). Upgrading expands it. Was 4..14 before 2026-12-17. */
  claimRadius: number;
  /** Max armor (giáp) at this level, before reinforcements (see houseMaxArmor in house.ts). */
  armor: number;
  /** Cost to upgrade from the previous level to this one (carpenter talent reduces it). Level 1 = the free starting house. */
  upgradeCost: Cost;
  /** Storage slots of the house (opened like a chest). */
  storage: number;
  /** Built-in turret: shoots the nearest monster within claimRadius + 2 (engineer talent raises damage). */
  turret?: { damage: number; cooldown: number };
}

export const CORE_LEVELS: CoreLevelDef[] = [
  { level: 1, name: 'Lều gỗ', claimRadius: 3, armor: 5, upgradeCost: {}, storage: 8 },
  { level: 2, name: 'Chòi gỗ', claimRadius: 4, armor: 10, upgradeCost: { wood: 25, stone: 10 }, storage: 12 },
  { level: 3, name: 'Nhà gỗ', claimRadius: 4, armor: 16, upgradeCost: { wood: 50, stone: 25, fiber: 10 }, storage: 16 },
  { level: 4, name: 'Nhà gỗ gia cố', claimRadius: 5, armor: 24, upgradeCost: { wood: 80, stone: 50, fiber: 20, coin: 10 }, storage: 20, turret: { damage: 8, cooldown: 1.5 } },
  { level: 5, name: 'Nhà đá', claimRadius: 5, armor: 34, upgradeCost: { wood: 120, stone: 90, fiber: 30, coin: 25 }, storage: 24, turret: { damage: 10, cooldown: 1.3 } },
  { level: 6, name: 'Nhà đá kiên cố', claimRadius: 6, armor: 46, upgradeCost: { wood: 160, stone: 140, coin: 45 }, storage: 28, turret: { damage: 12, cooldown: 1.2 } },
  { level: 7, name: 'Đồn lũy', claimRadius: 6, armor: 60, upgradeCost: { wood: 220, stone: 200, coin: 70 }, storage: 32, turret: { damage: 14, cooldown: 1.1 } },
  { level: 8, name: 'Thành trì', claimRadius: 7, armor: 76, upgradeCost: { wood: 300, stone: 270, coin: 100, ancient_shard: 1 }, storage: 36, turret: { damage: 17, cooldown: 1.0 } },
  { level: 9, name: 'Pháo đài', claimRadius: 7, armor: 94, upgradeCost: { wood: 400, stone: 350, coin: 140, ancient_shard: 2 }, storage: 40, turret: { damage: 20, cooldown: 0.9 } },
  { level: 10, name: 'Pháo đài huyền thoại', claimRadius: 8, armor: 115, upgradeCost: { wood: 500, stone: 450, coin: 200, ancient_shard: 4 }, storage: 48, turret: { damage: 24, cooldown: 0.8 } },
];

export const MAX_CORE_LEVEL = CORE_LEVELS.length;

export function coreLevelDef(level: number): CoreLevelDef {
  return CORE_LEVELS[Math.max(1, Math.min(level, MAX_CORE_LEVEL)) - 1];
}

// ---------------------------------------------------------------- Recipes (instant craft)

export interface RecipeDef {
  id: string;
  out: ItemId;
  qty: number;
  cost: Cost;
  /** Required station within STATION_RANGE. */
  station?: StationType;
}

export const RECIPES: RecipeDef[] = [
  { id: 'stone_axe', out: 'stone_axe', qty: 1, cost: { wood: 6, stone: 4 } },
  { id: 'stone_pickaxe', out: 'stone_pickaxe', qty: 1, cost: { wood: 6, stone: 6 } },
  { id: 'spear', out: 'spear', qty: 1, cost: { wood: 8, fiber: 4, stone: 2 } },
  { id: 'bandage', out: 'bandage', qty: 1, cost: { fiber: 6 } },
  { id: 'stone_sword', out: 'stone_sword', qty: 1, cost: { wood: 5, stone: 12, fiber: 4 }, station: 'workbench' },
  { id: 'cooked_meat', out: 'cooked_meat', qty: 1, cost: { raw_meat: 1 }, station: 'campfire' },
  { id: 'guardian_sword', out: 'guardian_sword', qty: 1, cost: { ancient_shard: 2, stone: 20, wood: 10 }, station: 'workbench' },
  { id: 'bow', out: 'bow', qty: 1, cost: { wood: 10, fiber: 8 } },
  // RPG overhaul 2026-12-18: druid staff, and what monster materials make.
  { id: 'wood_staff', out: 'wood_staff', qty: 1, cost: { wood: 12, fiber: 6, berries: 4 } },
  { id: 'antidote', out: 'antidote', qty: 1, cost: { venom_sac: 1, berries: 3 } },
  { id: 'reforge_stone', out: 'reforge_stone', qty: 1, cost: { golem_core: 1, shadow_essence: 1, bone_dust: 2, coin: 20 }, station: 'workbench' },
  { id: 'arrow', out: 'arrow', qty: 10, cost: { wood: 3, stone: 2, fiber: 2 } },
  // 2026-12-17: gear (trang bị, gear.ts). Like tools, one of each (craftOnce counts the bag, house storage and worn gear).
  // Tier 1 Bộ Thợ săn: anywhere. Tiers 2–3: the workbench (inside the own / a town member's house fence), crystals from dungeons.
  { id: 'hunter_knife', out: 'hunter_knife', qty: 1, cost: { wood: 8, stone: 8, fiber: 6, coin: 10 } },
  { id: 'hunter_vest', out: 'hunter_vest', qty: 1, cost: { fiber: 20, wood: 6, coin: 15 } },
  { id: 'hunter_gloves', out: 'hunter_gloves', qty: 1, cost: { fiber: 10, coin: 8 } },
  { id: 'hunter_boots', out: 'hunter_boots', qty: 1, cost: { fiber: 10, wood: 4, coin: 8 } },
  { id: 'crystal_hammer', out: 'crystal_hammer', qty: 1, cost: { crystal: 12, stone: 30, wood: 10, coin: 40 }, station: 'workbench' },
  { id: 'crystal_armor', out: 'crystal_armor', qty: 1, cost: { crystal: 15, stone: 40, coin: 50 }, station: 'workbench' },
  { id: 'crystal_gloves', out: 'crystal_gloves', qty: 1, cost: { crystal: 8, stone: 20, coin: 30 }, station: 'workbench' },
  { id: 'crystal_boots', out: 'crystal_boots', qty: 1, cost: { crystal: 8, stone: 20, coin: 30 }, station: 'workbench' },
  { id: 'royal_scepter', out: 'royal_scepter', qty: 1, cost: { crystal: 40, ancient_shard: 3, coin: 150 }, station: 'workbench' },
  { id: 'royal_armor', out: 'royal_armor', qty: 1, cost: { crystal: 50, ancient_shard: 3, coin: 150 }, station: 'workbench' },
  { id: 'royal_gloves', out: 'royal_gloves', qty: 1, cost: { crystal: 25, ancient_shard: 2, coin: 100 }, station: 'workbench' },
  { id: 'royal_boots', out: 'royal_boots', qty: 1, cost: { crystal: 25, ancient_shard: 2, coin: 100 }, station: 'workbench' },
];

/** Inside the fence of your own house (or a town member's) every station counts as present (see house.ts). */
export const STATION_NAMES: Record<StationType, string> = {
  workbench: 'Bàn chế tạo',
  campfire: 'Lửa trại',
};

// ---------------------------------------------------------------- Story (kịch bản sinh tồn)
// One goal at a time, in order (SelfState.goal is the index of the current one; STORY.length = all done).
// Completing a goal pays its reward and moves to the next.

export type StoryCheck =
  /** Have qty of item in the inventory. Progress = count held. */
  | { kind: 'have'; item: ItemId; qty: number }
  /** Craft the item once, or own one (bag or house storage) when checked: tools are crafted only while you own none (craftOnce). */
  | { kind: 'craft'; item: ItemId }
  /** Own house at least this level. */
  | { kind: 'houseLevel'; level: number }
  /** Repair your house once. */
  | { kind: 'repair' }
  /** Reinforce your house once. */
  | { kind: 'reinforce' }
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
  /** Claim the class scroll of the player's choice (C2S pathScroll; SelfState.pathReady). */
  | { kind: 'path' }
  /** Earn a loot share from the world boss. */
  | { kind: 'boss' };

export interface StoryGoal {
  id: string;
  title: string;
  /** One-line hint shown under the title. */
  hint: string;
  check: StoryCheck;
  reward: { xp: number; coin?: number };
}

export const STORY: StoryGoal[] = [
  { id: 'wood', title: 'Nhặt củi', hint: 'Cầm Rìu đá 🪓 (phím 1) chặt cây quanh nhà để lấy 15 gỗ', check: { kind: 'have', item: 'wood', qty: 15 }, reward: { xp: 10 } },
  // Was "Rìu đá: craft a stone axe" until 2026-12-17, when every character got a free axe and pickaxe (STARTER_TOOLS).
  { id: 'stone', title: 'Đập đá', hint: 'Cầm Cuốc đá ⛏️ (phím 2) đập đá lấy 10 đá. Tay không không chặt cây, đập đá được', check: { kind: 'have', item: 'stone', qty: 10 }, reward: { xp: 15 } },
  { id: 'house2', title: 'Nâng cấp nhà', hint: 'Đến gần nhà, bấm E và nâng lên cấp 2 trước khi trời tối', check: { kind: 'houseLevel', level: 2 }, reward: { xp: 30, coin: 10 } },
  { id: 'bow', title: 'Cung tên', hint: 'Chế tạo Cung gỗ và Mũi tên (C): chỉ cung mới bắn được quái từ trong hàng rào', check: { kind: 'craft', item: 'bow' }, reward: { xp: 20 } },
  { id: 'night1', title: 'Đêm đầu tiên', hint: 'Quái sẽ đến phá nhà. Ở trong rào bắn cung 🏹 và sửa nhà (R) tới sáng: ngoài rào có màn sương làm bạn rất yếu', check: { kind: 'night' }, reward: { xp: 40, coin: 10 } },
  // 2026-12-18: characters start without a class ("Người sống sót"); this goal gives the scroll of one class.
  { id: 'path', title: 'Chọn con đường', hint: 'Bạn đã sống qua đêm đầu. Mở bảng Nhân vật (O), chọn một lớp và nhận Cuộn lớp 📜, rồi dùng cuộn (F hoặc chuột phải)', check: { kind: 'path' }, reward: { xp: 20 } },
  { id: 'repair', title: 'Sửa hàng rào', hint: 'Quái đã làm mất giáp nhà, sửa bằng gỗ (phím R trong hàng rào)', check: { kind: 'repair' }, reward: { xp: 15 } },
  { id: 'reinforce', title: 'Gia cố', hint: 'Dùng đá gia cố để tăng giáp tối đa của nhà', check: { kind: 'reinforce' }, reward: { xp: 20 } },
  { id: 'kill5', title: 'Thợ săn', hint: 'Hạ 5 con quái', check: { kind: 'kill', qty: 5 }, reward: { xp: 30, coin: 10 } },
  { id: 'trade', title: 'Trao đổi', hint: 'Vùng của bạn thiếu thứ gì? Giao dịch với người khác (phím P) hoặc mua bán một đơn ở Chợ (phím K)', check: { kind: 'trade' }, reward: { xp: 30, coin: 10 } },
  { id: 'house3', title: 'Nhà gỗ', hint: 'Nâng nhà lên cấp 3 để mở rộng hàng rào', check: { kind: 'houseLevel', level: 3 }, reward: { xp: 50, coin: 15 } },
  { id: 'night2', title: 'Đêm thứ hai', hint: 'Đêm nay 2 con quái, mỗi đòn vào nhà mất 2 giáp. Hạ chúng trước khi rào vỡ', check: { kind: 'night' }, reward: { xp: 60, coin: 15 } },
  { id: 'treasure', title: 'Kho báu', hint: 'Rương báu giấu khắp bản đồ, chỉ thấy khi đến gần. Tìm và mở một cái', check: { kind: 'treasure' }, reward: { xp: 40, coin: 15 } },
  { id: 'blood', title: 'Đêm trăng máu', hint: 'Đêm thứ 3 quái kéo đến 3 đợt. Giữ nhà và sống sót', check: { kind: 'bloodMoon' }, reward: { xp: 150, coin: 40 } },
  { id: 'house5', title: 'Nhà đá', hint: 'Nâng nhà lên cấp 5, nhà có tháp tự bắn quái từ cấp 4', check: { kind: 'houseLevel', level: 5 }, reward: { xp: 120, coin: 50 } },
  { id: 'boss', title: 'Hộ vệ cổ đại', hint: 'Cùng mọi người hạ boss ở Hang Hộ vệ cổ đại', check: { kind: 'boss' }, reward: { xp: 300, coin: 100 } },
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
  forest: { id: 'forest', name: 'Rừng rậm', icon: '🌲', desc: 'Rất nhiều gỗ · ít sợi · gần như không có đá', terrain: 3, nodes: { tree: 12, rock: 0.5, bush: 2 } },
  rocky: { id: 'rocky', name: 'Núi đá', icon: '⛰️', desc: 'Rất nhiều đá · ít gỗ và sợi', terrain: 4, nodes: { tree: 1.5, rock: 9, bush: 1 } },
  meadow: { id: 'meadow', name: 'Đồng cỏ', icon: '🌾', desc: 'Rất nhiều sợi và quả mọng · ít gỗ và đá', terrain: 0, nodes: { tree: 3, rock: 1.5, bush: 10 } },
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
   * Where the server hides them. common: 8–25 tiles from a home site; rare: wilderness, ≥ 25 from homes;
   * epic: 3–8 tiles from a nest (guarded). `count` = how many exist at once (epic: at most one per nest).
   */
  count: number;
  /** Announce the find in system chat. */
  announce: boolean;
}

export const TREASURES: Record<TreasureTier, TreasureDef> = {
  common: {
    tier: 'common', name: 'Rương gỗ cũ', icon: '🧰', rolls: 2, xp: 10, count: 16, announce: false,
    loot: [
      { item: 'wood', min: 10, max: 20 }, { item: 'stone', min: 8, max: 15 }, { item: 'fiber', min: 6, max: 12 },
      { item: 'berries', min: 4, max: 8 }, { item: 'bandage', min: 1, max: 2 }, { item: 'coin', min: 5, max: 12 },
      { item: 'arrow', min: 5, max: 10 },
    ],
  },
  rare: {
    tier: 'rare', name: 'Rương sắt', icon: '🗃️', rolls: 3, xp: 25, count: 10, announce: true,
    loot: [
      { item: 'coin', min: 15, max: 30 }, { item: 'wood', min: 20, max: 35 }, { item: 'stone', min: 20, max: 35 },
      { item: 'cooked_meat', min: 2, max: 4 }, { item: 'bandage', min: 2, max: 3 }, { item: 'arrow', min: 10, max: 20 },
      { item: 'bow', min: 1, max: 1, chance: 0.35 }, { item: 'stone_sword', min: 1, max: 1, chance: 0.35 }, { item: 'ancient_shard', min: 1, max: 1, chance: 0.3 },
    ],
  },
  epic: {
    tier: 'epic', name: 'Rương cổ vật', icon: '👑', rolls: 3, xp: 60, count: 8, announce: true,
    loot: [
      { item: 'coin', min: 40, max: 80 }, { item: 'ancient_shard', min: 1, max: 2 }, { item: 'bandage', min: 3, max: 5 },
      { item: 'spear', min: 1, max: 1 }, { item: 'guardian_sword', min: 1, max: 1, chance: 0.1 },
    ],
  },
};
