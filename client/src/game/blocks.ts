/**
 * Raised isometric blocks (2026-12-17 dungeon walls; atlas + build mode 2026-12-18 for everything that stands up from
 * the ground as a block):
 * - terrain blocks: DungeonWall (only next to a floor), Mountain (tall dark rock, higher inside the range), Wall
 *   (ruined concrete / brick / plaster building walls, colour by city block), LockedDoor (metal door with a lamp:
 *   red, green while the own player holds its key);
 * - player buildings: wooden / stone walls and wooden doors (joined: faces between two blocks are never drawn).
 * Each block has a height (tiles); it draws its top and the two faces the camera sees (+y face = lower left, lit;
 * +x face = lower right, shaded), each only where the neighbour on that side is lower (from the neighbour's height up).
 * Faces and tops are cached texture canvases mapped with an affine transform.
 */
import { Terrain } from '../../../shared/index';
import type { BuildingType } from '../../../shared/index';
import { tileHash } from '../util/color';
import { ISO_H, ISO_LIFT, ISO_W, isoMatrix, isoX, isoY } from './iso';
import type { ClientWorld } from './world';

/** Dungeon wall height in tiles (kept for the renderer's pick boxes). */
export const WALL_H = 1.0;
const TEX = 64;

/** Block materials. */
export const Mat = {
  Dungeon: 1,
  Mountain: 2,
  Concrete: 3,
  Brick: 4,
  Plaster: 5,
  Door: 6,
  WallWood: 7,
  WallStone: 8,
  DoorWood: 9,
} as const;
export type Mat = (typeof Mat)[keyof typeof Mat];
const MAT_COUNT = 10;

/** Player building → block material (others are not blocks). */
export const BUILD_MAT: Partial<Record<BuildingType, Mat>> = { wall_wood: Mat.WallWood, wall_stone: Mat.WallStone, door_wood: Mat.DoorWood };
const BUILD_H: Record<number, number> = { [Mat.WallWood]: 1.0, [Mat.WallStone]: 1.08, [Mat.DoorWood]: 0.98 };

export class WallBlocks {
  /** Terrain block material per tile (0 = none). */
  readonly raised: Uint8Array;
  /** Terrain block height per tile, tiles. */
  readonly height: Float32Array;
  /** The own player holds the key of locked doors (green lamp). */
  keyHeld = false;
  private readonly faces: HTMLCanvasElement[][] = [];
  private readonly tops: HTMLCanvasElement[][] = [];
  /** Lit / shaded locked door faces: [red, green]. */
  private readonly doorFaces: HTMLCanvasElement[] = [];

  constructor(private readonly world: ClientWorld) {
    const { w, h } = world;
    this.raised = new Uint8Array(w * h);
    this.height = new Float32Array(w * h);
    this.rebuild(0, 0, w - 1, h - 1);
    for (let m = 0; m < MAT_COUNT; m++) {
      const f: HTMLCanvasElement[] = [];
      const t: HTMLCanvasElement[] = [];
      if (m > 0) for (let v = 0; v < 3; v++) {
        f.push(paintFace(m as Mat, v));
        t.push(paintTop(m as Mat, v));
      }
      this.faces.push(f);
      this.tops.push(t);
    }
    this.doorFaces.push(paintLockedDoor(false), paintLockedDoor(true));
  }

