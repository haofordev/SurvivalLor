/**
 * The terrain of one layer as an image plus its fog. Only the layer's own rectangle is drawn: the grid holds seven layers and most of it
 * is solid. Underground rock is dark with a lit rim, so halls and tunnels read as a cave plan.
 */
import { EXPLORE_CELL, LAYERS, LAYER_REGIONS, Terrain, ZONES, ZONE_ORDER, getBit } from '../../../../shared/index';
import type { LayerId, ZoneId } from '../../../../shared/index';
import { PALETTES, ZONE_TERRAIN_MAP, zoneColor } from '../../game/zonePalette';
import { tileHash } from '../../util/color';
import type { RGB, Rect } from './cam';

/** Map colors per Terrain where the zone palette has none (the start zone, dungeon floors). */
export const MAP_PAL: Record<number, RGB> = {
  [Terrain.Grass]: [96, 150, 64],
  [Terrain.Water]: [50, 100, 156],
  [Terrain.Sand]: [214, 196, 138],
  [Terrain.Forest]: [50, 92, 38],
  [Terrain.Rocky]: [138, 128, 112],
  [Terrain.DungeonFloor]: [104, 96, 112],
  [Terrain.DungeonWall]: [30, 26, 36],
  [Terrain.Mountain]: [104, 92, 84],
  [Terrain.Shallow]: [96, 156, 186],
  [Terrain.Road]: [176, 156, 120],
  [Terrain.Pavement]: [128, 126, 132],
  [Terrain.Floor]: [156, 128, 92],
  [Terrain.Wall]: [56, 46, 40],
  [Terrain.Bridge]: [150, 108, 66],
  [Terrain.BrokenBridge]: [176, 64, 50],
  [Terrain.Farmland]: [134, 112, 64],
  [Terrain.Building]: [120, 94, 70],
};
const DEEP_WATER: RGB = [38, 78, 130];
/** What shows through the holes of a layer. */
const BACKDROP: Record<string, RGB> = { none: [20, 18, 26], forest_floor: [30, 46, 28], clouds: [142, 172, 204], abyss: [18, 14, 22], sea: [16, 46, 74], stars: [26, 24, 56] };
/** Canvas color around a layer. */
export const LAYER_BG: Record<LayerId, string> = { surface: '#17283a', canopy: '#1c2c1a', sky: '#7f9dbd', underground: '#120f13', deep: '#0d0a11', underwater: '#0d2a42', divine: '#17163a' };

const WALLS = new Set<number>([Terrain.Mountain, Terrain.Crystal, Terrain.RootWall, Terrain.CarvedWall]);

export interface TerrainSrc {
  w: number;
  h: number;
  /** Terrain codes of the whole grid. */
  terrain: Uint8Array;
  /** ZONE_ORDER index per tile (surface only), null = no zones. */
  zones: Uint8Array | null;
  /** Streamed ground: is this tile known? */
  knows?(tx: number, ty: number): boolean;
}

/** A picture of the terrain of one layer (or a whole small map), painted in rectangles. */
export interface TerrainMap {
  canvas: HTMLCanvasElement;
  win: Rect;
  layer: LayerId | null;
  /** Px per tile: big maps get fewer (768² × 2² px ≈ 9 MB). */
  K: number;
}

/** What a tile's color depends on: tiles up to this far. */
export const MAP_MARGIN = 3;

export function mapCanvas(layer: LayerId | null, win: Rect = layerRect(layer ?? 'surface')): TerrainMap {
  const W = win.x1 - win.x0;
  const H = win.y1 - win.y0;
  const K = Math.max(W, H) > 512 ? 2 : 4;
  const canvas = document.createElement('canvas');
  canvas.width = W * K;
  canvas.height = H * K;
  return { canvas, win, layer, K };
}

/** A whole small map at once (dungeon and lair floors, old worlds). */
export function renderTerrain(src: TerrainSrc, win: Rect, layer: LayerId | null): HTMLCanvasElement {
  const m = mapCanvas(layer, win);
  paintTerrain(m, src, win);
  return m.canvas;
}

