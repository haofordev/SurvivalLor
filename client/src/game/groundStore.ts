/**
 * The ground of the open world as it streams in (shared/streaming.ts). One per connection: it outlives the Game, which is rebuilt at
 * every door and layer change, so nothing that was received or painted once is made again.
 *
 * It holds one byte per tile of the grid for the terrain (tiles never received are solid rock, or open void up in the air) and what is
 * derived from it, filled in chunk by chunk. What paints from it stays here too (`kept`) and hears of every new chunk through `on`.
 * The map pictures (one canvas per layer that was looked at) are painted a few chunks per frame (paintMaps).
 */
import { GROUND_CHUNK, LAYERS, LAYER_ORDER, MAP_H, Terrain, WORLD_H, WORLD_W, ZONE_ORDER, charTerrain, eachGroundTile, groundCols, zoneAt } from '../../../shared/index';
import type { GroundChunk, LayerId, ZoneId } from '../../../shared/index';
import { MAP_MARGIN, mapCanvas, paintTerrain, type TerrainMap } from '../ui/map/terrainImage';
import { tileHash } from '../util/color';
import type { Crags } from './crags';
import type { WallBlocks } from './blocks';
import type { TerrainLayer } from './terrain';

/** From here on the layers hang in the air. */
const AIR_Y = (LAYERS.underwater.y + LAYERS.underwater.h + LAYERS.canopy.y) / 2;
const ZONE_IDX = new Map<ZoneId, number>(ZONE_ORDER.map((z, i) => [z, i]));

/** A chunk of new ground: tiles x0..x1, y0..y1 inclusive. */
export type GroundListener = (x0: number, y0: number, x1: number, y1: number) => void;

export class GroundStore {
  readonly w = WORLD_W;
  readonly h = WORLD_H;
  readonly terrain = new Uint8Array(WORLD_W * WORLD_H);
  /** Per-tile hash in [0,1) for deterministic visual variation. */
  readonly hash = new Float32Array(WORLD_W * WORLD_H);
  /** ZONE_ORDER index per tile. */
  readonly zones = new Uint8Array(WORLD_W * WORLD_H);
  /** Chunks received on this connection. */
  readonly known = new Set<number>();
  /** Painted caches that stay across Games (Renderer). */
  kept: { terrain: TerrainLayer; walls: WallBlocks; crags: Crags } | null = null;
  private readonly listeners: GroundListener[] = [];
  private readonly maps = new Map<LayerId, TerrainMap>();
  /** Chunks whose map picture is out of date, per layer. */
  private readonly dirty = new Map<LayerId, Set<number>>();
  /** Bumped when a map picture changed. */
  mapVersion = 0;

  constructor() {
    this.terrain.fill(Terrain.Mountain, 0, AIR_Y * WORLD_W);
    this.terrain.fill(Terrain.Chasm, AIR_Y * WORLD_W);
  }

  on(l: GroundListener): void {
    this.listeners.push(l);
  }

  knows(tx: number, ty: number): boolean {
    return this.known.has(this.chunkOf(tx, ty));
  }

  private chunkOf(tx: number, ty: number): number {
    return Math.floor(ty / GROUND_CHUNK) * groundCols(WORLD_W) + Math.floor(tx / GROUND_CHUNK);
  }

  /** Tiles of a chunk, inclusive. */
  rect(c: number): [number, number, number, number] {
    const cols = groundCols(WORLD_W);
    const x = (c % cols) * GROUND_CHUNK;
    const y = Math.floor(c / cols) * GROUND_CHUNK;
    return [x, y, x + GROUND_CHUNK - 1, y + GROUND_CHUNK - 1];
  }

  apply(chunks: readonly GroundChunk[] | undefined): void {
    if (!chunks?.length) return;
    for (const ch of chunks) {
      const first = !this.known.has(ch[0]);
      this.known.add(ch[0]);
      eachGroundTile(WORLD_W, ch, (x, y, t) => {
        const i = y * WORLD_W + x;
        this.terrain[i] = charTerrain(t);
        if (!first) return;
        this.hash[i] = tileHash(x, y);
        this.zones[i] = ZONE_IDX.get(zoneAt(x + 0.5, y + 0.5, WORLD_W, WORLD_H)) ?? 0;
      });
    }
    // all terrain first: what is derived looks over the chunk border
    for (const [c] of chunks) {
      this.markMap(c);
      const r = this.rect(c);
      for (const l of this.listeners) l(...r);
    }
  }

  /** One tile changed (terrainPatch); the Renderer hears of it by itself. */
  set(tx: number, ty: number, t: number): void {
    this.terrain[ty * WORLD_W + tx] = t;
    this.markMap(this.chunkOf(tx, ty));
  }

  // ---------------------------------------------------------------- Map pictures

  private markMap(c: number): void {
    const [x, y] = this.rect(c);
    const layer = LAYER_ORDER.find((l) => x >= LAYERS[l].x && x < LAYERS[l].x + LAYERS[l].w && y >= LAYERS[l].y && y < LAYERS[l].y + LAYERS[l].h);
    if (!layer) return;
    let set = this.dirty.get(layer);
    if (!set) this.dirty.set(layer, (set = new Set()));
    set.add(c);
  }

  /** The picture of a layer; it fills in with paintMaps. */
  mapOf(layer: LayerId): HTMLCanvasElement {
    let m = this.maps.get(layer);
    if (!m) this.maps.set(layer, (m = mapCanvas(layer)));
    return m.canvas;
  }

  /** Paints waiting chunks for at most `ms`; only of layers somebody looked at. True when a picture changed. */
  paintMaps(ms: number): boolean {
    const t0 = performance.now();
    let any = false;
    for (const [layer, m] of this.maps) {
      const set = this.dirty.get(layer);
      if (!set?.size) continue;
      for (const c of set) {
        if (performance.now() - t0 > ms) break;
        set.delete(c);
        const [x0, y0, x1, y1] = this.rect(c);
        paintTerrain(m, this, { x0: x0 - MAP_MARGIN, y0: y0 - MAP_MARGIN, x1: x1 + 1 + MAP_MARGIN, y1: y1 + 1 + MAP_MARGIN });
        any = true;
      }
    }
    if (any) this.mapVersion++;
    return any;
  }
}

/** Rock and walls are lower off the surface, so they never hide who stands behind them. */
export const rockScale = (world: { layer: LayerId | null }, ty: number): number => (world.layer && ty >= MAP_H ? 0.6 : 1);

let store: GroundStore | null = null;
/** A new connection: the server sends everything again (the world may be another one). */
export function newGround(): GroundStore {
  return (store = new GroundStore());
}
export function groundStore(): GroundStore | null {
  return store;
}
