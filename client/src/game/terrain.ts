/**
 * Terrain is static after `welcome`, so it is pre-rendered top-down into 16×16-tile chunk canvases (LRU cached) and
 * drawn through the isometric ground matrix (iso.ts isoMatrix), which turns each tile into a 2:1 diamond. Water shimmer
 * is drawn live on top in the same matrix. Iso since 2026-12-17: water banks on the far edges, dungeon rock flat.
 */
import { Terrain, ZONE_ORDER, ZONES } from '../../../shared/index';
import { tileHash } from '../util/color';
import { PALETTES, ZONE_TERRAIN_MAP, ZONE_TERRAIN_RGB, zoneGrid, type ZonePalette } from './zonePalette';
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
  // Atlas 2026-12-18
  [Terrain.Mountain]: [72, 66, 60],
  [Terrain.Shallow]: [92, 156, 176],
  [Terrain.Road]: [150, 122, 84],
  [Terrain.Pavement]: [92, 92, 96],
  [Terrain.Floor]: [140, 110, 76],
  [Terrain.Wall]: [60, 58, 60],
  [Terrain.Bridge]: [52, 104, 160],
  [Terrain.BrokenBridge]: [52, 104, 160],
  [Terrain.LockedDoor]: [80, 82, 88],
  [Terrain.Farmland]: [110, 82, 52],
  // Zones (rework phase 5)
  ...ZONE_TERRAIN_RGB,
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
  [Terrain.Mountain]: [92, 84, 76],
  [Terrain.Shallow]: [104, 168, 190],
  [Terrain.Road]: [176, 146, 100],
  [Terrain.Pavement]: [120, 120, 126],
  [Terrain.Floor]: [156, 124, 88],
  [Terrain.Wall]: [64, 60, 64],
  [Terrain.Bridge]: [150, 110, 62],
  [Terrain.BrokenBridge]: [120, 70, 50],
  [Terrain.LockedDoor]: [200, 60, 50],
  [Terrain.Farmland]: [128, 96, 58],
  ...ZONE_TERRAIN_MAP,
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

