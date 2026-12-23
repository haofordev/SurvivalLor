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
  LAIR_MAP_SIZE,
  Terrain,
  circleBlocked,
  floorMonsterCount,
  terrainChar,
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
  terrain!: Uint8Array;
  /** w*h terrain characters (terrainChar) for the welcome. */
  terrainString!: string;

  constructor(w: number, h: number, terrain: Uint8Array) {
    this.w = w;
    this.h = h;
    this.setTerrain(terrain);
  }

  /** Same size, new tiles (a house level). */
  setTerrain(terrain: Uint8Array): void {
    this.terrain = terrain;
    let s = '';
    for (let i = 0; i < terrain.length; i++) s += terrainChar(terrain[i] as Terrain);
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

// ---------------------------------------------------------------- Lair interiors (atlas 2026-12-18)

/**
 * The inside of a monster lair (atlas.ts LAIRS): one LAIR_MAP_SIZE² map laid out by the lair's theme, deterministic
 * from LairSite.seed (generateLair(seed, ...) always gives the same map). Every layout has the entrance (exit portal,
 * where players arrive) near one edge, the objective area deep inside (the tiles farthest from the entrance on foot):
 * `targets` there (lair_core / lair_egg / lair_totem spots, LAIR_TARGET_RADIUS room each), the boss spot next to them
 * (`boss`, BIG_RADIUS room, reachable from the entrance by a circle that big), and `guards` spots spread over the rest
 * (≥ LAIR_GUARD_MIN_EXIT_DIST steps from the entrance). Floor tiles not connected to the entrance are walled up.
 *
 * Themes (shapes): cave = winding tunnels between round chambers; mine = a main shaft with side shafts ending in small
 * chambers; factory = big halls in a grid with pillars and wide doors; hospital = a long corridor with wards on both
 * sides; sewer = a grid of 2-wide channels with junction rooms; ruin = a symmetric temple (cross of wings around a
 * central hall, shrines at the ends); nest = a big round pit with tunnels to small chambers; subway = two long
 * platforms with pillars along a track bed, stair halls at both ends.
 */
export interface LairLayout {
  w: number;
  h: number;
  terrain: Uint8Array;
  exit: Pt;
  /** Objective target tiles (count asked for; empty for objective 'boss'). */
  targets: Pt[];
  /** Centre of the objective area (the boss guards it). */
  heart: Pt;
  /** Boss tile next to the objective. */
  boss: Pt;
  guards: Pt[];
}
export type LairShape = 'cave' | 'mine' | 'factory' | 'hospital' | 'sewer' | 'ruin' | 'nest' | 'subway';
/** Objective targets (lair_core radius 0.7) need this much room. */
export const LAIR_TARGET_RADIUS = 0.7;
/** Guard spots keep this many steps (4-way) away from the entrance. */
export const LAIR_GUARD_MIN_EXIT_DIST = 6;

type Carver = { t: Uint8Array; w: number; h: number; rng: Rng };

function inner(c: Carver, x: number, y: number): boolean {
  return x >= 1 && y >= 1 && x < c.w - 1 && y < c.h - 1;
}
function dig(c: Carver, x: number, y: number): void {
  if (inner(c, x, y)) c.t[y * c.w + x] = FLOOR;
}
function wallAt(c: Carver, x: number, y: number): void {
  if (inner(c, x, y)) c.t[y * c.w + x] = WALL;
}
function rect(c: Carver, x: number, y: number, w: number, h: number): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) dig(c, i, j);
}
function disc(c: Carver, cx: number, cy: number, r: number): void {
  for (let j = Math.floor(cy - r); j <= Math.ceil(cy + r); j++)
    for (let i = Math.floor(cx - r); i <= Math.ceil(cx + r); i++) if ((i - cx) ** 2 + (j - cy) ** 2 <= r * r) dig(c, i, j);
}
/** 2-wide L corridor between two points. */
function hall(c: Carver, a: Pt, b: Pt, hFirst: boolean, width = 2): void {
  const h = (y: number, x0: number, x1: number) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + width - 1; x++) for (let k = 0; k < width; k++) dig(c, x, y + k);
  };
  const v = (x: number, y0: number, y1: number) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1) + width - 1; y++) for (let k = 0; k < width; k++) dig(c, x + k, y);
  };
  if (hFirst) {
    h(a.y, a.x, b.x);
    v(b.x, a.y, b.y);
  } else {
    v(a.x, a.y, b.y);
    h(b.y, a.x, b.x);
  }
}
/** A winding 2-wide tunnel from a to b (cave / nest). */
function wander(c: Carver, a: Pt, b: Pt): void {
  let x = a.x;
  let y = a.y;
  for (let k = 0; k < 400 && (Math.abs(x - b.x) > 1 || Math.abs(y - b.y) > 1); k++) {
    rect(c, x, y, 2, 2);
    const r = c.rng();
    if (r < 0.65) {
      if (Math.abs(b.x - x) > Math.abs(b.y - y)) x += Math.sign(b.x - x);
      else y += Math.sign(b.y - y);
    } else if (r < 0.82) x += c.rng() < 0.5 ? 1 : -1;
    else y += c.rng() < 0.5 ? 1 : -1;
    x = Math.max(1, Math.min(c.w - 3, x));
    y = Math.max(1, Math.min(c.h - 3, y));
  }
  rect(c, x, y, 2, 2);
}

