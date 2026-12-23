/**
 * Zone ground palettes (rework phase 5, shared/zones.ts): each zone recolors the plain ground terrains (grass, forest,
 * sand, rocky, shallow and deep water, mountain) so the ten zones look different. The ground layer (terrain.ts) and the
 * maps (ui/minimap.ts) both read colorAt. The zone of a tile is zoneAt (shared), cached once per world as a byte grid.
 */
import { Terrain, ZONES, ZONE_ORDER, zoneAt } from '../../../shared/index';
import type { ZoneDef, ZoneId } from '../../../shared/index';

export type RGB = [number, number, number];
type Pal = ZoneDef['palette'];
export type ZonePaletteName = Pal;

export interface ZonePalette {
  /** Ground colors by Terrain (missing = the default color). */
  ground: Partial<Record<number, RGB>>;
  /** Grass / forest tuft strokes. */
  tuft: string;
  tuftForest: string;
  /** Small flowers on grass. */
  flowers: string[] | null;
  /** Snow sparkles / ash flakes / star glints dotted on the ground (null = none). */
  speck: string | null;
}

const P: Record<Pal, ZonePalette> = {
  start: { ground: {}, tuft: 'rgba(60,105,38,0.7)', tuftForest: 'rgba(30,60,22,0.55)', flowers: ['#f2e66a', '#f4f4f4'], speck: null },
  greenwood: {
    ground: { [Terrain.Grass]: [62, 122, 48], [Terrain.Forest]: [32, 80, 34], [Terrain.Sand]: [168, 162, 104], [Terrain.Rocky]: [100, 104, 86], [Terrain.Shallow]: [72, 138, 132], [Terrain.Water]: [38, 90, 116], [Terrain.Mountain]: [64, 70, 56] },
    tuft: 'rgba(30,80,28,0.75)', tuftForest: 'rgba(14,44,16,0.6)', flowers: ['#e8f070', '#b0e0ff'], speck: null,
  },
  stone: {
    ground: { [Terrain.Grass]: [116, 122, 94], [Terrain.Forest]: [84, 96, 70], [Terrain.Sand]: [168, 158, 138], [Terrain.Rocky]: [130, 126, 122], [Terrain.Shallow]: [96, 138, 156], [Terrain.Water]: [56, 90, 126], [Terrain.Mountain]: [96, 92, 90] },
    tuft: 'rgba(80,90,62,0.6)', tuftForest: 'rgba(50,62,44,0.55)', flowers: null, speck: 'rgba(60,56,54,0.5)',
  },
  swamp: {
    ground: { [Terrain.Grass]: [84, 98, 52], [Terrain.Forest]: [56, 72, 40], [Terrain.Sand]: [124, 116, 74], [Terrain.Rocky]: [94, 94, 70], [Terrain.Shallow]: [90, 108, 70], [Terrain.Water]: [54, 74, 56], [Terrain.Mountain]: [62, 66, 50] },
    tuft: 'rgba(54,70,30,0.7)', tuftForest: 'rgba(30,42,20,0.6)', flowers: ['#d8b4e8'], speck: null,
  },
  snow: {
    ground: { [Terrain.Grass]: [222, 232, 240], [Terrain.Forest]: [186, 206, 216], [Terrain.Sand]: [208, 216, 224], [Terrain.Rocky]: [168, 180, 194], [Terrain.Shallow]: [164, 208, 228], [Terrain.Water]: [76, 124, 168], [Terrain.Mountain]: [150, 162, 178] },
    tuft: 'rgba(150,170,190,0.45)', tuftForest: 'rgba(90,120,120,0.5)', flowers: null, speck: 'rgba(255,255,255,0.9)',
  },
  sand: {
    ground: { [Terrain.Grass]: [208, 178, 106], [Terrain.Forest]: [176, 150, 84], [Terrain.Sand]: [230, 198, 122], [Terrain.Rocky]: [186, 142, 94], [Terrain.Shallow]: [96, 172, 170], [Terrain.Water]: [46, 118, 150], [Terrain.Mountain]: [150, 110, 76] },
    tuft: 'rgba(150,128,62,0.55)', tuftForest: 'rgba(110,100,44,0.55)', flowers: null, speck: 'rgba(160,120,60,0.45)',
  },
  coast: {
    ground: { [Terrain.Grass]: [150, 172, 108], [Terrain.Forest]: [104, 140, 88], [Terrain.Sand]: [234, 222, 178], [Terrain.Rocky]: [150, 150, 142], [Terrain.Shallow]: [84, 186, 186], [Terrain.Water]: [30, 108, 138], [Terrain.Mountain]: [104, 108, 110] },
    tuft: 'rgba(90,120,70,0.6)', tuftForest: 'rgba(56,90,50,0.55)', flowers: ['#ffffff', '#ffd0e0'], speck: null,
  },
  ash: {
    ground: { [Terrain.Grass]: [80, 72, 70], [Terrain.Forest]: [62, 54, 52], [Terrain.Sand]: [106, 86, 76], [Terrain.Rocky]: [72, 64, 64], [Terrain.Shallow]: [96, 88, 90], [Terrain.Water]: [62, 58, 70], [Terrain.Mountain]: [52, 44, 44] },
    tuft: 'rgba(40,34,34,0.55)', tuftForest: 'rgba(30,24,24,0.55)', flowers: null, speck: 'rgba(255,120,60,0.55)',
  },
  shadow: {
    ground: { [Terrain.Grass]: [58, 50, 76], [Terrain.Forest]: [42, 34, 58], [Terrain.Sand]: [82, 72, 94], [Terrain.Rocky]: [68, 62, 80], [Terrain.Shallow]: [72, 72, 112], [Terrain.Water]: [34, 30, 64], [Terrain.Mountain]: [38, 32, 48] },
    tuft: 'rgba(30,22,46,0.6)', tuftForest: 'rgba(20,14,32,0.6)', flowers: ['#a070ff'], speck: 'rgba(170,120,255,0.5)',
  },
  sky: {
    ground: { [Terrain.Grass]: [176, 212, 170], [Terrain.Forest]: [132, 182, 142], [Terrain.Sand]: [238, 234, 212], [Terrain.Rocky]: [198, 206, 220], [Terrain.Shallow]: [156, 212, 238], [Terrain.Water]: [100, 152, 208], [Terrain.Mountain]: [182, 192, 212] },
    tuft: 'rgba(110,160,120,0.6)', tuftForest: 'rgba(80,130,100,0.55)', flowers: ['#ffffff', '#ffe890'], speck: 'rgba(255,250,210,0.8)',
  },
};

