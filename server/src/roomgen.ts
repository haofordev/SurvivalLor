/**
 * The furnished inside of every site building (environment and interior rework, 2026-12-23; shared/interiors.ts, roomTypes.ts).
 * Pure and deterministic: the plan depends on the building's id, purpose, role and size and on the world seed, so nothing is saved
 * and the map generator can already place chests and notes on `plan.chests` tiles. The name and the position are never used.
 *
 * How a room is made: a template (one per NPC role, else one per purpose) lays out a main room with the exit in its south wall and
 * 0–4 side rooms, then furnishes each. Every solid prop goes through put(), which refuses a place that would cut any free floor tile
 * off from the exit; so all work / rest / chest tiles are reachable by construction. Half of the plans are mirrored at the end.
 * Without a role the building is abandoned: rubble, dim light, less order.
 */
import { Terrain, ringWalls, type BuildingPurpose, type FloorStyle, type NpcRole, type PropKind, type RoomProp, type SiteBuilding, type WallStyle } from '../../shared/index';
import type { Atlas, Tile } from './atlasTypes';
import type { PlanSeat, SiteRoomPlan } from './roomTypes';

/** What the plan depends on (the map generator calls it before names exist). */
export type RoomSite = Pick<SiteBuilding, 'id' | 'purpose' | 'role' | 'w' | 'h' | 'look'>;

