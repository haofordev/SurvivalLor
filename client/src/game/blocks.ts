/**
 * Raised isometric blocks (2026-12-17 dungeon walls; atlas + build mode 2026-12-18 for everything that stands up from
 * the ground as a block):
 * - terrain blocks: DungeonWall (only next to a floor), Mountain (only its height; crags.ts paints it), Wall
 *   (ruined concrete / brick / plaster building walls, colour by city block);
 * - player buildings: wooden / stone walls and wooden doors (joined: faces between two blocks are never drawn).
 * Each block has a height (tiles); it draws its top and the two faces the camera sees (+y face = lower left, lit;
 * +x face = lower right, shaded), each only where the neighbour on that side is lower (from the neighbour's height up).
 * Faces and tops are cached texture canvases mapped with an affine transform.
 */
import { Terrain, ZONES } from '../../../shared/index';
import type { BuildingType } from '../../../shared/index';
import { tileHash } from '../util/color';
import { beam, blotches, cracks, rngOf, stones, wall, type Brush, type WallMat } from './art/exteriorKit';
import { css, darker, lighter, mixRgb } from './groundArt';
import { crystal } from './art/floraKit';
import { LAYER_PALETTES, LAYER_ROCK, type LayerPalette } from './art/floraLayers';
import { zoneOfTile } from './zonePalette';
import { ISO_H, ISO_LIFT, ISO_W, isoMatrix, isoX, isoY } from './iso';
import { rockScale } from './groundStore';
import type { ClientWorld } from './world';
import type { RGB } from './zonePalette';

/** Dungeon wall height in tiles (kept for the renderer's pick boxes). */
export const WALL_H = 1.0;
const TEX = 128;

/** Block materials. */
export const Mat = {
  Dungeon: 1,
  Mountain: 2,
  Concrete: 3,
  Brick: 4,
  Plaster: 5,
  WallWood: 6,
  WallStone: 7,
  DoorWood: 8,
  /** Crystal clusters (Terrain.Crystal): a sprite, not a block. */
  Crystal: 9,
  /** Carved walls of the peoples: Carved + index in LAYER_PALETTES. */
  Carved: 10,
} as const;
export type Mat = (typeof Mat)[keyof typeof Mat];
const CARVED_H = 1.15;

/** Player building → block material (others are not blocks). */
export const BUILD_MAT: Partial<Record<BuildingType, Mat>> = { wall_wood: Mat.WallWood, wall_stone: Mat.WallStone, door_wood: Mat.DoorWood };
const BUILD_H: Record<number, number> = { [Mat.WallWood]: 1.0, [Mat.WallStone]: 1.08, [Mat.DoorWood]: 0.98 };

export class WallBlocks {
  /** Terrain block material per tile (0 = none). */
  readonly raised: Uint8Array;
  /** Terrain block height per tile, tiles. */
  readonly height: Float32Array;
  private readonly faces: HTMLCanvasElement[][] = [];
  private readonly tops: HTMLCanvasElement[][] = [];

