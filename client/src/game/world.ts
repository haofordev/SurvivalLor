/**
 * Client-side world mirror: terrain plus nodes / buildings indexed by tile. Implements the shared CollisionWorld.
 * Atlas (2026-12-18): terrain arrives as atlas.ts terrainChar chars; resource nodes are streamed by NODE_CHUNK chunks
 * (welcome `chunks`, S2C nodeChunks replace a chunk's nodes wholesale);
 * a bridge repair patches terrain at runtime (setTerrain).
 * Interiors (2026-12-23, shared/interiors.ts): outdoors a house core covers its whole HOUSE_FOOT and `sites` / siteAt know the
 * buildings one can enter; in a room (`room`) furniture covers furnitureTiles and solidAt decides, like on the server.
 * Layers (2026-12-23, shared/layers.ts): the grid holds every layer, but a world only knows the rows of `layer`; `win` is its
 * rectangle and everything outside is solid (rock, or open void in the layers that hang in the air). Coordinates stay grid coordinates.
 */
import { FLAT_FURNITURE, NODE_CHUNK, WALL_FURNITURE, charTerrain, furnitureBlocks, furnitureTiles, houseTiles, LAYERS, MAP_H, Terrain } from '../../../shared/index';
import type { BuildingState, BuildingType, ClaimCore, CollisionWorld, InteriorView, LayerId, NodeKind, NodeState, SiteBuilding } from '../../../shared/index';
import { tileHash } from '../util/color';
import type { GroundStore } from './groundStore';

/** Tile rectangle, x1 / y1 exclusive. */
export interface TileWindow {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Layers that hang in the air: beyond their edge is open void instead of rock. */
export const openLayer = (l: LayerId): boolean => l === 'canopy' || l === 'sky' || l === 'divine';

export class ClientWorld implements CollisionWorld {
  readonly w: number;
  readonly h: number;
  readonly terrain: Uint8Array;
  /** Per-tile hash in [0,1) for deterministic visual variation. */
  readonly hash: Float32Array;
  readonly nodeGrid: (NodeState | undefined)[];
  readonly buildingGrid: (BuildingState | undefined)[];
  readonly nodes = new Map<string, NodeState>();
  readonly buildings = new Map<string, BuildingState>();
  /** Cores (nhà chính) only, for land claims. */
  readonly cores = new Map<string, BuildingState>();
  /** Node chunks (NODE_CHUNK², index cy * chunksW + cx) → node ids in it. Chunks the server never sent are absent. */
  readonly chunks = new Map<number, Set<string>>();
  readonly chunksW: number;
  /** Bumped on every terrain change (renderer layers rebuild what they cache). */
  terrainVersion = 0;
  private claimCache: ClaimCore[] | null = null;
  /** The room shown (welcome.interior); null outdoors and in dungeons. */
  room: InteriorView | null = null;
  /** Bumped when furniture or the room's shape changes (the room renderer re-sorts). */
  furnitureVersion = 0;
  /** Rooms: solid tiles of the static props, and how many blocking pieces stand on each tile. */
  private propSolid: Uint8Array | null = null;
  /** Rooms: rugs and wall pieces have their own layer, so they never hide what stands on the same tile. */
  private readonly flatGrid = new Map<number, BuildingState>();
  private readonly wallGrid = new Map<number, BuildingState>();
  /** Enterable buildings of the open world (welcome.sites). */
  sites: readonly SiteBuilding[] = [];
  readonly siteById = new Map<string, SiteBuilding>();
  private readonly siteGrid = new Map<number, SiteBuilding>();
  /** Rooms only (tileBlocked): furniture and props decide. */
  solidAt?: (tx: number, ty: number) => boolean;

  /** The layer shown; null on dungeon, lair and room maps. */
  readonly layer: LayerId | null;
  /** The part of the grid that is known and drawn. */
  readonly win: TileWindow;

