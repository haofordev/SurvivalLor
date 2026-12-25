/**
 * Seeded map generation (atlas, 2026-12-18; shared/atlas.ts): a 384 × 384 world with real geography.
 *
 * Stages (each with its own PRNG stream, so a change in one stage does not reshuffle the others):
 * 1. Geography: sea border, a mountain range (Terrain.Mountain core with Rocky foothills and 3 passes), the ruined
 *    city (a 3 × 3 grid of blocks with Pavement streets), a big lake with an island, small lakes, rivers (deep Water in
 *    the middle, Shallow banks) from the mountains to the lake / the sea, regions (forest / mountain / riverlands /
 *    grassland / city / wild) from distance fields and low-frequency noise, terrain painted by region.
 * 2. Big locations: city districts and the hospital (story lair), towns, villages, factory, water plant, mine, radio
 *    tower, research lab (locked, key lab_keycard), passes, the island. Buildings (Gen.site) are closed: a solid block of
 *    Terrain.Building with one door on its S or E side and an apron tile; their furnished inside is roomgen.ts. Settlements are
 *    small street plans (Gen.settle) with dirt paths from every door. Only ruins are open (Wall ring around Floor, Gen.ruin).
 * 3. The world boss lair tile, then the home sites (HOME_MIN_DISTANCE apart, never in the city or a no-build circle).
 * 4. Lairs near homes (LAIR_NEAR_HOME within LAIR_HOME_MIN..LAIR_HOME_RANGE of every home): small hostile places
 *    (caves, ruins, camps, farms) chosen greedily to cover the homes; then camps, farms, cabins, ruins, caves; the
 *    lair count is filled to LAIR_COUNT in hostile places away from homes.
 * 5. Roads (A* between settlements: Road, Pavement in the city); where a road crosses a river it becomes a Bridge
 *    deck; natural fords (Shallow) on every river.
 * 6. NPCs (friendly settlements), chest spot pools (inside buildings: tiles of their room), resource nodes by region, lore
 *    notes. Last of all homes and workplaces, and the names on the buildings (Gen.houses).
 * 7. Checks: everything required is reachable on foot from the spawn (blocking nodes on the way are removed); the
 *    island only by boat; then 2–3 bridges start broken where that keeps everything reachable.
 *
 * Everything is deterministic from the seed (the atlas is not saved; World regenerates it on load).
 *
 * Zones (rework phase 5, 2026-12-22, shared/zones.ts): at the default MAP_W × MAP_H this generator runs at
 * START_MAP × START_MAP for the start zone only; mapgenZones.ts pastes it into the middle of the big map and builds the
 * ring zones, the celestial sea, the zone gates and the zone places around it (generateMap picks).
 *
 * Layers (races rework, 2026-12-23, shared/layers.ts): the full world is WORLD_H rows high. The surface is generated first, exactly
 * as before; mapgenLayers.ts then grows the grid, fills the layer regions below it and adds the links, cities and shrines.
 */
import {
  BIOMES,
  HOME_CLAIM_RADIUS,
  HOME_EDGE_MARGIN,
  HOME_LAIR_MIN,
  HOME_MIN_DISTANCE,
  HOUSE_FOOT,
  LAIR_COUNT,
  LAIR_HOME_MIN,
  LAIR_HOME_RANGE,
  LAIR_NEAR_HOME,
  LAIR_THEMES,
  LORE,
  MAP_H,
  MAP_W,
  NODES,
  NO_BUILD_KINDS,
  NO_BUILD_MARGIN,
  NO_BUILD_NEAR_ENTRANCE,
  ORE_DENSITY,
  PURPOSES,
  REGIONS,
  REGION_CELL,
  REGION_ORDER,
  SEA_EDGE,
  START_MAP,
  SURVIVAL_NODE_DENSITY,
  TREASURES,
  Terrain,
  WORLD_H,
  isSeaWater,
  type BiomeId,
  type BuildingPurpose,
  type DoorSide,
  type ItemId,
  type LairObjective,
  type LairTheme,
  type LayerLink,
  type LocationKind,
  type MapLocation,
  type NodeKind,
  type NpcRole,
  type RegionId,
  type SiteBuilding,
  type TreasureTier,
  type ZoneId,
  npcPersona,
  zoneAt,
  zonedMap,
} from '../../shared/index';
import { generateLayeredWorld } from './mapgenLayers';
import { generateZoneWorld } from './mapgenZones';
import { npcNames } from './npcNames';
import type { Atlas, AtlasBuilding, BridgeSite, LairSite, LayerSpot, NoteSite, NpcSite, SpotTile, Tile } from './atlasTypes';
import { generateSiteRoom } from './roomgen';

export type { Tile } from './atlasTypes';

/** Bump when generation changes in a way that moves things (saved with the world; a mismatch is logged on load). */
export const MAPGEN_VERSION = 5;

/** Deterministic PRNG in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1). */
export function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

/** Fractal value noise, normalized to [0, 1). */
export function fbm(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 1013) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

// ---------------------------------------------------------------- Types

/** A pre-computed place for a player's home core (tile) with its resource biome. owner = account key (lower-case). */
export interface HomeSite {
  x: number;
  y: number;
  biome: BiomeId;
  owner: string | null;
}

/** Read-only terrain access (World implements it; so does the generator's own array). In-bounds tiles only. */
export interface TerrainView {
  readonly w: number;
  readonly h: number;
  terrainAt(tx: number, ty: number): Terrain;
}

/** Node access used when changing nodes around a site. */
export interface NodeStore {
  kindAt(tx: number, ty: number): NodeKind | null;
  remove(tx: number, ty: number): void;
  add(kind: NodeKind, tx: number, ty: number): void;
}

export interface GeneratedMap {
  w: number;
  h: number;
  /** Terrain values (see Terrain), row-major. */
  terrain: Uint8Array;
  nodes: { kind: NodeKind; x: number; y: number }[];
  /** Fallback spawn point (the friendly town's square, a tile center): players live at their home core. */
  spawn: { x: number; y: number };
  /** World boss (Hộ vệ cổ đại) lair tile. */
  lair: Tile;
  /** Home sites, all unowned. */
  sites: HomeSite[];
  /** @deprecated Nests are gone (lairs: atlas.lairs). Always empty; kept until nests.ts is removed. */
  nests: Tile[];
  atlas: Atlas;
  /** Region index (REGION_ORDER) of every tile (nodes.ts regrowth, ecology). */
  tileRegions: Uint8Array;
}

// ---------------------------------------------------------------- Small helpers

/** Distance between two tiles (tile centers). */
export function tileDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

/** Smallest distance from tile (x, y) to any of the tiles (tile centers; Infinity if none). */
export function minTileDist(x: number, y: number, list: readonly Tile[]): number {
  let best = Infinity;
  for (const t of list) best = Math.min(best, tileDist(x, y, t.x, t.y));
  return best;
}

/** Not deep water / shallow water / sea. */
export function isLand(t: Terrain): boolean {
  return t !== Terrain.Water && t !== Terrain.Shallow;
}

/** Players can stand here without a boat (Water, Mountain, walls, broken bridges block). */
export function walkableTerrain(t: Terrain): boolean {
  return (
    t !== Terrain.Water &&
    t !== Terrain.Mountain &&
    t !== Terrain.Wall &&
    t !== Terrain.DungeonWall &&
    t !== Terrain.BrokenBridge &&
    t !== Terrain.Building &&
    !layerSolid(t)
  );
}

/** Blocking terrain that only exists in the layers. */
export function layerSolid(t: number): boolean {
  return t === Terrain.Chasm || t === Terrain.Crystal || t === Terrain.RootWall || t === Terrain.CarvedWall;
}

/** Natural ground that only exists in the layers. */
function layerGround(t: number): boolean {
  return t === Terrain.Platform || t === Terrain.Seabed || t === Terrain.Moss || t === Terrain.CaveFloor || t === Terrain.Marble || t === Terrain.Corrupt;
}

/** Ground a home core, structure or node may stand on (shared buildableTerrain minus DungeonFloor). */
export function groundTerrain(t: Terrain): boolean {
  return t === Terrain.Grass || t === Terrain.Sand || t === Terrain.Forest || t === Terrain.Rocky || t === Terrain.Farmland || layerGround(t);
}

/** Share of tiles within radius r of (x, y) that are walkable land (out of bounds counts as water). */
export function landShare(v: TerrainView, x: number, y: number, r: number): number {
  let land = 0;
  let total = 0;
  const r2 = r * r;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      total++;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < v.w && ny < v.h) {
        const t = v.terrainAt(nx, ny);
        if (isLand(t) && walkableTerrain(t)) land++;
      }
    }
  }
  return total ? land / total : 0;
}

/** Ground a house needs around its core tile: footprint (HOUSE_FOOT), the apron below its door and one free tile around. */
export const HOUSE_CLEAR = { dx0: HOUSE_FOOT.dx0 - 1, dx1: HOUSE_FOOT.dx1 + 1, dy0: HOUSE_FOOT.dy0 - 1, dy1: HOUSE_FOOT.dy1 + 2 } as const;

/** Terrain rules for a home site: edge margin, HOUSE_CLEAR all plain ground, mostly walkable land around. */
export function siteTerrainOk(v: TerrainView, x: number, y: number): boolean {
  const m = HOME_EDGE_MARGIN;
  if (x < m || y < m || x >= v.w - m || y >= v.h - m) return false;
  for (let dy = HOUSE_CLEAR.dy0; dy <= HOUSE_CLEAR.dy1; dy++) {
    for (let dx = HOUSE_CLEAR.dx0; dx <= HOUSE_CLEAR.dx1; dx++) if (!groundTerrain(v.terrainAt(x + dx, y + dy))) return false;
  }
  return landShare(v, x, y, 6) >= 0.8;
}

/** Fresh water (river / lake / shallow, not the sea) next to (8-neighbourhood) land tile (x, y). */
export function isLakeShore(v: TerrainView, x: number, y: number): boolean {
  if (!isLand(v.terrainAt(x, y))) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= v.w || ny >= v.h) continue;
      if (!isLand(v.terrainAt(nx, ny)) && !isSeaWater(nx, ny, v.w, v.h)) return true;
    }
  }
  return false;
}

const TERRAIN_OF: Record<'grass' | 'forest' | 'sand' | 'rocky', Terrain> = {
  grass: Terrain.Grass,
  forest: Terrain.Forest,
  sand: Terrain.Sand,
  rocky: Terrain.Rocky,
};

/**
 * The terrain of tile (x, y) fits node `kind`: NodeDef.on ('shore' = fresh water shore), or for trees / rocks / bushes
 * (no `on`) their usual ground: trees and bushes on grass / forest, rocks on rocky / grass / sand.
 */
export function nodeTerrainFits(v: TerrainView, kind: NodeKind, x: number, y: number): boolean {
  const t = v.terrainAt(x, y);
  const ground = NODES[kind].ground;
  if (ground) return ground.includes(t);
  if (!groundTerrain(t) || t === Terrain.Farmland) return false;
  const on = NODES[kind].on ?? (kind === 'rock' ? ['rocky', 'grass', 'sand'] : ['grass', 'forest']);
  for (const o of on) {
    if (o === 'shore' ? isLakeShore(v, x, y) : t === TERRAIN_OF[o]) return true;
  }
  return false;
}

/** Node kinds generated by SURVIVAL_NODE_DENSITY. */
export const SURVIVAL_KINDS = Object.keys(SURVIVAL_NODE_DENSITY) as NodeKind[];
/** Survival nodes (and regrowth) stay this far from home sites. */
export const SURVIVAL_NODE_SITE_GAP = HOME_CLAIM_RADIUS + 1;

const R_FOREST = REGION_ORDER.indexOf('forest');
const R_MOUNTAIN = REGION_ORDER.indexOf('mountain');
const R_RIVER = REGION_ORDER.indexOf('riverlands');
const R_GRASS = REGION_ORDER.indexOf('grassland');
const R_CITY = REGION_ORDER.indexOf('city');
const R_WILD = REGION_ORDER.indexOf('wild');

/**
 * Tree / rock / bush density (nodes per 100 land tiles) of a region: home biomes for forest, mountain (rocky),
 * grassland (meadow); riverlands and wild their own mix; the city almost none. Ore veins: ORE_DENSITY in the mountains.
 */
export function regionNodeDensity(region: RegionId, kind: NodeKind): number {
  if (kind === 'iron_vein' || kind === 'copper_vein') return region === 'mountain' ? (ORE_DENSITY[kind] ?? 0) : 0;
  const table: Partial<Record<NodeKind, number>> =
    region === 'forest'
      ? BIOMES.forest.nodes
      : region === 'mountain'
        ? BIOMES.rocky.nodes
        : region === 'grassland'
          ? BIOMES.meadow.nodes
          : region === 'riverlands'
            ? { tree: 4, rock: 1, bush: 7 }
            : region === 'wild'
              ? { tree: 6, rock: 2.5, bush: 4 }
              : { tree: 0.4, rock: 0.2, bush: 0.6 };
  return table[kind] ?? 0;
}

/** Biome (resource rules) of a home site in a region. */
export function regionBiome(region: RegionId): BiomeId {
  return REGIONS[region].biome ?? (region === 'mountain' ? 'rocky' : 'meadow');
}

// ---------------------------------------------------------------- Tuning

const CITY_BLOCK = 22;
const CITY_STREET = 4;
const CITY_BLOCKS = 3;
const CITY_SIZE = CITY_STREET + CITY_BLOCKS * (CITY_BLOCK + CITY_STREET);
const LAKE_R_MIN = 22;
const LAKE_R_EXTRA = 5;
const ISLAND_R = 6;
const SMALL_LAKES = 6;
const PASS_COUNT = 3;
const MAX_HOME_SITES = 22;
/** Fewer home sites than this: uncovered ones (too few lairs around) are kept anyway. */
const MIN_HOME_SITES = 12;
/** Boss lair: this far from the spawn, homes keep HOME_LAIR_MIN (+ margin). */
const BOSS_MIN_SPAWN = 70;
/** Fewer bridges than this after the roads: extraBridges adds straight ones. */
const MIN_BRIDGES = 4;
const BOSS_HOME_GAP = HOME_LAIR_MIN + 8;
const LAIR_APART = 16;
const ROAD_HOME_GAP = 4;

// Occupancy flags.
export const OCC_LOC = 1; // inside a stamped location (no other location, no home)
export const OCC_BLD = 2; // building footprint (walls + floor)
export const OCC_KEEP = 4; // keep free of nodes (door aprons, entrances, NPCs, chest spots, plazas)
export const OCC_ROAD = 8;
export const OCC_NOBLOCK = 16; // no blocking node (settlement grounds, passes, home surroundings)

// Water kinds.
export const WK_SEA = 1;
export const WK_RIVER = 2;
export const WK_LAKE = 3;

export const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export interface Loc {
  loc: MapLocation;
  /** Open ruins. */
  buildings: AtlasBuilding[];
  /** Closed buildings with a room inside. */
  sites: SiteBuilding[];
  /** Free walkable tiles of the place for NPCs / chests (filled while stamping). */
  open: Tile[];
  /** Lair entrance candidates (filled while stamping) with the theme they suit. */
  lairSpots: { x: number; y: number; theme: LairTheme }[];
}

interface River {
  pts: { x: number; y: number }[];
}

const NAMES = {
  town: ['Bến Đò', 'Phú Lộc', 'Tân An', 'Thạch Hà', 'An Khê', 'Hòa Bình', 'Gò Sim'],
  village: ['Cây Đa', 'Đá Mài', 'Bờ Tre', 'Suối Mơ', 'Gò Mây', 'Ba Cây Gạo', 'Hạ Lũng', 'Nước Trong'],
  camp: ['Ven Suối', 'Đồi Thông', 'Lửa Hồng', 'Người Về', 'Bến Gió', 'Cuối Đường', 'Rừng Dẻ', 'Đá Đen', 'Hy Vọng', 'Ánh Sáng', 'Sương Sớm', 'Gốc Si', 'Bãi Lau', 'Mặt Trời'],
  cave: ['Dơi', 'Gió Hú', 'Đá Trắng', 'Sói Xám', 'Nước Ngầm', 'Rồng Ngủ', 'Thạch Nhũ', 'Bóng Tối', 'Mắt Mèo', 'Đá Vôi', 'Rêu Xanh', 'Tiếng Vọng'],
  farm: ['Ông Bảy', 'Hoa Cải', 'Đồng Vàng', 'Bò Sữa', 'Lúa Mới', 'Cánh Đồng Xanh', 'Hướng Dương', 'Bà Tám', 'Gió Nam'],
  cabin: ['Thợ Săn', 'Bên Suối', 'Gỗ Thông', 'Ông Già', 'Cuối Rừng', 'Lá Phong', 'Sương Mù', 'Kiểm Lâm', 'Cây Sồi', 'Tổ Quạ'],
  ruin: ['Đền Cổ', 'Tháp Canh', 'Thành Cũ', 'Chùa Hoang', 'Nhà Thờ Đổ', 'Lâu Đài Đá', 'Trạm Gác', 'Cổng Đá', 'Miếu Cũ', 'Pháo Đài Cũ', 'Dinh Thự', 'Kho Lương'],
  pass: ['Gió', 'Mây', 'Đá Lở', 'Sói', 'Ải Bắc'],
  bridge: ['Sắt', 'Gỗ', 'Đá', 'Cũ', 'Treo', 'Làng', 'Phao', 'Trắng', 'Đỏ', 'Mới', 'Bến', 'Đôi'],
  npc: [
    'Bà Lan', 'Chú Tư', 'Cô Hạnh', 'Ông Sáu', 'Anh Minh', 'Chị Thu', 'Bác Hùng', 'Cô Mai', 'Anh Tuấn', 'Ông Ba', 'Chị Hoa', 'Chú Bảy',
    'Bà Năm', 'Anh Khoa', 'Cô Linh', 'Bác Tâm', 'Ông Lực', 'Chị Ngọc', 'Anh Dũng', 'Cô Vy', 'Chú Phát', 'Bà Út',
  ],
  // The three NPC pools only keep the random streams of older versions in step (a repeat takes a number from the
  // stream): every NPC gets its real, unique name at the end (namePeople, npcNames.ts).
  settler: [
    'Cô Thắm', 'Chú Lâm', 'Bác Quý', 'Anh Toàn', 'Chị Xuân', 'Ông Kha', 'Cô Diệp', 'Anh Lộc', 'Bà Thơm', 'Chú Nghĩa', 'Chị Loan', 'Anh Phong',
  ],
  guardsman: [
    'Anh Cường', 'Anh Sơn', 'Chị Trinh', 'Anh Hải', 'Anh Long', 'Chị Yến', 'Anh Vũ', 'Anh Thắng', 'Chị Quyên', 'Anh Đạt', 'Anh Bình', 'Anh Trung',
  ],
};