  /** `world` is replaced when a new Game takes over the streamed ground. */
  constructor(public world: ClientWorld) {
    const { w, h } = world;
    this.raised = new Uint8Array(w * h);
    this.height = new Float32Array(w * h);
    const { win } = world;
    if (world.ground) {
      for (const c of world.ground.known) this.rebuild(...world.ground.rect(c));
      // rock looks two tiles around
      world.ground.on((x0, y0, x1, y1) => this.rebuild(x0 - 1, y0 - 1, x1 + 1, y1 + 1));
    } else this.rebuild(win.x0, win.y0, win.x1 - 1, win.y1 - 1);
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
        } else if (t === Terrain.Crystal) {
          m = Mat.Crystal;
        } else if (t === Terrain.CarvedWall) {
          const p = LAYER_PALETTES.indexOf(ZONES[zoneOfTile(world, x, y)].palette as LayerPalette);
          m = Mat.Carved + (p < 0 ? 2 : p);
          hh = CARVED_H;
        } else if (t === Terrain.Mountain || t === Terrain.RootWall) {
          m = Mat.Mountain;
          // Ridges rise inside the range: count mountain tiles in the 5×5 around (edges stay low).
          let n = 0;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (world.inBounds(x + dx, y + dy) && T[(y + dy) * w + x + dx] === Terrain.Mountain) n++;
          const hs = world.hash[i];
          hh = (1.1 + (n / 25) * 0.9 + hs * 0.35 * (n / 25)) * rockScale(world, y);
        } else if (t === Terrain.Wall) {
          const k = tileHash(Math.floor(x / 7) * 31 + 5, Math.floor(y / 7) * 17 + 3);
          m = k < 0.4 ? Mat.Concrete : k < 0.75 ? Mat.Brick : Mat.Plaster;
          // ruined: some wall tiles are broken lower
          const hs = world.hash[i];
          hh = hs < 0.3 ? 0.4 + hs * 1.4 : hs < 0.45 ? 0.95 : 1.2;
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
    // city walls: a window only in the full height ones
    const v = m >= Mat.Concrete && m <= Mat.Plaster && hh < 1 ? 1 : Math.floor(tileHash(tx * 3 + 1, ty * 7 + 2) * 3);
    const ux = (s * ISO_W) / 2;
    const uy = (s * ISO_H) / 2;
    const faces = (this.faces[m] ??= []);
    const face = (faces[v] ??= m >= Mat.Carved ? paintCarved(m - Mat.Carved, v) : paintFace(m as Mat, v));
    const tops = (this.tops[m] ??= []);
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
      ctx.drawImage(face, 0, 0, 1.01, 1.01);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, 0, 1.01, 1.01);
      if (damage > 0) drawCracks(ctx, tx + 7, ty, damage);
    }
    // top
    ctx.setTransform(...isoMatrix(s, ox, oy - hh * ISO_LIFT * s));
    ctx.drawImage((tops[v] ??= m >= Mat.Carved ? paintCarvedTop(m - Mat.Carved, v) : paintTop(m as Mat, v)), tx - 0.005, ty - 0.005, 1.01, 1.01);
    // deep inside a mass of masonry: solid dark, so it never reads as a paved floor
    if (m >= Mat.Carved) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.heightAt(tx + dx, ty + dy) > 0) n++;
      if (n === 9) {
        ctx.fillStyle = 'rgba(8,6,14,0.62)';
        ctx.fillRect(tx - 0.005, ty - 0.005, 1.01, 1.01);
      }
    }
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

const STONE: RGB = [138, 138, 148];
const WOOD: RGB = [150, 104, 62];
const WOOD_DARK: RGB = [92, 62, 38];
const DUNGEON: RGB = [92, 82, 108];
const CITY: Partial<Record<Mat, [WallMat, RGB, RGB]>> = {
  [Mat.Concrete]: ['concrete', [150, 150, 154], [110, 110, 116]],
  [Mat.Brick]: ['brick', [150, 84, 66], [176, 166, 150]],
  [Mat.Plaster]: ['plaster', [196, 180, 146], [150, 136, 112]],
};
/** Colour of a block's top. */
const TOPS: Partial<Record<Mat, RGB>> = { [Mat.Dungeon]: [84, 76, 98], [Mat.WallStone]: [158, 158, 168], [Mat.Concrete]: [128, 128, 132], [Mat.Brick]: [120, 96, 86], [Mat.Plaster]: [150, 138, 118] };

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = TEX;
  c.height = TEX;
  return [c, c.getContext('2d')!];
}

function footShade(g: CanvasRenderingContext2D): void {
  const foot = g.createLinearGradient(0, TEX * 0.6, 0, TEX);
  foot.addColorStop(0, 'rgba(18,18,44,0)');
  foot.addColorStop(1, 'rgba(18,18,44,0.5)');
  g.fillStyle = foot;
  g.fillRect(0, TEX * 0.6, TEX, TEX * 0.4);
}

