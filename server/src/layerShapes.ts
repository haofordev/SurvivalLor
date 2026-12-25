/**
 * The shapes of the twelve layer regions (races rework, 2026-12-23; used by mapgenLayers.ts). Each region has its own way of building
 * its ground, not one recipe in other colours. A shape paints an Area (local coordinates, 0 .. W-1 × 0 .. H-1) and drops anchors: the
 * discs where mapgenLayers puts cities, waystones, bosses, lairs, landmarks, links and shrines. Anchors are flattened after painting and
 * every walkable part is joined to the main one afterwards (Area.join), so a shape need not care about reachability.
 *
 * Towns, waystone and arrivals sit in the west (easy) part, the boss in the east. Nothing walkable is painted in the outer MARGIN.
 */
import { Terrain, type FallenGodId, type GodId, type LairTheme, type LayerRegion, type LayerZoneId } from '../../shared/index';
import { fbm, mulberry32, valueNoise, walkableTerrain } from './mapgen';

export const MARGIN = 4;
const TAU = Math.PI * 2;

export interface P {
  x: number;
  y: number;
}
export type AnchorKind = 'capital' | 'village' | 'way' | 'boss' | 'arrive' | 'far' | 'lair' | 'mark' | 'shrine' | 'trial' | 'altar' | 'seal';
export interface Anchor extends P {
  kind: AnchorKind;
  r: number;
  theme?: LairTheme;
  god?: GodId;
  fallen?: FallenGodId;
}
interface PickOpts {
  /** Fractions of the region. */
  x0?: number;
  x1?: number;
  y0?: number;
  y1?: number;
  gap?: number;
  /** Only where the middle is walkable already. */
  on?: boolean;
  score?: (x: number, y: number) => number;
}
type Paint = Terrain | ((cur: Terrain, x: number, y: number) => Terrain);

/** Walkable without harm: what connectivity is measured on (lava burns, so it never counts as a way). */
export function safeGround(t: number): boolean {
  return t !== Terrain.Lava && t !== Terrain.ZoneGate && walkableTerrain(t as Terrain);
}

export class Area {
  readonly X: number;
  readonly Y: number;
  readonly W: number;
  readonly H: number;
  readonly rng: () => number;
  readonly zone: LayerZoneId;
  anchors: Anchor[] = [];
  /** What fills the region, what a flattened place gets, what a joining corridor makes of a blocking tile. */
  solid: Terrain = Terrain.Mountain;
  ground: Terrain = Terrain.CaveFloor;
  carve: (cur: Terrain) => Terrain = () => this.ground;
  /** Walkable pockets below this size are filled unless they hold an anchor. */
  pocket = 40;

  constructor(
    readonly ter: Uint8Array,
    readonly gw: number,
    readonly reg: LayerRegion,
    readonly seed: number,
  ) {
    this.X = reg.x;
    this.Y = reg.y;
    this.W = reg.w;
    this.H = reg.h;
    this.zone = reg.zone as LayerZoneId;
    this.rng = mulberry32(seed);
  }

  inside(x: number, y: number, m = MARGIN): boolean {
    return x >= m && y >= m && x < this.W - m && y < this.H - m;
  }

  get(x: number, y: number): Terrain {
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return this.solid;
    return this.ter[(y + this.Y) * this.gw + x + this.X] as Terrain;
  }

  set(x: number, y: number, p: Paint): void {
    if (!this.inside(x, y)) return;
    const i = (y + this.Y) * this.gw + x + this.X;
    this.ter[i] = typeof p === 'function' ? p(this.ter[i] as Terrain, x, y) : p;
  }

  fill(t: Terrain): void {
    this.solid = t;
    for (let y = 0; y < this.H; y++) this.ter.fill(t, (y + this.Y) * this.gw + this.X, (y + this.Y) * this.gw + this.X + this.W);
  }

  each(f: (x: number, y: number) => void): void {
    for (let y = MARGIN; y < this.H - MARGIN; y++) for (let x = MARGIN; x < this.W - MARGIN; x++) f(x, y);
  }

  /** Smooth noise in [0, 1), about `scale` tiles per blob. */
  n(x: number, y: number, scale: number, salt: number, oct = 2): number {
    return fbm(x / scale + 50, y / scale + 50, this.seed + salt * 7919, oct);
  }

  r(a: number, b: number): number {
    return a + this.rng() * (b - a);
  }

  ri(a: number, b: number): number {
    return Math.floor(this.r(a, b + 1));
  }

  /** `rough` 0..1: how much the rim wobbles. */
  disc(cx: number, cy: number, r: number, p: Paint, rough = 0): void {
    const R = Math.ceil(r * (1 + rough));
    for (let y = Math.floor(cy) - R; y <= cy + R; y++) {
      for (let x = Math.floor(cx) - R; x <= cx + R; x++) {
        const d = Math.hypot(x - cx, y - cy);
        const lim = rough ? r * (1 - rough + 2 * rough * valueNoise(x / 3.5 + 9, y / 3.5 + 9, this.seed + 71)) : r;
        if (d <= lim) this.set(x, y, p);
      }
    }
  }

  ring(cx: number, cy: number, r0: number, r1: number, p: Paint): void {
    for (let y = Math.floor(cy - r1); y <= cy + r1; y++) {
      for (let x = Math.floor(cx - r1); x <= cx + r1; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d >= r0 && d < r1) this.set(x, y, p);
      }
    }
  }

  rect(x0: number, y0: number, w: number, h: number, p: Paint): void {
    for (let y = Math.round(y0); y < Math.round(y0) + h; y++) for (let x = Math.round(x0); x < Math.round(x0) + w; x++) this.set(x, y, p);
  }

  frame(x0: number, y0: number, w: number, h: number, p: Paint): void {
    this.rect(x0, y0, w, 1, p);
    this.rect(x0, y0 + h - 1, w, 1, p);
    this.rect(x0, y0, 1, h, p);
    this.rect(x0 + w - 1, y0, 1, h, p);
  }

  /** A regular polygon with `k` corners. */
  poly(cx: number, cy: number, r: number, k: number, rot: number, p: Paint): void {
    const ap = Math.cos(Math.PI / k);
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const a = (((Math.atan2(y - cy, x - cx) - rot) % (TAU / k)) + TAU / k) % (TAU / k);
        if (Math.hypot(x - cx, y - cy) * Math.cos(a - Math.PI / k) <= r * ap) this.set(x, y, p);
      }
    }
  }

  /** A line of the given width through pts. */
  stroke(pts: P[], width: number, p: Paint): void {
    const rad = Math.max(0.5, width / 2);
    const done = new Set<number>();
    const tile = (x: number, y: number) => {
      const k = y * this.W + x;
      if (done.has(k)) return;
      done.add(k);
      this.set(x, y, p);
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.max(1, Math.ceil(len * 2));
      for (let s = 0; s <= steps; s++) {
        const px = a.x + ((b.x - a.x) * s) / steps;
        const py = a.y + ((b.y - a.y) * s) / steps;
        if (width <= 1) {
          tile(Math.round(px), Math.round(py));
          continue;
        }
        for (let y = Math.ceil(py - rad); y <= py + rad; y++) for (let x = Math.ceil(px - rad); x <= px + rad; x++) if ((x - px) ** 2 + (y - py) ** 2 <= rad * rad) tile(x, y);
      }
    }
  }

  /** a → b with a sideways bow of `amp` tiles. */
  bow(a: P, b: P, amp: number): P[] {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const k = Math.max(2, Math.ceil(len / 4));
    return Array.from({ length: k + 1 }, (_, i) => {
      const t = i / k;
      const o = Math.sin(t * Math.PI) * amp;
      return { x: a.x + (b.x - a.x) * t + nx * o, y: a.y + (b.y - a.y) * t + ny * o };
    });
  }

  /** a → b wandering by noise. */
  wander(a: P, b: P, amp: number, scale: number, salt: number): P[] {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const k = Math.max(2, Math.ceil(len / 3));
    return Array.from({ length: k + 1 }, (_, i) => {
      const t = i / k;
      const o = (valueNoise((t * len) / scale + 3, salt * 13.7, this.seed + salt) - 0.5) * 2 * amp * Math.min(1, t * 6, (1 - t) * 6);
      return { x: a.x + (b.x - a.x) * t + nx * o, y: a.y + (b.y - a.y) * t + ny * o };
    });
  }

  anchor(kind: AnchorKind, x: number, y: number, r: number, extra: Partial<Anchor> = {}): Anchor {
    const a: Anchor = { kind, r, ...extra, x: Math.round(Math.max(MARGIN + r + 1, Math.min(this.W - MARGIN - r - 2, x))), y: Math.round(Math.max(MARGIN + r + 1, Math.min(this.H - MARGIN - r - 2, y))) };
    this.anchors.push(a);
    return a;
  }

  clear(x: number, y: number, r: number, gap: number): boolean {
    return this.anchors.every((a) => Math.hypot(a.x - x, a.y - y) >= a.r + r + gap);
  }

  /** A place for an anchor of radius r, away from the others, preferring ground that is open already. */
  pick(r: number, o: PickOpts = {}): P | null {
    const m = MARGIN + r + 1;
    const x0 = Math.max(m, (o.x0 ?? 0) * this.W);
    const x1 = Math.min(this.W - m - 1, (o.x1 ?? 1) * this.W);
    const y0 = Math.max(m, (o.y0 ?? 0) * this.H);
    const y1 = Math.min(this.H - m - 1, (o.y1 ?? 1) * this.H);
    for (const gap of [o.gap ?? 8, 3, 0]) {
      let best: P | null = null;
      let bs = -Infinity;
      for (let k = 0; k < 260; k++) {
        const x = Math.round(this.r(x0, x1));
        const y = Math.round(this.r(y0, y1));
        if (!this.clear(x, y, r, gap)) continue;
        const mid = safeGround(this.get(x, y));
        if (o.on && !mid) continue;
        let open = mid ? 4 : 0;
        for (let d = 0; d < 12; d++) {
          const rr = d & 1 ? r : r * 0.6;
          if (safeGround(this.get(Math.round(x + Math.cos((d / 12) * TAU) * rr), Math.round(y + Math.sin((d / 12) * TAU) * rr)))) open++;
        }
        const s = open * 0.5 + (o.score?.(x, y) ?? 0) + this.rng() * 2;
        if (s > bs) [best, bs] = [{ x, y }, s];
      }
      if (best) return best;
    }
    return null;
  }

  place(kind: AnchorKind, r: number, o: PickOpts = {}, extra: Partial<Anchor> = {}): Anchor | null {
    const s = this.pick(r, o);
    return s && this.anchor(kind, s.x, s.y, r, extra);
  }

  /** Level ground on every anchor. */
  flats(): void {
    for (const a of this.anchors) {
      const all = a.kind === 'capital' || a.kind === 'village';
      this.disc(a.x, a.y, a.r + (all ? 3 : 0.5), (cur) =>
        all || !safeGround(cur) || cur === Terrain.Bog || cur === Terrain.Shallow || cur === Terrain.Current || cur === Terrain.Corrupt ? this.ground : cur,
      );
    }
  }

  /** Links every walkable part to the biggest one through carve(); fills what is small and holds no anchor. */
  join(): void {
    const { W, H } = this;
    const lab = new Int32Array(W * H);
    const size: number[] = [0];
    const q = new Int32Array(W * H);
    const D = [1, -1, W, -W];
    const open = (i: number) => safeGround(this.get(i % W, Math.floor(i / W)));
    for (let s = 0; s < W * H; s++) {
      if (lab[s] || !open(s)) continue;
      const id = size.length;
      let qt = 1;
      q[0] = s;
      lab[s] = id;
      for (let qh = 0; qh < qt; qh++) {
        const i = q[qh]!;
        const x = i % W;
        for (const d of D) {
          const j = i + d;
          if (j < 0 || j >= W * H || (d === 1 && x === W - 1) || (d === -1 && x === 0) || lab[j] || !open(j)) continue;
          lab[j] = id;
          q[qt++] = j;
        }
      }
      size.push(qt);
    }
    let main = 1;
    for (let k = 2; k < size.length; k++) if (size[k]! > size[main]!) main = k;
    const need = new Set<number>();
    for (const a of this.anchors) need.add(lab[a.y * W + a.x]!);
    // Small pockets first: they are walls for the search.
    for (let i = 0; i < W * H; i++) {
      const l = lab[i]!;
      if (l && l !== main && size[l]! < this.pocket && !need.has(l)) {
        this.set(i % W, Math.floor(i / W), this.solid);
        lab[i] = 0;
      }
    }
    const par = new Int32Array(W * H).fill(-2);
    let qt = 0;
    for (let i = 0; i < W * H; i++) if (lab[i] === main) (par[i] = -1), (q[qt++] = i);
    const joined = new Set<number>([main]);
    for (let qh = 0; qh < qt; qh++) {
      const i = q[qh]!;
      const x = i % W;
      const y = Math.floor(i / W);
      const l = lab[i]!;
      if (l && !joined.has(l)) {
        joined.add(l);
        let root = i;
        let len = 0;
        // Back to the first tile of a part that is joined already.
        while (par[root]! >= 0) {
          root = par[root]!;
          len++;
          if (lab[root] && lab[root] !== l && joined.has(lab[root]!)) break;
        }
        if (this.solid === Terrain.Chasm && len > 5) {
          // Over the void: one bent span instead of a staircase of tiles.
          const a = { x: root % W, y: Math.floor(root / W) };
          this.stroke(this.bow(a, { x, y }, this.r(-0.12, 0.12) * len), 2.4, (cur) => (safeGround(cur) || cur === Terrain.ZoneGate ? cur : this.carve(cur)));
          continue;
        }
        for (let k = i; k >= 0; k = par[k]!) {
          const cx = k % W;
          const cy = Math.floor(k / W);
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
            const cur = this.get(cx + dx, cy + dy);
            if (!safeGround(cur) && cur !== Terrain.ZoneGate) this.set(cx + dx, cy + dy, this.carve(cur));
          }
        }
      }
      for (const d of D) {
        const j = i + d;
        if (j < 0 || j >= W * H || par[j] !== -2 || (d === 1 && x === W - 1) || (d === -1 && x === 0)) continue;
        if (!lab[j] && !this.inside(j % W, Math.floor(j / W), MARGIN)) continue;
        par[j] = i;
        q[qt++] = j;
      }
    }
  }
}

