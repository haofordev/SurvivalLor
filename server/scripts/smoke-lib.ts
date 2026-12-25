/**
 * Helpers for the end-to-end smoke test (scripts/smoke.ts): server process control,
 * HTTP / WS clients that track their own position and a live collision world,
 * path finding and walking in server-valid steps, and PASS / FAIL step reporting.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import {
  LeanStatics,
  SnapDecoder,
  eachGroundTile,
  type GroundChunk,
  NODE_CHUNK,
  LAYERS,
  charTerrain,
  HIT_RANGE,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  circleHitsTile,
  computePower,
  furnitureBlocks,
  furnitureTiles,
  gearStats,
  houseApron,
  houseTiles,
  roomPlacementError,
  talentEffects,
  withPower,
  moveCircle,
  tileBlocked,
  type AuthResponse,
  type BuildingState,
  type BuildingType,
  type C2S,
  type CollisionWorld,
  type NodeKind,
  type NodeState,
  type S2C,
  type SelfState,
  type TalentEffects,
  Terrain,
} from '../../shared/index';

export const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));
export const PORT = Number(process.env.SMOKE_PORT) || 3999;
export const BASE = `http://127.0.0.1:${PORT}`;
export const WS_URL = `ws://127.0.0.1:${PORT}/ws`;
export const ADMIN_PASSWORD = 'smoketest';

/** The character's effects as the server computes them: talents with the class power folded in (players.ts refreshPower). */
export function selfEffects(me: SelfState): TalentEffects {
  const g = gearStats(me.equip);
  const power = computePower({ line: me.line, asc: me.asc, rank: me.rank, mastery: me.mastery.level, res: me.res, extra: me.auras, level: me.level, alloc: me.alloc, equip: me.equip, held: me.inv[me.sel], gearAtk: g.atk, gearDef: g.def });
  return withPower(talentEffects(me.talents, me.level), power);
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

// ---------------------------------------------------------------- Server process

let child: ChildProcess | null = null;
let serverLog: string[] = [];

export function serverLogLines(): readonly string[] {
  return serverLog;
}

function tsxLoader(): string {
  try {
    return import.meta.resolve('tsx');
  } catch {
    return 'tsx';
  }
}

/**
 * extraEnv: more environment for the server. Permadeath is off unless asked for (PERMADEATH '1'): the smoke modes
 * rely on respawning (lifecycle, agent T).
 */
export async function startServer(dataDir: string, extraEnv: Record<string, string> = {}): Promise<void> {
  serverLog = [];
  // Run node with the tsx loader directly (one process), so killing it never leaves an orphan behind.
  const proc = spawn(process.execPath, ['--import', tsxLoader(), 'src/index.ts'], {
    cwd: SERVER_DIR,
    env: { ...process.env, PERMADEATH: '0', PORT: String(PORT), DATA_DIR: dataDir, ADMIN_PASSWORD, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child = proc;
  const onData = (buf: Buffer) => {
    for (const line of buf.toString('utf8').split(/\r?\n/)) if (line.trim()) serverLog.push(line);
  };
  proc.stdout?.on('data', onData);
  proc.stderr?.on('data', onData);

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`server exited early with code ${proc.exitCode}`);
    try {
      const res = await fetch(`${BASE}/`);
      await res.text();
      return;
    } catch {
      await sleep(200);
    }
  }
  throw new Error('server did not start within 30 s');
}

export async function stopServer(): Promise<void> {
  const proc = child;
  child = null;
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => proc.once('exit', () => resolve()));
  proc.kill();
  await Promise.race([exited, sleep(5000)]);
  if (proc.exitCode === null && proc.signalCode === null) {
    proc.kill('SIGKILL');
    await Promise.race([exited, sleep(2000)]);
  }
}

process.on('exit', () => {
  try {
    child?.kill();
  } catch {
    /* ignore */
  }
});

export async function waitForLog(pattern: RegExp, timeout = 5000): Promise<string> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const line = serverLog.find((l) => pattern.test(l));
    if (line) return line;
    await sleep(50);
  }
  throw new Error(`server log never matched ${pattern}`);
}

// ---------------------------------------------------------------- HTTP

