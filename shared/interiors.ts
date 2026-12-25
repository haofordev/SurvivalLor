/**
 * Buildings you walk into (environment and interior rework, 2026-12-23). The user's decisions:
 * - terrain, exteriors and furniture are drawn by code, with slots for image files that replace them later (docs/ART.md);
 * - raiders attack the house itself: at HOUSE_BREACH of its hp they come INSIDE if somebody is inside; with nobody inside they
 *   sense no one and leave. Other outdoor buildings can be destroyed as before;
 * - clean reset once more (world file v7, accounts kept). From v7 on saves are MIGRATED, never dropped (persist.ts).
 * Every number here was chosen by Claude, not approved by the user.
 *
 * ROOMS
 * - A room is a small map of its own (like a dungeon floor): id "hs_<coreId>_<floor>" (player house; floor 0 ground, 1 upstairs,
 *   2 cellar) or "st_<site building id>" (every building of a settlement, city or lone cabin). Terrain RoomFloor / RoomWall /
 *   RoomVoid. Entering, changing floor and leaving each send a fresh `welcome`, with `interior` (InteriorView) inside a room.
 * - Outside, a building is a solid block of Terrain.Building tiles (footprint) with ONE door on its south (+y) or east (+x)
 *   side, the two sides the camera sees. E within DOOR_RANGE of the door's apron tile enters (C2S enter); inside, E near the exit
 *   tile leaves (C2S leave), onto the apron. Roof and walls hide everything; nothing of the inside is drawn outdoors.
 * - Whoever is in a room is not in the open world: no weather, no night stalkers, dry, SHELTER warmth, resources out of reach.
 *   Being in the own house still counts as being home (raids come, the night report works).
 * - Logging out, a restart or the world closing puts a player on the apron tile. Nobody is ever saved inside.
 *
 * PLAYER HOUSE (the `core` building; "Lõi nhà" is now "Nhà")
 * - Footprint HOUSE_FOOT around the core tile, door in the middle of the south side. Level 1..HOUSE_MAX_LEVEL (BuildingState.lvl).
 *   Upgrading (C2S houseUpgrade, at the door or inside) needs HOUSE_LEVELS[to].cost and character level. The outside keeps its
 *   footprint; the inside grows by houseLayout(level, floor).
 * - houseLayout is monotonic: every floor tile of a level is a floor tile of all later levels, at the same coordinates, and tiles
 *   that later become doorways or stairs are reserved from level 1 (houseReserved). So an upgrade never moves or drops an object.
 * - Furniture = ordinary Building records with `room` (and `rot`), kept in world.buildings but in the room's own tile grid. They
 *   are never damaged. Everything of placeWhere 'indoor' | 'both' may stand in a room, 'outdoor' | 'both' outside.
 * - Free at the start: a home chest (the core's storage, HOME_STORAGE slots; can be moved, not removed) and a bed.
 * - Move (C2S furnMove): position and rotation change, contents, level and progress stay. Pick up: like before (demolish refund,
 *   or everything back for `place` structures), refused while something is inside.
 * - roomPlacementError (shared by the ghost and the server): in the floor, no overlap, not on reserved tiles, and every doorway,
 *   the exit, the stairs and the front of every usable object stay reachable on foot.
 * - Electricity: a room's buildings count as standing at the core, so the grid reaches in from outside.
 *
 * ACCESS (HouseAccess, set by the owner in the house panel): who may come in (`visit`), and per guest what they may do:
 *   'visit' look around, 'use' crafting buildings, chests and beds, 'build' place and move furniture. Town members have 'use' as
 *   before; the owner may turn that off (`town`). 'use' and 'build' also cover the owner's outdoor buildings.
 *   A house whose owner is offline can still be visited. Nobody but the owner upgrades or changes access.
 *
 * HOUSE HP
 * - HOUSE_LEVELS[l].hp. Raiders hit it like any building (raidBuildingDamage). Never destroyed: hp stays >= 1.
 * - hp <= HOUSE_BREACH × max: BREACHED. A raider at the door goes in when a living player is in any floor of the house (it appears
 *   at the ground floor's exit tile and hunts them there); with nobody inside it leaves at once. Inside it attacks only people.
 *   It leaves at dawn, when nobody is left inside, or after BREACH_STAY_SEC. At most BREACH_MAX_INSIDE at a time.
 * - Without a guardian online the hp never drops to the breach line (offline cap of lifecycle.ts).
 * - Repair with R at the house (outside near the door, or inside near the exit): HOUSE_REPAIR per 100 hp. No free regeneration.
 *
 * SITE BUILDINGS (NPC homes and workplaces, city buildings)
 * - Generated from the seed: SiteBuilding (sent in the welcome) and a furnished room by purpose and NPC role (server roomgen.ts).
 *   Furniture is static scenery (RoomProp); chests that can be looted stand inside as treasures of that room.
 * - `locked`: needs that key item in the bag to enter (the lab). A building whose owner sleeps can be entered.
 * - NPCs live and work inside (NpcPlace): they walk to the door, disappear inside and are met there (npcAi.ts).
 */
