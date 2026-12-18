/**
 * Seeded map generation (v3, "house mode"): water border, lakes, sand shores, forest regions, the boss
 * lair, pre-computed home sites with resource biomes, monster nests, and resource nodes.
 *
 * Home sites: as many as fit (usually 16+), HOME_MIN_DISTANCE apart. Each gets a biome (forest / rocky /
 * meadow) so neighbours differ; land within ~HOME_BIOME_RADIUS of a site takes the biome's terrain and
 * its nodes follow BiomeDef.nodes. The rest of the map is wilderness in the old style.
 * Helpers here are also used after generation (sites.ts reshapes nodes of a dynamic site; nests near houses).
 */
import {
  BIOMES,
  BIOME_ORDER,
  HOME_BIOME_RADIUS,
  HOME_EDGE_MARGIN,
  HOME_LAIR_MIN,
  HOME_MIN_DISTANCE,
  MAP_H,
  MAP_W,
  NEST_HOME_MIN,
  NEST_RADIUS,
  NODES,
  SURVIVAL_NODE_DENSITY,
  Terrain,
  isSeaWater,
  type BiomeId,
  type NodeKind,
} from '../../shared/index';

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

function hash2(ix: number, iy: number, seed: number): number {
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

export interface Tile {
  x: number;
  y: number;
}

/** A pre-computed place for a player's house (tile) with its resource biome. owner = account key (lower-case). */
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

/** Node access used when (re)shaping the nodes of a home region. */
export interface NodeStore {
  kindAt(tx: number, ty: number): NodeKind | null;
  remove(tx: number, ty: number): void;
  add(kind: NodeKind, tx: number, ty: number): void;
}

export interface GeneratedMap {
  w: number;
  h: number;
  /** Terrain values 0..4 (see Terrain), row-major. */
  terrain: Uint8Array;
  nodes: { kind: NodeKind; x: number; y: number }[];
  /** World spawn point (center of the map, a tile center). Fallback only: v3 players live at their house. */
  spawn: { x: number; y: number };
  /** Boss lair tile. */
  lair: Tile;
  /** Home sites, all unowned. */
  sites: HomeSite[];
  /** Monster nest tiles. */
  nests: Tile[];
}

// ---------------------------------------------------------------- Tuning

const SPAWN_CLEAR_RADIUS = 6;
/** Node count bounds per tile of map area (only wilderness nodes are trimmed / added). */
const MIN_NODES_PER_TILE = 0.07;
const MAX_NODES_PER_TILE = 0.14;
/** Lakes per 128×128 tiles of map area. */
const LAKES_PER_AREA = { min: 4, extra: 3, area: 128 * 128 };

const LAIR_MIN_SPAWN_DIST = 45;
const LAIR_WATER_MARGIN = 5;
const LAIR_EDGE = 8;
/** Terrain this close to the lair keeps the wilderness look (boss.ts clears nodes within 4). */
const LAIR_KEEP_RADIUS = 6;

/** At least this share of the tiles within SITE_LAND_RADIUS of a home site is land. */
export const SITE_LAND_SHARE = 0.75;
export const SITE_LAND_RADIUS = 6;
/** Lattice attempts when packing the home sites (best kept). */
const SITE_ATTEMPTS = 48;
/** Extra lattice spacing over HOME_MIN_DISTANCE: leaves gaps between houses for nests and wild treasures. */
const SITE_SPACING_EXTRA = [8, 10];
/** Below this many sites, leftover room is filled greedily at exactly HOME_MIN_DISTANCE. */
const SITE_FILL_BELOW = 16;
/** Lattice points snap to the nearest valid tile within this distance. */
const SITE_SNAP = 7;
/** Blocking nodes (trees, rocks) stay out of this radius around a site; the site tile and its 8 neighbours stay empty. */
export const SITE_OPEN_RADIUS = 2.5;
/** No tile farther than this from its site belongs to the site's region (max of biomeRadiusAt). */
const REGION_REACH = HOME_BIOME_RADIUS * 1.3 + 1.5;
/** Two sites closer than this count as neighbours for biome assignment. */
const BIOME_NEIGHBOUR_DIST = HOME_MIN_DISTANCE * 1.5;

/** Initial nests on a fresh map. */
const NEST_COUNT = 6;
export const NEST_MIN_APART = 20;
export const NEST_LAIR_MIN = 20;
export const NEST_EDGE = 8;
/** At least this share of the tiles within NEST_RADIUS of a nest is land. */
const NEST_LAND_SHARE = 0.7;
/** Every house wants at least NEST_NEAR_COUNT nests within NEST_NEAR_RANGE; new ones go NEST_NEW_MIN..NEST_NEW_MAX away. */
export const NEST_NEAR_RANGE = 38;
export const NEST_NEAR_COUNT = 2;
export const NEST_NEW_MIN = 28;
export const NEST_NEW_MAX = 36;

/** Kinds the biomes shape (BIOMES[].nodes); the survival kinds (herb, mushroom, clay, sand) are added after (8d). */
const NODE_KINDS: NodeKind[] = ['tree', 'rock', 'bush'];
/** Every node kind, by index in the generator's kind array. */
const ALL_KINDS: NodeKind[] = ['tree', 'rock', 'bush', 'herb', 'mushroom', 'clay', 'sand'];
/** Survival nodes stay this far beyond a level-10 fence from home sites (fenceRadius(10) = 8). */
export const SURVIVAL_NODE_SITE_GAP = 10;
/** And this far from nest centers. */
export const SURVIVAL_NODE_NEST_GAP = 6;

// ---------------------------------------------------------------- Small helpers

/** Distance between two tiles (tile centers). */
export function tileDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function isLand(t: Terrain): boolean {
  return t !== Terrain.Water;
}

function inBounds(v: TerrainView, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < v.w && y < v.h;
}

/** Share of tiles within radius r of (x, y) that are land (out of bounds counts as water). */
export function landShare(v: TerrainView, x: number, y: number, r: number): number {
  let land = 0;
  let total = 0;
  const r2 = r * r;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      total++;
      if (inBounds(v, x + dx, y + dy) && isLand(v.terrainAt(x + dx, y + dy))) land++;
    }
  }
  return total ? land / total : 0;
}