/** Face of material m (variant v), painted like the walls of the houses (exteriorKit.ts): plane 0..1 × 0..1, v up. */
function paintFace(m: Mat, v: number): HTMLCanvasElement {
  const [c, g] = canvas();
  if (m === Mat.Mountain) return c; // crags.ts paints mountains
  const k: Brush = { g, r: rngOf(m * 97 + v * 13 + 5) };
  g.setTransform(TEX, 0, 0, -TEX, 0, TEX);
  const city = CITY[m];
  if (city) {
    wall(k, city[0], 1, 1, city[1], city[2], true);
    if (v !== 1) {
      g.fillStyle = css(darker(city[1], 0.35));
      g.fillRect(0.27, 0.38, 0.44, 0.44);
      g.fillStyle = '#15171d';
      g.fillRect(0.31, 0.42, 0.36, 0.36);
      g.fillStyle = 'rgba(150,180,200,0.4)';
      g.beginPath();
      g.moveTo(0.31, 0.78);
      g.lineTo(0.52, 0.78);
      g.lineTo(0.31, 0.55);
      g.fill();
    }
    cracks(k, 1, 1, 2, 0.4);
  } else if (m === Mat.WallWood) {
    // upright logs, sharpened look, tied by two beams
    const n = 4;
    for (let i = 0; i < n; i++) {
      const col = k.r() > 0.5 ? lighter(WOOD, k.r() * 0.12) : darker(WOOD, k.r() * 0.16);
      const gr = g.createLinearGradient(i / n, 0, (i + 1) / n, 0);
      gr.addColorStop(0, css(darker(col, 0.55)));
      gr.addColorStop(0.16, css(lighter(col, 0.08)));
      gr.addColorStop(0.42, css(lighter(col, 0.22)));
      gr.addColorStop(0.8, css(darker(col, 0.2)));
      gr.addColorStop(1, css(darker(col, 0.6)));
      g.fillStyle = gr;
      g.fillRect(i / n, 0, 1 / n + 0.002, 1);
      for (let j = 0; j < 5; j++) {
        g.fillStyle = css(darker(col, 0.5), 0.4);
        g.fillRect((i + 0.2 + k.r() * 0.6) / n, k.r() * 0.7, 0.009, 0.1 + k.r() * 0.25);
      }
    }
    for (const y of [0.24, 0.74]) {
      beam(k, 0, y, 1, y, 0.11, WOOD_DARK);
      g.fillStyle = 'rgba(210,186,130,0.85)';
      for (let i = 0; i < n; i += 2) for (let j = -1; j <= 1; j++) g.fillRect((i + 0.5) / n - 0.012 + j * 0.03, y - 0.065, 0.018, 0.13);
    }
  } else if (m === Mat.DoorWood) {
    wall(k, 'plank', 1, 1, darker(WOOD, 0.22), WOOD_DARK, true);
    // frame, door leaf with iron bands and a ring
    g.fillStyle = css(WOOD_DARK);
    g.fillRect(0.12, 0, 0.76, 0.96);
    g.fillStyle = css(lighter(WOOD_DARK, 0.25));
    g.fillRect(0.12, 0.93, 0.76, 0.03);
    g.fillRect(0.12, 0, 0.025, 0.96);
    g.save();
    g.beginPath();
    g.rect(0.2, 0, 0.6, 0.87);
    g.clip();
    g.translate(0.2, 0);
    wall(k, 'plank', 0.6, 0.87, lighter(WOOD, 0.14), WOOD_DARK, true);
    g.fillStyle = '#4a4e58';
    for (const y of [0.16, 0.64]) {
      g.fillRect(0, y, 0.52, 0.075);
      g.fillStyle = '#9aa0ac';
      for (let i = 0; i < 4; i++) g.fillRect(0.05 + i * 0.13, y + 0.028, 0.022, 0.022);
      g.fillStyle = '#4a4e58';
    }
    g.restore();
    g.strokeStyle = '#e4c062';
    g.lineWidth = 0.022;
    g.beginPath();
    g.arc(0.7, 0.42, 0.045, 0, 7);
    g.stroke();
  } else {
    const col = m === Mat.Dungeon ? DUNGEON : STONE;
    stones(k, 1, 1, col, m === Mat.Dungeon ? 0.3 : 0.24);
    blotches(k, 0, 0, 1, 1, col, 0.22, 4);
    if (v === 2) blotches(k, 0, 0, 1, 0.35, [84, 116, 62], 0.6, 5);
    if (m === Mat.Dungeon && v === 1) cracks(k, 1, 1, 2, 0.6);
    if (m === Mat.WallStone) {
      // a course of dressed stone along the top
      g.fillStyle = css(lighter(STONE, 0.2));
      g.fillRect(0, 0.88, 1, 0.12);
      g.fillStyle = css(darker(STONE, 0.4), 0.7);
      g.fillRect(0, 0.865, 1, 0.016);
      g.fillRect(0.5, 0.88, 0.012, 0.12);
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = 'rgba(255,240,210,0.28)';
  g.fillRect(0, 0, TEX, 3);
  footShade(g);
  return c;
}

/** Top of material m (variant v). */
function paintTop(m: Mat, v: number): HTMLCanvasElement {
  const [c, g] = canvas();
  if (m === Mat.Mountain) return c;
  const k: Brush = { g, r: rngOf(m * 51 + v * 7 + 3) };
  g.scale(TEX, TEX);
  if (m === Mat.WallWood || m === Mat.DoorWood) {
    const col = m === Mat.DoorWood ? WOOD_DARK : WOOD;
    g.fillStyle = css(darker(col, 0.45));
    g.fillRect(0, 0, 1, 1);
    // log ends
    const n = m === Mat.DoorWood ? 0 : 4;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const [x, y] = [(i + 0.5) / n, (j + 0.5) / n];
        for (const [q, s] of [[0.12, lighter(col, 0.05)], [0.1, lighter(col, 0.3)], [0.055, lighter(col, 0.12)]] as const) {
          g.fillStyle = css(s);
          g.beginPath();
          g.arc(x, y, q, 0, 7);
          g.fill();
        }
      }
    }
    if (!n) wall(k, 'plank', 1, 1, lighter(col, 0.15), col, true);
    return c;
  }
  const col = TOPS[m] ?? STONE;
  if (m === Mat.Dungeon || m === Mat.WallStone) stones(k, 1, 1, col, 0.42);
  else {
    g.fillStyle = css(col);
    g.fillRect(0, 0, 1, 1);
  }
  blotches(k, 0, 0, 1, 1, col, 0.25, 6);
  g.fillStyle = 'rgba(255,240,210,0.14)';
  g.fillRect(0, 0, 1, 1);
  return c;
}