  /** Recomputes the terrain blocks of a tile rectangle (and one tile around it). */
  rebuild(x0: number, y0: number, x1: number, y1: number): void {
    const world = this.world;
    const { w } = world;
    const T = world.terrain;
    const fx0 = Math.max(0, x0 - 1);
    const fy0 = Math.max(0, y0 - 1);
    const fx1 = Math.min(world.w - 1, x1 + 1);
    const fy1 = Math.min(world.h - 1, y1 + 1);
    for (let y = fy0; y <= fy1; y++) {
      for (let x = fx0; x <= fx1; x++) {
        const i = y * w + x;
        const t = T[i];
        let m = 0;
        let hh = 0;
        if (t === Terrain.DungeonWall) {
          let near = false;
          for (let dy = -1; dy <= 1 && !near; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if ((dx || dy) && world.inBounds(x + dx, y + dy) && T[(y + dy) * w + x + dx] === Terrain.DungeonFloor) {
                near = true;
                break;
              }
            }
          }
          if (near) {
            m = Mat.Dungeon;
            hh = WALL_H;
          }
        } else if (t === Terrain.Mountain) {
          m = Mat.Mountain;
          // Ridges rise inside the range: count mountain tiles in the 5×5 around (edges stay low).
          let n = 0;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (world.inBounds(x + dx, y + dy) && T[(y + dy) * w + x + dx] === Terrain.Mountain) n++;
          const hs = world.hash[i];
          hh = 1.1 + (n / 25) * 0.9 + hs * 0.35 * (n / 25);
        } else if (t === Terrain.Wall) {
          const k = tileHash(Math.floor(x / 7) * 31 + 5, Math.floor(y / 7) * 17 + 3);
          m = k < 0.4 ? Mat.Concrete : k < 0.75 ? Mat.Brick : Mat.Plaster;
          // ruined: some wall tiles are broken lower
          hh = world.hash[i] < 0.12 ? 0.55 : 1.15 + ((x * 7 + y * 3) % 5 === 0 ? 0.1 : 0);
        } else if (t === Terrain.LockedDoor) {
          m = Mat.Door;
          hh = 1.15;
        }
        this.raised[i] = m;
        this.height[i] = hh;
      }
    }
  }

  /** Block height at a tile: terrain block or a player wall / door, 0 = none (outside: 0). */
  heightAt(tx: number, ty: number): number {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return 0;
    const i = ty * w.w + tx;
    const h = this.height[i];
    if (h > 0) return h;
    const b = w.buildingGrid[i];
    const m = b ? BUILD_MAT[b.type] : undefined;
    return m ? BUILD_H[m] : 0;
  }

  /** Material and height of the block at tile (tx, ty) into out; false = no block. */
  blockAt(tx: number, ty: number, out: { m: number; h: number }): boolean {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return false;
    const i = ty * w.w + tx;
    if (this.raised[i]) {
      out.m = this.raised[i];
      out.h = this.height[i];
      return true;
    }
    const b = w.buildingGrid[i];
    const m = b ? BUILD_MAT[b.type] : undefined;
    if (!m) return false;
    out.m = m;
    out.h = BUILD_H[m];
    return true;
  }

  /**
   * Draws block (tx, ty) of material m and height hh. s: device px per view unit, (ox, oy): device px of the world
   * origin. damage 0..1: cracks over the faces (player buildings).
   */
  draw(ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number, tx: number, ty: number, m: number, hh: number, damage = 0): void {
    const v = Math.floor(tileHash(tx * 3 + 1, ty * 7 + 2) * 3);
    const ux = (s * ISO_W) / 2;
    const uy = (s * ISO_H) / 2;
    const faces = this.faces[m];
    const face = m === Mat.Door ? this.doorFaces[this.keyHeld ? 1 : 0] : faces[v];
    // +y face (lower left), lit
    const hl = this.heightAt(tx, ty + 1);
    if (hl < hh - 0.01) {
      const lift = (hh - hl) * ISO_LIFT * s;
      ctx.setTransform(ux, uy, 0, lift, isoX(tx, ty + 1) * s + ox, isoY(tx, ty + 1, hh) * s + oy);
      ctx.drawImage(face, 0, 0, 1.01, 1.01);
      if (damage > 0) drawCracks(ctx, tx, ty, damage);
    }
    // +x face (lower right), shaded
    const hr = this.heightAt(tx + 1, ty);
    if (hr < hh - 0.01) {
      const lift = (hh - hr) * ISO_LIFT * s;
      ctx.setTransform(-ux, uy, 0, lift, isoX(tx + 1, ty) * s + ox, isoY(tx + 1, ty, hh) * s + oy);
      ctx.drawImage(m === Mat.Door ? faces[0] : face, 0, 0, 1.01, 1.01);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, 0, 1.01, 1.01);
      if (damage > 0) drawCracks(ctx, tx + 7, ty, damage);
    }
    // top
    ctx.setTransform(...isoMatrix(s, ox, oy - hh * ISO_LIFT * s));
    ctx.drawImage(this.tops[m][v], tx - 0.005, ty - 0.005, 1.01, 1.01);
  }
}

