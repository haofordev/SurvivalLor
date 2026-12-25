/**
 * The ground (outdoors and dungeon floors). Terrain hardly changes after `welcome`, so it is painted once into view-space chunk
 * canvases (screen-aligned rectangles, not tiles), kept in an LRU cache and only blitted per frame.
 *
 * One chunk, in order:
 *  1. colour pass (ImageData at 1/QUART resolution): the terrain classes of the tiles around a pixel are blended with a smooth
 *     3 × 3 kernel whose threshold is shaken by noise, so borders are organic and no tile edge shows. Zone palettes blend the same
 *     way. On top: slow colour drift, undulation shading (light from the upper left), small ledges, wheel ruts, wet sand, foam,
 *     water depth, earth banks and soft shadows beside solid tiles.
 *  2. detail patterns per class (groundArt.ts), masked by the class coverage of pass 1. Image files replace them (docs/ART.md).
 *  3. bridges, lane marks, then upright stamps (tufts, flowers, stones, reeds…) by zone.
 * Water glints, lava glow and bog bubbles are drawn live (drawShimmer).
 */
import { bake, paintClock } from './paintClock';
import { groundArtStamp } from './art/images';
import { glowProp, regionStamp } from './art/floraProps';
import { CURRENT_CELL, Terrain, ZONE_ORDER, ZONES, currentDir } from '../../../shared/index';
import { tileHash } from '../util/color';
import { Cls, NC, RANK, RES, STAMP_VARIANTS, canvasOf, css, darker, detailOf, groundImage, lighter, mixRgb, stampOf, type Stamp, type StampKind } from './groundArt';
import { bridgeMat, isGap, railTile, stoneDeck, ventHole } from './groundFlat';
import { EDGE_ROWS, LAYER_PALS, edgeOf } from './groundLayers';
import { isoMatrix } from './iso';
import { NOISE_CELL, noise } from './noise';
import { LAYER_TERRAIN_RGB, PALETTES, ZONE_TERRAIN_MAP, ZONE_TERRAIN_RGB, zoneGrid, type RGB } from './zonePalette';
import type { ClientWorld } from './world';

export type { RGB } from './zonePalette';

/** Side of a chunk in view units and px. */
const CV = 5;
const CPX = CV * RES;
/** Colour pass: one sample per QUART px. */
const QUART = 3;
const SN = CPX / QUART;
const SPV = SN / CV;
/** Rows computed above the chunk so banks and ledges that start there reach into it. */
const PRE = 8;
/** 96 chunks of 480² px ≈ 88 MB; a wide screen zoomed all the way out shows about 45. */
const MAX_CHUNKS = 96;
/** Chunk building per frame, ms: visible chunks, and the ring around the screen when nothing visible is missing. */
const BUDGET_MS = 9;
const ARRIVE_MS = 32;
const PREFETCH_MS = 4;

const BASE: Record<number, RGB> = {
  [Terrain.Grass]: [98, 142, 62],
  [Terrain.Water]: [44, 98, 142],
  [Terrain.Sand]: [214, 194, 140],
  [Terrain.Forest]: [66, 104, 48],
  [Terrain.Rocky]: [134, 126, 110],
  [Terrain.DungeonFloor]: [78, 72, 84],
  [Terrain.DungeonWall]: [20, 17, 25],
  [Terrain.Mountain]: [96, 88, 78],
  [Terrain.Shallow]: [96, 160, 168],
  [Terrain.Road]: [158, 128, 88],
  [Terrain.Pavement]: [112, 111, 113],
  [Terrain.Floor]: [140, 110, 76],
  [Terrain.Farmland]: [116, 84, 54],
  ...ZONE_TERRAIN_RGB,
  ...LAYER_TERRAIN_RGB,
};
const LOT: RGB = [142, 118, 86];

/** Flat colours per terrain for the minimap / full map. */
export const MAP_COLORS: Record<number, RGB> = {
  [Terrain.Grass]: [96, 150, 64],
  [Terrain.Water]: [50, 100, 156],
  [Terrain.Sand]: [214, 196, 138],
  [Terrain.Forest]: [50, 92, 38],
  [Terrain.Rocky]: [138, 128, 112],
  [Terrain.DungeonFloor]: [104, 96, 112],
  [Terrain.DungeonWall]: [30, 26, 36],
  [Terrain.Mountain]: [92, 84, 76],
  [Terrain.Shallow]: [104, 168, 190],
  [Terrain.Road]: [176, 146, 100],
  [Terrain.Pavement]: [120, 120, 126],
  [Terrain.Floor]: [156, 124, 88],
  [Terrain.Wall]: [64, 60, 64],
  [Terrain.Bridge]: [150, 110, 62],
  [Terrain.BrokenBridge]: [120, 70, 50],
  [Terrain.Farmland]: [128, 96, 58],
  [Terrain.Building]: [150, 84, 62],
  [Terrain.RoomFloor]: [156, 124, 88],
  [Terrain.RoomWall]: [64, 60, 64],
  [Terrain.RoomVoid]: [16, 14, 20],
  ...ZONE_TERRAIN_MAP,
  ...LAYER_TERRAIN_RGB,
};
export const MAP_DEEP_WATER: RGB = [38, 78, 130];

const CLS_OF: number[] = [];
for (const [t, c] of [
  [Terrain.Grass, Cls.Grass], [Terrain.Water, Cls.Water], [Terrain.Sand, Cls.Sand], [Terrain.Forest, Cls.Forest], [Terrain.Rocky, Cls.Rocky],
  [Terrain.DungeonFloor, Cls.Dungeon], [Terrain.DungeonWall, Cls.Void], [Terrain.Mountain, Cls.Rock], [Terrain.Shallow, Cls.Water], [Terrain.Road, Cls.Road],
  [Terrain.Pavement, Cls.Pavement], [Terrain.Floor, Cls.Floor], [Terrain.Wall, Cls.Lot], [Terrain.Bridge, Cls.Water], [Terrain.BrokenBridge, Cls.Water],
  [Terrain.Farmland, Cls.Farm], [Terrain.Lava, Cls.Lava], [Terrain.ZoneGate, Cls.Gate], [Terrain.Bog, Cls.Bog],
  [Terrain.Building, Cls.Lot], [Terrain.RoomFloor, Cls.Floor], [Terrain.RoomWall, Cls.Void], [Terrain.RoomVoid, Cls.Void],
  [Terrain.Chasm, Cls.Chasm], [Terrain.Platform, Cls.Platform], [Terrain.Rail, Cls.Cave], [Terrain.Seabed, Cls.Seabed], [Terrain.AirVent, Cls.Seabed],
  [Terrain.Current, Cls.Current], [Terrain.Crystal, Cls.Cave], [Terrain.RootWall, Cls.Rock], [Terrain.CarvedWall, Cls.Cave], [Terrain.Moss, Cls.Moss],
  [Terrain.CaveFloor, Cls.Cave], [Terrain.Marble, Cls.Marble], [Terrain.Corrupt, Cls.Corrupt],
] as [number, number][]) CLS_OF[t] = c;

/** How much noise shakes the border of a class, and how soft it is. */
const EDGE_NOISE = [0.3, 0.3, 0.3, 0.34, 0.42, 0.42, 0.46, 0.08, 0.3, 0.3, 0.06, 0.05, 0.02, 0.3, 0, 0, 0.3, 0.05, 0.34, 0.4, 0.44, 0.4, 0.03, 0.6];
const EDGE_SOFT = [0.03, 0.09, 0.05, 0.12, 0.1, 0.1, 0.16, 0.05, 0.16, 0.13, 0.04, 0.04, 0.02, 0.12, 0.03, 0.03, 0.03, 0.03, 0.12, 0.2, 0.1, 0.12, 0.02, 0.09];
const PAL_NAMES = Object.keys(PALETTES);
const ZONE_PAL_IDX = ZONE_ORDER.map((z) => PAL_NAMES.indexOf(ZONES[z].palette));