export async function post(pathname: string, body: unknown): Promise<AuthResponse> {
  const res = await fetch(BASE + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as AuthResponse;
}

export async function login(username: string, password: string): Promise<string> {
  const r = await post('/api/login', { username, password });
  assert(r.ok, `login ${username} failed: ${r.ok ? '' : r.error}`);
  return r.token;
}

/** Admin creates an account over its socket (no self-registration), then the new user logs in. */
export async function createAccount(admin: Client, username: string, password: string, nick?: string): Promise<string> {
  const mark = admin.mark();
  admin.send({ t: 'admin', cmd: 'createAccount', username, password, ...(nick ? { nick } : {}) });
  const t = await admin.waitFor('toast', (m) => m.text.includes(username) || m.level === 'error', { since: mark });
  assert(t.level !== 'error', `createAccount ${username} failed: ${t.text}`);
  return login(username, password);
}

// ---------------------------------------------------------------- Live world (what a client knows)

export type Msg<K extends S2C['t']> = Extract<S2C, { t: K }>;

/** Tiles a building covers: a house its whole footprint. */
const tilesOf = (b: BuildingState): { x: number; y: number }[] => {
  if (b.type === 'core') return houseTiles(b);
  if (b.room) return furnitureBlocks(b.type) ? furnitureTiles(b) : [];
  return [b];
};

/** Collision world built from `welcome` and kept current from node / building messages. */
export class LiveWorld implements CollisionWorld {
  readonly w: number;
  readonly h: number;
  /** Decoded terrain (welcome chars are atlas.ts terrainChar; terrainPatch updates it). */
  private readonly terrain: Uint8Array;
  readonly nodes = new Map<number, NodeState>();
  readonly buildings = new Map<string, BuildingState>();
  private readonly bGrid = new Map<number, BuildingState>();
  /** Account name of the receiver. */
  own = '';

  /** `ground`: the open-world terrain this connection was sent so far (lean clients get every chunk once). */
  constructor(wel: Msg<'welcome'>, ground?: Uint8Array) {
    this.w = wel.w;
    this.h = wel.h;
    // Open world: only the rows of the receiver's layer come along; the rest is rock, as in the client.
    this.terrain = wel.ground && ground?.length === wel.w * wel.h ? ground : new Uint8Array(wel.w * wel.h).fill(Terrain.Mountain);
    for (const g of wel.ground ?? []) this.setGround(g);
    const from = wel.layer ? LAYERS[wel.layer].y * wel.w : 0;
    for (let i = 0; i < wel.terrain.length; i++) this.terrain[from + i] = charTerrain(wel.terrain[i]!);
    for (const n of wel.nodes) this.nodes.set(n.y * this.w + n.x, n);
    for (const b of wel.buildings) this.setBuilding(b);
  }

  private setGround(g: GroundChunk): void {
    eachGroundTile(this.w, g, (x, y, c) => (this.terrain[y * this.w + x] = charTerrain(c)));
  }

  /** The terrain of the open world, to hand to the next one. */
  get ground(): Uint8Array {
    return this.terrain;
  }

  terrainAt(x: number, y: number): Terrain {
    return this.terrain[y * this.w + x] as Terrain;
  }

  nodeAt(x: number, y: number): NodeKind | null {
    return this.nodes.get(y * this.w + x)?.kind ?? null;
  }

  buildingAt(x: number, y: number): BuildingType | null {
    return this.bGrid.get(y * this.w + x)?.type ?? null;
  }

  nodeById(id: string): NodeState | undefined {
    for (const n of this.nodes.values()) if (n.id === id) return n;
    return undefined;
  }

  private setBuilding(b: BuildingState): void {
    const old = this.buildings.get(b.id);
    if (old) for (const t of tilesOf(old)) this.bGrid.delete(t.y * this.w + t.x);
    this.buildings.set(b.id, b);
    for (const t of tilesOf(b)) this.bGrid.set(t.y * this.w + t.x, b);
  }

  apply(m: S2C): void {
    if (m.t === 'node') this.nodes.set(m.node.y * this.w + m.node.x, m.node);
    else if (m.t === 'nodeGone') {
      for (const [k, n] of this.nodes) if (n.id === m.id) this.nodes.delete(k);
    } else if (m.t === 'nodeChunks') {
      // A chunk's nodes are replaced wholesale (NODE_CHUNK × NODE_CHUNK, index cy * ceil(w / NODE_CHUNK) + cx).
      const cols = Math.ceil(this.w / NODE_CHUNK);
      for (const ch of m.chunks) {
        const cx = ch.c % cols;
        const cy = Math.floor(ch.c / cols);
        for (const [k, n] of this.nodes) if (Math.floor(n.x / NODE_CHUNK) === cx && Math.floor(n.y / NODE_CHUNK) === cy) this.nodes.delete(k);
        for (const n of ch.nodes) this.nodes.set(n.y * this.w + n.x, n);
        for (const b of ch.b ?? []) this.setBuilding(b);
      }
      // Dropped: nodes and strangers' buildings there (houses and own ones stay known).
      for (const c of m.drop ?? []) {
        const at = (o: { x: number; y: number }): boolean => Math.floor(o.y / NODE_CHUNK) * cols + Math.floor(o.x / NODE_CHUNK) === c;
        for (const [k, n] of this.nodes) if (at(n)) this.nodes.delete(k);
        for (const b of [...this.buildings.values()]) if (at(b) && b.type !== 'core' && b.owner !== this.own) this.apply({ t: 'buildingGone', id: b.id });
      }
    } else if (m.t === 'ground') {
      for (const g of m.chunks) this.setGround(g);
    } else if (m.t === 'interior') {
      // The own house grew: a new layout.
      if (m.terrain) for (let i = 0; i < this.terrain.length; i++) this.terrain[i] = charTerrain(m.terrain[i] ?? '0');
    } else if (m.t === 'terrainPatch') {
      for (const [x, y, t] of m.tiles) if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.terrain[y * this.w + x] = t;
    } else if (m.t === 'building') this.setBuilding(m.b);
    else if (m.t === 'buildingGone') {
      const b = this.buildings.get(m.id);
      if (b) {
        this.buildings.delete(m.id);
        for (const t of tilesOf(b)) this.bGrid.delete(t.y * this.w + t.x);
      }
    }
  }
}

// ---------------------------------------------------------------- WS client

export class Client {
  readonly msgs: S2C[] = [];
  me: SelfState | null = null;
  /** Own position as last sent (or as corrected / spawned by the server). */
  pos = { x: 0, y: 0 };
  world: LiveWorld | null = null;
  lastSnap: Msg<'snap'> | null = null;
  closeInfo: { code: number; reason: string } | null = null;
  private waiters: ((m: S2C) => boolean)[] = [];
  private closeWaiters: (() => void)[] = [];

  private name = '';
  private ground: Uint8Array | undefined;
  private readonly decoder = new SnapDecoder();
  private readonly statics = new LeanStatics();

  private constructor(
    readonly ws: WebSocket,
    readonly label: string,
  ) {
    ws.on('message', (data) => {
      let msg: S2C;
      try {
        msg = JSON.parse(String(data)) as S2C;
      } catch {
        return;
      }
      // Like the game client: snapshots come as differences, terrain in chunks (shared/streaming.ts).
      if (msg.t === 'sd') msg = this.decoder.apply(msg);
      if (msg.t === 'status') this.name = msg.username;
      if (msg.t === 'welcome') {
        msg = this.statics.fill(msg);
        this.me = msg.me;
        this.pos = { x: msg.x, y: msg.y };
        this.world = new LiveWorld(msg, this.ground);
        this.world.own = this.name;
        if (msg.ground) this.ground = this.world.ground;
      } else if (msg.t === 'snap') {
        this.me = msg.me;
        this.lastSnap = msg;
      } else if (msg.t === 'correct') this.pos = { x: msg.x, y: msg.y };
      else this.world?.apply(msg);
      this.msgs.push(msg);
      this.waiters = this.waiters.filter((w) => !w(msg));
    });
    ws.on('close', (code, reason) => {
      this.closeInfo = { code, reason: reason.toString() };
      for (const w of this.closeWaiters) w();
    });
    ws.on('error', () => undefined);
  }

  /** Characters start classless ("Người sống sót") and can hit and gather; a class comes from a class scroll. */
  static open(token: string, label = ''): Promise<Client> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS_URL}?lean=1&token=${encodeURIComponent(token)}`);
      const c = new Client(ws, label);
      ws.once('open', () => resolve(c));
      ws.once('error', reject);
    });
  }

  send(msg: C2S): void {
    this.ws.send(JSON.stringify(msg));
  }

  mark(): number {
    return this.msgs.length;
  }

  /** First message (from `since` on) matching `pred`, waiting for it if needed. */
  waitMatch(pred: (m: S2C) => boolean, opts: { since?: number; timeout?: number; what?: string } = {}): Promise<S2C> {
    for (let i = opts.since ?? 0; i < this.msgs.length; i++) {
      if (pred(this.msgs[i])) return Promise.resolve(this.msgs[i]);
    }
    return new Promise((resolve, reject) => {
      const waiter = (m: S2C) => {
        if (!pred(m)) return false;
        clearTimeout(timer);
        resolve(m);
        return true;
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error(`${this.label ? `${this.label}: ` : ''}timed out waiting for ${opts.what ?? 'message'} (last: ${this.recent()})`));
      }, opts.timeout ?? 5000);
      this.waiters.push(waiter);
    });
  }

  waitFor<K extends S2C['t']>(
    t: K,
    pred: (m: Msg<K>) => boolean = () => true,
    opts: { since?: number; timeout?: number } = {},
  ): Promise<Msg<K>> {
    return this.waitMatch((m) => m.t === t && pred(m as Msg<K>), { ...opts, what: `'${t}'` }) as Promise<Msg<K>>;
  }

  /** Next snapshot whose own state satisfies `pred`. */
  /** The last messages besides snapshots (failure messages). */
  private recent(): string {
    return this.msgs.filter((m) => m.t !== 'snap').slice(-6).map((m) => (m.t === 'toast' ? `toast: ${m.text}` : m.t)).join(', ');
  }

  waitMe(pred: (me: SelfState) => boolean, opts: { since?: number; timeout?: number } = {}): Promise<SelfState> {
    const at = opts.since ?? this.mark();
    return this.waitFor('snap', (s) => pred(s.me), { since: at, timeout: opts.timeout }).then((s) => s.me, (e: Error) => {
      const n = this.msgs.slice(at).filter((m) => m.t === 'snap').length;
      throw new Error(`${e.message} (${n} came; goal ${this.me?.goal}, built ${this.me?.built}, hp ${this.me?.hp}) wanted ${String(pred)}`);
    });
  }

  waitClose(timeout = 5000): Promise<{ code: number; reason: string }> {
    if (this.closeInfo) return Promise.resolve(this.closeInfo);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for close')), timeout);
      this.closeWaiters.push(() => {
        clearTimeout(timer);
        resolve(this.closeInfo!);
      });
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------- Steps

export class StepFailed extends Error {}
let failures = 0;

export function failureCount(): number {
  return failures;
}

export function countFailure(): void {
  failures++;
}

export async function step(name: string, fn: () => Promise<string | void>): Promise<void> {
  try {
    const note = await fn();
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failures++;
    console.log(`FAIL  ${name}: ${(err as Error).message}`);
    throw new StepFailed();
  }
}

// ---------------------------------------------------------------- Paths and walking

/** Collision world rebuilt from the welcome message, the way a client would. */
export function collisionFromWelcome(wel: Msg<'welcome'>): { cw: CollisionWorld; nodeGrid: Map<number, NodeState> } {
  const lw = new LiveWorld(wel);
  return { cw: lw, nodeGrid: lw.nodes };
}

/** A node of one of `kinds` that can be hit from tile (tx, ty), if any. */
export function nodeInReach(nodeGrid: Map<number, NodeState>, w: number, tx: number, ty: number, kinds?: NodeKind[], minHp = 1): NodeState | null {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const n = nodeGrid.get((ty + dy) * w + tx + dx);
      if (!n || n.hp < minHp || (kinds && !kinds.includes(n.kind))) continue;
      if (Math.hypot(n.x - tx, n.y - ty) <= HIT_RANGE + 0.5 - 0.2) return n;
    }
  }
  return null;
}

/** BFS (4-neighbour) over walkable tiles from (x, y) to the nearest tile where `goal` holds. Returns tile centers. */
export function planPath(cw: CollisionWorld, x: number, y: number, goal: (tx: number, ty: number) => boolean): { x: number; y: number }[] | null {
  const { w, h } = cw;
  const start = Math.floor(y) * w + Math.floor(x);
  const prev = new Int32Array(w * h).fill(-2);
  prev[start] = -1;
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    if (goal(cx, cy)) {
      const path: { x: number; y: number }[] = [];
      for (let i = cur; i !== -1; i = prev[i]) path.unshift({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 });
      return path;
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (prev[ni] !== -2 || tileBlocked(cw, nx, ny, false)) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  return null;
}

/** BFS to the nearest tile from which some node is within hit range. */
export function planPathToNode(
  cw: CollisionWorld,
  nodeGrid: Map<number, NodeState>,
  x: number,
  y: number,
  kinds?: NodeKind[],
  minHp = 1,
): { path: { x: number; y: number }[]; node: NodeState } | null {
  let node: NodeState | null = null;
  const path = planPath(cw, x, y, (tx, ty) => (node = nodeInReach(nodeGrid, cw.w, tx, ty, kinds, minHp)) !== null);
  return path && node ? { path, node } : null;
}

/** Walks along tile centers with server-valid pos messages. Returns the number of pos messages sent. */
export async function walkPath(c: Client, path: { x: number; y: number }[]): Promise<number> {
  const cw = c.world;
  assert(cw, 'client has no world');
  const mark = c.mark();
  let { x, y } = c.pos;
  const stepLen = PLAYER_SPEED * 0.07 * 0.9;
  let sent = 0;
  for (const wp of path) {
    for (let guard = 0; guard < 200; guard++) {
      const d = Math.hypot(wp.x - x, wp.y - y);
      if (d < 0.01) break;
      const s = Math.min(stepLen, d);
      const r = moveCircle(cw, x, y, ((wp.x - x) / d) * s, ((wp.y - y) / d) * s, PLAYER_RADIUS, false);
      assert(r.x !== x || r.y !== y, `${c.label}: stuck while walking at ${x.toFixed(2)},${y.toFixed(2)}`);
      x = r.x;
      y = r.y;
      c.send({ t: 'pos', x, y, a: 0 });
      c.pos = { x, y };
      sent++;
      await sleep(70);
    }
  }
  await sleep(150);
  const corrections = c.msgs.slice(mark).filter((m) => m.t === 'correct');
  assert(corrections.length === 0, `${c.label}: server corrected ${corrections.length} walking steps`);
  return sent;
}

/** The tiles around a point as the client knows them (failure messages): @ client, X goal, T node, B building, # blocked. */
function sketch(c: Client, px: number, py: number): string {
  const cw = c.world!;
  const rows: string[] = [];
  for (let y = Math.floor(py) - 9; y <= py + 6; y++) {
    let row = '';
    for (let x = Math.floor(px) - 10; x <= px + 10; x++) {
      const here = (o: { x: number; y: number }): boolean => Math.floor(o.x) === x && Math.floor(o.y) === y;
      row += here(c.pos) ? '@' : here({ x: px, y: py }) ? 'X' : cw.nodeAt(x, y) ? 'T' : cw.buildingAt(x, y) ? 'B' : tileBlocked(cw, x, y, false) ? '#' : '.';
    }
    rows.push(row);
  }
  return rows.join('\n');
}

/** Walks to the nearest walkable tile whose center is within `r` of (px, py). */
export async function walkNear(c: Client, px: number, py: number, r: number): Promise<number> {
  assert(c.world, 'client has no world');
  if (Math.hypot(c.pos.x - px, c.pos.y - py) <= r) return 0;
  const path = planPath(c.world, c.pos.x, c.pos.y, (tx, ty) => Math.hypot(tx + 0.5 - px, ty + 0.5 - py) <= r);
  assert(path, `${c.label}: no path from ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)} to ${px.toFixed(1)},${py.toFixed(1)}\n${sketch(c, px, py)}`);
  return walkPath(c, path);
}

/** Whether some known player (by tracked position) overlaps tile (tx, ty). */
export function tileOccupied(clients: Iterable<Client>, tx: number, ty: number, margin = 0.15): boolean {
  for (const c of clients) {
    if (c.closeInfo || !c.world) continue;
    if (circleHitsTile(c.pos.x, c.pos.y, PLAYER_RADIUS + margin, tx, ty)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- The player house (interiors 2026-12-23)

/** The room `c` is in (its last welcome), if any. */
export function roomView(c: Client): Msg<'welcome'>['interior'] {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i];
    if (m.t === 'interior') return m.v;
    if (m.t === 'welcome') return m.interior;
  }
  return undefined;
}

/** Walks to the door of house `h` (default: the own one) and goes in. */
export async function enterHouse(c: Client, h?: { id: string; x: number; y: number }): Promise<void> {
  if (roomView(c)) return;
  const house = h ?? c.world?.buildings.get(c.me?.coreId ?? '');
  assert(house, `${c.label}: no house to enter`);
  const a = houseApron(house);
  await walkNear(c, a.x + 0.5, a.y + 0.5, 1.2);
  const mark = c.mark();
  c.send({ t: 'enter', id: house.id });
  await c.waitFor('welcome', (m) => m.interior?.core === house.id, { since: mark });
}

/** Walks to the front door inside and leaves. */
export async function leaveHouse(c: Client): Promise<void> {
  const v = roomView(c);
  if (!v) return;
  await walkNear(c, v.exit.x + 0.5, v.exit.y + 0.5, 1.2);
  const mark = c.mark();
  c.send({ t: 'leave' });
  await c.waitFor('welcome', (m) => !m.interior, { since: mark });
}

/** Walks next to a piece of furniture. */
export async function walkToFurniture(c: Client, b: BuildingState): Promise<void> {
  const tiles = furnitureTiles(b);
  const path = planPath(c.world!, c.pos.x, c.pos.y, (tx, ty) => tiles.some((t) => Math.hypot(t.x - tx, t.y - ty) <= 1.5) && !tiles.some((t) => t.x === tx && t.y === ty));
  assert(path, `${c.label}: no way to the ${b.type}`);
  await walkPath(c, path);
}

/** Inside the own house: next to the home chest; returns its id (container messages use it). */
export async function toHomeChest(c: Client): Promise<string> {
  await enterHouse(c);
  const b = [...c.world!.buildings.values()].find((x) => x.type === 'home_chest');
  assert(b, 'no home chest in the house');
  await walkToFurniture(c, b);
  return b.id;
}

/** Builds or places `type` inside the own house on the first place that fits and stays next to it. The bag must hold its cost. */
export async function placeInside(c: Client, type: BuildingType, t: 'build' | 'place' = 'build'): Promise<BuildingState> {
  await enterHouse(c);
  const v = roomView(c)!;
  const objs = [...c.world!.buildings.values()];
  let last = 'no place fits';
  for (let y = 0; y < c.world!.h; y++) {
    for (let x = 0; x < c.world!.w; x++) {
      if (roomPlacementError(v.level ?? 1, v.floor ?? 0, objs, type, x, y, 0)) continue;
      const tiles = furnitureTiles({ type, x, y, rot: 0 });
      const path = planPath(c.world!, c.pos.x, c.pos.y, (tx, ty) => tiles.some((q) => Math.hypot(q.x - tx, q.y - ty) <= 2) && !tiles.some((q) => Math.hypot(q.x - tx, q.y - ty) < 1));
      if (!path) continue;
      await walkPath(c, path);
      const mark = c.mark();
      c.send({ t, type, x, y, rot: 0 } as C2S);
      const m = await c.waitMatch((q) => (q.t === 'building' && q.b.type === type && q.b.x === x && q.b.y === y) || (q.t === 'toast' && q.level === 'error'), { since: mark, what: `${type} in the house` });
      if (m.t === 'building') return m.b;
      last = (m as Msg<'toast'>).text;
      if (!/đứng ở đó/.test(last)) throw new Error(`${type} in the house: ${last}`);
    }
  }
  throw new Error(`${type} in the house: ${last}`);
}
