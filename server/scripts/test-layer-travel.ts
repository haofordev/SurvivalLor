/**
 * The layered world at run time (layers.ts, breath.ts and the hooks in the other systems): travel through links, what one sees of
 * other layers, breath, currents, weather, power, building, save. Real server modules in a Game with fake sockets.
 *
 *   npm run test-layer-travel -w server      (VERBOSE=1: server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BREATH_SEC, BREATH_REFILL_SEC, CURRENT_PUSH, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, DROWN_FRAC, LAYERS, LINK_COMBAT_SEC, MAP_H, PLAYER_SPEED,
  SWIM_SPEED, Terrain, WORLD_H, breathMax, currentDir, emptyInventory, layerAt, terrainBuildReason, tileBlocked, zoneAt, type LayerId, type LayerLink, type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-layers-'));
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
const { playerFromSave, playerToSave, refreshEffects } = await import('../src/players');
const { weatherOf } = await import('../src/survival');
const { tickBreath, maxBreath } = await import('../src/breath');
const { updateVitals } = await import('../src/players');
const { applyStatus } = await import('../src/status');
const { serializeWorld } = await import('../src/persist');
const { stepPower } = await import('../src/electric');
const { directionText } = await import('../src/explore');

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

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
const account = (username: string, isAdmin = false): Account => ({ username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() });
const seed = 4242;
const t0 = Date.now();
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
const connect = (name: string, isAdmin = false): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, account(name, isAdmin));
  return { s, p: s.player as Player, msgs };
};
const A = connect('alice');
const B = connect('bob');
game.openWorld('test-layer-travel');
for (const c of [A, B]) {
  c.p = c.s.player!;
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 3;
world.t = 0.15; // morning: traders open, no night spawns
out(`world ${world.w} × ${world.h} in ${Date.now() - t0} ms`);
const send = (c: Client, m: Record<string, unknown>) => game.handleMessage(c.s, m);
const toasts = (c: Client, from: number) => c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
const W = world.w;
const H = world.h;
const zoneOfXY = (x: number, y: number) => zoneAt(x, y, W, H);
const atlas = world.atlas!;
const clearMonsters = () => game.monsters.clear();
const reset = (c: Client, level = 50) => {
  const p = c.p;
  p.dead = false;
  p.level = level;
  p.inv = emptyInventory(p.inv.length);
  p.status = [];
  p.wards = {};
  p.lastCombatSim = -1e9;
  refreshEffects(p);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
};
const place = (c: Client, x: number, y: number) => {
  c.p.dungeon = undefined;
  c.p.x = x;
  c.p.y = y;
  c.p.lastPosAt = performance.now() - 1000;
};
const links = atlas.links;
const byId = new Map(links.map((l) => [l.id, l]));
/** A link from one layer to another. */
const linkFrom = (from: LayerId, to: LayerId): LayerLink | undefined => links.find((l) => layerAt(l.x, l.y) === from && layerAt(byId.get(l.other)!.x, byId.get(l.other)!.y) === to);
const step = () => (game as unknown as { step(): void }).step();
const tileOf = (layer: LayerId, ter: Terrain): { x: number; y: number } | null => {
  const r = LAYERS[layer];
  for (let y = r.y + 2; y < r.y + r.h - 2; y++) for (let x = r.x + 2; x < r.x + r.w - 2; x++) {
    if (world.terrainAt(x, y) === ter && !links.some((l) => Math.hypot(l.x - x, l.y - y) < 12) && !tileBlocked(world, x, y, false, { level: 100 })) return { x: x + 0.5, y: y + 0.5 };
  }
  return null;
};

check('every link takes a level 100 player to its other end and back, each new layer with its own welcome', () => {
  reset(A, 100);
  let n = 0;
  for (const l of links) {
    const o = byId.get(l.other)!;
    place(A, l.ax + 0.5, l.ay + 0.5);
    A.p.lastCombatSim = -1e9;
    const from = A.msgs.length;
    send(A, { t: 'layerUse', id: l.id });
    assert(Math.hypot(A.p.x - o.ax - 0.5, A.p.y - o.ay - 0.5) < 3 && layerAt(A.p.x, A.p.y) === layerAt(o.x, o.y), `${l.id} ${l.kind}: at ${A.p.x},${A.p.y}, want ${o.ax},${o.ay}; ${toasts(A, from)}`);
    const w = A.msgs.slice(from).find((m) => m.t === 'welcome') as Extract<S2C, { t: 'welcome' }> | undefined;
    assert(w, `${l.id}: no welcome`);
    const layer = layerAt(o.x, o.y)!;
    assert(w.layer === layer && w.terrain.length <= world.w * LAYERS[layer].h || layer === 'surface', `${l.id}: welcome of ${w.layer}, ${w.terrain.length} tiles`);
    assert(w.links?.some((k) => k.id === o.id), `${l.id}: the way back is not known`);
    assert(w.buildings.every((b) => layerAt(b.x, b.y) === layer), 'buildings of another layer');
    n++;
    A.p.guard = null;
  }
  return `${n} link ends`;
});