import { BUILDINGS } from './data';
import { CRAFT_STATIONS } from './stations';
import { Terrain, type BuildingType, type Cost, type ItemId } from './types';
import type { BuildingPurpose, NpcRole } from './atlas';

export const DOOR_RANGE = 1.8;
/** Side of a door: 'S' = the +y wall, 'E' = the +x wall (both face the camera). */
export type DoorSide = 'S' | 'E';

/** A building of the world map you can enter (never a player house). Tiles; x, y, w, h = the whole solid footprint. */
export interface SiteBuilding {
  /** "bd<n>"; its room is "st_bd<n>". */
  id: string;
  /** MapLocation id. */
  loc: string;
  purpose: BuildingPurpose;
  /** Shown near the door, e.g. "Lò rèn của Ông Bảo". */
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  side: DoorSide;
  /** The door tile (in the footprint) and the walkable tile in front of it. */
  door: { x: number; y: number };
  apron: { x: number; y: number };
  /** Main NPC role living or working here (sign, look). */
  role?: NpcRole;
  /** Look variant 0..3. */
  look: number;
  /** Architecture (races.ts); missing = human, drawn as before. */
  style?: import('./races').ArchStyle;
  locked?: ItemId;
}

export type FloorStyle = 'wood' | 'stone' | 'tile' | 'dirt' | 'carpet' | 'metal' | 'livingwood' | 'carved' | 'earth' | 'marble' | 'crystal' | 'bone' | 'coral';
export type WallStyle = 'timber' | 'stone' | 'plaster' | 'brick' | 'metal' | 'canvas' | 'livingwood' | 'carved' | 'earth' | 'marble' | 'crystal' | 'bone' | 'coral' | 'gothic';

/** Static furniture of site rooms (scenery). Every kind is drawn by the client (art/furniture.ts). */
export type PropKind =
  | 'bed' | 'table' | 'chair' | 'shelf' | 'bookshelf' | 'wardrobe' | 'rug' | 'lamp' | 'plant' | 'painting' | 'fireplace' | 'crate' | 'barrel' | 'sack'
  | 'counter' | 'shop_shelf' | 'anvil' | 'furnace' | 'workbench' | 'saw_table' | 'loom' | 'alchemy_table' | 'cauldron' | 'stove' | 'enchant_circle' | 'altar'
  | 'weapon_rack' | 'armor_stand' | 'map_table' | 'desk' | 'blackboard' | 'school_desk' | 'medical_bed' | 'medicine_cabinet' | 'locker' | 'machine' | 'console'
  | 'fridge' | 'hay' | 'trough' | 'cell' | 'bench' | 'keg' | 'ship_wheel' | 'net' | 'training_dummy' | 'candles' | 'banner' | 'rubble'
  // Civilizations 2026-12-23 (default size, * = flat, walkable): throne 1×1, statue 1×1, brazier 1×1, crystal_cluster 1×1, basin 2×2, pod_bed 1×2, coffin 1×2,
  // sarcophagus 1×2, bone_pile 1×1, chains 1×1 (wall), sigil 2×2 *, gold_pile 1×1, mushrooms 1×1, gear_machine 2×1, pearl_shell 1×1, coral_growth 1×1, snake_idol 1×1,
  // organ 2×1, mirror 1×1 (wall), long_table 3×1, stage 3×2 *, scales 1×1, star_globe 1×1, scroll_shelf 1×1, vat 1×1, bar 2×1, column 1×1, pool 2×2 * (water in the floor)
  | 'throne' | 'statue' | 'brazier' | 'crystal_cluster' | 'basin' | 'pod_bed' | 'coffin' | 'sarcophagus' | 'bone_pile' | 'chains' | 'sigil' | 'gold_pile' | 'mushrooms'
  | 'gear_machine' | 'pearl_shell' | 'coral_growth' | 'snake_idol' | 'organ' | 'mirror' | 'long_table' | 'stage' | 'scales' | 'star_globe' | 'scroll_shelf' | 'vat' | 'bar'
  | 'column' | 'pool';