type Side = 'N' | 'W' | 'E' | 'S';
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const FACE: Record<Side, 0 | 1 | 2 | 3> = { N: 0, E: 1, S: 2, W: 3 };
/** Where a body on a bed / chair with this rot looks (its back or head is at the wall side). */
const LOOK = [Math.PI / 2, Math.PI, -Math.PI / 2, 0] as const;
/** Lie on the floor (other things may stand on them). */
const FLAT = new Set<PropKind>(['rug', 'enchant_circle']);
/** Walked through: small or hanging things. */
const SOFT = new Set<PropKind>(['chair', 'painting', 'banner', 'candles', 'net', 'rug', 'enchant_circle']);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function rngOf(id: string, seed: number): () => number {
  let a = seed ^ 0x51ed2701;
  for (let i = 0; i < id.length; i++) a = Math.imul(a ^ id.charCodeAt(i), 0x01000193);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Room {
  w = 0;
  h = 0;
  t = new Uint8Array(0);
  /** 1 solid prop, 2 keep free, 4 soft prop, 8 flat prop. */
  use = new Uint8Array(0);
  props: RoomProp[] = [];
  work: SiteRoomPlan['work'] = [];
  rest: Tile[] = [];
  beds: PlanSeat[] = [];
  exit: Tile = { x: 0, y: 0 };
  main!: Rect;
  north: Rect[] = [];
  west?: Rect;
  east?: Rect;

  constructor(readonly rng: () => number) {}

  chance(p: number): boolean {
    return this.rng() < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng() * list.length)]!;
  }
  int(a: number, b: number): number {
    return a + Math.floor(this.rng() * (b - a + 1));
  }

  // ---- Shell

  /** Main room mw × mh; `n` rooms of height nh along its north side; rooms west / east of it (width). */
  layout(mw: number, mh: number, o: { n?: number; nh?: number; west?: number; east?: number } = {}): void {
    const n = o.n ?? 0;
    const nh = n ? (o.nh ?? 4) : 0;
    const x0 = 1 + (o.west ? o.west + 1 : 0);
    const y0 = 1 + (nh ? nh + 1 : 0);
    this.w = x0 + mw + 1 + (o.east ? o.east + 1 : 0);
    this.h = y0 + mh + 1;
    this.t = new Uint8Array(this.w * this.h).fill(Terrain.RoomVoid);
    this.use = new Uint8Array(this.w * this.h);
    this.main = { x0, y0, x1: x0 + mw - 1, y1: y0 + mh - 1 };
    this.floor(this.main);
    this.exit = { x: x0 + Math.floor(mw / 2), y: y0 + mh - 1 };
    for (const [dx, dy] of [[0, 0], [0, -1], [-1, 0], [1, 0]] as const) this.keep(this.exit.x + dx, this.exit.y + dy);
    let cx = x0;
    for (let k = 0; k < n; k++) {
      const cw = Math.floor((x0 + mw - cx - (n - 1 - k)) / (n - k));
      const r = { x0: cx, y0: 1, x1: cx + cw - 1, y1: nh };
      this.floor(r);
      this.north.push(r);
      this.gap(cx + this.int(Math.min(1, cw - 1), Math.max(0, cw - 2)), nh + 1, 0, 1);
      cx += cw + 1;
    }
    const sideH = Math.max(3, mh - this.int(0, 1));
    if (o.west) {
      this.west = { x0: 1, y0, x1: o.west, y1: y0 + sideH - 1 };
      this.floor(this.west);
      this.gap(o.west + 1, y0 + this.int(1, sideH - 2), 1, 0);
    }
    if (o.east) {
      this.east = { x0: x0 + mw + 1, y0, x1: x0 + mw + o.east, y1: y0 + sideH - 1 };
      this.floor(this.east);
      this.gap(x0 + mw, y0 + this.int(1, sideH - 2), 1, 0);
    }
    ringWalls(this.t, this.w, this.h);
  }
  private floor(r: Rect): void {
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) this.t[y * this.w + x] = Terrain.RoomFloor;
  }
  private gap(x: number, y: number, dx: number, dy: number): void {
    this.t[y * this.w + x] = Terrain.RoomFloor;
    for (let k = -1; k <= 1; k++) this.keep(x + dx * k, y + dy * k);
  }
  isFloor(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.t[y * this.w + x] === Terrain.RoomFloor;
  }
  keep(x: number, y: number): void {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.use[y * this.w + x] |= 2;
  }
  /** Walkable (no solid prop). */
  free(x: number, y: number): boolean {
    return this.isFloor(x, y) && !(this.use[y * this.w + x] & 1);
  }

  // ---- Props

  private connected(): boolean {
    const seen = new Uint8Array(this.w * this.h);
    const q = [this.exit.y * this.w + this.exit.x];
    seen[q[0]] = 1;
    for (let i = 0; i < q.length; i++) {
      const x = q[i] % this.w;
      const y = (q[i] - x) / this.w;
      for (const [dx, dy] of DIRS) {
        const j = (y + dy) * this.w + x + dx;
        if (!this.free(x + dx, y + dy) || seen[j]) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    let n = 0;
    for (let i = 0; i < this.t.length; i++) if (this.t[i] === Terrain.RoomFloor && !(this.use[i] & 1)) n++;
    return n === q.length;
  }

  can(k: PropKind, x: number, y: number, w: number, h: number): boolean {
    const mask = FLAT.has(k) ? 8 : SOFT.has(k) ? 5 : 7;
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (!this.isFloor(xx, yy) || this.use[yy * this.w + xx] & mask) return false;
    return true;
  }

  put(k: PropKind, x: number, y: number, w = 1, h = 1, rot: 0 | 1 | 2 | 3 = 0): RoomProp | null {
    if (!this.can(k, x, y, w, h)) return null;
    const solid = !SOFT.has(k);
    const bit = FLAT.has(k) ? 8 : solid ? 1 : 4;
    const flip = (on: boolean) => {
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.use[yy * this.w + xx] = on ? this.use[yy * this.w + xx] | bit : this.use[yy * this.w + xx] & ~bit;
    };
    flip(true);
    if (solid && !this.connected()) {
      flip(false);
      return null;
    }
    const p: RoomProp = { k, x, y, w, h, solid, rot };
    this.props.push(p);
    return p;
  }

  /** Against a wall of r (`len` along it, `depth` into the room): into corners and next to other furniture first. */
  wall(r: Rect, sides: string, k: PropKind, len = 1, depth = 1): RoomProp | null {
    const at: { x: number; y: number; w: number; h: number; s: Side; v: number }[] = [];
    for (const s of sides as Iterable<Side>) {
      const along = s === 'N' || s === 'S';
      const [w, h] = along ? [len, depth] : [depth, len];
      const x0 = s === 'E' ? r.x1 - w + 1 : r.x0;
      const y0 = s === 'S' ? r.y1 - h + 1 : r.y0;
      for (let k2 = 0; k2 <= (along ? r.x1 - r.x0 + 1 - w : r.y1 - r.y0 + 1 - h); k2++) {
        const x = along ? r.x0 + k2 : x0;
        const y = along ? y0 : r.y0 + k2;
        if (!this.can(k, x, y, w, h)) continue;
        const edge = (tx: number, ty: number) => !this.isFloor(tx, ty) || !!(this.use[ty * this.w + tx] & 1);
        const snug = along ? Number(edge(x - 1, y)) + Number(edge(x + w, y)) : Number(edge(x, y - 1)) + Number(edge(x, y + h));
        at.push({ x, y, w, h, s, v: snug + this.rng() * 1.3 });
      }
    }
    at.sort((a, b) => b.v - a.v);
    for (const c of at.slice(0, 12)) {
      const p = this.put(k, c.x, c.y, c.w, c.h, FACE[c.s]);
      if (p) return p;
    }
    return null;
  }
  /** Several kinds in order; [kind, length, depth]. */
  walls(r: Rect, sides: string, list: (PropKind | [PropKind, number, number?])[]): void {
    for (const e of list) Array.isArray(e) ? this.wall(r, sides, e[0], e[1], e[2] ?? 1) : this.wall(r, sides, e);
  }
  /** In the open part of r, near its middle. */
  mid(r: Rect, k: PropKind, w = 1, h = 1): RoomProp | null {
    const cx = (r.x0 + r.x1 + 1 - w) / 2;
    const cy = (r.y0 + r.y1 + 1 - h) / 2;
    const at: { x: number; y: number; v: number }[] = [];
    for (let y = r.y0; y <= r.y1 - h + 1; y++) for (let x = r.x0; x <= r.x1 - w + 1; x++) at.push({ x, y, v: Math.hypot(x - cx, y - cy) + this.rng() * 0.6 });
    at.sort((a, b) => a.v - b.v);
    for (const c of at.slice(0, 40)) {
      const p = this.put(k, c.x, c.y, w, h);
      if (p) return p;
    }
    return null;
  }
  /** Rows of the same thing over r, leaving aisles. */
  rows(r: Rect, k: PropKind, w: number, h: number, gx: number, gy: number, o: { skip?: number; rot?: 0 | 1 | 2 | 3; chair?: 'N' | 'S' } = {}): number {
    let n = 0;
    for (let y = r.y0; y + h - 1 <= r.y1; y += h + gy) {
      for (let x = r.x0; x + w - 1 <= r.x1; x += w + gx) {
        if (o.skip && this.chance(o.skip)) continue;
        if (!this.put(k, x, y, w, h, o.rot ?? 0)) continue;
        n++;
        if (o.chair) this.put('chair', x, o.chair === 'S' ? y + h : y - 1, 1, 1, o.chair === 'S' ? 2 : 0);
      }
    }
    return n;
  }
  /** A table with chairs on its long sides. */
  dining(r: Rect, w = 2): RoomProp | null {
    const t = this.mid(r, 'table', w, 1);
    if (t) {
      for (let x = t.x; x < t.x + w; x++) {
        if (this.chance(0.85)) this.put('chair', x, t.y - 1, 1, 1, 0);
        if (this.chance(0.85)) this.put('chair', x, t.y + 1, 1, 1, 2);
      }
    }
    return t;
  }
  rug(r: Rect, w = 3, h = 2): void {
    const x = Math.floor((r.x0 + r.x1 + 1 - w) / 2);
    const y = Math.floor((r.y0 + r.y1 + 1 - h) / 2);
    this.put('rug', Math.max(r.x0, x), Math.max(r.y0, y), Math.min(w, r.x1 - r.x0 + 1), Math.min(h, r.y1 - r.y0 + 1));
  }

  // ---- People

  /** A free tile next to prop p; `side` first ('S' = the tile south of it). */
  beside(p: RoomProp | null | undefined, side: Side = 'S'): { at: Tile; face: number } | null {
    if (!p) return null;
    const c: { x: number; y: number; s: Side; v: number }[] = [];
    for (let x = p.x; x < p.x + p.w; x++) c.push({ x, y: p.y + p.h, s: 'S', v: 0 }, { x, y: p.y - 1, s: 'N', v: 0 });
    for (let y = p.y; y < p.y + p.h; y++) c.push({ x: p.x - 1, y, s: 'W', v: 0 }, { x: p.x + p.w, y, s: 'E', v: 0 });
    for (const e of c) e.v = (e.s === side ? 0 : 2) + (this.used(e.x, e.y) ? 5 : 0) + (this.use[e.y * this.w + e.x] & 2 ? 1 : 0);
    c.sort((a, b) => a.v - b.v);
    const e = c.find((q) => this.free(q.x, q.y) && !this.used(q.x, q.y));
    if (!e) return null;
    const face = Math.atan2(p.y + p.h / 2 - (e.y + 0.5), p.x + p.w / 2 - (e.x + 0.5));
    return { at: { x: e.x, y: e.y }, face };
  }
  private used(x: number, y: number): boolean {
    return this.work.some((q) => q.at.x === x && q.at.y === y) || this.rest.some((q) => q.x === x && q.y === y) || (x === this.exit.x && y >= this.exit.y - 1);
  }
  job(role: NpcRole, p: RoomProp | null | undefined, side: Side = 'S', face?: number): void {
    const b = this.beside(p, side);
    if (!b) return;
    this.keep(b.at.x, b.at.y);
    this.work.push({ role, at: b.at, face: face ?? b.face, prop: p!.k });
  }
  bed(r: Rect, k: PropKind = 'bed'): void {
    const b = this.wall(r, 'NWE', k, 1, 2) ?? this.wall(r, 'NWE', k, 2, 1);
    if (!b) return;
    if ((b.w > b.h) !== (b.rot % 2 === 1)) b.rot = b.w > b.h ? 3 : 0; // along the wall: the head at an end
    const s = this.beside(b, 'E');
    if (!s) return;
    this.beds.push({ at: s.at, x: b.x + b.w / 2, y: b.y + b.h / 2, a: LOOK[b.rot] });
    this.keep(s.at.x, s.at.y);
    this.rest.push(s.at);
  }

  /** Every place on a chair or bench (after the furnishing, takes nothing). */
  seats(): PlanSeat[] {
    const out: PlanSeat[] = [];
    for (const p of this.props) {
      if (p.k !== 'chair' && p.k !== 'bench') continue;
      const a = LOOK[p.rot];
      for (let y = p.y; y < p.y + p.h; y++) {
        for (let x = p.x; x < p.x + p.w; x++) {
          const at = p.solid ? { x: x + Math.round(Math.cos(a)), y: y + Math.round(Math.sin(a)) } : { x, y };
          if (this.free(at.x, at.y)) out.push({ at, x: x + 0.5, y: y + 0.5, a });
        }
      }
    }
    return out;
  }

  /** Free tiles against walls or furniture, spaced, away from the exit; `edge` false = anywhere. */
  spots(n: number, gap: number, edge = true): Tile[] {
    const c: Tile[] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!this.free(x, y) || this.use[y * this.w + x] & 6 || Math.abs(x - this.exit.x) + Math.abs(y - this.exit.y) < 3) continue;
        if (edge && DIRS.every(([dx, dy]) => this.free(x + dx, y + dy))) continue;
        c.push({ x, y });
      }
    }
    for (let i = c.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [c[i], c[j]] = [c[j]!, c[i]!];
    }
    const out: Tile[] = [];
    for (const q of c) {
      if (out.length >= n) break;
      if (out.some((o) => Math.max(Math.abs(o.x - q.x), Math.abs(o.y - q.y)) < gap)) continue;
      out.push(q);
      this.keep(q.x, q.y);
    }
    return out;
  }
}

