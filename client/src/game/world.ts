/**
 * Client-side world mirror: terrain plus nodes / buildings indexed by tile. Implements the shared CollisionWorld.
 * Atlas (2026-12-18): terrain arrives as atlas.ts terrainChar chars; resource nodes are streamed by NODE_CHUNK chunks
 * (welcome `chunks`, S2C nodeChunks replace a chunk's nodes wholesale); locked doors carry their key (doorKey);
 * a bridge repair patches terrain at runtime (setTerrain).
 */
import { NODE_CHUNK, charTerrain } from '../../../shared/index';
import type { BuildingState, BuildingType, ClaimCore, CollisionWorld, ItemId, NodeKind, NodeState, Terrain } from '../../../shared/index';
import { tileHash } from '../util/color';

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
  /** Locked door tiles (index y * w + x) → key item. */
  private readonly doors = new Map<number, ItemId>();
  /** Bumped on every terrain change (renderer layers rebuild what they cache). */
  terrainVersion = 0;
  private claimCache: ClaimCore[] | null = null;

  constructor(w: number, h: number, terrain: string) {
    this.w = w;
    this.h = h;
    this.chunksW = Math.ceil(w / NODE_CHUNK);
    const n = w * h;
    this.terrain = new Uint8Array(n);
    this.hash = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.terrain[i] = charTerrain(terrain[i] ?? '0');
      this.hash[i] = tileHash(i % w, Math.floor(i / w));
    }
    this.nodeGrid = new Array<NodeState | undefined>(n);
    this.buildingGrid = new Array<BuildingState | undefined>(n);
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
    this.terrain[ty * this.w + tx] = t;
    this.terrainVersion++;
  }

  nodeAt(tx: number, ty: number): NodeKind | null {
    return this.nodeGrid[ty * this.w + tx]?.kind ?? null;
  }

  buildingAt(tx: number, ty: number): BuildingType | null {
    return this.buildingGrid[ty * this.w + tx]?.type ?? null;
  }

  doorKey(tx: number, ty: number): ItemId | null {
    return this.doors.get(ty * this.w + tx) ?? null;
  }

  setDoors(doors: readonly { x: number; y: number; key: ItemId }[] | undefined): void {
    this.doors.clear();
    for (const d of doors ?? []) if (this.inBounds(d.x, d.y)) this.doors.set(d.y * this.w + d.x, d.key);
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

  setBuilding(b: BuildingState): void {
    const old = this.buildings.get(b.id);
    if (old) this.clearCell(this.buildingGrid, old);
    this.buildings.set(b.id, b);
    if (this.inBounds(b.x, b.y)) this.buildingGrid[b.y * this.w + b.x] = b;
    if (b.type === 'core') {
      this.cores.set(b.id, b);
      this.claimCache = null;
    }
  }

  removeBuilding(id: string): void {
    const old = this.buildings.get(id);
    if (!old) return;
    this.buildings.delete(id);
    this.clearCell(this.buildingGrid, old);
    if (this.cores.delete(id)) this.claimCache = null;
  }

  /** Cores in the shape the shared claim helpers expect (cached until a core changes). */
  claimCores(): ClaimCore[] {
    if (!this.claimCache) {
      this.claimCache = [...this.cores.values()].map((b) => ({ x: b.x, y: b.y, owner: b.owner, level: 1, town: b.town ?? null }));
    }
    return this.claimCache;
  }

  private clearCell<T extends { id: string; x: number; y: number }>(grid: (T | undefined)[], e: T): void {
    if (!this.inBounds(e.x, e.y)) return;
    const i = e.y * this.w + e.x;
    if (grid[i]?.id === e.id) grid[i] = undefined;
  }
}