/** Carves the theme's shape; returns the entrance tile. */
function carveShape(c: Carver, shape: LairShape): Pt {
  const { w, h, rng } = c;
  const ri = (lo: number, hi: number) => randInt(rng, lo, hi);
  switch (shape) {
    case 'cave': {
      const pts: Pt[] = [{ x: ri(4, 8), y: h - ri(5, 7) }];
      const n = ri(6, 8);
      for (let i = 1; i < n; i++) pts.push({ x: ri(5, w - 6), y: ri(5, h - 6) });
      pts.sort((a, b) => b.y - a.y || a.x - b.x);
      pts.forEach((p, i) => {
        disc(c, p.x, p.y, i === 0 ? 2.5 : 2.5 + rng() * 2.2);
        if (i > 0) wander(c, pts[i - 1], p);
      });
      wander(c, pts[ri(0, pts.length - 2)], pts[pts.length - 1]);
      return { x: Math.round(pts[0].x), y: Math.round(pts[0].y) };
    }
    case 'mine': {
      const sy = ri(16, 22);
      rect(c, 2, sy, w - 4, 2);
      for (let x = ri(5, 8); x < w - 4; x += ri(5, 7)) {
        const up = rng() < 0.5;
        const len = ri(6, 14);
        const y0 = up ? sy - len : sy + 2;
        rect(c, x, Math.max(2, y0), 2, len);
        const cy = up ? Math.max(3, sy - len) : Math.min(h - 6, sy + 1 + len);
        rect(c, x - 1, cy - 1, 4, 4);
        if (rng() < 0.35) rect(c, x, up ? sy + 2 : Math.max(2, sy - 6), 2, 6);
      }
      rect(c, 2, sy - 1, 4, 4);
      return { x: 3, y: sy };
    }
    case 'factory': {
      const cols = 3;
      const rows = 3;
      const cw = Math.floor((w - 2) / cols);
      const rh = Math.floor((h - 2) / rows);
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < cols; k++) {
          const x = 1 + k * cw + 1;
          const y = 1 + r * rh + 1;
          rect(c, x, y, cw - 2, rh - 2);
          for (let py = y + 3; py < y + rh - 4; py += 4) for (let px = x + 3; px < x + cw - 4; px += 4) wallAt(c, px, py);
          if (k < cols - 1) rect(c, x + cw - 2, y + Math.floor(rh / 2) - 2, 2, 3);
          if (r < rows - 1 && (k === 1 || rng() < 0.6)) rect(c, x + Math.floor(cw / 2) - 2, y + rh - 2, 3, 2);
        }
      return { x: 1 + Math.floor(cw / 2), y: 1 + 2 * rh + Math.floor(rh / 2) };
    }
    case 'hospital': {
      const cx = Math.floor(w / 2) - 1;
      rect(c, cx, 3, 3, h - 6);
      for (let y = 3; y < h - 8; y += 7) {
        for (const side of [-1, 1]) {
          if (rng() < 0.15) continue;
          const rw = ri(6, 9);
          const rx = side < 0 ? cx - 2 - rw : cx + 5;
          rect(c, rx, y, rw, 5);
          rect(c, side < 0 ? cx - 2 : cx + 3, y + 2, 2, 2);
        }
      }
      rect(c, cx - 4, h - 7, 11, 4);
      return { x: cx + 1, y: h - 5 };
    }
    case 'sewer': {
      const step = 8;
      for (let y = 3; y < h - 4; y += step) rect(c, 3, y, w - 6, 2);
      for (let x = 3; x < w - 4; x += step) rect(c, x, 3, 2, h - 6);
      for (let y = 3; y < h - 4; y += step)
        for (let x = 3; x < w - 4; x += step) {
          if (rng() < 0.3) rect(c, x - 1, y - 1, 4, 4);
          // Knock out some channel segments (the grid stays connected through the other ones).
          if (rng() < 0.25 && x + step < w - 4) for (let i = x + 2; i < x + step; i++) for (let k = 0; k < 2; k++) wallAt(c, i, y + k);
        }
      return { x: 4, y: h - 5 - ((h - 8) % step === 0 ? 0 : 0) };
    }
    case 'ruin': {
      const mx = Math.floor(w / 2);
      const my = Math.floor(h / 2);
      rect(c, mx - 5, my - 5, 10, 10);
      for (const i of [-3, 3]) for (const j of [-3, 3]) wallAt(c, mx + i, my + j);
      rect(c, mx - 1, 3, 3, my - 8);
      rect(c, mx - 1, my + 5, 3, h - my - 8);
      rect(c, 3, my - 1, mx - 8, 3);
      rect(c, mx + 5, my - 1, w - mx - 8, 3);
      rect(c, mx - 3, 2, 7, 5);
      rect(c, 2, my - 3, 5, 7);
      rect(c, w - 7, my - 3, 5, 7);
      rect(c, mx - 3, h - 7, 7, 5);
      if (rng() < 0.5) hall(c, { x: 4, y: my - 2 }, { x: mx - 2, y: 4 }, rng() < 0.5);
      return { x: mx, y: h - 4 };
    }
    case 'nest': {
      const mx = Math.floor(w / 2);
      const my = Math.floor(h / 2);
      disc(c, mx, my, 8 + rng() * 1.5);
      const n = ri(4, 6);
      let exit: Pt = { x: mx, y: h - 5 };
      const a0 = rng() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * Math.PI * 2;
        const p = { x: Math.round(mx + Math.cos(a) * 15), y: Math.round(my + Math.sin(a) * 15) };
        p.x = Math.max(4, Math.min(w - 5, p.x));
        p.y = Math.max(4, Math.min(h - 5, p.y));
        disc(c, p.x, p.y, 2.5 + rng());
        wander(c, p, { x: mx, y: my });
        if (i === 0) exit = p;
      }
      return exit;
    }
    case 'subway': {
      const y1 = ri(9, 11);
      const y2 = h - y1 - 5;
      rect(c, 4, y1, w - 8, 4);
      rect(c, 4, y2, w - 8, 4);
      rect(c, 4, y1 + 4, w - 8, y2 - y1 - 4);
      for (let x = 7; x < w - 7; x += 5) {
        wallAt(c, x, y1 + 1);
        wallAt(c, x, y2 + 2);
      }
      rect(c, 2, y1 - 6, 6, 6);
      rect(c, w - 8, y2 + 4, 6, Math.min(6, h - y2 - 6));
      return { x: 4, y: y1 - 4 };
    }
  }
}