const TOWN_R = 19;
const VILLAGE_R = 16;
const CAMP_R = 7;
/** A building to place: purpose, footprint, whose it is. */
export interface SiteSpec {
  p: BuildingPurpose;
  w: number;
  h: number;
  role?: NpcRole;
}
const B = (p: BuildingPurpose, w: number, h: number, role?: NpcRole): SiteSpec => ({ p, w, h, role });
/** In order of importance: the first two stand at the square. */
const TOWN_BUILDINGS: SiteSpec[] = [
  B('house', 6, 5, 'elder'), B('community', 8, 6, 'innkeeper'), B('clinic', 6, 5, 'medic'), B('shop', 6, 5, 'trader'), B('workshop', 6, 5, 'smith'), B('community', 6, 4, 'quest'),
  B('police', 6, 5, 'guard'), B('workshop', 6, 5, 'carpenter'), B('shop', 5, 5, 'cook'), B('house', 5, 5, 'alchemist'), B('community', 8, 6, 'instructor'), B('house', 5, 5, 'enchanter'),
  B('workshop', 6, 4, 'engineer'), B('house', 5, 5, 'summoner'), B('farmhouse', 6, 5, 'farmer'), B('house', 5, 4, 'explorer'), B('house', 5, 4, 'scout'), B('cabin', 5, 4, 'hunter'),
];
const GHOST_TOWN: SiteSpec[] = [
  B('clinic', 6, 5), B('shop', 6, 5), B('community', 8, 6), B('police', 8, 6), B('house', 5, 5), B('warehouse', 7, 6), B('school', 8, 6), B('house', 5, 4), B('workshop', 6, 5), B('house', 6, 5), B('apartment', 7, 6),
];
const VILLAGE_BUILDINGS: SiteSpec[] = [
  B('house', 6, 5, 'elder'), B('community', 7, 5, 'innkeeper'), B('clinic', 5, 4, 'medic'), B('shop', 5, 4, 'trader'), B('community', 5, 4, 'quest'), B('farmhouse', 6, 5, 'farmer'), B('workshop', 5, 4, 'carpenter'),
  B('shop', 5, 4, 'cook'), B('community', 7, 5, 'instructor'), B('police', 5, 4, 'guard'), B('workshop', 5, 4, 'engineer'), B('barn', 6, 5),
];
const GHOST_VILLAGE: SiteSpec[] = [B('community', 6, 5), B('farmhouse', 6, 5), B('house', 5, 4), B('barn', 6, 5), B('house', 5, 5), B('workshop', 5, 4), B('house', 5, 4)];
/** Tents of the three friendly camps (their people: npcsPlace, settlersPlace, NEWCOMERS.camps). */
const CAMP_TENTS: NpcRole[][] = [
  ['quest', 'scout', 'explorer', 'guard'],
  ['quest', 'trader', 'medic', 'cook', 'guard'],
  ['quest', 'smith', 'scout', 'explorer', 'guard'],
];
/** Zone outposts: these, then a building for each newcomer (NEWCOMERS.outposts) that still fits. */
export const OUTPOST_BUILDINGS: SiteSpec[] = [B('shop', 5, 4, 'trader'), B('clinic', 5, 4, 'medic'), B('workshop', 5, 4, 'smith'), B('police', 5, 4, 'guard'), B('community', 5, 4, 'quest')];
/** City buildings: usual footprint. */
const CITY_BUILDING: Partial<Record<BuildingPurpose, [number, number]>> = {
  apartment: [7, 6], house: [6, 5], shop: [6, 5], school: [8, 7], warehouse: [8, 7], workshop: [7, 5], power_station: [7, 6], clinic: [7, 5],
  supermarket: [14, 8], police: [12, 7], factory: [15, 8], mall: [17, 8],
};
/** They spend their working hours outdoors whatever their building. */
const OUTDOOR_WORK = new Set<NpcRole>(['guard', 'hunter', 'farmer', 'scout', 'quest']);
/** Whose building somebody without an own one shares. */
const HOUSEMATES: Partial<Record<NpcRole, NpcRole[]>> = {
  scout: ['explorer', 'guard', 'quest'], explorer: ['scout', 'quest'], hunter: ['scout', 'guard', 'quest'], cook: ['innkeeper', 'quest'], innkeeper: ['cook'], farmer: ['elder', 'quest'], engineer: ['smith', 'guard'],
};
/** {n} the owner's name, {l} the place's. */
const SITE_NAMES: Record<NpcRole, string> = {
  trader: 'Cửa hàng của {n}', quest: 'Nhà việc chung của {n}', medic: 'Trạm xá của {n}', smith: 'Lò rèn của {n}', scout: 'Trạm trinh sát của {n}', radio: 'Phòng phát sóng của {n}', elder: 'Nhà trưởng làng {n}',
  guard: 'Trạm gác {l}', hunter: 'Nhà thợ săn {n}', farmer: 'Nhà nông của {n}', engineer: 'Xưởng máy của {n}', innkeeper: 'Quán trọ của {n}', carpenter: 'Xưởng mộc của {n}', alchemist: 'Phòng thuốc của {n}',
  cook: 'Quán ăn của {n}', instructor: 'Võ đường của {n}', explorer: 'Nhà thám hiểm {n}', captain: 'Nhà thuyền của {n}', enchanter: 'Phòng phù phép của {n}', summoner: 'Điện triệu hồi của {n}',
};
/** Signs of the deserted buildings, by purpose. */
const DESERTED: Partial<Record<BuildingPurpose, string[]>> = {
  shop: ['Tạp hóa Kim Anh', 'Tiệm may Hồng Phúc', 'Hiệu sách Tri Thức', 'Tiệm giày Thành Đạt', 'Cửa hàng điện máy Hòa Phát', 'Tiệm bánh Sao Mai'],
  apartment: ['Chung cư A1', 'Chung cư B2', 'Chung cư C3', 'Chung cư Hoa Mai', 'Chung cư Bình An', 'Tập thể Cơ khí'],
  clinic: ['Nhà thuốc An Khang', 'Phòng khám Tâm Đức', 'Trạm xá cũ'],
  workshop: ['Xưởng sửa xe', 'Gara Tiến Phát', 'Xưởng cơ khí nhỏ', 'Xưởng mộc cũ'],
  warehouse: ['Kho hàng số 1', 'Kho hàng số 2', 'Kho vận Tân Thịnh', 'Kho vật tư'],
  school: ['Trường Tiểu học Hoa Sen', 'Trường Trung học Tân Thịnh', 'Trường làng cũ'],
  police: ['Đồn cảnh sát', 'Trạm công an cũ'],
  supermarket: ['Siêu thị Tân Thịnh'],
  mall: ['Trung tâm thương mại Tân Thịnh'],
};

/** Radius of a dock once its captain lives there. */
const DOCK_RADIUS = 4;
/** Rework phase 7: who joins which settlement on top of the older NPCs (shared/npcSocial.ts). An instructor in the start
 *  town and village and in six of the nine outposts, so there is one near every stage of levels 1–100. */
const NEWCOMERS: { town: NpcRole[]; village: NpcRole[]; camps: NpcRole[][]; outposts: Partial<Record<ZoneId, NpcRole[]>> } = {
  town: ['carpenter', 'alchemist', 'cook', 'instructor', 'enchanter', 'summoner', 'explorer'],
  village: ['carpenter', 'cook', 'instructor'],
  camps: [['explorer'], ['cook'], ['explorer']],
  outposts: {
    greenwood: ['carpenter', 'hunter', 'instructor'],
    stonefall: ['enchanter', 'explorer', 'engineer', 'instructor'],
    swamp: ['alchemist', 'hunter', 'summoner'],
    frozen: ['cook', 'instructor', 'innkeeper'],
    desert: ['explorer', 'enchanter', 'innkeeper'],
    coast: ['captain', 'cook', 'carpenter', 'instructor'],
    volcano: ['enchanter', 'instructor', 'engineer'],
    shadow: ['summoner', 'alchemist', 'explorer'],
    celestial: ['instructor', 'enchanter', 'captain', 'summoner'],
  },
};

const DESC: Record<LocationKind, string> = {
  city: 'Thành phố đổ nát đầy xác sống. Nhiều đồ quý nhưng rất nguy hiểm.',
  district: 'Một khu của thành phố hoang.',
  town: 'Thị trấn bỏ hoang, cống ngầm bị quái chiếm.',
  village: 'Ngôi làng bỏ hoang, nhà cửa đổ nát.',
  camp: 'Trại cũ bị quái chiếm.',
  cave: 'Hang tối, bên trong vọng ra tiếng động lạ.',
  mine: 'Mỏ quặng bỏ hoang dưới chân núi. Đường hầm còn sâu.',
  factory: 'Nhà máy cũ, máy móc gỉ sét, nhiều vật tư.',
  hospital: 'Bệnh viện nơi dịch bệnh bùng phát. Tầng hầm bị niêm phong.',
  lab: 'Phòng thí nghiệm khóa chặt. Cửa chỉ mở bằng thẻ từ.',
  water_plant: 'Nhà máy lọc nước bên bờ nước. Còn vật liệu lọc.',
  farm: 'Trang trại bỏ hoang, ruộng còn đất tốt.',
  cabin: 'Căn nhà gỗ nhỏ giữa rừng, có thể còn đồ tiếp tế.',
  radio_tower: 'Trạm phát sóng trên đồi, vẫn có người giữ trạm.',
  ruin: 'Tàn tích của một thời đã mất.',
  bridge: 'Cây cầu bắc qua sông.',
  pass: 'Lối đi hẹp xuyên qua dãy núi.',
  island: 'Hòn đảo giữa hồ, chỉ tới được bằng thuyền.',
  waystone: 'Cột đá cổ khắc ký tự sáng. Chạm vào để ghi nhớ, rồi dịch chuyển giữa các cột đã nhớ.',
  outpost: 'Tiền đồn của người sống sót: lính gác, thương nhân, thầy thuốc, thợ rèn.',
  zone_boss: 'Hang của chúa vùng. Chỉ nên tới khi đủ mạnh.',
  dock: 'Bến thuyền nhỏ. Có thuyền thì ra biển được.',
  zone_gate: 'Cổng đá giữa hai vùng. Chưa đủ cấp thì không qua được.',
  capital: 'Kinh thành của một tộc.',
  shrine: 'Miếu thờ một vị thần.',
};

const RESOURCES: Partial<Record<LocationKind, string[]>> = {
  city: ['Phế liệu', 'Thuốc', 'Đồ hộp'],
  district: ['Phế liệu', 'Đồ hộp'],
  mine: ['Đá', 'Quặng sắt', 'Quặng đồng'],
  factory: ['Phế liệu', 'Quặng sắt'],
  hospital: ['Thuốc', 'Băng gạc'],
  water_plant: ['Nước', 'Cát', 'Sỏi'],
  farm: ['Quả mọng', 'Hạt giống'],
  cabin: ['Gỗ', 'Thảo dược'],
  cave: ['Đá', 'Nấm'],
  island: ['Gỗ', 'Cá'],
  pass: ['Đá', 'Quặng sắt'],
};

// ---------------------------------------------------------------- The generator

export class Gen {
  readonly w: number;
  readonly h: number;
  readonly ter: Uint8Array;
  readonly wk: Uint8Array;
  readonly occ: Uint8Array;
  readonly region: Uint8Array;
  readonly ridgeD: Float32Array;
  readonly ridgeT: Float32Array;
  readonly view: TerrainView;
  ridge: { x: number; y: number }[] = [];
  passes: { x: number; y: number; dx: number; dy: number }[] = [];
  city = { x: 0, y: 0, s: CITY_SIZE };
  lake = { x: 0, y: 0, r: 0 };
  island = { x: 0, y: 0, r: ISLAND_R };
  rivers: River[] = [];
  locs: Loc[] = [];
  homes: Tile[] = [];
  homeRegions: RegionId[] = [];
  lairs: LairSite[] = [];
  boss: Tile = { x: 0, y: 0 };
  spawn: Tile = { x: 0, y: 0 };
  noBuild: { x: number; y: number; r: number }[] = [];
  bridges: BridgeSite[] = [];
  npcs: NpcSite[] = [];
  notes: NoteSite[] = [];
  links: LayerLink[] = [];
  spots: LayerSpot[] = [];
  chestSpots = {} as Record<TreasureTier, SpotTile[]>;
  /** Node kind index + 1 per tile (0 = none). */
  readonly nodes: Uint8Array;
  readonly usedNames = new Map<string, number>();
  nextBuilding = 1;
  /** Friendly camps stamped so far (CAMP_TENTS). */
  camps = 0;
  /** Places taken away again (mapgenLayers.ts makeRoom): ids go on counting past them. */
  gone = { locs: 0, lairs: 0 };
  /** Tiles reached only by boat (the lake island; zone worlds add the celestial islands). */
  boatOnly: (x: number, y: number) => boolean = (x, y) => Math.hypot(x + 0.5 - this.island.x, y + 0.5 - this.island.y) < this.island.r + 2;

  constructor(
    readonly seed: number,
    w: number,
    h: number,
  ) {
    this.w = w;
    this.h = h;
    const n = w * h;
    this.ter = new Uint8Array(n).fill(Terrain.Grass);
    this.wk = new Uint8Array(n);
    this.occ = new Uint8Array(n);
    this.region = new Uint8Array(n).fill(R_WILD);
    this.ridgeD = new Float32Array(n);
    this.ridgeT = new Float32Array(n);
    this.nodes = new Uint8Array(n);
    this.view = { w, h, terrainAt: (x, y) => this.ter[y * w + x] as Terrain };
    for (const k of Object.keys(TREASURES) as TreasureTier[]) this.chestSpots[k] = [];
  }