// ---------------------------------------------------------------- Parts shared by the templates

const COSY: PropKind[] = ['plant', 'painting', 'lamp', 'wardrobe', 'bookshelf', 'shelf', 'crate', 'barrel'];
const inner = (r: Rect, m = 1): Rect => ({ x0: r.x0 + m, y0: r.y0 + m, x1: r.x1 - m, y1: r.y1 - m });

function cosy(R: Room, r: Rect, n: number): void {
  for (let k = 0; k < n; k++) {
    const p = R.pick(COSY);
    R.wall(r, p === 'painting' ? 'N' : 'NWE', p, p === 'wardrobe' || p === 'bookshelf' ? 2 : 1);
  }
}
function bedroom(R: Room, r: Rect | undefined, beds = 1): void {
  if (!r) return;
  for (let k = 0; k < beds; k++) R.bed(r);
  R.rug(inner(r), Math.min(3, r.x1 - r.x0 - 1), 2);
  R.wall(r, 'NWE', 'wardrobe', 2);
  R.wall(r, 'NWE', R.pick(['lamp', 'candles', 'plant'] as PropKind[]));
  if (R.chance(0.5)) R.wall(r, 'N', 'painting');
}
function store(R: Room, r: Rect | undefined, n = 7): void {
  if (!r) return;
  const big = R.chance(0.5);
  if (big) R.wall(r, 'NWE', 'crate', 2, 2);
  for (let k = 0; k < n; k++) R.wall(r, 'NWES', R.pick(['crate', 'barrel', 'sack', 'crate', 'shelf'] as PropKind[]));
}
function kitchen(R: Room, r: Rect | undefined, role?: NpcRole): void {
  if (!r) return;
  const stove = R.wall(r, 'N', 'stove', 2);
  R.wall(r, 'NWE', 'counter', 2);
  if (role) R.job(role, stove);
  R.walls(r, 'NWE', ['sack', 'barrel', 'shelf', R.chance(0.5) ? 'cauldron' : 'crate']);
}
/** Counter across the room two rows from the north wall, a gap at one end; shelves behind it. Returns the counter. */
function shopFront(R: Room, r: Rect, role?: NpcRole): void {
  const w = r.x1 - r.x0 + 1;
  const len = Math.max(2, Math.min(w - 2, 6));
  const x = r.x0 + (R.chance(0.5) ? Math.floor((w - len) / 2) : 0);
  const c = R.put('counter', x, r.y0 + 2, len, 1);
  if (role) R.job(role, c, 'N', Math.PI / 2);
  for (let k = 0; k < Math.ceil(w / 2); k++) R.wall({ ...r, y1: r.y0 }, 'N', R.chance(0.7) ? 'shop_shelf' : 'shelf', 2);
  const front = { ...r, y0: r.y0 + 4 };
  R.walls(front, 'WE', [['shop_shelf', 2], ['shop_shelf', 2], 'barrel', 'sack', 'crate']);
}
function rubble(R: Room, n: number): void {
  for (const t of R.spots(n, 2, false)) {
    R.use[t.y * R.w + t.x] &= ~2;
    R.put('rubble', t.x, t.y);
  }
}