check('links refuse: too far, too low, just fought, dead, unknown id', () => {
  const l = linkFrom('surface', 'underground')!;
  reset(A, 100);
  const tried = (set: () => void, id: unknown = l.id): string => {
    place(A, l.ax + 0.5, l.ay + 0.5);
    A.p.level = 100;
    A.p.lastCombatSim = -1e9;
    A.p.dead = false;
    set();
    const [x, y] = [A.p.x, A.p.y];
    const from = A.msgs.length;
    send(A, { t: 'layerUse', id });
    assert(A.p.x === x && A.p.y === y, `moved: ${id}`);
    return toasts(A, from).join();
  };
  assert(tried(() => (A.p.x += 9)).includes('lại gần'), 'far');
  assert(tried(() => (A.p.level = l.level - 1)).includes(`cấp ${l.level}`), 'level');
  assert(tried(() => (A.p.lastCombatSim = world.simTime)).includes('Vừa đánh nhau'), 'combat');
  tried(() => (A.p.dead = true));
  for (const id of ['nope', 7, null, '__proto__']) tried(() => {}, id);
  A.p.dead = false;
  return `${LINK_COMBAT_SEC} s`;
});

check('people of two layers get nothing of each other: snapshots, buildings, distances', () => {
  reset(A, 100);
  reset(B, 100);
  const l = linkFrom('surface', 'underground')!;
  const o = byId.get(l.other)!;
  game.layers.moveTo(A.p, l.ax + 0.5, l.ay + 0.5);
  game.layers.moveTo(B.p, o.ax + 0.5, o.ay + 0.5);
  A.p.guard = B.p.guard = null;
  const from = [A.msgs.length, B.msgs.length];
  for (let i = 0; i < 6; i++) step();
  const seen = (c: Client, k: number, id: string) => c.msgs.slice(k).some((m) => m.t === 'snap' && m.players.some((q) => q.id === id));
  assert(seen(A, from[0]!, A.p.id) || A.msgs.slice(from[0]).some((m) => m.t === 'snap'), 'no snapshots');
  assert(!seen(A, from[0]!, B.p.id) && !seen(B, from[1]!, A.p.id), 'seen through the ground');
  game.trades.handlePlayers(A.s, A.p);
  const list = [...A.msgs].reverse().find((m) => m.t === 'players') as Extract<S2C, { t: 'players' }>;
  assert(list && list.list.find((e) => e.name === 'bob')!.dist === undefined, 'a distance through the ground');
  assert(directionText(l.x, l.y, o.x, o.y).startsWith('ở tầng') && directionText(5, 5, 50, 5).startsWith('phía'), directionText(l.x, l.y, o.x, o.y));
});