export interface RoomProp {
  k: PropKind;
  /** Top-left tile, size in tiles; solid props block. */
  x: number;
  y: number;
  w: number;
  h: number;
  solid: boolean;
  /** Facing: 0 S, 1 W, 2 N, 3 E. */
  rot: 0 | 1 | 2 | 3;
}

export interface InteriorView {
  room: string;
  kind: 'house' | 'site';
  name: string;
  floorStyle: FloorStyle;
  wallStyle: WallStyle;
  /** Tile inside the door: arrive and leave here. The door is drawn in the south wall right below it. */
  exit: { x: number; y: number };
  props: RoomProp[];
  /** Lamps and windows: the room is as bright as this by night (0..1). */
  light: number;
  // ---- houses only
  core?: string;
  owner?: string;
  level?: number;
  floor?: number;
  stairs?: { x: number; y: number; to: number }[];
  /** What the receiver may do here. */
  can?: HouseRight[];
  /** Fund of the house's next level (party.ts), for whoever has 'use' here. */
  fund?: Cost;
  // ---- sites only
  site?: string;
  purpose?: BuildingPurpose;
  /** Architecture and layer of the building: furniture and shell variants, what is seen through the windows. */
  style?: import('./races').ArchStyle;
  layer?: import('./layers').LayerId;
}

// ---------------------------------------------------------------- Access

export type HouseRight = 'visit' | 'use' | 'build';
export interface HouseAccess {
  /** Who may come in besides guests: everybody, the town, nobody. */
  visit: 'all' | 'town' | 'guests';
  /** Town members have 'use' (default true). */
  town: boolean;
  /** Account key → highest right ('build' includes 'use' includes 'visit'). At most HOUSE_GUESTS_MAX. */
  guests: Record<string, HouseRight>;
}
export const HOUSE_GUESTS_MAX = 30;
export const DEFAULT_ACCESS: HouseAccess = { visit: 'town', town: true, guests: {} };
const RIGHT_RANK: Record<HouseRight, number> = { visit: 1, use: 2, build: 3 };

/** May `key` do `right` with what `ownerKey` owns? */
export function hasRight(access: HouseAccess | undefined, ownerKey: string, key: string, sameTown: boolean, right: HouseRight): boolean {
  if (ownerKey === key) return true;
  const a = access ?? DEFAULT_ACCESS;
  let rank = a.visit === 'all' || (a.visit === 'town' && sameTown) ? 1 : 0;
  if (sameTown && a.town) rank = 2;
  const g = Object.prototype.hasOwnProperty.call(a.guests, key) ? a.guests[key] : undefined;
  if (g) rank = Math.max(rank, RIGHT_RANK[g]);
  return rank >= RIGHT_RANK[right];
}

// ---------------------------------------------------------------- Player house