// ---------------------------------------------------------------- Templates

interface Style {
  floor: FloorStyle[];
  wall: WallStyle[];
  light: number;
}
interface Template extends Style {
  make(R: Room): void;
}
const T = (floor: FloorStyle[], wall: WallStyle[], light: number, make: (R: Room) => void): Template => ({ floor, wall, light, make });

/** Homes and workplaces of the living. */
const ROLES: Record<NpcRole, Template> = {
  smith: T(['stone', 'dirt'], ['stone', 'brick'], 0.7, (R) => {
    R.layout(R.int(9, 10), 7, { west: 4 });
    const m = R.main;
    const f = R.wall(m, 'N', 'furnace', 2, 2);
    const a = R.mid({ ...m, y1: m.y1 - 2 }, 'anvil');
    R.job('smith', a, 'N', Math.PI / 2);
    R.job('smith', f);
    R.walls(m, 'NE', [['workbench', 2], ['weapon_rack', 2], 'armor_stand', 'barrel', 'weapon_rack', 'crate', 'crate']);
    R.wall(m, 'WS', 'sack');
    bedroom(R, R.west);
  }),
  medic: T(['tile', 'wood'], ['plaster', 'brick'], 0.9, (R) => {
    R.layout(R.int(9, 11), 6, { east: 4 });
    const m = R.main;
    for (let k = 0; k < 3; k++) R.wall({ ...m, x1: m.x0 + 5 }, 'NW', 'medical_bed', 1, 2);
    const c = R.wall(m, 'N', 'medicine_cabinet', 2);
    const d = R.mid(m, 'desk', 2, 1);
    R.job('medic', d, 'N', Math.PI / 2);
    R.job('medic', c);
    R.walls(m, 'NE', ['medicine_cabinet', 'plant', 'shelf', 'lamp']);
    if (R.chance(0.6)) R.wall(m, 'S', 'bench', 2);
    bedroom(R, R.east);
  }),
  innkeeper: T(['wood'], ['timber', 'stone'], 0.75, (R) => {
    R.layout(R.int(13, 15), 8, { n: 3, nh: 4, east: 4 });
    const m = R.main;
    const c = R.put('counter', m.x1 - 5, m.y0 + 2, 4, 1);
    R.job('innkeeper', c, 'N', Math.PI / 2);
    R.walls({ ...m, x0: m.x1 - 5 }, 'NE', ['keg', 'keg', 'keg', 'shelf']);
    R.wall({ ...m, x1: m.x0 + 5 }, 'NW', 'fireplace', 2);
    R.rug({ ...m, x1: m.x0 + 6 }, 4, 3);
    for (const [a, b] of [[0, 5], [5, 9], [8, 13]] as const) {
      const r = { x0: m.x0 + a, x1: Math.min(m.x1, m.x0 + b), y0: m.y0 + (b > 9 ? 4 : 1), y1: m.y1 - 1 };
      R.dining(r, 2);
    }
    R.walls(m, 'WES', ['plant', 'painting', 'barrel']);
    R.north.forEach((r) => {
      R.bed(r);
      if (r.x1 - r.x0 > 2 && R.chance(0.7)) R.bed(r);
      R.wall(r, 'NWE', R.pick(['lamp', 'candles', 'wardrobe'] as PropKind[]));
    });
    kitchen(R, R.east, 'cook');
  }),
  trader: T(['wood'], ['timber', 'plaster'], 0.8, (R) => {
    R.layout(R.int(8, 10), 7, { n: 2, nh: 4 });
    shopFront(R, R.main, 'trader');
    store(R, R.north[0], 6);
    bedroom(R, R.north[1]);
  }),
  carpenter: T(['wood', 'dirt'], ['timber'], 0.75, (R) => {
    R.layout(R.int(9, 11), 7, { west: 4 });
    const m = R.main;
    const s = R.mid({ ...m, y1: m.y1 - 2 }, 'saw_table', 2, 1);
    R.job('carpenter', s);
    R.job('carpenter', R.wall(m, 'N', 'workbench', 2));
    R.walls(m, 'NE', [['crate', 2, 2], 'shelf', ['shelf', 2], 'barrel', 'chair', 'chair', ['table', 2], 'crate']);
    bedroom(R, R.west);
  }),
  alchemist: T(['stone', 'wood'], ['stone', 'plaster'], 0.55, (R) => {
    R.layout(R.int(8, 9), 7, { east: 4 });
    const m = R.main;
    const c = R.mid({ ...m, y1: m.y1 - 2 }, 'cauldron');
    R.job('alchemist', R.wall(m, 'N', 'alchemy_table', 2));
    R.job('alchemist', c, 'N', Math.PI / 2);
    R.walls(m, 'NWE', [['bookshelf', 2], ['shelf', 2], 'plant', 'plant', 'barrel', 'candles', 'shelf', 'plant', 'candles']);
    bedroom(R, R.east);
  }),
  enchanter: T(['carpet', 'stone'], ['stone', 'plaster'], 0.5, (R) => {
    R.layout(9, 8, { n: 2, nh: 4 });
    const m = R.main;
    const x = Math.floor((m.x0 + m.x1) / 2) - 1;
    R.put('enchant_circle', x, m.y0 + 2, 3, 3);
    for (const [cx, cy] of [[x - 1, m.y0 + 2], [x + 3, m.y0 + 2], [x - 1, m.y0 + 4], [x + 3, m.y0 + 4]] as const) R.put('candles', cx, cy);
    const a = R.wall(m, 'N', 'altar', 2);
    R.job('enchanter', a);
    R.walls(m, 'WE', [['bookshelf', 2], ['bookshelf', 2], 'lamp', 'banner', 'plant']);
    R.job('enchanter', R.wall(R.north[0]!, 'N', 'desk', 2));
    R.walls(R.north[0]!, 'NWE', [['bookshelf', 2], 'shelf', 'candles']);
    bedroom(R, R.north[1]);
  }),
  summoner: T(['stone', 'dirt'], ['stone'], 0.35, (R) => {
    R.layout(9, 8, { west: 4 });
    const m = R.main;
    const x = Math.floor((m.x0 + m.x1) / 2) - 1;
    R.put('enchant_circle', x, m.y0 + 3, 3, 3);
    const a = R.put('altar', x, m.y0, 2, 2) ?? R.wall(m, 'N', 'altar', 2, 2);
    R.job('summoner', a);
    for (let k = 0; k < 5; k++) R.wall(m, 'NWE', 'candles');
    R.walls(m, 'NWE', ['banner', ['bookshelf', 2], 'barrel', 'banner', 'shelf']);
    bedroom(R, R.west);
  }),
  cook: T(['tile', 'wood'], ['plaster', 'timber'], 0.85, (R) => {
    R.layout(R.int(9, 11), 7, { n: 2, nh: 3 });
    const m = R.main;
    const s = R.wall(m, 'N', 'stove', 2);
    R.job('cook', s);
    R.job('cook', R.wall(m, 'N', 'counter', 2));
    R.wall(m, 'NWE', 'cauldron');
    R.dining({ ...m, y0: m.y0 + 2, x1: m.x0 + 4 }, 2);
    R.dining({ ...m, y0: m.y0 + 2, x0: m.x1 - 4 }, 2);
    R.walls(m, 'WE', ['barrel', 'sack', 'sack', 'plant']);
    store(R, R.north[0], 5);
    bedroom(R, R.north[1]);
  }),
  elder: T(['wood', 'carpet'], ['timber', 'stone'], 0.75, (R) => {
    R.layout(R.int(10, 11), 7, { n: 2, nh: 4 });
    const m = R.main;
    R.wall(m, 'N', 'fireplace', 2);
    R.rug(m, 5, 3);
    const t = R.mid(m, 'map_table', 2, 1);
    R.job('elder', t, 'N', Math.PI / 2);
    for (const s of [-1, 1]) if (t) R.put('chair', t.x + (s < 0 ? -1 : 2), t.y, 1, 1, s < 0 ? 3 : 1);
    R.walls(m, 'NWE', [['bookshelf', 2], ['bookshelf', 2], 'painting', 'plant', 'armor_stand', 'lamp', 'painting']);
    R.job('elder', R.wall(R.north[0]!, 'N', 'desk', 2));
    R.walls(R.north[0]!, 'NWE', [['bookshelf', 2], ['bookshelf', 2], 'candles']);
    bedroom(R, R.north[1]);
  }),
  instructor: T(['wood', 'stone'], ['timber', 'stone'], 0.8, (R) => {
    R.layout(R.int(12, 13), 9, { west: 4 });
    const m = R.main;
    R.rug(m, 6, 4);
    const d = R.rows({ x0: m.x0 + 2, x1: m.x1 - 2, y0: m.y0 + 2, y1: m.y0 + 2 }, 'training_dummy', 1, 1, 2, 0);
    if (d) R.job('instructor', R.props.find((p) => p.k === 'training_dummy'));
    R.walls(m, 'NWE', [['weapon_rack', 2], ['weapon_rack', 2], 'banner', 'banner', 'armor_stand', 'armor_stand', ['bench', 2], ['bench', 2]]);
    R.job('instructor', R.wall(m, 'E', 'blackboard', 2));
    bedroom(R, R.west);
  }),
  captain: T(['wood'], ['timber'], 0.7, (R) => {
    R.layout(R.int(7, 8), 6, { west: R.chance(0.5) ? 3 : 0 });
    const m = R.main;
    R.job('captain', R.wall(m, 'N', 'map_table', 2));
    R.wall(m, 'NE', 'ship_wheel');
    R.walls(m, 'NWE', ['net', 'barrel', 'net', 'crate', 'keg', 'painting']);
    R.west ? bedroom(R, R.west) : R.bed(m);
  }),
  explorer: T(['wood'], ['timber', 'canvas'], 0.7, (R) => {
    R.layout(R.int(8, 9), 6, { east: 4 });
    const m = R.main;
    const t = R.mid({ ...m, y1: m.y1 - 1 }, 'map_table', 2, 1);
    R.job('explorer', t, 'N', Math.PI / 2);
    R.job('scout', R.wall(m, 'N', 'desk', 2));
    R.walls(m, 'NWE', [['bookshelf', 2], 'crate', 'painting', 'net', 'barrel', 'painting', 'weapon_rack']);
    bedroom(R, R.east, 2);
  }),
  scout: T(['wood', 'dirt'], ['timber'], 0.7, (R) => {
    R.layout(R.int(8, 9), 6, { west: 4 });
    const m = R.main;
    R.job('scout', R.wall(m, 'N', 'map_table', 2));
    R.walls(m, 'NWE', ['weapon_rack', 'crate', 'painting', 'net', ['shelf', 2], 'barrel']);
    R.dining(m, 1);
    bedroom(R, R.west, 2);
  }),
  guard: T(['stone', 'wood'], ['stone', 'timber'], 0.7, (R) => {
    R.layout(R.int(9, 10), 6, { n: 2, nh: 4 });
    const m = R.main;
    R.job('guard', R.wall(m, 'N', 'desk', 2));
    R.walls(m, 'NWE', [['weapon_rack', 2], 'armor_stand', 'locker', ['weapon_rack', 2], 'banner', 'locker', 'barrel']);
    R.job('guard', R.dining(m, 2));
    for (const r of R.north) {
      R.bed(r);
      R.bed(r);
      R.wall(r, 'NWE', 'locker');
    }
  }),
  farmer: T(['wood', 'dirt'], ['timber'], 0.75, (R) => {
    R.layout(R.int(8, 10), 6, { n: 2, nh: 3 });
    const m = R.main;
    kitchen(R, { ...m, x1: m.x0 + 4 }, 'farmer');
    R.dining({ ...m, x0: m.x0 + 3 }, 2);
    R.walls(m, 'E', ['sack', 'sack', 'barrel', 'hay']);
    bedroom(R, R.north[0]);
    store(R, R.north[1], 5);
  }),
  hunter: T(['wood', 'dirt'], ['timber'], 0.65, (R) => {
    R.layout(R.int(7, 9), 6, { east: 4 });
    const m = R.main;
    R.wall(m, 'N', 'fireplace', 2);
    R.job('hunter', R.wall(m, 'NW', 'workbench', 2));
    R.rug(m, 3, 2);
    R.walls(m, 'NWE', [['weapon_rack', 2], 'net', 'painting', 'barrel', 'crate', 'net']);
    bedroom(R, R.east);
  }),
  engineer: T(['metal', 'stone'], ['brick', 'metal'], 0.8, (R) => {
    R.layout(R.int(9, 10), 7, { west: 4 });
    const m = R.main;
    R.job('engineer', R.wall(m, 'N', 'workbench', 2));
    const k = R.mid({ ...m, y1: m.y1 - 2 }, 'machine', 2, 2);
    R.job('engineer', k);
    R.walls(m, 'NWE', ['locker', 'console', ['shelf', 2], 'crate', 'barrel', 'locker', 'crate']);
    bedroom(R, R.west);
  }),
  radio: T(['metal', 'wood'], ['brick', 'metal'], 0.7, (R) => {
    R.layout(8, 6, { east: 3 });
    const m = R.main;
    R.job('radio', R.wall(m, 'N', 'console', 2));
    R.wall(m, 'N', 'console', 2);
    R.walls(m, 'NWE', [['desk', 2], 'locker', 'shelf', 'lamp', 'machine']);
    R.dining(m, 1);
    bedroom(R, R.east);
  }),
  quest: T(['wood', 'tile'], ['plaster', 'timber'], 0.8, (R) => {
    R.layout(R.int(9, 10), 6, { n: 2, nh: 4 });
    const m = R.main;
    R.wall(m, 'N', 'blackboard', 2);
    const d = R.mid({ ...m, y1: m.y0 + 3 }, 'desk', 2, 1);
    R.job('quest', d, 'N', Math.PI / 2);
    R.walls(m, 'WE', [['bench', 2], ['bench', 2], 'plant', 'lamp']);
    R.walls(m, 'N', [['shelf', 2], 'painting', 'banner']);
    const o = R.north[0]!;
    R.walls(o, 'NWE', [['desk', 2], ['bookshelf', 2], 'shelf', 'crate']);
    bedroom(R, R.north[1]);
  }),
};