/** Colours by palette index × class (0 = start / dungeon). */
const CLS_RGB: RGB[][] = PAL_NAMES.map((n) => {
  const g = PALETTES[n as keyof typeof PALETTES].ground;
  const of = (t: number): RGB => g[t] ?? BASE[t];
  const grass = of(Terrain.Grass);
  const out: RGB[] = [];
  out[Cls.Water] = of(Terrain.Water);
  out[Cls.Bog] = BASE[Terrain.Bog];
  out[Cls.Lava] = [232, 96, 28];
  out[Cls.Sand] = of(Terrain.Sand);
  out[Cls.Rocky] = of(Terrain.Rocky);
  out[Cls.Grass] = grass;
  out[Cls.Forest] = of(Terrain.Forest);
  out[Cls.Farm] = BASE[Terrain.Farmland];
  out[Cls.Lot] = mixRgb(LOT, of(Terrain.Rocky), 0.25);
  // roads take on the ground of their zone: packed snow, grey ash, pale sand
  out[Cls.Road] = n === 'start' ? BASE[Terrain.Road] : mixRgb(BASE[Terrain.Road], n === 'snow' ? [196, 200, 208] : of(Terrain.Sand), n === 'snow' ? 0.55 : 0.4);
  out[Cls.Pavement] = of(Terrain.Pavement);
  out[Cls.Gate] = [150, 138, 118];
  out[Cls.Floor] = BASE[Terrain.Floor];
  out[Cls.Rock] = darker(of(Terrain.Mountain), 0.06);
  out[Cls.Void] = BASE[Terrain.DungeonWall];
  out[Cls.Dungeon] = BASE[Terrain.DungeonFloor];
  out[Cls.Chasm] = of(Terrain.Mountain);
  out[Cls.Platform] = of(Terrain.Platform);
  out[Cls.Seabed] = of(Terrain.Seabed);
  out[Cls.Current] = mixRgb(of(Terrain.Seabed), [70, 170, 210], 0.42);
  out[Cls.Moss] = of(Terrain.Moss);
  out[Cls.Cave] = of(Terrain.CaveFloor);
  out[Cls.Marble] = of(Terrain.Marble);
  out[Cls.Corrupt] = of(Terrain.Corrupt);
  return out;
});
const SHALLOW_RGB: RGB[] = PAL_NAMES.map((n) => PALETTES[n as keyof typeof PALETTES].ground[Terrain.Shallow] ?? BASE[Terrain.Shallow]);
/** Earth under the water's edge: brown on the surface, the rock of the region below. */
const BANK_RGB: RGB[] = PAL_NAMES.map((n) => (LAYER_PALS.has(n) ? PALETTES[n as keyof typeof PALETTES].ground[Terrain.Mountain]! : [116, 88, 58]));
const IS_LAYER = PAL_NAMES.map((n) => LAYER_PALS.has(n));
const EDGE_OF = PAL_NAMES.map((n) => edgeOf(n));
const SKY = PAL_NAMES.indexOf('sky');
const CANOPY = PAL_NAMES.indexOf('canopy');
const SOLID_LOOK: ReadonlySet<number> = new Set([Terrain.Building, Terrain.CarvedWall, Terrain.Crystal, Terrain.RootWall, Terrain.Wall, Terrain.Mountain]);

export interface ViewRect {
  s: number; // device px per view unit
  ox: number; // device px of the world origin
  oy: number;
  /** Canvas size, device px. */
  cw: number;
  ch: number;
}

// Scratch buffers of the colour pass.
const G = 27;
const gCls = new Uint8Array(G * G);
const gPal = new Uint8Array(G * G);
const gDepth = new Float32Array(G * G);
const gSolid = new Float32Array(G * G);
const cover: (Float32Array | null)[] = [];
let scratch: { c: HTMLCanvasElement; g: CanvasRenderingContext2D; img: ImageData; mask: HTMLCanvasElement; mg: CanvasRenderingContext2D; mi: ImageData; layer: HTMLCanvasElement; lg: CanvasRenderingContext2D } | null = null;

const smooth = (a: number, b: number, x: number): number => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/** Chunk painting times, for tests (ms). */
export const terrainStats = { chunks: 0, ms: 0, max: 0 };

/** A stamp waiting to be painted: a kind of groundArt, or a ready one of the region (st). */
interface Placed {
  x: number;
  y: number;
  k: StampKind | null;
  st?: Stamp;
  v: number;
  pal: number;
  accent: string;
  flip: boolean;
}

export class TerrainLayer {
  private readonly cache = new Map<number, HTMLCanvasElement>();
  private camX = 1e9;
  private camY = 1e9;
  private artStamp = 0;
  /** After a jump, until everything on screen is painted. */
  arriving = true;

  get size(): number {
    return this.cache.size;
  }

  constructor(
    /** Replaced when a new Game takes over the streamed ground. */
    public world: ClientWorld,
    private readonly dungeon = false,
  ) {
    world.ground?.on((x0, y0, x1, y1) => this.invalidateRect(x0, y0, x1, y1));
  }

  /** New ground: drops what was painted next to it while it was unknown. */
  private invalidateRect(x0: number, y0: number, x1: number, y1: number): void {
    const M = 6;
    for (const k of [...this.cache.keys()]) {
      const [cx, cy] = unkey(k);
      const vx = cx * CV;
      const vy = cy * CV;
      if (vx + CV + 2 * (vy + CV) < x0 - M || vx + 2 * vy > x1 + M || 2 * (vy + CV) - vx < y0 - M || 2 * vy - vx - CV > y1 + M) continue;
      this.cache.delete(k);
    }
  }

  /** Drops the chunks showing tile (tx, ty) (terrain patch: a repaired bridge). */
  invalidate(tx: number, ty: number): void {
    const vx = (tx - ty) / 2;
    const vy = (tx + ty + 1) / 4;
    for (let cy = Math.floor((vy - 2) / CV); cy <= Math.floor((vy + 2) / CV); cy++) {
      for (let cx = Math.floor((vx - 3) / CV); cx <= Math.floor((vx + 3) / CV); cx++) this.cache.delete(key(cx, cy));
    }
  }

