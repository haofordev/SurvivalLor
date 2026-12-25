/**
 * Resource node streaming by chunks (atlas 2026-12-18, shared/atlas.ts "PERFORMANCE"; agent N).
 *
 * - The open world is cut in NODE_CHUNK × NODE_CHUNK tile chunks, index cy * ceil(w / NODE_CHUNK) + cx.
 * - welcome carries the nodes of the chunks within NODE_STREAM_RADIUS chunks (Chebyshev) of the player and lists them in
 *   `chunks`; the session's chunk set is reset on every welcome.
 * - About 4 times a second every open-world session gets S2C nodeChunks for the chunks around it that it lacks.
 *   Chunks further than NODE_KEEP_RADIUS are dropped on both sides (nodeChunks.drop).
 * - Lean sessions (shared/streaming.ts) get the buildings with the chunk they stand in, except houses and their own (always known), and
 *   the terrain in GROUND_CHUNK chunks: each is sent once per connection, because the client keeps it across doors and layers.
 * - `node` / `nodeGone` (Game.broadcastWorld) go only to sessions that have the node's chunk. nodeGone carries only an
 *   id, so the chunk of every node ever sent is remembered here (idChunk).
 */
import { EXPLORE_CELL, GROUND_CHUNK, GROUND_RADIUS, LAYERS, NODE_CHUNK, NODE_KEEP_RADIUS, NODE_STREAM_RADIUS, getBit, groundCols, layerAt, type BuildingState, type GroundChunk, type LayerId, type NodeState, type S2C } from '../../shared/index';
import type { Game, Session } from './game';
import type { Player } from './players';
import { nodeState, type Building, type ResourceNode } from './world';

const TICK_SEC = 0.25;

/** Chunk indices within `radius` chunks of tile (x, y) on a w × h map. */
export function chunksAround(w: number, h: number, x: number, y: number, radius = NODE_STREAM_RADIUS, size = NODE_CHUNK): number[] {
  const cols = Math.ceil(w / size);
  const rows = Math.ceil(h / size);
  const cx = Math.floor(x / size);
  const cy = Math.floor(y / size);
  const out: number[] = [];
  for (let j = Math.max(0, cy - radius); j <= Math.min(rows - 1, cy + radius); j++) {
    for (let i = Math.max(0, cx - radius); i <= Math.min(cols - 1, cx + radius); i++) out.push(j * cols + i);
  }
  return out;
}

export class NodeStream {
  private readonly have = new WeakMap<Session, Set<number>>();
  private readonly idChunk = new Map<string, number>();
  private acc = 0;

  constructor(private readonly game: Game) {}

  get cols(): number {
    return Math.ceil(this.game.world.w / NODE_CHUNK);
  }

  chunkOf(x: number, y: number): number {
    return Math.floor(y / NODE_CHUNK) * this.cols + Math.floor(x / NODE_CHUNK);
  }

  /** The chunks a session has (tests). */
  chunksOf(s: Session): Set<number> | undefined {
    return this.have.get(s);
  }

  /** Nodes of these chunks (world.nodesInChunk when W provides it, else one pass over every node). */
  nodesOf(chunks: Iterable<number>): Map<number, NodeState[]> {
    const want = new Set(chunks);
    const out = new Map<number, NodeState[]>();
    for (const c of want) out.set(c, []);
    const w = this.game.world as unknown as { nodesInChunk?(c: number): ResourceNode[] };
    if (typeof w.nodesInChunk === 'function') {
      for (const c of want) for (const n of w.nodesInChunk(c)) out.get(c)!.push(this.reg(n, c));
      return out;
    }
    for (const n of this.game.world.nodes.values()) {
      const c = this.chunkOf(n.x, n.y);
      const list = out.get(c);
      if (list) list.push(this.reg(n, c));
    }
    return out;
  }

  private reg(n: ResourceNode, c: number): NodeState {
    this.idChunk.set(n.id, c);
    return nodeState(n);
  }

  /** welcome.nodes + welcome.chunks for p; resets the session's chunk set. */
  welcome(s: Session, x: number, y: number): { nodes: NodeState[]; chunks: number[] } {
    const chunks = chunksAround(this.game.world.w, this.game.world.h, x, y);
    this.have.set(s, new Set(chunks));
    const nodes: NodeState[] = [];
    for (const list of this.nodesOf(chunks).values()) nodes.push(...list);
    return { nodes, chunks };
  }

  /** Forget a session (it left the open world: a dungeon floor welcome). */
  drop(s: Session): void {
    this.have.delete(s);
  }

  // ---------------------------------------------------------------- Ground

  /** Terrain chunks a lean session has; kept for the whole connection. */
  private readonly ground = new WeakMap<Session, Set<number>>();

  private groundOf(s: Session): Set<number> {
    let g = this.ground.get(s);
    if (!g) this.ground.set(s, (g = new Set()));
    return g;
  }

  private take(s: Session, chunks: number[]): GroundChunk[] {
    const g = this.groundOf(s);
    const out: GroundChunk[] = [];
    for (const c of chunks) {
      if (g.has(c)) continue;
      g.add(c);
      out.push([c, this.game.world.groundText(c)]);
    }
    return out;
  }

  /** The layer of a ground chunk (layers start and end on chunk borders); null in the solid space between them. */
  private layerOfChunk(c: number): LayerId | null {
    const cols = groundCols(this.game.world.w);
    return this.game.layers.at((c % cols) * GROUND_CHUNK, Math.floor(c / cols) * GROUND_CHUNK);
  }