// ---------------------------------------------------------------- Helpers shared by some shapes

interface Node extends P {
  r: number;
}

function crosses(a: P, b: P, c: P, d: P): boolean {
  const o = (p: P, q: P, r: P) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
function segDist(p: P, a: P, b: P): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2));
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
}

/** Edges between islands: a spanning tree by gap, plus short extra ones; none crosses another or runs over a third island. */
function web(nodes: Node[], maxGap: number, extra: number, rng: () => number): [Node, Node][] {
  const cand: [number, number, number][] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]!;
      const b = nodes[j]!;
      cand.push([Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r, i, j]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  const root = nodes.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  const out: [Node, Node][] = [];
  const clean = (a: Node, b: Node) =>
    !out.some(([c, d]) => c !== a && c !== b && d !== a && d !== b && crosses(a, b, c, d)) && !nodes.some((n) => n !== a && n !== b && segDist(n, a, b) < n.r + 2);
  const later: [number, number, number][] = [];
  for (const c of cand) {
    const [gap, i, j] = c;
    const a = nodes[i]!;
    const b = nodes[j]!;
    if (find(i) !== find(j) && clean(a, b)) {
      root[find(i)] = find(j);
      out.push([a, b]);
    } else if (gap <= maxGap) later.push(c);
  }
  for (const [, i, j] of later) if (rng() < extra && clean(nodes[i]!, nodes[j]!)) out.push([nodes[i]!, nodes[j]!]);
  return out;
}

/** Cellular caverns: open tiles of a w × h box as a mask. */
function caverns(A: Area, x0: number, y0: number, w: number, h: number, solidShare: number, rounds: number): (x: number, y: number) => boolean {
  let m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = A.rng() < solidShare ? 1 : 0;
  for (let k = 0; k < rounds; k++) {
    const o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let c = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c += x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h ? 1 : m[(y + dy) * w + x + dx]!;
        o[y * w + x] = c >= 5 ? 1 : 0;
      }
    }
    m = o;
  }
  return (x, y) => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && !m[(y - y0) * w + x - x0];
}

const over = (from: Terrain[], to: Terrain): Paint => (cur) => (from.includes(cur) ? to : cur);
const open = (to: Terrain): Paint => (cur) => (safeGround(cur) ? to : cur);
const wall = (to: Terrain): Paint => (cur) => (safeGround(cur) ? cur : to);
const polar = (c: P, a: number, r: number): P => ({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });

// ---------------------------------------------------------------- Canopy

/** Round decks around giant trunks over the void, joined by thick boughs and rope bridges; leaf mats between them. */
function canopy(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Chasm);
  A.ground = Terrain.Platform;
  A.carve = () => Terrain.Bridge;
  const cap = A.anchor('capital', W * 0.31, H * 0.5, 32);
  const vil = A.anchor('village', W * 0.63, rng() < 0.5 ? H * 0.28 : H * 0.72, 16);
  const boss = A.anchor('boss', W * 0.93, H * 0.5, 9);
  const lifts = [A.anchor('arrive', W * 0.06, H * 0.24, 3), A.anchor('arrive', W * 0.09, H * 0.8, 3), A.anchor('arrive', W * 0.5, H * (vil.y > H / 2 ? 0.2 : 0.8), 3)];
  type Deck = Node & { trunk: number; mat?: boolean };
  const decks: Deck[] = [
    { x: cap.x, y: cap.y, r: 33, trunk: 0 },
    { x: vil.x, y: vil.y, r: 18, trunk: 0 },
    { x: boss.x, y: boss.y, r: 13, trunk: 0 },
    ...lifts.map((l) => ({ x: l.x, y: l.y, r: 7, trunk: 0 })),
  ];
  for (let k = 0; k < 4000 && decks.length < 58; k++) {
    const big = k < 700;
    const mat = !big && rng() < 0.3;
    const r = big ? A.r(8, 11.5) : mat ? A.r(5, 9) : A.r(3.5, 6);
    const p = { x: A.r(MARGIN + r + 2, W - MARGIN - r - 2), y: A.r(MARGIN + r + 2, H - MARGIN - r - 2) };
    if (decks.some((d) => Math.hypot(d.x - p.x, d.y - p.y) < d.r + r + (big ? 9 : 5))) continue;
    decks.push({ ...p, r, trunk: mat ? 0 : r * 0.34, mat });
  }
  for (const [a, b] of web(decks, 22, 0.45, rng)) {
    const thick = Math.min(a.r, b.r) > 6 && rng() < 0.45;
    // Boughs swell where they leave the trunk; ropes hang in a slight bow.
    if (thick) A.stroke(A.bow(a, b, A.r(-5, 5)), 4.4, (cur, x, y) => (cur !== Terrain.Chasm ? cur : A.n(x, y, 5, 3) > 0.62 ? Terrain.Moss : Terrain.Platform));
    else A.stroke(A.bow(a, b, A.r(-3, 3)), 2, over([Terrain.Chasm], Terrain.Bridge));
  }
  for (const d of decks as Deck[]) {
    if (d.mat) {
      A.disc(d.x, d.y, d.r, (_, x, y) => (A.n(x, y, 4, 5) > 0.55 ? Terrain.Forest : A.n(x, y, 5, 6) > 0.5 ? Terrain.Grass : Terrain.Moss), 0.35);
      continue;
    }
    A.disc(d.x, d.y, d.r, Terrain.Platform);
    // Leaves hang over the rim.
    A.ring(d.x, d.y, d.r * 0.78, d.r + 1.6, (cur, x, y) => (A.n(x, y, 3.5, 7) > 0.56 ? (A.n(x, y, 3, 8) > 0.6 ? Terrain.Grass : Terrain.Moss) : cur));
    if (d.trunk) A.disc(d.x, d.y, Math.max(1.5, d.trunk), Terrain.RootWall);
  }
  // The moth queen's cocoon: a broken ring of silk-wrapped branches.
  for (let k = 0; k < 14; k++) if (k % 5) A.disc(...xy(polar(boss, (k / 14) * TAU, 11.5)), 1.4, Terrain.RootWall);
  A.place('way', 2, { x0: 0.02, x1: 0.2, on: true, gap: 3, score: (x, y) => -Math.hypot(x - lifts[0]!.x, y - lifts[0]!.y) * 0.3 });
  A.place('lair', 4, { x0: 0.5, x1: 0.72, on: true }, { theme: 'nest' });
  A.place('lair', 4, { x0: 0.74, x1: 0.9, on: true }, { theme: 'ruin' });
  for (const [a, b] of [[0.03, 0.25], [0.45, 0.62], [0.68, 0.82], [0.8, 0.97]] as const) A.place('mark', 4, { x0: a, x1: b, on: true, gap: 5 });
}
function xy(p: P): [number, number] {
  return [p.x, p.y];
}

// ---------------------------------------------------------------- Ironroot

