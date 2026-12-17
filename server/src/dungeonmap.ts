/**
 * Dungeon floor maps (hầm ngục, shared/dungeon.ts): rooms joined by 2-tile corridors inside a border of walls.
 * Pure and deterministic for a given RNG (no Math.random), so tests can check many seeds.
 *
 * Layout of every floor: the exit portal at the centre of the first room (players arrive there), the boss in the
 * room farthest (walking distance) from it with the stairs down 2 tiles from the boss (none on the last floor),
 * and floorMonsterCount(floor) monster spots in the other rooms, at least SPOT_MIN_EXIT_DIST steps from the exit.
 * All floor tiles are connected; a generated layout that fails any check is thrown away and generated again.
 */
import {
  DUNGEON_FLOORS,
  DUNGEON_MAP_SIZE,
  Terrain,
  circleBlocked,
  floorMonsterCount,
  type BuildingType,
  type CollisionWorld,
  type NodeKind,
} from '../../shared/index';

export type Rng = () => number;

/** Small fast seeded RNG (mulberry32): [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Pt {
  x: number;
  y: number;
}

/** Inner floor rectangle of a room: tiles [x, x + w) × [y, y + h). */
export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FloorLayout {
  w: number;
  h: number;
  /** w*h Terrain values (DungeonFloor / DungeonWall), row-major. */
  terrain: Uint8Array;
  rooms: Room[];
  /** Exit portal tile (centre of rooms[0]). */
  exit: Pt;
  /** Stairs down tile; undefined on the last floor. */
  stairs?: Pt;
  /** Boss tile (centre of the boss room). */
  boss: Pt;
  /** Index of the boss room in `rooms`. */
  bossRoom: number;
  /** Monster spawn tiles (floorMonsterCount(floor) of them). */
  spots: Pt[];
}

const MIN_ROOMS = 7;
const MAX_ROOMS = 10;
const ROOM_MIN = 5;
const ROOM_MAX = 9;
/** Monster spots keep this many walking steps (4-way BFS) away from the exit. */
export const SPOT_MIN_EXIT_DIST = 8;
/** The biggest monster radius on a floor (the boss, dungeon_lord). */
export const BIG_RADIUS = 0.6;
/** Monsters other than the boss are at most this big (brute). */
export const SPOT_RADIUS = 0.5;

const FLOOR = Terrain.DungeonFloor;
const WALL = Terrain.DungeonWall;

function randInt(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function centre(r: Room): Pt {
  return { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
}

/** Collision view of a floor: walls block, nothing else is there. */
export class DungeonFloorMap implements CollisionWorld {
  readonly w: number;
  readonly h: number;
  readonly terrain: Uint8Array;
  /** w*h digits for the welcome. */
  readonly terrainString: string;

  constructor(w: number, h: number, terrain: Uint8Array) {
    this.w = w;
    this.h = h;
    this.terrain = terrain;
    let s = '';
    for (let i = 0; i < terrain.length; i++) s += String.fromCharCode(48 + terrain[i]);
    this.terrainString = s;
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }

  terrainAt(tx: number, ty: number): Terrain {
    return this.terrain[ty * this.w + tx] as Terrain;
  }

  nodeAt(): NodeKind | null {
    return null;
  }

  buildingAt(): BuildingType | null {
    return null;
  }

  isFloor(tx: number, ty: number): boolean {
    return this.inBounds(tx, ty) && this.terrain[ty * this.w + tx] === FLOOR;
  }
}

/** 4-way BFS steps over floor tiles from (x, y); -1 = unreachable or wall. */
export function bfsSteps(w: number, h: number, terrain: Uint8Array, x: number, y: number): Int32Array {
  const dist = new Int32Array(w * h).fill(-1);
  if (terrain[y * w + x] !== FLOOR) return dist;
  const q = [y * w + x];
  dist[y * w + x] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    const cx = c % w;
    const cy = (c - cx) / w;
    const d = dist[c];
    const next = [cx > 0 ? c - 1 : -1, cx < w - 1 ? c + 1 : -1, cy > 0 ? c - w : -1, cy < h - 1 ? c + w : -1];
    for (const n of next) {
      if (n < 0 || dist[n] >= 0 || terrain[n] !== FLOOR) continue;
      dist[n] = d + 1;
      q.push(n);
    }
  }
  return dist;
}

/**
 * Points (on a half-tile lattice) a circle of radius r can reach from `from`, moving in 4-way half-tile steps
 * without ever overlapping a wall. Returns a predicate for "can the circle stand at the centre of tile (tx, ty)
 * or somewhere on its lattice points".
 */
export function circleReach(map: DungeonFloorMap, from: { x: number; y: number }, r: number): (tx: number, ty: number) => boolean {
  const W = map.w * 2;
  const H = map.h * 2;
  const seen = new Uint8Array(W * H);
  const free = (i: number, j: number) => i > 0 && j > 0 && i < W && j < H && !circleBlocked(map, i / 2, j / 2, r, true);
  const si = Math.round(from.x * 2);
  const sj = Math.round(from.y * 2);
  const reachedTile = new Uint8Array(map.w * map.h);
  if (!free(si, sj)) return () => false;
  const q = [sj * W + si];
  seen[sj * W + si] = 1;
  for (let k = 0; k < q.length; k++) {
    const c = q[k];
    const i = c % W;
    const j = (c - i) / W;
    reachedTile[Math.floor(j / 2) * map.w + Math.floor(i / 2)] = 1;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di;
      const nj = j + dj;
      if (!free(ni, nj)) continue;
      const n = nj * W + ni;
      if (seen[n]) continue;
      seen[n] = 1;
      q.push(n);
    }
  }
  return (tx, ty) => map.inBounds(tx, ty) && reachedTile[ty * map.w + tx] === 1;
}

