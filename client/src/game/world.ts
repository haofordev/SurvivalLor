/** Client-side world mirror: terrain plus nodes / buildings indexed by tile. Implements the shared CollisionWorld. */
import type { BuildingState, BuildingType, ClaimCore, CollisionWorld, NodeKind, NodeState, Terrain } from '../../../shared/index';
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
  private claimCache: ClaimCore[] | null = null;

  constructor(w: number, h: number, terrain: string) {
    this.w = w;
    this.h = h;
    const n = w * h;
    this.terrain = new Uint8Array(n);
    this.hash = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = terrain.charCodeAt(i) - 48;
      this.terrain[i] = v >= 0 && v <= 9 ? v : 0;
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

  setNode(n: NodeState): void {
    const old = this.nodes.get(n.id);
    if (old) this.clearCell(this.nodeGrid, old);
    this.nodes.set(n.id, n);
    if (this.inBounds(n.x, n.y)) this.nodeGrid[n.y * this.w + n.x] = n;
  }

  removeNode(id: string): void {
    const old = this.nodes.get(id);
    if (!old) return;
    this.nodes.delete(id);
    this.clearCell(this.nodeGrid, old);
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
      this.claimCache = [...this.cores.values()].map((b) => ({ x: b.x, y: b.y, owner: b.owner, level: b.level ?? 1, town: b.town ?? null }));
    }
    return this.claimCache;
  }

  private clearCell<T extends { id: string; x: number; y: number }>(grid: (T | undefined)[], e: T): void {
    if (!this.inBounds(e.x, e.y)) return;
    const i = e.y * this.w + e.x;
    if (grid[i]?.id === e.id) grid[i] = undefined;
  }
}