  /** Terrain around p the session lacks. */
  groundNear(s: Session, p: Player): GroundChunk[] {
    const { w, h } = this.game.world;
    const layer = this.game.layers.at(p.x, p.y);
    return this.take(s, chunksAround(w, h, p.x, p.y, GROUND_RADIUS, GROUND_CHUNK).filter((c) => this.layerOfChunk(c) === layer));
  }

  /** Terrain of a layer with explored cells in it that the session lacks (the big map). */
  groundExplored(s: Session, layer: LayerId, bits: Uint8Array): GroundChunk[] {
    const { w } = this.game.world;
    const L = LAYERS[layer];
    const cols = groundCols(w);
    const cells = Math.ceil(w / EXPLORE_CELL);
    const per = GROUND_CHUNK / EXPLORE_CELL;
    const want: number[] = [];
    for (let cy = L.y / GROUND_CHUNK; cy < (L.y + L.h) / GROUND_CHUNK; cy++) {
      next: for (let cx = L.x / GROUND_CHUNK; cx < (L.x + L.w) / GROUND_CHUNK; cx++) {
        for (let j = 0; j < per; j++) {
          for (let i = 0; i < per; i++) {
            if (!getBit(bits, (cy * per + j) * cells + cx * per + i)) continue;
            want.push(cy * cols + cx);
            continue next;
          }
        }
      }
    }
    return this.take(s, want);
  }

  /** Tiles changed: lean sessions that do not hear of it now (another layer, a room) get those chunks again when they need them. */
  groundChanged(tiles: readonly (readonly [number, number, number])[]): void {
    const cols = groundCols(this.game.world.w);
    const chunks = new Set(tiles.map(([x, y]) => Math.floor(y / GROUND_CHUNK) * cols + Math.floor(x / GROUND_CHUNK)));
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (s.inWorld && p && !p.dungeon && this.game.layers.sees(p, { x: tiles[0]![0], y: tiles[0]![1] })) continue;
      for (const c of chunks) this.ground.get(s)?.delete(c);
    }
  }

  // ---------------------------------------------------------------- Buildings

  /** Known to p wherever it stands: houses (maps, claims) and what p built (lists, counts). */
  private always(b: Building, p: Player): boolean {
    return b.type === 'core' || b.ownerKey === p.key;
  }

  /** Does the session know building b? (Game.broadcastBuilding) */
  hasBuilding(s: Session, p: Player, b: Building): boolean {
    return !s.lean || this.always(b, p) || !!this.have.get(s)?.has(this.chunkOf(b.x, b.y));
  }

  private buildingsOf(c: number, p: Player): BuildingState[] {
    const x = (c % this.cols) * NODE_CHUNK;
    const y = Math.floor(c / this.cols) * NODE_CHUNK;
    return [...this.game.world.buildingsNear(x + (NODE_CHUNK - 1) / 2, y + (NODE_CHUNK - 1) / 2, (NODE_CHUNK - 1) / 2)].filter((b) => !this.always(b, p)).map((b) => this.game.bState(b, p));
  }

  tick(dt: number): void {
    this.acc += dt;
    if (this.acc < TICK_SEC) return;
    this.acc = 0;
    for (const s of this.game.sessions.values()) if (s.player) this.push(s, s.player);
  }

  /** What p lacks here, now (also right before the server moves somebody far on the same layer). */
  push(s: Session, p: Player): void {
    const { w, h } = this.game.world;
    if (!s.inWorld || p.dungeon || s.ws.readyState !== 1) return;
    const have = this.have.get(s);
    if (!have) return; // no open-world welcome yet
    if (s.lean) {
      const chunks = this.groundNear(s, p);
      if (chunks.length) this.game.send(s, { t: 'ground', chunks });
    }
    const missing = chunksAround(w, h, p.x, p.y).filter((c) => !have.has(c));
    if (!missing.length) return;
    for (const c of missing) have.add(c);
    const chunks = [...this.nodesOf(missing)].map(([c, nodes]) => {
      const b = s.lean ? this.buildingsOf(c, p) : [];
      return { c, nodes, ...(b.length ? { b } : {}) };
    });
    const keep = new Set(chunksAround(w, h, p.x, p.y, NODE_KEEP_RADIUS));
    const drop = s.lean ? [...have].filter((c) => !keep.has(c)) : [];
    for (const c of drop) have.delete(c);
    this.game.send(s, { t: 'nodeChunks', chunks, ...(drop.length ? { drop } : {}) });
  }

  /** `node` / `nodeGone` to the open-world sessions that have the node's chunk (Game.broadcastWorld calls this). */
  broadcast(msg: Extract<S2C, { t: 'node' | 'nodeGone' }>): void {
    let c: number | undefined;
    if (msg.t === 'node') {
      c = this.chunkOf(msg.node.x, msg.node.y);
      this.idChunk.set(msg.node.id, c);
    } else {
      c = this.idChunk.get(msg.id);
      this.idChunk.delete(msg.id);
      if (c === undefined) return; // never sent to anyone
    }
    let data: string | null = null;
    for (const s of this.game.sessions.values()) {
      if (!s.inWorld || s.player?.dungeon || s.ws.readyState !== 1) continue;
      if (!this.have.get(s)?.has(c)) continue;
      data ??= JSON.stringify(msg);
      s.ws.send(data);
    }
  }
}