// ---------------------------------------------------------------- walls of the peoples, crystals

/** Trim metal and light of the carved walls. */
const CARVE: Record<LayerPalette, { trim: RGB; light: RGB; sign: 'leaf' | 'rune' | 'scale' | 'wave' | 'niche' | 'sun' }> = {
  canopy: { trim: [196, 168, 84], light: [190, 255, 150], sign: 'leaf' }, ironroot: { trim: [150, 96, 58], light: [255, 176, 80], sign: 'rune' },
  stonehalls: { trim: [204, 158, 74], light: [255, 170, 72], sign: 'rune' }, grotto: { trim: [150, 176, 204], light: [110, 236, 255], sign: 'rune' },
  serpent: { trim: [212, 168, 70], light: [120, 240, 170], sign: 'scale' }, reef: { trim: [220, 196, 150], light: [130, 240, 230], sign: 'wave' },
  atlantis: { trim: [226, 190, 98], light: [120, 230, 255], sign: 'wave' }, dragonsky: { trim: [220, 140, 60], light: [255, 150, 70], sign: 'scale' },
  crypts: { trim: [138, 138, 158], light: [130, 246, 206], sign: 'niche' }, abyss: { trim: [128, 60, 54], light: [255, 78, 40], sign: 'rune' },
  divine: { trim: [240, 200, 96], light: [255, 236, 170], sign: 'sun' }, fallen: { trim: [150, 126, 90], light: [190, 100, 255], sign: 'sun' },
};

