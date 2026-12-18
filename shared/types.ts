/**
 * Core shared types.
 *
 * World units are tiles: 1 unit = 1 tile.
 * An entity on tile (x, y) covers [x, x+1) × [y, y+1); its center is (x + 0.5, y + 0.5).
 * Players and monsters have float positions (their center), in the same units.
 */

/**
 * Rocky (v3) = gravel / rocky ground around rocky home regions; walkable like grass.
 * DungeonFloor / DungeonWall (2026-12-17): only in dungeon floor maps (dungeon.ts), never in the open world.
 * A wall blocks players and monsters like water (tileBlocked); the floor is walkable.
 */
export const Terrain = { Grass: 0, Water: 1, Sand: 2, Forest: 3, Rocky: 4, DungeonFloor: 5, DungeonWall: 6 } as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export type NodeKind = 'tree' | 'rock' | 'bush';
/**
 * nest_lord = Chúa ổ: a monster nest's boss, out once the nest's guards are all dead (see NestSystem).
 * skeleton, bat, dungeon_lord (2026-12-17): dungeon monsters (dungeon.ts); dungeon_lord is the boss of every dungeon floor.
 */
export type MonsterKind = 'zombie' | 'wolf' | 'brute' | 'guardian' | 'nest_lord' | 'skeleton' | 'bat' | 'dungeon_lord';
export type StationType = 'workbench' | 'campfire';

/** Resource region around a home site (v3): each house sits in one, so players lack different things and trade. */
export type BiomeId = 'forest' | 'rocky' | 'meadow';

/** Hidden treasure chest (rương báu) quality. */
export type TreasureTier = 'common' | 'rare' | 'epic';

export type BuildingType =
  | 'core'
  | 'floor_wood'
  | 'wall_wood'
  | 'door_wood'
  | 'wall_stone'
  | 'chest'
  | 'campfire'
  | 'torch'
  | 'workbench'
  | 'bed'
  | 'spikes'
  | 'tower';

export type ItemId =
  | 'wood'
  | 'stone'
  | 'fiber'
  | 'coin'
  | 'ancient_shard'
  | 'berries'
  | 'raw_meat'
  | 'cooked_meat'
  | 'bandage'
  | 'stone_axe'
  | 'stone_pickaxe'
  | 'spear'
  | 'stone_sword'
  | 'guardian_sword'
  | 'bow'
  | 'arrow'
  | 'water'
  // 2026-12-17: dungeon resource and the three gear sets (gear.ts). Tier 1 Thợ săn, tier 2 Tinh thạch, tier 3 Cổ vương.
  | 'crystal'
  | 'hunter_knife'
  | 'hunter_vest'
  | 'hunter_gloves'
  | 'hunter_boots'
  | 'crystal_hammer'
  | 'crystal_armor'
  | 'crystal_gloves'
  | 'crystal_boots'
  | 'royal_scepter'
  | 'royal_armor'
  | 'royal_gloves'
  | 'royal_boots';

/** Equipment slots (trang bị, gear.ts): weapon (vũ khí), armor (áo giáp), hands (găng tay), feet (giày). */
export type GearPart = 'weapon' | 'armor' | 'hands' | 'feet';
/** Gear set tier: 1 Bộ Thợ săn, 2 Bộ Tinh thạch, 3 Bộ Cổ vương. */
export type GearTier = 1 | 2 | 3;

export type TalentId =
  | 'lumberjack'
  | 'miner'
  | 'forager'
  | 'strength'
  | 'agility'
  | 'toughness'
  | 'vitality'
  | 'iron_stomach'
  | 'endurance'
  | 'regeneration'
  | 'carpenter'
  | 'architect'
  | 'engineer';

/** Learned rank per talent; missing = 0. */
export type TalentRanks = Partial<Record<TalentId, number>>;

export type ChatChannel = 'all' | 'trade' | 'town';

export interface Slot {
  item: ItemId;
  qty: number;
  /** Upgrade level of a tool / weapon / gear piece (nâng cấp, 1..ITEM_MAX_LEVEL; see shop.ts). Missing = 0 = not upgraded. */
  lvl?: number;
}

/** Worn gear (trang bị): one slot per part, qty 1; missing part = nothing worn there. */
export type Equipment = Partial<Record<GearPart, Slot>>;

export type Inventory = (Slot | null)[];

export type Cost = Partial<Record<ItemId, number>>;
