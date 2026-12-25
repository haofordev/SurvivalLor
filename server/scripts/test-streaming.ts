/**
 * World streaming (shared/streaming.ts): snapshot differences, the spatial index, ground / node / building chunks, sleeping monsters,
 * and that nothing is lost because it was not sent or not simulated. Real server modules in a Game with fake sockets.
 *
 *   npm run test-streaming -w server      (VERBOSE=1: server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, GROUND_CHUNK, GROUND_RADIUS, LAYERS, NODE_CHUNK, NODE_KEEP_RADIUS, NODE_STREAM_RADIUS, SLEEP_AT, SnapDecoder, VIEW_RANGE,
  eachGroundTile, groundCols, layerAt, terrainChar, type BuildingState, type GroundChunk, type NodeState, type S2C, type SnapDelta, type Terrain,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import type { Building } from '../src/world';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-stream-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PERMADEATH = '0';
const VERBOSE = !!process.env.VERBOSE;
const out = console.log.bind(console);
const serverErrors: string[] = [];
const quiet =
  (isError: boolean) =>
  (...args: unknown[]): void => {
    const line = args.map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (isError) serverErrors.push(line);
    if (VERBOSE) out(`  ${line}`);
  };
console.log = quiet(false);
console.warn = quiet(false);
console.error = quiet(true);

const { World } = await import('../src/world');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { SpatialMap } = await import('../src/spatial');
const { serializeWorld } = await import('../src/persist');
const { chunksAround } = await import('../src/nodestream');

let passed = 0;
const failures: string[] = [];
class CheckError extends Error {}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    const msg = err instanceof CheckError ? err.message : (err as Error).stack ?? String(err);
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}
/** Repeatable random numbers. */
let rs = 12345;
const rnd = (): number => (rs = (rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

type Of<T extends S2C['t']> = Extract<S2C, { t: T }>;
interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
  /** What a lean client holds after all messages so far. */
  ground: Map<number, string>;
  chunks: Set<number>;
  nodes: Map<string, NodeState>;
  buildings: Map<string, BuildingState>;
  snap: Of<'snap'> | null;
  /** Ground chunks received more than once. */
  twice: number;
}
const account = (username: string): Account => ({ username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() });
const seed = 4242;
const gen = generateMap(seed);
const world = World.fromMap(seed, gen);
const game: Game = new GameClass({
  world,
  players: new Map(),
  generated: gen,
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')),
  saveConfig: async () => {},
});
const W = world.w;
const chunkOf = (x: number, y: number): number => Math.floor(y / NODE_CHUNK) * Math.ceil(W / NODE_CHUNK) + Math.floor(x / NODE_CHUNK);

const connect = (name: string, lean = true): Client => {
  const msgs: S2C[] = [];
  const c = { msgs, ground: new Map(), chunks: new Set(), nodes: new Map(), buildings: new Map(), snap: null, twice: 0 } as unknown as Client;
  const dec = new SnapDecoder();
  const take = (l: GroundChunk[] | undefined): void => {
    for (const [i, text] of l ?? []) {
      if (c.ground.has(i)) c.twice++;
      c.ground.set(i, text);
    }
  };
  const own = (b: BuildingState): boolean => b.type === 'core' || b.owner === name;
  const got = (m: S2C): void => {
    if (m.t === 'welcome') {
      take(m.ground);
      c.nodes = new Map(m.nodes.map((n) => [n.id, n]));
      c.buildings = new Map(m.buildings.map((b) => [b.id, b]));
      c.chunks = new Set(m.chunks);
    } else if (m.t === 'ground') take(m.chunks);
    else if (m.t === 'terrainPatch') {
      for (const [x, y, t] of m.tiles) {
        const i = Math.floor(y / GROUND_CHUNK) * groundCols(W) + Math.floor(x / GROUND_CHUNK);
        const text = c.ground.get(i);
        if (!text) continue;
        const at = (y % GROUND_CHUNK) * GROUND_CHUNK + (x % GROUND_CHUNK);
        c.ground.set(i, text.slice(0, at) + terrainChar(t as Terrain) + text.slice(at + 1));
      }
    } else if (m.t === 'nodeChunks') {
      for (const k of m.chunks) {
        c.chunks.add(k.c);
        for (const n of k.nodes) c.nodes.set(n.id, n);
        for (const b of k.b ?? []) c.buildings.set(b.id, b);
      }
      for (const d of m.drop ?? []) c.chunks.delete(d);
      if (m.drop) {
        const gone = new Set(m.drop);
        for (const n of c.nodes.values()) if (gone.has(chunkOf(n.x, n.y))) c.nodes.delete(n.id);
        for (const b of c.buildings.values()) if (gone.has(chunkOf(b.x, b.y)) && !own(b)) c.buildings.delete(b.id);
      }
    } else if (m.t === 'node') c.nodes.set(m.node.id, m.node);
    else if (m.t === 'nodeGone') c.nodes.delete(m.id);
    else if (m.t === 'building') c.buildings.set(m.b.id, m.b);
    else if (m.t === 'buildingGone') c.buildings.delete(m.id);
    else if (m.t === 'sd') c.snap = dec.apply(m);
    else if (m.t === 'snap') c.snap = m;
  };
  const ws = { readyState: 1, bufferedAmount: 0, send: (d: string) => { const m = JSON.parse(d) as S2C; msgs.push(m); got(m); }, close: () => {}, terminate: () => {} } as unknown as WebSocket;
  c.s = game.connect(ws, account(name), lean);
  return c;
};
const A = connect('alice');
const B = connect('bob', false); // whole snapshots: what the lean one must equal
const C = connect('carol');
game.openWorld('test-streaming');
for (const c of [A, B, C]) {
  c.p = c.s.player!;
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 3;
world.t = 0.15;
const step = (n = 1): void => {
  const g = game as unknown as { step(): void; lastStep: number };
  for (let i = 0; i < n; i++) {
    g.lastStep = performance.now() - 50; // a tick
    g.step();
  }
};
const spawnAt = (x: number, y: number): void => {
  game.mobs.add('zombie', x, y, { noTier: true });
};
const heal = (): void => {
  for (const c of [A, B, C]) {
    c.p.dead = false;
    c.p.hp = c.p.eff.maxHp;
  }
};
const place = (c: Client, x: number, y: number): void => {
  c.p.dungeon = undefined;
  c.p.x = x;
  c.p.y = y;
  c.p.lastPosAt = performance.now() - 1000;
};
const sorted = <T extends { id: string }>(l: T[] | undefined): string => JSON.stringify([...(l ?? [])].sort((a, b) => (a.id < b.id ? -1 : 1)).map((e) => Object.fromEntries(Object.entries(e).sort(([a], [b]) => (a < b ? -1 : 1)))));

check('SnapDecoder: random differences rebuild the same list, objects handed out never change', () => {
  type M = { id: string; x: number; y: number; hp: number; note?: string };
  const dec = new SnapDecoder();
  let was = new Map<string, M>();
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const now = new Map<string, M>();
    for (const [id, m] of was) if (rnd() > 0.1) now.set(id, rnd() < 0.5 ? m : { id, x: Math.floor(rnd() * 9), y: m.y, hp: m.hp, ...(rnd() < 0.5 ? { note: 'z' } : {}) });
    if (rnd() < 0.7) now.set(`m${n}`, { id: `m${n++}`, x: 1, y: 2, hp: 3 });
    const first = i % 50 === 0;
    if (first) was = new Map();
    const a = [...now.values()].filter((m) => !was.has(m.id));
    const s = [...now.values()].filter((m) => was.has(m.id) && was.get(m.id) !== m).map((m) => {
      const o = was.get(m.id)!;
      const d: Record<string, unknown> = { id: m.id };
      for (const k of ['x', 'y', 'hp', 'note'] as const) if (m[k] !== undefined && m[k] !== o[k]) d[k] = m[k];
      if (o.note !== undefined && m.note === undefined) d._x = ['note'];
      return d;
    });
    const g = [...was.keys()].filter((id) => !now.has(id));
    const got = dec.apply({ t: 'sd', ...(first ? { f: 1 } : {}), m: { a, s, g } } as unknown as SnapDelta);
    const text = JSON.stringify(got.monsters);
    assert(sorted(got.monsters) === sorted([...now.values()] as never), `step ${i} differs`);
    dec.apply({ t: 'sd' });
    assert(JSON.stringify(got.monsters) === text, 'an old snapshot changed');
    was = now;
  }
});

check('SpatialMap.within equals a full scan while things move, die and return', () => {
  type E = { id: string; x: number; y: number };
  const map = new SpatialMap<E>();
  for (let i = 0; i < 600; i++) map.set(`e${i}`, { id: `e${i}`, x: rnd() * 768, y: rnd() * 2048 });
  let found = 0;
  for (let t = 0; t < 60; t++) {
    map.refresh();
    for (const e of map.values()) {
      e.x += (rnd() - 0.5) * 4;
      e.y += (rnd() - 0.5) * 4;
    }
    map.delete(`e${Math.floor(rnd() * 600)}`);
    map.set(`n${t}`, { id: `n${t}`, x: rnd() * 768, y: rnd() * 768 });
    for (let q = 0; q < 20; q++) {
      const [x, y, r] = [rnd() * 768, rnd() * 2048, rnd() * 60];
      const want = [...map.values()].filter((e) => Math.hypot(e.x - x, e.y - y) <= r).map((e) => e.id).sort().join();
      const got = map.within(x, y, r).map((e) => e.id).sort().join();
      assert(got === want, `${got} / ${want}`);
      found += got ? got.split(',').length : 0;
    }
  }
  map.clear();
  assert(map.within(300, 300, 900).length === 0, 'clear leaves entries');
  return `${found} found`;
});

check('a lean session and a full one at the same place see the same world for 20 seconds', () => {
  heal();
  const [x, y] = [A.p.x, A.p.y];
  place(B, x, y);
  let moments = 0;
  let most = 0;
  for (let i = 0; i < 400; i++) {
    heal();
    if (i % 100 === 0) for (let k = 0; k < 8; k++) spawnAt(x + rnd() * 10 - 5, y + rnd() * 10 - 5);
    if (i % 100 === 60) for (const id of [...game.monsters.keys()]) if (rnd() < 0.3) game.monsters.delete(id);
    A.p.x = B.p.x = x + Math.sin(i / 40) * 2;
    A.p.y = B.p.y = y;
    A.snap = B.snap = null;
    step();
    const [a, b] = [A.snap as Of<'snap'> | null, B.snap as Of<'snap'> | null];
    if (!a || !b) continue;
    moments++;
    most = Math.max(most, a.monsters.length);
    const near = <T extends { x: number; y: number; id: string }>(l: T[] | undefined): T[] => (l ?? []).filter((e) => Math.hypot(e.x - A.p.x, e.y - A.p.y) < 20);
    for (const k of ['monsters', 'npcs', 'minions'] as const) assert(sorted(near<{ x: number; y: number; id: string }>(a[k])) === sorted(near<{ x: number; y: number; id: string }>(b[k])), `${k} differ at step ${i}`);
    assert(sorted(near(a.players)) === sorted(near(b.players)), `players differ at step ${i}`);
    for (const k of ['players', 'monsters'] as const) {
      const [ia, ib] = [new Set(a[k].map((e) => e.id)), new Set(b[k].map((e) => e.id))];
      const odd = [...a[k].filter((e) => !ib.has(e.id)), ...b[k].filter((e) => !ia.has(e.id))].map((e) => Math.hypot(e.x - A.p.x, e.y - A.p.y));
      // Far things are sent less often, so one crossing the edge of the view may come a moment later.
      assert(odd.every((d) => d > VIEW_RANGE - 1), `${k}: only one session has something ${odd.map((d) => d.toFixed(3)).join(', ')} tiles away`);
    }
    assert(JSON.stringify(a.time) === JSON.stringify(b.time), 'time differs');
    const want = JSON.parse(JSON.stringify(game.selfStateFor(A.p))) as Record<string, unknown>;
    const me = a.me as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(want), ...Object.keys(me)])) assert(JSON.stringify(me[k]) === JSON.stringify(want[k]), `me.${k}: ${JSON.stringify(me[k])}, should be ${JSON.stringify(want[k])}`);
  }
  assert(moments >= 150 && most >= 4, `${moments} moments, ${most} monsters`);
  return `${moments} snapshots, up to ${most} monsters`;
});