function paintCarved(p: number, v: number): HTMLCanvasElement {
  const pal = LAYER_PALETTES[p];
  const col = LAYER_ROCK[pal][0];
  const { trim, light, sign } = CARVE[pal];
  const [c, g] = canvas();
  const k: Brush = { g, r: rngOf(p * 131 + v * 17 + 9) };
  g.setTransform(TEX, 0, 0, -TEX, 0, TEX);
  stones(k, 1, 1, col, 0.3);
  blotches(k, 0, 0, 1, 1, col, 0.2, 4);
  const bar = (x: number, y: number, w: number, h: number, cc: RGB): void => {
    g.fillStyle = css(darker(cc, 0.5));
    g.fillRect(x, y - 0.014, w, h + 0.014);
    g.fillStyle = css(cc);
    g.fillRect(x, y, w, h);
    g.fillStyle = css(lighter(cc, 0.35));
    g.fillRect(x, y + h - 0.016, w, 0.016);
  };
  // plinth, cornice with a metal line, a flat pillar on the joint
  bar(0, 0, 1, 0.13, darker(col, 0.14));
  bar(0, 0.84, 1, 0.16, lighter(col, 0.14));
  bar(0, 0.8, 1, 0.035, trim);
  for (const x of [0, 0.9]) {
    g.fillStyle = css(lighter(col, 0.1));
    g.fillRect(x, 0.13, 0.1, 0.67);
    g.fillStyle = css(darker(col, 0.45), 0.7);
    g.fillRect(x ? x - 0.012 : 0.1, 0.13, 0.014, 0.67);
  }
  if (v === 1) {
    // a sunk panel with the sign of the people, alight
    g.fillStyle = css(darker(col, 0.5));
    g.fillRect(0.26, 0.22, 0.48, 0.5);
    g.fillStyle = css(darker(col, 0.3));
    g.fillRect(0.28, 0.22, 0.46, 0.48);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const path = (): void => {
      g.beginPath();
      if (sign === 'rune') {
        for (const [a, b] of [[0.38, 0.46], [0.5, 0.62], [0.62, 0.46]]) g.lineTo(a, b);
        g.moveTo(0.38, 0.34);
        for (const [a, b] of [[0.5, 0.5], [0.62, 0.34]]) g.lineTo(a, b);
        g.moveTo(0.5, 0.5);
        g.lineTo(0.5, 0.28);
      } else if (sign === 'scale') {
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3 - (j % 2); i++) {
          const [x, y] = [0.37 + i * 0.13 + (j % 2) * 0.065, 0.6 - j * 0.12];
          g.moveTo(x + 0.06, y);
          g.arc(x, y, 0.06, 0, Math.PI, true);
        }
      } else if (sign === 'wave') {
        for (const y of [0.35, 0.47, 0.59]) {
          g.moveTo(0.34, y);
          g.bezierCurveTo(0.42, y + 0.1, 0.46, y - 0.1, 0.5, y);
          g.bezierCurveTo(0.54, y + 0.1, 0.6, y - 0.1, 0.66, y);
        }
      } else if (sign === 'leaf') {
        g.moveTo(0.5, 0.26);
        g.bezierCurveTo(0.34, 0.4, 0.36, 0.56, 0.5, 0.66);
        g.bezierCurveTo(0.64, 0.56, 0.66, 0.4, 0.5, 0.26);
        g.lineTo(0.5, 0.56);
      } else if (sign === 'niche') {
        g.moveTo(0.38, 0.28);
        g.lineTo(0.38, 0.5);
        g.arc(0.5, 0.5, 0.12, Math.PI, 0, true);
        g.lineTo(0.62, 0.28);
        g.moveTo(0.5, 0.32);
        g.lineTo(0.5, 0.44);
      } else {
        g.arc(0.5, 0.47, 0.08, 0, 7);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          g.moveTo(0.5 + Math.cos(a) * 0.12, 0.47 + Math.sin(a) * 0.12);
          g.lineTo(0.5 + Math.cos(a) * 0.19, 0.47 + Math.sin(a) * 0.19);
        }
      }
      g.stroke();
    };
    for (const [w, a] of [[0.09, 0.18], [0.055, 0.35]]) {
      g.lineWidth = w;
      g.strokeStyle = css(light, a);
      path();
    }
    g.lineWidth = 0.022;
    g.strokeStyle = css(lighter(light, 0.3));
    path();
  } else if (v === 2) {
    cracks(k, 1, 1, 2, 0.5);
    if (pal === 'fallen' || pal === 'crypts' || pal === 'reef') blotches(k, 0, 0, 1, 0.4, mixRgb(col, light, 0.25), 0.5, 5);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  footShade(g);
  return c;
}