/** Terrain rules for a home site: HOME_EDGE_MARGIN from the edge, the tile and its 8 neighbours land, mostly land around. */
export function siteTerrainOk(v: TerrainView, x: number, y: number): boolean {
  const m = HOME_EDGE_MARGIN;
  if (x < m || y < m || x >= v.w - m || y >= v.h - m) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) if (!isLand(v.terrainAt(x + dx, y + dy))) return false;
  }
  return landShare(v, x, y, SITE_LAND_RADIUS) >= SITE_LAND_SHARE;
}

/** Terrain rules for a nest: NEST_EDGE from the edge, land with its 8 neighbours, mostly land within NEST_RADIUS. */
export function nestTerrainOk(v: TerrainView, x: number, y: number): boolean {
  if (x < NEST_EDGE || y < NEST_EDGE || x >= v.w - NEST_EDGE || y >= v.h - NEST_EDGE) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) if (!isLand(v.terrainAt(x + dx, y + dy))) return false;
  }
  return landShare(v, x, y, NEST_RADIUS) >= NEST_LAND_SHARE;
}

/** Smallest distance from tile (x, y) to any of the tiles (tile centers; Infinity if none). */
export function minTileDist(x: number, y: number, list: readonly Tile[]): number {
  let best = Infinity;
  for (const t of list) best = Math.min(best, tileDist(x, y, t.x, t.y));
  return best;
}

/** Noisy biome radius at tile (x, y): HOME_BIOME_RADIUS × about 0.8..1.2, plus a little per-tile jitter (ragged edge). */
function biomeRadiusAt(x: number, y: number, seed: number): number {
  return HOME_BIOME_RADIUS * (0.7 + 0.6 * fbm(x / 6, y / 6, seed + 313, 3)) + (hash2(x, y, seed + 919) - 0.5) * 3;
}

/**
 * Which site's biome region tile (x, y) belongs to: the nearest site, if the tile lies within its noisy
 * biome radius (soft edge). -1 = wilderness. Deterministic from the world seed.
 */
export function regionOwner(x: number, y: number, sites: readonly Tile[], seed: number): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < sites.length; i++) {
    const d = tileDist(x, y, sites[i].x, sites[i].y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0 || bestD >= REGION_REACH) return -1;
  return bestD < biomeRadiusAt(x, y, seed) ? best : -1;
}

/** Land tiles of site `index`'s biome region. */
export function regionTiles(v: TerrainView, index: number, sites: readonly Tile[], seed: number): Tile[] {
  const s = sites[index];
  const reach = Math.ceil(REGION_REACH);
  const out: Tile[] = [];
  for (let y = Math.max(0, s.y - reach); y <= Math.min(v.h - 1, s.y + reach); y++) {
    for (let x = Math.max(0, s.x - reach); x <= Math.min(v.w - 1, s.x + reach); x++) {
      if (isLand(v.terrainAt(x, y)) && regionOwner(x, y, sites, seed) === index) out.push({ x, y });
    }
  }
  return out;
}

