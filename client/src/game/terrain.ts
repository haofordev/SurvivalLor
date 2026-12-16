/**
 * Terrain is static after `welcome`, so it is pre-rendered into 16×16-tile chunk canvases (LRU cached)
 * and blitted with rounded device-pixel rectangles (no seams). Water shimmer is drawn live on top.
 */
import { Terrain } from '../../../shared/index';
import { TILE } from './sprites';
import type { ClientWorld } from './world';

const CH = 16;
const CPX = CH * TILE;
const MAX_CHUNKS = 72;
const BUILDS_PER_FRAME = 6;

type RGB = [number, number, number];
const BASE: Record<number, RGB> = {
  [Terrain.Grass]: [94, 145, 62],
  [Terrain.Water]: [52, 104, 160],
  [Terrain.Sand]: [212, 194, 136],
  [Terrain.Forest]: [60, 104, 44],
};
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
  s: number; // device px per tile
  ox: number; // device px of world origin
  oy: number;
}

export class TerrainLayer {
  private readonly cache = new Map<number, HTMLCanvasElement>();

  constructor(private readonly world: ClientWorld) {}

  /** Draws chunks covering tiles [tx0..tx1]×[ty0..ty1]. ctx must have the identity transform (device px). */
  draw(ctx: CanvasRenderingContext2D, v: ViewRect, tx0: number, ty0: number, tx1: number, ty1: number): void {
    const cx0 = Math.max(0, Math.floor(tx0 / CH));
    const cy0 = Math.max(0, Math.floor(ty0 / CH));
    const cx1 = Math.min(Math.ceil(this.world.w / CH) - 1, Math.floor(tx1 / CH));
    const cy1 = Math.min(Math.ceil(this.world.h / CH) - 1, Math.floor(ty1 / CH));
    let budget = BUILDS_PER_FRAME;
    ctx.imageSmoothingEnabled = false;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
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
        const x0 = Math.round(cx * CH * v.s + v.ox);
        const y0 = Math.round(cy * CH * v.s + v.oy);
        const x1 = Math.round((cx + 1) * CH * v.s + v.ox);
        const y1 = Math.round((cy + 1) * CH * v.s + v.oy);
        if (c) ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0);
        else {
          ctx.fillStyle = PALETTE[Terrain.Grass][3];
          ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
      }
    }
    ctx.imageSmoothingEnabled = true;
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
        } else if (t === Terrain.Water) {
          // foam along land edges
          g.fillStyle = 'rgba(230,245,255,0.35)';
          if (!this.isWater(tx, ty - 1)) g.fillRect(px, py, TILE, 3);
          if (!this.isWater(tx, ty + 1)) g.fillRect(px, py + TILE - 3, TILE, 3);
          if (!this.isWater(tx - 1, ty)) g.fillRect(px, py, 3, TILE);
          if (!this.isWater(tx + 1, ty)) g.fillRect(px + TILE - 3, py, 3, TILE);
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
        if (t !== Terrain.Sand) continue;
        g.fillStyle = 'rgba(120,150,70,0.25)';
        const px = x * TILE;
        const py = y * TILE;
        const n = (dx: number, dy: number) => w.inBounds(tx + dx, ty + dy) && w.terrain[(ty + dy) * w.w + tx + dx] === Terrain.Grass;
        if (n(0, -1)) g.fillRect(px, py, TILE, 4);
        if (n(0, 1)) g.fillRect(px, py + TILE - 4, TILE, 4);
        if (n(-1, 0)) g.fillRect(px, py, 4, TILE);
        if (n(1, 0)) g.fillRect(px + TILE - 4, py, 4, TILE);
      }
    }
    return c;
  }

  private deepWater(tx: number, ty: number): boolean {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!this.isWater(tx + dx, ty + dy)) return false;
    return true;
  }
}