/** Footprint around the core tile: x + dx0 .. x + dx1, y + dy0 .. y + dy1 (5 × 4). */
export const HOUSE_FOOT = { dx0: -2, dx1: 2, dy0: -2, dy1: 1 } as const;
export function houseTiles(core: { x: number; y: number }): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = core.y + HOUSE_FOOT.dy0; y <= core.y + HOUSE_FOOT.dy1; y++) for (let x = core.x + HOUSE_FOOT.dx0; x <= core.x + HOUSE_FOOT.dx1; x++) out.push({ x, y });
  return out;
}
export function houseDoor(core: { x: number; y: number }): { x: number; y: number } {
  return { x: core.x, y: core.y + HOUSE_FOOT.dy1 };
}
export function houseApron(core: { x: number; y: number }): { x: number; y: number } {
  return { x: core.x, y: core.y + HOUSE_FOOT.dy1 + 1 };
}

export const HOUSE_BREACH = 0.4;
export const BREACH_STAY_SEC = 45;
export const BREACH_MAX_INSIDE = 4;
/** Materials per 100 hp repaired (at least 1 of each). */
export const HOUSE_REPAIR: Cost = { wood: 6, stone: 4 };

export interface HouseLevelDef {
  name: string;
  hp: number;
  /** Character level and cost to reach it (level 1: free). */
  level: number;
  cost: Cost;
  /** What it adds, for the panel. */
  adds: string;
}
export const HOUSE_MAX_LEVEL = 8;
/** Index = house level (0 unused). */
export const HOUSE_LEVELS: HouseLevelDef[] = [
  { name: '', hp: 0, level: 0, cost: {}, adds: '' },
  { name: 'Lều gỗ', hp: 600, level: 1, cost: {}, adds: 'Một phòng nhỏ 7 × 5' },
  { name: 'Nhà gỗ nhỏ', hp: 850, level: 4, cost: { wood: 60, stone: 30, fiber: 20 }, adds: 'Phòng chính rộng 9 × 7' },
  { name: 'Nhà gỗ', hp: 1200, level: 9, cost: { wood: 140, stone: 90, copper_ingot: 6, coin: 80 }, adds: 'Thêm phòng phía tây' },
  { name: 'Nhà gạch', hp: 1700, level: 16, cost: { wood: 200, stone: 200, clay: 60, iron_ingot: 12, coin: 250 }, adds: 'Thêm phòng phía đông' },
  { name: 'Nhà hai tầng', hp: 2400, level: 26, cost: { wood: 320, stone: 260, iron_ingot: 20, steel_ingot: 8, coin: 700 }, adds: 'Cầu thang và tầng hai' },
  { name: 'Nhà lớn', hp: 3300, level: 38, cost: { wood: 420, stone: 380, steel_ingot: 20, hard_plate: 8, coin: 1500 }, adds: 'Phòng phía bắc, tầng hai rộng thêm' },
  { name: 'Dinh thự', hp: 4500, level: 52, cost: { wood: 550, stone: 520, arcane_ingot: 12, coin: 3500, relic: 4 }, adds: 'Tầng hai đủ ba phòng' },
  { name: 'Lâu đài nhỏ', hp: 6000, level: 68, cost: { wood: 700, stone: 800, ancient_ingot: 12, coin: 8000, relic: 10 }, adds: 'Tầng hầm' },
];
export function houseLevel(lvl: number | undefined): number {
  return Math.max(1, Math.min(HOUSE_MAX_LEVEL, Math.floor(lvl ?? 1) || 1));
}
export const HOUSE_FLOOR_NAMES = ['Tầng trệt', 'Tầng hai', 'Tầng hầm'];