  /** Blits the chunks that touch the canvas; missing ones are painted within a time budget. Leaves the ground matrix set. */
  draw(ctx: CanvasRenderingContext2D, v: ViewRect): void {
    const stamp = groundArtStamp();
    if (stamp >= 0 && stamp !== this.artStamp) {
      this.artStamp = stamp;
      this.cache.clear();
      this.camX = 1e9; // paint the view at once
    }
    const cs = CV * v.s;
    const cx0 = Math.floor(-v.ox / cs);
    const cy0 = Math.floor(-v.oy / cs);
    const cx1 = Math.floor((v.cw - v.ox) / cs);
    const cy1 = Math.floor((v.ch - v.oy) / cs);
    const t0 = performance.now();
    // first picture of a map or after a jump: more per frame, behind the fade (Renderer.settled)
    const camX = (v.cw / 2 - v.ox) / v.s;
    const camY = (v.ch / 2 - v.oy) / v.s;
    if (Math.hypot(camX - this.camX, camY - this.camY) > 4) {
      this.arriving = true;
      paintClock.arrive();
    }
    const budget = this.arriving ? ARRIVE_MS : BUDGET_MS;
    this.camX = camX;
    this.camY = camY;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    let missing = false;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const x0 = Math.round(cx * cs + v.ox);
        const y0 = Math.round(cy * cs + v.oy);
        const x1 = Math.round((cx + 1) * cs + v.ox);
        const y1 = Math.round((cy + 1) * cs + v.oy);
        const c = this.chunk(cx, cy, performance.now() - t0 < budget);
        if (c) ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0);
        else {
          missing = true;
          const col = this.fallback(cx, cy);
          if (!col) continue; // open void: the backdrop shows
          ctx.fillStyle = col;
          ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
      }
    }
    if (!missing) {
      this.arriving = false;
      // one ring ahead, so walking never shows a missing chunk
      for (let cy = cy0 - 1; cy <= cy1 + 1; cy++) {
        for (let cx = cx0 - 1; cx <= cx1 + 1; cx++) {
          if (cy >= cy0 && cy <= cy1 && cx >= cx0 && cx <= cx1) continue;
          if (performance.now() - t0 > PREFETCH_MS) break;
          this.chunk(cx, cy, true);
        }
      }
    }
    ctx.setTransform(...isoMatrix(v.s, v.ox, v.oy));
  }

  private chunk(cx: number, cy: number, build: boolean): HTMLCanvasElement | null {
    const k = key(cx, cy);
    let c = this.cache.get(k) ?? null;
    if (c) {
      this.cache.delete(k);
      this.cache.set(k, c);
      return c;
    }
    if (!build) return null;
    const t = performance.now();
    c = this.paint(cx, cy);
    const ms = performance.now() - t;
    terrainStats.chunks++;
    terrainStats.ms += ms;
    terrainStats.max = Math.max(terrainStats.max, ms);
    this.cache.set(k, c);
    if (this.cache.size > MAX_CHUNKS) this.cache.delete(this.cache.keys().next().value!);
    return c;
  }

  private fallback(cx: number, cy: number): string | null {
    const vx = (cx + 0.5) * CV;
    const vy = (cy + 0.5) * CV;
    const [cls, pal] = this.tile(Math.floor(vx + 2 * vy), Math.floor(2 * vy - vx));
    return cls === Cls.Chasm ? null : css(CLS_RGB[pal][cls]);
  }

  /** Class and palette of a tile; outside the map the nearest edge tile goes on. */
  private tile(tx: number, ty: number): [number, number] {
    const w = this.world;
    const x = tx < 0 ? 0 : tx >= w.w ? w.w - 1 : tx;
    const y = ty < 0 ? 0 : ty >= w.h ? w.h - 1 : ty;
    if (this.dungeon && (x !== tx || y !== ty)) return [Cls.Void, 0];
    const zg = zoneGrid(w);
    const i = y * w.w + x;
    const pal = zg ? ZONE_PAL_IDX[zg[i]] : 0;
    const t = w.terrain[i];
    let c = CLS_OF[t] ?? Cls.Grass;
    if (IS_LAYER[pal]) {
      if (t === Terrain.Bridge || t === Terrain.BrokenBridge) c = this.beside(x, y, true);
      else if (t === Terrain.Building || t === Terrain.CarvedWall || t === Terrain.Crystal || (t === Terrain.RootWall && pal === CANOPY)) c = this.beside(x, y, false);
    }
    if (c === Cls.Gate && pal === SKY) c = Cls.Sand; // the beach ring of the sky islands
    return [c, pal];
  }

  /** Layers: what a bridge crosses (the void, lava or water next to it), or the ground a building or wall block stands on. */
  private beside(tx: number, ty: number, bridge: boolean): number {
    const w = this.world;
    let land = -1;
    for (let d = 1; d <= 3; d++) {
      for (const [dx, dy] of [[0, d], [d, 0], [-d, 0], [0, -d], [d, d], [-d, -d]]) {
        if (!w.inBounds(tx + dx, ty + dy)) continue;
        const t = w.terrain[(ty + dy) * w.w + tx + dx];
        if (bridge) {
          if (t === Terrain.Chasm) return Cls.Chasm;
          if (t === Terrain.Lava) return Cls.Lava;
          if (t === Terrain.Water || t === Terrain.Shallow) return Cls.Water;
        } else if (t === Terrain.Chasm || t === Terrain.Water || t === Terrain.Lava) continue;
        if (land < 0 && t !== Terrain.Bridge && t !== Terrain.BrokenBridge && !SOLID_LOOK.has(t)) land = CLS_OF[t] ?? -1;
      }
      if (!bridge && land >= 0) break;
    }
    return land < 0 ? Cls.Cave : land;
  }

  private paint(cx: number, cy: number): HTMLCanvasElement {
    const w = this.world;
    const [c, g] = canvasOf(CPX, CPX);
    if (!scratch) {
      const [sc, sg] = canvasOf(SN, SN);
      const [mc, mg] = canvasOf(SN, SN);
      const [lc, lg] = canvasOf(CPX, CPX);
      scratch = { c: sc, g: sg, img: sg.createImageData(SN, SN), mask: mc, mg, mi: mg.createImageData(SN, SN), layer: lc, lg };
    }
    const S = scratch;
    const vx0 = cx * CV;
    const vy0 = cy * CV;
    // tiles around the chunk
    const gx0 = Math.floor(vx0 + 2 * vy0) - 6;
    const gy0 = Math.floor(2 * vy0 - vx0 - CV) - 6;
    let anySolid = false;
    let anyWater = false;
    let anyVoid = false;
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const i = y * G + x;
        const [cls, pal] = this.tile(gx0 + x, gy0 + y);
        gCls[i] = cls;
        gPal[i] = pal;
        const t = w.inBounds(gx0 + x, gy0 + y) ? w.terrain[(gy0 + y) * w.w + gx0 + x] : -1;
        gDepth[i] = cls === Cls.Water ? (t === Terrain.Shallow ? 0.9 : 9) : 0;
        gSolid[i] = t === Terrain.Mountain || t === Terrain.CarvedWall || t === Terrain.RootWall ? 1 : t === Terrain.Crystal ? 0.6 : t === Terrain.Wall || t === Terrain.Building || (this.dungeon && cls === Cls.Void) ? 0.85 : 0;
        if (gSolid[i]) anySolid = true;
        if (cls === Cls.Water) anyWater = true;
        if (cls === Cls.Chasm) anyVoid = true;
      }
    }
    if (anyWater) {
      // distance to land (or to a ford), two chamfer passes
      for (let y = 1; y < G; y++) for (let x = 1; x < G - 1; x++) {
        const i = y * G + x;
        if (gDepth[i] > 0.9) gDepth[i] = Math.min(gDepth[i], gDepth[i - 1] + 1, gDepth[i - G] + 1, gDepth[i - G - 1] + 1.4, gDepth[i - G + 1] + 1.4);
      }
      for (let y = G - 2; y >= 0; y--) for (let x = G - 2; x >= 1; x--) {
        const i = y * G + x;
        if (gDepth[i] > 0.9) gDepth[i] = Math.min(gDepth[i], gDepth[i + 1] + 1, gDepth[i + G] + 1, gDepth[i + G + 1] + 1.4, gDepth[i + G - 1] + 1.4);
      }
    }

    this.colours(S.img.data, vx0, vy0, gx0, gy0, anySolid, anyWater, anyVoid);
    S.g.putImageData(S.img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'medium';
    g.drawImage(S.c, 0, 0, SN, SN, 0, 0, CPX, CPX);

    // details per class and palette
    for (let m = 0; m < cover.length; m++) {
      const cov = cover[m];
      if (!cov) continue;
      const cls = (m % NC) as Cls;
      const pal = (m / NC) | 0;
      if (cls === Cls.Void || cls === Cls.Chasm) continue;
      let min = 1;
      let max = 0;
      for (let i = 0; i < cov.length; i += 7) {
        if (cov[i] < min) min = cov[i];
        if (cov[i] > max) max = cov[i];
      }
      if (max < 0.05) continue;
      const img = groundImage(cls, PAL_NAMES[pal]);
      const d = img ? null : detailOf(`${cls}/${pal}`, cls, CLS_RGB[pal][cls], PAL_NAMES[pal]);
      if (!img && !d) continue;
      const full = min > 0.95;
      const lg = full ? g : S.lg;
      if (!full) {
        lg.globalCompositeOperation = 'source-over';
        lg.clearRect(0, 0, CPX, CPX);
      }
      lg.save();
      const p = lg.createPattern(img ?? d!.c, 'repeat')!;
      if (img || d!.iso) {
        const k = 8 / (img ? img.naturalWidth : d!.c.width);
        const h = RES / 2;
        p.setTransform(new DOMMatrix([h * k, (h / 2) * k, -h * k, (h / 2) * k, -vx0 * RES, -vy0 * RES]));
      } else p.setTransform(new DOMMatrix([1, 0, 0, 1, -mod(cx * CPX, d!.c.width), -mod(cy * CPX, d!.c.height)]));
      lg.fillStyle = p;
      lg.fillRect(0, 0, CPX, CPX);
      lg.restore();
      if (full) continue;
      const md = S.mi.data;
      for (let i = 0, j = 3; i < cov.length; i++, j += 4) md[j] = cov[i] * 255;
      S.mg.putImageData(S.mi, 0, 0);
      lg.globalCompositeOperation = 'destination-in';
      lg.drawImage(S.mask, 0, 0, CPX, CPX);
      g.drawImage(S.layer, 0, 0);
    }

    g.setTransform(RES / 2, RES / 4, -RES / 2, RES / 4, -vx0 * RES, -vy0 * RES);
    this.flatThings(g, gx0, gy0);
    g.setTransform(1, 0, 0, 1, -vx0 * RES, -vy0 * RES);
    this.stamps(g, gx0, gy0, vx0, vy0);
    return bake(c);
  }

  /** The colour pass: fills `out` (SN × SN RGBA) and `cover` (coverage per class + palette). */
  private colours(out: Uint8ClampedArray, vx0: number, vy0: number, gx0: number, gy0: number, anySolid: boolean, anyWater: boolean, anyVoid: boolean): void {
    cover.length = 0;
    const dungeon = this.dungeon;
    const cw = new Float32Array(NC);
    const cr = new Float32Array(NC);
    const cg = new Float32Array(NC);
    const cb = new Float32Array(NC);
    const pw = new Float32Array(3);
    const bankLeft = new Float32Array(SN);
    const bankSize = new Float32Array(SN);
    const wasHigh = new Uint8Array(SN);
    const ledge = new Float32Array(SN);
    const present: number[] = [];
    // chasm: rows since the rim above, and the look of the land there
    const voidRows = new Float32Array(SN).fill(99);
    const rimPal = new Uint8Array(SN);
    const pre = anyVoid ? EDGE_ROWS : PRE;
    for (let row = -pre; row < SN; row++) {
      const vy = vy0 + (row + 0.5) / SPV;
      for (let col = 0; col < SN; col++) {
        const vx = vx0 + (col + 0.5) / SPV;
        const x = vx + 2 * vy;
        const y = 2 * vy - vx;
        const tx = Math.floor(x);
        const ty = Math.floor(y);
        const fx = x - tx - 0.5;
        const fy = y - ty - 0.5;
        const wx0 = 0.5 * (0.5 - fx) * (0.5 - fx);
        const wx1 = 0.75 - fx * fx;
        const wx2 = 1 - wx0 - wx1;
        const wy0 = 0.5 * (0.5 - fy) * (0.5 - fy);
        const wy1 = 0.75 - fy * fy;
        const wy2 = 1 - wy0 - wy1;
        const c0 = (ty - gy0) * G + tx - gx0;
        present.length = 0;
        let depth = 0;
        let pal0 = gPal[c0];
        let mixedPal = false;
        for (let j = -1; j <= 1; j++) {
          const wyj = j < 0 ? wy0 : j ? wy2 : wy1;
          for (let i = -1; i <= 1; i++) {
            const k = c0 + j * G + i;
            const q = wyj * (i < 0 ? wx0 : i ? wx2 : wx1);
            const cls = gCls[k];
            const pal = gPal[k];
            if (pal !== pal0) mixedPal = true;
            const col3 = CLS_RGB[pal][cls];
            if (cw[cls] === 0) present.push(cls);
            cw[cls] += q;
            cr[cls] += q * col3[0];
            cg[cls] += q * col3[1];
            cb[cls] += q * col3[2];
            depth += q * gDepth[k];
          }
        }
        // slow drift, medium patches, fine grain
        const macro = noise(x * (NOISE_CELL / 11), y * (NOISE_CELL / 11));
        const mid = noise(x * (NOISE_CELL / 2.6) + 77, y * (NOISE_CELL / 2.6) + 31);
        const edge = noise(x * (NOISE_CELL / 0.9) + 19, y * (NOISE_CELL / 0.9) + 143) * 0.65 + mid * 0.35 - 0.5;

        let r = 0;
        let gg = 0;
        let b = 0;
        let rem = 1;
        let shoreS = 0;
        let land = Cls.Grass as number;
        let landW = 0;
        // water first: its own border, everything else is land on top of it
        const ww = cw[Cls.Water];
        let water = 0;
        if (ww > 0) {
          shoreS = present.length === 1 ? 1 : ww + edge * EDGE_NOISE[Cls.Water];
          water = smooth(0.5 - EDGE_SOFT[0], 0.5 + EDGE_SOFT[0], shoreS);
          rem -= water;
        }
        // then the void: nothing is painted there, the backdrop shows through
        const vw = cw[Cls.Chasm];
        let open = 0;
        if (vw > 0) {
          open = present.length === 1 ? 1 : smooth(0.47, 0.53, vw + edge * 0.3);
          water *= 1 - open;
          rem = 1 - open - water;
        }
        let cum = 1 - ww - vw;
        let roadLevel = 0;
        if (rem > 0) {
          present.sort((p, q) => RANK[q] - RANK[p]);
          for (const cls of present) {
            if (cls === Cls.Water || cls === Cls.Chasm) continue;
            const wk = cw[cls];
            if (wk > landW) {
              landW = wk;
              land = cls;
            }
            let a = 1;
            if (cum - wk > 1e-4) a = smooth(0.5 - EDGE_SOFT[cls], 0.5 + EDGE_SOFT[cls], wk / cum + edge * EDGE_NOISE[cls]);
            if (cls === Cls.Road) roadLevel = (wk / Math.max(cum, 1e-4)) * a;
            cum -= wk;
            const cov = a * rem;
            if (cov > 0.003) {
              const f = cov / wk;
              r += cr[cls] * f;
              gg += cg[cls] * f;
              b += cb[cls] * f;
              if (row >= 0) {
                const at = row * SN + col;
                if (!mixedPal) put(cls + pal0 * NC, at, cov);
                else {
                  // split between the palettes around
                  let p1 = -1;
                  pw[0] = pw[1] = 0;
                  for (let k9 = 0; k9 < 9; k9++) {
                    const k = c0 + ((k9 / 3) | 0) * G - G + (k9 % 3) - 1;
                    if (gCls[k] !== cls) continue;
                    if (gPal[k] === pal0) pw[0]++;
                    else {
                      p1 = gPal[k];
                      pw[1]++;
                    }
                  }
                  const t = pw[0] / Math.max(1, pw[0] + pw[1]);
                  if (t > 0) put(cls + pal0 * NC, at, cov * t);
                  if (p1 >= 0) put(cls + p1 * NC, at, cov * (1 - t));
                }
              }
            }
            rem -= cov;
            if (rem < 0.003) break;
          }
        }
        for (const cls of present) cw[cls] = cr[cls] = cg[cls] = cb[cls] = 0;

        const soft = land === Cls.Grass || land === Cls.Forest || land === Cls.Sand || land === Cls.Rocky || land === Cls.Moss || land === Cls.Cave || land === Cls.Seabed || land === Cls.Corrupt;
        const landA = 1 - water - open;
        if (!dungeon && landA > 0) {
          // rolling ground: light comes from the upper left of the screen (world −x)
          const h1 = noise((x - 0.5) * (NOISE_CELL / 5) + 40, (y + 0.1) * (NOISE_CELL / 5) + 9);
          const h2 = noise((x + 0.5) * (NOISE_CELL / 5) + 40, (y - 0.1) * (NOISE_CELL / 5) + 9);
          const roll = (h2 - h1) * (soft ? 0.42 : 0.16);
          let f = 1 + roll + (macro - 0.5) * 0.2 + (mid - 0.5) * (soft ? 0.17 : 0.1);
          if (land === Cls.Grass || land === Cls.Forest) {
            // warm dry patches against cool lush ones
            const warm = (macro - 0.5) * 26 + (mid - 0.5) * 12;
            r += warm * landA;
            b -= warm * 0.45 * landA;
          }
          // small ledges where the rolling ground steps down toward the viewer
          if (soft) {
            const hi = (h1 + h2) * 0.5 > 0.6 ? 1 : 0;
            if (!hi && wasHigh[col]) ledge[col] = 1;
            wasHigh[col] = hi;
            if (ledge[col] > 0) {
              const near = landW > 0.93 ? 1 : 0;
              f *= 1 - 0.26 * ledge[col] * near;
              ledge[col] -= 0.24;
            } else if (hi) f *= 1.035;
          } else wasHigh[col] = 0;
          if (roadLevel > 0.5) {
            // worn middle, two ruts, darker damp border
            const rut = Math.max(0, 1 - Math.abs(roadLevel - 0.79) / 0.07) * (0.6 + mid * 0.6);
            f *= 1 - rut * 0.16 + (roadLevel > 0.9 ? 0.05 : 0);
            f *= 1 - 0.14 * (1 - smooth(0.5, 0.64, roadLevel));
          }
          r *= 1 + (f - 1) * landA;
          gg *= 1 + (f - 1) * landA;
          b *= 1 + (f - 1) * landA;
        } else if (dungeon) {
          const f = 1 + (macro - 0.5) * 0.3 + (mid - 0.5) * 0.22;
          r *= f;
          gg *= f;
          b *= f;
        }

        if (anyWater) {
          if (shoreS > 0.16 && landA > 0) {
            // damp earth and wet sand along the water line
            const t = smooth(0.16, 0.5, shoreS) * landA;
            const wet = land === Cls.Sand ? 0.3 : 0.34;
            r *= 1 - wet * t;
            gg *= 1 - wet * 0.92 * t;
            b *= 1 - wet * 0.72 * t;
          }
          if (landA > 0.5) bankSize[col] = shoreS > 0 || row < 0 ? (land === Cls.Sand ? 1.6 : land === Cls.Road ? 2.5 : 5.4) : bankSize[col];
          if (water > 0) {
            const wc = CLS_RGB[pal0][Cls.Water];
            const sc = SHALLOW_RGB[pal0];
            const d = Math.min(1, Math.max(0, (depth - 0.55 + (mid - 0.5) * 0.7) / 2.6));
            const dd = Math.sqrt(d);
            let wr = sc[0] + (wc[0] - sc[0]) * dd;
            let wg = sc[1] + (wc[1] - sc[1]) * dd;
            let wb = sc[2] + (wc[2] - sc[2]) * dd;
            // the bottom shows through near the shore
            const bed = (1 - smooth(0.5, 0.95, shoreS)) * 0.34;
            wr += (186 - wr) * bed;
            wg += (172 - wg) * bed;
            wb += (124 - wb) * bed;
            const f = 1 + (macro - 0.5) * 0.12 - d * 0.16;
            wr *= f;
            wg *= f;
            wb *= f;
            // foam: a broken line at the edge and a fainter one further out
            const br = edge + 0.5;
            const foam = Math.max((1 - smooth(0.015, 0.06, Math.abs(shoreS - 0.55))) * (0.2 + br * 0.55), (1 - smooth(0.006, 0.026, Math.abs(shoreS - 0.72))) * smooth(0.45, 0.65, br) * 0.45);
            wr += (240 - wr) * foam;
            wg += (248 - wg) * foam;
            wb += (250 - wb) * foam;
            // earth face of the bank under land that lies up-screen
            const bs = bankSize[col];
            const bl = bankLeft[col];
            if (bs > 0 && bl < bs) {
              const t = bl / bs;
              const k = (0.95 - t * 0.5) * (0.85 + mid * 0.3);
              const a = (1 - smooth(0.75, 1, t)) * 0.96;
              const bank = BANK_RGB[pal0];
              wr += (bank[0] * k - wr) * a;
              wg += (bank[1] * k - wg) * a;
              wb += (bank[2] * k - wb) * a;
            } else if (bl < bs + 6 && bs > 2) {
              const a = 0.3 * (1 - (bl - bs) / 6);
              wr *= 1 - a;
              wg *= 1 - a;
              wb *= 1 - a * 0.8;
            }
            r += wr * water;
            gg += wg * water;
            b += wb * water;
            if (row >= 0) put(Cls.Water + pal0 * NC, row * SN + col, water * smooth(0.5, 0.8, shoreS));
          }
          bankLeft[col] = water > 0.5 ? bankLeft[col] + 1 : 0;
          if (row === -pre && water > 0.5) bankLeft[col] = 99;
        }

        if (anySolid) {
          // soft contact shadow on the side away from the light (world +x), a little on every side
          const s1 = solidAt(x - 0.75, y - 0.1, gx0, gy0);
          const s2 = solidAt(x, y, gx0, gy0);
          const sh = 1 - Math.min(0.46, s1 * 0.4 + s2 * 0.16);
          r *= sh;
          gg *= sh;
          b *= sh + (1 - sh) * 0.12;
        }
        let alpha = 1;
        if (anyVoid) {
          if (open < 0.5) {
            voidRows[col] = 0;
            rimPal[col] = pal0;
          } else voidRows[col]++;
          if (open > 0) {
            // the cliff under a rim that lies up-screen
            const E = EDGE_OF[rimPal[col]];
            const vr = voidRows[col];
            // hanging rock: long teeth and gaps; built edges end straight
            const tooth = noise((x - y) * 9 + 31, 4.5) * 0.6 + noise((x - y) * 26 + 7, 2.2) * 0.4;
            const len = E.rows * (1 - E.ragged * (0.25 + tooth * 0.75));
            const fa = vr < 90 ? (1 - smooth(len - (E.ragged > 0.5 ? 2 : 7), len, vr)) * open : 0;
            const t = Math.min(1, vr / E.rows);
            const strata = noise((x - y) * 5 + 40, (vr + tooth * 10) * 0.9) - 0.5;
            const crack = noise((x - y) * 30 + 11, vr * 0.35) - 0.5;
            const k = Math.max(0, Math.min(1.1, (1 - t * 0.9) * (0.92 + strata * 0.5) - (crack < -0.22 ? 0.22 : 0)));
            let er = E.b[0] + (E.a[0] - E.b[0]) * k;
            let eg = E.b[1] + (E.a[1] - E.b[1]) * k;
            let eb = E.b[2] + (E.a[2] - E.b[2]) * k;
            if (vr < 2.5) {
              er *= 0.55;
              eg *= 0.55;
              eb *= 0.55;
            } else if (E.rim && vr < 5) {
              er += (E.rim[0] - er) * 0.7;
              eg += (E.rim[1] - eg) * 0.7;
              eb += (E.rim[2] - eb) * 0.7;
            }
            // r, gg, b hold the land × its coverage; back to a straight colour + alpha
            alpha = 1 - open + fa;
            if (alpha > 0.002) {
              r = (r + er * fa) / alpha;
              gg = (gg + eg * fa) / alpha;
              b = (b + eb * fa) / alpha;
            }
          }
        }
        if (row < 0) continue;
        const o = (row * SN + col) * 4;
        out[o] = r;
        out[o + 1] = gg;
        out[o + 2] = b;
        out[o + 3] = alpha * 255;
      }
    }
  }

  /** Bridges, lane marks and door mats: flat things in the ground matrix (tile units). */
  private flatThings(g: CanvasRenderingContext2D, gx0: number, gy0: number): void {
    const w = this.world;
    const at = (tx: number, ty: number): number => (w.inBounds(tx, ty) ? w.terrain[ty * w.w + tx] : -1);
    for (let ty = gy0 + 3; ty < gy0 + G - 3; ty++) {
      for (let tx = gx0 + 3; tx < gx0 + G - 3; tx++) {
        const t = at(tx, ty);
        if (t === Terrain.Bridge || t === Terrain.BrokenBridge) this.bridge(g, tx, ty, t === Terrain.BrokenBridge, at);
        else if (t === Terrain.Rail) railTile(g, tx, ty, at);
        else if (t === Terrain.AirVent) ventHole(g, tx, ty);
        else if (t === Terrain.Pavement && !IS_LAYER[gPal[(ty - gy0) * G + tx - gx0]]) {
          const pav = (dx: number, dy: number): boolean => at(tx + dx, ty + dy) === Terrain.Pavement;
          if (((tx + ty) & 3) < 2 && pav(-1, 0) && pav(1, 0) && pav(0, -1) && pav(0, 1)) {
            g.fillStyle = 'rgba(232,220,160,0.34)';
            if (ty % 6 === 3) g.fillRect(tx + 0.12, ty + 0.46, 0.7, 0.08);
            else if (tx % 6 === 3) g.fillRect(tx + 0.46, ty + 0.12, 0.08, 0.7);
          }
        }
      }
    }
  }

  private bridge(g: CanvasRenderingContext2D, tx: number, ty: number, broken: boolean, at: (x: number, y: number) => number): void {
    const pal = this.tile(tx, ty)[1];
    const layer = IS_LAYER[pal];
    const mat = bridgeMat(PAL_NAMES[pal]);
    const over = layer && this.beside(tx, ty, true) === Cls.Chasm;
    const deck = (dx: number, dy: number): boolean => {
      const o = at(tx + dx, ty + dy);
      return o === Terrain.Bridge || o === Terrain.BrokenBridge;
    };
    const way = (dx: number, dy: number): boolean => {
      const o = at(tx + dx, ty + dy);
      return deck(dx, dy) || (layer ? !isGap(o) : o === Terrain.Road || o === Terrain.Pavement);
    };
    const alongX = (way(-1, 0) || way(1, 0)) && !(way(0, -1) && way(0, 1) && !(way(-1, 0) && way(1, 0)));
    g.save();
    if (!alongX) g.transform(0, 1, 1, 0, 0, 0); // draw along x always; swap the axes otherwise
    const x = alongX ? tx : ty;
    const y = alongX ? ty : tx;
    const side = (d: number): boolean => (alongX ? deck(0, d) : deck(d, 0));
    // shadow on the water and the dark side beam under the near edge
    if (!side(1)) {
      if (!over) {
        g.fillStyle = 'rgba(8,20,34,0.42)';
        g.fillRect(x, y + 1, 1, 0.4);
      }
      g.fillStyle = layer ? mat.side : '#4a3220';
      g.fillRect(x, y + 0.98, 1.01, mat.stone ? 0.3 : 0.16);
    }
    g.fillStyle = mat.gap;
    if (!broken) g.fillRect(x, y, 1.01, 1);
    if (mat.stone && !broken) stoneDeck(g, x, y, tx, ty, mat.top);
    else for (let k = 0; k < 5; k++) {
      if (broken && tileHash(tx * 5 + k, ty * 3 + k) < 0.45) continue;
      const n = tileHash(tx * 3 + k, ty * 7);
      const col: RGB = broken ? [94, 74, 54] : mat.top;
      g.fillStyle = css(n < 0.5 ? darker(col, n * 0.3) : lighter(col, (n - 0.5) * 0.24));
      const off = broken ? (n - 0.5) * 0.24 : 0;
      g.fillRect(x + k * 0.2 + 0.012, y + off + 0.01, 0.176, 0.98);
      g.fillStyle = 'rgba(255,236,200,0.2)';
      g.fillRect(x + k * 0.2 + 0.012, y + off + 0.01, 0.03, 0.98);
    }
    for (const d of [-1, 1]) {
      if (side(d) || broken) continue;
      const yy = d < 0 ? y + 0.02 : y + 0.88;
      g.fillStyle = mat.side;
      g.fillRect(x, yy, 1.01, 0.1);
      g.fillStyle = mat.edge;
      g.fillRect(x, yy, 1.01, 0.035);
    }
    g.restore();
  }

  private stamps(g: CanvasRenderingContext2D, gx0: number, gy0: number, vx0: number, vy0: number): void {
    const w = this.world;
    const list: Placed[] = [];
    for (let j = 2; j < G - 2; j++) {
      for (let i = 2; i < G - 2; i++) {
        const tx = gx0 + i;
        const ty = gy0 + j;
        if (!w.inBounds(tx, ty)) continue;
        const cvx = (tx - ty) / 2;
        const cvy = (tx + ty + 1) / 4;
        if (cvx < vx0 - 1.2 || cvx > vx0 + CV + 1.2 || cvy < vy0 - 0.8 || cvy > vy0 + CV + 1) continue;
        const at = j * G + i;
        const cls = gCls[at];
        const pal = gPal[at];
        if (IS_LAYER[pal]) {
          this.regionStamps(list, tx, ty, pal);
          continue;
        }
        const near = (c: number): boolean => gCls[at - 1] === c || gCls[at + 1] === c || gCls[at - G] === c || gCls[at + G] === c;
        const lush = noise(tx * (NOISE_CELL / 6) + 11, ty * (NOISE_CELL / 6) + 57);
        const n = cls === Cls.Grass || cls === Cls.Forest ? (lush > 0.55 ? 3 : 2) : 1;
        for (let q = 0; q < n; q++) {
          const h = tileHash(tx * 3 + q * 101, ty * 5 + q * 37);
          const h2 = tileHash(tx * 7 + q * 13, ty * 11 + 5);
          const k = pickStamp(cls, PAL_NAMES[pal], h, h2, lush, near);
          if (!k) continue;
          const ox = tileHash(tx + q * 31, ty * 17) * 0.8 + 0.1;
          const oy = tileHash(tx * 19, ty + q * 29) * 0.8 + 0.1;
          const fl = PALETTES[PAL_NAMES[pal] as keyof typeof PALETTES].flowers;
          // flowers of one colour stand together
          const fi = fl ? Math.floor(noise(tx * 1.3, ty * 1.3 + 90) * 2.99) % fl.length : 0;
          list.push({ x: ((tx + ox - ty - oy) / 2) * RES, y: ((tx + ox + ty + oy) / 4) * RES, k, v: Math.floor(h2 * 97) % STAMP_VARIANTS, pal, accent: fl ? fl[fi] : '#ffffff', flip: h2 * 7 % 1 > 0.5 });
        }
      }
    }
    list.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const s of list) {
      const st = s.st ?? stampOf(s.k!, s.v, `${s.pal}${s.k === 'flower' ? s.accent : ''}`, CLS_RGB[s.pal][Cls.Grass], s.accent);
      if (s.flip && !(!s.k || s.k === 'stone' || s.k === 'pebbles' || s.k === 'rubble')) {
        g.save();
        g.translate(Math.round(s.x), Math.round(s.y));
        g.scale(-1, 1);
        g.drawImage(st.c, -st.ax, -st.ay);
        g.restore();
      } else g.drawImage(st.c, Math.round(s.x - st.ax), Math.round(s.y - st.ay));
    }
  }

  /** Small things of the layer regions (art/floraProps.ts). */
  private regionStamps(list: Placed[], tx: number, ty: number, pal: number): void {
    const w = this.world;
    const ter = w.terrain[ty * w.w + tx] as Terrain;
    if (ter === Terrain.Chasm || ter === Terrain.Bridge || ter === Terrain.Rail || ter === Terrain.Lava || ter === Terrain.AirVent || SOLID_LOOK.has(ter)) return;
    const name = PAL_NAMES[pal];
    const add = (st: Stamp, x: number, y: number): void => {
      list.push({ x: ((x - y) / 2) * RES, y: ((x + y) / 4) * RES, k: null, st, v: 0, pal, accent: '', flip: false });
    };
    const glow = glowProp(name, ter, w.hash[ty * w.w + tx]);
    if (glow) return add(glow.stamp, tx + 0.5, ty + 0.5);
    const lush = noise(tx * (NOISE_CELL / 6) + 11, ty * (NOISE_CELL / 6) + 57);
    const n = ter === Terrain.Grass || ter === Terrain.Forest || ter === Terrain.Moss ? (lush > 0.55 ? 3 : 2) : 1;
    for (let q = 0; q < n; q++) {
      const st = regionStamp(name, ter, tileHash(tx * 3 + q * 101, ty * 5 + q * 37), tileHash(tx * 7 + q * 13, ty * 11 + 5), lush);
      if (st) add(st, tx + tileHash(tx + q * 31, ty * 17) * 0.7 + 0.15, ty + tileHash(tx * 19, ty + q * 29) * 0.7 + 0.15);
    }
  }

  /** Animated glints on visible water, lava glow, bog bubbles. ctx in tile units. */
  drawShimmer(ctx: CanvasRenderingContext2D, tx0: number, ty0: number, tx1: number, ty1: number, now: number): void {
    const w = this.world;
    const t = now * 0.0014;
    const water = new Path2D();
    const rings = new Path2D();
    const glow = new Path2D();
    const bubbles = new Path2D();
    const flow = new Path2D();
    const pulse = new Path2D();
    const sea = w.layer === 'underwater';
    /** Sea floor that the light net lies on: runs of tiles. */
    const floor = new Path2D();
    for (let ty = ty0; ty <= ty1; ty++) {
      let run = 0;
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * w.w + tx;
        const ter = w.terrain[i];
        const h = w.hash[i];
        if (sea) {
          if (ter !== Terrain.Chasm && ter !== Terrain.Mountain && ter !== Terrain.Current) run++;
          else if (run) {
            floor.rect(tx - run, ty, run, 1);
            run = 0;
          }
          if (run && tx === tx1) floor.rect(tx + 1 - run, ty, run, 1);
        }
        if (ter === Terrain.Current) {
          // streaks running with the push, and an arrow head now and then
          const [dx, dy] = currentDir(tx, ty);
          for (let k = 0; k < 3; k++) {
            const e = (t * 0.5 + h * 5 + k * 0.37) % 1;
            const o = (((h * 13.7 + k * 0.31) % 1) - 0.5) * 0.9 + Math.sin(e * 6.28 + k) * 0.07;
            const px = tx + 0.5 - dy * o + dx * (e * 1.3 - 0.65);
            const py = ty + 0.5 + dx * o + dy * (e * 1.3 - 0.65);
            const l = 0.34 * Math.sin(e * Math.PI);
            flow.moveTo(px - dx * l, py - dy * l);
            flow.lineTo(px + dx * l, py + dy * l);
          }
          if (tx % CURRENT_CELL === 2 && ty % CURRENT_CELL === 2) {
            const e = (t * 0.4) % 1;
            const px = tx + 0.5 + dx * (e * 2 - 1);
            const py = ty + 0.5 + dy * (e * 2 - 1);
            flow.moveTo(px - dx * 0.28 - dy * 0.24, py - dy * 0.28 + dx * 0.24);
            flow.lineTo(px, py);
            flow.lineTo(px - dx * 0.28 + dy * 0.24, py - dy * 0.28 - dx * 0.24);
          }
        } else if (ter === Terrain.Corrupt) {
          if (h > 0.3) continue;
          const p = 0.5 + 0.5 * Math.sin(t * 1.3 + h * 60);
          const cx = tx + 0.2 + ((h * 15.7) % 1) * 0.6;
          const cy = ty + 0.2 + ((h * 29.3) % 1) * 0.6;
          const r = 0.06 + 0.2 * p;
          pulse.moveTo(cx + r, cy);
          pulse.arc(cx, cy, r, 0, Math.PI * 2);
        } else if (ter === Terrain.Water) {
          const s = Math.sin(t + h * 40);
          if (s < 0.5) continue;
          // a short line that is level on the screen: world direction (1, −1)
          const k = ((s - 0.5) / 0.5) * 0.16 + 0.04;
          const x = tx + 0.2 + ((h * 7.13) % 1) * 0.6 + Math.sin(t * 0.7 + h * 9) * 0.06;
          const y = ty + 0.2 + ((h * 3.71) % 1) * 0.6;
          water.moveTo(x - k, y + k);
          water.lineTo(x + k, y - k);
        } else if (ter === Terrain.Shallow) {
          if (h > 0.4) continue;
          const e = (t * 0.35 + h * 7) % 1;
          const cx = tx + 0.25 + ((h * 5.7) % 1) * 0.5;
          const cy = ty + 0.25 + ((h * 9.3) % 1) * 0.5;
          const r = 0.06 + e * 0.3;
          rings.moveTo(cx + r, cy);
          rings.arc(cx, cy, r, 0, Math.PI * 2);
        } else if (ter === Terrain.Lava) {
          const p = 0.5 + 0.5 * Math.sin(t * 2.2 + h * 30);
          const cx = tx + 0.3 + ((h * 5.7) % 1) * 0.4;
          const cy = ty + 0.3 + ((h * 9.3) % 1) * 0.4;
          const r = 0.1 + 0.2 * p;
          glow.moveTo(cx + r, cy);
          glow.ellipse(cx, cy, r, r * 0.8, 0, 0, Math.PI * 2);
        } else if (ter === Terrain.Bog && h < 0.45) {
          const e = (t * 0.5 + h * 11) % 1;
          if (e > 0.8) continue;
          const cx = tx + 0.25 + ((h * 7.7) % 1) * 0.5;
          const cy = ty + 0.25 + ((h * 3.1) % 1) * 0.5;
          const r = 0.03 + e * 0.1;
          bubbles.moveTo(cx + r, cy);
          bubbles.arc(cx, cy, r, 0, Math.PI * 2);
        }
      }
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(226,244,255,0.42)';
    ctx.lineWidth = 0.045;
    ctx.stroke(water);
    ctx.strokeStyle = 'rgba(226,244,255,0.24)';
    ctx.lineWidth = 0.03;
    ctx.stroke(rings);
    ctx.fillStyle = 'rgba(255,196,80,0.32)';
    ctx.fill(glow);
    ctx.strokeStyle = 'rgba(170,180,120,0.6)';
    ctx.stroke(bubbles);
    ctx.fillStyle = 'rgba(206,90,255,0.2)';
    ctx.fill(pulse);
    if (sea) {
      // the net of light that waves throw on the sea floor: two neighbouring pictures of the loop, faded into each other
      const f = ((now / CAUSTIC_LOOP_MS) % 1) * CAUSTIC_FRAMES;
      const k = Math.floor(f);
      const alpha = ctx.globalAlpha;
      for (const [n, a] of [[k, 1 - (f - k)], [(k + 1) % CAUSTIC_FRAMES, f - k]] as const) {
        ctx.globalAlpha = alpha * a;
        ctx.fillStyle = caustics(ctx, n);
        ctx.fill(floor);
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = 'rgba(226,252,255,0.5)';
      ctx.lineWidth = 0.05;
      ctx.stroke(flow);
    }
  }
}