/** Rough caverns under the roots of the great trees, a rail loop between camp, mines and town, groves of giant mushrooms. */
function ironroot(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.RootWall);
  A.ground = Terrain.CaveFloor;
  const cave = caverns(A, 0, 0, W, H, 0.46, 5);
  A.each((x, y) => {
    if (cave(x, y)) A.set(x, y, Terrain.CaveFloor);
  });
  const cap = A.anchor('capital', W * 0.36, H * 0.52, 32);
  const vil = A.anchor('village', W * 0.66, H * (rng() < 0.5 ? 0.2 : 0.82), 16);
  const boss = A.anchor('boss', W * 0.86, H * 0.52, 8);
  const up = vil.y > H / 2;
  // Roots of the forest above come down from the north edge, thick at the top.
  for (let k = 0; k < 9; k++) {
    let p = { x: W * (0.06 + 0.11 * k) + A.r(-6, 6), y: 0 };
    const reach = A.r(0.4, 0.95) * H;
    let a = Math.PI / 2 + A.r(-0.35, 0.35);
    for (let s = 0; s < reach; s += 2) {
      const n = { x: p.x + Math.cos(a) * 2, y: p.y + Math.sin(a) * 2 };
      A.stroke([p, n], 1.6 + 4.2 * (1 - s / reach), Terrain.RootWall);
      a += (A.n(k * 31, s, 14, 11) - 0.5) * 0.35 + (Math.PI / 2 - a) * 0.06;
      if (s > 20 && rng() < 0.05) A.stroke(A.bow(n, { x: n.x + A.r(-22, 22), y: n.y + A.r(8, 24) }, A.r(-4, 4)), 2, Terrain.RootWall);
      p = n;
    }
  }
  // Mushroom groves: round hollows, soft ground.
  const groves: P[] = [];
  for (let k = 0; k < 200 && groves.length < 7; k++) {
    const p = { x: A.r(0.08, 0.92) * W, y: A.r(0.08, 0.92) * H };
    if (!A.clear(p.x, p.y, 13, 4) || groves.some((g) => Math.hypot(g.x - p.x, g.y - p.y) < 36)) continue;
    groves.push(p);
    A.disc(p.x, p.y, A.r(9, 14), (_, x, y) => (A.n(x, y, 4, 12) > 0.66 ? Terrain.Shallow : Terrain.Moss), 0.3);
  }
  // Mines: a gallery with ribs on both sides.
  const mine = (cx: number, cy: number): P => {
    A.stroke([{ x: cx - 14, y: cy }, { x: cx + 14, y: cy }], 4, Terrain.Rocky);
    for (let k = -2; k <= 2; k++) A.stroke([{ x: cx + k * 6, y: cy - 10 - A.ri(0, 4) }, { x: cx + k * 6, y: cy + 10 + A.ri(0, 4) }], 3, Terrain.Rocky);
    return { x: cx, y: cy };
  };
  const m1 = mine(W * 0.74, H * (up ? 0.17 : 0.83));
  const m2 = mine(W * 0.24, H * (up ? 0.13 : 0.87));
  // Rail: a loop of straight runs with cut corners, plus the branch to the boss.
  const rail = (stops: P[]): void => {
    const pts: P[] = [];
    stops.forEach((s, i) => {
      if (i) {
        const p = stops[i - 1]!;
        const c = i % 2 ? { x: s.x, y: p.y } : { x: p.x, y: s.y };
        const k = Math.min(6, Math.abs(c.x - p.x + c.y - p.y) / 2, Math.abs(s.x - c.x + s.y - c.y) / 2);
        const back = (q: P) => ({ x: c.x + Math.sign(q.x - c.x) * k, y: c.y + Math.sign(q.y - c.y) * k });
        pts.push(back(p), back(s));
      }
      pts.push(s);
    });
    A.stroke(pts, 4.2, wall(Terrain.CaveFloor));
    A.stroke(pts, 1, Terrain.Rail);
  };
  rail([{ x: cap.x, y: cap.y - 31 }, { ...m2 }, { x: W * 0.1, y: H * 0.5 }, { x: cap.x - 31, y: cap.y }]);
  rail([{ x: cap.x + 31, y: cap.y }, { ...m1 }]);
  rail([{ x: cap.x, y: cap.y + (up ? 31 : -31) }, { x: vil.x, y: vil.y }]);
  rail([{ ...m1 }, { x: W * 0.93, y: H * 0.5 }, { x: vil.x + 16, y: vil.y }]);
  A.ring(boss.x, boss.y, 9, 12, wall(Terrain.CaveFloor));
  const a1 = A.anchor('arrive', W * 0.1, H * 0.2, 3);
  A.anchor('arrive', W * 0.09, H * 0.78, 3);
  A.anchor('far', W * 0.52, H * (up ? 0.14 : 0.88), 3);
  A.place('way', 2, { x1: 0.25, gap: 3, on: true, score: (x, y) => -Math.hypot(x - a1.x, y - a1.y) * 0.3 });
  A.anchor('lair', m1.x + 18, m1.y, 3, { theme: 'mine' });
  A.place('lair', 4, { x0: 0.55, x1: 0.8, y0: 0.3, y1: 0.7 }, { theme: 'cave' });
  A.anchor('mark', m2.x - 16, m2.y, 3);
  for (const g of groves.slice(0, 2)) if (A.clear(g.x, g.y, 4, 0)) A.anchor('mark', g.x, g.y, 4);
  while (A.anchors.filter((a) => a.kind === 'mark').length < 4) if (!A.place('mark', 4, { x0: 0.4, x1: 0.95 })) break;
}

// ---------------------------------------------------------------- Stonehalls

/** Halls cut dead straight into the mountain: a crossing of great roads, pillared rooms, stepped terraces, forge channels, raw mines in the east. */
function stonehalls(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.CarvedWall);
  A.ground = Terrain.Pavement;
  A.carve = (cur) => (cur === Terrain.Lava ? Terrain.Bridge : Terrain.CaveFloor);
  const cap = A.anchor('capital', W * 0.33, H * 0.5, 32);
  const mineX = Math.round(W * 0.74);
  // Raw rock in the east.
  const cave = caverns(A, mineX, 0, W - mineX, H, 0.44, 4);
  A.each((x, y) => {
    if (cave(x, y)) A.set(x, y, Terrain.Rocky);
  });
  const boss = A.anchor('boss', W * 0.88, H * 0.18, 8);
  A.disc(boss.x, boss.y, 13, Terrain.Rocky, 0.2);
  // Rooms on a grid; each has one of five plans.
  const G = 26;
  const cols = Math.floor((mineX - 6) / G);
  const rows = Math.floor((H - 8) / G);
  const vil = { c: cols - 1, r: rng() < 0.5 ? 1 : rows - 2 };
  const v = A.anchor('village', 6 + vil.c * G + G / 2, 6 + vil.r * G + G / 2, 16);
  const rooms: { x: number; y: number; c: number; r: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 6 + c * G + G / 2;
      const y = 6 + r * G + G / 2;
      if (Math.hypot(x - cap.x, y - cap.y) < 44 || Math.hypot(x - v.x, y - v.y) < 29) continue;
      rooms.push({ x, y, c, r });
      const kind = Math.floor(rng() * 5);
      const h = 9;
      if (kind === 0) {
        A.rect(x - h, y - h + 2, 2 * h, 2 * h - 4, Terrain.Pavement);
        for (let py = -5; py <= 5; py += 5) for (let px = -6; px <= 6; px += 4) A.rect(x + px, y + py, 1, 1, Terrain.CarvedWall);
      } else if (kind === 1) {
        // Stepped terrace.
        for (let k = 0; k < 4; k++) A.rect(x - h + k * 2, y - h + k * 2, 2 * h - k * 4, 2 * h - k * 4, k % 2 ? Terrain.CaveFloor : Terrain.Marble);
      } else if (kind === 2) {
        A.poly(x, y, h + 1, 8, Math.PI / 8, Terrain.CaveFloor);
        A.ring(x, y, 4, 5.2, (cur, px, py) => (Math.abs(px - x) < 1.5 || Math.abs(py - y) < 1.5 ? cur : Terrain.CarvedWall));
      } else if (kind === 3) {
        // Four stores around a small cross.
        A.rect(x - h, y - 1, 2 * h, 3, Terrain.Pavement);
        A.rect(x - 1, y - h, 3, 2 * h, Terrain.Pavement);
        for (const [dx, dy] of [[-h, -h], [3, -h], [-h, 3], [3, 3]] as const) {
          A.rect(x + dx, y + dy, 6, 6, Terrain.CaveFloor);
          A.rect(x + dx + 2, y + (dy < 0 ? -3 : 2), 2, 1, Terrain.CaveFloor);
        }
      } else {
        A.rect(x - h, y - 4, 2 * h, 9, Terrain.Pavement);
        A.rect(x - 4, y - h, 9, 2 * h, Terrain.Pavement);
        A.rect(x - 1, y - 1, 3, 3, Terrain.CarvedWall);
      }
    }
  }
  // Doors between neighbours: most of them, so halls form rings and dead ends.
  for (const a of rooms) {
    for (const b of rooms) {
      if ((b.c === a.c + 1 && b.r === a.r) || (b.r === a.r + 1 && b.c === a.c)) if (rng() < 0.62) A.stroke([a, b], 3, over([Terrain.CarvedWall], Terrain.Pavement));
    }
  }
  // The great roads.
  const road = (a: P, b: P, w: number) => {
    const v0 = a.x === b.x;
    A.rect(Math.min(a.x, b.x) - (v0 ? w >> 1 : 0), Math.min(a.y, b.y) - (v0 ? 0 : w >> 1), v0 ? w : Math.abs(b.x - a.x) + 1, v0 ? Math.abs(b.y - a.y) + 1 : w, Terrain.Pavement);
    const len = v0 ? Math.abs(b.y - a.y) : Math.abs(b.x - a.x);
    for (let k = 4; k < len - 3; k += 6) {
      for (const s of [-(w >> 1) + 1, (w >> 1) - 1]) {
        if (v0) A.rect(a.x + s, Math.min(a.y, b.y) + k, 1, 1, Terrain.CarvedWall);
        else A.rect(Math.min(a.x, b.x) + k, a.y + s, 1, 1, Terrain.CarvedWall);
      }
    }
  };
  road({ x: cap.x, y: 6 }, { x: cap.x, y: H - 7 }, 9);
  road({ x: 6, y: cap.y }, { x: Math.round(W * 0.82), y: cap.y }, 9);
  // Forge channels: lava in stone gutters, a square of fire where they meet.
  const fx = Math.round(W * 0.66);
  const fy = Math.round(H * (vil.r === 1 ? 0.72 : 0.28));
  const gutter = (x: number, y: number, w: number, h: number) => {
    A.rect(x - 2, y - 2, w + 4, h + 4, Terrain.Pavement);
    A.rect(x, y, w, h, Terrain.Lava);
  };
  gutter(Math.round(cap.x + 14), fy, fx - Math.round(cap.x + 14) + 24, 3);
  gutter(fx, Math.min(fy, Math.round(H * 0.5)) - 8, 3, Math.abs(fy - Math.round(H * 0.5)) + 16);
  A.rect(fx - 9, fy - 8, 21, 19, Terrain.Pavement);
  A.rect(fx - 6, fy - 5, 15, 13, Terrain.Lava);
  A.rect(fx - 3, fy - 2, 9, 7, Terrain.Pavement);
  A.rect(fx - 9, fy + 1, 21, 2, over([Terrain.Lava], Terrain.Bridge));
  for (let x = Math.round(cap.x + 20); x < fx - 10; x += 15) A.rect(x, fy, 3, 3, over([Terrain.Lava], Terrain.Bridge));
  for (let y = 6; y < H - 6; y += 13) A.rect(fx, y, 3, 3, over([Terrain.Lava], Terrain.Bridge));
  // Ore line from the crossing into the mines.
  const ex = Math.round(W * 0.88);
  const line = [{ x: cap.x + 31, y: cap.y + 2 }, { x: ex - 6, y: cap.y + 2 }, { x: ex, y: cap.y + 8 }, { x: ex, y: H * 0.86 }];
  A.stroke(line, 4.2, wall(Terrain.Rocky));
  A.stroke(line, 1, Terrain.Rail);
  A.stroke([{ x: ex, y: cap.y }, { x: ex, y: boss.y }], 4, wall(Terrain.Rocky));
  const a1 = A.anchor('arrive', W * 0.06, H * 0.5, 3);
  A.anchor('arrive', cap.x, H * 0.95, 3);
  A.anchor('way', a1.x + 13, a1.y, 2);
  A.anchor('lair', ex, H * 0.88, 4, { theme: 'mine' });
  A.place('lair', 4, { x0: 0.76, y0: 0.3, y1: 0.7 }, { theme: 'cave' });
  A.anchor('shrine', fx + 1, fy + 1, 2, { god: 'durgrim' });
  const far = rooms.filter((q) => A.clear(q.x, q.y, 5, 2)).sort((p, q) => Math.hypot(q.x - cap.x, q.y - cap.y) - Math.hypot(p.x - cap.x, p.y - cap.y));
  for (const q of [far[0], far[2], far[4]]) if (q) A.anchor('mark', q.x, q.y, 4);
  A.place('mark', 4, { x0: 0.78, gap: 6 });
}