function paintCarvedTop(p: number, v: number): HTMLCanvasElement {
  const pal = LAYER_PALETTES[p];
  const [c, g] = canvas();
  const k: Brush = { g, r: rngOf(p * 71 + v * 5 + 2) };
  g.scale(TEX, TEX);
  const col = lighter(LAYER_ROCK[pal][0], 0.1);
  stones(k, 1, 1, col, 0.5);
  blotches(k, 0, 0, 1, 1, col, 0.2, 5);
  return c;
}

/** Glow colour of the crystals of a region. */
export const CRYSTAL_RGB: Partial<Record<LayerPalette, RGB[]>> = {
  grotto: [[92, 214, 240], [150, 120, 246], [240, 130, 214]], fallen: [[176, 88, 240]], abyss: [[240, 74, 52]], divine: [[250, 214, 120]], stonehalls: [[250, 168, 80], [120, 206, 236]],
};
const crystals = new Map<string, HTMLCanvasElement>();
/** Size of a crystal sprite in view units; the foot is at the middle, CRYSTAL_FOOT from the top. */
export const CRYSTAL_BOX = { w: 1.15, h: 1.5, foot: 1.26 };

/** The crystal cluster of a tile and its colour. */
export function crystalSprite(pal: string, hash: number): { c: HTMLCanvasElement; rgb: RGB } {
  const cols = CRYSTAL_RGB[pal as LayerPalette] ?? CRYSTAL_RGB.grotto!;
  const rgb = cols[Math.floor(hash * 7) % cols.length];
  const v = Math.floor(hash * 61) % 4;
  const key = `${rgb}:${v}`;
  let c = crystals.get(key);
  if (!c) {
    const q = 100;
    c = document.createElement('canvas');
    c.width = CRYSTAL_BOX.w * q;
    c.height = CRYSTAL_BOX.h * q;
    const g = c.getContext('2d')!;
    g.translate(c.width / 2, CRYSTAL_BOX.foot * q);
    const r = rngOf(v * 53 + rgb[0]);
    const k = 0.82 + r() * 0.2;
    const list: [number, number, number, number, number][] = [[17, -14, 11, 62, 15], [-18, -9, 12, 56, -17], [0, 0, 15, 98, (r() - 0.5) * 16], [26, 12, 9, 34, 16], [-27, 14, 9, 30, -14], [7, 20, 8, 26, 5]];
    for (const [x, y, w, h, d] of list) crystal(g, x, y, w * k, h * k * (0.85 + r() * 0.3), d, r() < 0.3 ? lighter(rgb, 0.14) : rgb);
    crystals.set(key, c);
  }
  return { c, rgb };
}