function attemptLair(rng: Rng, shape: LairShape, targets: number, guards: number): LairLayout | null {
  const size = LAIR_MAP_SIZE;
  const w = size;
  const h = size;
  const terrain = new Uint8Array(w * h).fill(WALL);
  const c: Carver = { t: terrain, w, h, rng };
  const exit = carveShape(c, shape);
  rect(c, exit.x - 1, exit.y - 1, 3, 3); // room to arrive
  const steps = bfsSteps(w, h, terrain, exit.x, exit.y);
  // Wall up anything not connected to the entrance.
  for (let i = 0; i < terrain.length; i++) if (terrain[i] === FLOOR && steps[i] < 0) terrain[i] = WALL;
  const map = new DungeonFloorMap(w, h, terrain);
  // The heart: the farthest tile (on foot) with room for a target.
  let heart: Pt | null = null;
  let far = -1;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const d = steps[y * w + x];
      if (d > far && fitsAt(map, x, y, LAIR_TARGET_RADIUS + 0.3)) {
        far = d;
        heart = { x, y };
      }
    }
  if (!heart || far < 18) return null;
  const reachBig = circleReach(map, { x: exit.x + 0.5, y: exit.y + 0.5 }, BIG_RADIUS);
  const reachSpot = circleReach(map, { x: exit.x + 0.5, y: exit.y + 0.5 }, SPOT_RADIUS);
  // Targets around the heart: deep tiles (≥ 75% of the deepest), ≥ 2 apart, room for LAIR_TARGET_RADIUS.
  const near = (p: Pt, list: Pt[], d: number) => list.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < d);
  const deep: Pt[] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const d = steps[y * w + x];
      if (d >= far * 0.7 && fitsAt(map, x, y, LAIR_TARGET_RADIUS) && reachSpot(x, y)) deep.push({ x, y });
    }
  deep.sort((a, b) => Math.hypot(a.x - heart!.x, a.y - heart!.y) - Math.hypot(b.x - heart!.x, b.y - heart!.y));
  const tg: Pt[] = [];
  for (const p of deep) {
    if (tg.length >= targets) break;
    if (!near(p, tg, 2.5)) tg.push(p);
  }
  if (tg.length < targets) return null;
  // Boss: 2..5 tiles from the heart, room for the boss, reachable from the entrance by a circle that big.
  let boss: Pt | null = null;
  let best = Infinity;
  for (let y = heart.y - 5; y <= heart.y + 5; y++)
    for (let x = heart.x - 5; x <= heart.x + 5; x++) {
      const d = Math.hypot(x - heart.x, y - heart.y);
      if (d < 2 || d > 5 || !fitsAt(map, x, y, BIG_RADIUS) || !reachBig(x, y) || near({ x, y }, tg, 1.6)) continue;
      const score = Math.abs(d - 3) + rng() * 0.5;
      if (score < best) {
        best = score;
        boss = { x, y };
      }
    }
  if (!boss) return null;
  // Guards: spread over the rest, away from the entrance.
  const cands: Pt[] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      if (steps[y * w + x] < LAIR_GUARD_MIN_EXIT_DIST || !fitsAt(map, x, y, SPOT_RADIUS) || !reachSpot(x, y)) continue;
      if (near({ x, y }, tg, 1.5) || Math.hypot(x - boss.x, y - boss.y) < 1.5) continue;
      cands.push({ x, y });
    }
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  const gs: Pt[] = [];
  for (const p of cands) {
    if (gs.length >= guards) break;
    if (!near(p, gs, 3)) gs.push(p);
  }
  for (const p of cands) {
    if (gs.length >= guards) break;
    if (!gs.some((q) => q.x === p.x && q.y === p.y)) gs.push(p);
  }
  if (gs.length < guards) return null;
  return { w, h, terrain, exit, targets: tg, heart, boss, guards: gs };
}

/** The inside of a lair: deterministic from `seed` (and the other arguments). Throws only if 300 attempts fail. */
export function generateLair(seed: number, shape: LairShape, targets: number, guards: number): LairLayout {
  const rng = mulberry32(seed >>> 0);
  for (let i = 0; i < 300; i++) {
    const l = attemptLair(rng, shape, targets, guards);
    if (l) return l;
  }
  throw new Error(`could not generate a ${shape} lair (seed ${seed})`);
}