/** Every floor of a house is a map of this size (tiles); unused parts are RoomVoid. */
export const HOUSE_ROOM_W = 23;
export const HOUSE_ROOM_H = 18;
type Rect = [x0: number, y0: number, x1: number, y1: number];
interface FloorPlan {
  /** First house level with this part. */
  from: number;
  rect: Rect;
}
/** Parts per floor: rooms, and doorways (1-tile gaps in the partition walls). All inclusive. */
const PLAN: FloorPlan[][] = [
  [
    { from: 1, rect: [8, 11, 14, 15] },
    { from: 2, rect: [7, 9, 15, 15] },
    { from: 3, rect: [2, 9, 5, 15] }, { from: 3, rect: [6, 12, 6, 13] },
    { from: 4, rect: [17, 9, 20, 15] }, { from: 4, rect: [16, 12, 16, 13] },
    { from: 6, rect: [7, 2, 15, 7] }, { from: 6, rect: [11, 8, 12, 8] },
  ],
  [
    { from: 5, rect: [7, 9, 15, 15] },
    { from: 6, rect: [2, 9, 5, 15] }, { from: 6, rect: [6, 12, 6, 13] },
    { from: 7, rect: [17, 9, 20, 15] }, { from: 7, rect: [16, 12, 16, 13] },
  ],
  [{ from: 8, rect: [7, 9, 15, 15] }],
];
/** Tile inside the front door (ground floor). */
export const HOUSE_EXIT = { x: 11, y: 15 } as const;
/** Stair tiles: the same place on both floors they join. */
const STAIRS: { from: number; a: number; b: number; x: number; y: number }[] = [
  { from: 5, a: 0, b: 1, x: 15, y: 9 },
  { from: 8, a: 0, b: 2, x: 7, y: 9 },
];
/** Never built on, from level 1 (in the floor or not yet): exit, stairs, doorways and the tiles in front of them. */
const RESERVED: string[][] = [
  ['11,15', '11,14', '10,15', '12,15', '15,9', '14,9', '15,10', '7,9', '8,9', '7,10', '6,12', '6,13', '5,12', '5,13', '7,12', '7,13', '16,12', '16,13', '15,12', '15,13', '17,12', '17,13', '11,8', '12,8', '11,9', '12,9', '11,7', '12,7'],
  ['15,9', '14,9', '15,10', '6,12', '6,13', '5,12', '5,13', '7,12', '7,13', '16,12', '16,13', '15,12', '15,13', '17,12', '17,13'],
  ['7,9', '8,9', '7,10'],
];
export function houseFloors(level: number): number[] {
  return PLAN.map((p, i) => (p.some((r) => r.from <= level) ? i : -1)).filter((i) => i >= 0);
}
export function houseReserved(floor: number, x: number, y: number): boolean {
  return RESERVED[floor]?.includes(`${x},${y}`) ?? false;
}
export function houseStairs(level: number, floor: number): { x: number; y: number; to: number }[] {
  return STAIRS.filter((s) => s.from <= level && (s.a === floor || s.b === floor)).map((s) => ({ x: s.x, y: s.y, to: s.a === floor ? s.b : s.a }));
}
/** Terrain of one floor of a house (HOUSE_ROOM_W × HOUSE_ROOM_H, row-major). */
export function houseLayout(level: number, floor: number): Uint8Array {
  const W = HOUSE_ROOM_W;
  const H = HOUSE_ROOM_H;
  const t = new Uint8Array(W * H).fill(Terrain.RoomVoid);
  for (const { from, rect: [x0, y0, x1, y1] } of PLAN[floor] ?? []) {
    if (from <= level) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) t[y * W + x] = Terrain.RoomFloor;
  }
  ringWalls(t, W, H);
  return t;
}
/** Every void tile touching a floor tile (8 neighbours) becomes a wall. */
export function ringWalls(t: Uint8Array, w: number, h: number): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (t[y * w + x] !== Terrain.RoomVoid) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && t[ny * w + nx] === Terrain.RoomFloor) t[y * w + x] = Terrain.RoomWall;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- Where buildings may stand