/** Cracks on a face (unit square transform): more of them the more damaged. */
function drawCracks(ctx: CanvasRenderingContext2D, tx: number, ty: number, damage: number): void {
  const n = damage > 0.66 ? 3 : damage > 0.33 ? 2 : 1;
  ctx.strokeStyle = 'rgba(15,8,4,0.75)';
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  for (let k = 0; k < n; k++) {
    const a = tileHash(tx * 11 + k, ty * 5 + k * 3);
    const b = tileHash(tx * 2 + k * 7, ty * 13 + 1);
    let x = 0.15 + a * 0.7;
    let y = 0.05 + b * 0.2;
    ctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (tileHash(tx + j * 3 + k, ty + j) - 0.5) * 0.3;
      y += 0.18 + b * 0.06;
      ctx.lineTo(x, Math.min(0.98, y));
    }
  }
  ctx.stroke();
}

// ---------------------------------------------------------------- textures

interface Pal {
  base: string;
  a: string;
  b: string;
  c: string;
  hi: string;
  top: string;
}
const PAL: Record<number, Pal> = {
  [Mat.Dungeon]: { base: '#3a3242', a: '#5c5168', b: '#40384a', c: '#524860', hi: 'rgba(230,215,250,0.12)', top: '#4a4254' },
  [Mat.Mountain]: { base: '#4a443e', a: '#5e5750', b: '#3e3934', c: '#544d46', hi: 'rgba(240,230,210,0.1)', top: '#6a625a' },
  [Mat.Concrete]: { base: '#7a7a7e', a: '#8a8a8e', b: '#6a6a70', c: '#808086', hi: 'rgba(255,255,255,0.08)', top: '#5c5c60' },
  [Mat.Brick]: { base: '#6a3a2e', a: '#8a4a38', b: '#6e3a2c', c: '#7c4434', hi: 'rgba(255,220,200,0.1)', top: '#5a4a44' },
  [Mat.Plaster]: { base: '#a8987a', a: '#b8a888', b: '#988a6e', c: '#ae9e80', hi: 'rgba(255,250,230,0.1)', top: '#6a6056' },
  [Mat.Door]: { base: '#4a4e56', a: '#5a5e66', b: '#44484e', c: '#52565e', hi: 'rgba(255,255,255,0.1)', top: '#3a3e44' },
  [Mat.WallWood]: { base: '#6a4526', a: '#8f6337', b: '#6e4a28', c: '#7e5630', hi: 'rgba(255,220,160,0.12)', top: '#8f6337' },
  [Mat.WallStone]: { base: '#5c5c66', a: '#85858f', b: '#62626c', c: '#74747e', hi: 'rgba(230,230,240,0.12)', top: '#85858f' },
  [Mat.DoorWood]: { base: '#5a3a20', a: '#a0703c', b: '#8a5e32', c: '#966838', hi: 'rgba(255,220,160,0.12)', top: '#6a4526' },
};

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = TEX;
  c.height = TEX;
  return [c, c.getContext('2d')!];
}

function footShade(g: CanvasRenderingContext2D): void {
  const foot = g.createLinearGradient(0, TEX * 0.7, 0, TEX);
  foot.addColorStop(0, 'rgba(0,0,0,0)');
  foot.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = foot;
  g.fillRect(0, TEX * 0.7, TEX, TEX * 0.3);
}

