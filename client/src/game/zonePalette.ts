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
  canopy: {
    ground: { [Terrain.Grass]: [116, 166, 62], [Terrain.Forest]: [72, 124, 48], [Terrain.Moss]: [94, 148, 58], [Terrain.Platform]: [158, 116, 72], [Terrain.Rocky]: [128, 108, 80], [Terrain.Sand]: [190, 168, 108], [Terrain.Shallow]: [110, 186, 170], [Terrain.Water]: [48, 120, 120], [Terrain.CaveFloor]: [120, 92, 62], [Terrain.Mountain]: [104, 78, 54], [Terrain.Marble]: [206, 196, 164], [Terrain.Pavement]: [168, 142, 104], [Terrain.Seabed]: [120, 130, 90], [Terrain.Corrupt]: [70, 50, 70] },
    tuft: 'rgba(64,118,38,0.7)', tuftForest: 'rgba(34,70,28,0.6)', flowers: ['#fff2a8', '#ffc4e4', '#e8f4ff'], speck: 'rgba(255,240,170,0.7)',
  },
  ironroot: {
    ground: { [Terrain.Grass]: [86, 96, 46], [Terrain.Forest]: [66, 76, 38], [Terrain.Moss]: [76, 104, 52], [Terrain.Platform]: [132, 92, 56], [Terrain.Rocky]: [118, 88, 62], [Terrain.Sand]: [142, 110, 74], [Terrain.Shallow]: [76, 118, 112], [Terrain.Water]: [34, 66, 72], [Terrain.CaveFloor]: [106, 78, 54], [Terrain.Mountain]: [70, 52, 38], [Terrain.Marble]: [150, 132, 108], [Terrain.Pavement]: [126, 102, 78], [Terrain.Seabed]: [110, 92, 66], [Terrain.Corrupt]: [70, 46, 60] },
    tuft: 'rgba(60,84,34,0.7)', tuftForest: 'rgba(38,50,24,0.6)', flowers: ['#ffb24a', '#7ef0c8'], speck: null,
  },
  stonehalls: {
    ground: { [Terrain.Grass]: [104, 108, 84], [Terrain.Forest]: [84, 88, 70], [Terrain.Moss]: [92, 104, 80], [Terrain.Platform]: [136, 116, 92], [Terrain.Rocky]: [122, 112, 102], [Terrain.Sand]: [154, 136, 110], [Terrain.Shallow]: [92, 124, 140], [Terrain.Water]: [44, 66, 88], [Terrain.CaveFloor]: [108, 103, 102], [Terrain.Mountain]: [82, 76, 76], [Terrain.Marble]: [168, 160, 150], [Terrain.Pavement]: [136, 126, 114], [Terrain.Seabed]: [120, 112, 100], [Terrain.Corrupt]: [74, 50, 64] },
    tuft: 'rgba(80,86,62,0.6)', tuftForest: 'rgba(56,60,46,0.55)', flowers: null, speck: 'rgba(255,190,90,0.45)',
  },
  grotto: {
    ground: { [Terrain.Grass]: [64, 122, 104], [Terrain.Forest]: [46, 92, 88], [Terrain.Moss]: [52, 130, 112], [Terrain.Platform]: [120, 120, 130], [Terrain.Rocky]: [86, 104, 124], [Terrain.Sand]: [140, 164, 168], [Terrain.Shallow]: [82, 200, 208], [Terrain.Water]: [22, 88, 138], [Terrain.CaveFloor]: [70, 92, 112], [Terrain.Mountain]: [54, 72, 98], [Terrain.Marble]: [168, 196, 206], [Terrain.Pavement]: [120, 140, 156], [Terrain.Seabed]: [90, 130, 140], [Terrain.Corrupt]: [70, 50, 92] },
    tuft: 'rgba(70,190,160,0.6)', tuftForest: 'rgba(40,120,120,0.6)', flowers: ['#9af4ff', '#e8a8ff'], speck: 'rgba(170,250,255,0.75)',
  },
  serpent: {
    ground: { [Terrain.Grass]: [98, 132, 56], [Terrain.Forest]: [72, 102, 50], [Terrain.Moss]: [88, 126, 66], [Terrain.Platform]: [150, 112, 70], [Terrain.Rocky]: [152, 112, 80], [Terrain.Sand]: [206, 164, 108], [Terrain.Shallow]: [86, 176, 150], [Terrain.Water]: [28, 96, 92], [Terrain.CaveFloor]: [156, 120, 84], [Terrain.Mountain]: [120, 84, 60], [Terrain.Marble]: [110, 160, 136], [Terrain.Pavement]: [182, 146, 100], [Terrain.Seabed]: [150, 130, 90], [Terrain.Corrupt]: [80, 54, 60] },
    tuft: 'rgba(80,120,40,0.7)', tuftForest: 'rgba(50,76,30,0.6)', flowers: ['#e05aa8', '#ffd45a', '#b47cff'], speck: 'rgba(255,220,130,0.4)',
  },
  reef: {
    ground: { [Terrain.Grass]: [88, 158, 118], [Terrain.Forest]: [54, 122, 104], [Terrain.Moss]: [84, 146, 96], [Terrain.Platform]: [146, 112, 82], [Terrain.Rocky]: [146, 130, 136], [Terrain.Sand]: [230, 212, 164], [Terrain.Shallow]: [130, 200, 190], [Terrain.Water]: [30, 110, 140], [Terrain.CaveFloor]: [150, 150, 140], [Terrain.Mountain]: [120, 102, 122], [Terrain.Marble]: [216, 226, 214], [Terrain.Pavement]: [180, 184, 172], [Terrain.Seabed]: [212, 196, 150], [Terrain.Corrupt]: [86, 60, 96] },
    tuft: 'rgba(60,140,90,0.7)', tuftForest: 'rgba(30,96,80,0.65)', flowers: ['#ff8a6a', '#ffcf5a', '#e07ad0'], speck: 'rgba(255,255,255,0.55)',
  },
  atlantis: {
    ground: { [Terrain.Grass]: [76, 140, 138], [Terrain.Forest]: [50, 110, 120], [Terrain.Moss]: [66, 134, 130], [Terrain.Platform]: [150, 140, 120], [Terrain.Rocky]: [118, 138, 152], [Terrain.Sand]: [188, 198, 186], [Terrain.Shallow]: [120, 196, 208], [Terrain.Water]: [26, 86, 140], [Terrain.CaveFloor]: [120, 140, 150], [Terrain.Mountain]: [72, 96, 122], [Terrain.Marble]: [214, 230, 234], [Terrain.Pavement]: [166, 192, 204], [Terrain.Seabed]: [150, 172, 176], [Terrain.Corrupt]: [80, 60, 110] },
    tuft: 'rgba(50,130,130,0.7)', tuftForest: 'rgba(30,90,110,0.6)', flowers: ['#ffe08a', '#9ae8ff'], speck: 'rgba(255,236,160,0.6)',
  },
  dragonsky: {
    ground: { [Terrain.Grass]: [158, 168, 88], [Terrain.Forest]: [122, 136, 70], [Terrain.Moss]: [146, 152, 84], [Terrain.Platform]: [176, 112, 76], [Terrain.Rocky]: [186, 152, 120], [Terrain.Sand]: [222, 192, 142], [Terrain.Shallow]: [140, 196, 214], [Terrain.Water]: [80, 140, 190], [Terrain.CaveFloor]: [150, 118, 94], [Terrain.Mountain]: [168, 122, 92], [Terrain.Marble]: [226, 212, 190], [Terrain.Pavement]: [196, 168, 140], [Terrain.Seabed]: [170, 160, 140], [Terrain.Corrupt]: [90, 60, 80] },
    tuft: 'rgba(130,130,54,0.65)', tuftForest: 'rgba(90,92,44,0.6)', flowers: ['#ff9a4a', '#ffe28a'], speck: 'rgba(255,230,190,0.5)',
  },
  crypts: {
    ground: { [Terrain.Grass]: [86, 98, 88], [Terrain.Forest]: [66, 78, 74], [Terrain.Moss]: [104, 108, 84], [Terrain.Platform]: [112, 98, 88], [Terrain.Rocky]: [104, 106, 118], [Terrain.Sand]: [188, 182, 164], [Terrain.Shallow]: [92, 126, 132], [Terrain.Water]: [34, 52, 66], [Terrain.CaveFloor]: [86, 88, 104], [Terrain.Mountain]: [66, 68, 88], [Terrain.Marble]: [156, 156, 166], [Terrain.Pavement]: [120, 122, 136], [Terrain.Seabed]: [110, 112, 112], [Terrain.Corrupt]: [64, 50, 84] },
    tuft: 'rgba(120,124,90,0.55)', tuftForest: 'rgba(56,66,62,0.6)', flowers: ['#8af0d8'], speck: 'rgba(150,240,220,0.4)',
  },
  abyss: {
    ground: { [Terrain.Grass]: [104, 54, 50], [Terrain.Forest]: [78, 38, 42], [Terrain.Moss]: [112, 44, 52], [Terrain.Platform]: [96, 72, 70], [Terrain.Rocky]: [98, 60, 58], [Terrain.Sand]: [140, 92, 78], [Terrain.Shallow]: [150, 60, 50], [Terrain.Water]: [80, 24, 34], [Terrain.CaveFloor]: [80, 50, 54], [Terrain.Mountain]: [58, 34, 42], [Terrain.Marble]: [108, 78, 96], [Terrain.Pavement]: [96, 66, 82], [Terrain.Seabed]: [100, 70, 70], [Terrain.Corrupt]: [80, 34, 70] },
    tuft: 'rgba(150,40,50,0.6)', tuftForest: 'rgba(70,20,30,0.6)', flowers: ['#ff5a3a'], speck: 'rgba(255,110,50,0.6)',
  },
  divine: {
    ground: { [Terrain.Grass]: [176, 206, 112], [Terrain.Forest]: [136, 180, 96], [Terrain.Moss]: [160, 196, 120], [Terrain.Platform]: [232, 214, 168], [Terrain.Rocky]: [214, 204, 188], [Terrain.Sand]: [244, 232, 200], [Terrain.Shallow]: [150, 214, 226], [Terrain.Water]: [100, 180, 220], [Terrain.CaveFloor]: [206, 196, 180], [Terrain.Mountain]: [218, 206, 190], [Terrain.Marble]: [242, 236, 220], [Terrain.Pavement]: [236, 218, 170], [Terrain.Seabed]: [210, 210, 200], [Terrain.Corrupt]: [110, 80, 120] },
    tuft: 'rgba(150,180,80,0.6)', tuftForest: 'rgba(104,150,74,0.55)', flowers: ['#ffffff', '#ffe07a', '#ffd0e8'], speck: 'rgba(255,244,190,0.9)',
  },
  fallen: {
    ground: { [Terrain.Grass]: [104, 94, 112], [Terrain.Forest]: [78, 68, 92], [Terrain.Moss]: [92, 84, 108], [Terrain.Platform]: [134, 120, 136], [Terrain.Rocky]: [104, 92, 116], [Terrain.Sand]: [156, 142, 158], [Terrain.Shallow]: [120, 90, 160], [Terrain.Water]: [56, 36, 90], [Terrain.CaveFloor]: [88, 76, 100], [Terrain.Mountain]: [78, 64, 92], [Terrain.Marble]: [168, 158, 176], [Terrain.Pavement]: [136, 122, 146], [Terrain.Seabed]: [110, 100, 120], [Terrain.Corrupt]: [58, 34, 74] },
    tuft: 'rgba(84,66,100,0.6)', tuftForest: 'rgba(50,36,66,0.6)', flowers: ['#d070ff'], speck: 'rgba(200,110,255,0.5)',
  },
};