// ---------------------------------------------------------------- Grotto

/** One wide, soft cave: a silver lake with an island city, glowing pools with mossy shores, stars of crystal. */
function grotto(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Mountain);
  A.ground = Terrain.Moss;
  A.carve = (cur) => (cur === Terrain.Water ? Terrain.Bridge : cur === Terrain.Crystal ? Terrain.Moss : Terrain.CaveFloor);
  const cap = A.anchor('capital', W * 0.42, H * 0.5, 32);
  const edge = (x: number, y: number) => Math.min(x, y, W - x, H - y);
  A.each((x, y) => {
    const rock = A.n(x, y, 26, 21, 3) + Math.max(0, 12 - edge(x, y)) * 0.03;
    if (rock > 0.56) return;
    const pool = A.n(x, y, 17, 22);
    const lake = Math.hypot(x - cap.x, (y - cap.y) * 0.92) - (4 * A.n(x, y, 9, 23) - 2);
    if (lake > 60 && pool < 0.3) A.set(x, y, Terrain.Water);
    else if (lake > 60 && pool < 0.36) A.set(x, y, Terrain.Shallow);
    else if (pool < 0.42 || A.n(x, y, 12, 24) > 0.66) A.set(x, y, Terrain.Moss);
    else A.set(x, y, Terrain.CaveFloor);
    if (x > W * 0.6 && A.n(x, y, 10, 25) > 0.7) A.set(x, y, Terrain.Bog);
  });
  // The lake: shore, shallows, deep ring, the island.
  A.disc(cap.x, cap.y, 63, (cur, x, y) => {
    const d = Math.hypot(x - cap.x, (y - cap.y) * 0.92) + 5 * A.n(x, y, 7, 26) - 2.5;
    return d > 60 ? cur : d > 56 ? Terrain.Moss : d > 53 ? Terrain.Shallow : d > 38 ? Terrain.Water : d > 35 ? Terrain.Shallow : Terrain.Moss;
  });
  // Stepping islets make three ways over.
  const a0 = rng() * TAU;
  for (let k = 0; k < 3; k++) {
    const a = a0 + (k * TAU) / 3;
    for (let r = 34; r < 58; r += 4.5) A.disc(...xy(polar(cap, a + Math.sin(r * 0.35) * 0.1, r)), 2.7, over([Terrain.Water, Terrain.Shallow], r % 9 < 4.5 ? Terrain.Moss : Terrain.CaveFloor));
    for (let q = 0; q < 2; q++) A.disc(...xy(polar(cap, a + A.r(0.5, 1.5), A.r(42, 49))), A.r(2, 3.6), over([Terrain.Water], Terrain.Moss));
  }
  const vil = A.anchor('village', W * 0.84, H * (rng() < 0.5 ? 0.24 : 0.76), 16);
  const boss = A.anchor('boss', W * 0.86, H * (vil.y > H / 2 ? 0.2 : 0.8), 8);
  A.disc(boss.x, boss.y, 16, Terrain.CaveFloor, 0.15);
  A.ring(boss.x, boss.y, 10.5, 14, (cur) => (cur === Terrain.CaveFloor ? Terrain.Shallow : cur));
  // Crystal stars: a few rays from one point, big ones in the east.
  const star = (c: P, rays: number, len: number) => {
    const s = rng() * TAU;
    for (let k = 0; k < rays; k++) {
      const a = s + (k / rays) * TAU + A.r(-0.3, 0.3);
      A.stroke([c, polar(c, a, len * A.r(0.5, 1.1))], len > 5 ? 1.8 : 1, Terrain.Crystal);
    }
    A.disc(c.x, c.y, len > 5 ? 1.6 : 1, Terrain.Crystal);
  };
  for (let k = 0; k < 900; k++) {
    const p = { x: A.r(6, W - 6), y: A.r(6, H - 6) };
    if (!A.clear(p.x, p.y, 4, 4) || Math.hypot(p.x - cap.x, p.y - cap.y) < 66 || rng() > 0.13) continue;
    star(p, A.ri(3, 6), A.r(2, 4) + (p.x / W) * 4);
  }
  for (let k = 0; k < 11; k++) if (k % 4) star(polar(boss, (k / 11) * TAU, 15.5), 4, 4);
  const a1 = A.anchor('arrive', W * 0.07, H * 0.16, 3);
  A.anchor('arrive', W * 0.08, H * 0.86, 3);
  A.anchor('far', W * 0.95, H * 0.5, 3);
  A.place('way', 2, { x1: 0.28, gap: 3, on: true, score: (x, y) => -Math.hypot(x - a1.x, y - a1.y) * 0.3 });
  A.place('lair', 4, { x0: 0.72, y0: 0.3, y1: 0.7 }, { theme: 'cave' });
  A.place('lair', 4, { x0: 0.4, x1: 0.7, gap: 6, score: (_, y) => Math.abs(y - H / 2) * 0.05 }, { theme: 'nest' });
  for (const [x0, x1] of [[0, 0.3], [0.3, 0.6], [0.6, 1], [0.7, 1]] as const) {
    const m = A.place('mark', 4, { x0, x1, score: (x, y) => (Math.hypot(x - cap.x, y - cap.y) < 68 ? -20 : 0) });
    // Geodes: the landmark lies inside a broken crystal shell.
    if (m) for (let k = 0; k < 9; k++) if (k % 3) A.disc(...xy(polar(m, (k / 9) * TAU, 6.5)), 1.5, Terrain.Crystal);
  }
}

// ---------------------------------------------------------------- Serpent

