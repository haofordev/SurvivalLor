/**
 * The furnished inside of every site building (environment and interior rework, 2026-12-23; shared/interiors.ts, roomTypes.ts).
 * Pure and deterministic: the plan depends on the building's id, purpose, role and size and on the world seed, so nothing is saved
 * and the map generator can already place chests and notes on `plan.chests` tiles. The name and the position are never used.
 *
 * How a room is made: a template (one per NPC role, else one per purpose) lays out a main room with the exit in its south wall and
 * 0–4 side rooms, then furnishes each. Every solid prop goes through put(), which refuses a place that would cut any free floor tile
 * off from the exit; so all work / rest / chest tiles are reachable by construction. Half of the plans are mirrored at the end.
 * Without a role the building is abandoned: rubble, dim light, less order. Buildings with a `style` (races.ts ArchStyle, the cities of
 * 2026-12-23) are always lived in.
 *
 * Civic buildings (CIVIC: market, palace, temple ...) are furnished by purpose even when somebody with a role lives there; their first
 * work place belongs to the head of the house (the throne of a palace, the altar of a temple). KITS gives every architecture its floors,
 * walls, beds and ornaments: the same template looks different for every people.
 */
import { Terrain, ringWalls, type ArchStyle, type BuildingPurpose, type FloorStyle, type NpcRole, type PropKind, type RoomProp, type SiteBuilding, type WallStyle } from '../../shared/index';
import type { Atlas, Tile } from './atlasTypes';
import type { PlanSeat, SiteRoomPlan } from './roomTypes';

