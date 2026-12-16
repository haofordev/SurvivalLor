/**
 * Static game data: items, resource nodes, monsters, buildings, core levels, recipes.
 * Balance numbers are prototype values; change them here, not in game logic.
 * Talents and XP live in progression.ts.
 */
import type { BuildingType, Cost, ItemId, MonsterKind, NodeKind, StationType } from './types';

// ---------------------------------------------------------------- Items

export type ItemKind = 'resource' | 'tool' | 'weapon' | 'food' | 'medical';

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
}

export const FIST = { damage: 5, cooldown: 0.5 } as const;

export const ITEMS: Record<ItemId, ItemDef> = {
  wood: { id: 'wood', name: 'Gỗ', icon: '🪵', kind: 'resource', maxStack: 99 },
  stone: { id: 'stone', name: 'Đá', icon: '🪨', kind: 'resource', maxStack: 99 },
  fiber: { id: 'fiber', name: 'Sợi', icon: '🌿', kind: 'resource', maxStack: 99 },
  coin: { id: 'coin', name: 'Xu', icon: '🪙', kind: 'resource', maxStack: 999 },
  ancient_shard: { id: 'ancient_shard', name: 'Mảnh cổ vật', icon: '💎', kind: 'resource', maxStack: 50 },
  berries: { id: 'berries', name: 'Quả mọng', icon: '🫐', kind: 'food', maxStack: 30, food: 8 },
  raw_meat: { id: 'raw_meat', name: 'Thịt sống', icon: '🥩', kind: 'food', maxStack: 20, food: 5 },
  cooked_meat: { id: 'cooked_meat', name: 'Thịt nướng', icon: '🍖', kind: 'food', maxStack: 20, food: 30, heal: 10 },
  bandage: { id: 'bandage', name: 'Băng gạc', icon: '🩹', kind: 'medical', maxStack: 10, heal: 30 },
  stone_axe: { id: 'stone_axe', name: 'Rìu đá', icon: '🪓', kind: 'tool', maxStack: 1, damage: 8, cooldown: 0.6, gather: { tree: 3 } },
  stone_pickaxe: { id: 'stone_pickaxe', name: 'Cuốc đá', icon: '⛏️', kind: 'tool', maxStack: 1, damage: 7, cooldown: 0.6, gather: { rock: 3 } },
  spear: { id: 'spear', name: 'Giáo', icon: '🔱', kind: 'weapon', maxStack: 1, damage: 12, cooldown: 0.7 },
  stone_sword: { id: 'stone_sword', name: 'Kiếm đá', icon: '🗡️', kind: 'weapon', maxStack: 1, damage: 16, cooldown: 0.5 },
  guardian_sword: { id: 'guardian_sword', name: 'Kiếm hộ vệ', icon: '⚔️', kind: 'weapon', maxStack: 1, damage: 28, cooldown: 0.5 },
};

/** Base gather power from the held item. Talents add to it: see gatherPowerWith in progression.ts. */
export function gatherPower(held: ItemId | null, kind: NodeKind): number {
  return (held && ITEMS[held].gather?.[kind]) || 1;
}

/** Base weapon damage. Talents scale it: see hitDamage in progression.ts. */
export function weaponDamage(held: ItemId | null): number {
  return (held && ITEMS[held].damage) || FIST.damage;
}

/** Base hit cooldown. Talents scale it: see hitCooldown in progression.ts. */
export function weaponCooldown(held: ItemId | null): number {
  return (held && ITEMS[held].cooldown) || FIST.cooldown;
}

// ---------------------------------------------------------------- Resource nodes

export interface NodeDef {
  kind: NodeKind;
  name: string;
  /** Node hp. Each hit removes `gatherPower` hp and gives drops = removed hp × perPower. */
  maxHp: number;
  blocks: boolean;
  /** Seconds of open-world time before a depleted node regrows. */
  respawnSec: number;
  drops: { item: ItemId; perPower: number }[];
  color: string;
}