/** Buildings nobody works in any more, and tents, cabins and barns. */
const EMPTY: Record<BuildingPurpose, Template> = {
  apartment: T(['wood', 'tile', 'carpet'], ['plaster', 'brick'], 0.4, (R) => {
    R.layout(R.int(9, 11), 6, { n: 3, nh: 4 });
    const m = R.main;
    kitchen(R, { ...m, x1: m.x0 + 3 });
    R.dining({ ...m, x0: m.x0 + 4 }, 2);
    R.walls(m, 'NE', ['fridge', ['bookshelf', 2], 'lamp', 'plant']);
    R.north.forEach((r, k) => (k < 2 ? bedroom(R, r) : store(R, r, 3)));
    rubble(R, 4);
  }),
  house: T(['wood'], ['timber', 'plaster', 'brick'], 0.4, (R) => {
    R.layout(R.int(7, 9), 6, R.chance(0.5) ? { n: 2, nh: 3 } : { east: 4 });
    const m = R.main;
    kitchen(R, { ...m, x1: m.x0 + 3 });
    R.dining(m, 2);
    cosy(R, m, 3);
    R.north.length ? (bedroom(R, R.north[0]), bedroom(R, R.north[1])) : bedroom(R, R.east, 2);
    rubble(R, 3);
  }),
  hospital: T(['tile'], ['plaster'], 0.35, (R) => {
    R.layout(15, 9, { n: 3, nh: 5, east: 5 });
    const m = R.main;
    R.put('counter', m.x0 + 5, m.y0 + 3, 5, 1);
    R.wall({ ...m, x1: m.x0 + 4 }, 'W', 'bench', 3);
    R.wall({ ...m, x0: m.x1 - 4 }, 'E', 'bench', 3);
    R.walls(m, 'NWE', [['medicine_cabinet', 2], ['desk', 2], 'plant', 'locker', 'locker', ['bench', 2]]);
    R.north.forEach((r) => {
      for (let k = 0; k < 3; k++) R.wall(r, 'NWE', 'medical_bed', 1, 2);
      R.walls(r, 'NWE', ['medicine_cabinet', 'lamp']);
    });
    R.walls(R.east!, 'NWE', [['medicine_cabinet', 2], ['medicine_cabinet', 2], 'fridge', ['desk', 2], 'shelf', 'console']);
    rubble(R, 8);
  }),
  clinic: T(['tile'], ['plaster'], 0.4, (R) => {
    R.layout(9, 6, { n: 2, nh: 4 });
    const m = R.main;
    R.put('counter', m.x0 + 2, m.y0 + 2, 4, 1);
    R.walls(m, 'NWE', [['medicine_cabinet', 2], ['bench', 2], 'plant', 'shelf']);
    for (const r of R.north) {
      R.wall(r, 'NWE', 'medical_bed', 1, 2);
      R.walls(r, 'NWE', ['medicine_cabinet', 'locker']);
    }
    rubble(R, 3);
  }),
  supermarket: T(['tile'], ['plaster', 'brick'], 0.35, (R) => {
    R.layout(17, 11, { east: 5 });
    const m = R.main;
    R.rows({ x0: m.x0 + 2, x1: m.x1 - 1, y0: m.y0 + 2, y1: m.y1 - 4 }, 'shop_shelf', 4, 1, 1, 1, { skip: 0.12 });
    R.put('counter', m.x0 + 2, m.y1 - 1, 2, 1);
    R.put('counter', m.x0 + 5, m.y1 - 1, 2, 1);
    for (let k = 0; k < 5; k++) R.wall(m, 'N', 'fridge', 2);
    R.wall(m, 'W', 'crate');
    store(R, R.east, 9);
    rubble(R, 7);
  }),
  shop: T(['wood', 'tile'], ['plaster', 'brick'], 0.4, (R) => {
    R.layout(R.int(8, 10), 7, { n: 2, nh: 3 });
    shopFront(R, R.main);
    store(R, R.north[0], 5);
    store(R, R.north[1], 3);
    rubble(R, 3);
  }),
  school: T(['wood', 'tile'], ['plaster', 'brick'], 0.4, (R) => {
    R.layout(11, 8, { n: 2, nh: 5 });
    const m = R.main;
    R.wall({ ...m, x0: m.x0 + 3, x1: m.x1 - 3 }, 'N', 'blackboard', 3);
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0 + 2, y1: m.y1 - 2 }, 'school_desk', 1, 1, 1, 1, { skip: 0.15, chair: 'S' });
    R.walls(m, 'WE', [['bookshelf', 2], ['bookshelf', 2]]);
    const a = R.north[0]!;
    R.rows({ x0: a.x0 + 1, x1: a.x1 - 1, y0: a.y0 + 1, y1: a.y1 - 1 }, 'school_desk', 1, 1, 1, 1, { chair: 'S' });
    R.walls(a, 'N', [['blackboard', 2]]);
    R.walls(R.north[1]!, 'NWE', [['desk', 2], ['bookshelf', 2], ['bookshelf', 2], 'locker', 'plant']);
    rubble(R, 5);
  }),
  police: T(['tile', 'stone'], ['brick', 'plaster'], 0.4, (R) => {
    R.layout(12, 8, { n: 3, nh: 3, east: 5 });
    const m = R.main;
    R.put('counter', m.x0 + 3, m.y0 + 5, 5, 1);
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0 + 1, y1: m.y0 + 3 }, 'desk', 2, 1, 2, 1, { chair: 'S' });
    R.walls(m, 'WE', ['locker', 'locker', ['bench', 2], 'plant']);
    for (const r of R.north) R.wall(r, 'N', 'cell', Math.min(3, r.x1 - r.x0 + 1), 1);
    R.walls(R.east!, 'NWE', [['weapon_rack', 2], ['weapon_rack', 2], 'locker', 'locker', 'locker', 'armor_stand', 'crate']);
    rubble(R, 5);
  }),
  factory: T(['metal', 'stone'], ['metal', 'brick'], 0.35, (R) => {
    R.layout(17, 11, { west: 5 });
    const m = R.main;
    R.rows({ x0: m.x0 + 2, x1: m.x1 - 2, y0: m.y0 + 2, y1: m.y1 - 3 }, 'machine', 3, 2, 2, 2, { skip: 0.08 });
    R.walls(m, 'NWE', [['console', 2], ['workbench', 2], ['workbench', 2], 'barrel', 'barrel', ['crate', 2, 2], 'barrel', 'locker']);
    R.walls(R.west!, 'NWE', [['desk', 2], 'locker', 'locker', ['shelf', 2], 'crate', 'crate', 'console']);
    rubble(R, 7);
  }),
  warehouse: T(['stone', 'dirt'], ['metal', 'timber', 'brick'], 0.35, (R) => {
    R.layout(R.int(12, 14), 9, { east: R.chance(0.6) ? 4 : 0 });
    const m = R.main;
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0 + 1, y1: m.y1 - 3 }, 'crate', 2, 2, 1, 1, { skip: 0.3 });
    store(R, m, 9);
    if (R.east) R.walls(R.east, 'NWE', [['desk', 2], 'locker', ['shelf', 2], 'sack', 'sack']);
    rubble(R, 4);
  }),
  workshop: T(['stone', 'dirt'], ['brick', 'timber'], 0.4, (R) => {
    R.layout(R.int(9, 11), 7, { east: R.chance(0.5) ? 4 : 0 });
    const m = R.main;
    R.mid({ ...m, y1: m.y1 - 2 }, R.chance(0.5) ? 'saw_table' : 'machine', 2, 1);
    R.walls(m, 'NWE', [['workbench', 2], ['workbench', 2], ['shelf', 2], 'barrel', 'anvil', 'crate', 'locker', 'crate']);
    store(R, R.east, 5);
    rubble(R, 4);
  }),
  mall: T(['tile'], ['plaster', 'metal'], 0.4, (R) => {
    R.layout(19, 9, { n: 4, nh: 5 });
    const m = R.main;
    R.mid(m, 'plant', 2, 2);
    R.rows({ x0: m.x0 + 2, x1: m.x1 - 2, y0: m.y0 + 2, y1: m.y0 + 2 }, 'bench', 2, 1, 3, 0);
    R.walls(m, 'WE', ['plant', 'plant', ['shop_shelf', 3], ['shop_shelf', 3]]);
    R.north.forEach((r) => {
      R.wall(r, 'N', 'shop_shelf', Math.min(3, r.x1 - r.x0 + 1));
      R.walls(r, 'WE', [['shop_shelf', 2], R.chance(0.5) ? 'wardrobe' : 'crate']);
      R.mid(r, 'counter', 2, 1);
    });
    rubble(R, 7);
  }),
  power_station: T(['metal'], ['metal', 'brick'], 0.35, (R) => {
    R.layout(12, 8, { west: 4 });
    const m = R.main;
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0 + 2, y1: m.y1 - 2 }, 'machine', 2, 2, 1, 2);
    R.walls(m, 'NE', [['console', 3], ['console', 2], 'locker', 'barrel']);
    R.walls(R.west!, 'NWE', [['console', 2], ['desk', 2], 'locker', 'shelf']);
    rubble(R, 4);
  }),
  water_plant: T(['tile', 'metal'], ['brick', 'metal'], 0.4, (R) => {
    R.layout(R.int(11, 13), 8, { east: 4 });
    const m = R.main;
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0 + 2, y1: m.y1 - 2 }, 'machine', 2, 2, 2, 2);
    R.walls(m, 'NWE', [['console', 2], 'barrel', 'barrel', 'barrel', 'barrel', 'locker']);
    R.walls(R.east!, 'NWE', [['desk', 2], 'locker', ['shelf', 2], 'barrel']);
    rubble(R, 3);
  }),
  farmhouse: T(['wood'], ['timber'], 0.45, (R) => {
    R.layout(R.int(8, 9), 6, { n: 2, nh: 3 });
    const m = R.main;
    kitchen(R, { ...m, x1: m.x0 + 3 });
    R.dining(m, 2);
    R.walls(m, 'NE', [['fireplace', 2], 'sack', 'barrel']);
    bedroom(R, R.north[0]);
    bedroom(R, R.north[1]);
    rubble(R, 2);
  }),
  barn: T(['dirt'], ['timber'], 0.45, (R) => {
    R.layout(R.int(9, 11), 8);
    const m = R.main;
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0, y1: m.y0 }, 'hay', 2, 1, 1, 0);
    R.walls(m, 'WE', [['trough', 3], ['hay', 2, 2], ['trough', 3], 'sack', 'sack', 'barrel', ['hay', 2, 2]]);
    R.wall(m, 'NWES', 'crate');
    for (const t of R.spots(2, 3, false)) R.rest.push(t);
  }),
  cabin: T(['wood'], ['timber'], 0.55, (R) => {
    R.layout(R.int(7, 8), 6, R.chance(0.4) ? { west: 3 } : {});
    const m = R.main;
    R.wall(m, 'N', 'fireplace', 2);
    R.rug(m, 3, 2);
    R.west ? bedroom(R, R.west) : R.bed(m);
    R.walls(m, 'NWE', [['table', 2], 'barrel', R.pick(['weapon_rack', 'bookshelf', 'net'] as PropKind[]), 'crate']);
    cosy(R, m, 2);
  }),
  lab: T(['tile', 'metal'], ['metal', 'plaster'], 0.55, (R) => {
    R.layout(15, 9, { n: 3, nh: 5, west: 4 });
    const m = R.main;
    R.rows({ x0: m.x0 + 2, x1: m.x1 - 2, y0: m.y0 + 2, y1: m.y1 - 3 }, 'alchemy_table', 3, 1, 2, 2);
    R.walls(m, 'NWE', [['console', 3], ['console', 3], ['medicine_cabinet', 2], 'locker', 'machine']);
    R.walls(R.north[0]!, 'NWE', [['console', 3], ['machine', 2, 2], 'locker']);
    for (let k = 0; k < 2; k++) R.wall(R.north[1]!, 'NWE', 'medical_bed', 1, 2);
    R.walls(R.north[1]!, 'NWE', ['medicine_cabinet', 'cell']);
    R.walls(R.north[2]!, 'NWE', [['desk', 2], ['bookshelf', 2], ['bookshelf', 2], 'console']);
    R.walls(R.west!, 'NWE', ['locker', 'locker', 'locker', ['bench', 2], 'fridge']);
    rubble(R, 4);
  }),
  community: T(['wood'], ['plaster', 'timber'], 0.45, (R) => {
    R.layout(11, 8, { n: 2, nh: 3 });
    const m = R.main;
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0 + 2, y1: m.y1 - 3 }, 'bench', 3, 1, 1, 1);
    R.walls(m, 'NWE', [['blackboard', 2], 'banner', 'banner', ['bookshelf', 2], 'plant']);
    store(R, R.north[0], 4);
    R.walls(R.north[1]!, 'NWE', [['desk', 2], 'shelf', 'locker']);
    rubble(R, 3);
  }),
  tent: T(['dirt', 'carpet'], ['canvas'], 0.5, (R) => {
    R.layout(R.int(5, 6), 4);
    const m = R.main;
    R.bed(m);
    R.rug(m, 2, 2);
    R.walls(m, 'NWE', [R.pick(['crate', 'sack'] as PropKind[]), R.pick(['candles', 'lamp', 'barrel'] as PropKind[])]);
    if (R.chance(0.5)) R.bed(m);
  }),
};