/** A canal winding through the rock like a snake, temple courts in its bends, a coiled palace at its head. */
function serpent(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Mountain);
  A.ground = Terrain.Sand;
  A.carve = (cur) => (cur === Terrain.Water ? Terrain.Bridge : cur === Terrain.CarvedWall ? Terrain.Pavement : Terrain.Sand);
  const flip = rng() < 0.5 ? 1 : -1;
  const Y = (f: number) => H * (0.5 + flip * (f - 0.5));
  const cap = A.anchor('capital', W * 0.36, Y(0.34), 32);
  const boss = A.anchor('boss', W * 0.84, Y(0.17), 6);
  // The snake: tail in the south-west, head at the coil.
  const ctl: P[] = [
    { x: -2, y: Y(0.95) }, { x: W * 0.3, y: Y(0.92) }, { x: W * 0.5, y: Y(0.8) }, { x: W * 0.3, y: Y(0.68) }, { x: W * 0.1, y: Y(0.62) }, { x: W * 0.09, y: Y(0.4) }, { x: W * 0.12, y: Y(0.12) },
    { x: W * 0.36, y: Y(0.07) }, { x: W * 0.62, y: Y(0.14) }, { x: W * 0.64, y: Y(0.42) }, { x: W * 0.62, y: Y(0.62) }, { x: W * 0.78, y: Y(0.76) }, { x: W * 0.92, y: Y(0.62) }, { x: W * 0.86, y: Y(0.4) },
  ];
  const snake: P[] = [];
  for (let i = 0; i + 1 < ctl.length; i++) {
    const [p0, p1, p2, p3] = [ctl[Math.max(0, i - 1)]!, ctl[i]!, ctl[i + 1]!, ctl[Math.min(ctl.length - 1, i + 2)]!];
    for (let s = 0; s < 14; s++) {
      const t = s / 14;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      snake.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  A.stroke(snake, 17, Terrain.Sand);
  A.each((x, y) => {
    if (A.get(x, y) === Terrain.Mountain && A.n(x, y, 15, 31) > 0.6) A.set(x, y, A.n(x, y, 8, 32) > 0.55 ? Terrain.Grass : Terrain.Sand);
  });
  A.stroke(snake, 8, Terrain.Shallow);
  A.stroke(snake, 5, Terrain.Water);
  // Scale pattern: paved ribs along the banks.
  for (let i = 6; i < snake.length - 4; i += 5) {
    const a = snake[i]!;
    const b = snake[i + 1]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
    for (const s of [-1, 1]) A.stroke([{ x: a.x + n.x * s * 5, y: a.y + n.y * s * 5 }, { x: a.x + n.x * s * 8.6, y: a.y + n.y * s * 8.6 }], 1.6, over([Terrain.Sand], Terrain.Pavement));
    if (i % 25 === 11) A.stroke([{ x: a.x + n.x * 6, y: a.y + n.y * 6 }, { x: a.x - n.x * 6, y: a.y - n.y * 6 }], 3, Terrain.Bridge);
  }
  // Temple courts: walled, colonnaded, a venom garden or a pool in the middle.
  const court = (cx: number, cy: number, w: number, h: number) => {
    const x = Math.round(cx - w / 2);
    const y = Math.round(cy - h / 2);
    A.rect(x - 1, y - 1, w + 2, h + 2, (cur) => (cur === Terrain.Water || cur === Terrain.Shallow ? cur : Terrain.Sand));
    A.frame(x, y, w, h, (cur) => (cur === Terrain.Water || cur === Terrain.Shallow ? cur : Terrain.CarvedWall));
    A.rect(x + 1, y + 1, w - 2, h - 2, Terrain.Pavement);
    for (let px = x + 3; px < x + w - 3; px += 3) for (const py of [y + 3, y + h - 4]) A.rect(px, py, 1, 1, Terrain.CarvedWall);
    const pool = rng() < 0.4;
    A.rect(x + 6, y + 6, w - 12, h - 12, pool ? Terrain.Shallow : Terrain.Grass);
    if (!pool) A.rect(x + (w >> 1) - 1, y + 6, 3, h - 12, Terrain.Pavement);
    A.rect(x + (w >> 1) - 1, y, 3, 1, Terrain.Pavement);
    A.rect(x + (w >> 1) - 1, y + h - 1, 3, 1, Terrain.Pavement);
    A.rect(x, y + (h >> 1), 1, 2, Terrain.Pavement);
    A.rect(x + w - 1, y + (h >> 1), 1, 2, Terrain.Pavement);
  };
  const courts: P[] = [{ x: W * 0.13, y: Y(0.79) }, { x: W * 0.48, y: Y(0.61) }, { x: W * 0.7, y: Y(0.93) }, { x: W * 0.79, y: Y(0.56) }];
  courts.forEach((c, k) => court(c.x, c.y, k % 2 ? 25 : 31, k % 2 ? 23 : 21));
  A.anchor('village', W * 0.32, Y(0.8), 16);
  // The coil: one corridor winding in to the queen.
  A.disc(boss.x, boss.y, 28, Terrain.Sand);
  for (let a = 0; a < TAU * 2.75; a += 0.02) {
    const r = 9.5 + (a / TAU) * 6.2;
    A.disc(...xy(polar(boss, a * flip + 0.6, r)), 0.8, Terrain.CarvedWall);
  }
  for (let a = 0.35; a < TAU * 2.6; a += 0.5 / (1 + a * 0.12)) A.set(...xyr(polar(boss, a * flip + 0.6, 6.4 + (a / TAU) * 6.2)), over([Terrain.Sand], Terrain.Pavement));
  // Poison mires.
  A.each((x, y) => {
    if (x > W * 0.5 && A.get(x, y) === Terrain.Grass && A.n(x, y, 7, 34) > 0.6) A.set(x, y, Terrain.Bog);
  });
  A.anchor('arrive', W * 0.06, Y(0.86), 3);
  A.anchor('arrive', W * 0.06, Y(0.05), 3);
  A.anchor('way', W * 0.1, Y(0.7), 2);
  A.anchor('far', W * 0.93, Y(0.94), 3);
  A.anchor('shrine', courts[1]!.x, courts[1]!.y, 3, { god: 'ssethis' });
  A.anchor('lair', courts[3]!.x, courts[3]!.y, 3, { theme: 'ruin' });
  A.place('lair', 4, { x0: 0.55, y0: 0.2, y1: 0.8 }, { theme: 'nest' });
  A.anchor('mark', courts[2]!.x, courts[2]!.y, 3);
  A.place('mark', 4, { x0: 0.4, x1: 0.6 });
  A.place('mark', 4, { x0: 0.6 });
}
function xyr(p: P): [number, number] {
  return [Math.round(p.x), Math.round(p.y)];
}

// ---------------------------------------------------------------- Crypts

/** A city of the dead on a strict plan: a grand avenue, cross streets, quarters of mausoleums, graves, bone plazas and catacombs, split by a ravine. */
function crypts(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Mountain);
  A.ground = Terrain.CaveFloor;
  A.carve = (cur) => (cur === Terrain.Chasm ? Terrain.Bridge : Terrain.CaveFloor);
  const mid = Math.round(H / 2);
  const cap = A.anchor('capital', W * 0.27, mid, 32);
  const boss = A.anchor('boss', W * 0.93, mid, 9);
  const xs = [0.08, 0.27, 0.42, 0.55, 0.68, 0.81].map((f) => Math.round(W * f));
  const ys = [Math.round(H * 0.14), mid, Math.round(H * 0.86)];
  // Quarters between the streets.
  const quarters: { x0: number; y0: number; x1: number; y1: number; kind: number }[] = [];
  let last = -1;
  for (let c = 0; c + 1 < xs.length; c++) {
    for (let r = 0; r + 1 < ys.length; r++) {
      let kind = Math.floor(rng() * 4);
      if (kind === last) kind = (kind + 1) % 4;
      last = kind;
      quarters.push({ x0: xs[c]! + 5, y0: ys[r]! + 5, x1: xs[c + 1]! - 5, y1: ys[r + 1]! - 5, kind });
    }
  }
  for (const q of quarters) {
    const w = q.x1 - q.x0;
    const h = q.y1 - q.y0;
    const cx = (q.x0 + q.x1) / 2;
    const cy = (q.y0 + q.y1) / 2;
    if (q.kind === 0) {
      // Mausoleum rows, all doors south.
      A.rect(q.x0 - 1, q.y0 - 1, w + 2, h + 2, Terrain.CaveFloor);
      for (let y = q.y0 + 1; y + 5 < q.y1; y += 9) for (let x = q.x0 + 1; x + 4 < q.x1; x += 8) if (rng() < 0.9) {
        A.rect(x, y, 5, 4, Terrain.CarvedWall);
        A.rect(x + 2, y + 3, 1, 1, Terrain.Pavement);
        A.rect(x, y + 6, 5, 1, over([Terrain.CaveFloor], Terrain.Pavement));
      }
    } else if (q.kind === 1) {
      // Grave field: slabs in rows on dead grass.
      A.rect(q.x0 - 1, q.y0 - 1, w + 2, h + 2, (_, x, y) => (A.n(x, y, 6, 41) > 0.62 ? Terrain.CaveFloor : Terrain.Moss));
      for (let y = q.y0 + 2; y < q.y1 - 2; y += 4) for (let x = q.x0 + 2; x < q.x1 - 1; x += 3) if (Math.abs(x - cx) > 2 && rng() < 0.86) A.rect(x, y, 1, 2, Terrain.CarvedWall);
    } else if (q.kind === 2) {
      // Bone plaza: rings of white dust, a circle of obelisks, eight rays.
      const R = Math.min(w, h) / 2 + 1;
      A.disc(cx, cy, R, (_, x, y) => (Math.floor(Math.hypot(x - cx, y - cy) / 4) % 2 ? Terrain.CaveFloor : Terrain.Sand));
      for (let k = 0; k < 12; k++) A.disc(...xy(polar({ x: cx, y: cy }, (k / 12) * TAU + 0.13, R * 0.72)), 1, Terrain.CarvedWall);
      A.stroke([{ x: q.x0 - 2, y: cy }, { x: q.x1 + 2, y: cy }], 3, Terrain.Pavement);
      A.stroke([{ x: cx, y: q.y0 - 2 }, { x: cx, y: q.y1 + 2 }], 3, Terrain.Pavement);
    } else {
      // Catacombs: a maze, corridors two wide.
      const S = 4;
      const mw = Math.floor(w / S);
      const mh = Math.floor(h / S);
      const seen = new Uint8Array(mw * mh);
      const st = [[0, 0]];
      seen[0] = 1;
      const cell = (x: number, y: number, dx: number, dy: number) => A.rect(q.x0 + x * S, q.y0 + y * S, 2 + dx * S, 2 + dy * S, Terrain.CaveFloor);
      cell(0, 0, 0, 0);
      while (st.length) {
        const [x, y] = st[st.length - 1] as [number, number];
        const nb = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < mw && y + dy < mh && !seen[(y + dy) * mw + x + dx]);
        if (!nb.length) {
          st.pop();
          continue;
        }
        const [dx, dy] = nb[Math.floor(rng() * nb.length)]!;
        seen[(y + dy) * mw + x + dx] = 1;
        cell(Math.min(x, x + dx), Math.min(y, y + dy), Math.abs(dx), Math.abs(dy));
        st.push([x + dx, y + dy]);
      }
      A.rect(q.x0 - 4, q.y0, 5, 2, Terrain.CaveFloor);
      A.rect(q.x0 + (mw - 1) * S, q.y0 + (mh - 1) * S, 9, 2, Terrain.CaveFloor);
    }
  }
  // Ravine across the plan.
  const rv = A.wander({ x: W * 0.52, y: -4 }, { x: W * 0.6, y: H + 4 }, 26, 34, 42);
  A.stroke(rv, 9, Terrain.CaveFloor);
  A.stroke(rv, 5.5, Terrain.Chasm);
  // Streets last: they bridge the ravine.
  const street = (a: P, b: P, w: number) => A.stroke([a, b], w, (cur) => (cur === Terrain.Chasm ? Terrain.Bridge : Terrain.Pavement));
  xs.forEach((x, k) => street({ x, y: ys[0]! - (k % 2 ? 6 : 0) }, { x, y: ys[2]! + (k % 2 ? 0 : 6) }, 5));
  for (const y of [ys[0]!, ys[2]!]) street({ x: xs[0]!, y }, { x: xs.at(-1)!, y }, 5);
  street({ x: 7, y: mid }, { x: boss.x - 4, y: mid }, 8);
  for (let x = 14; x < boss.x - 14; x += 9) for (const s of [-5, 5]) A.set(x, mid + s, over([Terrain.CaveFloor, Terrain.Moss, Terrain.Sand, Terrain.Mountain], Terrain.CarvedWall));
  // The throne court.
  A.disc(boss.x, boss.y, 17, Terrain.Sand);
  for (let k = 0; k < 16; k++) if (k !== 8) A.disc(...xy(polar(boss, (k / 16) * TAU, 14)), 1.1, Terrain.CarvedWall);
  // Outskirts: rough burial caves north and south of the plan.
  A.each((x, y) => {
    if ((y < ys[0]! - 3 || y > ys[2]! + 3) && A.get(x, y) === Terrain.Mountain && A.n(x, y, 11, 43) > 0.55) A.set(x, y, Terrain.CaveFloor);
  });
  A.anchor('arrive', W * 0.03, mid - 14, 3);
  A.anchor('arrive', W * 0.03, mid + 14, 3);
  A.anchor('far', W * 0.44, H * 0.94, 3);
  A.anchor('way', W * 0.08, mid + 9, 2);
  A.anchor('village', W * 0.48, H * 0.32, 16);
  A.place('shrine', 6, { x0: 0.12, x1: 0.4, on: true }, { god: 'morrigan' });
  A.place('lair', 4, { x0: 0.6, x1: 0.8, y1: 0.45 }, { theme: 'ruin' });
  A.place('lair', 4, { x0: 0.6, x1: 0.9, y0: 0.55 }, { theme: 'ruin' });
  A.place('lair', 4, { x0: 0.4, x1: 0.6, y0: 0.55 }, { theme: 'sewer' });
  for (const [x0, x1] of [[0.02, 0.2], [0.3, 0.5], [0.6, 0.75], [0.75, 0.97]] as const) A.place('mark', 4, { x0, x1 });
}

// ---------------------------------------------------------------- Abyss