/** Face of material m (variant v). */
function paintFace(m: Mat, v: number): HTMLCanvasElement {
  const [c, g] = canvas();
  const p = PAL[m];
  g.fillStyle = p.base;
  g.fillRect(0, 0, TEX, TEX);
  if (m === Mat.Mountain) {
    // rock strata, cracks and a lit rim
    for (let k = 0; k < 18; k++) {
      const n1 = tileHash(k * 13 + v, 5);
      const n2 = tileHash(k * 7 + v * 3, 11);
      g.fillStyle = k % 3 === 0 ? p.a : k % 3 === 1 ? p.b : p.c;
      g.beginPath();
      g.moveTo(n1 * TEX, n2 * TEX);
      g.lineTo(n1 * TEX + 10 + n2 * 14, n2 * TEX + 3);
      g.lineTo(n1 * TEX + 6 + n2 * 10, n2 * TEX + 10 + n1 * 8);
      g.lineTo(n1 * TEX - 4, n2 * TEX + 8);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = 'rgba(20,16,12,0.55)';
    g.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      const x = tileHash(k * 5 + v, 9) * TEX;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 6 - k * 4, TEX * 0.4);
      g.lineTo(x - 2, TEX * 0.8);
      g.stroke();
    }
    g.fillStyle = 'rgba(240,230,210,0.25)';
    g.fillRect(0, 0, TEX, 2.5);
    footShade(g);
    return c;
  }
  if (m === Mat.WallWood || m === Mat.DoorWood) {
    // vertical logs / planks
    const n = m === Mat.DoorWood ? 4 : 5;
    const w = TEX / n;
    for (let k = 0; k < n; k++) {
      const t = tileHash(k * 3 + v, 17);
      g.fillStyle = t < 0.33 ? p.a : t < 0.66 ? p.b : p.c;
      g.fillRect(k * w + 1, 0, w - 2, TEX);
      g.fillStyle = 'rgba(40,24,10,0.35)';
      g.fillRect(k * w + w * 0.3, 4 + t * 20, 2, 8);
    }
    if (m === Mat.DoorWood) {
      g.fillStyle = '#5a3a20';
      g.fillRect(0, TEX * 0.22, TEX, 6);
      g.fillRect(0, TEX * 0.7, TEX, 6);
      g.fillStyle = '#e8c860';
      g.beginPath();
      g.arc(TEX * 0.78, TEX * 0.5, 3, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = '#4a3020';
      g.fillRect(0, TEX * 0.3, TEX, 3);
      g.fillRect(0, TEX * 0.72, TEX, 3);
    }
    g.fillStyle = p.hi;
    g.fillRect(0, 0, TEX, 3);
    footShade(g);
    return c;
  }
  // bricks / blocks (dungeon, concrete, brick, plaster, stone walls, metal door frame)
  const rows = m === Mat.Concrete || m === Mat.Plaster ? 2 : m === Mat.Door ? 1 : 4;
  const rh = TEX / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r + v) % 2 ? TEX / 4 : 0;
    for (let k = -1; k < 3; k++) {
      const x0 = off + k * (TEX / 2);
      const sx = Math.max(0, x0 + 1.5);
      const ex = Math.min(TEX, x0 + TEX / 2 - 1.5);
      if (ex <= sx) continue;
      const n = tileHash(r * 5 + k + 3 + m * 17, v * 11 + 7);
      g.fillStyle = n < 0.3 ? p.a : n > 0.75 ? p.b : p.c;
      g.fillRect(sx, r * rh + 1.5, ex - sx, rh - 3);
      g.fillStyle = p.hi;
      g.fillRect(sx, r * rh + 1.5, ex - sx, 2);
    }
  }
  if (m === Mat.Concrete || m === Mat.Plaster || m === Mat.Brick) {
    // a broken window and grime streaks on city walls
    if (v !== 1) {
      g.fillStyle = '#1a1c20';
      g.fillRect(TEX * 0.3, TEX * 0.22, TEX * 0.36, TEX * 0.3);
      g.fillStyle = 'rgba(150,180,200,0.35)';
      g.beginPath();
      g.moveTo(TEX * 0.3, TEX * 0.22);
      g.lineTo(TEX * 0.5, TEX * 0.22);
      g.lineTo(TEX * 0.3, TEX * 0.42);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.lineWidth = 2;
      g.strokeRect(TEX * 0.3, TEX * 0.22, TEX * 0.36, TEX * 0.3);
    }
    g.fillStyle = 'rgba(30,30,20,0.22)';
    g.fillRect(TEX * (0.1 + v * 0.25), TEX * 0.55, 4, TEX * 0.4);
  }
  if (m === Mat.WallStone) {
    g.fillStyle = 'rgba(70,90,60,0.25)';
    g.fillRect(TEX * 0.12 * (v + 1), TEX * 0.6, 6, TEX * 0.35);
  }
  g.fillStyle = 'rgba(225,210,245,0.3)';
  g.fillRect(0, 0, TEX, 2.5);
  footShade(g);
  if (m === Mat.Dungeon && v === 2) {
    g.fillStyle = 'rgba(80,110,60,0.35)';
    g.fillRect(TEX * 0.6, 2, 5, TEX * 0.5);
  }
  return c;
}