export type PlaceWhere = 'outdoor' | 'indoor' | 'both';
const INDOOR = new Set<BuildingType>([
  ...CRAFT_STATIONS, 'home_chest', 'chest', 'bed', 'fridge', 'clay_jar', 'insulated_box', 'water_filter', 'charcoal_filter', 'boiling_pot', 'purifier', 'battery',
  'table', 'chair', 'shelf', 'bookshelf', 'wardrobe', 'rug', 'lamp', 'plant_pot', 'painting', 'fireplace', 'weapon_rack', 'armor_stand', 'trophy',
]);
const BOTH = new Set<BuildingType>(['torch', 'water_barrel']);
export function placeWhere(type: BuildingType): PlaceWhere {
  return BOTH.has(type) ? 'both' : INDOOR.has(type) ? 'indoor' : 'outdoor';
}
/** House level needed before a crafting building may be put in the house (missing = 1). */
export const HOUSE_NEED: Partial<Record<BuildingType, number>> = {
  carpenter_shop: 2, tailor_shop: 2, alchemy_lab: 2, forge: 2, jewel_bench: 3, enchant_table: 3, summon_altar: 4, purifier: 2, fridge: 2,
};
/** Size in tiles at rot 0 (w × h); rot 1 and 3 swap them. Missing = 1 × 1. Outdoor buildings are all 1 × 1. */
export const FURNITURE_SIZE: Partial<Record<BuildingType, [number, number]>> = {
  bed: [1, 2], table: [2, 1], rug: [3, 2], wardrobe: [2, 1], bookshelf: [2, 1], fireplace: [2, 1], home_chest: [2, 1],
  forge: [2, 2], carpenter_shop: [2, 1], tailor_shop: [2, 1], alchemy_lab: [2, 1], cook_station: [2, 1], enchant_table: [2, 2], summon_altar: [2, 2], jewel_bench: [2, 1], workbench: [2, 1],
};
/** Lies on the floor: walked on, other furniture may stand on it (its own layer; rugs do not overlap rugs). */
export const FLAT_FURNITURE = new Set<BuildingType>(['rug']);
/** Hangs on the north or west wall: needs a RoomWall behind it, does not block. */
export const WALL_FURNITURE = new Set<BuildingType>(['painting', 'trophy']);

export function furnitureSize(type: BuildingType, rot = 0): [number, number] {
  const [w, h] = FURNITURE_SIZE[type] ?? [1, 1];
  return rot % 2 ? [h, w] : [w, h];
}
/** Tiles of a building placed at (x, y) (its top-left tile). */
export function furnitureTiles(b: { type: BuildingType; x: number; y: number; rot?: number }): { x: number; y: number }[] {
  const [w, h] = furnitureSize(b.type, b.rot);
  const out: { x: number; y: number }[] = [];
  for (let y = b.y; y < b.y + h; y++) for (let x = b.x; x < b.x + w; x++) out.push({ x, y });
  return out;
}
/** Blocks walking in a room: everything but rugs, wall pieces and lamps' small cousins. */
export function furnitureBlocks(type: BuildingType): boolean {
  return !FLAT_FURNITURE.has(type) && !WALL_FURNITURE.has(type) && type !== 'torch';
}
/** Distance from a float position to the nearest tile rectangle point of a building (use this, not the top-left tile). */
export function furnitureDist(b: { type: BuildingType; x: number; y: number; rot?: number }, px: number, py: number): number {
  const [w, h] = furnitureSize(b.type, b.rot);
  const dx = Math.max(b.x + 0.5 - px, 0, px - (b.x + w - 0.5));
  const dy = Math.max(b.y + 0.5 - py, 0, py - (b.y + h - 0.5));
  return Math.hypot(dx, dy);
}

export interface RoomObject {
  id: string;
  type: BuildingType;
  x: number;
  y: number;
  rot?: number;
}

/**
 * Why `type` may not stand at (x, y, rot) in a house floor, or null. `objects` = what stands on this floor; `ignore` = the object
 * being moved. Rights, cost, house level and limits are checked by the caller.
 */