/** Angular platforms over lava rifts and black depths, dead-straight spans, sigils cut into every plaza. */
function abyss(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Chasm);
  A.ground = Terrain.CaveFloor;
  A.carve = () => Terrain.Bridge;
  A.each((x, y) => {
    const n = A.n(x, y, 38, 51, 3);
    if (Math.abs(n - 0.5) < 0.055 || n > 0.68) A.set(x, y, Terrain.Lava);
  });
  type Plat = Node & { k: number; rot: number; g: Terrain; sigil: number };
  const cap = A.anchor('capital', W * 0.25, H * 0.5, 32);
  const vil = A.anchor('village', W * 0.55, H * (rng() < 0.5 ? 0.24 : 0.76), 16);
  const boss = A.anchor('boss', W * 0.9, H * 0.5, 10);
  const pl: Plat[] = [
    { x: cap.x, y: cap.y, r: 36, k: 8, rot: Math.PI / 8, g: Terrain.CaveFloor, sigil: 0 },
    { x: vil.x, y: vil.y, r: 21, k: 6, rot: 0, g: Terrain.CaveFloor, sigil: 0 },
    { x: boss.x, y: boss.y, r: 24, k: 5, rot: Math.PI, g: Terrain.CaveFloor, sigil: 5 },
  ];
  for (let k = 0; k < 3000 && pl.length < 34; k++) {
    const r = k < 400 ? A.r(13, 18) : A.r(6, 11);
    const p = { x: A.r(MARGIN + r + 1, W - MARGIN - r - 2), y: A.r(MARGIN + r + 1, H - MARGIN - r - 2) };
    if (pl.some((d) => Math.hypot(d.x - p.x, d.y - p.y) < d.r + r + 6)) continue;
    pl.push({ ...p, r, k: A.ri(4, 8), rot: rng() * TAU, g: rng() < 0.4 ? Terrain.Rocky : Terrain.CaveFloor, sigil: r > 12 ? A.ri(3, 7) : 0 });
  }
  const edges = web(pl, 26, 0.5, rng);
  for (const [a, b] of edges) A.stroke([a, b], 3.2, (cur) => (cur === Terrain.Lava || cur === Terrain.Chasm ? Terrain.Bridge : cur));
  for (const p of pl) {
    A.poly(p.x, p.y, p.r, p.k, p.rot, p.g);
    if (p.r < 9) continue;
    // Spires on the corners.
    for (let k = 0; k < p.k; k++) if (p !== pl[0] && p !== pl[1]) A.disc(...xy(polar(p, p.rot + (k / p.k) * TAU, p.r * 0.93)), p.r > 12 ? 1.6 : 1, Terrain.Mountain);
    if (p.sigil) {
      const R = p.r * 0.68;
      A.ring(p.x, p.y, R - 0.6, R + 0.6, Terrain.Pavement);
      const step = p.sigil === 6 ? 2 : p.sigil >= 5 ? 2 : 1;
      for (let k = 0; k < p.sigil; k++) A.stroke([polar(p, p.rot + (k / p.sigil) * TAU, R), polar(p, p.rot + ((k + step) / p.sigil) * TAU, R)], 1.2, Terrain.Pavement);
      if (p.r > 14) A.disc(p.x, p.y, 1.8, Terrain.Lava);
    }
  }
  for (const [a, b] of edges) A.stroke([a, b], 3.2, (cur) => (cur === Terrain.Mountain ? Terrain.Pavement : cur));
  const small = pl.slice(3).sort((a, b) => a.x - b.x);
  const near = (fx: number, fy: number): Plat => small.reduce((a, b) => (Math.hypot(b.x - fx * W, b.y - fy * H) < Math.hypot(a.x - fx * W, a.y - fy * H) ? b : a));
  const use = (kind: AnchorKind, p: Plat | undefined, r: number, extra: Partial<Anchor> = {}) => {
    if (!p) return;
    small.splice(small.indexOf(p), 1);
    A.anchor(kind, p.x, p.y, r, extra);
  };
  use('arrive', near(0.05, 0.3), 3);
  use('way', near(0.08, 0.6), 2);
  use('far', near(0.75, 0.95), 3);
  use('lair', near(0.5, 0.5), 4, { theme: 'ruin' });
  use('lair', near(0.72, 0.2), 4, { theme: 'cave' });
  use('lair', near(0.75, 0.7), 4, { theme: 'ruin' });
  for (const [x, y] of [[0.1, 0.9], [0.42, 0.9], [0.45, 0.1], [0.95, 0.1]] as const) use('mark', near(x, y), 4);
}

// ---------------------------------------------------------------- Reef

/** Open sea floor: mazes of living coral, ring atolls, kelp meadows, wrecks, and the drop-off along the south-east. */
function reef(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Mountain);
  A.ground = Terrain.Seabed;
  A.carve = (cur) => (cur === Terrain.Chasm ? Terrain.Bridge : cur === Terrain.RootWall ? Terrain.Sand : Terrain.Seabed);
  const drop = (x: number) => H * 0.97 - Math.max(0, x / W - 0.25) * H * 0.34 + (A.n(x, 7, 30, 61) - 0.5) * 34;
  A.each((x, y) => {
    const e = Math.min(x, y, W - x, H - y);
    if (e < 7 + 9 * A.n(x, y, 12, 62)) return;
    const d = y - drop(x);
    if (d > 9) return A.set(x, y, Terrain.Chasm);
    if (d > 5.5) return A.set(x, y, Terrain.Sand);
    if (d > 2.5) return A.set(x, y, Terrain.Current);
    const kelp = A.n(x, y, 24, 63);
    if (kelp > 0.6) return A.set(x, y, Terrain.Moss);
    const zone = A.n(x, y, 34, 64);
    const maze = Math.abs(A.n(x, y, 10, 65, 1) - 0.5);
    const maze2 = Math.abs(A.n(x, y, 10, 66, 1) - 0.5);
    if (zone > 0.5 && (maze < 0.05 || maze2 < 0.028)) return A.set(x, y, Terrain.RootWall);
    A.set(x, y, zone > 0.5 || A.n(x, y, 13, 67) > 0.64 ? Terrain.Sand : Terrain.Seabed);
  });
  // Islands of the shelf hang in the drop-off.
  for (let k = 0; k < 9; k++) {
    const x = A.r(0.45, 0.95) * W;
    A.disc(x, Math.min(H - 14, drop(x) + A.r(18, 40)), A.r(5, 9), Terrain.Seabed, 0.3);
  }
  const vil = A.anchor('village', W * 0.33, H * 0.38, 16);
  const boss = A.anchor('boss', W * 0.87, H * 0.3, 9);
  // Atolls.
  const atoll = (c: P, r: number) => {
    A.disc(c.x, c.y, r + 2, Terrain.Seabed);
    A.disc(c.x, c.y, r - 2, Terrain.Sand);
    const gap = rng() * TAU;
    for (let a = 0; a < TAU; a += 0.05) if (Math.abs(((a - gap + TAU) % (TAU / 2)) - 0.25) > 0.3) A.disc(...xy(polar(c, a, r + 1.5 * Math.sin(a * 5))), 1.5, Terrain.RootWall);
  };
  atoll(boss, 16);
  const atolls: P[] = [];
  for (let k = 0; k < 500 && atolls.length < 5; k++) {
    const p = { x: A.r(0.1, 0.8) * W, y: A.r(0.12, 0.85) * H };
    if (p.y > drop(p.x) - 18 || !A.clear(p.x, p.y, 13, 6) || atolls.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 60)) continue;
    atolls.push(p);
    atoll(p, A.r(9, 13));
  }
  const arr = [A.anchor('arrive', W * 0.06, H * 0.2, 3), A.anchor('arrive', W * 0.07, H * 0.55, 3), A.anchor('arrive', W * 0.1, H * 0.85, 3)];
  A.anchor('far', W * 0.4, H * 0.08, 3);
  A.place('way', 2, { x1: 0.2, gap: 4, score: (x, y) => -Math.hypot(x - arr[1]!.x, y - arr[1]!.y) * 0.3 });
  // Wrecks: hulls broken open amidships; each is a landmark.
  for (let k = 0; k < 3; k++) {
    const s = A.pick(9, { x0: [0.12, 0.4, 0.62][k], x1: [0.38, 0.62, 0.85][k], y0: 0.1, y1: 0.9, gap: 6, score: (x, y) => (y > drop(x) - 14 || atolls.some((q) => Math.hypot(q.x - x, q.y - y) < 24) ? -30 : 0) });
    if (!s) continue;
    const a = rng() * Math.PI;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    A.disc(s.x, s.y, 11, Terrain.Sand, 0.2);
    for (let y = -11; y <= 11; y++) {
      for (let x = -11; x <= 11; x++) {
        const u = x * ux + y * uy;
        const v = -x * uy + y * ux;
        const q = (Math.abs(u) / 10.5) ** 2.4 + (Math.abs(v) / 4) ** 2;
        if (q > 1) continue;
        const rim = q > 0.6;
        A.set(s.x + x, s.y + y, rim && Math.abs(u - 2) > 2 ? Terrain.Wall : Terrain.Floor);
      }
    }
    A.anchor('mark', s.x + Math.round(ux * 2), s.y + Math.round(uy * 2), 1);
  }
  for (const p of atolls.slice(0, 2)) A.anchor('mark', p.x, p.y, 4);
  A.place('lair', 4, { x0: 0.45, x1: 0.7, y1: 0.7 }, { theme: 'cave' });
  A.place('lair', 4, { x0: 0.65, x1: 0.95, y1: 0.75 }, { theme: 'nest' });
}

// ---------------------------------------------------------------- Atlantis