/** Loot chests a building offers (the last tile is for a note). */
const CHESTS: Partial<Record<BuildingPurpose, number>> = { hospital: 8, supermarket: 7, mall: 7, factory: 7, police: 5, warehouse: 6, lab: 6, school: 5, power_station: 5, water_plant: 6, workshop: 5, clinic: 4, apartment: 4 };

/** The room of a site building: deterministic for (site id, purpose, role, seed). */
export function generateSiteRoom(site: RoomSite, seed: number): SiteRoomPlan {
  const rng = rngOf(site.id, seed);
  const R = new Room(rng);
  const lived = !!site.role && site.purpose !== 'tent' && site.purpose !== 'barn';
  const tpl = lived ? ROLES[site.role!] : EMPTY[site.purpose];
  const floorStyle = R.pick(tpl.floor);
  const wallStyle = R.pick(tpl.wall);
  tpl.make(R);
  if (site.role && !lived) R.job(site.role, R.props.find((p) => p.solid));
  const chests = R.spots((CHESTS[site.purpose] ?? 2) + 1, 2);
  // Spare places for the others who live, shelter or work here.
  R.rest.push(...R.spots(10, 2, false));
  if (R.rest.length < 4) R.rest.push(...R.spots(4, 1, false));
  const plan: SiteRoomPlan = {
    w: R.w, h: R.h, terrain: R.t, floorStyle, wallStyle,
    light: Math.round(Math.min(1, tpl.light + (rng() - 0.5) * 0.12) * 100) / 100,
    exit: R.exit, props: R.props, work: R.work, rest: R.rest, beds: R.beds, seats: R.seats(), chests,
  };
  if (rng() < 0.5) mirror(plan);
  return plan;
}