/** Zone terrains with one color everywhere (game ground, map). */
export const ZONE_TERRAIN_RGB: Record<number, RGB> = {
  [Terrain.Lava]: [206, 74, 22],
  [Terrain.ZoneGate]: [126, 116, 100],
  [Terrain.Bog]: [64, 56, 38],
};
export const ZONE_TERRAIN_MAP: Record<number, RGB> = {
  [Terrain.Lava]: [236, 96, 30],
  [Terrain.ZoneGate]: [232, 196, 90],
  [Terrain.Bog]: [78, 68, 44],
};

export const PALETTES = P;

export function paletteOf(z: ZoneId): ZonePalette {
  return P[ZONES[z].palette];
}

/** Smallest world that is cut into zones (dungeon and lair floors are 40–48 tiles: no zones there). */
const MIN_ZONED = 200;
const grids = new WeakMap<object, Uint8Array | null>();

/** ZONE_ORDER index of every tile (y * w + x), or null for small (dungeon) maps. Built once per world. */
export function zoneGrid(world: { w: number; h: number }): Uint8Array | null {
  let g = grids.get(world);
  if (g !== undefined) return g;
  if (world.w < MIN_ZONED || world.h < MIN_ZONED) g = null;
  else {
    const { w, h } = world;
    g = new Uint8Array(w * h);
    const idx = new Map<ZoneId, number>(ZONE_ORDER.map((z, i) => [z, i]));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = idx.get(zoneAt(x + 0.5, y + 0.5, w, h)) ?? 0;
  }
  grids.set(world, g);
  return g;
}

/** Zone of tile (tx, ty) on a zoned world; 'start' otherwise. */
export function zoneOfTile(world: { w: number; h: number }, tx: number, ty: number): ZoneId {
  const g = zoneGrid(world);
  if (!g || tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return 'start';
  return ZONE_ORDER[g[ty * world.w + tx]];
}

/** Ground color of terrain t in zone z (null = use the default palette). */
export function zoneColor(z: ZoneId, t: number): RGB | null {
  return ZONE_TERRAIN_RGB[t] ?? P[ZONES[z].palette].ground[t] ?? null;
}
