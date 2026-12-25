/*
 * World layers (races rework, 2026-12-23). Contract for mapgen, server and client.
 *
 * There is still ONE world grid. The surface keeps rows 0 .. MAP_H-1 exactly as before; every other layer is a rectangle further down
 * the same grid (WORLD_H rows in all), so indices, chunks, node / building / NPC ids, saves and houses keep working, and players in
 * different layers are simply far apart. `Player.dungeon` stays free for rooms, lairs and dungeons inside any layer.
 *
 * - A layer is made of regions (LAYER_REGIONS), each with its own ZoneId: levels, fauna, hazards, waystones, bosses and palettes follow
 *   the zone as on the surface. Everything outside a region is solid (Terrain.Mountain) and never sent, drawn or simulated.
 * - LAYER_GUTTER solid rows / columns separate regions of different layers (more than view + spawn reach), but distance checks that may
 *   reach further (compass, nearest quest, events, party arrows, scouts) must ask sameLayer().
 * - Links (LayerLink, generated in pairs, ids "lk<n>"): E within LINK_RANGE: C2S layerUse { id } → server checks range, link level,
 *   LINK_COMBAT_SEC without combat, reputation / key, then moves the player next to the other end and sends a fresh welcome holding only
 *   the new layer's rows. Trades, chests, smithing, dates end as on entering a room; minions follow. Walking onto a link does nothing.
 * - Weather: layers with sky = false have none (no rain, no sun, no solar power, no zombie burning); `temp` is their fixed ambient.
 * - Light: `light` 0..1 is the ambient daylight there; sky = true follows the day.
 * - Homes stay on the surface start zone. Free building works in any layer except underwater and divine.
 * - World events and night stalkers: surface only.
 */
import { MAP_H, MAP_W } from './constants';
import type { ZoneId } from './zones';

export type LayerId = 'surface' | 'canopy' | 'sky' | 'underground' | 'deep' | 'underwater' | 'divine';

export interface LayerDef {
  id: LayerId;
  name: string;
  icon: string;
  /** Rectangle in the world grid. */
  x: number;
  y: number;
  w: number;
  h: number;
  sky: boolean;
  /** Fixed ambient light when !sky (0 black .. 1 day). */
  light: number;
  /** Ambient °C when !sky, else added to the surface temperature. */
  temp: number;
  build: boolean;
  /** Client: what is behind void / chasm tiles. */
  backdrop: 'none' | 'forest_floor' | 'clouds' | 'abyss' | 'sea' | 'stars';
  /** Map panel order from top (sky) to bottom. */
  depth: number;
}
export const LAYER_GUTTER = 64;
export const WORLD_W = MAP_W;
/** Total rows with every layer. MAP_H stays the surface height. */
export const WORLD_H = 2048;

export const LAYERS: Record<LayerId, LayerDef> = {
  surface: { id: 'surface', name: 'Mặt đất', icon: '🌍', x: 0, y: 0, w: MAP_W, h: MAP_H, sky: true, light: 1, temp: 0, build: true, backdrop: 'none', depth: 2 },
  underground: { id: 'underground', name: 'Lòng đất', icon: '⛏️', x: 0, y: 832, w: 768, h: 224, sky: false, light: 0.28, temp: 16, build: true, backdrop: 'abyss', depth: 3 },
  deep: { id: 'deep', name: 'Vực sâu', icon: '🕳️', x: 0, y: 1120, w: 768, h: 192, sky: false, light: 0.18, temp: 20, build: true, backdrop: 'abyss', depth: 5 },
  underwater: { id: 'underwater', name: 'Đáy biển', icon: '🌊', x: 0, y: 1376, w: 768, h: 224, sky: false, light: 0.45, temp: 18, build: false, backdrop: 'sea', depth: 4 },
  canopy: { id: 'canopy', name: 'Tán cây', icon: '🌳', x: 0, y: 1664, w: 352, h: 128, sky: true, light: 1, temp: -1, build: true, backdrop: 'forest_floor', depth: 1 },
  sky: { id: 'sky', name: 'Tầng trời', icon: '☁️', x: 416, y: 1664, w: 352, h: 128, sky: true, light: 1, temp: -8, build: true, backdrop: 'clouds', depth: 0 },
  divine: { id: 'divine', name: 'Thần giới', icon: '✨', x: 0, y: 1856, w: 768, h: 192, sky: false, light: 0.85, temp: 20, build: false, backdrop: 'stars', depth: -1 },
};
export const LAYER_ORDER: LayerId[] = ['divine', 'sky', 'canopy', 'surface', 'underground', 'underwater', 'deep'];