/** Paints the known tiles of a rectangle of the grid. */
export function paintTerrain(m: TerrainMap, src: TerrainSrc, rect: Rect): void {
  const { layer, K } = m;
  const { terrain: ter } = src;
  const full = m.win;
  const win: Rect = { x0: Math.max(full.x0, rect.x0), y0: Math.max(full.y0, rect.y0), x1: Math.min(full.x1, rect.x1), y1: Math.min(full.y1, rect.y1) };
  const W = win.x1 - win.x0;
  const H = win.y1 - win.y0;
  const g = m.canvas.getContext('2d');
  if (!g || W <= 0 || H <= 0) return;
  const upper = !layer || layer === 'surface';
  const zones = upper ? src.zones : null;
  const cols: ZoneId[] = [];
  if (!upper) for (let x = win.x0; x < win.x1; x++) cols.push(LAYER_REGIONS.find((r) => r.layer === layer && x >= r.x && x < r.x + r.w)?.zone ?? 'start');
  const outside = upper ? Terrain.Water : Terrain.Mountain;
  const at = (x: number, y: number): number => (x < full.x0 || y < full.y0 || x >= full.x1 || y >= full.y1 ? outside : ter[y * src.w + x]);
  const back = layer ? BACKDROP[LAYERS[layer].backdrop] : BACKDROP.none;
  const buried = layer === 'underground' || layer === 'deep' || layer === 'underwater';
  const img = g.createImageData(W * K, H * K);
  const d = img.data;
  const shoreTint: RGB = [150, 200, 228];
  for (let y = win.y0; y < win.y1; y++) {
    for (let x = win.x0; x < win.x1; x++) {
      if (src.knows && !src.knows(x, y)) continue;
      const t = at(x, y);
      const hash = tileHash(x, y);
      const zone: ZoneId = zones ? ZONE_ORDER[zones[y * src.w + x]] : (cols[x - win.x0] ?? 'start');
      const pal = PALETTES[ZONES[zone].palette].ground;
      let rgb: RGB;
      if (t === Terrain.Chasm) rgb = back;
      else if (t === Terrain.ZoneGate && zone === 'celestial') rgb = pal[Terrain.Sand] ?? [236, 226, 196];
      else rgb = ZONE_TERRAIN_MAP[t] ?? (zone !== 'start' ? pal[t] : undefined) ?? MAP_PAL[t] ?? zoneColor(zone, t) ?? MAP_PAL[Terrain.Grass];
      let shore = 0;
      let relief = 1;
      if (t === Terrain.Water) {
        let near = 3;
        for (let dy = -2; dy <= 2 && near > 1; dy++) for (let dx = -2; dx <= 2; dx++) if (at(x + dx, y + dy) !== Terrain.Water) near = Math.min(near, Math.max(Math.abs(dx), Math.abs(dy)));
        if (near === 3) rgb = zone !== 'start' && pal[Terrain.Water] ? [rgb[0] * 0.78, rgb[1] * 0.8, rgb[2] * 0.85] : DEEP_WATER;
        else shore = near === 1 ? 0.22 : 0.08;
      } else if (WALLS.has(t)) {
        if (buried) {
          let near = 4;
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (!WALLS.has(at(x + dx, y + dy))) near = Math.min(near, Math.max(Math.abs(dx), Math.abs(dy)));
          relief = near === 1 ? 0.95 : near === 2 ? 0.6 : near === 3 ? 0.45 : 0.34;
        } else {
          // Light from the top-left: brighter where the tile up-left is lower ground, darker below-right.
          relief = !WALLS.has(at(x - 1, y - 1)) ? 1.25 : !WALLS.has(at(x + 1, y + 1)) ? 0.78 : 0.95 + hash * 0.12;
        }
      }
      const f0 = (0.95 + hash * 0.1) * relief;
      for (let py = 0; py < K; py++) {
        for (let px = 0; px < K; px++) {
          const n = tileHash(x * K + px, y * K + py);
          let f = f0;
          if (t === Terrain.Forest) f *= n < 0.3 ? 0.8 : 0.93 + n * 0.12;
          else if (t === Terrain.Rocky || WALLS.has(t)) f *= n > 0.9 ? 1.18 : n < 0.15 ? 0.84 : 0.96 + n * 0.06;
          else if (t === Terrain.Water || t === Terrain.Shallow || t === Terrain.Chasm) f *= 0.98 + n * 0.04;
          else if (t === Terrain.Farmland) f *= (py + (x & 1)) % 2 ? 0.86 : 1.06;
          else f *= 0.97 + n * 0.06;
          const o = (((y - win.y0) * K + py) * W * K + (x - win.x0) * K + px) * 4;
          for (let k = 0; k < 3; k++) {
            const v = rgb[k] * f;
            d[o + k] = shore ? v + (shoreTint[k] - v) * shore : v;
          }
          d[o + 3] = 255;
        }
      }
    }
  }
  g.putImageData(img, (win.x0 - full.x0) * K, (win.y0 - full.y0) * K);
}

/** A layer the player has no map of yet: its regions as flat colors. */
export function renderSketch(layer: LayerId): HTMLCanvasElement {
  const L = LAYERS[layer];
  const c = document.createElement('canvas');
  c.width = L.w;
  c.height = L.h;
  const g = c.getContext('2d');
  if (!g) return c;
  g.fillStyle = LAYER_BG[layer];
  g.fillRect(0, 0, L.w, L.h);
  g.globalAlpha = 0.45;
  for (const r of LAYER_REGIONS) {
    if (r.layer !== layer) continue;
    g.fillStyle = ZONES[r.zone].color;
    g.fillRect(r.x - L.x, r.y - L.y, r.w, r.h);
  }
  return c;
}

export const FOG_RGB = [26, 21, 15] as const;

/** Fog of one rectangle of the grid: one px per explore cell, rebuilt when `version` changes. */
export class Fog {
  private c: HTMLCanvasElement | null = null;
  private v = -1;
  constructor(
    private readonly win: Rect,
    private readonly gridW: number,
  ) {}

  canvas(explored: Uint8Array, version: number): HTMLCanvasElement {
    if (this.c && this.v === version) return this.c;
    const c = this.c ?? document.createElement('canvas');
    const cw = Math.ceil((this.win.x1 - this.win.x0) / EXPLORE_CELL);
    const ch = Math.ceil((this.win.y1 - this.win.y0) / EXPLORE_CELL);
    const row = Math.ceil(this.gridW / EXPLORE_CELL);
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d');
    if (g) {
      const img = g.createImageData(cw, ch);
      for (let i = 0; i < cw * ch; i++) {
        const cell = (Math.floor(this.win.y0 / EXPLORE_CELL) + Math.floor(i / cw)) * row + Math.floor(this.win.x0 / EXPLORE_CELL) + (i % cw);
        img.data[i * 4] = FOG_RGB[0];
        img.data[i * 4 + 1] = FOG_RGB[1];
        img.data[i * 4 + 2] = FOG_RGB[2];
        img.data[i * 4 + 3] = getBit(explored, cell) ? 0 : 236;
      }
      g.putImageData(img, 0, 0);
    }
    this.c = c;
    this.v = version;
    return c;
  }
}

/** The rectangle of a layer on the grid. */
export function layerRect(l: LayerId): Rect {
  const L = LAYERS[l];
  return { x0: L.x, y0: L.y, x1: L.x + L.w, y1: L.y + L.h };
}