  /** `ground`: the streamed open world; its arrays are used as they are. Without it `terrain` holds the whole map (rooms, dungeons). */
  constructor(w: number, h: number, terrain: string, layer?: LayerId, readonly ground: GroundStore | null = null) {
    this.w = w;
    this.h = h;
    this.chunksW = Math.ceil(w / NODE_CHUNK);
    const n = w * h;
    const tall = h > MAP_H;
    this.layer = layer ?? (tall ? 'surface' : null);
    const L = this.layer && tall ? LAYERS[this.layer] : null;
    const win = (this.win = L ? { x0: L.x, y0: L.y, x1: Math.min(w, L.x + L.w), y1: Math.min(h, L.y + L.h) } : { x0: 0, y0: 0, x1: w, y1: h });
    // indexed by tile like the terrain; far down the grid a plain array would be megabytes of holes, so those stay sparse
    const cells = win.y0 > 0 ? 0 : win.y1 * w;
    this.nodeGrid = new Array<NodeState | undefined>(cells);
    this.buildingGrid = new Array<BuildingState | undefined>(cells);
    if (ground) {
      this.terrain = ground.terrain;
      this.hash = ground.hash;
      return;
    }
    this.terrain = new Uint8Array(n);
    this.hash = new Float32Array(n);
    if (L) this.terrain.fill(openLayer(this.layer!) ? Terrain.Chasm : Terrain.Mountain);
    // `terrain` starts at the first row of the layer and holds full rows
    for (let y = win.y0; y < win.y1; y++) {
      const row = (y - win.y0) * w;
      for (let x = win.x0; x < win.x1; x++) {
        const c = terrain[row + x];
        this.terrain[y * w + x] = c === undefined ? (L ? Terrain.Mountain : Terrain.Grass) : charTerrain(c);
      }
    }
    for (let y = Math.max(0, win.y0 - 40); y < Math.min(h, win.y1 + 40); y++) for (let x = 0; x < w; x++) this.hash[y * w + x] = tileHash(x, y);
  }

  /** Turns this world into a room (or updates the view of the same room: rights, light, level). */
  setRoom(v: InteriorView): void {
    this.room = v;
    this.propSolid = new Uint8Array(this.w * this.h);
    for (const p of v.props) {
      if (!p.solid) continue;
      for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) if (this.inBounds(x, y)) this.propSolid[y * this.w + x] = 1;
    }
    this.solidAt = (tx, ty) => {
      const i = ty * this.w + tx;
      const b = this.buildingGrid[i];
      return this.propSolid![i] === 1 || (!!b && furnitureBlocks(b.type));
    };
    this.furnitureVersion++;
  }

  /** S2C interior with terrain: the room grew or shrank under us. */
  replaceTerrain(terrain: string): void {
    for (let i = 0; i < this.terrain.length; i++) this.terrain[i] = charTerrain(terrain[i] ?? '0');
    this.terrainVersion++;
    this.furnitureVersion++;
  }