  rng(salt: number): () => number {
    return mulberry32((this.seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0);
  }

  idx(x: number, y: number): number {
    return y * this.w + x;
  }

  inb(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  t(x: number, y: number): Terrain {
    return this.ter[y * this.w + x] as Terrain;
  }

  set(x: number, y: number, t: Terrain): void {
    if (this.inb(x, y)) this.ter[y * this.w + x] = t;
  }

  edgeDist(x: number, y: number): number {
    return Math.min(x, y, this.w - 1 - x, this.h - 1 - y);
  }

  name(pool: keyof typeof NAMES, rng: () => number): string {
    const list = NAMES[pool];
    const used = this.usedNames.get(pool) ?? 0;
    // Deterministic shuffle by the pool's own stream: take names in a seeded order, then numbered repeats.
    if (used < list.length) {
      const order = list.map((_, i) => i);
      const r = mulberry32((this.seed ^ (pool.length * 7919 + pool.charCodeAt(0))) >>> 0);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      this.usedNames.set(pool, used + 1);
      return list[order[used]];
    }
    this.usedNames.set(pool, used + 1);
    return `${list[Math.floor(rng() * list.length)]} ${Math.floor(used / list.length) + 1}`;
  }

  // ---------------------------------------------------------------- 1. Geography

  coreW(t: number): number {
    const taper = Math.min(1, t / 0.1, (1 - t) / 0.1);
    return (4.5 + 4.5 * valueNoise(t * 6, 0.5, this.seed + 31)) * Math.max(0.25, taper);
  }

  footW(x: number, y: number): number {
    return 14 + 12 * fbm(x / 28, y / 28, this.seed + 37, 2);
  }

  /** Nearest point of the ridge polyline: distance, param t (0..1) and the point. */
  ridgeNearest(x: number, y: number): { d: number; t: number; px: number; py: number } {
    const pts = this.ridge;
    let total = 0;
    const lens: number[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      lens.push(l);
      total += l;
    }
    let best = { d: Infinity, t: 0, px: 0, py: 0 };
    let acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const l2 = vx * vx + vy * vy || 1;
      const u = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / l2));
      const px = a.x + vx * u;
      const py = a.y + vy * u;
      const d = Math.hypot(x - px, y - py);
      if (d < best.d) best = { d, t: (acc + u * lens[i]) / total, px, py };
      acc += lens[i];
    }
    return best;
  }

  ridgeAt(t: number): { x: number; y: number; dx: number; dy: number } {
    const pts = this.ridge;
    const lens: number[] = [];
    let total = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      lens.push(l);
      total += l;
    }
    let want = t * total;
    for (let i = 0; i < lens.length; i++) {
      if (want <= lens[i] || i === lens.length - 1) {
        const u = Math.min(1, want / lens[i]);
        const a = pts[i];
        const b = pts[i + 1];
        return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, dx: (b.x - a.x) / lens[i], dy: (b.y - a.y) / lens[i] };
      }
      want -= lens[i];
    }
    return { x: pts[0].x, y: pts[0].y, dx: 1, dy: 0 };
  }

  isCore(i: number): boolean {
    return this.ridgeD[i] < this.coreW(this.ridgeT[i]);
  }

  geography(): void {
    const { w, h, seed } = this;
    const rng = this.rng(1);
    // Ridge: 5 control points across the map with sideways wiggle; ends kept 60 from the edge.
    const ang = rng() * Math.PI;
    const cx = w / 2 + (rng() - 0.5) * 80;
    const cy = h / 2 + (rng() - 0.5) * 80;
    const len = 210 + rng() * 50;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const clamp = (v: number, hi: number) => Math.max(60, Math.min(hi - 60, v));
    for (let i = 0; i < 5; i++) {
      const f = i / 4 - 0.5;
      const side = i === 0 || i === 4 ? 0 : (rng() - 0.5) * 50;
      this.ridge.push({ x: clamp(cx + ux * len * f - uy * side, w), y: clamp(cy + uy * len * f + ux * side, h) });
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const r = this.ridgeNearest(x + 0.5, y + 0.5);
        const i = y * w + x;
        this.ridgeD[i] = r.d + (valueNoise(x / 4, y / 4, seed + 33) - 0.5) * 2.4 + (fbm(x / 14, y / 14, seed + 35, 2) - 0.5) * 9;
        this.ridgeT[i] = r.t;
      }
    }
    // Passes across the range.
    for (let k = 0; k < PASS_COUNT; k++) {
      const t = (k + 1) / (PASS_COUNT + 1) + (rng() - 0.5) * 0.08;
      const p = this.ridgeAt(t);
      this.passes.push({ x: p.x, y: p.y, dx: p.dx, dy: p.dy });
    }

    // City: square away from the mountains and the edge.
    const S = CITY_SIZE;
    let bestCity: { x: number; y: number; score: number } | null = null;
    for (let y0 = 40; y0 + S <= h - 40; y0 += 6) {
      for (let x0 = 40; x0 + S <= w - 40; x0 += 6) {
        let ok = true;
        let minD = Infinity;
        for (let yy = y0 - 6; yy <= y0 + S + 6 && ok; yy += 6) {
          for (let xx = x0 - 6; xx <= x0 + S + 6 && ok; xx += 6) {
            const i = this.idx(Math.min(w - 1, xx), Math.min(h - 1, yy));
            const d = this.ridgeD[i] - this.coreW(this.ridgeT[i]) - this.footW(xx, yy);
            if (d < 4) ok = false;
            minD = Math.min(minD, d);
          }
        }
        if (!ok) continue;
        const ccx = x0 + S / 2;
        const ccy = y0 + S / 2;
        const score = -Math.abs(minD - 30) * 0.5 - Math.hypot(ccx - w / 2, ccy - h / 2) * 0.3 + rng() * 25;
        if (!bestCity || score > bestCity.score) bestCity = { x: x0, y: y0, score };
      }
    }
    bestCity ??= { x: 40, y: 40, score: 0 };
    this.city = { x: bestCity.x, y: bestCity.y, s: S };

    // Sea border: 4..8 tiles of salt water (isSeaWater covers 8).
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const e = this.edgeDist(x, y);
        if (e < 4 + valueNoise(x * 0.07, y * 0.07, seed + 7) * 4) {
          this.ter[y * w + x] = Terrain.Water;
          this.wk[y * w + x] = WK_SEA;
        }
      }
    }

    // Big lake with an island.
    const LR = LAKE_R_MIN + rng() * LAKE_R_EXTRA;
    let lake: { x: number; y: number } | null = null;
    for (let relax = 0; relax < 4 && !lake; relax++) {
      const cands: { x: number; y: number; s: number }[] = [];
      for (let k = 0; k < 1500; k++) {
        const x = Math.floor(LR + 30 + rng() * (w - 2 * (LR + 30)));
        const y = Math.floor(LR + 30 + rng() * (h - 2 * (LR + 30)));
        const i = this.idx(x, y);
        if (this.ridgeD[i] - this.coreW(this.ridgeT[i]) < LR + 30 - relax * 6) continue;
        if (this.distToCity(x, y) < LR + 30 - relax * 6) continue;
        cands.push({ x, y, s: Math.min(this.distToCity(x, y), 120) + rng() * 20 });
      }
      cands.sort((a, b) => b.s - a.s);
      if (cands.length) lake = cands[0];
    }
    lake ??= { x: Math.floor(w * 0.25), y: Math.floor(h * 0.75) };
    this.lake = { x: lake.x + 0.5, y: lake.y + 0.5, r: LR };
    const ia = rng() * Math.PI * 2;
    this.island = { x: this.lake.x + Math.cos(ia) * 2, y: this.lake.y + Math.sin(ia) * 2, r: ISLAND_R };
    this.carveLake(this.lake.x, this.lake.y, LR, seed + 101, true);

    // Small lakes.
    const small: { x: number; y: number; r: number }[] = [];
    for (let k = 0; k < 600 && small.length < SMALL_LAKES; k++) {
      const r = 4 + rng() * 4;
      const x = 30 + rng() * (w - 60);
      const y = 30 + rng() * (h - 60);
      const i = this.idx(Math.floor(x), Math.floor(y));
      if (this.ridgeD[i] - this.coreW(this.ridgeT[i]) < r + 10) continue;
      if (this.distToCity(x, y) < r + 16) continue;
      if (Math.hypot(x - this.lake.x, y - this.lake.y) < LR + r + 24) continue;
      if (small.some((l) => Math.hypot(l.x - x, l.y - y) < 40)) continue;
      small.push({ x, y, r });
    }
    small.forEach((l, k) => this.carveLake(l.x, l.y, l.r, seed + 201 + k, false));

    // Rivers: A ridge → lake, C lake → sea, B ridge → sea (on another stretch of the range).
    const nearT = this.ridgeNearest(this.lake.x, this.lake.y).t;
    const tA = Math.max(0.15, Math.min(0.85, nearT + (rng() - 0.5) * 0.3));
    const startA = this.riverStart(tA, this.lake.x, this.lake.y);
    this.rivers.push(this.walkRiver(startA, { x: this.lake.x, y: this.lake.y, r: LR * 0.7 }, 0, rng, false));
    const seaC = this.seaTarget(this.lake.x, this.lake.y);
    const lakeExitAng = Math.atan2(seaC.y - this.lake.y, seaC.x - this.lake.x);
    const startC = { x: this.lake.x + Math.cos(lakeExitAng) * (LR - 1), y: this.lake.y + Math.sin(lakeExitAng) * (LR - 1) };
    this.rivers.push(this.walkRiver(startC, null, 1, rng, true));
    const tB = tA < 0.5 ? 0.62 + rng() * 0.25 : 0.13 + rng() * 0.25;
    const pB = this.ridgeAt(tB);
    const side = rng() < 0.5 ? 1 : -1;
    const startB = this.riverStart(tB, pB.x - pB.dy * side * 50, pB.y + pB.dx * side * 50);
    this.rivers.push(this.walkRiver(startB, null, 2, rng, true));
    // D: from the far end of the range on the other side, to the sea.
    const tD = tB < 0.5 ? Math.min(0.9, tB + 0.45) : Math.max(0.1, tB - 0.45);
    const pD = this.ridgeAt(tD);
    const startD = this.riverStart(tD, pD.x + pD.dy * side * 50, pD.y - pD.dx * side * 50);
    this.rivers.push(this.walkRiver(startD, null, 3, rng, true));
    this.rivers.forEach((r, k) => this.carveRiver(r, k === 1 ? 1.8 : 1.1, k === 1 ? 2.6 : k === 3 ? 1.9 : 2.3));
  }

  distToCity(x: number, y: number): number {
    const { x: x0, y: y0, s } = this.city;
    const dx = Math.max(x0 - x, 0, x - (x0 + s));
    const dy = Math.max(y0 - y, 0, y - (y0 + s));
    return Math.hypot(dx, dy);
  }

  inCity(x: number, y: number, margin = 0): boolean {
    const { x: x0, y: y0, s } = this.city;
    return x >= x0 - margin && y >= y0 - margin && x < x0 + s + margin && y < y0 + s + margin;
  }

  carveLake(cx: number, cy: number, r: number, nseed: number, big: boolean): void {
    const reach = Math.ceil(r * 1.3) + 3;
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(this.h - 1, cy + reach); y++) {
      for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(this.w - 1, cx + reach); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const a = Math.atan2(y + 0.5 - cy, x + 0.5 - cx);
        const rr = r * (0.88 + 0.24 * valueNoise(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5, nseed));
        const i = this.idx(x, y);
        if (this.wk[i] === WK_SEA) continue;
        if (d < rr) {
          this.ter[i] = Terrain.Water;
          this.wk[i] = WK_LAKE;
        } else if (d < rr + 1.6 && this.ter[i] !== Terrain.Water) {
          this.ter[i] = Terrain.Shallow;
          this.wk[i] = WK_LAKE;
        }
      }
    }
    if (big) {
      const { x: ix, y: iy, r: ir } = this.island;
      for (let y = Math.floor(iy - ir - 2); y <= iy + ir + 2; y++) {
        for (let x = Math.floor(ix - ir - 2); x <= ix + ir + 2; x++) {
          const d = Math.hypot(x + 0.5 - ix, y + 0.5 - iy);
          const rr = ir * (0.85 + 0.25 * valueNoise(x / 3, y / 3, nseed + 9));
          if (d >= rr) continue;
          const i = this.idx(x, y);
          this.wk[i] = 0;
          this.ter[i] = d > rr - 1.3 ? Terrain.Sand : fbm(x / 4, y / 4, nseed + 3, 2) > 0.5 ? Terrain.Forest : Terrain.Grass;
        }
      }
    }
  }

  riverStart(t: number, towardX: number, towardY: number): { x: number; y: number } {
    const p = this.ridgeAt(t);
    let nx = -p.dy;
    let ny = p.dx;
    if ((towardX - p.x) * nx + (towardY - p.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const off = this.coreW(t) + 3.5;
    return { x: p.x + nx * off, y: p.y + ny * off };
  }

  /** Nearest sea edge point from (x, y), avoiding the direction of the city. */
  seaTarget(x: number, y: number): { x: number; y: number } {
    const opts = [
      { x: 2, y },
      { x: this.w - 3, y },
      { x, y: 2 },
      { x, y: this.h - 3 },
    ];
    const ccx = this.city.x + this.city.s / 2;
    const ccy = this.city.y + this.city.s / 2;
    let best = opts[0];
    let bestS = Infinity;
    for (const o of opts) {
      const d = Math.hypot(o.x - x, o.y - y);
      // Penalise a straight line passing over the city.
      const mx = (o.x + x) / 2;
      const my = (o.y + y) / 2;
      const s = d + (this.distToCity(mx, my) < 20 || Math.hypot(ccx - mx, ccy - my) < 40 ? 400 : 0);
      if (s < bestS) {
        bestS = s;
        best = o;
      }
    }
    return best;
  }

  walkRiver(start: { x: number; y: number }, target: { x: number; y: number; r: number } | null, k: number, rng: () => number, toSea: boolean): River {
    const pts: { x: number; y: number }[] = [];
    let p = { ...start };
    const goal = target ?? this.seaTarget(start.x, start.y);
    let dir = { x: goal.x - p.x, y: goal.y - p.y };
    let dl = Math.hypot(dir.x, dir.y) || 1;
    dir = { x: dir.x / dl, y: dir.y / dl };
    const ccx = this.city.x + this.city.s / 2;
    const ccy = this.city.y + this.city.s / 2;
    void rng;
    for (let step = 0; step < 900; step++) {
      pts.push({ ...p });
      if (target && Math.hypot(p.x - target.x, p.y - target.y) < target.r) break;
      if (toSea && this.edgeDist(Math.floor(p.x), Math.floor(p.y)) < 3) break;
      let tx = goal.x - p.x;
      let ty = goal.y - p.y;
      dl = Math.hypot(tx, ty) || 1;
      tx /= dl;
      ty /= dl;
      const wander = (fbm(step / 45, k * 17.3, this.seed + 401, 3) - 0.5) * 3.6;
      const c = Math.cos(wander);
      const s = Math.sin(wander);
      let vx = tx * c - ty * s;
      let vy = tx * s + ty * c;
      // Repulsion: city, mountain core, the big lake (unless it is the goal).
      if (this.distToCity(p.x, p.y) < 16) {
        const ax = p.x - ccx;
        const ay = p.y - ccy;
        const al = Math.hypot(ax, ay) || 1;
        vx += (ax / al) * 2;
        vy += (ay / al) * 2;
      }
      const rn = this.ridgeNearest(p.x, p.y);
      if (rn.d < this.coreW(rn.t) + 3) {
        const ax = p.x - rn.px;
        const ay = p.y - rn.py;
        const al = Math.hypot(ax, ay) || 1;
        vx += (ax / al) * 1.6;
        vy += (ay / al) * 1.6;
      }
      if (!target) {
        const ld = Math.hypot(p.x - this.lake.x, p.y - this.lake.y);
        if (ld < this.lake.r + 8 && step > 4) {
          vx += ((p.x - this.lake.x) / ld) * 1.5;
          vy += ((p.y - this.lake.y) / ld) * 1.5;
        }
      }
      const vl = Math.hypot(vx, vy) || 1;
      dir = { x: dir.x * 0.75 + (vx / vl) * 0.25, y: dir.y * 0.75 + (vy / vl) * 0.25 };
      const nl = Math.hypot(dir.x, dir.y) || 1;
      dir = { x: dir.x / nl, y: dir.y / nl };
      p = { x: Math.max(1, Math.min(this.w - 2, p.x + dir.x)), y: Math.max(1, Math.min(this.h - 2, p.y + dir.y)) };
    }
    return { pts };
  }

  carveRiver(r: River, hw0: number, hw1: number): void {
    const n = r.pts.length;
    r.pts.forEach((p, i) => {
      const hw = hw0 + ((hw1 - hw0) * i) / Math.max(1, n - 1);
      const reach = Math.ceil(hw + 2);
      for (let y = Math.floor(p.y - reach); y <= p.y + reach; y++) {
        for (let x = Math.floor(p.x - reach); x <= p.x + reach; x++) {
          if (!this.inb(x, y)) continue;
          const j = this.idx(x, y);
          if (this.wk[j] === WK_SEA || this.wk[j] === WK_LAKE) continue;
          if (this.island.r && Math.hypot(x + 0.5 - this.island.x, y + 0.5 - this.island.y) < this.island.r + 4) continue;
          const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
          if (d < hw) {
            this.ter[j] = Terrain.Water;
            this.wk[j] = WK_RIVER;
          } else if (d < hw + 1.3 && this.ter[j] !== Terrain.Water) {
            this.ter[j] = Terrain.Shallow;
            this.wk[j] = WK_RIVER;
          }
        }
      }
    });
  }

  /** Regions per tile and terrain painting. */
  regionsAndTerrain(): void {
    const { w, h, seed } = this;
    const n = w * h;
    // Distance to fresh water (river / lake), 4-neighbour BFS.
    const wd = new Uint16Array(n).fill(65535);
    const q = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let i = 0; i < n; i++) {
      if (this.wk[i] === WK_RIVER || this.wk[i] === WK_LAKE) {
        wd[i] = 0;
        q[qt++] = i;
      }
    }
    while (qh < qt) {
      const i = q[qh++];
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (wd[j] !== 65535) continue;
        wd[j] = wd[i] + 1;
        q[qt++] = j;
      }
    }
    // Forest / grassland / wild by low-frequency noise, thresholds by quantile so every map has all three.
    const big = (x: number, y: number) => fbm(x / 90, y / 90, seed + 5, 3);
    const samples: number[] = [];
    for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) samples.push(big(x, y));
    samples.sort((a, b) => a - b);
    const grassCut = samples[Math.floor(samples.length * 0.36)];
    const forestCut = samples[Math.floor(samples.length * 0.64)];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let r: number;
        if (this.inCity(x, y, 2)) r = R_CITY;
        else if (this.ridgeD[i] < this.coreW(this.ridgeT[i]) + this.footW(x, y)) r = R_MOUNTAIN;
        else if (wd[i] < 9 + 9 * fbm(x / 25, y / 25, seed + 41, 2)) r = R_RIVER;
        else {
          const v = big(x, y);
          r = v >= forestCut ? R_FOREST : v <= grassCut ? R_GRASS : R_WILD;
        }
        this.region[i] = r;
      }
    }
    // Terrain.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (this.wk[i]) continue; // water, shallow, sea
        if (this.island.r && Math.hypot(x + 0.5 - this.island.x, y + 0.5 - this.island.y) < this.island.r + 1) continue;
        const r = this.region[i];
        const fine = fbm(x / 8, y / 8, seed + 51, 2);
        let t: Terrain = Terrain.Grass;
        if (r === R_MOUNTAIN) {
          if (this.isCore(i) && !this.inPass(x + 0.5, y + 0.5)) t = Terrain.Mountain;
          else {
            const out = (this.ridgeD[i] - this.coreW(this.ridgeT[i])) / this.footW(x, y);
            t = fine > 0.63 ? Terrain.Grass : out > 0.6 && fine > 0.48 ? Terrain.Forest : Terrain.Rocky;
          }
        } else if (r === R_FOREST) t = fine > 0.66 ? Terrain.Grass : Terrain.Forest;
        else if (r === R_GRASS) t = fine > 0.71 ? Terrain.Forest : Terrain.Grass;
        else if (r === R_RIVER) t = fine > 0.69 ? Terrain.Forest : Terrain.Grass;
        else if (r === R_WILD) {
          const f2 = fbm(x / 11, y / 11, seed + 57, 2);
          t = f2 > 0.6 ? Terrain.Rocky : fine > 0.5 ? Terrain.Forest : Terrain.Grass;
        }
        this.ter[i] = t;
      }
    }
    // Sand: beaches by the sea and the lakes, some on river banks.
    const sand: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const t = this.ter[i];
        if (this.wk[i] || t === Terrain.Mountain || this.inCity(x, y, 1)) continue;
        const wide = valueNoise(x * 0.25, y * 0.25, seed + 23) > 0.55 ? 2 : 1;
        let near = 0;
        for (let dy = -wide; dy <= wide && !near; dy++) {
          for (let dx = -wide; dx <= wide && !near; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (!this.inb(nx, ny)) continue;
            const k = this.wk[ny * w + nx];
            if (k === WK_SEA || k === WK_LAKE) near = 1;
            else if (k === WK_RIVER && Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && hash2(x, y, seed + 61) < 0.35) near = 1;
          }
        }
        if (near) sand.push(i);
      }
    }
    for (const i of sand) this.ter[i] = Terrain.Sand;
    // Map edge always sea.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (this.edgeDist(x, y) < 3) {
          this.ter[y * w + x] = Terrain.Water;
          this.wk[y * w + x] = WK_SEA;
        }
      }
    }
    // Pass corridors: no blocking nodes on the way through.
    for (const p of this.passes) {
      for (let y = Math.floor(p.y - 30); y <= p.y + 30; y++) {
        for (let x = Math.floor(p.x - 30); x <= p.x + 30; x++) {
          if (this.inb(x, y) && this.inPass(x + 0.5, y + 0.5, 1.5)) this.occ[this.idx(x, y)] |= OCC_NOBLOCK;
        }
      }
    }
  }

  inPass(x: number, y: number, half = 3.5): boolean {
    for (const p of this.passes) {
      const ax = x - p.x;
      const ay = y - p.y;
      const along = ax * p.dx + ay * p.dy;
      const perp = -ax * p.dy + ay * p.dx;
      if (Math.abs(along) < half && Math.abs(perp) < 28) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- Locations: helpers

  addLoc(kind: LocationKind, name: string, x: number, y: number, r: number, opts: Partial<MapLocation> = {}): Loc {
    const id = `L${this.locs.length + 1 + this.gone.locs}`;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const loc: MapLocation = {
      id,
      kind,
      name,
      region: REGION_ORDER[this.region[this.idx(Math.max(0, Math.min(this.w - 1, tx)), Math.max(0, Math.min(this.h - 1, ty)))]],
      x: tx,
      y: ty,
      r,
      danger: 0,
      hidden: false,
      desc: DESC[kind],
      ...opts,
    };
    if (!loc.resources && RESOURCES[kind]) loc.resources = RESOURCES[kind];
    const L: Loc = { loc, buildings: [], sites: [], open: [], lairSpots: [] };
    this.locs.push(L);
    // Reserve the circle.
    for (let yy = ty - r; yy <= ty + r; yy++) {
      for (let xx = tx - r; xx <= tx + r; xx++) {
        if (this.inb(xx, yy) && (xx - tx) ** 2 + (yy - ty) ** 2 <= r * r) this.occ[this.idx(xx, yy)] |= OCC_LOC;
      }
    }
    return L;
  }

  /** Blocked for stamping: water, shallow, mountain, walls, other buildings. */
  blockedTile(x: number, y: number): boolean {
    if (!this.inb(x, y)) return true;
    const i = this.idx(x, y);
    const t = this.ter[i];
    return !!this.wk[i] || t === Terrain.Mountain || t === Terrain.Wall || t === Terrain.Floor || layerSolid(t) || !!(this.occ[i] & OCC_BLD);
  }

  /**
   * A random spot for a location of radius r: tile region in `regions`, at most `blockedShare` of the circle blocked,
   * at least `gap` from other locations (edges), away from the city, homes and the boss lair.
   */
  findSpot(
    rng: () => number,
    o: {
      regions: number[];
      r: number;
      gap?: number;
      tries?: number;
      blockedShare?: number;
      pred?: (x: number, y: number) => boolean;
      score?: (x: number, y: number) => number;
      cityGap?: number;
      homeGap?: number;
    },
  ): Tile | null {
    const gap = o.gap ?? 8;
    const margin = o.r + 12;
    const tries = o.tries ?? 3000;
    let best: Tile | null = null;
    let bestS = -Infinity;
    let found = 0;
    for (let k = 0; k < tries; k++) {
      const x = margin + Math.floor(rng() * (this.w - 2 * margin));
      const y = margin + Math.floor(rng() * (this.h - 2 * margin));
      const i = this.idx(x, y);
      if (!o.regions.includes(this.region[i])) continue;
      if (this.occ[i] & (OCC_LOC | OCC_ROAD)) continue;
      if (this.distToCity(x, y) < o.r + (o.cityGap ?? 12)) continue;
      if (this.locs.some((L) => L.loc.kind !== 'city' && Math.hypot(L.loc.x - x, L.loc.y - y) < L.loc.r + o.r + gap)) continue;
      if (this.homes.length && minTileDist(x, y, this.homes) < o.r + (o.homeGap ?? NO_BUILD_MARGIN + HOME_CLAIM_RADIUS + 3)) continue;
      if (this.boss.x && tileDist(x, y, this.boss.x, this.boss.y) < o.r + 12) continue;
      if (o.pred && !o.pred(x, y)) continue;
      let blocked = 0;
      let total = 0;
      const r2 = o.r * o.r;
      for (let dy = -o.r; dy <= o.r; dy++) {
        for (let dx = -o.r; dx <= o.r; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          total++;
          const j = this.idx(x + dx, y + dy);
          if (this.blockedTile(x + dx, y + dy) || this.occ[j] & (OCC_LOC | OCC_ROAD)) blocked++;
        }
      }
      if (blocked > total * (o.blockedShare ?? 0.04)) continue;
      if (!o.score) return { x, y };
      const s = o.score(x, y) + rng() * 0.01;
      if (s > bestS) {
        bestS = s;
        best = { x, y };
      }
      if (++found >= 60) break;
    }
    return best;
  }

  /** Clears forest to grass (and rocky stays) within r: settlements stand in clearings. */
  clearing(cx: number, cy: number, r: number): void {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (!this.inb(x, y) || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        const i = this.idx(x, y);
        if (this.ter[i] === Terrain.Forest) this.ter[i] = Terrain.Grass;
        this.occ[i] |= OCC_NOBLOCK;
      }
    }
  }

  /**
   * An open ruin: Floor [fx, fx + fw) × [fy, fy + fh) inside a Wall ring with a gap on `side` (0 N, 1 E, 2 S, 3 W) and more where
   * it crumbled. Fails (null) when the footprint or the tile before the gap is blocked. Intact buildings: site().
   */
  ruin(L: Loc, purpose: BuildingPurpose, fx: number, fy: number, fw: number, fh: number, side: number, rng: () => number): AtlasBuilding | null {
    for (let y = fy - 1; y <= fy + fh; y++) {
      for (let x = fx - 1; x <= fx + fw; x++) {
        if (this.blockedTile(x, y) || this.occ[this.idx(x, y)] & (OCC_ROAD | OCC_KEEP)) return null;
        if (this.ter[this.idx(x, y)] === Terrain.Road || this.ter[this.idx(x, y)] === Terrain.Bridge) return null;
      }
    }
    const horiz = side === 0 || side === 2;
    const mid = Math.floor(((horiz ? fw : fh) - 1) / 2);
    const door = { x: horiz ? fx + mid : side === 1 ? fx + fw : fx - 1, y: horiz ? (side === 0 ? fy - 1 : fy + fh) : fy + mid };
    const apron = { x: door.x + (side === 1 ? 1 : side === 3 ? -1 : 0), y: door.y + (side === 2 ? 1 : side === 0 ? -1 : 0) };
    if (this.blockedTile(apron.x, apron.y)) return null;
    const doors: Tile[] = [door];
    for (let y = fy - 1; y <= fy + fh; y++) {
      for (let x = fx - 1; x <= fx + fw; x++) {
        const i = this.idx(x, y);
        const ring = x === fx - 1 || y === fy - 1 || x === fx + fw || y === fy + fh;
        const isDoor = x === door.x && y === door.y;
        this.occ[i] |= OCC_BLD | OCC_KEEP | OCC_NOBLOCK;
        if (!ring || isDoor) this.ter[i] = Terrain.Floor;
        else if (rng() < 0.4) {
          // A crumbled gap.
          this.ter[i] = Terrain.Floor;
          doors.push({ x, y });
        } else this.ter[i] = Terrain.Wall;
      }
    }
    this.apronAt(apron.x, apron.y);
    const b: AtlasBuilding = { id: `bd${this.nextBuilding++}`, loc: L.loc.id, purpose, x: fx, y: fy, w: fw, h: fh, doors };
    L.buildings.push(b);
    return b;
  }

  private apronAt(x: number, y: number): void {
    const i = this.idx(x, y);
    if (this.ter[i] === Terrain.Forest) this.ter[i] = Terrain.Grass;
    this.occ[i] |= OCC_KEEP | OCC_NOBLOCK;
  }

  /**
   * A closed building (shared/interiors.ts): solid footprint [x, x + w) × [y, y + h), one door in the middle of its S or E side and
   * a walkable apron tile before it. Fails (null) when the footprint, the free tile kept around it or the apron is taken.
   */
  site(L: Loc, purpose: BuildingPurpose, x: number, y: number, w: number, h: number, side: DoorSide, o: { role?: NpcRole; locked?: ItemId } = {}): SiteBuilding | null {
    for (let yy = y - 1; yy <= y + h; yy++) {
      for (let xx = x - 1; xx <= x + w; xx++) {
        if (!this.inb(xx, yy)) return null;
        const i = this.idx(xx, yy);
        const ring = xx < x || yy < y || xx >= x + w || yy >= y + h;
        if (ring) {
          if (this.occ[i] & OCC_BLD) return null;
          continue;
        }
        if (this.blockedTile(xx, yy) || this.occ[i] & (OCC_ROAD | OCC_KEEP) || this.ter[i] === Terrain.Road || this.ter[i] === Terrain.Bridge || this.ter[i] === Terrain.ZoneGate) return null;
      }
    }
    const door = side === 'S' ? { x: x + (w >> 1), y: y + h - 1 } : { x: x + w - 1, y: y + (h >> 1) };
    const apron = side === 'S' ? { x: door.x, y: door.y + 1 } : { x: door.x + 1, y: door.y };
    // The apron and the tile beyond it are open.
    const [bx, by] = side === 'S' ? [apron.x, apron.y + 1] : [apron.x + 1, apron.y];
    if (this.blockedTile(apron.x, apron.y) || this.blockedTile(bx, by)) return null;
    for (let yy = y - 1; yy <= y + h; yy++) {
      for (let xx = x - 1; xx <= x + w; xx++) {
        const i = this.idx(xx, yy);
        this.occ[i] |= OCC_NOBLOCK;
        if (xx < x || yy < y || xx >= x + w || yy >= y + h) continue;
        this.occ[i] |= OCC_BLD | OCC_KEEP;
        this.ter[i] = Terrain.Building;
        this.nodes[i] = 0;
      }
    }
    this.apronAt(apron.x, apron.y);
    const id = `bd${this.nextBuilding++}`;
    const s: SiteBuilding = { id, loc: L.loc.id, purpose, name: '', x, y, w, h, side, door, apron, look: Math.floor(hash2(this.nextBuilding, w * 31 + h, this.seed + 71) * 4) };
    if (o.role) s.role = o.role;
    if (o.locked) s.locked = o.locked;
    L.sites.push(s);
    return s;
  }

  /** A dirt path (paved in the city) from the apron of s to the nearest road, square or path of the place. */
  path(L: Loc, s: SiteBuilding, ground: Terrain = Terrain.Road): void {
    const { x: cx, y: cy, r } = L.loc;
    const start = this.idx(s.apron.x, s.apron.y);
    const goal = (i: number) => this.ter[i] === Terrain.Road || this.ter[i] === Terrain.Pavement || i === this.idx(cx, cy);
    const par = new Map<number, number>([[start, -1]]);
    const q = [start];
    let end = goal(start) ? start : -1;
    for (let k = 0; k < q.length && end < 0; k++) {
      const x = q[k] % this.w;
      const y = (q[k] - x) / this.w;
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        const j = this.idx(nx, ny);
        if (this.blockedTile(nx, ny) || par.has(j) || this.ter[j] === Terrain.Farmland || (nx - cx) ** 2 + (ny - cy) ** 2 > (r + 4) ** 2) continue;
        par.set(j, q[k]);
        if (goal(j)) {
          end = j;
          break;
        }
        q.push(j);
      }
    }
    for (let i = end; i >= 0; i = par.get(i) ?? -1) {
      if (this.ter[i] !== Terrain.Pavement) this.ter[i] = ground;
      this.occ[i] |= OCC_ROAD | OCC_NOBLOCK;
      this.nodes[i] = 0;
    }
  }

  /**
   * Buildings as a small street plan around the square of L (half width sq): west and east of it (the west one looks onto it),
   * rows above and below it, further rows beyond, the middle column left open as the cross street. Specs are taken in order, the
   * next one that fits; then a path from each door.
   */
  settle(L: Loc, specs: SiteSpec[], rng: () => number, sq: number): void {
    const { x: cx, y: cy, r } = L.loc;
    const left = specs.slice();
    const tall = Math.max(...specs.map((s) => s.h));
    const fits = (x: number, y: number, w: number, h: number) =>
      [[x, y], [x + w - 1, y], [x, y + h], [x + w - 1, y + h]].every(([a, b]) => (a - cx) ** 2 + (b - cy) ** 2 <= r * r);
    // Rows: y of the tile below the buildings (the street side), first distance from the middle.
    const rows = [
      { base: cy + 1, from: sq + 2, square: true },
      { base: cy - sq - 1, from: 2, square: false },
      { base: cy + sq + 2 + tall, from: 2, square: false },
      { base: cy - sq - 4 - tall, from: 2, square: false },
      { base: cy + sq + 5 + 2 * tall, from: 2, square: false },
    ];
    for (const row of rows) {
      const edge = [row.from, row.from];
      const open = [true, true];
      for (let k = 0; left.length && (open[0] || open[1]); k++) {
        const e = k % 2; // 0 west, 1 east
        if (!open[e]) continue;
        let done = false;
        for (let step = 0; step < 5 && !done; step++) {
          for (let si = 0; si < left.length && !done; si++) {
            const s = left[si];
            const gap = edge[e] + step;
            const x = e ? cx + gap : cx - gap - s.w + 1;
            const first = edge[e] === row.from;
            // Beside the square the first western door looks east onto it; along the cross street sometimes too.
            const side: DoorSide = !e && first && (row.square || rng() < 0.35) ? 'E' : 'S';
            const y = row.square && first ? cy - (s.h >> 1) : row.base - s.h - (rng() < 0.3 ? 1 : 0);
            if (!fits(x, y, s.w, s.h) || !this.site(L, s.p, x, y, s.w, s.h, side, { role: s.role })) continue;
            left.splice(si, 1);
            edge[e] = gap + s.w + 1 + (rng() < 0.35 ? 1 : 0);
            done = true;
          }
        }
        if (!done) open[e] = false;
      }
    }
    // What found no place in the rows (rough ground): anywhere in the circle.
    for (const s of left) {
      for (let k = 0; k < 160; k++) {
        const x = cx + Math.floor((rng() * 2 - 1) * r);
        const y = cy + Math.floor((rng() * 2 - 1) * r);
        const clear = x > cx + sq || x + s.w <= cx - sq || y > cy + sq || y + s.h < cy - sq;
        if (clear && fits(x, y, s.w, s.h) && this.site(L, s.p, x, y, s.w, s.h, x + s.w < cx && rng() < 0.5 ? 'E' : 'S', { role: s.role })) break;
      }
    }
    for (const s of L.sites) this.path(L, s);
    if (process.env.MAPGEN_DEBUG && L.sites.length < specs.length) console.log(`${L.loc.name}: ${L.sites.length}/${specs.length} buildings`);
  }

  /** Door side (0 N, 1 E, 2 S, 3 W) of a ruin centered at (bx, by) facing (tx, ty). */
  sideToward(bx: number, by: number, tx: number, ty: number): number {
    const dx = tx - bx;
    const dy = ty - by;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
    return dy > 0 ? 2 : 0;
  }

  /** Free walkable tiles of a location (not building, not water), for NPCs, chests and plazas. */
  collectOpen(L: Loc, rMax = L.loc.r): void {
    const { x: cx, y: cy } = L.loc;
    for (let y = cy - rMax; y <= cy + rMax; y++) {
      for (let x = cx - rMax; x <= cx + rMax; x++) {
        if (!this.inb(x, y) || (x - cx) ** 2 + (y - cy) ** 2 > rMax * rMax) continue;
        const i = this.idx(x, y);
        if (this.occ[i] & OCC_BLD || this.wk[i]) continue;
        const t = this.ter[i] as Terrain;
        if (!walkableTerrain(t)) continue;
        L.open.push({ x, y });
      }
    }
  }

  /** A walkable tile next to a Mountain tile, near (x, y) (cave mouths, mine shafts). */
  mouthNear(x: number, y: number, maxR: number): Tile | null {
    let best: Tile | null = null;
    let bestD = Infinity;
    for (let yy = y - maxR; yy <= y + maxR; yy++) {
      for (let xx = x - maxR; xx <= x + maxR; xx++) {
        if (!this.inb(xx, yy)) continue;
        const t = this.t(xx, yy);
        if (!groundTerrain(t) || this.occ[this.idx(xx, yy)] & (OCC_BLD | OCC_ROAD)) continue;
        let mount = 0;
        let open = 0;
        for (const [dx, dy] of DIRS4) {
          if (!this.inb(xx + dx, yy + dy)) continue;
          const n = this.t(xx + dx, yy + dy);
          if (n === Terrain.Mountain) mount++;
          else if (walkableTerrain(n) && isLand(n)) open++;
        }
        if (!mount || open < 2) continue;
        const d = Math.hypot(xx - x, yy - y);
        if (d < bestD) {
          bestD = d;
          best = { x: xx, y: yy };
        }
      }
    }
    return best;
  }

  /** Floor tiles of an open ruin (not next to a gap). */
  interiorTiles(b: AtlasBuilding): Tile[] {
    const out: Tile[] = [];
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        if (b.doors.some((d) => Math.abs(d.x - x) + Math.abs(d.y - y) <= 1)) continue;
        if (this.t(x, y) !== Terrain.Floor) continue;
        out.push({ x, y });
      }
    }
    return out;
  }

  keep(x: number, y: number): void {
    if (this.inb(x, y)) this.occ[this.idx(x, y)] |= OCC_KEEP | OCC_NOBLOCK;
  }

  // ---------------------------------------------------------------- 2. Big locations

  bigLocations(): void {
    const rng = this.rng(2);
    this.stampCity(rng);
    const land = [R_FOREST, R_GRASS, R_RIVER, R_WILD];
    // Friendly town (the start area): not too far from the middle of the map.
    const townSpot = this.findSpot(rng, {
      regions: land,
      r: TOWN_R,
      cityGap: 30,
      score: (x, y) => -Math.hypot(x - this.w / 2, y - this.h / 2) * 0.5 + Math.min(this.distToCity(x, y), 70),
    });
    const friendlyTown = townSpot ? this.stampTown(townSpot, true, rng) : null;
    const hostileSpot = this.findSpot(rng, { regions: land, r: TOWN_R, gap: 40, cityGap: 25 });
    if (hostileSpot) this.stampTown(hostileSpot, false, rng);
    // Villages: one friendly, two abandoned.
    for (let k = 0; k < 3; k++) {
      const s = this.findSpot(rng, { regions: [R_GRASS, R_RIVER, R_FOREST], r: VILLAGE_R, gap: 30, score: (x, y) => Math.min(minTileDist(x, y, this.locs.map((L) => L.loc)), 90) });
      if (s) this.stampVillage(s, k === 0, rng);
    }
    // Factory near a river or the city.
    const fac = this.findSpot(rng, { regions: [R_RIVER, R_GRASS, R_WILD], r: 13, gap: 14, cityGap: 14, score: (x, y) => -this.distToCity(x, y) });
    if (fac) this.stampFactory(fac, rng);
    // Water plant by fresh water.
    const wp = this.findSpot(rng, {
      regions: [R_RIVER],
      r: 10,
      gap: 14,
      blockedShare: 0.3,
      pred: (x, y) => this.nearFreshWater(x, y, 13),
      score: (x, y) => -Math.abs(Math.hypot(x - this.lake.x, y - this.lake.y) - this.lake.r - 14),
    });
    if (wp) this.stampWaterPlant(wp, rng);
    // Mine at the foot of the range.
    const mine = this.findSpot(rng, {
      regions: [R_MOUNTAIN],
      r: 8,
      gap: 14,
      blockedShare: 0.25,
      pred: (x, y) => {
        const i = this.idx(x, y);
        const d = this.ridgeD[i] - this.coreW(this.ridgeT[i]);
        return d > 4 && d < 8 && !this.inPass(x, y, 8);
      },
    });
    if (mine) this.stampMine(mine, rng);
    // Radio tower on the foothills (start-known).
    const radio = this.findSpot(rng, {
      regions: [R_MOUNTAIN, R_WILD],
      r: 6,
      gap: 20,
      pred: (x, y) => {
        const i = this.idx(x, y);
        const d = this.ridgeD[i] - this.coreW(this.ridgeT[i]);
        return d > 6 && d < 18;
      },
    });
    if (radio) this.stampRadio(radio, rng);
    // Research lab: hidden, far from the city.
    const lab = this.findSpot(rng, {
      regions: [R_FOREST, R_MOUNTAIN, R_WILD],
      r: 9,
      gap: 20,
      pred: (x, y) => this.distToCity(x, y) > 70 && !this.isCore(this.idx(x, y)),
      score: (x, y) => Math.min(this.distToCity(x, y), 160) + (friendlyTown ? Math.min(tileDist(x, y, friendlyTown.loc.x, friendlyTown.loc.y), 120) : 0),
    });
    if (lab) this.stampLab(lab, rng);
    // Passes and the island.
    this.passes.forEach((p) => {
      this.addLoc('pass', `Đèo ${this.name('pass', rng)}`, p.x, p.y, 6, { danger: 2 });
      // Do not reserve the circle for other places: undo OCC_LOC (passes must stay open for roads).
      for (let y = Math.floor(p.y) - 6; y <= p.y + 6; y++) for (let x = Math.floor(p.x) - 6; x <= p.x + 6; x++) if (this.inb(x, y)) this.occ[this.idx(x, y)] &= ~OCC_LOC;
    });
    const isl = this.addLoc('island', 'Cù lao Giữa Hồ', this.island.x, this.island.y, this.island.r, { hidden: true });
    const it = Math.floor(this.island.x);
    const iy = Math.floor(this.island.y);
    this.site(isl, 'cabin', it - 2, iy - 2, 4, 3, 'S') ?? this.site(isl, 'tent', it - 1, iy - 2, 3, 3, 'S');
    this.collectOpen(isl);

    // Spawn: the friendly town square (fallback: map center).
    this.spawn = friendlyTown ? { x: friendlyTown.loc.x, y: friendlyTown.loc.y } : { x: Math.floor(this.w / 2), y: Math.floor(this.h / 2) };
  }

  nearFreshWater(x: number, y: number, r: number): boolean {
    for (let dy = -r; dy <= r; dy += 2) {
      for (let dx = -r; dx <= r; dx += 2) {
        if (!this.inb(x + dx, y + dy)) continue;
        const k = this.wk[this.idx(x + dx, y + dy)];
        if (k === WK_RIVER || k === WK_LAKE) return true;
      }
    }
    return false;
  }

  stampCity(rng: () => number): void {
    const { x: X, y: Y, s: S } = this.city;
    const center = { x: X + Math.floor(S / 2), y: Y + Math.floor(S / 2) };
    const city = this.addLoc('city', 'Thành phố Tân Thịnh', center.x, center.y, Math.ceil(S * 0.6), { danger: 4, hostile: true });
    // Ground: rubble grass, Pavement streets on the grid lines.
    for (let y = Y; y < Y + S; y++) {
      for (let x = X; x < X + S; x++) {
        const i = this.idx(x, y);
        this.wk[i] = 0;
        const ox = (x - X) % (CITY_BLOCK + CITY_STREET);
        const oy = (y - Y) % (CITY_BLOCK + CITY_STREET);
        this.ter[i] = ox < CITY_STREET || oy < CITY_STREET ? Terrain.Pavement : Terrain.Grass;
        this.occ[i] |= OCC_LOC | OCC_NOBLOCK;
      }
    }
    type Theme = { name: string; desc: string; lots: BuildingPurpose[]; big?: BuildingPurpose; lair?: LairTheme; lairAt?: 'street' | 'inside' };
    const themes: Theme[] = [
      { name: 'Khu Chợ Cũ', desc: 'Khu buôn bán cũ: siêu thị, cửa hàng, đồ ăn còn sót.', lots: ['shop', 'shop', 'apartment'], big: 'supermarket', lair: 'sewer', lairAt: 'street' },
      { name: 'Khu Cảnh Sát', desc: 'Đồn cảnh sát và chung cư. Tủ đồ cảnh sát còn khóa.', lots: ['apartment', 'apartment', 'shop'], big: 'police' },
      { name: 'Khu Công Nghiệp', desc: 'Nhà kho, xưởng và trạm điện. Nhiều vật tư.', lots: ['workshop', 'warehouse', 'power_station'], big: 'factory', lair: 'factory', lairAt: 'inside' },
      { name: 'Khu Dân Cư Hoa Sen', desc: 'Chung cư, nhà dân và trường học bỏ hoang.', lots: ['apartment', 'house', 'school', 'house'] },
      { name: 'Khu Trung Tâm', desc: 'Trung tâm thương mại và trạm xá.', lots: ['apartment', 'clinic', 'shop'], big: 'mall' },
      { name: 'Khu Ga', desc: 'Ga tàu điện ngầm. Cửa ga dẫn xuống bóng tối.', lots: ['apartment', 'workshop', 'warehouse', 'school'], lair: 'subway', lairAt: 'street' },
      { name: 'Khu Phố Cổ', desc: 'Phố cổ hẹp, nhà dân, tiệm thuốc. Nắp cống bị bật tung.', lots: ['house', 'workshop', 'shop', 'clinic'], lair: 'sewer', lairAt: 'street' },
    ];
    // Blocks: the center one is a park, one is the hospital, the others take themes in a seeded order.
    const blocks: { bx: number; by: number }[] = [];
    for (let by = 0; by < CITY_BLOCKS; by++) for (let bx = 0; bx < CITY_BLOCKS; bx++) blocks.push({ bx, by });
    const others = blocks.filter((b) => !(b.bx === 1 && b.by === 1));
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    const blockXY = (b: { bx: number; by: number }) => ({
      x: X + CITY_STREET + b.bx * (CITY_BLOCK + CITY_STREET),
      y: Y + CITY_STREET + b.by * (CITY_BLOCK + CITY_STREET),
    });
    // Park.
    const park = blockXY({ bx: 1, by: 1 });
    for (let y = park.y; y < park.y + CITY_BLOCK; y++) for (let x = park.x; x < park.x + CITY_BLOCK; x++) this.occ[this.idx(x, y)] &= ~OCC_NOBLOCK;
    for (let y = park.y + 8; y < park.y + 14; y++) for (let x = park.x + 8; x < park.x + 14; x++) this.ter[this.idx(x, y)] = Terrain.Pavement;
    // Hospital block.
    const hb = blockXY(others[0]);
    const hcx = hb.x + Math.floor(CITY_BLOCK / 2);
    const hcy = hb.y + Math.floor(CITY_BLOCK / 2);
    const hosp = this.addLoc('hospital', 'Bệnh viện Đa khoa Tân Thịnh', hcx, hcy, 12, { parent: city.loc.id, danger: 3, hostile: true });
    const hbld = this.site(hosp, 'hospital', hb.x + 3, hb.y + 3, CITY_BLOCK - 6, 12, 'S');
    if (hbld) {
      this.path(hosp, hbld, Terrain.Pavement);
      // Basement stair: outside, by the wall next to the main door.
      hosp.lairSpots.push({ x: hbld.apron.x + 4, y: hbld.apron.y, theme: 'hospital' });
      this.keep(hbld.apron.x + 4, hbld.apron.y);
    }
    this.collectOpen(hosp);
    // Districts.
    for (let k = 1; k < others.length; k++) {
      const th = themes[(k - 1) % themes.length];
      const b = blockXY(others[k]);
      const dcx = b.x + Math.floor(CITY_BLOCK / 2);
      const dcy = b.y + Math.floor(CITY_BLOCK / 2);
      const D = this.addLoc('district', th.name, dcx, dcy, 13, { parent: city.loc.id, hidden: true, hostile: true, desc: th.desc });
      // Lots: 2 × 2 of 11 tiles; a big building takes the top half.
      const lots: { x: number; y: number; w: number; h: number }[] = [];
      const half = Math.floor(CITY_BLOCK / 2);
      if (th.big) lots.push({ x: b.x, y: b.y, w: CITY_BLOCK, h: half });
      else {
        lots.push({ x: b.x, y: b.y, w: half, h: half });
        lots.push({ x: b.x + half, y: b.y, w: CITY_BLOCK - half, h: half });
      }
      lots.push({ x: b.x, y: b.y + half, w: half, h: CITY_BLOCK - half });
      lots.push({ x: b.x + half, y: b.y + half, w: CITY_BLOCK - half, h: CITY_BLOCK - half });
      const purposes = th.big ? [th.big, ...th.lots] : th.lots;
      lots.forEach((lot, li) => {
        const p = purposes[li % purposes.length];
        const [bw, bh] = CITY_BUILDING[p] ?? [6, 5];
        const fw = Math.min(lot.w - 2, bw + Math.floor(rng() * 2));
        const fh = Math.min(lot.h - 2, bh + Math.floor(rng() * 2));
        const fx = lot.x + 1 + Math.floor(rng() * (lot.w - fw - 1));
        // Lower lots stand at the southern street, upper ones look into the block or, on its east side, onto the street.
        const low = lot.y > b.y;
        const fy = low ? lot.y + lot.h - fh - 1 : lot.y + 1 + Math.floor(rng() * (lot.h - fh - 1));
        const side: DoorSide = !low && lot.x > b.x && rng() < 0.65 ? 'E' : 'S';
        const bld = this.site(D, p, fx, fy, fw, fh, side);
        if (!bld) return;
        this.path(D, bld, Terrain.Pavement);
        if (th.lair === 'factory' && th.lairAt === 'inside' && !D.lairSpots.length && (p === 'factory' || p === 'warehouse')) {
          D.lairSpots.push({ x: bld.apron.x + 3, y: bld.y + bld.h, theme: 'factory' });
          this.keep(bld.apron.x + 3, bld.y + bld.h);
        }
      });
      if (th.lair && th.lairAt === 'street') {
        // A grate / stair on the street next to the block (middle of one side).
        const side = Math.floor(rng() * 4);
        const sx = side === 1 ? b.x + CITY_BLOCK + 1 : side === 3 ? b.x - 2 : b.x + half;
        const sy = side === 2 ? b.y + CITY_BLOCK + 1 : side === 0 ? b.y - 2 : b.y + half;
        if (this.inb(sx, sy) && this.t(sx, sy) === Terrain.Pavement) D.lairSpots.push({ x: sx, y: sy, theme: th.lair });
      }
      this.collectOpen(D, 11);
    }
    this.collectOpen(city, Math.floor(S / 2));
  }

  stampTown(s: Tile, friendly: boolean, rng: () => number): Loc {
    const name = `Thị trấn ${this.name('town', rng)}`;
    const L = this.addLoc('town', name, s.x, s.y, TOWN_R, friendly ? { friendly: true, desc: 'Thị trấn còn người sống: chợ, y sĩ, thợ rèn.' } : { hostile: true });
    this.clearing(s.x, s.y, TOWN_R);
    for (let y = s.y - 3; y <= s.y + 3; y++) for (let x = s.x - 3; x <= s.x + 3; x++) if ((x - s.x) ** 2 + (y - s.y) ** 2 <= 9) this.set(x, y, Terrain.Pavement);
    this.settle(L, friendly ? TOWN_BUILDINGS : GHOST_TOWN, rng, 3);
    if (!friendly) {
      // Sewer grate at the square's edge.
      L.lairSpots.push({ x: s.x + 3, y: s.y, theme: 'sewer' });
    }
    this.collectOpen(L);
    return L;
  }

  stampVillage(s: Tile, friendly: boolean, rng: () => number): Loc {
    const L = this.addLoc('village', `Làng ${this.name('village', rng)}`, s.x, s.y, VILLAGE_R, friendly ? { friendly: true, desc: 'Ngôi làng còn người ở, trưởng làng biết nhiều chuyện cũ.' } : { hostile: true });
    this.clearing(s.x, s.y, VILLAGE_R);
    this.settle(L, friendly ? VILLAGE_BUILDINGS : GHOST_VILLAGE, rng, 2);
    if (!friendly) L.lairSpots.push({ x: s.x, y: s.y, theme: rng() < 0.5 ? 'ruin' : 'nest' });
    this.collectOpen(L);
    return L;
  }

  stampFactory(s: Tile, rng: () => number): void {
    const L = this.addLoc('factory', 'Nhà máy Cơ khí Bình Minh', s.x, s.y, 13, { hostile: true });
    this.clearing(s.x, s.y, 13);
    const fb = this.site(L, 'factory', s.x - 7, s.y - 9, 14, 9, 'S');
    if (fb) {
      L.lairSpots.push({ x: fb.apron.x + 4, y: fb.apron.y, theme: 'factory' });
      this.keep(fb.apron.x + 4, fb.apron.y);
    }
    this.site(L, 'warehouse', s.x - 9, s.y + 3, 8, 6, rng() < 0.5 ? 'E' : 'S') ?? this.site(L, 'warehouse', s.x - 8, s.y + 3, 7, 5, 'S');
    this.site(L, 'workshop', s.x + 2, s.y + 4, 6, 5, 'S');
    for (const b of L.sites) this.path(L, b);
    this.collectOpen(L);
  }

  stampWaterPlant(s: Tile, rng: () => number): void {
    const L = this.addLoc('water_plant', 'Nhà máy nước Sông Xanh', s.x, s.y, 10);
    this.clearing(s.x, s.y, 10);
    this.settle(L, [{ p: 'water_plant', w: 8, h: 6 }, { p: 'water_plant', w: 7, h: 5 }, { p: 'water_plant', w: 6, h: 5 }], rng, 1);
    this.collectOpen(L);
  }

  stampMine(s: Tile, rng: () => number): void {
    const L = this.addLoc('mine', 'Mỏ sắt Núi Đỏ', s.x, s.y, 8, { hostile: true });
    const shaft = this.mouthNear(s.x, s.y, 9);
    if (shaft) {
      L.lairSpots.push({ x: shaft.x, y: shaft.y, theme: 'mine' });
      this.keep(shaft.x, shaft.y);
    }
    // Buildings on the side away from the range.
    const rn = this.ridgeNearest(s.x, s.y);
    const ax = s.x - rn.px;
    const ay = s.y - rn.py;
    const al = Math.hypot(ax, ay) || 1;
    const bx = Math.round(s.x + (ax / al) * 4);
    const by = Math.round(s.y + (ay / al) * 4);
    this.site(L, 'workshop', bx - 3, by - 2, 5, 4, 'S') ?? this.site(L, 'workshop', bx - 2, by - 2, 4, 3, 'S');
    this.site(L, 'warehouse', bx + 3, by - 2, 5, 4, 'S') ?? this.site(L, 'warehouse', bx - 9, by - 2, 5, 4, 'S') ?? this.site(L, 'warehouse', bx - 3, by + 4, 5, 4, 'S');
    void rng;
    this.clearing(s.x, s.y, 4);
    this.collectOpen(L);
  }

  stampRadio(s: Tile, rng: () => number): void {
    const L = this.addLoc('radio_tower', 'Trạm phát sóng Đỉnh Gió', s.x, s.y, 6, { friendly: true });
    this.clearing(s.x, s.y, 6);
    const hut = this.site(L, 'community', s.x - 3, s.y - 5, 5, 4, 'S', { role: 'radio' });
    // The mast: one wall tile pillar.
    this.set(s.x + 4, s.y - 3, Terrain.Wall);
    this.occ[this.idx(s.x + 4, s.y - 3)] |= OCC_BLD;
    if (hut) this.path(L, hut);
    void rng;
    this.collectOpen(L);
  }

  stampLab(s: Tile, rng: () => number): void {
    const L = this.addLoc('lab', 'Viện Nghiên cứu Số 7', s.x, s.y, 9, { hidden: true, hostile: true });
    this.clearing(s.x, s.y, 9);
    const lab = this.site(L, 'lab', s.x - 6, s.y - 6, 12, 9, 'S', { locked: 'lab_keycard' }) ?? this.site(L, 'lab', s.x - 4, s.y - 4, 8, 6, 'S', { locked: 'lab_keycard' });
    if (lab) this.path(L, lab);
    void rng;
    this.collectOpen(L);
  }

  // ---------------------------------------------------------------- Small places

  stampCamp(s: Tile, friendly: boolean, rng: () => number): Loc {
    const L = this.addLoc('camp', `Trại ${this.name('camp', rng)}`, s.x, s.y, CAMP_R, {
      hidden: true,
      ...(friendly ? { friendly: true, desc: 'Trại người sống sót. Có người cần giúp đỡ.' } : { hostile: true }),
    });
    this.clearing(s.x, s.y, CAMP_R);
    // Tents around the fire: a tent and its door side per place, whoever lives there (friendly camps).
    const places: [number, number, DoorSide][] = [[-1, -6, 'S'], [-6, -1, 'E'], [4, -2, 'S'], [-6, -5, 'S'], [3, -6, 'S'], [-5, 3, 'S'], [3, 3, 'S']];
    const roles: (NpcRole | undefined)[] = friendly ? CAMP_TENTS[this.camps++ % CAMP_TENTS.length]! : Array.from({ length: 3 + Math.floor(rng() * 2) });
    if (rng() < 0.5) places.push(...places.splice(1, 3));
    for (const role of roles) {
      while (places.length) {
        const [dx, dy, side] = places.shift()!;
        if (this.site(L, 'tent', s.x + dx, s.y + dy, 3, 3, side, { role })) break;
      }
    }
    for (const t of L.sites) this.path(L, t);
    this.keep(s.x, s.y);
    if (!friendly) L.lairSpots.push({ x: s.x + 1, y: s.y + 1, theme: 'nest' });
    this.collectOpen(L);
    return L;
  }

  stampFarm(s: Tile, rng: () => number, lair: boolean): Loc {
    const L = this.addLoc('farm', `Trang trại ${this.name('farm', rng)}`, s.x, s.y, 10, { hidden: true, ...(lair ? { hostile: true } : {}) });
    this.clearing(s.x, s.y, 10);
    this.site(L, 'farmhouse', s.x - 7, s.y - 6, 6, 5, rng() < 0.4 ? 'E' : 'S');
    this.site(L, 'barn', s.x + 1, s.y - 7, 6, 6, 'S');
    for (let y = s.y + 2; y < s.y + 8; y++) {
      for (let x = s.x - 5; x < s.x + 5; x++) {
        if (!this.blockedTile(x, y) && !(this.occ[this.idx(x, y)] & OCC_KEEP)) {
          this.set(x, y, Terrain.Farmland);
          this.occ[this.idx(x, y)] |= OCC_NOBLOCK;
        }
      }
    }
    for (const b of L.sites) this.path(L, b);
    if (lair) L.lairSpots.push({ x: s.x, y: s.y, theme: 'nest' });
    this.collectOpen(L);
    return L;
  }

  stampCabin(s: Tile, rng: () => number): Loc {
    const L = this.addLoc('cabin', `Cabin ${this.name('cabin', rng)}`, s.x, s.y, 4, { hidden: true });
    this.clearing(s.x, s.y, 3);
    const side: DoorSide = rng() < 0.35 ? 'E' : 'S';
    this.site(L, 'cabin', s.x - 2, s.y - 2, 5, 4, side) ?? this.site(L, 'cabin', s.x - 2, s.y - 1, 4, 3, 'S') ?? this.site(L, 'cabin', s.x - 1, s.y - 1, 3, 3, 'E');
    this.collectOpen(L);
    return L;
  }

  stampRuin(s: Tile, rng: () => number, lair: boolean): Loc {
    const L = this.addLoc('ruin', `Phế tích ${this.name('ruin', rng)}`, s.x, s.y, 7, { hidden: true, ...(lair ? { hostile: true } : {}) });
    this.clearing(s.x, s.y, 7);
    const n = 2 + Math.floor(rng() * 2);
    const base = rng() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const a = base + (k / n) * Math.PI * 2;
      const fw = 3 + Math.floor(rng() * 3);
      const fh = 3 + Math.floor(rng() * 2);
      const fx = Math.round(s.x + Math.cos(a) * 4 - fw / 2);
      const fy = Math.round(s.y + Math.sin(a) * 4 - fh / 2);
      this.ruin(L, 'house', fx, fy, fw, fh, this.sideToward(fx + fw / 2, fy + fh / 2, s.x, s.y), rng);
    }
    this.keep(s.x, s.y);
    if (lair) L.lairSpots.push({ x: s.x, y: s.y, theme: 'ruin' });
    this.collectOpen(L);
    return L;
  }

  /** Cave: at the foot of the range (mouth next to Mountain) or a rocky mound with a mouth. */
  stampCave(s: Tile, rng: () => number, lair: boolean): Loc | null {
    const i = this.idx(s.x, s.y);
    const nearCore = this.ridgeD[i] - this.coreW(this.ridgeT[i]) < 7;
    if (!nearCore) {
      const mr = 3 + rng() * 1.2;
      for (let y = s.y - 5; y <= s.y + 5; y++) {
        for (let x = s.x - 5; x <= s.x + 5; x++) {
          if (this.blockedTile(x, y)) continue;
          if (Math.hypot(x - s.x, y - s.y) < mr * (0.8 + 0.4 * valueNoise(x / 2, y / 2, this.seed + 77))) this.set(x, y, Terrain.Mountain);
        }
      }
    }
    const mouth = this.mouthNear(s.x, s.y, nearCore ? 8 : 6);
    if (!mouth) return null;
    const L = this.addLoc('cave', `Hang ${this.name('cave', rng)}`, nearCore ? mouth.x : s.x, nearCore ? mouth.y : s.y, 5, {
      hidden: true,
      ...(lair ? { hostile: true } : {}),
    });
    this.keep(mouth.x, mouth.y);
    for (const [dx, dy] of DIRS4) this.keep(mouth.x + dx, mouth.y + dy);
    const themes: LairTheme[] = ['cave', 'cave', 'mine', 'nest'];
    if (lair) L.lairSpots.push({ ...mouth, theme: themes[Math.floor(rng() * themes.length)] });
    this.collectOpen(L);
    return L;
  }

  // ---------------------------------------------------------------- 3. Boss lair and homes

  placeBoss(): void {
    const rng = this.rng(3);
    const s = this.findSpot(rng, {
      regions: [R_MOUNTAIN, R_WILD, R_FOREST],
      r: 6,
      gap: 14,
      pred: (x, y) => tileDist(x, y, this.spawn.x, this.spawn.y) >= BOSS_MIN_SPAWN && !this.isCore(this.idx(x, y)) && !this.nearWaterAny(x, y, 5),
      score: (x, y) => Math.min(tileDist(x, y, this.spawn.x, this.spawn.y), 180) + (this.region[this.idx(x, y)] === R_MOUNTAIN ? 30 : 0),
    });
    this.boss = s ?? { x: Math.floor(this.w * 0.8), y: Math.floor(this.h * 0.2) };
    const { x, y } = this.boss;
    for (let yy = y - 6; yy <= y + 6; yy++) {
      for (let xx = x - 6; xx <= x + 6; xx++) {
        if (!this.inb(xx, yy) || (xx - x) ** 2 + (yy - y) ** 2 > 36) continue;
        const i = this.idx(xx, yy);
        if (this.ter[i] === Terrain.Mountain && (xx - x) ** 2 + (yy - y) ** 2 <= 9) this.ter[i] = Terrain.Rocky;
        this.occ[i] |= OCC_LOC | OCC_NOBLOCK;
      }
    }
  }

  nearWaterAny(x: number, y: number, r: number): boolean {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (this.inb(x + dx, y + dy) && this.wk[this.idx(x + dx, y + dy)]) return true;
    return false;
  }

  noBuildCircles(): { x: number; y: number; r: number }[] {
    const out: { x: number; y: number; r: number }[] = [];
    for (const L of this.locs) if (NO_BUILD_KINDS.includes(L.loc.kind)) out.push({ x: L.loc.x, y: L.loc.y, r: L.loc.r + NO_BUILD_MARGIN });
    return out;
  }

  placeHomes(): void {
    const rng = this.rng(4);
    const { w, h } = this;
    const n = w * h;
    // Walkable-land summed area table for the land-share test.
    const sat = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        const t = this.ter[y * w + x] as Terrain;
        row += isLand(t) && walkableTerrain(t) ? 1 : 0;
        sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
      }
    }
    const box = (x0: number, y0: number, x1: number, y1: number) =>
      sat[(y1 + 1) * (w + 1) + x1 + 1] - sat[y0 * (w + 1) + x1 + 1] - sat[(y1 + 1) * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
    const nb = this.noBuildCircles();
    const lairSpots = this.locs.flatMap((L) => L.lairSpots);
    const okRegion = new Set([R_FOREST, R_MOUNTAIN, R_GRASS, R_RIVER]);
    const valid = new Uint8Array(n);
    const validList: Tile[] = [];
    const m = Math.max(HOME_EDGE_MARGIN, 20);
    for (let y = m; y < h - m; y++) {
      for (let x = m; x < w - m; x++) {
        const i = y * w + x;
        if (!okRegion.has(this.region[i])) continue;
        if (this.region[i] === R_MOUNTAIN && this.ridgeD[i] - this.coreW(this.ridgeT[i]) < 6) continue;
        let ok = true;
        for (let dy = HOUSE_CLEAR.dy0; dy <= HOUSE_CLEAR.dy1 && ok; dy++) {
          for (let dx = HOUSE_CLEAR.dx0; dx <= HOUSE_CLEAR.dx1 && ok; dx++) {
            const j = i + dy * w + dx;
            if (!groundTerrain(this.ter[j] as Terrain) || this.ter[j] === Terrain.Farmland || this.occ[j] & (OCC_LOC | OCC_BLD | OCC_ROAD)) ok = false;
          }
        }
        if (!ok) continue;
        if (box(x - 6, y - 6, x + 6, y + 6) < 169 * 0.82) continue;
        if (tileDist(x, y, this.boss.x, this.boss.y) < BOSS_HOME_GAP) continue;
        if (this.distToCity(x, y) < HOME_CLAIM_RADIUS + NO_BUILD_MARGIN + 6) continue;
        if (nb.some((c) => tileDist(x, y, c.x, c.y) < c.r + HOME_CLAIM_RADIUS + 1)) continue;
        if (lairSpots.some((l) => tileDist(x, y, l.x, l.y) < LAIR_HOME_MIN + 1)) continue;
        valid[i] = 1;
        validList.push({ x, y });
      }
    }
    const sites = packSites(valid, validList, w, h, m, rng);
    // Keep at most MAX_HOME_SITES, nearest to the spawn first (the habitable middle).
    sites.sort((a, b) => tileDist(a.x, a.y, this.spawn.x, this.spawn.y) - tileDist(b.x, b.y, this.spawn.x, this.spawn.y));
    this.homes = sites.slice(0, MAX_HOME_SITES);
    for (const s of this.homes) {
      this.homeRegions.push(REGION_ORDER[this.region[this.idx(s.x, s.y)]]);
      // The house, its apron and the tile around: nothing grows there.
      for (let yy = s.y + HOUSE_CLEAR.dy0; yy <= s.y + HOUSE_CLEAR.dy1; yy++) for (let xx = s.x + HOUSE_CLEAR.dx0; xx <= s.x + HOUSE_CLEAR.dx1; xx++) this.keep(xx, yy);
    }
  }

  // ---------------------------------------------------------------- 4. Lairs

  lairNearCount(h: Tile): number {
    let n = 0;
    for (const L of this.locs) {
      for (const s of L.lairSpots) {
        const d = tileDist(h.x, h.y, s.x, s.y);
        if (d >= LAIR_HOME_MIN && d <= LAIR_HOME_RANGE) n++;
      }
    }
    return n;
  }

  lairSpotCount(): number {
    let n = 0;
    for (const L of this.locs) n += L.lairSpots.length;
    return n;
  }

  /** Whether a lair host of radius r may stand at (x, y): away from homes, other lairs, the boss lair. */
  lairHostOk(x: number, y: number, extraHomeGap = 0): boolean {
    if (minTileDist(x, y, this.homes) < LAIR_HOME_MIN + 3 + extraHomeGap) return false;
    if (tileDist(x, y, this.boss.x, this.boss.y) < 20) return false;
    for (const L of this.locs) for (const s of L.lairSpots) if (tileDist(x, y, s.x, s.y) < LAIR_APART) return false;
    return true;
  }

  /** A small hostile place hosting a lair at spot s, kind by region. */
  stampLairHost(s: Tile, rng: () => number): Loc | null {
    const reg = this.region[this.idx(s.x, s.y)];
    const roll = rng();
    let kind: 'cave' | 'ruin' | 'camp' | 'farm';
    if (reg === R_MOUNTAIN) kind = roll < 0.7 ? 'cave' : 'ruin';
    else if (reg === R_FOREST) kind = roll < 0.4 ? 'cave' : roll < 0.7 ? 'ruin' : 'camp';
    else if (reg === R_GRASS) kind = roll < 0.35 ? 'farm' : roll < 0.65 ? 'ruin' : 'camp';
    else if (reg === R_RIVER) kind = roll < 0.5 ? 'camp' : 'ruin';
    else kind = roll < 0.4 ? 'ruin' : roll < 0.7 ? 'camp' : 'cave';
    const L =
      kind === 'cave'
        ? this.stampCave(s, rng, true)
        : kind === 'ruin'
          ? this.stampRuin(s, rng, true)
          : kind === 'farm'
            ? this.stampFarm(s, rng, true)
            : this.stampCamp(s, false, rng);
    if (!L) return null;
    // The entrance must keep the home rules too.
    L.lairSpots = L.lairSpots.filter((sp) => minTileDist(sp.x, sp.y, this.homes) >= LAIR_HOME_MIN);
    return L;
  }

  /** Greedy cover: lair hosts so every home gets LAIR_NEAR_HOME lairs within LAIR_HOME_MIN..LAIR_HOME_RANGE. */
  lairsNearHomes(budget: number): void {
    const rng = this.rng(5);
    const bad = new Set<number>();
    for (let iter = 0; iter < 80 && budget > 0; iter++) {
      const deficits = this.homes.map((h) => Math.max(0, LAIR_NEAR_HOME - this.lairNearCount(h)));
      if (!deficits.some((d) => d > 0)) break;
      let best: { x: number; y: number; s: number } | null = null;
      this.homes.forEach((h, hi) => {
        if (!deficits[hi]) return;
        for (let k = 0; k < 90; k++) {
          const a = rng() * Math.PI * 2;
          const d = LAIR_HOME_MIN + 5 + rng() * (LAIR_HOME_RANGE - LAIR_HOME_MIN - 11);
          const x = Math.floor(h.x + Math.cos(a) * d);
          const y = Math.floor(h.y + Math.sin(a) * d);
          if (x < 20 || y < 20 || x >= this.w - 20 || y >= this.h - 20 || bad.has(this.idx(x, y))) continue;
          const i = this.idx(x, y);
          if (this.region[i] === R_CITY || this.occ[i] & (OCC_LOC | OCC_BLD)) continue;
          if (!this.lairHostOk(x, y)) continue;
          if (this.locs.some((L) => L.loc.kind !== 'city' && L.loc.kind !== 'pass' && tileDist(x, y, L.loc.x, L.loc.y) < L.loc.r + 13)) continue;
          if (landShare(this.view, x, y, 5) < 0.85) continue;
          let s = 0;
          this.homes.forEach((h2, hj) => {
            const dd = tileDist(x, y, h2.x, h2.y);
            if (deficits[hj] && dd >= LAIR_HOME_MIN + 4 && dd <= LAIR_HOME_RANGE - 5) s += deficits[hj];
          });
          s += rng() * 0.5;
          if (!best || s > best.s) best = { x, y, s };
        }
      });
      if (!best) break;
      const b: { x: number; y: number; s: number } = best;
      const before = this.lairSpotCount();
      const L = this.stampLairHost(b, rng);
      if (!L || this.lairSpotCount() === before) {
        bad.add(this.idx(b.x, b.y));
        continue;
      }
      budget -= this.lairSpotCount() - before;
    }
  }

  smallPlaces(): void {
    const rng = this.rng(6);
    const land = [R_FOREST, R_GRASS, R_RIVER, R_WILD];
    // Friendly camps (3).
    for (let k = 0; k < 3; k++) {
      const s = this.findSpot(rng, { regions: land, r: CAMP_R, gap: 26, score: (x, y) => Math.min(minTileDist(x, y, this.locs.map((L) => L.loc)), 70) });
      if (s) this.stampCamp(s, true, rng);
    }
    // Hostile camps (3).
    for (let k = 0; k < 3; k++) {
      const s = this.findSpot(rng, { regions: land, r: 6, gap: 20, homeGap: LAIR_HOME_MIN + 3, pred: (x, y) => this.lairHostOk(x, y) });
      if (s) this.stampCamp(s, false, rng);
    }
    // Farms (4), one or two with a nest.
    for (let k = 0; k < 4; k++) {
      const withLair = k < 2;
      const s = this.findSpot(rng, {
        regions: [R_GRASS, R_RIVER],
        r: 10,
        gap: 16,
        homeGap: withLair ? LAIR_HOME_MIN + 3 : undefined,
        pred: withLair ? (x, y) => this.lairHostOk(x, y) : undefined,
      });
      if (s) this.stampFarm(s, rng, withLair);
    }
    // Cabins (7) in the forest.
    for (let k = 0; k < 7; k++) {
      const s = this.findSpot(rng, { regions: [R_FOREST, R_MOUNTAIN, R_WILD], r: 4, gap: 18 });
      if (s) this.stampCabin(s, rng);
    }
    // Ruins (3) in the wild.
    for (let k = 0; k < 3; k++) {
      const s = this.findSpot(rng, { regions: [R_WILD, R_GRASS, R_FOREST], r: 7, gap: 18, homeGap: LAIR_HOME_MIN + 3, pred: (x, y) => this.lairHostOk(x, y) });
      if (s) this.stampRuin(s, rng, true);
    }
    // Mountain caves (3).
    for (let k = 0; k < 3; k++) {
      const s = this.findSpot(rng, {
        regions: [R_MOUNTAIN],
        r: 5,
        gap: 16,
        blockedShare: 0.3,
        homeGap: LAIR_HOME_MIN + 3,
        pred: (x, y) => {
          const i = this.idx(x, y);
          const d = this.ridgeD[i] - this.coreW(this.ridgeT[i]);
          return d > 2 && d < 6 && this.lairHostOk(x, y);
        },
      });
      if (s) this.stampCave(s, rng, true);
    }
    // At least 2 caves (homes can crowd the foothills): rocky mounds in the forest or the wild, relaxed spacing.
    for (let k = 0; k < 8 && this.locs.filter((L) => L.loc.kind === 'cave').length < 2; k++) {
      const s = this.findSpot(rng, { regions: [R_MOUNTAIN, R_FOREST, R_WILD], r: 6, gap: 12, homeGap: LAIR_HOME_MIN + 1, pred: (x, y) => this.lairHostOk(x, y) });
      if (s) this.stampCave(s, rng, true);
    }
  }

  /** Lair records from the spots: at most LAIR_COUNT (spots near homes first, the story lair always), extra hosts if short. */
  finalizeLairs(): void {
    const rng = this.rng(7);
    // Fill up when short: extra caves / ruins away from homes.
    for (let guard = 0; this.lairSpotCount() < LAIR_COUNT && guard < 30; guard++) {
      const s = this.findSpot(rng, {
        regions: [R_MOUNTAIN, R_WILD, R_FOREST, R_GRASS, R_RIVER],
        r: 6,
        gap: 14,
        homeGap: LAIR_HOME_MIN + 3,
        pred: (x, y) => this.lairHostOk(x, y),
      });
      if (!s) break;
      this.stampLairHost(s, rng);
    }
    // Entrances must stand on open ground (a later tent / wall may cover a planned spot): move to the nearest open tile.
    for (const L of this.locs) {
      L.lairSpots = L.lairSpots.flatMap((sp) => {
        const t = this.t(sp.x, sp.y);
        if (walkableTerrain(t) && isLand(t) && !(this.occ[this.idx(sp.x, sp.y)] & OCC_BLD && t !== Terrain.Floor)) return [sp];
        const alt = L.open
          .filter((o) => !(this.occ[this.idx(o.x, o.y)] & OCC_BLD) && isLand(this.t(o.x, o.y)))
          .sort((a, b) => tileDist(a.x, a.y, sp.x, sp.y) - tileDist(b.x, b.y, sp.x, sp.y))[0];
        return alt ? [{ x: alt.x, y: alt.y, theme: sp.theme }] : [];
      });
    }
    type Cand = { L: Loc; sp: { x: number; y: number; theme: LairTheme }; prio: number };
    const cands: Cand[] = [];
    for (const L of this.locs) {
      for (const sp of L.lairSpots) {
        let prio = 0;
        if (L.loc.kind === 'hospital') prio = 100;
        else if (this.homes.some((h) => {
          const d = tileDist(h.x, h.y, sp.x, sp.y);
          return d >= LAIR_HOME_MIN && d <= LAIR_HOME_RANGE;
        })) prio = 50;
        else if (['district', 'mine', 'factory', 'town'].includes(L.loc.kind)) prio = 30;
        cands.push({ L, sp, prio: prio + rng() });
      }
    }
    // Drop spots that crowd each other (keep the higher priority).
    cands.sort((a, b) => b.prio - a.prio);
    const kept: Cand[] = [];
    for (const c of cands) {
      if (kept.length >= LAIR_COUNT) break;
      if (kept.some((k) => tileDist(k.sp.x, k.sp.y, c.sp.x, c.sp.y) < 6)) continue;
      kept.push(c);
    }
    for (const L of this.locs) L.lairSpots = [];
    kept.forEach((c) => this.makeLair(c.L, c.sp, rng));
    // Unused spots of hostile places: they stay hostile (monsters around) but have no lair.
  }

  /** A lair record at spot sp of host L (id lr<n>, next number). */
  makeLair(L: Loc, sp: { x: number; y: number; theme: LairTheme }, rng: () => number): LairSite {
    L.lairSpots.push(sp);
    const theme = sp.theme;
    const def = LAIR_THEMES[theme];
    const prefix = def.name.split(' {loc}')[0];
    const name = L.loc.name.startsWith(prefix + ' ') ? L.loc.name : def.name.replace('{loc}', L.loc.name);
    const objective: LairObjective = def.objectives[Math.floor(rng() * def.objectives.length)];
    const lair: LairSite = {
      id: `lr${this.lairs.length + 1 + this.gone.lairs}`,
      loc: L.loc.id,
      name,
      theme,
      objective,
      danger: 1,
      hidden: L.loc.hidden,
      x: sp.x,
      y: sp.y,
      seed: (hash2(sp.x, sp.y, this.seed) * 0x7fffffff) | 0,
    };
    if (L.loc.kind === 'hospital') lair.story = true;
    this.lairs.push(lair);
    L.loc.lairs = [...(L.loc.lairs ?? []), lair.id];
    L.loc.hostile = true;
    this.keep(sp.x, sp.y);
    for (const [dx, dy] of DIRS4) this.keep(sp.x + dx, sp.y + dy);
    return lair;
  }

  /** Dangers: region base + distance from the nearest home site; friendly places 0. */
  dangers(): void {
    const dangerAt = (x: number, y: number, region: RegionId): number => {
      const dh = this.homes.length ? minTileDist(x, y, this.homes) : 60;
      return Math.max(1, Math.min(5, Math.round(REGIONS[region].danger + (dh - LAIR_HOME_MIN) / 50)));
    };
    for (const lair of this.lairs) {
      const loc = this.locs.find((L) => L.loc.id === lair.loc)!.loc;
      lair.danger = lair.story ? 3 : dangerAt(lair.x, lair.y, loc.region);
      if (loc.kind === 'district') lair.danger = Math.max(4, lair.danger);
    }
    for (const L of this.locs) {
      const loc = L.loc;
      if (loc.friendly) loc.danger = 0;
      else if (loc.kind === 'city') loc.danger = 4;
      else if (loc.kind === 'bridge' || loc.kind === 'pass' || loc.kind === 'cabin' || loc.kind === 'island') loc.danger = Math.min(2, dangerAt(loc.x, loc.y, loc.region));
      else {
        const lairD = this.lairs.filter((l) => l.loc === loc.id).map((l) => l.danger);
        loc.danger = lairD.length ? Math.max(...lairD) : dangerAt(loc.x, loc.y, loc.region);
      }
    }
  }

  // ---------------------------------------------------------------- 5. Roads, bridges, fords

  roads(): void {
    const rng = this.rng(8);
    const { w, h } = this;
    // Network nodes: settlements, big places, friendly camps, farms, city gates.
    const pts: Tile[] = [];
    for (const L of this.locs) {
      const k = L.loc.kind;
      if (k === 'town' || k === 'village' || k === 'factory' || k === 'water_plant' || k === 'mine' || k === 'radio_tower' || k === 'farm' || (k === 'camp' && L.loc.friendly)) {
        pts.push(this.roadEnd(L));
      }
    }
    const { x: X, y: Y, s: S } = this.city;
    const mid = Math.floor(S / 2) - 1;
    const gates = [
      { x: X + mid, y: Y - 1 },
      { x: X + mid, y: Y + S },
      { x: X - 1, y: Y + mid },
      { x: X + S, y: Y + mid },
    ];
    for (const g of gates) if (this.inb(g.x, g.y) && !this.wk[this.idx(g.x, g.y)] && this.t(g.x, g.y) !== Terrain.Mountain) pts.push(g);
    // Prim MST + a few loops.
    const n = pts.length;
    const inTree = new Uint8Array(n);
    const edges: [number, number][] = [];
    if (n) inTree[0] = 1;
    for (let added = 1; added < n; added++) {
      let bi = -1;
      let bj = -1;
      let bd = Infinity;
      for (let i = 0; i < n; i++) {
        if (!inTree[i]) continue;
        for (let j = 0; j < n; j++) {
          if (inTree[j]) continue;
          const d = tileDist(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
          if (d < bd) {
            bd = d;
            bi = i;
            bj = j;
          }
        }
      }
      if (bj < 0) break;
      inTree[bj] = 1;
      edges.push([bi, bj]);
    }
    for (let k = 0; k < 4 && n > 3; k++) {
      const i = Math.floor(rng() * n);
      let bj = -1;
      let bd = Infinity;
      for (let j = 0; j < n; j++) {
        if (j === i || edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) continue;
        const d = tileDist(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
        if (d < bd) {
          bd = d;
          bj = j;
        }
      }
      if (bj >= 0 && bd < 140) edges.push([i, bj]);
    }
    // Roads across the rivers: extra edges whose straight line crosses river water (so rivers get bridges).
    const crossesRiver = (a: Tile, b: Tile): boolean => {
      const d = Math.ceil(tileDist(a.x, a.y, b.x, b.y));
      for (let k = 1; k < d; k++) {
        const x = Math.round(a.x + ((b.x - a.x) * k) / d);
        const y = Math.round(a.y + ((b.y - a.y) * k) / d);
        if (this.wk[this.idx(x, y)] === WK_RIVER) return true;
        if (this.wk[this.idx(x, y)] === WK_LAKE || this.inCity(x, y)) return false;
      }
      return false;
    };
    const cross: { i: number; j: number; d: number }[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = tileDist(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
        if (d > 110 || edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) continue;
        if (crossesRiver(pts[i], pts[j])) cross.push({ i, j, d });
      }
    }
    cross.sort((a, b) => a.d - b.d);
    let extra = 0;
    const used = new Set<number>();
    for (const c of cross) {
      if (extra >= 7) break;
      if (used.has(c.i) || used.has(c.j)) continue;
      used.add(c.i);
      used.add(c.j);
      edges.push([c.i, c.j]);
      extra++;
    }
    // Every river gets crossings: at 35 % and 70 % of its length, join the nearest network nodes on both banks.
    for (const r of this.rivers) {
      const m = r.pts.length;
      if (m < 30) continue;
      for (const f of [0.35, 0.7]) {
        const k = Math.floor(m * f);
        const p = r.pts[k];
        if (this.inCity(p.x, p.y, 10) || Math.hypot(p.x - this.lake.x, p.y - this.lake.y) < this.lake.r + 8) continue;
        const a = r.pts[Math.max(0, k - 4)];
        const b = r.pts[Math.min(m - 1, k + 4)];
        const nx = -(b.y - a.y);
        const ny = b.x - a.x;
        let left = -1;
        let right = -1;
        let dl = 95;
        let dr = 95;
        pts.forEach((q, qi) => {
          const d = tileDist(q.x, q.y, p.x, p.y);
          const side = (q.x - p.x) * nx + (q.y - p.y) * ny;
          if (side > 0 && d < dl) {
            dl = d;
            left = qi;
          } else if (side < 0 && d < dr) {
            dr = d;
            right = qi;
          }
        });
        if (left >= 0 && right >= 0 && !edges.some(([e1, e2]) => (e1 === left && e2 === right) || (e1 === right && e2 === left))) edges.push([left, right]);
      }
    }
    // Cost grid (0 = impassable).
    const cost = new Float32Array(w * h);
    const updateCost = (i: number) => {
      const t = this.ter[i];
      const k = this.wk[i];
      const o = this.occ[i];
      let c = 0;
      if (k === WK_SEA || k === WK_LAKE) c = 0;
      else if (k === WK_RIVER) c = t === Terrain.Water ? 22 : 12;
      else if (t === Terrain.Mountain || t === Terrain.Wall || t === Terrain.Floor || o & OCC_BLD) c = 0;
      else if (t === Terrain.Road || t === Terrain.Pavement || t === Terrain.Bridge) c = 3;
      else if (o & OCC_KEEP && !(o & OCC_ROAD)) c = 30;
      else if (t === Terrain.Farmland) c = 25;
      else if (t === Terrain.Forest) c = 15;
      else if (t === Terrain.Rocky) c = 13;
      else if (t === Terrain.Sand) c = 12;
      else c = 10;
      cost[i] = c;
    };
    for (let i = 0; i < w * h; i++) updateCost(i);
    for (const s of this.homes) {
      for (let y = s.y - ROAD_HOME_GAP; y <= s.y + ROAD_HOME_GAP; y++) for (let x = s.x - ROAD_HOME_GAP; x <= s.x + ROAD_HOME_GAP; x++) cost[this.idx(x, y)] = 0;
    }
    for (const l of this.lairs) cost[this.idx(l.x, l.y)] = 0;
    for (let y = this.boss.y - 4; y <= this.boss.y + 4; y++) for (let x = this.boss.x - 4; x <= this.boss.x + 4; x++) if (this.inb(x, y)) cost[this.idx(x, y)] = 0;
    // Island never: its lake is impassable for roads.
    const deck = new Uint8Array(w * h);
    for (const [a, b] of edges) {
      const path = astar(cost, w, h, this.idx(pts[a].x, pts[a].y), this.idx(pts[b].x, pts[b].y));
      if (!path) continue;
      // A crossing is a ford (shallow) 1 time in 4, else a bridge.
      let crossing: number[] = [];
      const flush = () => {
        if (!crossing.length) return;
        const ford = false;
        for (const i of crossing) {
          if (ford) {
            this.ter[i] = Terrain.Shallow;
          } else {
            this.ter[i] = Terrain.Bridge;
            deck[i] = 1;
          }
          this.occ[i] |= OCC_ROAD | OCC_KEEP;
          updateCost(i);
        }
        crossing = [];
      };
      for (let k = 0; k < path.length; k++) {
        const i = path[k];
        const x = i % w;
        const y = (i - x) / w;
        // Second lane: perpendicular neighbour.
        const prev = path[Math.max(0, k - 1)];
        const next = path[Math.min(path.length - 1, k + 1)];
        const dx = (next % w) - (prev % w);
        const dy = Math.floor(next / w) - Math.floor(prev / w);
        const lane = Math.abs(dx) >= Math.abs(dy) ? this.idx(x, Math.min(h - 1, y + 1)) : this.idx(Math.min(w - 1, x + 1), y);
        for (const j of [i, lane]) {
          if (j !== i && cost[j] === 0) continue;
          if (this.wk[j] === WK_RIVER && this.ter[j] !== Terrain.Bridge) {
            if (!crossing.includes(j)) crossing.push(j);
            continue;
          }
          if (this.wk[j]) continue;
          const t = this.ter[j];
          if (t === Terrain.Pavement || t === Terrain.Bridge || t === Terrain.Floor || t === Terrain.Wall) continue;
          if (this.occ[j] & OCC_BLD) continue;
          this.ter[j] = Terrain.Road;
          this.occ[j] |= OCC_ROAD;
          updateCost(j);
        }
        if (this.wk[i] !== WK_RIVER) flush();
      }
      flush();
    }
    this.extraBridges(deck);
    // Bridges: connected deck tiles.
    const seen = new Uint8Array(w * h);
    const nameRng = this.rng(9);
    for (let i = 0; i < w * h; i++) {
      if (!deck[i] || seen[i]) continue;
      const tiles: Tile[] = [];
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const j = stack.pop()!;
        const x = j % w;
        const y = (j - x) / w;
        tiles.push({ x, y });
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (!this.inb(nx, ny)) continue;
            const k = ny * w + nx;
            if (deck[k] && !seen[k]) {
              seen[k] = 1;
              stack.push(k);
            }
          }
        }
      }
      const cx = Math.round(tiles.reduce((s, t) => s + t.x, 0) / tiles.length);
      const cy = Math.round(tiles.reduce((s, t) => s + t.y, 0) / tiles.length);
      const id = `br${this.bridges.length + 1}`;
      const name = `Cầu ${this.name('bridge', nameRng)}`;
      this.bridges.push({ id, name, x: cx, y: cy, tiles, broken: false });
      const L = this.addLoc('bridge', name, cx, cy, 3, { resources: undefined });
      for (const t of tiles) this.occ[this.idx(t.x, t.y)] &= ~OCC_LOC;
      void L;
    }
  }

  /**
   * Too few crossings (the roads found ways around): straight 2-wide decks across rivers at points far from the other
   * decks, until there are MIN_BRIDGES (every river away from the city and the big lake).
   */
  extraBridges(deck: Uint8Array): void {
    const { w } = this;
    const decks = (): Tile[] => {
      const out: Tile[] = [];
      for (let i = 0; i < deck.length; i++) if (deck[i]) out.push({ x: i % w, y: Math.floor(i / w) });
      return out;
    };
    const components = (): number => {
      const tiles = decks();
      const seen = new Set<number>();
      let n = 0;
      for (const t of tiles) {
        const i0 = this.idx(t.x, t.y);
        if (seen.has(i0)) continue;
        n++;
        const stack = [i0];
        seen.add(i0);
        while (stack.length) {
          const j = stack.pop()!;
          const x = j % w;
          const y = (j - x) / w;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!this.inb(x + dx, y + dy)) continue;
              const k = this.idx(x + dx, y + dy);
              if (deck[k] && !seen.has(k)) {
                seen.add(k);
                stack.push(k);
              }
            }
          }
        }
      }
      return n;
    };
    let count = components();
    if (count >= MIN_BRIDGES) return;
    const cands: { p: Tile; nx: number; ny: number }[] = [];
    for (const r of this.rivers) {
      const m = r.pts.length;
      for (let k = 8; k < m - 8; k += 6) {
        const p = r.pts[k];
        if (this.inCity(p.x, p.y, 10) || Math.hypot(p.x - this.lake.x, p.y - this.lake.y) < this.lake.r + 8) continue;
        if (Math.min(p.x, p.y, this.w - 1 - p.x, this.h - 1 - p.y) < SEA_EDGE + 6) continue;
        const a = r.pts[k - 4];
        const b = r.pts[k + 4];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        cands.push({ p, nx: -(b.y - a.y) / len, ny: (b.x - a.x) / len });
      }
    }
    // Farthest from the existing decks first.
    const far = (p: Tile) => minTileDist(p.x, p.y, decks());
    for (let guard = 0; guard < 12 && count < MIN_BRIDGES && cands.length; guard++) {
      cands.sort((u, v) => far(v.p) - far(u.p));
      const c = cands.shift()!;
      if (far(c.p) < 40) break;
      // Walk both ways along the normal while on river water; 4-connected line, two lanes.
      const line: Tile[] = [];
      let ok = true;
      for (const dir of [1, -1]) {
        let px = c.p.x;
        let py = c.p.y;
        for (let t = 1; t < 16; t++) {
          const x = Math.round(c.p.x + c.nx * t * dir);
          const y = Math.round(c.p.y + c.ny * t * dir);
          if (!this.inb(x, y)) {
            ok = false;
            break;
          }
          if (x !== px && y !== py) line.push({ x: px, y });
          line.push({ x, y });
          px = x;
          py = y;
          if (this.wk[this.idx(x, y)] !== WK_RIVER) break;
          if (t === 15) ok = false;
        }
      }
      line.push({ x: c.p.x, y: c.p.y });
      if (!ok) continue;
      const lane = Math.abs(c.nx) >= Math.abs(c.ny) ? { x: 0, y: 1 } : { x: 1, y: 0 };
      const tiles: Tile[] = [];
      for (const t of line) tiles.push(t, { x: t.x + lane.x, y: t.y + lane.y });
      const water = tiles.filter((t) => this.inb(t.x, t.y) && this.wk[this.idx(t.x, t.y)] === WK_RIVER);
      if (!water.length || water.some((t) => this.occ[this.idx(t.x, t.y)] & OCC_BLD)) continue;
      for (const t of water) {
        const i = this.idx(t.x, t.y);
        this.ter[i] = Terrain.Bridge;
        this.occ[i] |= OCC_ROAD | OCC_KEEP;
        deck[i] = 1;
      }
      count = components();
    }
  }

  /** Where a road ends at a location: its center, or the nearest open tile to it. */
  roadEnd(L: Loc): Tile {
    const { x, y } = L.loc;
    if (walkableTerrain(this.t(x, y)) && !this.wk[this.idx(x, y)] && !(this.occ[this.idx(x, y)] & OCC_BLD)) return { x, y };
    let best: Tile = { x, y };
    let bd = Infinity;
    for (const o of L.open) {
      const d = tileDist(o.x, o.y, x, y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  /** Natural fords: two per river, away from bridges, lakes and the sea. */
  fords(): void {
    const rng = this.rng(10);
    for (const r of this.rivers) {
      const n = r.pts.length;
      if (n < 20) continue;
      let made = 0;
      for (const f of [0.3, 0.65, 0.5, 0.85, 0.15]) {
        if (made >= 2) break;
        const p = r.pts[Math.floor(n * f + (rng() - 0.5) * n * 0.08)];
        if (!p) continue;
        if (this.bridges.some((b) => tileDist(p.x, p.y, b.x, b.y) < 25)) continue;
        if (Math.hypot(p.x - this.lake.x, p.y - this.lake.y) < this.lake.r + 6) continue;
        if (this.edgeDist(Math.floor(p.x), Math.floor(p.y)) < 14) continue;
        for (let y = Math.floor(p.y - 4); y <= p.y + 4; y++) {
          for (let x = Math.floor(p.x - 4); x <= p.x + 4; x++) {
            if (!this.inb(x, y)) continue;
            const i = this.idx(x, y);
            if (this.wk[i] !== WK_RIVER || Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > 3.6) continue;
            this.ter[i] = Terrain.Shallow;
          }
        }
        made++;
      }
    }
  }

  // ---------------------------------------------------------------- 6. NPCs, chests, nodes, notes

  npcsPlace(): void {
    const rng = this.rng(11);
    const taken = new Set<number>();
    const put = (L: Loc, role: NpcRole) => {
      const { x: cx, y: cy } = L.loc;
      const cands = L.open
        .filter((o) => {
          const i = this.idx(o.x, o.y);
          const d = tileDist(o.x, o.y, cx, cy);
          return d >= 1.5 && d <= 6 && !taken.has(i) && !(this.occ[i] & OCC_BLD) && !this.lairs.some((l) => Math.abs(l.x - o.x) + Math.abs(l.y - o.y) <= 2);
        })
        .sort((a, b) => tileDist(a.x, a.y, cx, cy) - tileDist(b.x, b.y, cx, cy));
      // Spread NPCs: prefer a tile at least 2 from other NPCs of this place.
      const pick = cands.find((c) => ![...taken].some((t) => Math.abs((t % this.w) - c.x) + Math.abs(Math.floor(t / this.w) - c.y) < 3)) ?? cands[0];
      if (!pick) return;
      const i = this.idx(pick.x, pick.y);
      taken.add(i);
      this.keep(pick.x, pick.y);
      this.npcs.push({
        id: `np${this.npcs.length + 1}`,
        loc: L.loc.id,
        name: this.name('npc', rng),
        role,
        x: pick.x + 0.5,
        y: pick.y + 0.5,
        a: Math.atan2(cy + 0.5 - (pick.y + 0.5), cx + 0.5 - (pick.x + 0.5)),
        look: Math.floor(rng() * 8),
      });
    };
    const campRoles: NpcRole[][] = [
      ['quest', 'scout'],
      ['quest', 'medic', 'trader'],
      ['quest', 'smith', 'scout'],
    ];
    let camp = 0;
    for (const L of this.locs) {
      if (!L.loc.friendly) continue;
      const k = L.loc.kind;
      const roles: NpcRole[] =
        k === 'town'
          ? ['quest', 'trader', 'medic', 'smith', 'elder', 'scout']
          : k === 'village'
            ? ['quest', 'elder', 'trader', 'medic']
            : k === 'radio_tower'
              ? ['radio']
              : k === 'camp'
                ? campRoles[camp++ % campRoles.length]
                : ['quest'];
      for (const r of roles) put(L, r);
    }
  }

  /**
   * The professions added by the living NPC round (2026-12-21, shared/npcAi.ts): guards, hunter, engineer, farmer,
   * innkeeper. Runs LAST, after every other placement, with its own random stream and name pools: the ids, spots and
   * names of the older NPCs (quests refer to them) and the nodes, chests and notes of a seed stay as they were.
   */
  settlersPlace(): void {
    const rng = this.rng(16);
    const reach = this.reach([this.idx(this.spawn.x, this.spawn.y)]);
    const taken = new Set<number>(this.npcs.map((n) => this.idx(Math.floor(n.x), Math.floor(n.y))));
    for (const list of Object.values(this.chestSpots)) for (const c of list) if (!c.site) taken.add(this.idx(c.x, c.y));
    for (const n of this.notes) if (!n.site) taken.add(this.idx(n.x, n.y));
    const spots = [...taken];
    for (const L of this.locs) {
      if (!L.loc.friendly) continue;
      const k = L.loc.kind;
      const roles: NpcRole[] =
        k === 'town'
          ? ['guard', 'guard', 'guard', 'guard', 'hunter', 'engineer', 'farmer', 'innkeeper']
          : k === 'village'
            ? ['guard', 'guard', 'farmer', 'engineer', 'innkeeper']
            : k === 'camp'
              ? ['guard']
              : [];
      const { x: cx, y: cy, r } = L.loc;
      for (const role of roles) {
        // Guards near the edge, farmers and hunters halfway out, the others around the square.
        const want = role === 'guard' ? 0.75 * r : role === 'farmer' || role === 'hunter' ? 0.6 * r : 0.4 * r;
        const best = this.post(L, L.open, want, reach, taken, spots, rng);
        if (!best) continue;
        const i = this.idx(best.x, best.y);
        taken.add(i);
        spots.push(i);
        this.npcs.push({
          id: `np${this.npcs.length + 1}`,
          loc: L.loc.id,
          name: this.name(role === 'guard' ? 'guardsman' : 'settler', rng),
          role,
          x: best.x + 0.5,
          y: best.y + 0.5,
          a: Math.atan2(cy - best.y, cx - best.x),
          look: Math.floor(rng() * 8),
        });
      }
    }
  }

  /** The best free tile of `open` for one more NPC of L, about `want` tiles from its center and away from `spots`. */
  private post(L: Loc, open: Tile[], want: number, reach: Uint8Array, taken: Set<number>, spots: number[], rng: () => number): Tile | null {
    const { x: cx, y: cy, r } = L.loc;
    let best: Tile | null = null;
    let bestScore = Infinity;
    for (const o of open) {
      const i = this.idx(o.x, o.y);
      const d = tileDist(o.x, o.y, cx, cy);
      if (d < 1.5 || d > r - 1 || !reach[i] || taken.has(i) || this.nodes[i] || this.occ[i] & OCC_BLD) continue;
      if (!walkableTerrain(this.ter[i] as Terrain) || this.lairs.some((l) => Math.abs(l.x - o.x) + Math.abs(l.y - o.y) <= 2)) continue;
      let near = Infinity;
      for (const t of spots) near = Math.min(near, Math.abs((t % this.w) - o.x) + Math.abs(Math.floor(t / this.w) - o.y));
      const score = Math.abs(d - want) + (near < 3 ? 6 : 0) - Math.min(near, 8) * 0.4 + rng() * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = o;
      }
    }
    return best;
  }

  /**
   * Rework phase 7 (shared/npcSocial.ts): the new professions (NEWCOMERS: town, village, camps, zone outposts) and a boat
   * captain at every dock. Runs after everything else with its own random stream, so terrain, places, chests, nodes and
   * the ids of the older NPCs of a seed stay as they were.
   */
  newcomersPlace(): void {
    const rng = this.rng(17);
    const start = [this.idx(this.spawn.x, this.spawn.y)];
    const foot = this.reach(start);
    const boat = this.reach(start, { boat: true });
    const taken = new Set<number>(this.npcs.map((n) => this.idx(Math.floor(n.x), Math.floor(n.y))));
    for (const list of Object.values(this.chestSpots)) for (const c of list) if (!c.site) taken.add(this.idx(c.x, c.y));
    for (const n of this.notes) if (!n.site) taken.add(this.idx(n.x, n.y));
    const spots = [...taken];
    const zoned = zonedMap(this.w, this.h);
    let camp = 0;
    for (const L of this.locs) {
      const loc = L.loc;
      const k = loc.kind;
      let roles: readonly NpcRole[] = [];
      if (k === 'dock') {
        // A landing with its captain: friendly ground, wide enough for him to stand, walk and sleep (wider on a bare cliff).
        loc.friendly = true;
        roles = ['captain'];
        for (loc.r = DOCK_RADIUS; ; loc.r++) {
          L.open = [];
          let room = 0;
          for (let y = loc.y - loc.r; y <= loc.y + loc.r; y++) {
            for (let x = loc.x - loc.r; x <= loc.x + loc.r; x++) {
              if (!this.inb(x, y)) continue;
              const t = this.t(x, y);
              if (!groundTerrain(t) || t === Terrain.ZoneGate) continue;
              this.nodes[this.idx(x, y)] = 0; // some landings are a narrow strip: no trees on it
              L.open.push({ x, y });
              const d = tileDist(x, y, loc.x, loc.y);
              if (d >= 1.5 && d <= loc.r - 1 && (foot[this.idx(x, y)] || boat[this.idx(x, y)])) room++;
            }
          }
          if (room >= 3 || loc.r >= DOCK_RADIUS + 4) break;
        }
      } else if (!loc.friendly) continue;
      else if (k === 'town') roles = NEWCOMERS.town;
      else if (k === 'village') roles = NEWCOMERS.village;
      else if (k === 'camp') roles = NEWCOMERS.camps[camp++ % NEWCOMERS.camps.length]!;
      else if (k === 'outpost' && zoned) roles = NEWCOMERS.outposts[zoneAt(loc.x + 0.5, loc.y + 0.5, this.w, this.h)] ?? [];
      const reach = this.boatOnly(loc.x, loc.y) ? boat : foot;
      for (const role of roles) {
        const want = k === 'dock' ? 2 : role === 'hunter' || role === 'explorer' ? 0.6 * loc.r : 0.45 * loc.r;
        const best = this.post(L, L.open, want, reach, taken, spots, rng);
        if (!best) {
          if (process.env.MAPGEN_DEBUG) console.log(`no spot for ${role} at ${loc.name}`);
          continue;
        }
        const i = this.idx(best.x, best.y);
        taken.add(i);
        spots.push(i);
        this.npcs.push({
          id: `np${this.npcs.length + 1}`,
          loc: loc.id,
          name: '',
          role,
          x: best.x + 0.5,
          y: best.y + 0.5,
          a: Math.atan2(loc.y - best.y, loc.x - best.x),
          look: Math.floor(rng() * 8),
        });
      }
    }
  }

  /** Who joins the outpost of a zone. */
  newcomers(zone: ZoneId): readonly NpcRole[] {
    return NEWCOMERS.outposts[zone] ?? [];
  }

  /** Gives everybody on the map a name of their own (npcNames.ts). Last step. */
  namePeople(): void {
    const names = npcNames(this.npcs.map((n) => n.role), this.rng(18));
    this.npcs.forEach((n, i) => {
      n.name = names[i]!;
      n.look = (n.look & ~1) | (npcPersona(n).gender === 'f' ? 1 : 0); // odd looks are the client's female bodies
    });
  }

  /**
   * Who lives and works where, after everybody has a name: the building of their role, else a housemate's, else the emptiest one.
   * Civilians get their outdoor spot next to that door. Then every building gets its sign.
   */
  houses(): void {
    const taken = new Set<number>(this.npcs.map((n) => this.idx(Math.floor(n.x), Math.floor(n.y))));
    for (const list of Object.values(this.chestSpots)) for (const c of list) if (!c.site) taken.add(this.idx(c.x, c.y));
    const reach = this.reach([this.idx(this.spawn.x, this.spawn.y)], { boat: true });
    for (const L of this.locs) {
      const people = this.npcs.filter((n) => n.loc === L.loc.id);
      if (people.length && !L.sites.length && L.loc.kind === 'dock') this.boathouse(L, taken);
      const count = new Map<string, number>(L.sites.map((s) => [s.id, 0]));
      const homes = L.sites.filter((s) => s.role);
      for (const n of people) {
        if (!homes.length) break;
        const least = (list: SiteBuilding[]) => list.reduce((a, b) => (count.get(b.id)! < count.get(a.id)! ? b : a));
        const own = homes.filter((s) => s.role === n.role);
        const mates = (HOUSEMATES[n.role] ?? []).map((r) => homes.find((s) => s.role === r)).filter((s): s is SiteBuilding => !!s);
        const quiet = homes.filter((s) => s.role !== 'trader' && s.role !== 'medic' && s.role !== 'smith');
        const home = own.length ? least(own) : (mates[0] ?? least(quiet.length ? quiet : homes));
        count.set(home.id, count.get(home.id)! + 1);
        n.home = home.id;
        if (own.length && !OUTDOOR_WORK.has(n.role)) n.work = home.id;
        if (n.role === 'guard' || n.role === 'hunter' || n.role === 'farmer') continue;
        // Their spot outdoors: by the door, not in front of it.
        let best: Tile | null = null;
        let bs = Infinity;
        const { x: ax, y: ay } = home.apron;
        for (let y = ay - 3; y <= ay + 3; y++) {
          for (let x = ax - 3; x <= ax + 3; x++) {
            const i = this.idx(x, y);
            const d = tileDist(x, y, ax, ay);
            if (!this.inb(x, y) || d < 1.2 || !reach[i] || taken.has(i) || this.nodes[i] || this.blockedTile(x, y) || L.sites.some((s) => s.apron.x === x && s.apron.y === y)) continue;
            if (this.lairs.some((l) => Math.abs(l.x - x) + Math.abs(l.y - y) <= 2)) continue;
            if (d < bs) [best, bs] = [{ x, y }, d];
          }
        }
        if (!best) continue;
        taken.delete(this.idx(Math.floor(n.x), Math.floor(n.y)));
        taken.add(this.idx(best.x, best.y));
        this.keep(best.x, best.y);
        n.x = best.x + 0.5;
        n.y = best.y + 0.5;
        n.a = Math.atan2(L.loc.y - best.y, L.loc.x - best.x);
      }
      const used = new Map<string, number>();
      for (const s of L.sites) {
        const owner = s.role ? (people.find((n) => n.home === s.id && n.role === s.role) ?? people.find((n) => n.home === s.id)) : undefined;
        if (owner) {
          s.name = s.purpose === 'tent' && owner.role !== 'guard' ? `Lều của ${owner.name}` : SITE_NAMES[owner.role].replace('{n}', owner.name).replace('{l}', L.loc.name);
          continue;
        }
        const pool = DESERTED[s.purpose];
        const k = used.get(s.purpose) ?? Math.floor(hash2(L.loc.x, L.loc.y, this.seed + 5) * 6);
        used.set(s.purpose, k + 1);
        s.name =
          s.purpose === 'hospital' || s.purpose === 'lab' || s.purpose === 'factory' || (s.purpose === 'cabin' && L.sites.length === 1) ? L.loc.name
          : s.purpose === 'house' ? `Nhà số ${3 + ((k * 7 + Math.floor(hash2(s.x, s.y, 3) * 5)) % 60)}`
          : pool ? pool[k % pool.length]!
          : PURPOSES[s.purpose].name;
      }
    }
  }

  /** A captain's hut on a dock, where the landing is wide enough. */
  private boathouse(L: Loc, taken: Set<number>): void {
    const { x: cx, y: cy, r } = L.loc;
    for (const [w, h] of [[4, 4], [4, 3], [3, 3]]) {
      for (let y = cy - r - 2; y <= cy + r; y++) {
        for (let x = cx - r - 2; x <= cx + r; x++) {
          let ok = Math.max(Math.abs(x + w / 2 - cx), Math.abs(y + h / 2 - cy)) >= 2.5;
          for (let yy = y - 1; yy <= y + h + 1 && ok; yy++) {
            for (let xx = x - 1; xx <= x + w && ok; xx++) {
              ok = this.inb(xx, yy) && !this.blockedTile(xx, yy) && !(this.occ[this.idx(xx, yy)] & OCC_ROAD) && !taken.has(this.idx(xx, yy)) && this.ter[this.idx(xx, yy)] !== Terrain.ZoneGate && !(xx === cx && yy === cy);
            }
          }
          if (!ok) continue;
          const s = this.site(L, 'cabin', x, y, w, h, 'S', { role: 'captain' });
          if (!s) continue;
          this.nodes[this.idx(s.apron.x, s.apron.y)] = 0;
          return;
        }
      }
    }
  }

  chests(): void {
    const rng = this.rng(12);
    const pools = this.chestSpots;
    const used = new Set<number>();
    const add = (kind: TreasureTier, x: number, y: number): boolean => {
      const i = this.idx(x, y);
      if (used.has(i)) return false;
      if (this.lairs.some((l) => Math.abs(l.x - x) <= 1 && Math.abs(l.y - y) <= 1)) return false;
      if (this.npcs.some((n) => Math.floor(n.x) === x && Math.floor(n.y) === y)) return false;
      used.add(i);
      this.keep(x, y);
      pools[kind].push({ x, y });
      return true;
    };
    this.siteChests(this.locs, 99);
    // Open ruins.
    for (const L of this.locs) {
      for (const b of L.buildings) {
        const inner = this.interiorTiles(b);
        for (let k = 0; k < 2; k++) {
          const t = inner[Math.floor(((k + 0.5) / 2) * inner.length)];
          if (t) add('cache', t.x, t.y);
        }
      }
    }
    // Supply: camps, farms, cabins (open ground), the island, riverbanks.
    for (const L of this.locs) {
      if (!['camp', 'farm', 'cabin', 'island', 'radio_tower'].includes(L.loc.kind)) continue;
      const open = L.open.filter((o) => !(this.occ[this.idx(o.x, o.y)] & (OCC_BLD | OCC_ROAD)) && groundTerrain(this.t(o.x, o.y)) && tileDist(o.x, o.y, L.loc.x, L.loc.y) >= 1.5);
      for (let k = 0; k < 3 && open.length; k++) {
        const t = open.splice(Math.floor(rng() * open.length), 1)[0];
        add('supply', t.x, t.y);
      }
    }
    const homesNear = (x: number, y: number, r: number) => this.homes.some((s) => tileDist(x, y, s.x, s.y) < r);
    const lairNear = (x: number, y: number, r: number) => this.lairs.some((l) => tileDist(x, y, l.x, l.y) < r);
    const spaced = (list: Tile[], x: number, y: number, r: number) => !list.some((t) => Math.abs(t.x - x) < r && Math.abs(t.y - y) < r);
    for (let k = 0; k < 40000 && pools.supply.length < 120; k++) {
      const x = 10 + Math.floor(rng() * (this.w - 20));
      const y = 10 + Math.floor(rng() * (this.h - 20));
      const i = this.idx(x, y);
      if (this.occ[i] & (OCC_LOC | OCC_ROAD | OCC_BLD) || !groundTerrain(this.ter[i] as Terrain) || this.ter[i] === Terrain.Farmland) continue;
      if (!isLakeShore(this.view, x, y) && !this.nearKind(x, y, WK_RIVER, 2)) continue;
      if (homesNear(x, y, HOME_CLAIM_RADIUS + 2) || lairNear(x, y, 6) || !spaced(pools.supply, x, y, 8)) continue;
      add('supply', x, y);
    }
    // Common: roadsides and clearings in the wild.
    const wildRegions = new Set([R_FOREST, R_GRASS, R_WILD, R_RIVER, R_MOUNTAIN]);
    for (let k = 0; k < 60000 && pools.common.length < 220; k++) {
      const x = 10 + Math.floor(rng() * (this.w - 20));
      const y = 10 + Math.floor(rng() * (this.h - 20));
      const i = this.idx(x, y);
      if (!wildRegions.has(this.region[i])) continue;
      const t = this.ter[i] as Terrain;
      if (this.occ[i] & (OCC_LOC | OCC_ROAD | OCC_BLD) || !groundTerrain(t) || t === Terrain.Farmland) continue;
      const roadside = this.nearTerrain(x, y, Terrain.Road, 2);
      const clearing = t === Terrain.Grass && this.region[i] === R_FOREST;
      if (!roadside && !clearing && rng() > 0.15) continue;
      if (homesNear(x, y, HOME_CLAIM_RADIUS + 3) || lairNear(x, y, 6) || !spaced(pools.common, x, y, 7)) continue;
      add('common', x, y);
    }
  }

  /** Caches inside the buildings nobody lives in, by purpose: at most `per` tiles each (the last chest tile of a room is for notes). */
  siteChests(locs: Loc[], per: number): void {
    for (const L of locs) {
      for (const s of L.sites) {
        if (s.role) continue;
        const caches = PURPOSES[s.purpose].caches;
        generateSiteRoom(s, this.seed).chests.slice(0, -1).slice(0, per).forEach((t, k) => this.chestSpots[caches[k % caches.length]!].push({ ...t, site: s.id }));
      }
    }
  }

  nearKind(x: number, y: number, kind: number, r: number): boolean {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (this.inb(x + dx, y + dy) && this.wk[this.idx(x + dx, y + dy)] === kind) return true;
    return false;
  }

  nearTerrain(x: number, y: number, t: Terrain, r: number): boolean {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (this.inb(x + dx, y + dy) && this.ter[this.idx(x + dx, y + dy)] === t) return true;
    return false;
  }

  nodesPlace(): void {
    const rng = this.rng(13);
    const { w, h, seed } = this;
    const KINDS = Object.keys(NODES) as NodeKind[];
    const kindIdx = (k: NodeKind) => KINDS.indexOf(k) + 1;
    const free = (i: number, kind: NodeKind) => {
      if (this.nodes[i] || this.occ[i] & (OCC_KEEP | OCC_ROAD | OCC_BLD)) return false;
      if (NODES[kind].blocks && this.occ[i] & OCC_NOBLOCK) return false;
      return true;
    };
    // Boss lair surroundings stay clear (boss.ts clears 4).
    const bossClear = (x: number, y: number) => tileDist(x, y, this.boss.x, this.boss.y) <= 4;
    // Land tiles per region.
    const perRegion: number[][] = REGION_ORDER.map(() => []);
    let land = 0;
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        const t = this.ter[i] as Terrain;
        if (!isLand(t) || t === Terrain.Mountain) continue;
        land++;
        perRegion[this.region[i]].push(i);
      }
    }
    const kindsTB: NodeKind[] = ['tree', 'rock', 'bush', 'iron_vein', 'copper_vein'];
    perRegion.forEach((tiles, ri) => {
      const region = REGION_ORDER[ri];
      for (const kind of kindsTB) {
        const want = Math.round((regionNodeDensity(region, kind) * tiles.length) / 100);
        if (want <= 0) continue;
        const salt = 701 + kindsTB.indexOf(kind) * 97 + ri * 13;
        let need = want;
        for (let guard = 0; need > 0 && guard < want * 40 + 200; guard++) {
          const i = tiles[Math.floor(rng() * tiles.length)];
          const x = i % w;
          const y = (i - x) / w;
          if (!free(i, kind) || bossClear(x, y)) continue;
          if (!nodeTerrainFits(this.view, kind, x, y)) continue;
          // Ores only in veins (clumps), others in natural clumps.
          const clump = fbm(x / (kind.endsWith('vein') ? 3 : 5), y / (kind.endsWith('vein') ? 3 : 5), seed + salt, 2);
          const p = kind.endsWith('vein') ? (clump > 0.58 ? 1 : 0.03) : 0.2 + 0.8 * clump;
          if (rng() >= p) continue;
          this.nodes[i] = kindIdx(kind);
          need--;
        }
      }
    });
    // Riverlands reeds: extra bushes along fresh water.
    for (const i of perRegion[R_RIVER]) {
      const x = i % w;
      const y = (i - x) / w;
      if (rng() < 0.12 && free(i, 'bush') && isLakeShore(this.view, x, y) && nodeTerrainFits(this.view, 'bush', x, y)) this.nodes[i] = kindIdx('bush');
    }
    // City parks: a few trees.
    // Survival kinds by density, away from homes.
    for (const kind of SURVIVAL_KINDS) {
      const want = Math.round(((SURVIVAL_NODE_DENSITY[kind] ?? 0) * land) / 100);
      let need = want;
      for (let guard = 0; need > 0 && guard < want * 60 + 500; guard++) {
        const x = 2 + Math.floor(rng() * (w - 4));
        const y = 2 + Math.floor(rng() * (h - 4));
        const i = y * w + x;
        if (!free(i, kind) || bossClear(x, y) || this.region[i] === R_CITY) continue;
        if (!nodeTerrainFits(this.view, kind, x, y)) continue;
        if (minTileDist(x, y, this.homes) <= SURVIVAL_NODE_SITE_GAP) continue;
        this.nodes[i] = kindIdx(kind);
        need--;
      }
    }
  }

  notesPlace(): void {
    const rng = this.rng(14);
    const byKind = new Map<LocationKind, Loc[]>();
    for (const L of this.locs) {
      const list = byKind.get(L.loc.kind) ?? [];
      list.push(L);
      byKind.set(L.loc.kind, list);
    }
    const usedLoc = new Map<string, number>();
    const usedTile = new Set<number>();
    const usedSite = new Set<string>();
    for (const key of Object.keys(LORE)) {
      const def = LORE[key];
      if (def.zone) continue; // layer notes: mapgenLayers.ts
      const kinds = def.where?.length ? def.where : (['cabin', 'camp'] as LocationKind[]);
      const cands = kinds.flatMap((k) => byKind.get(k) ?? []);
      if (!cands.length) continue;
      cands.sort((a, b) => (usedLoc.get(a.loc.id) ?? 0) - (usedLoc.get(b.loc.id) ?? 0));
      // Least used places first (random among equals); a place with no free spot passes to the next one.
      const order: Loc[] = [];
      const left = cands.slice();
      while (left.length) {
        const least = usedLoc.get(left[0].loc.id) ?? 0;
        const same = left.filter((c) => (usedLoc.get(c.loc.id) ?? 0) === least);
        const pick = same[Math.floor(rng() * same.length)];
        order.push(pick);
        left.splice(left.indexOf(pick), 1);
      }
      const free = (s: Tile): boolean => {
        const i = this.idx(s.x, s.y);
        if (this.nodes[i] || usedTile.has(i) || !walkableTerrain(this.ter[i] as Terrain)) return false;
        if (Object.values(this.chestSpots).some((list) => list.some((c) => !c.site && c.x === s.x && c.y === s.y))) return false;
        if (this.npcs.some((n) => Math.floor(n.x) === s.x && Math.floor(n.y) === s.y)) return false;
        return !this.lairs.some((l) => l.x === s.x && l.y === s.y);
      };
      let L: Loc | null = null;
      let ok: SpotTile[] = [];
      for (const c of order) {
        // Spot: inside a building (the note tile of its room), else a ruin's floor, else open ground of the place (no node, not a
        // chest spot / NPC / entrance).
        ok = c.sites.filter((s) => !usedSite.has(s.id)).map((s) => ({ ...generateSiteRoom(s, this.seed).chests.at(-1)!, site: s.id }));
        if (!ok.length) ok = c.buildings.flatMap((b) => this.interiorTiles(b)).filter(free);
        if (!ok.length) ok = c.open.filter((o) => groundTerrain(this.t(o.x, o.y))).filter(free);
        if (ok.length) {
          L = c;
          break;
        }
      }
      if (!L) {
        if (process.env.MAPGEN_DEBUG) console.log(`note ${key}: no spot`);
        continue;
      }
      const s = ok[Math.floor(rng() * ok.length)];
      if (s.site) usedSite.add(s.site);
      else usedTile.add(this.idx(s.x, s.y));
      usedLoc.set(L.loc.id, (usedLoc.get(L.loc.id) ?? 0) + 1);
      this.notes.push({ id: `nt${this.notes.length + 1}`, loc: L.loc.id, lore: key, x: s.x, y: s.y, ...(s.site ? { site: s.site } : {}) });
    }
  }

  // ---------------------------------------------------------------- 7. Checks

  /** Reachable tiles from `starts` (4-neighbour). */
  reach(starts: number[], o: { boat?: boolean; nodes?: boolean } = {}): Uint8Array {
    return bfsReach(this.ter, this.nodes, this.w, this.h, starts, o.boat ?? false, o.nodes ?? true);
  }

  requiredPoints(): { tile: number; island: boolean; what: string }[] {
    const isIsland = this.boatOnly;
    const out: { tile: number; island: boolean; what: string }[] = [];
    const push = (x: number, y: number, what: string) => out.push({ tile: this.idx(x, y), island: isIsland(x, y), what });
    for (const s of this.homes) push(s.x, s.y, 'home');
    for (const l of this.lairs) push(l.x, l.y, `lair ${l.id}`);
    for (const n of this.npcs) push(Math.floor(n.x), Math.floor(n.y), `npc ${n.id}`);
    for (const L of this.locs) for (const s of L.sites) push(s.apron.x, s.apron.y, `site ${s.id}`);
    for (const n of this.notes) if (!n.site) push(n.x, n.y, `note ${n.id}`);
    for (const [k, list] of Object.entries(this.chestSpots)) for (const c of list) if (!c.site) push(c.x, c.y, `chest ${k}`);
    return out;
  }

  /** Removes blocking nodes on the way to unreachable required points; drops chest spots / homes still unreachable. */
  connect(): void {
    const start = this.idx(this.spawn.x, this.spawn.y);
    for (let pass = 0; pass < 4; pass++) {
      const r = this.reach([start]);
      const missing = this.requiredPoints().filter((p) => !p.island && !r[p.tile]);
      if (!missing.length) break;
      // Path ignoring nodes, then clear the nodes on it.
      const par = bfsParents(this.ter, this.w, this.h, start);
      for (const m of missing) {
        let i = m.tile;
        for (let guard = 0; guard < 100000 && i >= 0 && !r[i]; guard++) {
          if (this.nodes[i] && NODES[(Object.keys(NODES) as NodeKind[])[this.nodes[i] - 1]].blocks) this.nodes[i] = 0;
          i = par[i];
        }
      }
    }
    // Lair entrances and NPCs still shut in (e.g. a courtyard closed by tents, only diagonal gaps): move them to the
    // nearest reachable open tile.
    {
      const r0 = this.reach([start]);
      const move = (x: number, y: number): Tile | null => {
        for (let rad = 1; rad <= 14; rad++) {
          let best: Tile | null = null;
          let bd = Infinity;
          for (let dy = -rad; dy <= rad; dy++) {
            for (let dx = -rad; dx <= rad; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
              const nx = x + dx;
              const ny = y + dy;
              if (!this.inb(nx, ny)) continue;
              const i = this.idx(nx, ny);
              const t = this.ter[i] as Terrain;
              if (!r0[i] || this.nodes[i] || !groundTerrain(t) || t === Terrain.Farmland) continue;
              if (this.lairs.some((l) => l.x === nx && l.y === ny)) continue;
              const d = Math.hypot(dx, dy);
              if (d < bd) {
                bd = d;
                best = { x: nx, y: ny };
              }
            }
          }
          if (best) return best;
        }
        return null;
      };
      const isl = this.boatOnly;
      for (const l of this.lairs) {
        if (r0[this.idx(l.x, l.y)] || isl(l.x, l.y)) continue;
        const to = move(l.x, l.y);
        if (to) {
          l.x = to.x;
          l.y = to.y;
        }
      }
      for (const n of this.notes) {
        if (n.site || r0[this.idx(n.x, n.y)] || isl(n.x, n.y)) continue;
        const to = move(n.x, n.y);
        if (to && !this.notes.some((o) => o.x === to.x && o.y === to.y)) {
          n.x = to.x;
          n.y = to.y;
        }
      }
      for (const n of this.npcs) {
        const tx = Math.floor(n.x);
        const ty = Math.floor(n.y);
        if (r0[this.idx(tx, ty)] || isl(tx, ty)) continue;
        const to = move(tx, ty);
        if (to) {
          n.x = to.x + 0.5;
          n.y = to.y + 0.5;
        }
      }
    }
    const r = this.reach([start]);
    const boatR = this.reach([start], { boat: true });
    if (process.env.MAPGEN_DEBUG) {
      for (const p of this.requiredPoints()) {
        if (r[p.tile] || (p.island && boatR[p.tile])) continue;
        const x = p.tile % this.w;
        const y = Math.floor(p.tile / this.w);
        const around = DIRS4.map(([dx, dy]) => this.ter[this.idx(x + dx, y + dy)]).join(',');
        console.log(`unreachable ${p.what} at ${x},${y} ter ${this.ter[p.tile]} around ${around} region ${this.region[p.tile]}`);
      }
    }
    const siteOk = new Map(this.locs.flatMap((L) => L.sites).map((s) => [s.id, r[this.idx(s.apron.x, s.apron.y)] || boatR[this.idx(s.apron.x, s.apron.y)]]));
    const spotOk = (c: SpotTile): boolean => {
      if (c.site) return !!siteOk.get(c.site);
      const i = this.idx(c.x, c.y);
      return !!r[i] || (!!boatR[i] && this.boatOnly(c.x, c.y));
    };
    for (const kind of Object.keys(this.chestSpots) as TreasureTier[]) this.chestSpots[kind] = this.chestSpots[kind].filter(spotOk);
    this.notes = this.notes.filter((n) => (n.site ? spotOk(n) : r[this.idx(n.x, n.y)] || boatR[this.idx(n.x, n.y)]));
    const keepHomes: Tile[] = [];
    const keepRegions: RegionId[] = [];
    this.homes.forEach((s, k) => {
      if (r[this.idx(s.x, s.y)]) {
        keepHomes.push(s);
        keepRegions.push(this.homeRegions[k]);
      }
    });
    this.homes = keepHomes;
    this.homeRegions = keepRegions;
  }

  /** 2–3 bridges start broken where everything stays reachable on foot. */
  breakBridges(): void {
    const rng = this.rng(15);
    const start = this.idx(this.spawn.x, this.spawn.y);
    const before = this.reach([start]);
    const req = this.requiredPoints().filter((p) => !p.island && before[p.tile]);
    const order = this.bridges.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const want = Math.min(2 + (rng() < 0.5 ? 1 : 0), Math.floor(this.bridges.length / 2));
    let broken = 0;
    for (const bi of order) {
      if (broken >= want) break;
      const b = this.bridges[bi];
      for (const t of b.tiles) this.ter[this.idx(t.x, t.y)] = Terrain.BrokenBridge;
      const r = this.reach([start]);
      const lost = req.filter((p) => !r[p.tile]);
      if (!lost.length) {
        b.broken = true;
        broken++;
      } else {
        if (process.env.MAPGEN_DEBUG) console.log(`bridge ${b.id} cannot break: ${lost.length} lost, e.g. ${lost.slice(0, 3).map((p) => p.what).join(', ')}`);
        for (const t of b.tiles) this.ter[this.idx(t.x, t.y)] = Terrain.Bridge;
      }
    }
  }

  // ---------------------------------------------------------------- Assembly

  /** `part`: the start square of a zone world (mapgenZones.ts adds the newcomers and names once everything is placed). */
  run(part = false): GeneratedMap {
    this.geography();
    this.regionsAndTerrain();
    this.bigLocations();
    this.placeBoss();
    this.placeHomes();
    // Lairs: the city / big places already have spots; cover the homes with what is left of LAIR_COUNT.
    const bigSpots = this.lairSpotCount();
    this.lairsNearHomes(Math.max(0, LAIR_COUNT - Math.min(bigSpots, 10)));
    this.smallPlaces();
    this.finalizeLairs();
    // Homes still short of lairs nearby are dropped (when enough remain).
    if (this.homes.length > MIN_HOME_SITES) {
      const keep: Tile[] = [];
      const regs: RegionId[] = [];
      this.homes.forEach((s, k) => {
        const n = this.lairs.filter((l) => {
          const d = tileDist(s.x, s.y, l.x, l.y);
          return d >= LAIR_HOME_MIN && d <= LAIR_HOME_RANGE;
        }).length;
        if (n >= LAIR_NEAR_HOME || keep.length + (this.homes.length - k) <= MIN_HOME_SITES) {
          keep.push(s);
          regs.push(this.homeRegions[k]);
        }
      });
      this.homes = keep;
      this.homeRegions = regs;
    }
    this.dangers();
    this.roads();
    this.fords();
    this.npcsPlace();
    this.chests();
    this.nodesPlace();
    this.notesPlace();
    this.connect();
    this.breakBridges();
    this.settlersPlace(); // living NPCs 2026-12-21: last, so nothing generated before it moves
    if (!part) {
      this.newcomersPlace();
      this.namePeople();
      this.houses();
    }
    return this.assemble();
  }

  assemble(): GeneratedMap {
    const { w, h } = this;
    const cellsW = Math.ceil(w / REGION_CELL);
    const cellsH = Math.ceil(h / REGION_CELL);
    const regions = new Uint8Array(cellsW * cellsH);
    for (let cy = 0; cy < cellsH; cy++) {
      for (let cx = 0; cx < cellsW; cx++) {
        const x = Math.min(w - 1, cx * REGION_CELL + (REGION_CELL >> 1));
        const y = Math.min(h - 1, cy * REGION_CELL + (REGION_CELL >> 1));
        regions[cy * cellsW + cx] = this.region[y * w + x];
      }
    }
    // One majority pass to remove specks (the city stays exact).
    const filtered = regions.slice();
    const counts = new Int32Array(REGION_ORDER.length);
    for (let cy = 0; cy < cellsH; cy++) {
      for (let cx = 0; cx < cellsW; cx++) {
        const self = regions[cy * cellsW + cx];
        if (self === R_CITY) continue;
        counts.fill(0);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= cellsW || ny >= cellsH) continue;
            counts[regions[ny * cellsW + nx]]++;
          }
        }
        let best = self;
        for (let r = 0; r < counts.length; r++) if (r !== R_CITY && counts[r] > counts[best]) best = r;
        if (counts[best] >= 5) filtered[cy * cellsW + cx] = best;
      }
    }
    let regionStr = '';
    for (let i = 0; i < filtered.length; i++) regionStr += String(filtered[i]);
    const locations = this.locs.map((L) => L.loc);
    const locationById = new Map(locations.map((l) => [l.id, l]));
    const buildings = this.locs.flatMap((L) => L.buildings);
    const enterable = this.locs.flatMap((L) => L.sites);
    const noBuild = [
      ...this.noBuildCircles(),
      ...this.lairs.map((l) => ({ x: l.x, y: l.y, r: NO_BUILD_NEAR_ENTRANCE })),
      { x: this.boss.x, y: this.boss.y, r: 6 },
    ];
    const atlas: Atlas = {
      regions: filtered,
      regionStr,
      cellsW,
      cellsH,
      regionAt: (tx, ty) => {
        const cx = Math.max(0, Math.min(cellsW - 1, Math.floor(tx / REGION_CELL)));
        const cy = Math.max(0, Math.min(cellsH - 1, Math.floor(ty / REGION_CELL)));
        return REGION_ORDER[filtered[cy * cellsW + cx]] ?? 'wild';
      },
      locations,
      locationById,
      buildings,
      sites: enterable,
      siteById: new Map(enterable.map((s) => [s.id, s])),
      lairs: this.lairs,
      npcs: this.npcs,
      notes: this.notes,
      bridges: this.bridges,
      links: this.links,
      spots: this.spots,
      chestSpots: this.chestSpots,
      noBuild,
      startKnown: locations.filter((l) => !l.hidden).map((l) => l.id),
    };
    const KINDS = Object.keys(NODES) as NodeKind[];
    const nodes: { kind: NodeKind; x: number; y: number }[] = [];
    for (let i = 0; i < w * h; i++) if (this.nodes[i]) nodes.push({ kind: KINDS[this.nodes[i] - 1], x: i % w, y: Math.floor(i / w) });
    const sites: HomeSite[] = this.homes.map((s, k) => ({ x: s.x, y: s.y, biome: regionBiome(this.homeRegions[k]), owner: null }));
    return {
      w,
      h,
      terrain: this.ter,
      nodes,
      spawn: { x: this.spawn.x + 0.5, y: this.spawn.y + 0.5 },
      lair: { ...this.boss },
      sites,
      nests: [],
      atlas,
      tileRegions: this.region,
    };
  }
}