/** Can a circle of radius r stand at the centre of tile (tx, ty)? */
export function fitsAt(map: DungeonFloorMap, tx: number, ty: number, r: number): boolean {
  return map.isFloor(tx, ty) && !circleBlocked(map, tx + 0.5, ty + 0.5, r, true);
}

function carve(t: Uint8Array, w: number, x: number, y: number): void {
  t[y * w + x] = FLOOR;
}

/** One attempt; null when the result fails a check (the caller tries again with the RNG moved on). */
function attempt(rng: Rng, floor: number): FloorLayout | null {
  const size = DUNGEON_MAP_SIZE;
  const w = size;
  const h = size;
  const terrain = new Uint8Array(w * h).fill(WALL);
  const want = randInt(rng, MIN_ROOMS, MAX_ROOMS);
  const rooms: Room[] = [];
  for (let tries = 0; tries < 400 && rooms.length < want; tries++) {
    const rw = randInt(rng, ROOM_MIN, ROOM_MAX);
    const rh = randInt(rng, ROOM_MIN, ROOM_MAX);
    const x = randInt(rng, 2, w - 3 - rw);
    const y = randInt(rng, 2, h - 3 - rh);
    // Keep a wall gap of at least 2 tiles between rooms.
    if (rooms.some((o) => x < o.x + o.w + 2 && x + rw + 2 > o.x && y < o.y + o.h + 2 && y + rh + 2 > o.y)) continue;
    rooms.push({ x, y, w: rw, h: rh });
  }
  if (rooms.length < MIN_ROOMS) return null;
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) carve(terrain, w, x, y);

  // Corridors (2 tiles wide, L-shaped): a minimum spanning tree over room centres plus a couple of loops.
  const corridor = (a: Pt, b: Pt, horizontalFirst: boolean) => {
    const hSeg = (y: number, x0: number, x1: number) => {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + 1; x++) {
        carve(terrain, w, x, y);
        carve(terrain, w, x, y + 1);
      }
    };
    const vSeg = (x: number, y0: number, y1: number) => {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1) + 1; y++) {
        carve(terrain, w, x, y);
        carve(terrain, w, x + 1, y);
      }
    };
    if (horizontalFirst) {
      hSeg(a.y, a.x, b.x);
      vSeg(b.x, a.y, b.y);
    } else {
      vSeg(a.x, a.y, b.y);
      hSeg(b.y, a.x, b.x);
    }
  };
  const centres = rooms.map(centre);
  const inTree = new Set<number>([0]);
  while (inTree.size < rooms.length) {
    let best: [number, number, number] | null = null;
    for (const i of inTree) {
      for (let j = 0; j < rooms.length; j++) {
        if (inTree.has(j)) continue;
        const d = Math.abs(centres[i].x - centres[j].x) + Math.abs(centres[i].y - centres[j].y);
        if (!best || d < best[2]) best = [i, j, d];
      }
    }
    const [i, j] = best!;
    corridor(centres[i], centres[j], rng() < 0.5);
    inTree.add(j);
  }
  const loops = randInt(rng, 1, 2);
  for (let k = 0; k < loops; k++) {
    const i = randInt(rng, 0, rooms.length - 1);
    const j = randInt(rng, 0, rooms.length - 1);
    if (i !== j) corridor(centres[i], centres[j], rng() < 0.5);
  }
  // The border stays wall (corridors never reach it: rooms keep 2 tiles from the edge, corridors are 2 wide).
  for (let x = 0; x < w; x++) {
    terrain[x] = WALL;
    terrain[(h - 1) * w + x] = WALL;
  }
  for (let y = 0; y < h; y++) {
    terrain[y * w] = WALL;
    terrain[y * w + w - 1] = WALL;
  }

  const exit = centres[0];
  const steps = bfsSteps(w, h, terrain, exit.x, exit.y);
  // Every floor tile connected.
  for (let i = 0; i < terrain.length; i++) if (terrain[i] === FLOOR && steps[i] < 0) return null;

  // Boss room: farthest from the exit by walking distance.
  let bossRoom = -1;
  let far = -1;
  for (let i = 1; i < rooms.length; i++) {
    const c = centres[i];
    const d = steps[c.y * w + c.x];
    if (d > far) {
      far = d;
      bossRoom = i;
    }
  }
  if (bossRoom < 0 || far < 16) return null;
  const map = new DungeonFloorMap(w, h, terrain);
  const boss = centres[bossRoom];
  const last = floor >= DUNGEON_FLOORS;
  let stairs: Pt | undefined;
  if (!last) {
    const br = rooms[bossRoom];
    const options: Pt[] = [
      { x: boss.x + 2, y: boss.y },
      { x: boss.x - 2, y: boss.y },
      { x: boss.x, y: boss.y + 2 },
      { x: boss.x, y: boss.y - 2 },
    ];
    stairs = options.find((p) => p.x >= br.x && p.x < br.x + br.w && p.y >= br.y && p.y < br.y + br.h && map.isFloor(p.x, p.y));
    if (!stairs) return null;
  }
  if (!fitsAt(map, boss.x, boss.y, BIG_RADIUS)) return null;

  // Monster spots: free tiles in rooms other than the exit room, away from the exit, the boss and the stairs.
  const candidates: Pt[] = [];
  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i];
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const d = steps[y * w + x];
        if (d < SPOT_MIN_EXIT_DIST) continue;
        if (Math.hypot(x - boss.x, y - boss.y) < 2) continue;
        if (stairs && x === stairs.x && y === stairs.y) continue;
        if (!fitsAt(map, x, y, SPOT_RADIUS)) continue;
        candidates.push({ x, y });
      }
    }
  }
  const count = floorMonsterCount(floor);
  if (candidates.length < count * 2) return null;
  // Spread the spots: shuffle, then prefer tiles not right next to an earlier spot.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const spots: Pt[] = [];
  for (const c of candidates) {
    if (spots.length >= count) break;
    if (spots.some((s) => Math.abs(s.x - c.x) <= 1 && Math.abs(s.y - c.y) <= 1)) continue;
    spots.push(c);
  }
  for (const c of candidates) {
    if (spots.length >= count) break;
    if (!spots.some((s) => s.x === c.x && s.y === c.y)) spots.push(c);
  }
  if (spots.length < count) return null;

  // Reachability for the biggest monster (the boss) and for players from the exit.
  const reachBig = circleReach(map, { x: boss.x + 0.5, y: boss.y + 0.5 }, BIG_RADIUS);
  if (!reachBig(exit.x, exit.y)) return null;
  const reachSpot = circleReach(map, { x: exit.x + 0.5, y: exit.y + 0.5 }, SPOT_RADIUS);
  for (const s of spots) if (!reachSpot(s.x, s.y)) return null;
  if (stairs && !reachSpot(stairs.x, stairs.y)) return null;
  return { w, h, terrain, rooms, exit, stairs, boss, bossRoom, spots };
}

/** Generates floor `floor` (1..DUNGEON_FLOORS). Throws only if 200 attempts in a row fail (never seen). */
export function generateFloor(rng: Rng, floor: number): FloorLayout {
  for (let i = 0; i < 200; i++) {
    const layout = attempt(rng, floor);
    if (layout) return layout;
  }
  throw new Error(`could not generate dungeon floor ${floor}`);
}