// ---------------------------------------------------------------- Light net on the sea floor

/** The net repeats every CAUSTIC_TILES tiles and CAUSTIC_LOOP_MS; drawing it line by line every frame cost 20 ms of raster time. */
const CAUSTIC_TILES = 8;
const CAUSTIC_PX = 320;
const CAUSTIC_FRAMES = 32;
const CAUSTIC_LOOP_MS = 5600;
const causticFrames: CanvasPattern[] = [];

function caustics(ctx: CanvasRenderingContext2D, n: number): CanvasPattern {
  const had = causticFrames[n];
  if (had) return had;
  const [c, g] = canvasOf(CAUSTIC_PX, CAUSTIC_PX);
  g.scale(CAUSTIC_PX / CAUSTIC_TILES, CAUSTIC_PX / CAUSTIC_TILES);
  const t = (n / CAUSTIC_FRAMES) * Math.PI * 2;
  const u = (Math.PI * 2) / CAUSTIC_TILES;
  const wa = (tx: number): number => Math.sin(tx * 2 * u + t) * 0.22;
  const wb = (tx: number, ty: number): number => Math.cos(ty * 3 * u - t + tx * u) * 0.22;
  const net = new Path2D();
  for (let ty = -1; ty <= CAUSTIC_TILES; ty++) for (let tx = -1; tx <= CAUSTIC_TILES; tx++) {
    const a = wa(tx);
    const b = wb(tx, ty);
    net.moveTo(tx + a, ty);
    net.quadraticCurveTo(tx + 0.5, ty + 0.3 + b, tx + 1 + wa(tx + 1), ty);
    net.moveTo(tx, ty + b);
    net.quadraticCurveTo(tx + 0.35 + a, ty + 0.5, tx, ty + 1 + wb(tx, ty + 1));
  }
  g.lineCap = 'round';
  g.lineWidth = 0.11;
  g.strokeStyle = 'rgba(190,250,255,0.07)';
  g.stroke(net);
  g.lineWidth = 0.035;
  g.strokeStyle = 'rgba(230,255,255,0.16)';
  g.stroke(net);
  const p = ctx.createPattern(c, 'repeat')!;
  p.setTransform(new DOMMatrix().scale(CAUSTIC_TILES / CAUSTIC_PX));
  return (causticFrames[n] = p);
}

