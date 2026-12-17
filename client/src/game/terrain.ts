/**
 * Terrain is static after `welcome`, so it is pre-rendered top-down into 16×16-tile chunk canvases (LRU cached) and
 * drawn through the isometric ground matrix (iso.ts isoMatrix), which turns each tile into a 2:1 diamond. Water shimmer
 * is drawn live on top in the same matrix. Iso since 2026-12-17: water banks on the far edges, dungeon rock flat.
 */
import { Terrain } from '../../../shared/index';
import { tileHash } from '../util/color';
import { isoMatrix, isoX, isoY } from './iso';
import { TILE } from './sprites';
import type { ClientWorld } from './world';

const CH = 16;
/** Chunk canvases are drawn at 2× (64 px per tile) so the ground stays sharp with the close iso camera. */
const TSS = 2;
const CPX = CH * TILE * TSS;
/** A screen shows at most about 3×2 chunks with the close camera; 24 chunks of 1024² px ≈ 100 MB. */
const MAX_CHUNKS = 24;
const BUILDS_PER_FRAME = 6;

export type RGB = [number, number, number];
const BASE: Record<number, RGB> = {
  [Terrain.Grass]: [94, 145, 62],
  [Terrain.Water]: [52, 104, 160],
  [Terrain.Sand]: [212, 194, 136],
  [Terrain.Forest]: [60, 104, 44],
  [Terrain.Rocky]: [126, 116, 101],
  [Terrain.DungeonFloor]: [70, 64, 74],
  [Terrain.DungeonWall]: [34, 30, 40],
};

/** Flat colours per terrain for the minimap / full map. */
export const MAP_COLORS: Record<number, RGB> = {
  [Terrain.Grass]: [96, 150, 64],
  [Terrain.Water]: [50, 100, 156],
  [Terrain.Sand]: [214, 196, 138],
  [Terrain.Forest]: [50, 92, 38],
  [Terrain.Rocky]: [138, 128, 112],
  [Terrain.DungeonFloor]: [104, 96, 112],
  [Terrain.DungeonWall]: [30, 26, 36],
};
export const MAP_DEEP_WATER: RGB = [38, 78, 130];
const SHADES = 8;

function shadeList(rgb: RGB): string[] {
  const out: string[] = [];
  for (let i = 0; i < SHADES; i++) {
    const f = 0.955 + (0.09 * i) / (SHADES - 1);
    out.push(`rgb(${Math.round(rgb[0] * f)},${Math.round(rgb[1] * f)},${Math.round(rgb[2] * f)})`);
  }
  return out;
}

const PALETTE: Record<number, string[]> = {};
for (const k of Object.keys(BASE)) PALETTE[Number(k)] = shadeList(BASE[Number(k)]);
const DEEP_WATER = shadeList([40, 84, 138]);

export interface ViewRect {
  s: number; // device px per view unit
  ox: number; // device px of the world origin
  oy: number;
  /** Canvas size, device px. */
  cw: number;
  ch: number;
}

export class TerrainLayer {
  private readonly cache = new Map<number, HTMLCanvasElement>();

  /** dungeon: a dungeon floor map (dark fallback for chunks not built yet). */
  constructor(
    private readonly world: ClientWorld,
    private readonly dungeon = false,
  ) {}