// ---------------------------------------------------------------- Packing home sites

/** Several hex-lattice attempts (spacing a bit above HOME_MIN_DISTANCE), points snapped to valid tiles; most sites win. */
function packSites(valid: Uint8Array, validList: Tile[], w: number, h: number, m: number, rng: () => number): Tile[] {
  if (!validList.length) return [];
  const SNAP = 8;
  const snapOffsets: Tile[] = [];
  for (let dy = -SNAP; dy <= SNAP; dy++) for (let dx = -SNAP; dx <= SNAP; dx++) if (dx * dx + dy * dy <= SNAP * SNAP) snapOffsets.push({ x: dx, y: dy });
  snapOffsets.sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y));
  const farEnough = (x: number, y: number, list: Tile[]) => minTileDist(x, y, list) >= HOME_MIN_DISTANCE;
  const lo = m;
  const hiX = w - 1 - m;
  const hiY = h - 1 - m;
  let best: Tile[] = [];
  for (let attempt = 0; attempt < 24; attempt++) {
    const s = HOME_MIN_DISTANCE + 2 + (attempt % 3) * 3;
    const rowH = (s * Math.sqrt(3)) / 2;
    const swap = rng() < 0.5;
    const ox = rng() * s;
    const oy = rng() * rowH;
    const spanA = swap ? hiY - lo : hiX - lo;
    const spanB = swap ? hiX - lo : hiY - lo;
    const sites: Tile[] = [];
    for (let r = 0; oy - rowH + r * rowH <= spanB + rowH; r++) {
      const b = lo + oy - rowH + r * rowH;
      const shift = r & 1 ? s / 2 : 0;
      for (let c = 0; ox - s + shift + c * s <= spanA + s; c++) {
        const a = lo + ox - s + shift + c * s;
        const px = Math.round(swap ? b : a);
        const py = Math.round(swap ? a : b);
        for (const o of snapOffsets) {
          const x = px + o.x;
          const y = py + o.y;
          if (x < 0 || y < 0 || x >= w || y >= h || !valid[y * w + x]) continue;
          if (farEnough(x, y, sites)) {
            sites.push({ x, y });
            break;
          }
        }
      }
    }
    for (let k = 0; k < 2000; k++) {
      const t = validList[Math.floor(rng() * validList.length)];
      if (farEnough(t.x, t.y, sites)) sites.push({ x: t.x, y: t.y });
    }
    if (sites.length > best.length) best = sites;
  }
  return best;
}