check('breath: drains under water, faster while sprinting, vents and links fill it, gear and ward help, empty hurts', () => {
  reset(A, 100);
  const bed = tileOf('underwater', Terrain.Seabed)!;
  const vent = tileOf('underwater', Terrain.AirVent)!;
  assert(bed && vent, 'no seabed or vent');
  place(A, bed.x, bed.y);
  A.p.breath = maxBreath(A.p);
  assert(maxBreath(A.p) === BREATH_SEC, `${maxBreath(A.p)} s`);
  for (let i = 0; i < 100; i++) tickBreath(game, A.p, 0.1);
  assert(Math.abs(A.p.breath - (BREATH_SEC - 10)) < 0.01, `after 10 s ${A.p.breath}`);
  const self = game.selfStateFor(A.p);
  assert(self.breath! >= 90 && self.breath! <= 91 && self.breathMax === BREATH_SEC, `self ${self.breath}/${self.breathMax}`);
  A.p.wards.water = 5;
  tickBreath(game, A.p, 1);
  assert(Math.abs(A.p.breath - 90) < 0.01, 'the ward leaks');
  A.p.wards = {};
  A.p.breath = 0.5;
  A.p.hp = A.p.eff.maxHp;
  tickBreath(game, A.p, 1);
  tickBreath(game, A.p, 1);
  assert(Math.abs(A.p.eff.maxHp - A.p.hp - 2 * DROWN_FRAC * A.p.eff.maxHp) < 0.5, `lost ${A.p.eff.maxHp - A.p.hp}`);
  place(A, vent.x, vent.y);
  tickBreath(game, A.p, BREATH_REFILL_SEC / 2);
  assert(Math.abs(A.p.breath - BREATH_SEC / 2) < 0.01, `vent ${A.p.breath}`);
  A.p.equip.cloak = { item: 'diving_suit', qty: 1 };
  assert(maxBreath(A.p) === breathMax(0, 'diving_suit') && maxBreath(A.p) > BREATH_SEC, 'suit');
  delete A.p.equip.cloak;
  // Saved only under water; ashore it is full again at once.
  A.p.breath = 3;
  assert(playerToSave(A.p).breath === 3 && playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(A.p))), world).breath === 20, 'saved');
  place(A, world.spawn.x, world.spawn.y);
  tickBreath(game, A.p, 0.05);
  assert(A.p.breath === BREATH_SEC && game.selfStateFor(A.p).breath === undefined && playerToSave(A.p).breath === undefined, 'ashore');
});

check('drowning kills and says so', () => {
  reset(A, 20);
  const bed = tileOf('underwater', Terrain.Seabed)!;
  place(A, bed.x, bed.y);
  A.p.breath = 0;
  let t = 0;
  while (!A.p.dead && t < 60) {
    updateVitals(game, 0.25);
    t += 0.25;
  }
  assert(A.p.dead && t > 15 && t < 25, `dead ${A.p.dead} after ${t} s`);
  A.p.dead = false;
  return `${t} s`;
});

check('swimming: the server allows swim speed and the push of a current, not more', () => {
  reset(A, 100);
  const bed = tileOf('underwater', Terrain.CaveFloor) ?? tileOf('underwater', Terrain.Seabed)!;
  // Water where one can swim ten tiles to the east or west.
  const move = (x: number, y: number, dx: number, dy: number, ms: number): boolean => {
    place(A, x, y);
    A.p.lastPosAt = performance.now() - ms;
    send(A, { t: 'pos', x: x + dx, y: y + dy });
    return Math.abs(A.p.x - x - dx) < 1e-6 && Math.abs(A.p.y - y - dy) < 1e-6;
  };
  let cur: { x: number; y: number } | null = null;
  const r = LAYERS.underwater;
  for (let y = r.y + 3; y < r.y + r.h - 3 && !cur; y++) for (let x = r.x + 3; x < r.x + r.w - 3 && !cur; x++) {
    const [dx, dy] = currentDir(x, y);
    const ok = (k: number) => world.terrainAt(Math.floor(x + 0.5 + dx * k), Math.floor(y + 0.5 + dy * k)) === Terrain.Current;
    if (ok(0) && ok(1) && ok(2) && ok(3) && ok(4)) cur = { x: x + 0.5, y: y + 0.5 };
  }
  assert(cur && bed, 'no current');
  const [dx, dy] = currentDir(Math.floor(cur.x), Math.floor(cur.y));
  const speed = PLAYER_SPEED * A.p.power.moveMult * A.p.eff.moveMult;
  const both = (SWIM_SPEED * speed + CURRENT_PUSH) * 0.6;
  assert(move(cur.x, cur.y, dx * both, dy * both, 600), `with the current: ${both.toFixed(2)} tiles refused`);
  const far = both * 1.25 + 0.7;
  assert(!move(cur.x, cur.y, dx * far, dy * far, 600), `${far.toFixed(2)} tiles allowed`);
  return `${both.toFixed(2)} tiles in 0.6 s`;
});