export interface LayerRegion {
  zone: ZoneId;
  layer: LayerId;
  x: number;
  y: number;
  w: number;
  h: number;
}
const reg = (zone: ZoneId, layer: LayerId, dx: number, w: number): LayerRegion => ({ zone, layer, x: LAYERS[layer].x + dx, y: LAYERS[layer].y, w, h: LAYERS[layer].h });
/** Regions of one layer touch: mapgen puts a solid ridge with ZoneGate openings between them. */
export const LAYER_REGIONS: LayerRegion[] = [
  reg('ironroot', 'underground', 0, 192),
  reg('stonehalls', 'underground', 192, 192),
  reg('grotto', 'underground', 384, 192),
  reg('serpent', 'underground', 576, 192),
  reg('crypts', 'deep', 0, 384),
  reg('abyss', 'deep', 384, 384),
  reg('reef', 'underwater', 0, 352),
  reg('atlantis', 'underwater', 352, 416),
  reg('canopy', 'canopy', 0, 352),
  reg('dragonsky', 'sky', 0, 352),
  reg('divine', 'divine', 0, 416),
  reg('fallen', 'divine', 416, 352),
];

/** The layer of a tile, or null in the solid space between layers. Maps no taller than MAP_H (tests, rooms) are all surface. */
export function layerAt(x: number, y: number): LayerId | null {
  if (y < MAP_H) return 'surface';
  for (const r of LAYER_REGIONS) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r.layer;
  return null;
}
export function layerRegionAt(x: number, y: number): LayerRegion | null {
  if (y < MAP_H) return null;
  for (const r of LAYER_REGIONS) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r;
  return null;
}
export function sameLayer(ax: number, ay: number, bx: number, by: number): boolean {
  return layerAt(ax, ay) === layerAt(bx, by);
}
export function layerOfZone(z: ZoneId): LayerId {
  return LAYER_REGIONS.find((r) => r.zone === z)?.layer ?? 'surface';
}

// ---------------------------------------------------------------- Links

export type LinkKind = 'cave' | 'stairs' | 'tree_lift' | 'crypt_door' | 'mountain_pass' | 'portal' | 'dive' | 'vent' | 'divine_gate';
export const LINK_KINDS: Record<LinkKind, { name: string; icon: string; verb: string }> = {
  cave: { name: 'Cửa hang', icon: '🕳️', verb: 'xuống hang' },
  stairs: { name: 'Cầu thang đá', icon: '📶', verb: 'đi cầu thang' },
  tree_lift: { name: 'Thang cây', icon: '🌳', verb: 'đi thang cây' },
  crypt_door: { name: 'Cửa hầm mộ', icon: '⚰️', verb: 'qua cửa hầm mộ' },
  mountain_pass: { name: 'Đường hầm núi', icon: '⛰️', verb: 'qua đường hầm' },
  portal: { name: 'Cổng phép', icon: '🌀', verb: 'bước qua cổng' },
  dive: { name: 'Chỗ lặn', icon: '🤿', verb: 'lặn xuống' },
  vent: { name: 'Khe nước ngầm', icon: '💧', verb: 'bơi qua khe' },
  divine_gate: { name: 'Cổng trời', icon: '✨', verb: 'bước qua Cổng trời' },
};
/** What mapgen must build: `count` pairs from a spot in zone a to a spot in zone b. Gate = the higher of the two zone gates. */
export interface LinkPlan {
  kind: LinkKind;
  a: ZoneId;
  b: ZoneId;
  count: number;
  hidden?: boolean;
}
export const LINK_PLANS: LinkPlan[] = [
  { kind: 'tree_lift', a: 'greenwood', b: 'canopy', count: 3 },
  { kind: 'cave', a: 'greenwood', b: 'ironroot', count: 2 },
  { kind: 'cave', a: 'start', b: 'ironroot', count: 1, hidden: true },
  { kind: 'mountain_pass', a: 'stonefall', b: 'stonehalls', count: 2 },
  { kind: 'cave', a: 'swamp', b: 'grotto', count: 2 },
  { kind: 'stairs', a: 'desert', b: 'serpent', count: 2 },
  { kind: 'dive', a: 'coast', b: 'reef', count: 3 },
  { kind: 'vent', a: 'grotto', b: 'reef', count: 1, hidden: true },
  { kind: 'mountain_pass', a: 'volcano', b: 'dragonsky', count: 2 },
  { kind: 'crypt_door', a: 'shadow', b: 'crypts', count: 2 },
  { kind: 'portal', a: 'volcano', b: 'abyss', count: 1 },
  { kind: 'stairs', a: 'serpent', b: 'crypts', count: 1, hidden: true },
  { kind: 'divine_gate', a: 'celestial', b: 'divine', count: 2 },
  { kind: 'portal', a: 'abyss', b: 'fallen', count: 1, hidden: true },
];
export const LINK_RANGE = 2;
export const LINK_COMBAT_SEC = 5;
export interface LayerLink {
  id: string;
  kind: LinkKind;
  /** Name of where it leads, e.g. "Thành Rễ Sắt". */
  to: string;
  /** Tile this end stands on (solid prop) and the free tile where arrivals stand. */
  x: number;
  y: number;
  ax: number;
  ay: number;
  /** Id of the other end. */
  other: string;
  /** Zone of the other end (map routes; missing = the client works it out from LINK_PLANS). */
  toZone?: ZoneId;
  level: number;
  hidden?: boolean;
}