/** The sunken capital: rings of boulevards and ring canals crossed by eight roads, drowned quarters, ruins outside, trenches in the east. */
function atlantis(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Mountain);
  A.ground = Terrain.Seabed;
  A.carve = (cur) => (cur === Terrain.Chasm ? Terrain.Bridge : cur === Terrain.CarvedWall ? Terrain.Floor : Terrain.Seabed);
  const c = A.anchor('capital', W * 0.4, H * 0.5, 32);
  A.each((x, y) => {
    const e = Math.min(x, y, W - x, H - y);
    if (e < 6 + 8 * A.n(x, y, 12, 71)) return;
    A.set(x, y, A.n(x, y, 15, 72) > 0.62 ? Terrain.Sand : Terrain.Seabed);
  });
  // Ruins outside: arcs of old walls, colonnades, foundations.
  for (let k = 0; k < 420; k++) {
    const p = { x: A.r(10, W - 10), y: A.r(10, H - 10) };
    if (Math.hypot(p.x - c.x, p.y - c.y) < 102) continue;
    const kind = rng();
    if (kind < 0.12) {
      const r = A.r(6, 12);
      const a0 = rng() * TAU;
      for (let a = a0; a < a0 + A.r(1.5, 4); a += 0.1) if (rng() < 0.85) A.disc(...xy(polar(p, a, r)), 0.8, Terrain.CarvedWall);
    } else if (kind < 0.3) {
      const w = A.ri(6, 11);
      const h = A.ri(5, 9);
      A.rect(p.x, p.y, w, h, over([Terrain.Seabed, Terrain.Sand], Terrain.Marble));
      A.frame(p.x, p.y, w, h, (cur) => (cur === Terrain.Marble && rng() < 0.6 ? Terrain.CarvedWall : cur));
    } else if (kind < 0.42) {
      const v = rng() < 0.5;
      for (let q = 0; q < A.ri(4, 8); q++) A.set(Math.round(p.x + (v ? 0 : q * 3)), Math.round(p.y + (v ? q * 3 : 0)), Terrain.CarvedWall);
    }
  }
  // Trenches: long scars opening to the east, one of them the Leviathan's.
  const boss = A.anchor('boss', W * 0.92, H * 0.5, 11);
  for (const [f, g] of [[0.12, 0.2], [0.34, 0.42], [0.66, 0.6], [0.9, 0.82]] as const) {
    const pts = A.wander({ x: W * 0.99, y: H * f }, { x: W * 0.71, y: H * g }, 12, 26, 73 + f * 10);
    pts.forEach((p, i) => A.disc(p.x, p.y, 1.5 + 5.5 * (1 - i / pts.length), Terrain.Chasm));
    pts.forEach((p, i) => i % 3 || A.disc(p.x, p.y - 7 * (1 - i / pts.length) - 2, 1.4, over([Terrain.Seabed, Terrain.Sand], Terrain.Current)));
  }
  A.ring(boss.x, boss.y, 13, 19, (cur, x, y) => (Math.abs(y - boss.y) < 3 && x < boss.x ? Terrain.Bridge : Math.abs(cur) >= 0 ? Terrain.Chasm : cur));
  A.disc(boss.x, boss.y, 13, Terrain.Marble);
  // The rings.
  const dirs = 8;
  const off = (x: number, y: number) => {
    const a = Math.atan2(y - c.y, x - c.x);
    const k = Math.round((a / TAU) * dirs);
    return Math.abs(Math.sin(a - (k / dirs) * TAU)) * Math.hypot(x - c.x, y - c.y);
  };
  A.disc(c.x, c.y, 97, (_, x, y) => {
    const d = Math.hypot(x - c.x, y - c.y);
    const spoke = off(x, y) < 2.6;
    const canal = (r0: number, r1: number) => d >= r0 && d < r1;
    if (canal(40, 45) || canal(64, 69) || canal(86, 91)) return spoke ? Terrain.Bridge : Terrain.Chasm;
    if (canal(38, 40) || canal(69, 71)) return spoke ? Terrain.Pavement : Terrain.Current;
    if (canal(33, 38) || canal(45, 49) || canal(60, 64) || canal(82, 86) || canal(91, 97)) return Terrain.Pavement;
    if (spoke) return Terrain.Marble;
    return A.n(x, y, 9, 74) > 0.6 + (0.1 * (c.x - x)) / 90 ? Terrain.Seabed : Terrain.Marble;
  });
  // Quarters: courtyard houses along the rings, more broken in the east.
  for (const [r0, r1] of [[50, 59], [72, 81]] as const) {
    const n = Math.floor((TAU * r0) / 11);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const p = polar(c, a, (r0 + r1) / 2);
      if (off(p.x, p.y) < 7 || rng() < 0.12) continue;
      const broke = 0.12 + 0.3 * Math.max(0, Math.cos(a));
      const w = A.ri(6, 8);
      A.rect(p.x - w / 2, p.y - 3, w, 7, Terrain.Floor);
      A.frame(p.x - w / 2, p.y - 3, w, 7, (cur) => (rng() < broke ? cur : Terrain.CarvedWall));
      A.set(Math.round(p.x), Math.round(p.y) + 3, Terrain.Floor);
    }
  }
  A.anchor('village', W * 0.08, H * 0.18, 16);
  A.anchor('way', W * 0.08, H * 0.5, 2);
  A.anchor('shrine', W * 0.09, H * 0.83, 6, { god: 'thalor' });
  A.place('lair', 4, { x0: 0.66, x1: 0.9, y1: 0.4 }, { theme: 'ruin' });
  A.place('lair', 4, { x0: 0.66, x1: 0.9, y0: 0.6 }, { theme: 'sewer' });
  A.place('lair', 4, { x0: 0.6, x1: 0.78, y0: 0.3, y1: 0.7 }, { theme: 'cave' });
  for (const o of [{ x0: 0.02, x1: 0.2, y0: 0.7 }, { x0: 0.62, x1: 0.75, y1: 0.3 }, { x0: 0.72, x1: 0.95, y0: 0.7 }, { x0: 0.8, x1: 0.97, y1: 0.3 }]) A.place('mark', 4, o);
}

// ---------------------------------------------------------------- Dragonsky

/** The back of a mountain dragon above the clouds: long ridges with a stone spine, ledges with nests, arches from ridge to ridge. */
function dragonsky(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Chasm);
  A.ground = Terrain.Rocky;
  A.carve = (cur) => (cur === Terrain.Mountain ? Terrain.Rocky : Terrain.Bridge);
  const cap = A.anchor('capital', W * 0.34, H * 0.46, 32);
  const vil = A.anchor('village', W * 0.66, H * 0.76, 16);
  const boss = A.anchor('boss', W * 0.92, H * 0.42, 11);
  const lines: P[][] = [
    A.wander({ x: 10, y: H * 0.2 }, { x: W * 0.62, y: H * 0.13 }, 9, 40, 81),
    A.wander({ x: 8, y: H * 0.62 }, { x: W * 0.97, y: H * 0.4 }, 16, 46, 82),
    A.wander({ x: W * 0.12, y: H * 0.9 }, { x: W * 0.9, y: H * 0.8 }, 9, 40, 83),
    A.wander({ x: W * 0.58, y: H * 0.28 }, { x: W * 0.95, y: H * 0.1 }, 8, 30, 84),
  ];
  lines.forEach((pts, li) =>
    pts.forEach((p, i) => {
      const t = i / (pts.length - 1);
      const w = (li === 1 ? 7.5 : 5.5) * (0.55 + 0.9 * A.n(p.x, li * 40, 11, 85)) * Math.min(1, 0.35 + t * 5, 0.35 + (1 - t) * 5);
      A.disc(p.x, p.y, w, (cur, x, y) => (cur === Terrain.Grass ? cur : A.n(x, y, 7, 86) > 0.62 ? Terrain.Grass : Terrain.Rocky), 0.25);
      // Ribs: spurs sticking out on both sides like the bones of a wing.
      if (i % 6 === 3) {
        const q = pts[Math.min(pts.length - 1, i + 1)]!;
        const a = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2 + A.r(-0.35, 0.35);
        for (const s of [0, Math.PI]) if (rng() < 0.75) {
          const len = w + A.r(5, 12);
          for (let d = w * 0.5; d < len; d += 1) A.disc(...xy(polar(p, a + s, d)), Math.max(1, 3 * (1 - d / len) + 0.8), Terrain.Rocky);
        }
      }
    }),
  );
  // The spine: broken crags along the crest.
  lines.forEach((pts, li) => pts.forEach((p, i) => {
    if (A.n(i * 3, li * 50, 9, 87) > 0.42 && A.clear(p.x, p.y, 2, 5)) A.disc(p.x, p.y, 1.1 + 1.7 * A.n(p.x, p.y, 5, 88), Terrain.Mountain);
  }));
  // Ledges: half moons of grass with a nest of sand in a ring of stones.
  const nests: P[] = [];
  for (let k = 0; k < 400 && nests.length < 9; k++) {
    const pts = lines[k % lines.length]!;
    const p = pts[Math.floor(rng() * pts.length)]!;
    const q = polar(p, rng() < 0.5 ? A.r(1.1, 2) : -A.r(1.1, 2), A.r(11, 17));
    if (!A.inside(q.x, q.y, 12) || !A.clear(q.x, q.y, 9, 2) || nests.some((n) => Math.hypot(n.x - q.x, n.y - q.y) < 30)) continue;
    nests.push(q);
    A.disc(q.x, q.y, 8, (cur) => (cur === Terrain.Chasm ? Terrain.Grass : cur), 0.12);
    A.stroke([p, q], 4, wall(Terrain.Rocky));
    A.ring(q.x, q.y, 3.6, 5, (cur, x, y) => ((x * 7 + y * 3) % 5 === 0 ? Terrain.Mountain : Terrain.Rocky));
    A.disc(q.x, q.y, 3.6, Terrain.Sand);
  }
  // Arches between ridges.
  for (const [a, b] of [[0, 1], [1, 2], [1, 3], [0, 3]] as const) {
    for (const f of [0.2, 0.5, 0.8]) {
      const p = lines[a]![Math.floor(f * (lines[a]!.length - 1))]!;
      const q = lines[b]!.reduce((m, z) => (Math.hypot(z.x - p.x, z.y - p.y) < Math.hypot(m.x - p.x, m.y - p.y) ? z : m));
      if (Math.hypot(q.x - p.x, q.y - p.y) < 62) A.stroke(A.bow(p, q, A.r(-4, 4)), 3, over([Terrain.Chasm], Terrain.Bridge));
    }
  }
  // The mother's nest.
  A.disc(boss.x, boss.y, 17, Terrain.Rocky, 0.12);
  A.disc(boss.x, boss.y, 10, Terrain.Sand);
  for (let k = 0; k < 13; k++) if (k !== 6 && k !== 7) A.stroke([polar(boss, (k / 13) * TAU, 13), polar(boss, (k / 13) * TAU + 0.12, 17.5)], 2, Terrain.Mountain);
  A.disc(cap.x, cap.y, 37, wall(Terrain.Rocky), 0.08);
  A.disc(vil.x, vil.y, 20, wall(Terrain.Rocky), 0.1);
  A.anchor('arrive', 14, H * 0.2, 3);
  A.anchor('arrive', 13, H * 0.62, 3);
  A.place('way', 2, { x0: 0.05, x1: 0.2, on: true, gap: 3 });
  A.place('shrine', 6, { x0: 0.45, x1: 0.62, on: true, gap: 3 }, { god: 'vaelor' });
  const free = nests.filter((n) => A.clear(n.x, n.y, 4, 2)).sort((a, b) => b.x - a.x);
  free.slice(0, 2).forEach((n) => A.anchor('lair', n.x, n.y, 4, { theme: 'nest' }));
  free.slice(2, 5).forEach((n) => A.anchor('mark', n.x, n.y, 4));
  A.place('mark', 4, { x0: 0.6, on: true });
  while (A.anchors.filter((a) => a.kind === 'lair').length < 2) if (!A.place('lair', 4, { x0: 0.5 }, { theme: 'cave' })) break;
}

// ---------------------------------------------------------------- Divine and fallen