  setSites(list: readonly SiteBuilding[] | undefined): void {
    this.sites = list ?? [];
    this.siteById.clear();
    this.siteGrid.clear();
    for (const s of this.sites) {
      this.siteById.set(s.id, s);
      for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) this.siteGrid.set(y * this.w + x, s);
    }
  }

  /** The enterable building whose footprint covers a tile (never a player house: buildingOnTile gives its core). */
  siteAt(tx: number, ty: number): SiteBuilding | undefined {
    return this.inBounds(tx, ty) ? this.siteGrid.get(ty * this.w + tx) : undefined;
  }

  /** Room layers under / behind what stands on a tile. */
  flatOnTile(tx: number, ty: number): BuildingState | undefined {
    return this.flatGrid.get(ty * this.w + tx);
  }
  wallOnTile(tx: number, ty: number): BuildingState | undefined {
    return this.wallGrid.get(ty * this.w + tx);
  }

  /** Tiles a building covers: furniture in rooms, the whole house outside, else its own tile. */
  tilesOf(b: BuildingState): { x: number; y: number }[] {
    if (this.room) return furnitureTiles(b);
    return b.type === 'core' ? houseTiles(b) : [b];
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }

  terrainAt(tx: number, ty: number): Terrain {
    return this.terrain[ty * this.w + tx] as Terrain;
  }

  /** Changes one tile (S2C terrainPatch). */
  setTerrain(tx: number, ty: number, t: number): void {
    if (!this.inBounds(tx, ty)) return;
    if (this.ground) this.ground.set(tx, ty, t);
    else this.terrain[ty * this.w + tx] = t;
    this.terrainVersion++;
  }

  nodeAt(tx: number, ty: number): NodeKind | null {
    return this.nodeGrid[ty * this.w + tx]?.kind ?? null;
  }

  buildingAt(tx: number, ty: number): BuildingType | null {
    return this.buildingGrid[ty * this.w + tx]?.type ?? null;
  }

  nodeOnTile(tx: number, ty: number): NodeState | undefined {
    return this.inBounds(tx, ty) ? this.nodeGrid[ty * this.w + tx] : undefined;
  }

  buildingOnTile(tx: number, ty: number): BuildingState | undefined {
    return this.inBounds(tx, ty) ? this.buildingGrid[ty * this.w + tx] : undefined;
  }

  chunkOf(tx: number, ty: number): number {
    return Math.floor(ty / NODE_CHUNK) * this.chunksW + Math.floor(tx / NODE_CHUNK);
  }

  setNode(n: NodeState): void {
    const old = this.nodes.get(n.id);
    if (old) {
      this.clearCell(this.nodeGrid, old);
      this.chunks.get(this.chunkOf(old.x, old.y))?.delete(old.id);
    }
    this.nodes.set(n.id, n);
    if (this.inBounds(n.x, n.y)) this.nodeGrid[n.y * this.w + n.x] = n;
    const c = this.chunkOf(n.x, n.y);
    let set = this.chunks.get(c);
    if (!set) this.chunks.set(c, (set = new Set()));
    set.add(n.id);
  }

  removeNode(id: string): void {
    const old = this.nodes.get(id);
    if (!old) return;
    this.nodes.delete(id);
    this.clearCell(this.nodeGrid, old);
    this.chunks.get(this.chunkOf(old.x, old.y))?.delete(id);
  }

  /** Replaces everything known about chunk `c` with `nodes` (welcome chunks, S2C nodeChunks). */
  replaceChunk(c: number, nodes: readonly NodeState[]): void {
    const old = this.chunks.get(c);
    if (old) for (const id of [...old]) this.removeNode(id);
    this.chunks.set(c, new Set());
    for (const n of nodes) this.setNode(n);
  }

  /** The server forgot these chunks (S2C nodeChunks.drop): their nodes and buildings go, except houses and `own` ones, which it keeps sending. */
  dropChunks(list: readonly number[], own: string): void {
    const gone = new Set(list);
    for (const c of list) {
      const ids = this.chunks.get(c);
      if (ids) for (const id of [...ids]) this.removeNode(id);
      this.chunks.delete(c);
    }
    for (const b of [...this.buildings.values()]) if (b.type !== 'core' && b.owner !== own && gone.has(this.chunkOf(b.x, b.y))) this.removeBuilding(b.id);
  }

  setBuilding(b: BuildingState): void {
    const old = this.buildings.get(b.id);
    if (old) this.clearBuilding(old);
    this.buildings.set(b.id, b);
    const layer = this.layerOf(b);
    for (const t of this.tilesOf(b)) {
      if (!this.inBounds(t.x, t.y)) continue;
      const i = t.y * this.w + t.x;
      if (layer) layer.set(i, b);
      else this.buildingGrid[i] = b;
    }
    this.furnitureVersion++;
    if (b.type === 'core') {
      this.cores.set(b.id, b);
      this.claimCache = null;
    }
  }

  removeBuilding(id: string): void {
    const old = this.buildings.get(id);
    if (!old) return;
    this.buildings.delete(id);
    this.clearBuilding(old);
    this.furnitureVersion++;
    if (this.cores.delete(id)) this.claimCache = null;
  }

  /** Cores in the shape the shared claim helpers expect (cached until a core changes). */
  claimCores(): ClaimCore[] {
    if (!this.claimCache) {
      this.claimCache = [...this.cores.values()].map((b) => ({ x: b.x, y: b.y, owner: b.owner, town: b.town ?? null }));
    }
    return this.claimCache;
  }

  private layerOf(b: BuildingState): Map<number, BuildingState> | null {
    if (!this.room) return null;
    return FLAT_FURNITURE.has(b.type) ? this.flatGrid : WALL_FURNITURE.has(b.type) ? this.wallGrid : null;
  }

  private clearBuilding(b: BuildingState): void {
    const layer = this.layerOf(b);
    for (const t of this.tilesOf(b)) {
      if (!this.inBounds(t.x, t.y)) continue;
      const i = t.y * this.w + t.x;
      if (layer) {
        if (layer.get(i)?.id === b.id) layer.delete(i);
      } else if (this.buildingGrid[i]?.id === b.id) this.buildingGrid[i] = undefined;
    }
  }

  private clearCell<T extends { id: string; x: number; y: number }>(grid: (T | undefined)[], e: T): void {
    if (!this.inBounds(e.x, e.y)) return;
    const i = e.y * this.w + e.x;
    if (grid[i]?.id === e.id) grid[i] = undefined;
  }
}