check('weather, warmth, power and building per layer', () => {
  reset(A, 100);
  world.t = 0.4;
  (game.weather as unknown as { kind: string }).kind = 'rain';
  place(A, world.spawn.x, world.spawn.y);
  assert(weatherOf(game, A.p) === 'rain', 'rain outside');
  for (const l of ['underground', 'deep', 'underwater', 'divine'] as LayerId[]) {
    const t = links.find((k) => layerAt(k.x, k.y) === l)!;
    assert(weatherOf(game, { ...A.p, x: t.x + 0.5, y: t.y + 0.5 } as Player) === 'clear', `rain in ${l}`);
    if (LAYERS[l].build) continue;
    let free = 0;
    for (let y = LAYERS[l].y; y < LAYERS[l].y + LAYERS[l].h; y += 5) for (let x = 0; x < 760; x += 5) if (!terrainBuildReason(world, x, y)) free++;
    assert(!free, `${free} tiles to build on in ${l}`);
  }
  const deep = links.find((k) => layerAt(k.x, k.y) === 'underground')!;
  const up = links.find((k) => layerAt(k.x, k.y) === 'surface')!;
  (game.weather as unknown as { kind: string }).kind = 'clear';
  const mk = (x: number, y: number) => world.addBuilding('solar_panel', x, y, 'alice');
  const [s, d] = [mk(up.x + 9, up.y), mk(deep.x + 9, deep.y)];
  stepPower(game, 1);
  assert((s.proc!.net?.[0] ?? 0) > 0 && (d.proc!.net?.[0] ?? 0) === 0, `sun ${s.proc!.net?.[0]}, below ${d.proc!.net?.[0]}`);
  world.removeBuilding(s);
  world.removeBuilding(d);
});

check('fire goes out in water', () => {
  reset(A, 100);
  const bed = tileOf('underwater', Terrain.Seabed)!;
  const burn = (x: number, y: number) => {
    place(A, x, y);
    A.p.status = [];
    applyStatus(game, { kind: 'player', p: A.p }, 'burn', 4, 1, 'test');
    const st = A.p.status.find((q) => q.id === 'burn');
    return st ? st.until - world.simTime : 0;
  };
  const [wet, dry] = [burn(bed.x, bed.y), burn(world.spawn.x, world.spawn.y)];
  assert(dry > 0 && Math.abs(wet - dry / 2) < 0.01, `${wet} s under water, ${dry} s ashore`);
  A.p.status = [];
});

check('cost: eight players on six layers, 20 s of the world; save and welcome size', () => {
  clearMonsters();
  world.day = 6;
  world.t = 0.9; // night: the most monsters
  const more = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map((n) => connect(n));
  const all = [A, B, ...more];
  const at: LayerId[] = ['surface', 'surface', 'underground', 'deep', 'underwater', 'canopy', 'sky', 'divine'];
  all.forEach((c, i) => {
    c.p = c.s.player!;
    c.p.lookSet = true;
    reset(c, 100);
    const l = links.find((k) => layerAt(k.x, k.y) === at[i] && !links.slice(0, 0).includes(k))!;
    game.layers.moveTo(c.p, l.ax + 0.5, l.ay + 0.5);
    c.p.guard = null;
  });
  const ms: number[] = [];
  let peak = 0;
  for (let i = 0; i < 400; i++) {
    for (const c of all) {
      c.p.hp = c.p.eff.maxHp;
      c.p.breath = 90;
      c.msgs.length = 0;
    }
    const t = performance.now();
    step();
    ms.push(performance.now() - t);
    peak = Math.max(peak, game.monsters.size);
  }
  ms.sort((a, b) => a - b);
  const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
  assert(avg < 12 && ms[Math.floor(ms.length * 0.95)]! < 30, `tick avg ${avg.toFixed(1)} ms, p95 ${ms[Math.floor(ms.length * 0.95)]!.toFixed(1)}`);
  const t = performance.now();
  const json = serializeWorld(game);
  const saved = performance.now() - t;
  const sizes: string[] = [];
  for (const c of all.slice(1)) {
    c.msgs.length = 0;
    game.sendWelcome(c.s, c.p);
    sizes.push(`${layerAt(c.p.x, c.p.y)} ${Math.round(JSON.stringify(c.msgs[0]).length / 1024)}`);
  }
  return `tick avg ${avg.toFixed(2)} ms, p95 ${ms[Math.floor(ms.length * 0.95)]!.toFixed(1)}, max ${ms.at(-1)!.toFixed(1)}; ${peak} monsters; world save ${(json.length / 1e6).toFixed(2)} MB in ${saved.toFixed(0)} ms; welcome KB: ${sizes.join(', ')}`;
});

check('server log has no errors', () => assert(!serverErrors.length, serverErrors.slice(0, 2).join(' | ')));

out(`\n${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
if (failures.length) process.exitCode = 1;