const key = (cx: number, cy: number): number => (cy + 512) * 4096 + cx + 2048;
const unkey = (k: number): [number, number] => [(k % 4096) - 2048, Math.floor(k / 4096) - 512];
const mod = (a: number, n: number): number => ((a % n) + n) % n;

function put(m: number, at: number, v: number): void {
  let c = cover[m];
  if (!c) {
    while (cover.length <= m) cover.push(null);
    c = cover[m] = new Float32Array(SN * SN);
  }
  c[at] += v;
}

/** Solid tiles around, bilinear. */
function solidAt(x: number, y: number, gx0: number, gy0: number): number {
  const ux = x - 0.5 - gx0;
  const uy = y - 0.5 - gy0;
  const ix = Math.floor(ux);
  const iy = Math.floor(uy);
  if (ix < 0 || iy < 0 || ix >= G - 1 || iy >= G - 1) return 0;
  const fx = ux - ix;
  const fy = uy - iy;
  const k = iy * G + ix;
  const a = gSolid[k] + (gSolid[k + 1] - gSolid[k]) * fx;
  const b = gSolid[k + G] + (gSolid[k + G + 1] - gSolid[k + G]) * fx;
  return a + (b - a) * fy;
}

/** What small thing stands on a tile, by class and zone palette (null = nothing). h chooses, h2 decides whether. */
function pickStamp(cls: number, pal: string, h: number, h2: number, lush: number, near: (c: number) => boolean): StampKind | null {
  if (cls === Cls.Water) return pal === 'sky' ? (h2 < 0.06 ? 'cloud' : null) : null;
  if (cls === Cls.Bog) return h2 < 0.35 ? 'reeds' : h2 < 0.5 ? 'lily' : null;
  if (cls === Cls.Farm) return h2 < 0.85 ? 'crop' : null;
  if (near(Cls.Rock) && h2 < 0.6 && cls !== Cls.Road && cls !== Cls.Pavement) return h < 0.6 ? 'rubble' : 'stone';
  if (cls === Cls.Pavement) return h2 < 0.07 ? 'weed' : h2 < 0.1 ? 'puddle' : null;
  if (cls === Cls.Lot || cls === Cls.Road) return h2 < 0.12 ? 'pebbles' : h2 < 0.17 && pal !== 'snow' && pal !== 'ash' ? 'weed' : null;
  if (cls === Cls.Rocky) {
    if (h2 < 0.3) return h < 0.5 ? 'pebbles' : 'stone';
    if (h2 < 0.42) return pal === 'snow' ? 'snowmound' : pal === 'ash' ? 'ember' : pal === 'shadow' ? 'glowcap' : pal === 'sand' ? 'dry' : 'tuft';
    return null;
  }
  if (cls === Cls.Sand) {
    if (near(Cls.Water) && h2 < 0.3 && pal !== 'snow' && pal !== 'ash') return pal === 'coast' || pal === 'sky' ? (h < 0.4 ? 'shell' : h < 0.6 ? 'starfish' : h < 0.75 ? 'drift' : 'pebbles') : h < 0.55 ? 'reeds' : 'pebbles';
    if (h2 < 0.1) return pal === 'sand' && h < 0.2 ? 'bones' : pal === 'snow' ? 'snowmound' : h < 0.5 ? 'dry' : 'pebbles';
    return null;
  }
  if (cls !== Cls.Grass && cls !== Cls.Forest) return null;
  const wood = cls === Cls.Forest;
  if (near(Cls.Water) && h2 < 0.4 && pal !== 'snow' && pal !== 'ash' && pal !== 'sand') return 'reeds';
  switch (pal) {
    case 'snow':
      return h2 < 0.12 ? 'snowmound' : h2 < 0.15 ? 'icicle' : h2 < 0.165 ? 'twig' : h2 < 0.23 ? 'stone' : null;
    case 'ash':
      return h2 < 0.08 ? 'ember' : h2 < 0.2 ? 'stone' : h2 < 0.26 ? 'twig' : h2 < 0.34 ? 'dry' : null;
    case 'sand':
      return h2 < 0.2 ? 'dry' : h2 < 0.26 ? 'pebbles' : h2 < 0.264 ? 'bones' : null;
    case 'shadow':
      return h2 < 0.08 ? 'glowcap' : h2 < 0.3 ? 'tuft' : h2 < 0.35 ? 'roots' : h2 < 0.355 ? 'bones' : null;
    case 'stone':
      return h2 < 0.16 ? 'tuft' : h2 < 0.26 ? 'stone' : h2 < 0.34 ? 'pebbles' : h2 < 0.4 ? 'dry' : null;
  }
  if (wood) return h2 < 0.14 ? 'fern' : h2 < 0.24 ? 'leaves' : h2 < 0.28 ? 'mushroom' : h2 < 0.33 ? 'twig' : h2 < 0.37 ? 'roots' : h2 < 0.5 ? 'tuft' : h2 < 0.53 ? 'stone' : null;
  // meadows: tall grass and flowers gather in lush patches
  if (lush > 0.62) return h2 < 0.3 ? 'tall' : h2 < 0.55 ? 'tuft' : h2 < 0.68 ? 'flower' : null;
  return h2 < 0.22 ? 'tuft' : h2 < 0.26 ? 'flower' : h2 < 0.29 ? 'pebbles' : h2 < 0.31 ? 'stone' : null;
}