type Isle = Node & { shape: 'round' | 'square' | 'octagon' | 'garden'; god?: GodId; trial?: GodId };
/** The order of heaven, mirrored on the middle axis: dawn court north, dusk court south. Both realms are drawn from it. */
function heaven(W: number, H: number): { isles: Isle[]; roads: [P, P, number][] } {
  const m = H / 2;
  const isles: Isle[] = [
    { x: W * 0.06, y: m, r: 11, shape: 'octagon' },
    { x: W * 0.27, y: m, r: 37, shape: 'round' },
    { x: W * 0.47, y: m, r: 13, shape: 'square' },
    { x: W * 0.61, y: m, r: 15, shape: 'round' },
    { x: W * 0.75, y: m, r: 13, shape: 'square' },
    { x: W * 0.9, y: m, r: 20, shape: 'octagon' },
  ];
  const roads: [P, P, number][] = [[{ x: W * 0.06, y: m }, { x: W * 0.9, y: m }, 6]];
  const dawn: GodId[] = ['solara', 'thalor', 'sylvara', 'durgrim'];
  const dusk: GodId[] = ['nyxara', 'vaelor', 'morrigan', 'ssethis'];
  for (const [s, gods] of [[-1, dawn], [1, dusk]] as const) {
    const y = m + s * H * 0.27;
    const y2 = m + s * H * 0.42;
    gods.forEach((god, k) => {
      const x = W * (0.4 + 0.14 * k);
      isles.push({ x, y, r: 11, shape: 'octagon', god });
      isles.push({ x: x + W * 0.07, y: y2, r: 9.5, shape: 'round', trial: god });
      roads.push([{ x, y }, { x: x + W * 0.07, y: y2 }, 3]);
      if (k) roads.push([{ x: x - W * 0.14, y }, { x, y }, 4]);
      roads.push([{ x, y }, { x: k ? x + W * (k === 3 ? 0.03 : -0.07) * (k === 1 ? 1 : 1) : x, y: m }, 3]);
    });
    isles.push({ x: W * 0.08, y: m + s * H * 0.29, r: 12, shape: 'garden' }, { x: W * 0.2, y: m + s * H * 0.4, r: 10, shape: 'garden' }, { x: W * 0.95, y: m + s * H * 0.4, r: 10, shape: 'garden' });
    roads.push([{ x: W * 0.06, y: m }, { x: W * 0.08, y: m + s * H * 0.29 }, 3], [{ x: W * 0.08, y: m + s * H * 0.29 }, { x: W * 0.2, y: m + s * H * 0.4 }, 3], [{ x: W * 0.2, y: m + s * H * 0.4 }, { x: W * 0.27, y: m }, 3]);
    roads.push([{ x: W * 0.9, y: m }, { x: W * 0.95, y: m + s * H * 0.4 }, 3]);
  }
  return { isles, roads };
}
function drawIsle(A: Area, o: Isle, rough: number): void {
  if (o.shape === 'square') A.rect(o.x - o.r, o.y - o.r, 2 * o.r + 1, 2 * o.r + 1, Terrain.Marble);
  else if (o.shape === 'octagon') A.poly(o.x, o.y, o.r + 1, 8, Math.PI / 8, Terrain.Marble);
  else A.disc(o.x, o.y, o.r, o.shape === 'garden' ? Terrain.Grass : Terrain.Marble, rough);
  if (o.shape === 'garden') {
    A.ring(o.x, o.y, o.r * 0.45, o.r * 0.6, open(Terrain.Forest));
    A.disc(o.x, o.y, o.r * 0.3, open(Terrain.Shallow));
    A.ring(o.x, o.y, o.r - 1.4, o.r + 0.6, open(Terrain.Marble));
  } else if (o.shape === 'square') {
    // Sunken pool with four planted corners.
    A.rect(o.x - 5, o.y - 5, 11, 11, open(Terrain.Shallow));
    A.rect(o.x - 2, o.y - 5, 5, 11, open(Terrain.Pavement));
    A.rect(o.x - 5, o.y - 2, 11, 5, open(Terrain.Pavement));
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) A.disc(o.x + sx * (o.r - 3), o.y + sy * (o.r - 3), 2.2, open(Terrain.Grass));
  } else if (o.god) {
    for (let k = 0; k < 8; k++) A.disc(...xy(polar(o, (k / 8) * TAU + Math.PI / 8, o.r - 1.6)), 0.8, Terrain.CarvedWall);
    A.ring(o.x, o.y, 4.5, 5.7, open(Terrain.Pavement));
  } else if (o.trial) {
    for (const r of [3, 6]) A.ring(o.x, o.y, r, r + 1.2, open(Terrain.Pavement));
  } else if (o.r < 30) for (const r of [5, 9, 13]) if (r < o.r - 2) A.ring(o.x, o.y, r, r + 1.3, open(Terrain.Pavement));
}

function divine(A: Area): void {
  const { W, H } = A;
  A.fill(Terrain.Chasm);
  A.ground = Terrain.Marble;
  A.carve = () => Terrain.Marble;
  const { isles, roads } = heaven(W, H);
  for (const [a, b, w] of roads) {
    A.stroke([a, b], w, Terrain.Marble);
    if (w > 3) A.stroke([a, b], 1, Terrain.Pavement);
  }
  isles.forEach((o) => drawIsle(A, o, 0));
  const [gate, cap, sq1, hub, sq2, last] = isles as [Isle, Isle, Isle, Isle, Isle, Isle];
  A.anchor('capital', cap.x, cap.y, 32);
  A.anchor('boss', last.x, last.y, 10);
  const gardens = isles.filter((o) => o.shape === 'garden');
  A.anchor('arrive', gate.x - 5, gate.y - 5, 2);
  A.anchor('arrive', gate.x - 5, gate.y + 5, 2);
  A.anchor('way', gate.x + 6, gate.y + 6, 2);
  for (const o of isles) {
    if (o.god) A.anchor('shrine', o.x, o.y, 3, { god: o.god });
    if (o.trial) A.anchor('trial', o.x, o.y, 6, { god: o.trial });
  }
  A.anchor('lair', hub.x, hub.y, 4, { theme: 'ruin' });
  A.anchor('lair', gardens[2]!.x, gardens[2]!.y, 4, { theme: 'ruin' });
  A.anchor('mark', sq1.x, sq1.y - 9, 3);
  A.anchor('mark', sq2.x, sq2.y + 9, 3);
  for (const o of [gardens[1]!, gardens[4]!, gardens[5]!]) A.anchor('mark', o.x, o.y, 4);
  void H;
}

function fallen(A: Area): void {
  const { W, H, rng } = A;
  A.fill(Terrain.Chasm);
  A.ground = Terrain.Marble;
  A.carve = (cur) => (cur === Terrain.Chasm ? Terrain.Bridge : Terrain.Marble);
  // Heaven's plan, shaken: islands slid and torn, half the causeways gone.
  const { isles, roads } = heaven(W, H);
  const key = (p: P) => `${Math.round(p.x)},${Math.round(p.y)}`;
  const moved = new Map<string, P>();
  const slid = isles.map((o) => {
    const k = o.r > 30 ? 5 : 11;
    const n = { ...o, r: o.r > 30 ? 26 : o.r * A.r(0.95, 1.45), x: Math.max(MARGIN + 14, Math.min(W - MARGIN - 16, o.x + A.r(-k, k))), y: Math.max(MARGIN + 13, Math.min(H - MARGIN - 14, o.y + A.r(-k, k))) };
    moved.set(key(o), n);
    return n;
  });
  for (const [a0, b0, w] of roads) {
    const a = moved.get(key(a0)) ?? a0;
    const b = moved.get(key(b0)) ?? b0;
    const pts = A.wander(a, b, 3, 12, 91 + w);
    pts.forEach((p, i) => {
      if (i && A.n(i * 5, a.x + b.y, 9, 92) > 0.4) A.stroke([pts[i - 1]!, p], w, (cur) => (cur === Terrain.Chasm ? Terrain.Marble : cur));
    });
  }
  slid.forEach((o) => {
    drawIsle(A, o, 0.25);
    // Rubble shelves around it.
    for (let k = 0; k < 5; k++) A.disc(...xy(polar(o, rng() * TAU, o.r + A.r(1, 5))), A.r(1.5, 4), over([Terrain.Chasm], rng() < 0.4 ? Terrain.Rocky : Terrain.Marble), 0.4);
  });
  // Drifting shards between the islands.
  for (let k = 0; k < 70; k++) A.disc(A.r(8, W - 8), A.r(8, H - 8), A.r(1.5, 5), over([Terrain.Chasm], rng() < 0.5 ? Terrain.Rocky : Terrain.Marble), 0.45);
  // Cracks through everything.
  for (let k = 0; k < 13; k++) {
    const x = (k / 13) * W * 1.1 - 6;
    const pts = A.wander({ x, y: rng() < 0.5 ? 0 : H }, { x: x + A.r(-60, 60), y: H * A.r(0.3, 0.7) }, 13, 11, 93 + k);
    A.stroke(pts, A.r(1.6, 3), Terrain.Chasm);
  }
  // The rot spreads from the seals: thin in the west, thick in the east.
  const seals = [slid[1]!, slid.find((o) => o.god === 'morrigan')!, slid.find((o) => o.god === 'sylvara')!];
  A.each((x, y) => {
    const near = Math.min(...seals.map((s) => Math.hypot(s.x - x, s.y - y)));
    const rot = A.n(x, y, 15, 94, 3) + 0.22 * (x / W) + 0.16 * Math.max(0, 1 - near / 30);
    if (rot > 0.66 && safeGround(A.get(x, y))) A.set(x, y, Terrain.Corrupt);
    else if (rot > 0.6 && safeGround(A.get(x, y)) && A.n(x, y, 2.5, 95) > 0.74) A.set(x, y, Terrain.Mountain);
  });
  for (let k = 0; k < 260; k++) {
    const p = { x: A.r(8, W - 8), y: A.r(8, H - 8) };
    if (A.get(Math.round(p.x), Math.round(p.y)) !== Terrain.Corrupt) continue;
    A.stroke([p, polar(p, rng() * TAU, A.r(1, 4))], 1, Terrain.Crystal);
  }
  const [gate, , sq1, hub, , last] = slid as [Isle, Isle, Isle, Isle, Isle, Isle];
  (['morvath', 'ishkara', 'belthas'] as const).forEach((f, k) => A.anchor('seal', seals[k]!.x, seals[k]!.y, 6, { fallen: f }));
  A.anchor('boss', last.x, last.y, 10);
  A.anchor('way', gate.x, gate.y, 3);
  A.anchor('altar', gate.x + 8, gate.y - 5, 2);
  A.anchor('far', W * 0.12, H * 0.85, 3);
  A.anchor('lair', hub.x, hub.y, 4, { theme: 'ruin' });
  A.place('lair', 4, { x0: 0.7, on: true }, { theme: 'nest' });
  A.place('lair', 4, { x0: 0.3, x1: 0.65, on: true }, { theme: 'ruin' });
  A.anchor('mark', sq1.x, sq1.y, 4);
  for (const [x0, x1] of [[0.05, 0.3], [0.45, 0.7], [0.75, 0.98]] as const) A.place('mark', 4, { x0, x1, on: true });
  // Cleansing altars: never far from one another.
  for (const [x, y] of [[0.16, 0.25], [0.2, 0.75], [0.42, 0.2], [0.45, 0.82], [0.64, 0.5], [0.8, 0.2], [0.8, 0.8]] as const) A.place('altar', 2, { x0: x - 0.07, x1: x + 0.07, y0: y - 0.15, y1: y + 0.15, on: true, gap: 3 });
}

export const SHAPES: Record<LayerZoneId, (A: Area) => void> = { canopy, ironroot, stonehalls, grotto, serpent, crypts, abyss, reef, atlantis, dragonsky, divine, fallen };