/** Everything the client holds around c is right and complete. */
const agrees = (c: Client, label: string): void => {
  const layer = layerAt(c.p.x, c.p.y)!;
  const L = LAYERS[layer];
  for (const g of chunksAround(W, world.h, c.p.x, c.p.y, GROUND_RADIUS, GROUND_CHUNK)) {
    const y = Math.floor(g / groundCols(W)) * GROUND_CHUNK;
    const x = (g % groundCols(W)) * GROUND_CHUNK;
    if (y >= L.y && y < L.y + L.h && x >= L.x && x < L.x + L.w) assert(c.ground.has(g), `${label}: ground ${g} is missing`);
  }
  for (const ch of c.ground) eachGroundTile(W, ch, (x, y, t) => assert(t === terrainChar(world.terrainAt(x, y)), `${label}: ground at ${x},${y}`));
  const near = new Set(chunksAround(W, world.h, c.p.x, c.p.y));
  // Old chunks are dropped together with the arrival of new ones; at the map edge none arrive for up to NODE_STREAM_RADIUS chunks.
  const keep = new Set(chunksAround(W, world.h, c.p.x, c.p.y, NODE_KEEP_RADIUS + NODE_STREAM_RADIUS));
  for (const k of near) assert(c.chunks.has(k), `${label}: chunk ${k} is missing`);
  for (const k of c.chunks) assert(keep.has(k), `${label}: chunk ${k} was not dropped`);
  const real = [...world.nodes.values()].filter((n) => c.chunks.has(chunkOf(n.x, n.y)));
  assert(real.length === c.nodes.size && real.every((n) => c.nodes.has(n.id)), `${label}: ${c.nodes.size} nodes, should be ${real.length}`);
  for (const b of world.buildings.values()) {
    const must = !b.room && layerAt(b.x, b.y) === layer && (b.type === 'core' || b.ownerKey === c.p.key || c.chunks.has(chunkOf(b.x, b.y)));
    if (must) assert(c.buildings.has(b.id), `${label}: building ${b.type} ${b.x},${b.y} is missing`);
  }
  for (const b of c.buildings.values()) assert(world.buildings.has(b.id), `${label}: a building that does not exist`);
};
const put = (x: number, y: number, owner: string): Building => {
  const b = world.addBuilding('wall_wood', x, y, owner);
  game.broadcastBuilding(b);
  return b;
};