// ---------------------------------------------------------------- Graph helpers (iterative, typed arrays)

/** Tile passable for the reachability checks (players). */
function passable(t: number, boat: boolean): boolean {
  if (t === Terrain.Mountain || t === Terrain.Wall || t === Terrain.DungeonWall || t === Terrain.Building || layerSolid(t)) return false;
  if (t === Terrain.Water || t === Terrain.BrokenBridge) return boat;
  return true;
}

export const NODE_BLOCKS: boolean[] = [false, ...(Object.keys(NODES) as NodeKind[]).map((k) => NODES[k].blocks)];

/** 4-neighbour flood fill from `starts`. `nodes` = node kind index + 1 per tile (blocking ones block when useNodes). */
export function bfsReach(ter: Uint8Array, nodes: Uint8Array | null, w: number, h: number, starts: number[], boat: boolean, useNodes: boolean): Uint8Array {
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let qh = 0;
  let qt = 0;
  for (const s of starts) {
    if (s < 0 || s >= w * h || seen[s]) continue;
    seen[s] = 1;
    q[qt++] = s;
  }
  while (qh < qt) {
    const i = q[qh++];
    const x = i % w;
    const y = (i - x) / w;
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
      const ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (seen[j] || !passable(ter[j], boat)) continue;
      if (useNodes && nodes && NODE_BLOCKS[nodes[j]]) continue;
      seen[j] = 1;
      q[qt++] = j;
    }
  }
  return seen;
}