export const NODES: Record<NodeKind, NodeDef> = {
  tree: { kind: 'tree', name: 'Cây', maxHp: 20, blocks: true, respawnSec: 300, drops: [{ item: 'wood', perPower: 1 }], color: '#2f6b2f' },
  rock: { kind: 'rock', name: 'Đá', maxHp: 20, blocks: true, respawnSec: 420, drops: [{ item: 'stone', perPower: 1 }], color: '#8a8a8a' },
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
  damage: number; // per attack against players
  attackCooldown: number; // seconds
  aggroRange: number; // tiles
  nightOnly: boolean; // burns in daylight (unless summoned by a boss)
  /** Collision / hit radius. Missing = MONSTER_RADIUS. */
  radius?: number;
  /** Multiplier on `damage` against buildings. Missing = 1. */
  buildingMult?: number;
  /** World boss: special AI and loot (see BOSS_* constants). */
  boss?: boolean;
  /** XP for the killer (boss: for every player with a loot share). */
  xp: number;
  /** chance missing = 1. */
  drops: { item: ItemId; qty: number; chance?: number }[];
  color: string;
}

export const MONSTERS: Record<MonsterKind, MonsterDef> = {
  zombie: {
    kind: 'zombie', name: 'Xác sống', maxHp: 40, speed: 2.0, damage: 8, attackCooldown: 1.0, aggroRange: 25, nightOnly: true, xp: 15,
    drops: [{ item: 'fiber', qty: 2, chance: 0.5 }, { item: 'coin', qty: 1 }], color: '#6b8f5e',
  },
  wolf: {
    kind: 'wolf', name: 'Sói hoang', maxHp: 30, speed: 3.8, damage: 6, attackCooldown: 0.8, aggroRange: 7, nightOnly: false, xp: 10,
    drops: [{ item: 'raw_meat', qty: 2 }, { item: 'coin', qty: 1, chance: 0.5 }], color: '#7d7d86',
  },
  brute: {
    kind: 'brute', name: 'Xác sống khổng lồ', maxHp: 160, speed: 1.6, damage: 18, attackCooldown: 1.5, aggroRange: 20, nightOnly: true,
    radius: 0.5, buildingMult: 3, xp: 60, drops: [{ item: 'coin', qty: 5 }, { item: 'fiber', qty: 3 }], color: '#4d6b45',
  },
  guardian: {
    kind: 'guardian', name: 'Hộ vệ cổ đại', maxHp: 1500, speed: 1.7, damage: 22, attackCooldown: 1.3, aggroRange: 12, nightOnly: false,
    radius: 0.9, boss: true, xp: 400, drops: [], color: '#8c7a5a',
  },
};

// ---------------------------------------------------------------- Buildings (all 1×1 tile)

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
  core: { type: 'core', name: 'Nhà chính', icon: '🏠', maxHp: 1000, cost: { wood: 30, stone: 10 }, blocksPlayer: true, blocksMonster: true, light: 4, spawn: true, unique: true, color: '#c8a060' },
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

/** Order of buildings in the build menu. */
export const BUILD_MENU: BuildingType[] = ['core', 'wall_wood', 'door_wood', 'floor_wood', 'wall_stone', 'chest', 'campfire', 'torch', 'workbench', 'bed', 'spikes', 'tower'];

/** Fraction of cost refunded on demolish (rounded down per item). Cores refund their placement cost only. */
export const DEMOLISH_REFUND = 0.5;

// ---------------------------------------------------------------- Core (home base) levels

export interface CoreLevelDef {
  level: number;
  name: string;
  /** Tiles from the core's tile center where only the owner and their town may build. */
  claimRadius: number;
  maxHp: number;
  /** Cost to upgrade from the previous level to this one. Level 1 = placing the core (BUILDINGS.core.cost). */
  upgradeCost: Cost;
}

export const CORE_LEVELS: CoreLevelDef[] = [
  { level: 1, name: 'Lều gỗ', claimRadius: 8, maxHp: 1000, upgradeCost: {} },
  { level: 2, name: 'Nhà gỗ', claimRadius: 10, maxHp: 1500, upgradeCost: { wood: 100, stone: 40, fiber: 20 } },
  { level: 3, name: 'Nhà gỗ gia cố', claimRadius: 12, maxHp: 2200, upgradeCost: { wood: 200, stone: 120, fiber: 40, coin: 20 } },
  { level: 4, name: 'Nhà đá', claimRadius: 14, maxHp: 3000, upgradeCost: { wood: 250, stone: 300, coin: 60 } },
  { level: 5, name: 'Pháo đài', claimRadius: 16, maxHp: 4000, upgradeCost: { wood: 400, stone: 500, coin: 150, ancient_shard: 3 } },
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
];

export const STATION_NAMES: Record<StationType, string> = {
  workbench: 'Bàn chế tạo',
  campfire: 'Lửa trại',
};