check('walking across the map: ground, nodes and buildings arrive and leave; memory stays bounded', () => {
  heal();
  for (let i = 0; i < 40; i++) put(200 + i * 10, 300, i % 5 ? 'bob' : 'alice');
  let most = 0;
  let nodes = 0;
  for (let x = 40; x < 740; x += 3.5) {
    heal();
    place(A, x, 300.5);
    step(5);
    most = Math.max(most, A.chunks.size);
    nodes = Math.max(nodes, A.nodes.size);
    if (Math.floor(x) % 5 === 0) agrees(A, `x ${x}`);
  }
  agrees(A, 'end');
  assert(most <= (2 * NODE_KEEP_RADIUS + 1) ** 2, `${most} node chunks`);
  assert(A.twice === 0, `${A.twice} ground chunks sent twice`);
  return `at most ${most} node chunks and ${nodes} of ${world.nodes.size} nodes, ${A.ground.size} of ${groundCols(W) * Math.ceil(world.h / GROUND_CHUNK)} ground chunks`;
});

check('teleports: everything around the new place is there with the next step, on every layer', () => {
  for (const layer of Object.keys(LAYERS) as (keyof typeof LAYERS)[]) {
    const L = LAYERS[layer];
    heal();
    place(C, L.x + L.w / 2 + 0.5, L.y + L.h / 2 + 0.5);
    game.sendWelcome(C.s, C.p);
    step(8);
    agrees(C, layer);
    place(C, L.x + L.w / 4 + 0.5, L.y + L.h / 4 + 0.5);
    step(8);
    agrees(C, `${layer} 2`);
  }
  assert(C.twice === 0, `${C.twice} ground chunks sent twice`);
});