/** Zone terrains with one color everywhere (game ground, map). */
export const ZONE_TERRAIN_RGB: Record<number, RGB> = {
  [Terrain.Lava]: [206, 74, 22],
  [Terrain.ZoneGate]: [126, 116, 100],
  [Terrain.Bog]: [64, 56, 38],
};
/** Layer terrains where the palette of the zone has no colour of its own. */
export const LAYER_TERRAIN_RGB: Record<number, RGB> = {
  [Terrain.Chasm]: [20, 18, 26],
  [Terrain.Platform]: [150, 110, 70],
  [Terrain.Rail]: [104, 84, 66],
  [Terrain.Seabed]: [200, 188, 150],
  [Terrain.AirVent]: [170, 214, 222],
  [Terrain.Current]: [96, 178, 200],
  [Terrain.Crystal]: [120, 210, 230],
  [Terrain.RootWall]: [86, 62, 42],
  [Terrain.CarvedWall]: [112, 106, 104],
  [Terrain.Moss]: [86, 118, 62],
  [Terrain.CaveFloor]: [96, 88, 86],
  [Terrain.Marble]: [214, 210, 202],
  [Terrain.Corrupt]: [66, 42, 80],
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
  const kept = (world as { ground?: { zones: Uint8Array } | null }).ground;
  if (kept) return kept.zones; // the streamed world: filled per chunk
  let g = grids.get(world);
  if (g !== undefined) return g;
  if (world.w < MIN_ZONED || world.h < MIN_ZONED) g = null;
  else {
    const { w, h } = world;
    g = new Uint8Array(w * h);
    // only the layer that is shown (ClientWorld.win); the rest is never looked at
    const v = (world as { win?: { y0: number; y1: number } }).win ?? { y0: 0, y1: h };
    const idx = new Map<ZoneId, number>(ZONE_ORDER.map((z, i) => [z, i]));
    for (let y = v.y0; y < v.y1; y++) for (let x = 0; x < w; x++) g[y * w + x] = idx.get(zoneAt(x + 0.5, y + 0.5, w, h)) ?? 0;
  }
  grids.set(world, g);
  return g;
}

/** Zone of tile (tx, ty) on a zoned world; 'start' otherwise. */
export function zoneOfTile(world: { w: number; h: number }, tx: number, ty: number): ZoneId {
  const g = zoneGrid(world);
  if (!g || tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return 'start';
  const kept = (world as { ground?: { knows(x: number, y: number): boolean } | null }).ground;
  if (kept && !kept.knows(tx, ty)) return zoneAt(tx + 0.5, ty + 0.5, world.w, world.h);
  return ZONE_ORDER[g[ty * world.w + tx]];
}

/** Ground color of terrain t in zone z (null = use the default palette). */
export function zoneColor(z: ZoneId, t: number): RGB | null {
  return ZONE_TERRAIN_RGB[t] ?? P[ZONES[z].palette].ground[t] ?? LAYER_TERRAIN_RGB[t] ?? null;
}