/** Nodes allowed on a tile of a home region: none on the site and its 8 neighbours, no blocking ones close to the site. */
function siteAllows(kind: NodeKind, x: number, y: number, site: Tile): boolean {
  if (Math.abs(x - site.x) <= 1 && Math.abs(y - site.y) <= 1) return false;
  if (NODES[kind].blocks && tileDist(x, y, site.x, site.y) <= SITE_OPEN_RADIUS) return false;
  return true;
}

/**
 * Makes the nodes of a home region match its biome (BiomeDef.nodes per 100 land tiles): removes nodes not
 * allowed near the site, thins kinds above their target, and adds missing ones (clumped by noise).
 * `blocked(x, y)` = tiles where no node may be added. All changes go through `store`.
 */
export function shapeRegionNodes(
  tiles: readonly Tile[],
  site: Tile,
  biome: BiomeId,
  store: NodeStore,
  rng: () => number,
  seed: number,
  blocked: (x: number, y: number) => boolean,
): void {
  const def = BIOMES[biome];
  const have: Partial<Record<NodeKind, Tile[]>> = { tree: [], rock: [], bush: [] };
  for (const t of tiles) {
    const k = store.kindAt(t.x, t.y);
    if (!k) continue;
    if (!siteAllows(k, t.x, t.y, site)) store.remove(t.x, t.y);
    else have[k]?.push(t); // survival kinds are not shaped by the biome
  }
  const free: Tile[] = [];
  for (const t of tiles) if (!store.kindAt(t.x, t.y) && !blocked(t.x, t.y)) free.push(t);
  for (const kind of NODE_KINDS) {
    const want = Math.round((def.nodes[kind] * tiles.length) / 100);
    const list = have[kind]!;
    // Too many: remove random ones.
    while (list.length > want) {
      const i = Math.floor(rng() * list.length);
      const t = list[i];
      list[i] = list[list.length - 1];
      list.pop();
      store.remove(t.x, t.y);
      if (!blocked(t.x, t.y)) free.push(t);
    }
    // Too few: add, preferring tiles where this kind's noise is high (natural clumps).
    let need = want - list.length;
    const salt = 701 + NODE_KINDS.indexOf(kind) * 97;
    for (let guard = 0; need > 0 && free.length && guard < want * 80 + 400; guard++) {
      const i = Math.floor(rng() * free.length);
      const t = free[i];
      if (store.kindAt(t.x, t.y)) {
        free[i] = free[free.length - 1];
        free.pop();
        continue;
      }
      if (!siteAllows(kind, t.x, t.y, site)) continue;
      const p = 0.2 + 0.8 * fbm(t.x / 5, t.y / 5, seed + salt, 2);
      if (rng() >= p) continue;
      store.add(kind, t.x, t.y);
      free[i] = free[free.length - 1];
      free.pop();
      need--;
    }
  }
}

// ---------------------------------------------------------------- Survival nodes (2026-12-18)

/** Node kinds generated by SURVIVAL_NODE_DENSITY (not shaped by biomes). */
export const SURVIVAL_KINDS = Object.keys(SURVIVAL_NODE_DENSITY) as NodeKind[];

/** Land tile next to (8-neighbourhood) a water tile that is not sea (survival.ts isSeaWater): a lake or river shore. */
export function isLakeShore(v: TerrainView, x: number, y: number): boolean {
  if (v.terrainAt(x, y) === Terrain.Water) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= v.w || ny >= v.h) continue;
      if (v.terrainAt(nx, ny) === Terrain.Water && !isSeaWater(nx, ny, v.w, v.h)) return true;
    }
  }
  return false;
}

/**
 * The terrain of tile (x, y) fits node `kind`: NodeDef.on ('shore' = lake shore), or for trees / rocks / bushes
 * (no `on`) their usual ground: trees and bushes on grass / forest, rocks on rocky / grass / sand.
 */
export function nodeTerrainFits(v: TerrainView, kind: NodeKind, x: number, y: number): boolean {
  const t = v.terrainAt(x, y);
  if (t === Terrain.Water || t === Terrain.DungeonFloor || t === Terrain.DungeonWall) return false;
  const on = NODES[kind].on ?? (kind === 'rock' ? ['rocky', 'grass', 'sand'] : ['grass', 'forest']);
  for (const o of on) {
    if (o === 'shore' ? isLakeShore(v, x, y) : t === TERRAIN_OF[o]) return true;
  }
  return false;
}

const TERRAIN_OF: Record<'grass' | 'forest' | 'sand' | 'rocky', Terrain> = {
  grass: Terrain.Grass,
  forest: Terrain.Forest,
  sand: Terrain.Sand,
  rocky: Terrain.Rocky,
};

// ---------------------------------------------------------------- Lair