export function roomPlacementError(level: number, floor: number, objects: Iterable<RoomObject>, type: BuildingType, x: number, y: number, rot: number, ignore?: string): string | null {
  if (placeWhere(type) === 'outdoor') return `${BUILDINGS[type].name} phải đặt ngoài trời`;
  const W = HOUSE_ROOM_W;
  const H = HOUSE_ROOM_H;
  const t = houseLayout(level, floor);
  const at = (tx: number, ty: number) => (tx < 0 || ty < 0 || tx >= W || ty >= H ? Terrain.RoomVoid : t[ty * W + tx]);
  const mine = furnitureTiles({ type, x, y, rot });
  const flat = FLAT_FURNITURE.has(type);
  const wall = WALL_FURNITURE.has(type);
  const list = [...objects].filter((o) => o.id !== ignore);
  for (const c of mine) {
    if (at(c.x, c.y) !== Terrain.RoomFloor) return 'Phải đặt trên sàn nhà';
    if (!flat && !wall && houseReserved(floor, c.x, c.y)) return 'Chừa lối đi: cửa, cầu thang hoặc chỗ sẽ mở phòng mới';
  }
  if (wall && !mine.every((c) => at(c.x, c.y - 1) === Terrain.RoomWall || at(c.x - 1, c.y) === Terrain.RoomWall)) return 'Phải treo sát tường phía bắc hoặc phía tây';
  const layer = (k: BuildingType) => (FLAT_FURNITURE.has(k) ? 0 : WALL_FURNITURE.has(k) ? 2 : 1);
  for (const o of list) {
    if (layer(o.type) !== layer(type)) continue;
    const other = furnitureTiles(o);
    if (mine.some((c) => other.some((d) => d.x === c.x && d.y === c.y))) return `Chỗ này đã có ${BUILDINGS[o.type].name}`;
  }
  if (!furnitureBlocks(type)) return null;
  // Everything stays reachable: walk from the exit (upstairs / cellar: from the stairs).
  const solid = new Uint8Array(W * H);
  for (const c of mine) solid[c.y * W + c.x] = 1;
  for (const o of list) if (furnitureBlocks(o.type)) for (const c of furnitureTiles(o)) solid[c.y * W + c.x] = 1;
  const free = (tx: number, ty: number) => at(tx, ty) === Terrain.RoomFloor && !solid[ty * W + tx];
  const start = floor === 0 ? HOUSE_EXIT : houseStairs(level, floor)[0];
  if (!start) return 'Chưa có tầng này';
  const seen = new Uint8Array(W * H);
  const q = [start.y * W + start.x];
  seen[q[0]] = 1;
  for (let i = 0; i < q.length; i++) {
    const cx = q[i] % W;
    const cy = (q[i] - cx) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = (cy + dy) * W + cx + dx;
      if (!free(cx + dx, cy + dy) || seen[n]) continue;
      seen[n] = 1;
      q.push(n);
    }
  }
  for (const s of houseStairs(level, floor)) if (!seen[s.y * W + s.x]) return 'Chặn mất cầu thang';
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) if (houseReserved(floor, tx, ty) && at(tx, ty) === Terrain.RoomFloor && !seen[ty * W + tx]) return 'Chặn mất lối đi giữa các phòng';
  const touch = (o: { type: BuildingType; x: number; y: number; rot?: number }) =>
    furnitureTiles(o).some((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => free(c.x + dx, c.y + dy) && seen[(c.y + dy) * W + c.x + dx]));
  if (!touch({ type, x, y, rot })) return 'Không có lối đi tới món này';
  for (const o of list) if (furnitureBlocks(o.type) && !touch(o)) return `Chặn mất lối đi tới ${BUILDINGS[o.type].name}`;
  return null;
}

/** Furniture given with a new house. */
export const HOUSE_STARTER: { type: BuildingType; x: number; y: number; rot: 0 | 1 | 2 | 3 }[] = [
  { type: 'home_chest', x: 9, y: 11, rot: 0 },
  { type: 'bed', x: 14, y: 11, rot: 0 },
];

// ---------------------------------------------------------------- Room ids

export function houseRoom(coreId: string, floor: number): string {
  return `hs_${coreId}_${floor}`;
}
export function siteRoom(buildingId: string): string {
  return `st_${buildingId}`;
}
export function parseRoom(id: string): { kind: 'house'; core: string; floor: number } | { kind: 'site'; building: string } | null {
  const h = /^hs_(b\d+)_([0-2])$/.exec(id);
  if (h) return { kind: 'house', core: h[1], floor: Number(h[2]) };
  const s = /^st_(bd\d+)$/.exec(id);
  return s ? { kind: 'site', building: s[1] } : null;
}

/** Build menu, indoors (outdoor list: build.ts BUILD_MENU filtered by placeWhere). */
export const FURNITURE_MENU: BuildingType[] = ['table', 'chair', 'rug', 'lamp', 'shelf', 'bookshelf', 'wardrobe', 'plant_pot', 'painting', 'fireplace', 'weapon_rack', 'armor_stand', 'trophy'];