  /**
   * Draws the chunks covering tiles [tx0..tx1]×[ty0..ty1] as iso diamonds: each chunk canvas (top-down, tile units)
   * goes through the ground matrix (isoMatrix). Chunks whose projected bounds miss the canvas are skipped.
   * Leaves ctx with the ground matrix set.
   */
  draw(ctx: CanvasRenderingContext2D, v: ViewRect, tx0: number, ty0: number, tx1: number, ty1: number): void {
    const cx0 = Math.max(0, Math.floor(tx0 / CH));
    const cy0 = Math.max(0, Math.floor(ty0 / CH));
    const cx1 = Math.min(Math.ceil(this.world.w / CH) - 1, Math.floor(tx1 / CH));
    const cy1 = Math.min(Math.ceil(this.world.h / CH) - 1, Math.floor(ty1 / CH));
    let budget = BUILDS_PER_FRAME;
    ctx.setTransform(...isoMatrix(v.s, v.ox, v.oy));
    ctx.imageSmoothingEnabled = true;
    // Overlap neighbours a little: smoothing under the skewed transform would leave hairline seams.
    const EPS = 0.04;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const x0 = cx * CH;
        const y0 = cy * CH;
        const left = isoX(x0, y0 + CH) * v.s + v.ox;
        const right = isoX(x0 + CH, y0) * v.s + v.ox;
        const top = isoY(x0, y0) * v.s + v.oy;
        const bottom = isoY(x0 + CH, y0 + CH) * v.s + v.oy;
        if (right < 0 || left > v.cw || bottom < 0 || top > v.ch) continue;
        const key = cy * 4096 + cx;
        let c = this.cache.get(key);
        if (c) {
          this.cache.delete(key);
          this.cache.set(key, c);
        } else if (budget > 0) {
          budget--;
          c = this.renderChunk(cx, cy);
          this.cache.set(key, c);
          if (this.cache.size > MAX_CHUNKS) {
            const oldest = this.cache.keys().next().value;
            if (oldest !== undefined) this.cache.delete(oldest);
          }
        }
        if (c) ctx.drawImage(c, x0, y0, CH + EPS, CH + EPS);
        else {
          ctx.fillStyle = PALETTE[this.dungeon ? Terrain.DungeonWall : Terrain.Grass][3];
          ctx.fillRect(x0, y0, CH + EPS, CH + EPS);
        }
      }
    }
  }

  /** Animated glints on visible water tiles. ctx in tile units. */
  drawShimmer(ctx: CanvasRenderingContext2D, tx0: number, ty0: number, tx1: number, ty1: number, now: number): void {
    const w = this.world;
    const t = now * 0.0014;
    ctx.beginPath();
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * w.w + tx;
        if (w.terrain[i] !== Terrain.Water) continue;
        const h = w.hash[i];
        const s = Math.sin(t + h * 40);
        if (s < 0.55) continue;
        const k = (s - 0.55) / 0.45;
        const x = tx + 0.18 + ((h * 7.13) % 1) * 0.5 + Math.sin(t * 0.7 + h * 9) * 0.05;
        const y = ty + 0.25 + ((h * 3.71) % 1) * 0.5;
        ctx.moveTo(x, y);
        ctx.lineTo(x + 0.12 + 0.2 * k, y);
      }
    }
    ctx.strokeStyle = 'rgba(220,240,255,0.35)';
    ctx.lineWidth = 0.05;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  private isWater(tx: number, ty: number): boolean {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return true;
    return w.terrain[ty * w.w + tx] === Terrain.Water;
  }

  private renderChunk(cx: number, cy: number): HTMLCanvasElement {
    const w = this.world;
    const c = document.createElement('canvas');
    c.width = CPX;
    c.height = CPX;
    const g = c.getContext('2d')!;
    g.scale(TSS, TSS); // the drawing code below works in 32-px tile units
    const bx = cx * CH;
    const by = cy * CH;

    // base colors
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CH; x++) {
        const tx = bx + x;
        const ty = by + y;
        if (!w.inBounds(tx, ty)) continue;
        const i = ty * w.w + tx;
        const t = w.terrain[i];
        const shade = Math.floor(w.hash[i] * SHADES);
        let pal = PALETTE[t] ?? PALETTE[Terrain.Grass];
        if (t === Terrain.Water && this.deepWater(tx, ty)) pal = DEEP_WATER;
        g.fillStyle = pal[shade];
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }

    // details
    g.lineCap = 'round';
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CH; x++) {
        const tx = bx + x;
        const ty = by + y;
        if (!w.inBounds(tx, ty)) continue;
        const i = ty * w.w + tx;
        const t = w.terrain[i];
        const h = w.hash[i];
        const px = x * TILE;
        const py = y * TILE;
        const h2 = (h * 13.37) % 1;
        const h3 = (h * 71.11) % 1;
        if (t === Terrain.Grass || t === Terrain.Forest) {
          // tufts
          if (h2 < (t === Terrain.Forest ? 0.6 : 0.45)) {
            g.strokeStyle = t === Terrain.Forest ? 'rgba(30,60,22,0.55)' : 'rgba(60,105,38,0.7)';
            g.lineWidth = 1.5;
            const n = 2 + Math.floor(h3 * 3);
            for (let k = 0; k < n; k++) {
              const ox = px + 5 + ((h3 * (k + 3) * 17.3) % 1) * 22;
              const oy = py + 8 + ((h2 * (k + 5) * 11.7) % 1) * 20;
              g.beginPath();
              g.moveTo(ox, oy);
              g.lineTo(ox - 1.5, oy - 4);
              g.moveTo(ox, oy);
              g.lineTo(ox + 1.5, oy - 4.5);
              g.stroke();
            }
          }
          if (t === Terrain.Forest && h3 < 0.35) {
            g.fillStyle = 'rgba(110,80,40,0.35)';
            g.fillRect(px + 6 + h2 * 18, py + 6 + h3 * 40, 3, 2);
          }
          if (t === Terrain.Grass && h3 > 0.93) {
            // little flower
            g.fillStyle = h2 > 0.5 ? '#f2e66a' : '#f4f4f4';
            g.beginPath();
            g.arc(px + 8 + h2 * 16, py + 8 + ((h * 5.3) % 1) * 16, 1.8, 0, Math.PI * 2);
            g.fill();
          }
        } else if (t === Terrain.Sand) {
          if (h2 < 0.6) {
            g.fillStyle = 'rgba(150,130,80,0.45)';
            for (let k = 0; k < 3; k++) {
              g.fillRect(px + ((h3 * (k + 2) * 13.1) % 1) * 28, py + ((h2 * (k + 7) * 7.9) % 1) * 28, 2, 2);
            }
          }
        } else if (t === Terrain.Rocky) {
          // gravel specks + a few pebbles with a lit top and a shadow, sometimes a hairline crack
          g.fillStyle = 'rgba(70,62,52,0.45)';
          for (let k = 0; k < 5; k++) g.fillRect(px + ((h3 * (k + 2) * 13.1) % 1) * 29, py + ((h2 * (k + 7) * 7.9) % 1) * 29, 2, 2);
          g.fillStyle = 'rgba(200,192,176,0.35)';
          for (let k = 0; k < 3; k++) g.fillRect(px + ((h2 * (k + 4) * 9.7) % 1) * 29, py + ((h3 * (k + 3) * 5.3) % 1) * 29, 1.5, 1.5);
          const pebbles = h2 < 0.55 ? 1 + Math.floor(h3 * 2.5) : 0;
          for (let k = 0; k < pebbles; k++) {
            const ox = px + 5 + ((h * (k + 2) * 23.7) % 1) * 22;
            const oy = py + 6 + ((h3 * (k + 6) * 15.1) % 1) * 20;
            const r = 2 + ((h2 * (k + 1) * 31.3) % 1) * 2.6;
            g.fillStyle = 'rgba(52,46,38,0.45)';
            g.beginPath();
            g.ellipse(ox + 0.8, oy + 1.2, r, r * 0.72, 0, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = k % 2 ? '#9d9384' : '#8b8173';
            g.beginPath();
            g.ellipse(ox, oy, r, r * 0.72, 0, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = 'rgba(232,226,212,0.45)';
            g.beginPath();
            g.ellipse(ox - r * 0.3, oy - r * 0.3, r * 0.45, r * 0.28, 0, 0, Math.PI * 2);
            g.fill();
          }
          if (h3 > 0.86) {
            g.strokeStyle = 'rgba(60,52,44,0.5)';
            g.lineWidth = 1;
            g.beginPath();
            g.moveTo(px + 4 + h2 * 10, py + 6 + h * 8);
            g.lineTo(px + 12 + h3 * 6, py + 14 + h2 * 6);
            g.lineTo(px + 18 + h * 8, py + 16 + h3 * 10);
            g.stroke();
          }
        } else if (t === Terrain.DungeonFloor) {
          this.drawFlagstones(g, tx, ty, px, py, h, h2, h3);
        } else if (t === Terrain.DungeonWall) {
          this.drawWall(g, tx, ty, px, py, h, h2, h3);
        } else if (t === Terrain.Water) {
          // Iso banks: land up-left (−x) or up-right (−y) of a water tile stands above it, so a strip of earth bank
          // along that edge reads as a vertical face; then foam where the water meets it. Edges toward +x / +y only
          // get foam (that side's bank faces away from the camera).
          const B = 7;
          const bankL = !this.isWater(tx - 1, ty);
          const bankT = !this.isWater(tx, ty - 1);
          if (bankL) {
            const gr = g.createLinearGradient(px, 0, px + B, 0);
            gr.addColorStop(0, '#7a6440');
            gr.addColorStop(1, '#4a3a26');
            g.fillStyle = gr;
            g.fillRect(px, py, B, TILE);
          }
          if (bankT) {
            const gr = g.createLinearGradient(0, py, 0, py + B);
            gr.addColorStop(0, '#8a7248');
            gr.addColorStop(1, '#55442c');
            g.fillStyle = gr;
            g.fillRect(px, py, TILE, B);
          }
          g.fillStyle = 'rgba(230,245,255,0.45)';
          if (bankL) g.fillRect(px + B, py + (bankT ? B : 0), 2, TILE - (bankT ? B : 0));
          if (bankT) g.fillRect(px + (bankL ? B : 0), py + B, TILE - (bankL ? B : 0), 2);
          g.fillStyle = 'rgba(230,245,255,0.3)';
          if (!this.isWater(tx, ty + 1)) g.fillRect(px, py + TILE - 3, TILE, 3);
          if (!this.isWater(tx + 1, ty)) g.fillRect(px + TILE - 3, py, 3, TILE);
          // depth: darker toward deep water
          if (!bankL && !bankT && !this.isWater(tx - 1, ty - 1)) {
            g.fillStyle = 'rgba(74,58,38,0.8)';
            g.fillRect(px, py, B * 0.7, B * 0.7);
          }
        }
      }
    }

    // soft darker border where grass meets forest / sand meets grass to break the grid look
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CH; x++) {
        const tx = bx + x;
        const ty = by + y;
        if (!w.inBounds(tx, ty)) continue;
        const t = w.terrain[ty * w.w + tx];
        if (t !== Terrain.Sand && t !== Terrain.Rocky) continue;
        g.fillStyle = t === Terrain.Sand ? 'rgba(120,150,70,0.25)' : 'rgba(96,120,64,0.22)';
        const px = x * TILE;
        const py = y * TILE;
        const n = (dx: number, dy: number) => {
          if (!w.inBounds(tx + dx, ty + dy)) return false;
          const o = w.terrain[(ty + dy) * w.w + tx + dx];
          return o === Terrain.Grass || (t === Terrain.Rocky && o === Terrain.Forest);
        };
        if (n(0, -1)) g.fillRect(px, py, TILE, 4);
        if (n(0, 1)) g.fillRect(px, py + TILE - 4, TILE, 4);
        if (n(-1, 0)) g.fillRect(px, py, 4, TILE);
        if (n(1, 0)) g.fillRect(px + TILE - 4, py, 4, TILE);
      }
    }
    return c;
  }

  private terrainAt(tx: number, ty: number): number {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return Terrain.DungeonWall;
    return w.terrain[ty * w.w + tx];
  }

  /**
   * Dungeon floor: dark stone flagstones (one tile wide, every other row shifted by half a tile, like a brick bond)
   * with grout lines, a few cracks and moss / blood stains; walls around it cast a shadow onto the floor.
   */
  private drawFlagstones(g: CanvasRenderingContext2D, tx: number, ty: number, px: number, py: number, h: number, h2: number, h3: number): void {
    const T = TILE;
    const odd = (ty & 1) === 1;
    // Per-slab shade: on odd rows the left half of the tile belongs to slab tx, the right half to slab tx + 1.
    const shade = (slab: number) => {
      const n = tileHash(slab * 7 + 3, ty * 13 + 1);
      return n < 0.3 ? 'rgba(255,240,255,0.06)' : n > 0.72 ? 'rgba(0,0,0,0.13)' : 'rgba(0,0,0,0.04)';
    };
    if (odd) {
      g.fillStyle = shade(tx);
      g.fillRect(px, py, T / 2, T);
      g.fillStyle = shade(tx + 1);
      g.fillRect(px + T / 2, py, T / 2, T);
    } else {
      g.fillStyle = shade(tx);
      g.fillRect(px, py, T, T);
    }
    // Grout: along the top of the row and at the slab joint.
    g.fillStyle = 'rgba(14,10,18,0.62)';
    g.fillRect(px, py, T, 1.3);
    g.fillRect(odd ? px + T / 2 - 0.65 : px, py, 1.3, T);
    // Light edge on the slab tops.
    g.fillStyle = 'rgba(200,190,215,0.07)';
    g.fillRect(px, py + 1.3, T, 1);
    if (h2 > 0.82) {
      g.strokeStyle = 'rgba(16,12,20,0.55)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(px + 4 + h3 * 10, py + 5 + h * 8);
      g.lineTo(px + 11 + h * 8, py + 13 + h3 * 6);
      g.lineTo(px + 15 + h2 * 9, py + 22 + h * 6);
      g.stroke();
    }
    if (h3 > 0.9) {
      g.fillStyle = h2 > 0.5 ? 'rgba(70,100,60,0.22)' : 'rgba(100,20,30,0.2)';
      g.beginPath();
      g.ellipse(px + 8 + h2 * 16, py + 8 + h * 16, 3 + h * 3, 2 + h3 * 2, h * 3, 0, Math.PI * 2);
      g.fill();
    }
    if (h > 0.96) {
      // a small bone
      g.strokeStyle = 'rgba(220,212,190,0.7)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(px + 9 + h2 * 8, py + 18);
      g.lineTo(px + 17 + h2 * 8, py + 14 + h3 * 6);
      g.stroke();
    }
    // Shadows cast by walls (strongest from the wall above).
    if (this.terrainAt(tx, ty - 1) === Terrain.DungeonWall) {
      const gr = g.createLinearGradient(0, py, 0, py + 12);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(px, py, T, 12);
    }
    if (this.terrainAt(tx - 1, ty) === Terrain.DungeonWall) {
      const gr = g.createLinearGradient(px, 0, px + 12, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.5)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(px, py, 12, T);
    }
  }

  /**
   * Dungeon wall rock on the ground layer: a flat dark void (walls next to the floor are drawn as raised blocks by
   * blocks.ts on top of this).
   */
  private drawWall(g: CanvasRenderingContext2D, _tx: number, _ty: number, px: number, py: number, h: number, h2: number, h3: number): void {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let k = 0; k < 4; k++) g.fillRect(px + ((h3 * (k + 2) * 13.1) % 1) * 28, py + ((h2 * (k + 7) * 7.9) % 1) * 28, 3, 2);
    g.fillStyle = 'rgba(150,130,170,0.06)';
    for (let k = 0; k < 3; k++) g.fillRect(px + ((h2 * (k + 4) * 9.7) % 1) * 28, py + ((h * (k + 3) * 5.3) % 1) * 28, 2, 1.5);
  }

  private deepWater(tx: number, ty: number): boolean {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!this.isWater(tx + dx, ty + dy)) return false;
    return true;
  }
}