function lairTileOk(v: TerrainView, spawn: { x: number; y: number }, tx: number, ty: number, minDist: number): boolean {
  if (tx < LAIR_EDGE || ty < LAIR_EDGE || tx >= v.w - LAIR_EDGE || ty >= v.h - LAIR_EDGE) return false;
  const t = v.terrainAt(tx, ty);
  if (t !== Terrain.Grass && t !== Terrain.Forest && t !== Terrain.Rocky) return false;
  if (tileDist(tx + 0.5, ty + 0.5, spawn.x, spawn.y) < minDist) return false;
  const m = LAIR_WATER_MARGIN;
  for (let dy = -m; dy <= m; dy++) {
    for (let dx = -m; dx <= m; dx++) {
      if (dx * dx + dy * dy <= m * m && v.terrainAt(tx + dx, ty + dy) === Terrain.Water) return false;
    }
  }
  return true;
}

/** Deterministic lair tile (boss.ts pickLair rules): land, ≥ 45 from spawn, away from water and the edge. */
export function pickLairTile(v: TerrainView, spawn: { x: number; y: number }, seed: number): Tile {
  const rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
  for (let i = 0; i < 5000; i++) {
    const tx = Math.floor(rng() * v.w);
    const ty = Math.floor(rng() * v.h);
    if (lairTileOk(v, spawn, tx, ty, LAIR_MIN_SPAWN_DIST)) return { x: tx, y: ty };
  }
  let best: Tile = { x: Math.floor(spawn.x), y: Math.floor(spawn.y) };
  let bestD = -1;
  for (let ty = 0; ty < v.h; ty++) {
    for (let tx = 0; tx < v.w; tx++) {
      const d = tileDist(tx, ty, spawn.x, spawn.y);
      if (d > bestD && lairTileOk(v, spawn, tx, ty, 0)) {
        best = { x: tx, y: ty };
        bestD = d;
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- Home sites

/**
 * Packs home sites: several hex-lattice attempts (spacing a bit above HOME_MIN_DISTANCE, random offset and
 * orientation, each point snapped to a nearby valid tile); the attempt with the most sites wins (ties: more
 * room for nests). The extra spacing keeps gaps between homes ≥ NEST_HOME_MIN wide, so every house can get
 * nests nearby (nestSpotsNearHouse) and rare treasures have wilderness to hide in.
 */
function pickSites(v: TerrainView, lair: Tile, rng: () => number): Tile[] {
  const { w, h } = v;
  const valid = new Uint8Array(w * h);
  const validList: Tile[] = [];
  for (let y = HOME_EDGE_MARGIN; y < h - HOME_EDGE_MARGIN; y++) {
    for (let x = HOME_EDGE_MARGIN; x < w - HOME_EDGE_MARGIN; x++) {
      if (tileDist(x, y, lair.x, lair.y) < HOME_LAIR_MIN) continue;
      if (!siteTerrainOk(v, x, y)) continue;
      valid[y * w + x] = 1;
      validList.push({ x, y });
    }
  }
  if (!validList.length) return [];

  const snapOffsets: Tile[] = [];
  for (let dy = -SITE_SNAP; dy <= SITE_SNAP; dy++) {
    for (let dx = -SITE_SNAP; dx <= SITE_SNAP; dx++) if (dx * dx + dy * dy <= SITE_SNAP * SITE_SNAP) snapOffsets.push({ x: dx, y: dy });
  }
  snapOffsets.sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y));

  const farEnough = (x: number, y: number, list: Tile[]) => minTileDist(x, y, list) >= HOME_MIN_DISTANCE;
  const lo = HOME_EDGE_MARGIN;
  const hiX = w - 1 - HOME_EDGE_MARGIN;
  const hiY = h - 1 - HOME_EDGE_MARGIN;

  let best: Tile[] = [];
  let bestRoom = -1;
  for (let attempt = 0; attempt < SITE_ATTEMPTS; attempt++) {
    const s = HOME_MIN_DISTANCE + SITE_SPACING_EXTRA[attempt % SITE_SPACING_EXTRA.length];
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
        if (px < lo - SITE_SNAP || py < lo - SITE_SNAP || px > hiX + SITE_SNAP || py > hiY + SITE_SNAP) continue;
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
    // Few sites (lots of water): fill leftover room greedily.
    for (let k = 0; sites.length < SITE_FILL_BELOW && k < 1500; k++) {
      const t = validList[Math.floor(rng() * validList.length)];
      if (farEnough(t.x, t.y, sites)) sites.push({ x: t.x, y: t.y });
    }
    if (sites.length < best.length) continue;
    const room = nestRoom(v, sites, lair, rng);
    if (sites.length > best.length || room > bestRoom) {
      best = sites;
      bestRoom = room;
    }
  }
  return best;
}

/** Rough count of nests that fit with these sites (breaks ties between site layouts). */
function nestRoom(v: TerrainView, sites: Tile[], lair: Tile, rng: () => number): number {
  const nests: Tile[] = [];
  for (let k = 0; k < 800 && nests.length < 12; k++) {
    const x = NEST_EDGE + Math.floor(rng() * (v.w - 2 * NEST_EDGE));
    const y = NEST_EDGE + Math.floor(rng() * (v.h - 2 * NEST_EDGE));
    if (!isLand(v.terrainAt(x, y))) continue;
    if (minTileDist(x, y, sites) < NEST_HOME_MIN || tileDist(x, y, lair.x, lair.y) < NEST_LAIR_MIN) continue;
    if (minTileDist(x, y, nests) < NEST_MIN_APART) continue;
    nests.push({ x, y });
  }
  return nests.length;
}

/** Biomes in turn from a shuffled BIOME_ORDER, avoiding the biomes of already-assigned neighbours. */
function assignBiomes(sites: Tile[], rng: () => number): BiomeId[] {
  const order = [...BIOME_ORDER];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const out: (BiomeId | undefined)[] = new Array(sites.length).fill(undefined);
  const used: Record<BiomeId, number> = { forest: 0, rocky: 0, meadow: 0 };
  // Visit sites outward from the first one, so each new site already has assigned neighbours.
  const first = sites[0];
  const seq = sites.map((s, i) => ({ i, d: first ? tileDist(s.x, s.y, first.x, first.y) : 0 })).sort((a, b) => a.d - b.d);
  let turn = 0;
  for (const { i } of seq) {
    const nb: Record<BiomeId, number> = { forest: 0, rocky: 0, meadow: 0 };
    for (let j = 0; j < sites.length; j++) {
      const bj = out[j];
      if (j === i || bj === undefined) continue;
      const d = tileDist(sites[i].x, sites[i].y, sites[j].x, sites[j].y);
      if (d < BIOME_NEIGHBOUR_DIST) nb[bj] += 1 / Math.max(1, d);
    }
    let pick = order[turn % order.length];
    let bestScore = Infinity;
    for (let k = 0; k < order.length; k++) {
      const b = order[(turn + k) % order.length];
      const score = nb[b] * 1000 + used[b];
      if (score < bestScore) {
        bestScore = score;
        pick = b;
      }
    }
    out[i] = pick;
    used[pick]++;
    turn = (order.indexOf(pick) + 1) % order.length;
  }
  return out as BiomeId[];
}

// ---------------------------------------------------------------- Nests

/** Nest rules apart from terrain: away from homes, other nests and the lair. */
function nestSpotOk(x: number, y: number, homes: readonly Tile[], nests: readonly Tile[], lair: Tile): boolean {
  return minTileDist(x, y, homes) >= NEST_HOME_MIN && minTileDist(x, y, nests) >= NEST_MIN_APART && tileDist(x, y, lair.x, lair.y) >= NEST_LAIR_MIN;
}

/** Fresh map: about NEST_COUNT nests spread out (best-candidate sampling). */
function placeNests(v: TerrainView, sites: Tile[], lair: Tile, rng: () => number): Tile[] {
  const cands: Tile[] = [];
  for (let y = NEST_EDGE; y < v.h - NEST_EDGE; y++) {
    for (let x = NEST_EDGE; x < v.w - NEST_EDGE; x++) {
      if (minTileDist(x, y, sites) < NEST_HOME_MIN || tileDist(x, y, lair.x, lair.y) < NEST_LAIR_MIN) continue;
      if (nestTerrainOk(v, x, y)) cands.push({ x, y });
    }
  }
  const nests: Tile[] = [];
  while (nests.length < NEST_COUNT && cands.length) {
    let best: Tile | null = null;
    let bestD = -1;
    for (let k = 0; k < 40; k++) {
      const c = cands[Math.floor(rng() * cands.length)];
      const d = nests.length ? minTileDist(c.x, c.y, nests) : rng();
      if (nests.length && d < NEST_MIN_APART) continue;
      if (d > bestD) {
        bestD = d;
        best = c;
      }
    }
    // Sampling found nothing: take any remaining valid candidate.
    best ??= cands.find((c) => minTileDist(c.x, c.y, nests) >= NEST_MIN_APART) ?? null;
    if (!best) break;
    nests.push({ x: best.x, y: best.y });
  }
  return nests;
}

/** What nestSpotsNearHouse needs from the world (World fits). */
export interface NestWorld extends TerrainView {
  readonly lair: Tile;
}

/**
 * New nest tiles for a freshly placed house, so that at least NEST_NEAR_COUNT nests lie within
 * NEST_NEAR_RANGE of it. New ones go NEST_NEW_MIN..NEST_NEW_MAX from the house (relaxed to
 * NEST_HOME_MIN..NEST_NEAR_RANGE if nothing fits), on land, ≥ NEST_HOME_MIN from every home (sites and
 * houses), ≥ NEST_MIN_APART from other nests, and ≥ NEST_LAIR_MIN from the lair.
 * Returns 0..NEST_NEAR_COUNT tiles; the caller adds them. Uses Math.random.
 */
export function nestSpotsNearHouse(world: NestWorld, house: Tile, ctx: { nests: readonly Tile[]; homes: readonly Tile[] }): Tile[] {
  let need = NEST_NEAR_COUNT - ctx.nests.filter((n) => tileDist(n.x, n.y, house.x, house.y) <= NEST_NEAR_RANGE).length;
  const out: Tile[] = [];
  const bands: [number, number][] = [
    [NEST_NEW_MIN, NEST_NEW_MAX],
    [NEST_HOME_MIN, NEST_NEAR_RANGE],
  ];
  for (const [lo, hi] of bands) {
    while (need > 0) {
      const nests = [...ctx.nests, ...out];
      let best = null as Tile | null; // assigned in consider()
      let bestScore = -Infinity;
      const consider = (x: number, y: number): void => {
        const hd = tileDist(x, y, house.x, house.y);
        if (hd < lo || hd > hi) return;
        if (!nestTerrainOk(world, x, y) || !nestSpotOk(x, y, ctx.homes, nests, world.lair)) return;
        // Prefer spots away from other homes and other nests.
        const score = Math.min(minTileDist(x, y, ctx.homes), 40) + Math.min(minTileDist(x, y, nests), 40) * 0.5 + Math.random();
        if (score > bestScore) {
          bestScore = score;
          best = { x, y };
        }
      };
      for (let k = 0; k < 600; k++) {
        const ang = Math.random() * Math.PI * 2;
        const d = lo + Math.random() * (hi - lo);
        consider(Math.floor(house.x + 0.5 + Math.cos(ang) * d), Math.floor(house.y + 0.5 + Math.sin(ang) * d));
      }
      // Random sampling can miss a small valid pocket (crowded maps): scan the whole band before giving up.
      if (!best) {
        const r = Math.ceil(hi);
        for (let y = house.y - r; y <= house.y + r; y++) for (let x = house.x - r; x <= house.x + r; x++) consider(x, y);
      }
      if (!best) break;
      out.push(best);
      need--;
    }
  }
  return out;
}

// ---------------------------------------------------------------- Generation

export function generateMap(seed: number, w = MAP_W, h = MAP_H): GeneratedMap {
  const rng = mulberry32(seed);
  const terrain = new Uint8Array(w * h).fill(Terrain.Grass);
  const idx = (x: number, y: number) => y * w + x;
  const view: TerrainView = { w, h, terrainAt: (x, y) => terrain[y * w + x] as Terrain };
  const sx = Math.floor(w / 2);
  const sy = Math.floor(h / 2);
  const spawnDist = (x: number, y: number) => Math.hypot(x + 0.5 - (sx + 0.5), y + 0.5 - (sy + 0.5));

  // 1. Water border, ~3 tiles with a little wobble.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      const width = 2.6 + valueNoise(x * 0.12, y * 0.12, seed + 7) * 1.8;
      if (edge < width) terrain[idx(x, y)] = Terrain.Water;
    }
  }

  // 2. Lakes (more on bigger maps), kept away from the spawn and from each other.
  const lakes: { x: number; y: number; r: number }[] = [];
  const areaScale = (w * h) / LAKES_PER_AREA.area;
  const lakeCount = Math.round((LAKES_PER_AREA.min + rng() * LAKES_PER_AREA.extra) * areaScale);
  for (let i = 0; i < lakeCount; i++) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const r = 3 + rng() * 4.5;
      const cx = 14 + rng() * (w - 28);
      const cy = 14 + rng() * (h - 28);
      if (Math.hypot(cx - sx, cy - sy) < 26 + r) continue;
      if (lakes.some((l) => Math.hypot(l.x - cx, l.y - cy) < l.r + r + 8)) continue;
      lakes.push({ x: cx, y: cy, r });
      break;
    }
  }
  lakes.forEach((lake, i) => {
    const reach = Math.ceil(lake.r * 1.4) + 2;
    for (let y = Math.max(0, Math.floor(lake.y - reach)); y <= Math.min(h - 1, lake.y + reach); y++) {
      for (let x = Math.max(0, Math.floor(lake.x - reach)); x <= Math.min(w - 1, lake.x + reach); x++) {
        const d = Math.hypot(x + 0.5 - lake.x, y + 0.5 - lake.y);
        const wobble = 0.7 + 0.6 * valueNoise(x * 0.3, y * 0.3, seed + 101 + i);
        if (d < lake.r * wobble) terrain[idx(x, y)] = Terrain.Water;
      }
    }
  });

  // 3. Forest regions from low-frequency noise (not near the spawn).
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (terrain[idx(x, y)] !== Terrain.Grass) continue;
      if (spawnDist(x, y) < SPAWN_CLEAR_RADIUS + 5) continue;
      if (fbm(x / 20, y / 20, seed + 11, 3) > 0.56) terrain[idx(x, y)] = Terrain.Forest;
    }
  }

  // 4. Sand next to water (1 tile, sometimes 2).
  const isWater = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || terrain[idx(x, y)] === Terrain.Water;
  const sand: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isWater(x, y)) continue;
      const wide = valueNoise(x * 0.25, y * 0.25, seed + 23) > 0.55 ? 2 : 1;
      let near = false;
      for (let dy = -wide; dy <= wide && !near; dy++) {
        for (let dx = -wide; dx <= wide && !near; dx++) if (isWater(x + dx, y + dy)) near = true;
      }
      if (near) sand.push(idx(x, y));
    }
  }
  for (const i of sand) terrain[i] = Terrain.Sand;

  // 5. Clear grass around the spawn.
  for (let y = sy - SPAWN_CLEAR_RADIUS - 1; y <= sy + SPAWN_CLEAR_RADIUS + 1; y++) {
    for (let x = sx - SPAWN_CLEAR_RADIUS - 1; x <= sx + SPAWN_CLEAR_RADIUS + 1; x++) {
      if (spawnDist(x, y) <= SPAWN_CLEAR_RADIUS + 0.5) terrain[idx(x, y)] = Terrain.Grass;
    }
  }

  // 6. Boss lair, then the home sites around it, their biomes, and the nests in between.
  const spawn = { x: sx + 0.5, y: sy + 0.5 };
  const lair = pickLairTile(view, spawn, seed);
  const siteTiles = pickSites(view, lair, rng);
  const biomes = assignBiomes(siteTiles, rng);
  const nests = placeNests(view, siteTiles, lair, rng);

  // 7. Biome terrain: land in each home region takes the biome's ground (shore sand and the lair area stay).
  const region = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = terrain[idx(x, y)];
      if (t === Terrain.Water) continue;
      const owner = regionOwner(x, y, siteTiles, seed);
      if (owner < 0) continue;
      region[idx(x, y)] = owner;
      if (tileDist(x, y, lair.x, lair.y) <= LAIR_KEEP_RADIUS) continue;
      if (t === Terrain.Sand) {
        let shore = false;
        for (let dy = -1; dy <= 1 && !shore; dy++) for (let dx = -1; dx <= 1 && !shore; dx++) if (isWater(x + dx, y + dy)) shore = true;
        if (shore) continue;
      }
      terrain[idx(x, y)] = BIOMES[biomes[owner]].terrain;
    }
  }

  // 8. Resource nodes. Tiles where no node may stand: spawn area, lair, nest centers.
  const kinds = new Int8Array(w * h).fill(-1);
  const reserved = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (spawnDist(x, y) <= SPAWN_CLEAR_RADIUS + 0.5 || tileDist(x, y, lair.x, lair.y) <= 4) reserved[idx(x, y)] = 1;
    }
  }
  for (const n of nests) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) reserved[idx(n.x + dx, n.y + dy)] = 1;
  const store: NodeStore = {
    kindAt: (x, y) => (kinds[idx(x, y)] < 0 ? null : ALL_KINDS[kinds[idx(x, y)]]),
    remove: (x, y) => {
      kinds[idx(x, y)] = -1;
    },
    add: (kind, x, y) => {
      kinds[idx(x, y)] = ALL_KINDS.indexOf(kind);
    },
  };
  const tileOk = (x: number, y: number) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && !reserved[idx(x, y)] && terrain[idx(x, y)] !== Terrain.Water;
  const place = (kind: NodeKind, x: number, y: number): boolean => {
    if (!tileOk(x, y) || kinds[idx(x, y)] >= 0) return false;
    store.add(kind, x, y);
    return true;
  };

  // 8a. Wilderness style everywhere first (home regions are reshaped below). Rock clusters only in the wild.
  const clusters = Math.round((28 + Math.floor(rng() * 8)) * areaScale);
  for (let c = 0; c < clusters; c++) {
    const cx = 6 + Math.floor(rng() * (w - 12));
    const cy = 6 + Math.floor(rng() * (h - 12));
    if (isWater(cx, cy) || spawnDist(cx, cy) < SPAWN_CLEAR_RADIUS + 3 || region[idx(cx, cy)] >= 0) continue;
    const r = 1.5 + rng() * 1.8;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r && rng() < 0.75 - (d / r) * 0.4) place('rock', x, y);
      }
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const t = terrain[idx(x, y)];
      const roll = rng();
      if (t === Terrain.Forest) {
        if (roll < 0.25) place('tree', x, y);
        else if (roll < 0.275) place('bush', x, y);
      } else if (t === Terrain.Grass) {
        if (roll < 0.03) place('tree', x, y);
        else if (roll < 0.046) place('bush', x, y);
        else if (roll < 0.049) place('rock', x, y);
      } else if (t === Terrain.Sand || t === Terrain.Rocky) {
        if (roll < 0.01) place('rock', x, y);
      }
    }
  }
  // A few trees and bushes just outside the clear spawn area.
  for (let i = 0; i < 10; i++) {
    const ang = rng() * Math.PI * 2;
    const d = SPAWN_CLEAR_RADIUS + 1.5 + rng() * 2;
    place(i < 7 ? 'tree' : 'bush', Math.floor(sx + 0.5 + Math.cos(ang) * d), Math.floor(sy + 0.5 + Math.sin(ang) * d));
  }

  // 8b. Home regions: nodes follow the biome.
  const regionLists: Tile[][] = siteTiles.map(() => []);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (region[idx(x, y)] >= 0) regionLists[region[idx(x, y)]].push({ x, y });
  siteTiles.forEach((site, i) => {
    shapeRegionNodes(regionLists[i], site, biomes[i], store, rng, seed, (x, y) => !tileOk(x, y));
  });

  // 8c. Keep the total within bounds by thinning / adding wilderness nodes only (deterministically).
  const minNodes = Math.round(w * h * MIN_NODES_PER_TILE);
  const maxNodes = Math.round(w * h * MAX_NODES_PER_TILE);
  let total = 0;
  const wild: number[] = [];
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i] < 0) continue;
    total++;
    if (region[i] < 0) wild.push(i);
  }
  while (total > maxNodes && wild.length) {
    const k = Math.floor(rng() * wild.length);
    const i = wild[k];
    if (kinds[i] !== 0 && rng() < 0.7) continue; // prefer thinning trees
    kinds[i] = -1;
    wild[k] = wild[wild.length - 1];
    wild.pop();
    total--;
  }
  for (let guard = 0; total < minNodes && guard < 200_000; guard++) {
    const x = 1 + Math.floor(rng() * (w - 2));
    const y = 1 + Math.floor(rng() * (h - 2));
    const t = terrain[idx(x, y)];
    if (region[idx(x, y)] < 0 && (t === Terrain.Forest || t === Terrain.Grass) && place('tree', x, y)) total++;
  }

  // 8d. Survival nodes (2026-12-18): herb, mushroom, clay, sand at SURVIVAL_NODE_DENSITY per 100 land tiles, on their
  // terrain (NodeDef.on), away from the home sites (beyond a level-10 fence) and the nests.
  let land = 0;
  for (let i = 0; i < terrain.length; i++) if (terrain[i] !== Terrain.Water) land++;
  const awayFromHomes = (x: number, y: number) =>
    minTileDist(x, y, siteTiles) > SURVIVAL_NODE_SITE_GAP && minTileDist(x, y, nests) > SURVIVAL_NODE_NEST_GAP;
  for (const kind of SURVIVAL_KINDS) {
    const want = Math.round(((SURVIVAL_NODE_DENSITY[kind] ?? 0) * land) / 100);
    const fit: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) if (kinds[idx(x, y)] < 0 && tileOk(x, y) && nodeTerrainFits(view, kind, x, y) && awayFromHomes(x, y)) fit.push(idx(x, y));
    }
    for (let n = 0; n < want && fit.length; n++) {
      const k = Math.floor(rng() * fit.length);
      const i = fit[k];
      fit[k] = fit[fit.length - 1];
      fit.pop();
      if (kinds[i] >= 0) {
        n--;
        continue;
      }
      kinds[i] = ALL_KINDS.indexOf(kind);
    }
  }

  const nodes: { kind: NodeKind; x: number; y: number }[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = kinds[idx(x, y)];
      if (k >= 0) nodes.push({ kind: ALL_KINDS[k], x, y });
    }
  }
  const sites: HomeSite[] = siteTiles.map((t, i) => ({ x: t.x, y: t.y, biome: biomes[i], owner: null }));
  return { w, h, terrain, nodes, spawn, lair, sites, nests };
}