/** Locked metal door: grey frame, a reinforced door, a lamp above (red: locked, green: you hold the key). */
function paintLockedDoor(open: boolean): HTMLCanvasElement {
  const [c, g] = canvas();
  g.fillStyle = '#3a3e44';
  g.fillRect(0, 0, TEX, TEX);
  g.fillStyle = '#6a6e76';
  g.fillRect(TEX * 0.18, TEX * 0.22, TEX * 0.64, TEX * 0.78);
  g.strokeStyle = '#2a2c30';
  g.lineWidth = 2;
  g.strokeRect(TEX * 0.18, TEX * 0.22, TEX * 0.64, TEX * 0.78);
  g.fillStyle = '#585c64';
  for (let k = 0; k < 3; k++) g.fillRect(TEX * 0.22, TEX * (0.34 + k * 0.2), TEX * 0.56, 4);
  // card reader
  g.fillStyle = '#222';
  g.fillRect(TEX * 0.7, TEX * 0.55, 6, 10);
  g.fillStyle = open ? '#5aff7a' : '#ff4030';
  g.fillRect(TEX * 0.7 + 1, TEX * 0.55 + 1, 4, 3);
  // lamp
  g.fillStyle = open ? '#4cff6a' : '#ff3a2a';
  g.beginPath();
  g.arc(TEX / 2, TEX * 0.11, 5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.fillRect(TEX / 2 - 2, TEX * 0.11 - 3, 2, 2);
  footShade(g);
  return c;
}

/** Top of material m (variant v). */
function paintTop(m: Mat, v: number): HTMLCanvasElement {
  const [c, g] = canvas();
  const p = PAL[m];
  g.fillStyle = p.top;
  g.fillRect(0, 0, TEX, TEX);
  if (m === Mat.WallWood || m === Mat.DoorWood) {
    g.fillStyle = 'rgba(60,36,16,0.45)';
    for (let k = 1; k < 5; k++) g.fillRect(k * (TEX / 5) - 1, 0, 2, TEX);
    g.strokeStyle = 'rgba(255,220,160,0.25)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, TEX - 2, TEX - 2);
    return c;
  }
  for (let k = 0; k < 14; k++) {
    const n1 = tileHash(k * 13 + v + m * 5, 5);
    const n2 = tileHash(k * 7 + v * 3, 11 + m);
    g.fillStyle = k % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(220,210,235,0.12)';
    g.fillRect(n1 * (TEX - 6), n2 * (TEX - 6), 4 + n2 * 5, 3 + n1 * 4);
  }
  if (m === Mat.Mountain && v === 0) {
    // a little snow / pale rock on some peaks
    g.fillStyle = 'rgba(235,235,240,0.35)';
    g.beginPath();
    g.ellipse(TEX / 2, TEX / 2, TEX * 0.22, TEX * 0.16, 0.4, 0, Math.PI * 2);
    g.fill();
  }
  if (m === Mat.Concrete || m === Mat.Brick || m === Mat.Plaster) {
    // rubble on ruined wall tops
    g.fillStyle = 'rgba(40,36,34,0.45)';
    g.fillRect(TEX * 0.2 * (v + 1), TEX * 0.3, 8, 6);
  }
  g.strokeStyle = m === Mat.Mountain ? 'rgba(20,16,12,0.25)' : 'rgba(210,195,235,0.3)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, TEX - 2, TEX - 2);
  return c;
}