function mirror(p: SiteRoomPlan): void {
  const { w, h } = p;
  for (let y = 0; y < h; y++) p.terrain.subarray(y * w, y * w + w).reverse();
  const m = (t: Tile): Tile => ({ x: w - 1 - t.x, y: t.y });
  p.exit = m(p.exit);
  p.rest = p.rest.map(m);
  p.chests = p.chests.map(m);
  for (const e of p.work) {
    e.at = m(e.at);
    e.face = Math.atan2(Math.sin(e.face), -Math.cos(e.face));
  }
  for (const q of [...p.beds, ...p.seats]) {
    q.at = m(q.at);
    q.x = w - q.x;
    q.a = Math.atan2(Math.sin(q.a), -Math.cos(q.a));
  }
  for (const q of p.props) {
    q.x = w - q.x - q.w;
    if (q.rot === 1 || q.rot === 3) q.rot = q.rot === 1 ? 3 : 1;
  }
}

const plans = new WeakMap<Atlas, Map<string, SiteRoomPlan>>();
/** The plan of site `id` of a world, made once (rooms.ts and npcAi.ts share it). */
export function sitePlan(atlas: Atlas, id: string, seed: number): SiteRoomPlan | null {
  let m = plans.get(atlas);
  if (!m) plans.set(atlas, (m = new Map()));
  let p = m.get(id);
  if (!p) {
    const site = atlas.sites?.find((s) => s.id === id);
    if (!site) return null;
    m.set(id, (p = generateSiteRoom(site, seed)));
  }
  return p;
}