function bfsParents(ter: Uint8Array, w: number, h: number, start: number): Int32Array {
  const par = new Int32Array(w * h).fill(-2);
  const q = new Int32Array(w * h);
  let qh = 0;
  let qt = 0;
  par[start] = -1;
  q[qt++] = start;
  while (qh < qt) {
    const i = q[qh++];
    const x = i % w;
    const y = (i - x) / w;
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
      const ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (par[j] !== -2 || !passable(ter[j], false)) continue;
      par[j] = i;
      q[qt++] = j;
    }
  }
  return par;
}

/** A* over a cost grid (0 = impassable), 8-neighbour without corner cutting. Returns tile indices from a to b. */
function astar(cost: Float32Array, w: number, h: number, a: number, b: number): number[] | null {
  const n = w * h;
  const g = new Float32Array(n).fill(Infinity);
  const par = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  let heapI = new Int32Array(1024);
  let heapF = new Float64Array(1024);
  let size = 0;
  const push = (i: number, f: number) => {
    if (size === heapI.length) {
      const ni = new Int32Array(size * 2);
      ni.set(heapI);
      heapI = ni;
      const nf = new Float64Array(size * 2);
      nf.set(heapF);
      heapF = nf;
    }
    let k = size++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p] <= f) break;
      heapI[k] = heapI[p];
      heapF[k] = heapF[p];
      k = p;
    }
    heapI[k] = i;
    heapF[k] = f;
  };
  const pop = (): number => {
    const top = heapI[0];
    const li = heapI[--size];
    const lf = heapF[size];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= size) break;
      if (c + 1 < size && heapF[c + 1] < heapF[c]) c++;
      if (heapF[c] >= lf) break;
      heapI[k] = heapI[c];
      heapF[k] = heapF[c];
      k = c;
    }
    heapI[k] = li;
    heapF[k] = lf;
    return top;
  };
  const bx = b % w;
  const by = (b - bx) / w;
  const H = (i: number) => {
    const x = i % w;
    const y = (i - x) / w;
    const dx = Math.abs(x - bx);
    const dy = Math.abs(y - by);
    return 9 * (Math.max(dx, dy) + 0.414 * Math.min(dx, dy));
  };
  g[a] = 0;
  push(a, H(a));
  const passOk = (i: number) => cost[i] > 0 || i === b;
  while (size) {
    const i = pop();
    if (closed[i]) continue;
    if (i === b) break;
    closed[i] = 1;
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        const j = ny * w + nx;
        if (closed[j] || !passOk(j)) continue;
        if (dx && dy && (!passOk(y * w + nx) || !passOk(ny * w + x))) continue;
        const c = (cost[j] || 10) * (dx && dy ? 1.414 : 1);
        const ng = g[i] + c;
        if (ng < g[j]) {
          g[j] = ng;
          par[j] = i;
          push(j, ng + H(j));
        }
      }
    }
  }
  if (par[b] < 0 && a !== b) return null;
  const path: number[] = [];
  for (let i = b; i >= 0; i = par[i]) {
    path.push(i);
    if (i === a) break;
  }
  return path.reverse();
}

// ---------------------------------------------------------------- Entry

/**
 * The map of a seed. The default size (MAP_W × WORLD_H) is the whole world with every layer (mapgenLayers.ts). MAP_W × MAP_H is its
 * surface alone: the zone world (mapgenZones.ts:
 * the old generator in the middle START_MAP square, eight ring zones and the celestial sea around it); any other size
 * runs the old single-zone generator alone (tests, small worlds).
 */
export function generateMap(seed: number, w = MAP_W, h = WORLD_H): GeneratedMap {
  if (w === MAP_W && h === WORLD_H) return generateLayeredWorld(seed >>> 0);
  if (w === MAP_W && h === MAP_H && w > START_MAP && h > START_MAP) return generateZoneWorld(seed >>> 0, w, h);
  return new Gen(seed >>> 0, w, h).run();
}