/** What the plan depends on (the map generator calls it before names exist). */
export type RoomSite = Pick<SiteBuilding, 'id' | 'purpose' | 'role' | 'w' | 'h' | 'look' | 'style'>;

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
const FLAT = new Set<PropKind>(['rug', 'enchant_circle', 'sigil', 'stage', 'pool']);
/** Walked through: small or hanging things. */
const SOFT = new Set<PropKind>(['chair', 'painting', 'banner', 'candles', 'net', 'chains', 'mirror', ...FLAT]);
/** Hang on a north or west wall (the ones drawn at full height). */
const HANG = new Set<PropKind>(['painting', 'banner', 'chains', 'mirror']);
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

  constructor(readonly rng: () => number, readonly kit: Kit, readonly ruin: boolean) {}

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
    k = this.kit.swap[k] ?? k;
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
    const hang = HANG.has(k);
    if (hang) sides = sides.replace(/[ES]/g, '') || 'N';
    for (const s of sides as Iterable<Side>) {
      const along = s === 'N' || s === 'S';
      const [w, h] = along ? [len, depth] : [depth, len];
      const x0 = s === 'E' ? r.x1 - w + 1 : r.x0;
      const y0 = s === 'S' ? r.y1 - h + 1 : r.y0;
      for (let k2 = 0; k2 <= (along ? r.x1 - r.x0 + 1 - w : r.y1 - r.y0 + 1 - h); k2++) {
        const x = along ? r.x0 + k2 : x0;
        const y = along ? y0 : r.y0 + k2;
        if (!this.can(k, x, y, w, h) || (hang && (along ? this.isFloor(x, y - 1) : this.isFloor(x - 1, y)))) continue;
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
  /** Somebody at a given tile (on a dais, a stage). */
  stand(role: NpcRole, x: number, y: number, face = Math.PI / 2): void {
    if (!this.free(x, y) || this.used(x, y)) return;
    this.keep(x, y);
    this.work.push({ role, at: { x, y }, face });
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

// ---------------------------------------------------------------- Peoples

/** What an architecture changes in every room. */
interface Kit {
  /** Homes and workshops. */
  floor: FloorStyle[];
  wall: WallStyle[];
  /** Civic halls (missing = floor). */
  hall?: FloorStyle[];
  light: number;
  /** Furniture of this people in place of the usual one: both solid, or neither. */
  swap: Partial<Record<PropKind, PropKind>>;
  /** Ornaments along the walls. */
  deco: PropKind[];
  /** What stands behind an altar, and in the middle of a hall ([kind, w, h]). */
  idol: PropKind;
  heart: [PropKind, number, number];
}
const HUMAN: Kit = { floor: [], wall: [], light: 0, swap: {}, deco: ['plant', 'banner', 'painting', 'lamp'], idol: 'statue', heart: ['map_table', 2, 1] };
const KITS: Record<Exclude<ArchStyle, 'human'>, Kit> = {
  treehouse: { floor: ['livingwood'], wall: ['livingwood'], light: 0.85, swap: { bed: 'pod_bed', bookshelf: 'scroll_shelf', fireplace: 'crystal_cluster', locker: 'wardrobe' }, deco: ['plant', 'plant', 'lamp', 'banner', 'scroll_shelf', 'mushrooms'], idol: 'statue', heart: ['basin', 2, 2] },
  dwarfhall: { floor: ['carved', 'stone'], wall: ['carved'], hall: ['carved'], light: 0.65, swap: { lamp: 'brazier', plant: 'keg' }, deco: ['brazier', 'keg', 'statue', 'banner', 'weapon_rack', 'gold_pile'], idol: 'statue', heart: ['brazier', 1, 1] },
  burrow: { floor: ['earth'], wall: ['earth'], light: 0.55, swap: { bed: 'pod_bed', plant: 'mushrooms', wardrobe: 'crate', painting: 'chains', machine: 'gear_machine' }, deco: ['mushrooms', 'crate', 'gear_machine', 'sack', 'barrel', 'mushrooms', 'gold_pile'], idol: 'gear_machine', heart: ['gear_machine', 2, 1] },
  crystal: { floor: ['crystal'], wall: ['crystal'], light: 0.8, swap: { bed: 'pod_bed', lamp: 'crystal_cluster', fireplace: 'crystal_cluster', barrel: 'vat', painting: 'mirror' }, deco: ['crystal_cluster', 'crystal_cluster', 'vat', 'mushrooms', 'mirror'], idol: 'crystal_cluster', heart: ['pool', 2, 2] },
  dragonstone: { floor: ['carved', 'stone'], wall: ['carved'], hall: ['carved'], light: 0.65, swap: { lamp: 'brazier', plant: 'brazier' }, deco: ['brazier', 'gold_pile', 'armor_stand', 'weapon_rack', 'banner', 'statue'], idol: 'statue', heart: ['gold_pile', 1, 1] },
  crypt: { floor: ['bone', 'stone'], wall: ['bone'], hall: ['bone'], light: 0.45, swap: { bed: 'coffin', plant: 'bone_pile', lamp: 'brazier', bookshelf: 'scroll_shelf', painting: 'chains' }, deco: ['bone_pile', 'candles', 'scroll_shelf', 'banner', 'candles', 'bone_pile'], idol: 'sarcophagus', heart: ['sigil', 2, 2] },
  gothic: { floor: ['carpet', 'wood'], wall: ['gothic'], hall: ['marble', 'carpet'], light: 0.5, swap: { bed: 'coffin' }, deco: ['candles', 'painting', 'mirror', 'bookshelf', 'banner', 'armor_stand', 'candles'], idol: 'statue', heart: ['organ', 2, 1] },
  infernal: { floor: ['carved', 'carpet'], wall: ['gothic'], hall: ['carved'], light: 0.5, swap: { lamp: 'brazier', plant: 'brazier' }, deco: ['brazier', 'mirror', 'chains', 'banner', 'scroll_shelf', 'candles'], idol: 'statue', heart: ['sigil', 2, 2] },
  serpent: { floor: ['carved', 'tile'], wall: ['carved'], hall: ['carved'], light: 0.65, swap: { bed: 'pod_bed', bookshelf: 'scroll_shelf', lamp: 'brazier', fireplace: 'brazier' }, deco: ['snake_idol', 'brazier', 'vat', 'plant', 'banner', 'scroll_shelf'], idol: 'snake_idol', heart: ['pool', 2, 2] },
  coral: { floor: ['coral'], wall: ['coral'], light: 0.8, swap: { bed: 'pod_bed', plant: 'coral_growth', lamp: 'pearl_shell', fireplace: 'coral_growth', bookshelf: 'scroll_shelf', painting: 'mirror' }, deco: ['coral_growth', 'pearl_shell', 'coral_growth', 'net', 'statue', 'banner'], idol: 'pearl_shell', heart: ['pool', 2, 2] },
  divine: { floor: ['marble'], wall: ['marble'], light: 0.95, swap: { bookshelf: 'scroll_shelf' }, deco: ['column', 'star_globe', 'scales', 'plant', 'banner', 'candles'], idol: 'statue', heart: ['star_globe', 1, 1] },
};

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
/** Ornaments of the people. */
function deco(R: Room, r: Rect | undefined, n: number): void {
  if (r) for (let k = 0; k < n; k++) R.wall(r, 'NWE', R.pick(R.kit.deco));
}
/** Pairs of pillars along a hall, leaving the middle and the walls free. */
function pillars(R: Room, r: Rect, inset: number, step: number): void {
  for (let y = r.y0 + 2; y <= r.y1 - 2; y += step) for (const x of [r.x0 + inset, r.x1 - inset]) R.put('column', x, y);
}
/** A long table with chairs on both sides. */
function feast(R: Room, r: Rect, w = 3): RoomProp | null {
  const t = R.mid(r, 'long_table', w, 1);
  if (t) for (let x = t.x; x < t.x + w; x++) (R.put('chair', x, t.y - 1, 1, 1, 0), R.put('chair', x, t.y + 1, 1, 1, 2));
  return t;
}
/** Shelf, seller, counter: one stall of a market hall, w tiles wide; `north` = the customers come from the north. */
function stall(R: Room, role: NpcRole, x: number, y: number, w: number, north = false): void {
  if (!R.put('counter', x, north ? y : y + 2, w, 1, north ? 2 : 0)) return;
  R.stand(role, x + (w >> 1), y + 1, north ? -Math.PI / 2 : Math.PI / 2);
  R.put(R.pick(['shop_shelf', 'shop_shelf', 'shelf', 'crate'] as PropKind[]), x, north ? y + 2 : y, w, 1, 0);
}
function rubble(R: Room, n: number): void {
  if (!R.ruin) return;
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

/** Civic halls: always in use, furnished by purpose first. */
type Civic = 'market' | 'guild' | 'palace' | 'townhall' | 'barracks' | 'training' | 'storage' | 'inn' | 'temple' | 'library' | 'arena' | 'theatre' | 'alchemist' | 'forge_hall';
const CIVIC: Record<Civic, Template> = {
  market: T(['stone', 'tile'], ['timber', 'brick'], 0.85, (R) => {
    R.layout(17, 12, { east: 4 });
    const m = R.main;
    const sellers: NpcRole[] = ['trader', 'farmer', 'cook', 'trader', 'alchemist', 'trader', 'smith', 'carpenter'];
    for (let k = 0; k < 4; k++) stall(R, sellers[k]!, m.x0 + 1 + k * 4, m.y0, 3);
    for (const [k, x] of [[4, 1], [5, 5], [6, 10], [7, 14]] as const) stall(R, sellers[k]!, m.x0 + x, m.y0 + 6, k === 7 ? 2 : 3, true);
    for (const x of [m.x0 + 1, m.x0 + 5, m.x1 - 5, m.x1 - 1]) R.put(R.pick(['sack', 'barrel', 'crate'] as PropKind[]), x, m.y1);
    R.walls(m, 'WE', ['sack', 'barrel', 'crate']);
    deco(R, m, 5);
    store(R, R.east, 9);
  }),
  guild: T(['wood'], ['timber', 'stone'], 0.75, (R) => {
    R.layout(R.int(13, 14), 9, { n: 2, nh: 4, west: 4 });
    const m = R.main;
    R.job('quest', R.wall(m, 'N', 'blackboard', 3));
    R.job('quest', R.put('counter', m.x1 - 4, m.y0 + 2, 3, 1), 'N', Math.PI / 2);
    feast(R, { ...m, x1: m.x0 + 6, y0: m.y0 + 3 });
    R.job('explorer', R.mid({ ...m, x0: m.x1 - 5, y0: m.y0 + 4 }, 'map_table', 2, 1));
    R.walls(m, 'NWE', [['weapon_rack', 2], 'armor_stand', 'banner', 'banner']);
    deco(R, m, 4);
    const o = R.north[0]!;
    R.job('trader', R.wall(o, 'N', 'desk', 2));
    R.walls(o, 'NWE', [['bookshelf', 2], 'gold_pile', 'scales', ['bookshelf', 2]]);
    store(R, R.north[1], 5);
    bedroom(R, R.west, 2);
  }),
  palace: T(['carpet', 'tile'], ['stone', 'brick'], 0.8, (R) => {
    R.layout(15, 13, { n: 2, nh: 5, west: 5, east: 5 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    R.put('stage', cx - 2, m.y0, 5, 3);
    R.put('rug', cx - 1, m.y0 + 3, 3, m.y1 - m.y0 - 3);
    R.put('throne', cx, m.y0);
    R.stand('elder', cx, m.y0 + 1);
    for (const s of [-1, 1]) {
      R.put(R.kit.idol, cx + s * 2, m.y0);
      R.put('brazier', cx + s * 3, m.y0 + 3);
      R.put('column', cx + s * 4, m.y0 + 2);
    }
    for (const y of [4, 8]) for (const s of [-1, 1]) R.stand('guard', cx + s * 2, m.y0 + y, s < 0 ? 0 : Math.PI);
    pillars(R, { ...m, y0: m.y0 + 3 }, 3, 3);
    R.walls(m, 'N', ['banner', 'banner']);
    deco(R, m, 8);
    // the royal chamber, the treasury, the council, the scribes
    bedroom(R, R.north[0]);
    R.walls(R.north[0]!, 'NWE', ['mirror', 'candles']);
    R.walls(R.north[1]!, 'NWE', ['gold_pile', 'gold_pile', 'gold_pile', 'armor_stand', ['crate', 2], 'gold_pile', ['weapon_rack', 2]]);
    const e = R.east!;
    R.job('quest', feast(R, { ...e, y1: e.y0 + 5 }), 'E');
    R.walls(e, 'NE', ['banner', 'candles', ['bookshelf', 2]]);
    const w = R.west!;
    R.job('explorer', R.wall(w, 'NW', 'map_table', 2));
    R.job('enchanter', R.wall(w, 'NW', 'desk', 2));
    R.walls(w, 'NWE', [['bookshelf', 2], ['bookshelf', 2], 'star_globe', 'candles']);
  }),
  townhall: T(['wood', 'tile'], ['plaster', 'brick'], 0.85, (R) => {
    R.layout(13, 9, { n: 2, nh: 4, east: 4 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    R.put('desk', cx - 1, m.y0 + 2, 3, 1);
    R.stand('elder', cx, m.y0 + 1);
    R.put('scales', cx - 3, m.y0 + 2);
    R.put('banner', cx, m.y0);
    R.put('rug', cx - 1, m.y0 + 3, 3, 4);
    for (const [x0, x1] of [[m.x0 + 1, cx - 2], [cx + 2, m.x1 - 1]] as const) R.rows({ x0, x1, y0: m.y0 + 4, y1: m.y1 - 1 }, 'bench', 3, 1, 1, 1);
    R.walls(m, 'NWE', [['blackboard', 2], 'banner', 'banner', ['bookshelf', 2]]);
    deco(R, m, 3);
    for (const [o, role] of [[R.north[0]!, 'quest'], [R.north[1]!, 'trader']] as [Rect, NpcRole][]) {
      R.job(role, R.wall(o, 'N', 'desk', 2));
      R.walls(o, 'NWE', [['bookshelf', 2], 'shelf', 'lamp', 'crate']);
    }
    R.job('scout', R.wall(R.east!, 'N', 'map_table', 2));
    R.walls(R.east!, 'NWE', [['bookshelf', 2], ['bookshelf', 2], ['bench', 2]]);
    for (const x of [m.x0, m.x1]) R.stand('guard', x, m.y1 - 1, x === m.x0 ? 0 : Math.PI);
  }),
  barracks: T(['stone', 'wood'], ['stone', 'timber'], 0.7, (R) => {
    R.layout(R.int(14, 15), 8, { n: 3, nh: 5, east: 4 });
    const m = R.main;
    R.job('guard', R.wall(m, 'N', 'map_table', 2));
    feast(R, { ...m, x1: m.x0 + 6, y0: m.y0 + 2 });
    feast(R, { ...m, x0: m.x1 - 6, y0: m.y0 + 2 });
    R.walls(m, 'NWE', [['weapon_rack', 2], 'keg', 'banner', 'armor_stand', 'barrel', 'banner']);
    R.job('guard', R.wall(m, 'W', 'weapon_rack', 2));
    for (const r of R.north) {
      for (let k = 0; k < 4; k++) R.bed(r);
      R.walls(r, 'NWES', ['locker', 'locker']);
    }
    const a = R.east!;
    R.walls(a, 'NWE', [['weapon_rack', 2], ['weapon_rack', 2], 'armor_stand', 'armor_stand', 'crate']);
    R.job('smith', R.wall(a, 'NWES', 'workbench', 2));
    deco(R, m, 2);
  }),
  training: T(['wood', 'dirt'], ['timber', 'stone'], 0.85, (R) => {
    R.layout(15, 11, { west: 4 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    R.put('rug', cx - 2, m.y0 + 4, 5, 4);
    R.stand('instructor', cx, m.y0 + 5);
    R.rows({ x0: m.x0 + 2, x1: m.x1 - 2, y0: m.y0 + 2, y1: m.y0 + 2 }, 'training_dummy', 1, 1, 2, 0);
    const d = R.props.filter((p) => p.k === 'training_dummy');
    R.job('instructor', d[0]);
    R.job('guard', d.at(-1));
    R.job('hunter', d[d.length >> 1]);
    R.walls(m, 'NWE', [['weapon_rack', 3], ['weapon_rack', 2], 'armor_stand', ['bench', 3], ['bench', 3], ['bench', 2], 'banner', 'banner', ['blackboard', 2]]);
    deco(R, m, 4);
    bedroom(R, { ...R.west!, y1: R.west!.y0 + 4 }, 2);
    R.walls(R.west!, 'WES', ['locker', 'locker', ['bench', 2]]);
  }),
  storage: T(['stone', 'dirt'], ['timber', 'brick'], 0.6, (R) => {
    R.layout(R.int(13, 15), 10, { east: 4 });
    const m = R.main;
    R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: m.y0 + 1, y1: m.y1 - 4 }, 'crate', 2, 2, 1, 1, { skip: 0.15 });
    for (let k = 0; k < 12; k++) R.wall(m, 'NWE', R.pick(['barrel', 'sack', 'crate', 'barrel', 'shelf'] as PropKind[]));
    R.job('trader', R.mid({ ...m, y0: m.y1 - 3, y1: m.y1 - 1, x1: m.x0 + 5 }, 'scales'));
    R.job('trader', R.wall(R.east!, 'N', 'desk', 2));
    R.job('farmer', R.props.find((p) => p.k === 'crate'));
    R.job('carpenter', R.wall(m, 'E', 'workbench', 2));
    R.walls(R.east!, 'NWE', [['shelf', 2], ['shelf', 2]]);
    R.bed(R.east!);
    deco(R, m, 2);
  }),
  inn: T(['wood'], ['timber', 'stone'], 0.8, (R) => {
    R.layout(R.int(16, 17), 10, { n: 4, nh: 4, east: 4 });
    const m = R.main;
    R.job('innkeeper', R.put('bar', m.x1 - 5, m.y0 + 2, 5, 1), 'N', Math.PI / 2);
    R.walls({ ...m, x0: m.x1 - 5, y1: m.y0 }, 'N', ['keg', 'keg', ['shelf', 2], 'keg']);
    R.wall({ ...m, x1: m.x0 + 5 }, 'NW', 'fireplace', 2);
    // a corner for music
    R.put('stage', m.x0, m.y1 - 2, 3, 3);
    R.stand('trader', m.x0 + 1, m.y1 - 1, 0);
    feast(R, { x0: m.x0 + 4, x1: m.x0 + 8, y0: m.y0 + 2, y1: m.y0 + 5 });
    for (const [x, y] of [[1, 3], [10, 5], [4, 7], [12, 7]] as const) R.dining({ x0: m.x0 + x, x1: m.x0 + x + 3, y0: m.y0 + y, y1: Math.min(m.y1, m.y0 + y + 2) }, 2);
    deco(R, m, 5);
    R.north.forEach((r) => {
      R.bed(r);
      if (r.x1 - r.x0 > 1) R.bed(r);
      R.wall(r, 'NWE', R.pick(['lamp', 'candles', 'shelf'] as PropKind[]));
      if (R.chance(0.6)) R.wall(r, 'NW', 'painting');
    });
    kitchen(R, R.east, 'cook');
  }),
  temple: T(['tile', 'stone'], ['stone', 'plaster'], 0.7, (R) => {
    R.layout(13, 13, { n: 2, nh: 4 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    R.put('stage', cx - 2, m.y0, 5, 4);
    R.put('rug', cx - 1, m.y0 + 4, 3, m.y1 - m.y0 - 4);
    const idol = R.put(R.kit.idol, cx, m.y0) ?? R.put('statue', cx, m.y0);
    const y = m.y0 + (idol ? 2 : 1);
    R.put('altar', cx - 1, y, 3, 1);
    R.stand('elder', cx, y + 1, -Math.PI / 2);
    for (const s of [-1, 1]) {
      R.put('brazier', cx + s * 3, m.y0 + 1);
      R.put('candles', cx + s * 2, m.y0 + 1);
    }
    R.job('medic', R.put('basin', m.x0, m.y0 + 4, 2, 2), 'E');
    R.job('enchanter', R.wall({ ...m, x0: cx + 3, y1: m.y0 + 4 }, 'NE', 'scroll_shelf', 2));
    pillars(R, m, 3, 3);
    for (const [x0, x1] of [[m.x0, m.x0 + 2], [m.x1 - 2, m.x1]] as const) R.rows({ x0, x1, y0: m.y0 + 7, y1: m.y1 - 1 }, 'bench', 2, 1, 1, 1);
    deco(R, { ...m, y1: m.y0 + 7 }, 4);
    bedroom(R, R.north[0], 2);
    const o = R.north[1]!;
    R.job('summoner', R.wall(o, 'N', 'desk', 2));
    R.walls(o, 'NWE', [['scroll_shelf', 2], 'candles', 'shelf', 'crate']);
  }),
  library: T(['wood', 'carpet'], ['timber', 'stone'], 0.75, (R) => {
    R.layout(15, 11, { n: 2, nh: 4, west: 4 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    for (const x of [m.x0 + 1, cx + 2]) for (let y = m.y0 + 2; y <= m.y1 - 5; y += 2) R.put(R.chance(0.5) ? 'bookshelf' : 'scroll_shelf', x, y, 5, 1);
    for (let k = 0; k < 5; k++) R.wall(m, 'NWE', R.chance(0.6) ? 'bookshelf' : 'scroll_shelf', 2);
    R.job('elder', R.put('desk', cx - 1, m.y1 - 3, 3, 1), 'N', Math.PI / 2);
    R.put('star_globe', cx, m.y0 + 1);
    for (const x of [m.x0 + 1, m.x1 - 3]) R.dining({ x0: x, x1: x + 2, y0: m.y1 - 3, y1: m.y1 }, 2);
    deco(R, m, 3);
    const s = R.north[0]!;
    R.job('enchanter', R.wall(s, 'N', 'desk', 2));
    R.walls(s, 'NWE', [['scroll_shelf', 2], 'candles', 'star_globe', ['scroll_shelf', 2]]);
    R.job('explorer', R.mid(R.north[1]!, 'map_table', 2, 1));
    R.walls(R.north[1]!, 'NWE', [['bookshelf', 2], ['bookshelf', 2], 'lamp']);
    bedroom(R, R.west, 2);
  }),
  arena: T(['dirt'], ['stone', 'brick'], 0.85, (R) => {
    R.layout(19, 14, { west: 4, east: 4 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    // the ring: pillars at the corners, seats around it
    const [x0, x1, y0, y1] = [cx - 4, cx + 4, m.y0 + 4, m.y1 - 3];
    for (const x of [x0, x1]) for (const y of [y0, y1]) R.put('column', x, y);
    R.put('rug', cx - 2, y0 + 2, 5, 3);
    R.stand('instructor', cx - 2, y0 + 3, 0);
    R.stand('guard', cx + 2, y0 + 3, Math.PI);
    R.put('throne', cx, m.y0);
    for (const y of [m.y0, m.y0 + 2]) R.rows({ x0: m.x0 + 1, x1: m.x1 - 1, y0: y, y1: y }, 'bench', 3, 1, 1, 0);
    for (const x of [m.x0 + 1, m.x1 - 1]) for (let y = m.y0 + 5; y < m.y1 - 1; y += 4) R.put('bench', x, y, 1, 3, 1);
    R.walls(m, 'N', ['banner', 'banner', 'banner', 'banner']);
    for (const s of [-1, 1]) (R.put('brazier', cx + s * 5, m.y0 + 3), R.put('brazier', cx + s * 5, m.y1 - 2));
    R.walls(m, 'WE', [['weapon_rack', 2], ['weapon_rack', 2]]);
    const w = R.west!;
    for (let k = 0; k < 2; k++) R.wall(w, 'NW', 'medical_bed', 1, 2);
    R.job('medic', R.wall(w, 'NWES', 'medicine_cabinet', 1));
    R.walls(w, 'NWES', [['bench', 2], ['bench', 2], 'locker']);
    const e = R.east!;
    R.wall(e, 'N', 'cell', 3, 1);
    R.job('smith', R.wall(e, 'E', 'workbench', 2));
    R.walls(e, 'NWES', [['weapon_rack', 2], 'armor_stand', 'armor_stand', 'training_dummy']);
    deco(R, m, 3);
  }),
  theatre: T(['carpet', 'wood'], ['plaster', 'timber'], 0.65, (R) => {
    R.layout(15, 12, { n: 2, nh: 4 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    R.put('stage', cx - 4, m.y0, 9, 4);
    R.put('organ', cx, m.y0, 2, 1) ?? R.put('organ', cx - 1, m.y0, 2, 1);
    for (const s of [-4, 4]) (R.put('banner', cx + s, m.y0), R.put('column', cx + s, m.y0 + 3));
    R.stand('innkeeper', cx, m.y0 + 2);
    R.stand('trader', cx + 2, m.y0 + 2);
    R.stand('explorer', cx - 2, m.y0 + 2);
    for (const [x0, x1] of [[m.x0 + 1, cx - 2], [cx + 2, m.x1 - 1]] as const) R.rows({ x0, x1, y0: m.y0 + 5, y1: m.y1 - 1 }, 'bench', 4, 1, 1, 1);
    R.put('rug', cx - 1, m.y0 + 5, 3, m.y1 - m.y0 - 5);
    deco(R, { ...m, y0: m.y0 + 4 }, 6);
    for (const r of R.north) {
      R.walls(r, 'NWE', [['wardrobe', 2], 'mirror', 'mirror', ['desk', 2], 'candles', 'crate']);
      R.bed(r);
    }
  }),
  alchemist: T(['stone', 'wood'], ['stone', 'plaster'], 0.6, (R) => {
    R.layout(R.int(11, 12), 9, { n: 2, nh: 4 });
    const m = R.main;
    R.job('alchemist', R.wall({ ...m, x1: m.x0 + 5 }, 'NW', 'alchemy_table', 2));
    R.job('alchemist', R.mid({ ...m, x1: m.x0 + 6, y1: m.y1 - 2 }, 'cauldron'), 'N', Math.PI / 2);
    R.job('trader', R.put('counter', m.x1 - 3, m.y0 + 4, 3, 1), 'N', Math.PI / 2);
    R.walls({ ...m, x0: m.x1 - 4, y1: m.y0 + 2 }, 'NE', [['shop_shelf', 2], ['shelf', 2]]);
    R.job('alchemist', R.wall(m, 'W', 'alchemy_table', 2));
    R.walls(m, 'NWE', ['vat', 'vat', 'mushrooms', ['shelf', 2], 'mushrooms', 'candles', 'barrel']);
    deco(R, m, 3);
    R.walls(R.north[0]!, 'NWE', ['vat', ['bookshelf', 2], 'mushrooms', 'sack', 'shelf', 'crate']);
    bedroom(R, R.north[1]);
  }),
  forge_hall: T(['stone'], ['stone', 'brick'], 0.6, (R) => {
    R.layout(R.int(15, 16), 11, { west: 4, east: 4 });
    const m = R.main;
    const cx = (m.x0 + m.x1) >> 1;
    for (const x of [m.x0 + 2, cx, m.x1 - 3]) R.job('smith', R.put('furnace', x, m.y0, 2, 2));
    for (const s of [-3, 3]) R.put('column', cx + s, m.y0 + 2);
    for (const x of [m.x0 + 3, cx, m.x1 - 3]) {
      R.job('smith', R.put('anvil', x, m.y0 + 5), 'N', Math.PI / 2);
      R.put('vat', x - 1, m.y0 + 6);
    }
    R.job('engineer', R.wall(m, 'W', 'gear_machine', 2));
    R.job('engineer', R.wall(m, 'E', 'workbench', 2));
    R.walls(m, 'WE', [['weapon_rack', 2], ['weapon_rack', 2], 'armor_stand', 'crate', 'barrel']);
    deco(R, m, 2);
    store(R, R.west, 8);
    bedroom(R, R.east, 2);
  }),
};

/** Buildings nobody works in any more, and tents, cabins and barns. */
const EMPTY: Record<Exclude<BuildingPurpose, Civic>, Template> = {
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
const CHESTS: Partial<Record<BuildingPurpose, number>> = { hospital: 8, supermarket: 7, mall: 7, factory: 7, police: 5, warehouse: 6, lab: 6, school: 5, power_station: 5, water_plant: 6, workshop: 5, clinic: 4, apartment: 4, storage: 4, market: 3, palace: 4 };

/** The room of a site building: deterministic for (site id, purpose, role, seed). */
export function generateSiteRoom(site: RoomSite, seed: number): SiteRoomPlan {
  const rng = rngOf(site.id, seed);
  const kit = !site.style || site.style === 'human' ? HUMAN : KITS[site.style];
  const R = new Room(rng, kit, !site.style);
  const civic = CIVIC[site.purpose as Civic] as Template | undefined;
  const lived = !!site.role && !civic && site.purpose !== 'tent' && site.purpose !== 'barn';
  const tpl = civic ?? (lived ? ROLES[site.role!] : EMPTY[site.purpose as Exclude<BuildingPurpose, Civic>]);
  const floorStyle = R.pick(kit === HUMAN ? tpl.floor : (civic && kit.hall) || kit.floor);
  const wallStyle = R.pick(kit === HUMAN ? tpl.wall : kit.wall);
  tpl.make(R);
  if (kit !== HUMAN && !civic) {
    deco(R, R.main, 3);
    // the heart of the house, where there is room for it
    if (R.main.x1 - R.main.x0 > 7) R.mid({ ...R.main, y0: R.main.y0 + 2, y1: R.main.y1 - 1 }, ...kit.heart);
  }
  const light = kit !== HUMAN ? kit.light : site.style ? Math.max(0.7, tpl.light) : tpl.light;
  if (site.role && !lived && !civic) R.job(site.role, R.props.find((p) => p.solid));
  const chests = R.spots((CHESTS[site.purpose] ?? 2) + 1, 2);
  // Spare places for the others who live, shelter or work here.
  R.rest.push(...R.spots(10, 2, false));
  if (R.rest.length < 4) R.rest.push(...R.spots(4, 1, false));
  const plan: SiteRoomPlan = {
    w: R.w, h: R.h, terrain: R.t, floorStyle, wallStyle,
    light: Math.round(Math.min(1, light + (rng() - 0.5) * 0.12) * 100) / 100,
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