/** Shade lists per zone (ZONE_ORDER index) and terrain; falls back to PALETTE. Deep water: the zone's water, darker. */
const ZONE_PAL: Record<number, string[]>[] = ZONE_ORDER.map((z) => {
  const out: Record<number, string[]> = {};
  const g = PALETTES[ZONES[z].palette].ground;
  for (const k of Object.keys(g)) out[Number(k)] = shadeList(g[Number(k)]!);
  const w = g[Terrain.Water];
  if (w) out[-1] = shadeList([Math.round(w[0] * 0.8), Math.round(w[1] * 0.82), Math.round(w[2] * 0.86)]);
  return out;
});
const ZONE_LOOK: ZonePalette[] = ZONE_ORDER.map((z) => PALETTES[ZONES[z].palette]);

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

  /** Drops the cached chunk canvases around tile (tx, ty) (terrain patch: a repaired bridge). */
  invalidate(tx: number, ty: number): void {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = Math.floor((tx + dx) / CH);
        const cy = Math.floor((ty + dy) / CH);
        this.cache.delete(cy * 4096 + cx);
      }
    }
  }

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
        const ter = w.terrain[i];
        if (ter === Terrain.Shallow) {
          // slow ripple rings on fords and banks
          const h = w.hash[i];
          const e = (t * 0.35 + h * 7) % 1;
          if (h > 0.55) continue;
          const cx = tx + 0.25 + ((h * 5.7) % 1) * 0.5;
          const cy = ty + 0.25 + ((h * 9.3) % 1) * 0.5;
          const r = 0.06 + e * 0.32;
          ctx.moveTo(cx + r, cy);
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          continue;
        }
        if (ter !== Terrain.Water) continue;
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
    if (this.dungeon) return;
    // Lava glow (pulsing hot spots) and bog bubbles (grow, then pop).
    let lava = false;
    let bog = false;
    for (let ty = ty0; ty <= ty1 && !(lava && bog); ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const ter = w.terrain[ty * w.w + tx];
        if (ter === Terrain.Lava) lava = true;
        else if (ter === Terrain.Bog) bog = true;
      }
    }
    if (lava) {
      ctx.beginPath();
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          const i = ty * w.w + tx;
          if (w.terrain[i] !== Terrain.Lava) continue;
          const h = w.hash[i];
          const p = 0.5 + 0.5 * Math.sin(t * 2.2 + h * 30);
          const cx = tx + 0.3 + ((h * 5.7) % 1) * 0.4;
          const cy = ty + 0.3 + ((h * 9.3) % 1) * 0.4;
          const r = 0.12 + 0.18 * p;
          ctx.moveTo(cx + r, cy);
          ctx.ellipse(cx, cy, r, r * 0.8, 0, 0, Math.PI * 2);
        }
      }
      ctx.fillStyle = 'rgba(255,190,70,0.45)';
      ctx.fill();
    }
    if (bog) {
      ctx.beginPath();
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          const i = ty * w.w + tx;
          if (w.terrain[i] !== Terrain.Bog) continue;
          const h = w.hash[i];
          if (h > 0.45) continue;
          const e = (t * 0.5 + h * 11) % 1;
          if (e > 0.8) continue;
          const cx = tx + 0.25 + ((h * 7.7) % 1) * 0.5;
          const cy = ty + 0.25 + ((h * 3.1) % 1) * 0.5;
          const r = 0.03 + e * 0.1;
          ctx.moveTo(cx + r, cy);
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        }
      }
      ctx.strokeStyle = 'rgba(170,180,120,0.6)';
      ctx.lineWidth = 0.03;
      ctx.stroke();
    }
  }

  /** Water-like for banks and foam (deep water, fords, bridge decks over water). */
  private isWater(tx: number, ty: number): boolean {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return true;
    const t = w.terrain[ty * w.w + tx];
    return t === Terrain.Water || t === Terrain.Shallow || t === Terrain.Bridge || t === Terrain.BrokenBridge;
  }

  private isDeep(tx: number, ty: number): boolean {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return true;
    const t = w.terrain[ty * w.w + tx];
    return t === Terrain.Water || t === Terrain.BrokenBridge || t === Terrain.Bridge;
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
    const zg = zoneGrid(w);

    // base colors
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CH; x++) {
        const tx = bx + x;
        const ty = by + y;
        if (!w.inBounds(tx, ty)) continue;
        const i = ty * w.w + tx;
        const t = w.terrain[i];
        const shade = Math.floor(w.hash[i] * SHADES);
        const zp = zg ? ZONE_PAL[zg[i]] : null;
        let pal = zp?.[t] ?? PALETTE[t] ?? PALETTE[Terrain.Grass];
        if ((t === Terrain.Water || t === Terrain.Bridge || t === Terrain.BrokenBridge) && this.deepWater(tx, ty)) pal = zp?.[-1] ?? DEEP_WATER;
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
        const look = zg ? ZONE_LOOK[zg[i]] : ZONE_LOOK[0];
        if (look.speck && h3 < 0.5 && t !== Terrain.Water && t !== Terrain.Lava && t !== Terrain.Bog) {
          // snow sparkles, ash embers, sand grains, star glints
          g.fillStyle = look.speck;
          for (let k = 0; k < 3; k++) g.fillRect(px + ((h2 * (k + 3) * 17.3) % 1) * 29, py + ((h * (k + 5) * 11.7) % 1) * 29, 1.6, 1.6);
        }
        if (zg && ZONE_ORDER[zg[i]] === 'celestial' && t === Terrain.Water && h3 > 0.86) this.drawCloud(g, px, py, h, h2);
        if (t === Terrain.Lava) {
          this.drawLava(g, tx, ty, px, py, h, h2, h3);
          continue;
        }
        if (t === Terrain.Bog) {
          this.drawBog(g, px, py, h, h2, h3);
          continue;
        }
        if (t === Terrain.ZoneGate && zg && ZONE_ORDER[zg[i]] === 'celestial') {
          // island beach ring (mapgen: the celestial islands' gate is their 1-tile shore): pale sand, a faint glow
          const [r, gg, b] = PALETTES.sky.ground[Terrain.Sand] ?? [236, 226, 196];
          g.fillStyle = `rgb(${r},${gg},${b})`;
          g.fillRect(px, py, TILE, TILE);
          g.fillStyle = 'rgba(190,220,255,0.18)';
          g.fillRect(px, py, TILE, TILE);
          if (h2 < 0.5) {
            g.fillStyle = 'rgba(255,255,255,0.55)';
            g.fillRect(px + h3 * 26, py + h * 26, 2, 2);
          }
          continue;
        }
        if (t === Terrain.ZoneGate) {
          this.drawFlagstones(g, tx, ty, px, py, h, h2, h3);
          g.fillStyle = 'rgba(255,230,150,0.12)';
          g.fillRect(px, py, TILE, TILE);
          continue;
        }
        if (t === Terrain.Grass || t === Terrain.Forest) {
          // tufts
          if (h2 < (t === Terrain.Forest ? 0.6 : 0.45)) {
            g.strokeStyle = t === Terrain.Forest ? look.tuftForest : look.tuft;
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
          if (t === Terrain.Grass && h3 > 0.93 && look.flowers) {
            // little flower
            g.fillStyle = look.flowers[Math.floor(h2 * look.flowers.length) % look.flowers.length];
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
        } else if (t === Terrain.Shallow) {
          this.drawShallow(g, tx, ty, px, py, h, h2, h3);
        } else if (t === Terrain.Road) {
          this.drawRoad(g, tx, ty, px, py, h, h2, h3);
        } else if (t === Terrain.Pavement) {
          this.drawPavement(g, tx, ty, px, py, h, h2, h3);
        } else if (t === Terrain.Floor || t === Terrain.LockedDoor) {
          this.drawFloor(g, tx, ty, px, py, h, h2);
        } else if (t === Terrain.Farmland) {
          this.drawFarmland(g, tx, ty, px, py, h, h2, h3);
        } else if (t === Terrain.Mountain || t === Terrain.Wall) {
          this.drawWall(g, tx, ty, px, py, h, h2, h3);
        } else if (t === Terrain.Bridge || t === Terrain.BrokenBridge) {
          this.drawBridge(g, tx, ty, px, py, h, h2, t === Terrain.BrokenBridge);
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
        if (zg && zg[ty * w.w + tx] !== 0) continue; // the green edge only suits the start zone's colors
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
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!this.isDeep(tx + dx, ty + dy)) return false;
    return true;
  }

  // ---------------------------------------------------------------- zone terrains (rework phase 5)

  /** Lava: dark cooled crust plates over glowing orange, cracks brighter where they meet. Glow pulses live (drawShimmer). */
  private drawLava(g: CanvasRenderingContext2D, _tx: number, _ty: number, px: number, py: number, h: number, h2: number, h3: number): void {
    const T = TILE;
    const gr = g.createRadialGradient(px + T / 2, py + T / 2, 2, px + T / 2, py + T / 2, T * 0.75);
    gr.addColorStop(0, 'rgba(255,200,80,0.55)');
    gr.addColorStop(1, 'rgba(160,30,10,0.2)');
    g.fillStyle = gr;
    g.fillRect(px, py, T, T);
    const plates = 2 + Math.floor(h3 * 3);
    for (let k = 0; k < plates; k++) {
      const ox = px + 4 + ((h * (k + 2) * 23.7) % 1) * 22;
      const oy = py + 4 + ((h2 * (k + 6) * 15.1) % 1) * 22;
      const r = 3.5 + ((h3 * (k + 1) * 31.3) % 1) * 4;
      g.fillStyle = k % 2 ? 'rgba(50,22,16,0.85)' : 'rgba(70,30,20,0.8)';
      g.beginPath();
      g.ellipse(ox, oy, r, r * 0.75, h * 6 + k, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,150,50,0.55)';
      g.lineWidth = 0.9;
      g.stroke();
    }
  }

  /** Swamp bog: dark mud, wet sheen pools, a few reeds. Bubbles pop live (drawShimmer). */
  private drawBog(g: CanvasRenderingContext2D, px: number, py: number, h: number, h2: number, h3: number): void {
    g.fillStyle = 'rgba(30,26,14,0.45)';
    g.beginPath();
    g.ellipse(px + 8 + h2 * 16, py + 8 + h3 * 16, 7 + h * 5, 4 + h2 * 3, h * 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(120,140,90,0.18)';
    g.beginPath();
    g.ellipse(px + 6 + h3 * 18, py + 10 + h * 12, 5, 2.5, 0, 0, Math.PI * 2);
    g.fill();
    if (h2 > 0.55) {
      g.strokeStyle = 'rgba(96,110,50,0.85)';
      g.lineWidth = 1.3;
      const x = px + 6 + h * 20;
      const y = py + 22 - h3 * 6;
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.moveTo(x + k * 2.2, y);
        g.lineTo(x + k * 2.2 + (k - 1) * 1.5, y - 7 - k * 1.5);
        g.stroke();
      }
    }
  }

  /** Celestial sea: a soft white cloud puff floating over the water. */
  private drawCloud(g: CanvasRenderingContext2D, px: number, py: number, h: number, h2: number): void {
    g.fillStyle = 'rgba(255,255,255,0.35)';
    const x = px + 6 + h2 * 14;
    const y = py + 10 + h * 10;
    for (const [dx, dy, r] of [[0, 0, 6], [7, -2, 7], [14, 1, 5]] as const) {
      g.beginPath();
      g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      g.fill();
    }
  }

  // ---------------------------------------------------------------- atlas terrains (2026-12-18)

  /** Shallow water (fords, banks): light, sandy bottom pebbles, foam where it meets land. */
  private drawShallow(g: CanvasRenderingContext2D, tx: number, ty: number, px: number, py: number, h: number, h2: number, h3: number): void {
    const T = TILE;
    g.fillStyle = 'rgba(210,190,130,0.22)';
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(px + ((h3 * (k + 2) * 13.1) % 1) * 28 + 2, py + ((h2 * (k + 7) * 7.9) % 1) * 28 + 2, 2.2, 1.4, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(230,248,255,0.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(px + 4 + h * 6, py + 10 + h2 * 10);
    g.quadraticCurveTo(px + 14, py + 6 + h3 * 8, px + 26 - h2 * 4, py + 12 + h * 8);
    g.stroke();
    g.fillStyle = 'rgba(235,250,255,0.4)';
    if (!this.isWater(tx, ty - 1)) g.fillRect(px, py, T, 2);
    if (!this.isWater(tx - 1, ty)) g.fillRect(px, py, 2, T);
    if (!this.isWater(tx, ty + 1)) g.fillRect(px, py + T - 2, T, 2);
    if (!this.isWater(tx + 1, ty)) g.fillRect(px + T - 2, py, 2, T);
  }

  /** Dirt road: two darker wheel ruts along its direction, pebbles, grass creeping at the edges. */
  private drawRoad(g: CanvasRenderingContext2D, tx: number, ty: number, px: number, py: number, h: number, h2: number, h3: number): void {
    const T = TILE;
    const road = (dx: number, dy: number) => {
      const o = this.terrainAt(tx + dx, ty + dy);
      return o === Terrain.Road || o === Terrain.Pavement || o === Terrain.Bridge;
    };
    const horiz = road(-1, 0) || road(1, 0);
    const vert = road(0, -1) || road(0, 1);
    g.fillStyle = 'rgba(90,68,42,0.35)';
    if (horiz || !vert) {
      g.fillRect(px, py + T * 0.28, T, 3);
      g.fillRect(px, py + T * 0.66, T, 3);
    }
    if (vert) {
      g.fillRect(px + T * 0.28, py, 3, T);
      g.fillRect(px + T * 0.66, py, 3, T);
    }
    g.fillStyle = 'rgba(70,56,40,0.5)';
    for (let k = 0; k < 3; k++) g.fillRect(px + ((h3 * (k + 2) * 13.1) % 1) * 29, py + ((h2 * (k + 7) * 7.9) % 1) * 29, 2, 2);
    g.fillStyle = 'rgba(80,120,50,0.45)';
    if (!road(0, -1) && !horiz) g.fillRect(px, py, T, 2);
    if (h > 0.8) g.fillRect(px + h2 * 26, py + h3 * 26, 3, 2);
  }

  /** City pavement: cracked asphalt, faded lane dashes on long stretches, weeds in the cracks. */
  private drawPavement(g: CanvasRenderingContext2D, tx: number, ty: number, px: number, py: number, h: number, h2: number, h3: number): void {
    const T = TILE;
    const pav = (dx: number, dy: number) => this.terrainAt(tx + dx, ty + dy) === Terrain.Pavement;
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let k = 0; k < 6; k++) g.fillRect(px + ((h3 * (k + 2) * 13.1) % 1) * 29, py + ((h2 * (k + 7) * 7.9) % 1) * 29, 2, 1.5);
    // lane marks: a stretch three wide along x or y gets a dash on its middle row
    if (pav(-1, 0) && pav(1, 0) && pav(0, -1) && pav(0, 1) && ((tx + ty) & 3) < 2) {
      g.fillStyle = 'rgba(225,215,150,0.32)';
      if ((ty % 6) === 3) g.fillRect(px + 4, py + T / 2 - 1, T - 10, 2.5);
      else if ((tx % 6) === 3) g.fillRect(px + T / 2 - 1, py + 4, 2.5, T - 10);
    }
    if (h2 > 0.62) {
      g.strokeStyle = 'rgba(30,30,34,0.6)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(px + 3 + h3 * 8, py + 4 + h * 10);
      g.lineTo(px + 12 + h * 8, py + 14 + h3 * 4);
      g.lineTo(px + 20 + h2 * 8, py + 12 + h * 12);
      g.lineTo(px + 28, py + 26 - h3 * 6);
      g.stroke();
      if (h3 > 0.6) {
        g.fillStyle = 'rgba(90,130,60,0.6)';
        g.fillRect(px + 12 + h * 8, py + 13 + h3 * 4, 3, 2);
      }
    }
  }

  /** Building floor: worn planks (houses) or tiles (city), shadow from walls on the far sides. */
  private drawFloor(g: CanvasRenderingContext2D, tx: number, ty: number, px: number, py: number, h: number, h2: number): void {
    const T = TILE;
    const tiles = (Math.floor(tx / 6) + Math.floor(ty / 6)) % 3 === 0;
    if (tiles) {
      g.fillStyle = 'rgba(200,196,186,0.55)';
      g.fillRect(px, py, T, T);
      g.strokeStyle = 'rgba(60,56,50,0.35)';
      g.lineWidth = 1;
      g.strokeRect(px + 0.5, py + 0.5, T / 2, T / 2);
      g.strokeRect(px + T / 2 + 0.5, py + T / 2 + 0.5, T / 2 - 1, T / 2 - 1);
    } else {
      g.strokeStyle = 'rgba(70,48,28,0.45)';
      g.lineWidth = 1;
      for (let k = 1; k < 4; k++) {
        g.beginPath();
        g.moveTo(px, py + k * 8);
        g.lineTo(px + T, py + k * 8);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(px + 8 + h * 14, py);
      g.lineTo(px + 8 + h * 14, py + 8);
      g.moveTo(px + 4 + h2 * 20, py + 16);
      g.lineTo(px + 4 + h2 * 20, py + 24);
      g.stroke();
    }
    if (h2 > 0.9) {
      g.fillStyle = 'rgba(40,30,20,0.25)';
      g.beginPath();
      g.ellipse(px + 16, py + 16, 6, 4, h, 0, Math.PI * 2);
      g.fill();
    }
    const wall = (dx: number, dy: number) => {
      const o = this.terrainAt(tx + dx, ty + dy);
      return o === Terrain.Wall || o === Terrain.Mountain;
    };
    if (wall(0, -1)) {
      const gr = g.createLinearGradient(0, py, 0, py + 10);
      gr.addColorStop(0, 'rgba(0,0,0,0.45)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(px, py, T, 10);
    }
    if (wall(-1, 0)) {
      const gr = g.createLinearGradient(px, 0, px + 10, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.4)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(px, py, 10, T);
    }
  }

  /** Farmland: crop rows (furrows along x) with small green sprouts. */
  private drawFarmland(g: CanvasRenderingContext2D, _tx: number, ty: number, px: number, py: number, h: number, h2: number, h3: number): void {
    const T = TILE;
    for (let r = 0; r < 4; r++) {
      const y = py + r * 8;
      g.fillStyle = 'rgba(70,48,28,0.55)';
      g.fillRect(px, y + 5, T, 3);
      g.fillStyle = 'rgba(160,124,84,0.35)';
      g.fillRect(px, y + 2, T, 2);
      if ((ty + r) % 2 === 0) {
        g.fillStyle = h3 > 0.5 ? 'rgba(120,170,60,0.85)' : 'rgba(150,170,70,0.75)';
        for (let k = 0; k < 4; k++) g.fillRect(px + 3 + k * 8 + ((h * (k + 1) * 3.1) % 1) * 3, y + 2 + (h2 > 0.5 ? 0 : 1), 2.5, 3);
      }
    }
  }

  /** Bridge deck over water: planks across the crossing, posts and rails on the water sides; broken: gaps. */
  private drawBridge(g: CanvasRenderingContext2D, tx: number, ty: number, px: number, py: number, h: number, h2: number, broken: boolean): void {
    const T = TILE;
    const deck = (dx: number, dy: number) => {
      const o = this.terrainAt(tx + dx, ty + dy);
      return o === Terrain.Bridge || o === Terrain.BrokenBridge || o === Terrain.Road || o === Terrain.Pavement;
    };
    const wet = (dx: number, dy: number) => {
      const o = this.terrainAt(tx + dx, ty + dy);
      return o === Terrain.Water || o === Terrain.Shallow;
    };
    // Runs along x when its x neighbours are deck / land and a y neighbour is water.
    const alongX = (deck(-1, 0) || deck(1, 0)) && !(deck(0, -1) && deck(0, 1));
    const planks = 5;
    const pw = T / planks;
    for (let k = 0; k < planks; k++) {
      // broken: some planks missing (water shows), the rest dark and tilted
      const miss = broken && tileHash(tx * 5 + k, ty * 3 + k) < 0.45;
      if (miss) continue;
      const n = tileHash(tx * 3 + k, ty * 7);
      g.fillStyle = broken ? (n > 0.5 ? '#5a4632' : '#4a3a2a') : n > 0.6 ? '#9c7448' : n > 0.3 ? '#8c6840' : '#a47c4e';
      if (alongX) g.fillRect(px + k * pw + 0.5, py + 3, pw - 1.2, T - 6);
      else g.fillRect(px + 3, py + k * pw + 0.5, T - 6, pw - 1.2);
    }
    g.fillStyle = broken ? '#3a2a1c' : '#5e4228';
    if (alongX) {
      if (wet(0, -1) || !deck(0, -1)) g.fillRect(px, py, T, 3);
      if (wet(0, 1) || !deck(0, 1)) g.fillRect(px, py + T - 3, T, 3);
      if (!broken && (tx & 1) === 0) {
        g.fillStyle = '#4a3220';
        g.fillRect(px + 2, py, 4, 4);
        g.fillRect(px + 2, py + T - 4, 4, 4);
      }
    } else {
      if (wet(-1, 0) || !deck(-1, 0)) g.fillRect(px, py, 3, T);
      if (wet(1, 0) || !deck(1, 0)) g.fillRect(px + T - 3, py, 3, T);
      if (!broken && (ty & 1) === 0) {
        g.fillStyle = '#4a3220';
        g.fillRect(px, py + 2, 4, 4);
        g.fillRect(px + T - 4, py + 2, 4, 4);
      }
    }
    if (broken && h > 0.4) {
      g.strokeStyle = 'rgba(20,10,6,0.6)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(px + 4 + h2 * 8, py + 6);
      g.lineTo(px + 14 + h * 10, py + 22);
      g.stroke();
    }
  }
}