check('changes far away are not sent and are right when coming back', () => {
  heal();
  place(C, 100.5, 100.5);
  game.sendWelcome(C.s, C.p);
  step(8);
  const id = [...C.nodes.keys()][0]!;
  const n = world.nodes.get(id)!;
  place(C, 600.5, 600.5);
  step(8);
  const from = C.msgs.length;
  world.removeNode(n);
  game.broadcastWorld({ t: 'nodeGone', id });
  const late = put(101, 101, 'bob');
  step(4);
  assert(!C.msgs.slice(from).some((m) => (m.t === 'nodeGone' && m.id === id) || (m.t === 'building' && m.b.id === late.id)), 'far changes were sent');
  place(C, 100.5, 100.5);
  step(8);
  assert(!C.nodes.has(id) && C.buildings.has(late.id), 'old state after coming back');
  agrees(C, 'back');
});

check('monsters far from everybody think less often but live, move and keep the same time', () => {
  heal();
  for (const c of [A, B, C]) place(c, 700.5, 700.5);
  for (let i = 0; i < 6; i++) spawnAt(700 + rnd() * 16 - 8, 700 + rnd() * 16 - 8);
  for (let i = 0; i < 6; i++) spawnAt(500 + i, 500);
  step(10);
  const all = [...game.monsters.values()];
  const far = all.filter((m) => Math.hypot(m.x - 700, m.y - 700) > SLEEP_AT + 5);
  const asleep = far.filter((m) => m.asleep).length;
  const near = all.filter((m) => Math.hypot(m.x - 700, m.y - 700) < VIEW_RANGE - 5);
  assert(near.every((m) => !m.asleep), 'a monster on screen sleeps');
  assert(near.length > 0 && asleep > far.length * 0.8, `${asleep} of ${far.length} far ones asleep, ${near.length} near`);
  return `${asleep} of ${far.length} far ones asleep, ${near.length} near ones awake`;
});

check('saving does not depend on what is streamed or asleep', () => {
  const data = serializeWorld(game);
  for (const b of world.buildings.values()) assert(data.includes(JSON.stringify(b.id)), `building ${b.id} is not saved`);
  const other = JSON.parse(data) as { nodes?: unknown[] };
  assert(Array.isArray(other.nodes) ? other.nodes.length === world.nodes.size : data.length > 100_000, 'nodes are not saved whole');
  return `${Math.round(data.length / 1024)} KB, ${world.buildings.size} buildings, ${world.nodes.size} nodes`;
});

check('no errors in the server log', () => assert(!serverErrors.length, serverErrors.slice(0, 3).join(' | ')));

out(failures.length ? `\n${failures.length} FAILED, ${passed} passed` : `\nall ${passed} checks passed`);
try {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
} catch {
  /* temp */
}
process.exit(failures.length ? 1 : 0);
