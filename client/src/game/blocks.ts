/**
 * Dungeon walls as raised isometric blocks (2026-12-17). Only wall tiles next to a floor tile (8 neighbours) are
 * raised; the rest of the rock stays a flat dark void on the ground layer. Each block draws its top and the two
 * faces the camera sees (+y face = lower left, lit; +x face = lower right, shaded), each face only when the tile on
 * that side is not a wall. Faces and tops are cached texture canvases mapped with an affine transform.
 */
import { Terrain } from '../../../shared/index';
import { tileHash } from '../util/color';
import { ISO_H, ISO_LIFT, ISO_W, isoMatrix, isoX, isoY } from './iso';
import type { ClientWorld } from './world';

/** Wall height in tiles. */
export const WALL_H = 1.0;
const TEX = 64;

export class WallBlocks {
  /** 1 = raised wall tile. */
  readonly raised: Uint8Array;
  private readonly faces: HTMLCanvasElement[] = [];
  private readonly tops: HTMLCanvasElement[] = [];

  constructor(private readonly world: ClientWorld) {
    const { w, h } = world;
    this.raised = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!this.isWall(x, y)) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if ((dx || dy) && world.inBounds(x + dx, y + dy) && world.terrain[(y + dy) * w + x + dx] === Terrain.DungeonFloor) {
              near = true;
              break;
            }
          }
        }
        if (near) this.raised[y * w + x] = 1;
      }
    }
    for (let i = 0; i < 3; i++) {
      this.faces.push(paintFace(i));
      this.tops.push(paintTop(i));
    }
  }

  isWall(tx: number, ty: number): boolean {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return true;
    return w.terrain[ty * w.w + tx] === Terrain.DungeonWall;
  }

  /** Draws block (tx, ty). s: device px per view unit, (ox, oy): device px of the world origin. */
  draw(ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number, tx: number, ty: number): void {
    const v = Math.floor(tileHash(tx * 3 + 1, ty * 7 + 2) * 3);
    const lift = WALL_H * ISO_LIFT * s;
    const ux = (s * ISO_W) / 2;
    const uy = (s * ISO_H) / 2;
    const face = this.faces[v];
    // +y face (lower left), lit
    if (!this.isWall(tx, ty + 1)) {
      ctx.setTransform(ux, uy, 0, lift, isoX(tx, ty + 1) * s + ox, isoY(tx, ty + 1, WALL_H) * s + oy);
      ctx.drawImage(face, 0, 0, 1.01, 1.01);
    }
    // +x face (lower right), shaded
    if (!this.isWall(tx + 1, ty)) {
      ctx.setTransform(-ux, uy, 0, lift, isoX(tx + 1, ty) * s + ox, isoY(tx + 1, ty, WALL_H) * s + oy);
      ctx.drawImage(face, 0, 0, 1.01, 1.01);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, 0, 1.01, 1.01);
    }
    // top
    ctx.setTransform(...isoMatrix(s, ox, oy - lift));
    ctx.drawImage(this.tops[v], tx - 0.005, ty - 0.005, 1.01, 1.01);
  }
}

/** Brick face (variant v): rows of stone bricks with a lit top edge and a dark foot. */
function paintFace(v: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TEX;
  c.height = TEX;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a3242';
  g.fillRect(0, 0, TEX, TEX);
  const rows = 4;
  const rh = TEX / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r + v) % 2 ? TEX / 4 : 0;
    for (let k = -1; k < 3; k++) {
      const x0 = off + k * (TEX / 2);
      const sx = Math.max(0, x0 + 1.5);
      const ex = Math.min(TEX, x0 + TEX / 2 - 1.5);
      if (ex <= sx) continue;
      const n = tileHash(r * 5 + k + 3, v * 11 + 7);
      g.fillStyle = n < 0.3 ? '#5c5168' : n > 0.75 ? '#40384a' : '#524860';
      g.fillRect(sx, r * rh + 1.5, ex - sx, rh - 3);
      g.fillStyle = 'rgba(230,215,250,0.12)';
      g.fillRect(sx, r * rh + 1.5, ex - sx, 2);
    }
  }
  g.fillStyle = 'rgba(225,210,245,0.35)';
  g.fillRect(0, 0, TEX, 2.5);
  const foot = g.createLinearGradient(0, TEX * 0.7, 0, TEX);
  foot.addColorStop(0, 'rgba(0,0,0,0)');
  foot.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = foot;
  g.fillRect(0, TEX * 0.7, TEX, TEX * 0.3);
  if (v === 2) {
    // moss streak
    g.fillStyle = 'rgba(80,110,60,0.35)';
    g.fillRect(TEX * 0.6, 2, 5, TEX * 0.5);
  }
  return c;
}

/** Rough rock top (variant v). */
function paintTop(v: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TEX;
  c.height = TEX;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a4254';
  g.fillRect(0, 0, TEX, TEX);
  for (let k = 0; k < 14; k++) {
    const n1 = tileHash(k * 13 + v, 5);
    const n2 = tileHash(k * 7 + v * 3, 11);
    g.fillStyle = k % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(200,185,225,0.12)';
    g.fillRect(n1 * (TEX - 6), n2 * (TEX - 6), 4 + n2 * 5, 3 + n1 * 4);
  }
  g.strokeStyle = 'rgba(210,195,235,0.3)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, TEX - 2, TEX - 2);
  return c;
}
