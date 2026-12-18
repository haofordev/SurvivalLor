/**
 * Resource node streaming by chunks (atlas 2026-12-18, shared/atlas.ts "PERFORMANCE"; agent N).
 *
 * - The open world is cut in NODE_CHUNK × NODE_CHUNK tile chunks, index cy * ceil(w / NODE_CHUNK) + cx.
 * - welcome carries the nodes of the chunks within NODE_STREAM_RADIUS chunks (Chebyshev) of the player and lists them in
 *   `chunks`; the session's chunk set is reset on every welcome.
 * - About 4 times a second every open-world session gets S2C nodeChunks for the chunks around it that it lacks.
 *   Chunks are never dropped (the client keeps what it saw; the set only grows until the next welcome).
 * - `node` / `nodeGone` (Game.broadcastWorld) go only to sessions that have the node's chunk. nodeGone carries only an
 *   id, so the chunk of every node ever sent is remembered here (idChunk).
 */
import { NODE_CHUNK, NODE_STREAM_RADIUS, type NodeState, type S2C } from '../../shared/index';
import type { Game, Session } from './game';
import { nodeState, type ResourceNode } from './world';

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

  tick(dt: number): void {
    this.acc += dt;
    if (this.acc < TICK_SEC) return;
    this.acc = 0;
    const { w, h } = this.game.world;
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || p.dungeon || s.ws.readyState !== 1) continue;
      const have = this.have.get(s);
      if (!have) continue; // no open-world welcome yet
      const missing = chunksAround(w, h, p.x, p.y).filter((c) => !have.has(c));
      if (!missing.length) continue;
      for (const c of missing) have.add(c);
      const chunks = [...this.nodesOf(missing)].map(([c, nodes]) => ({ c, nodes }));
      this.game.send(s, { t: 'nodeChunks', chunks });
    }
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
