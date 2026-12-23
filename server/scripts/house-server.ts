/**
 * Server side of the player house (rooms.ts, playerHouse.ts, persist.ts) for test-house.ts: the real modules run headless inside a
 * Game with fake sockets. No network, no ports.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BREACH_MAX_INSIDE,
  BUILDINGS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  HOUSE_BREACH,
  HOUSE_EXIT,
  HOUSE_LEVELS,
  HOUSE_MAX_LEVEL,
  INV_SIZE,
  ITEMS,
  STORY,
  addItem,
  countItem,
  emptyInventory,
  furnitureTiles,
  houseApron,
  houseRoom,
  houseStairs,
  siteRoom,
  type BuildingType,
  type ItemId,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import type { Building } from '../src/world';

type Check = (name: string, pass: boolean, info?: string) => void;
interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}

export async function run(check: Check): Promise<void> {
  const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-house-'));
  process.env.DATA_DIR = DATA_DIR;
  const real = { log: console.log, warn: console.warn, error: console.error };
  const errors: string[] = [];
  console.log = console.warn = () => {};
  console.error = (...a: unknown[]) => void errors.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' '));
  try {
    await body((name, pass, info) => {
      const l = console.log;
      console.log = real.log;
      check(`server: ${name}`, pass, info);
      console.log = l;
    }, DATA_DIR);
  } finally {
    Object.assign(console, real);
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }
  check('server: no errors were logged', !errors.length, errors.slice(0, 3).join('\n'));
}

async function body(check: Check, dir: string): Promise<void> {
  const { World } = await import('../src/world');
  const { Game: GameClass } = await import('../src/game');
  const { Accounts } = await import('../src/auth');
  const { generateMap } = await import('../src/mapgen');
  const { parseWorldFile, serializeWorld, migrateWorld, WORLD_FILE_VERSION } = await import('../src/persist');
  const { raidersInside, updateBreaches } = await import('../src/playerHouse');

  const seed = 7;
  const cfg = { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 };
  const accounts = new Accounts(path.join(dir, 'accounts.json'));
  for (const n of ['alice', 'bob', 'carol', 'dave']) (accounts as unknown as { find(k: string): unknown }).find(n);
  const known = new Set(['alice', 'bob', 'carol', 'dave']);
  const find = accounts.find.bind(accounts);
  accounts.find = ((k: string) => find(k) ?? (known.has(k.toLowerCase()) ? account(k) : undefined)) as typeof accounts.find;
  function account(username: string): Account {
    return { username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() };
  }
  const start = (g: Game, name: string): Client => {
    const msgs: S2C[] = [];
    const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
    const s = g.connect(ws, account(name));
    const c = { s, msgs, p: s.player as Player };
    return c;
  };
  const gen = generateMap(seed);
  const world = World.fromMap(seed, gen);
  let game: Game = new GameClass({ world, players: new Map(), generated: gen, cfg, accounts, saveConfig: async () => {} });
  game.openWorld('test-house');
  const A = start(game, 'alice');
  const B = start(game, 'bob');
  const C = start(game, 'carol');
  for (const c of [A, B, C]) {
    c.p = c.s.player!;
    c.p.lookSet = true;
    c.p.guard = null;
  }
  const send = (c: Client, m: Record<string, unknown>) => game.handleMessage(c.s, m as never);
  const toast = (c: Client) => [...c.msgs].reverse().find((m) => m.t === 'toast') as { text: string } | undefined;
  const last = <T extends S2C['t']>(c: Client, t: T) => [...c.msgs].reverse().find((m) => m.t === t) as Extract<S2C, { t: T }> | undefined;
  const give = (p: Player, items: Partial<Record<ItemId, number>>) => {
    p.inv = emptyInventory(INV_SIZE);
    for (const [i, q] of Object.entries(items) as [ItemId, number][]) addItem(p.inv, i, q);
  };
  const core = world.coreOf('alice')!;
  const toDoor = (c: Client, b: Building = core) => {
    const a = houseApron(b);
    c.p.x = a.x + 0.5;
    c.p.y = a.y + 0.5;
  };
  const enter = (c: Client, b: Building = core) => {
    toDoor(c, b);
    send(c, { t: 'enter', id: b.id });
    return c.p.dungeon?.id === houseRoom(b.id, 0);
  };
  const out = (c: Client) => {
    if (!c.p.dungeon) return;
    c.p.x = HOUSE_EXIT.x + 0.5;
    c.p.y = HOUSE_EXIT.y + 0.5;
    send(c, { t: 'leave' });
  };
  const room = houseRoom(core.id, 0);
  const inRoom = () => [...world.inRoom(room)];
  const of = (t: BuildingType) => inRoom().find((b) => b.type === t);

  // ---- Start, enter, leave
  const a0 = houseApron(core);
  check('a new player stands at the door', Math.hypot(A.p.x - a0.x - 0.5, A.p.y - a0.y - 0.5) < 1.5, `${A.p.x},${A.p.y} vs ${a0.x},${a0.y}`);
  check('a new house has a bed and a home chest', !!of('bed') && !!of('home_chest') && inRoom().length === 2);
  const w0 = last(A, 'welcome')!;
  check('outdoor welcome has no furniture and lists the sites', !w0.buildings.some((b) => b.room) && (w0.sites?.length ?? 0) > 20 && !w0.interior);
  A.p.x += 6;
  send(A, { t: 'enter', id: core.id });
  check('not from afar', !A.p.dungeon);
  check('enter own house', enter(A));
  const w1 = last(A, 'welcome')!;
  check('room welcome', w1.interior?.room === room && w1.interior.can?.length === 3 && w1.buildings.length === 2 && w1.w === 23 && w1.h === 18);
  check('S2C house follows', last(A, 'house')?.h?.core === core.id && last(A, 'house')?.h?.inside.length === 1);
  const tick = () => (game as unknown as { step(): void }).step();
  tick();
  A.p.x = 9.5;
  A.p.y = 13.5;
  send(A, { t: 'leave' });
  out(A);
  check('leave puts the player on the apron', !A.p.dungeon && Math.hypot(A.p.x - a0.x - 0.5, A.p.y - a0.y - 0.5) < 1);
  check('strangers stay out', !enter(B) && /chưa cho/.test(toast(B)?.text ?? ''), toast(B)?.text);

  // ---- Access matrix
  const chest = of('home_chest')!;
  const bed = of('bed')!;
  const openChest = (c: Client) => {
    c.p.x = chest.x + 0.5;
    c.p.y = chest.y + 1.5;
    c.s.openChest = null;
    send(c, { t: 'chestOpen', id: chest.id });
    return c.s.openChest === chest.id;
  };
  const chair = (c: Client, x: number, y: number) => {
    give(c.p, { wood: 50 });
    c.p.x = x + 0.5;
    c.p.y = y + 1.5;
    send(c, { t: 'build', type: 'chair', x, y, rot: 0 });
    const b = inRoom().find((q) => q.type === 'chair' && q.x === x && q.y === y);
    if (b) world.removeBuilding(b);
    return !!b;
  };
  const rights: [string | null, boolean, boolean, boolean][] = [[null, false, false, false], ['visit', true, false, false], ['use', true, true, false], ['build', true, true, true]];
  for (const [right, visit, use, build] of rights) {
    out(B);
    send(A, { t: 'houseAccess', guest: { name: 'BOB', right } });
    const got = enter(B);
    const g = [got, got && openChest(B), got && chair(B, 11, 12)];
    check(`guest right ${right ?? 'none'}`, g[0] === visit && g[1] === use && g[2] === build, `${g} ${toast(B)?.text}`);
  }
  send(B, { t: 'houseAccess', guest: { name: 'alice', right: 'build' } });
  check('a guest changes only their own house', !core.access?.guests.alice);
  send(A, { t: 'houseAccess', guest: { name: 'nobody_x', right: 'use' } });
  check('unknown account refused', !core.access?.guests.nobody_x);
  send(A, { t: 'houseAccess', guest: { name: '__proto__', right: 'build' } });
  check('odd guest names do nothing', Object.keys(core.access?.guests ?? {}).join() === 'bob');
  check('bob is inside', !!B.p.dungeon);
  send(A, { t: 'houseAccess', guest: { name: 'bob', right: null } });
  check('losing the right shows the guest out', !B.p.dungeon && !core.access?.guests.bob);
  send(A, { t: 'houseAccess', visit: 'all' });
  check('visit all: may enter, not use', enter(C) && !openChest(C));
  out(C);
  send(A, { t: 'houseAccess', visit: 'guests', guest: { name: 'bob', right: 'build' } });

  // ---- Placement
  enter(A);
  A.p.x = 11.5;
  A.p.y = 13.5;
  give(A.p, { wood: 200, stone: 200, clay: 50, fiber: 50 });
  send(A, { t: 'build', type: 'workbench', x: 11, y: 12, rot: 0 });
  send(A, { t: 'build', type: 'workbench', x: 11, y: 12, rot: 0 });
  check('workbench placed once by a double click', inRoom().filter((b) => b.type === 'workbench').length === 1 && countItem(A.p.inv, 'wood') === 200 - (of('workbench')?.paid.wood ?? 0), toast(A)?.text);
  send(A, { t: 'build', type: 'wall_wood', x: 12, y: 12 });
  check('no walls inside', !of('wall_wood') && /ngoài trời/.test(toast(A)?.text ?? ''), toast(A)?.text);
  send(A, { t: 'place', type: 'campfire', x: 12, y: 12 });
  check('no campfire inside', !of('campfire'));
  send(A, { t: 'build', type: 'forge', x: 12, y: 12 });
  check('forge needs house level 2', !of('forge') && /cấp 2/.test(toast(A)?.text ?? ''), toast(A)?.text);
  out(A);
  give(A.p, { wood: 200, stone: 200 });
  const near = { x: Math.floor(A.p.x) + 1, y: Math.floor(A.p.y) + 1 };
  send(A, { t: 'build', type: 'workbench', x: near.x, y: near.y });
  check('workbench refused outdoors', world.buildingObjAt(near.x, near.y)?.type !== 'workbench' && /trong nhà/.test(toast(A)?.text ?? ''), toast(A)?.text);
  send(A, { t: 'chestOpen', id: core.id });
  check('storage does not open from outside', !A.s.openChest);
  send(A, { t: 'demolish', id: core.id });
  enter(A);
  A.p.x = 9.5;
  A.p.y = 12.5;
  send(A, { t: 'demolish', id: chest.id });
  check('house and home chest cannot be demolished', world.buildings.has(core.id) && world.buildings.has(chest.id));

  // ---- Contents, upgrade, furnMove
  give(A.p, { stone: 77 });
  openChest(A);
  send(A, { t: 'chestPut', id: chest.id, invSlot: A.p.inv.findIndex((s) => s?.item === 'stone') });
  check('put into the home chest', countItem(core.slots!, 'stone') === 77 && countItem(A.p.inv, 'stone') === 0, toast(A)?.text);
  const bench = of('workbench')!;
  bench.lvl = 2;
  const snap = () => JSON.stringify(inRoom().map((b) => [b.id, b.type, b.x, b.y, b.rot, b.lvl, b.slots, b.paid]).sort()) + JSON.stringify(core.slots);
  const before = snap();
  let upgrades = true;
  for (let l = 2; l <= HOUSE_MAX_LEVEL; l++) {
    A.p.level = 1;
    give(A.p, HOUSE_LEVELS[l].cost);
    send(A, { t: 'houseUpgrade' });
    if (core.lvl !== l - 1) upgrades = false; // character level too low
    A.p.level = HOUSE_LEVELS[l].level;
    send(A, { t: 'houseUpgrade' });
    send(A, { t: 'houseUpgrade' }); // the double click finds no materials
    if (core.lvl !== l || core.maxHp !== HOUSE_LEVELS[l].hp || core.hp !== core.maxHp) upgrades = false;
    if (A.p.inv.some((s) => s && HOUSE_LEVELS[l].cost[s.item])) upgrades = false;
  }
  check('upgrades to the last level, each paid once', upgrades, `level ${core.lvl}`);
  check('upgrades keep every object, its place and contents', snap() === before);
  check('the room got the new layout live', (last(A, 'interior')?.v.level ?? 0) === HOUSE_MAX_LEVEL && !!last(A, 'interior')?.terrain);
  send(A, { t: 'furnMove', id: bench.id, x: 10, y: 5, rot: 1 });
  check('furnMove moves and keeps the level', bench.x === 10 && bench.y === 5 && bench.rot === 1 && bench.lvl === 2 && !!of('workbench'), toast(A)?.text);
  send(A, { t: 'furnMove', id: bench.id, x: bed.x, y: bed.y, rot: 0 });
  send(A, { t: 'furnMove', id: bench.id, x: HOUSE_EXIT.x, y: HOUSE_EXIT.y, rot: 0 });
  send(A, { t: 'furnMove', id: bench.id, x: 0, y: 0, rot: 0 });
  check('furnMove refuses overlap, the door and walls', bench.x === 10 && bench.y === 5);
  check('moving frees the old tiles', furnitureTiles(bench).every((t) => game.rooms.get(room)!.map.solidAt(t.x, t.y)) && !game.rooms.get(room)!.map.solidAt(11, 12));
  enter(C, world.coreOf('carol')!);
  send(C, { t: 'furnMove', id: bench.id, x: 9, y: 4, rot: 0 });
  check('no moving from another house', bench.x === 10);
  out(C);

  // ---- Stairs
  const st = houseStairs(core.lvl, 0);
  for (const f of st) {
    A.p.x = f.x + 0.5;
    A.p.y = f.y + 0.5;
    send(A, { t: 'stairs', to: f.to });
    check(`stairs to floor ${f.to}`, A.p.dungeon?.id === houseRoom(core.id, f.to));
    send(A, { t: 'leave' });
    check('no way out from another floor', !!A.p.dungeon);
    const back = houseStairs(core.lvl, f.to)[0];
    A.p.x = back.x + 0.5;
    A.p.y = back.y + 0.5;
    send(A, { t: 'stairs', to: 0 });
    check('and back', A.p.dungeon?.id === room);
  }

  // ---- Bag full: demolishing and taking never makes items
  give(A.p, { stone: 5 });
  for (let i = 0; i < A.p.inv.length; i++) if (!A.p.inv[i]) A.p.inv[i] = { item: 'coin', qty: ITEMS.coin.maxStack };
  A.p.inv[A.p.inv.findIndex((s) => s?.item === 'stone')] = { item: 'coin', qty: ITEMS.coin.maxStack };
  openChest(A);
  const slot = core.slots!.findIndex((s) => s?.item === 'stone');
  send(A, { t: 'chestTake', id: chest.id, chestSlot: slot });
  check('bag full: the stack stays in the chest', countItem(core.slots!, 'stone') === 77 && countItem(A.p.inv, 'stone') === 0);
  // Two people take the same stack in the same moment.
  enter(B);
  give(A.p, {});
  give(B.p, {});
  openChest(A);
  openChest(B);
  send(A, { t: 'chestTake', id: chest.id, chestSlot: slot });
  send(B, { t: 'chestTake', id: chest.id, chestSlot: slot });
  check('two takers get one stack', countItem(A.p.inv, 'stone') + countItem(B.p.inv, 'stone') === 77 && countItem(core.slots!, 'stone') === 0);
  // Two people demolish the same piece.
  const paid = bench.paid.wood ?? 0;
  give(A.p, {});
  give(B.p, {});
  for (const c of [A, B]) {
    c.p.x = bench.x + 0.5;
    c.p.y = bench.y + 2.5;
  }
  send(A, { t: 'demolish', id: bench.id });
  send(B, { t: 'demolish', id: bench.id });
  check('two demolishers get one refund', countItem(A.p.inv, 'wood') + countItem(B.p.inv, 'wood') <= paid / 2 && !world.buildings.has(bench.id), `${countItem(A.p.inv, 'wood')} + ${countItem(B.p.inv, 'wood')} of ${paid}`);
  out(B);

  // ---- Sleep, outdoor-only actions
  A.p.x = bed.x + 0.5;
  A.p.y = bed.y + 2.5;
  A.p.surv.rest = 20;
  A.p.lastCombatSim = -1e9;
  send(A, { t: 'sleep' });
  check('sleep at the bed inside', !!A.p.surv.sleeping, toast(A)?.text);
  out(A);

  // ---- Breach
  const raid = (dist = 0) => {
    const a = houseApron(core);
    const m = game.mobs.add('zombie', a.x + 0.5 + dist, a.y + 0.5, { raidCoreId: core.id });
    return m;
  };
  const { raiderAtHouse } = await import('../src/playerHouse');
  world.t = 0.99;
  core.hp = core.maxHp;
  const r1 = raid();
  check('a sound house keeps raiders out', !raiderAtHouse(game, r1, core) && game.monsters.has(r1.id));
  core.hp = core.maxHp * HOUSE_BREACH;
  out(A);
  check('breached, nobody inside: the raider leaves', raiderAtHouse(game, r1, core) && !!r1.leaving && !r1.zone, JSON.stringify({ leaving: r1.leaving, zone: r1.zone }));
  enter(A);
  const gang = Array.from({ length: BREACH_MAX_INSIDE + 1 }, () => raid());
  const went = gang.map((m) => raiderAtHouse(game, m, core));
  check(`breached with someone inside: ${BREACH_MAX_INSIDE} go in, the next waits`, went.filter(Boolean).length === BREACH_MAX_INSIDE && raidersInside(game, core) === BREACH_MAX_INSIDE && !went[BREACH_MAX_INSIDE], went.join());
  A.p.x = 11.5;
  A.p.y = 9.5;
  A.p.hp = A.p.eff.maxHp;
  A.p.dead = false;
  const hp0 = A.p.hp;
  const night = world.t;
  for (let i = 0; i < 300; i++) {
    world.simTime += 0.05;
    game.dungeons.update(0.05);
    updateBreaches(game);
  }
  world.t = night;
  check('raiders inside hurt the player', A.p.hp < hp0 || A.p.dead, JSON.stringify([A.p.hp, hp0, A.p.x, A.p.y, gang.map((m) => [m.x, m.y, m.zone, m.targetKey, m.hp])]));
  if (A.p.dungeon) out(A);
  check('player got out', !A.p.dungeon);
  updateBreaches(game);
  check('nobody left inside: the raiders are out and leaving', raidersInside(game, core) === 0 && gang.slice(0, BREACH_MAX_INSIDE).every((m) => !m.zone));
  for (const m of [...game.monsters.values()]) game.monsters.delete(m.id);
  // Repair
  const low = core.hp;
  give(A.p, { wood: 30, stone: 20 });
  toDoor(A);
  send(A, { t: 'houseRepair' });
  check('repair pays 6 wood and 4 stone per 100 hp', core.hp > low && countItem(A.p.inv, 'wood') < 30, `${low} → ${core.hp}, ${toast(A)?.text}`);

  // ---- Disconnect inside, save, load
  enter(A);
  A.p.x = 9.5;
  A.p.y = 13.5;
  give(A.p, { wood: 100, stone: 100 });
  A.p.x = 11.5;
  send(A, { t: 'build', type: 'chest', x: 11, y: 12, rot: 2 });
  const box = of('chest')!;
  check('a chest inside', !!box, toast(A)?.text);
  if (box) box.slots![0] = { item: 'berries', qty: 12, fresh: 33 };
  const saved1 = JSON.parse(serializeWorld(game)) as { players: Record<string, { x: number; y: number }>; buildings: { room?: string }[] };
  check('saving with somebody inside writes the apron as position', Math.hypot(saved1.players.alice.x - a0.x - 0.5, saved1.players.alice.y - a0.y - 0.5) < 1, JSON.stringify([saved1.players.alice.x, saved1.players.alice.y]));
  game.disconnect(A.s);
  check('a lost connection inside leaves the player at the door', !game.players.get('alice')!.dungeon && Math.hypot(game.players.get('alice')!.x - a0.x - 0.5, game.players.get('alice')!.y - a0.y - 0.5) < 1);
  const text = serializeWorld(game);
  const loaded = parseWorldFile(text);
  const again: Game = new GameClass({ world: loaded.world, players: loaded.players, extras: loaded.extras, cfg, accounts, saveConfig: async () => {} } as never);
  const c2 = loaded.world.coreOf('alice')!;
  const list = (w: typeof world, c: Building) => JSON.stringify([c.lvl, c.hp, c.maxHp, c.access, c.slots, [...w.inRoom(houseRoom(c.id, 0))].map((b) => [b.id, b.type, b.x, b.y, b.rot ?? 0, b.lvl, b.slots, b.paid]).sort()]);
  check('save → load keeps house, access and furniture', list(loaded.world, c2) === list(world, core), `${list(world, core)}\n${list(loaded.world, c2)}`);
  check('nothing was given back by that load', loaded.world.buildings.size === world.buildings.size && again.world === loaded.world);
  // Furniture that does not fit any more goes to the home chest.
  const broken = JSON.parse(text) as { buildings: { type: string; room?: string; x: number; y: number; paid?: Record<string, number>; slots?: unknown[] }[] };
  const bad = broken.buildings.find((b) => b.type === 'chest' && b.room)!;
  bad.x = 0;
  bad.y = 0;
  const l3 = parseWorldFile(JSON.stringify(broken));
  new GameClass({ world: l3.world, players: l3.players, extras: l3.extras, cfg, accounts, saveConfig: async () => {} } as never);
  const c3 = l3.world.coreOf('alice')!;
  check('furniture that no longer fits returns as contents and materials', countItem(c3.slots!, 'berries') === 12 && countItem(c3.slots!, 'wood') === (box?.paid.wood ?? -1), JSON.stringify(c3.slots?.filter(Boolean)));

  // ---- Migrations
  const steps = { 7: (d: Record<string, unknown>) => ({ ...d, a: 1 }), 8: (d: Record<string, unknown>) => ({ ...d, b: (d.a as number) + 1 }) };
  const mig = migrateWorld({ version: 7, keep: 'x' }, 7, 9, steps);
  check('migrations run in order', mig.a === 1 && mig.b === 2 && mig.version === 9 && mig.keep === 'x');
  const throws = (f: () => unknown) => {
    try {
      f();
      return false;
    } catch {
      return true;
    }
  };
  check('a missing step or a newer file is an error, not a new world', throws(() => migrateWorld({}, 7, 9, { 8: (d) => d })) && throws(() => migrateWorld({}, WORLD_FILE_VERSION + 1)));
  check('v6 files are refused as too old', throws(() => parseWorldFile(JSON.stringify({ version: 6 }))));

  // ---- Story, sites
  const D = start(game, 'dave');
  D.p = D.s.player!;
  D.p.lookSet = true;
  D.p.guard = null;
  D.p.goal = STORY.findIndex((g) => g.id === 'enterhouse');
  enter(D, world.coreOf('dave')!);
  check('quest: enter your house', STORY[D.p.goal]?.id === 'workbench', STORY[D.p.goal]?.id);
  give(D.p, { wood: 15, stone: 5 });
  D.p.x = 11.5;
  D.p.y = 13.5;
  send(D, { t: 'build', type: 'workbench', x: 11, y: 12, rot: 0 });
  check('quest: workbench at house level 1', STORY[D.p.goal]?.id === 'campfire', `${STORY[D.p.goal]?.id} ${toast(D)?.text}`);
  give(D.p, BUILDINGS.cook_station.cost);
  D.p.x = 14.5;
  D.p.y = 13.5;
  let cook = false;
  for (let x = 13; x >= 8 && !cook; x--) for (let y = 11; y <= 14 && !cook; y++) {
    send(D, { t: 'build', type: 'cook_station', x, y, rot: 0 });
    cook = [...world.byType('cook_station')].some((b) => b.ownerKey === 'dave');
  }
  check('a kitchen fits level 1 next to the workbench', cook, toast(D)?.text);
  out(D);
  let entered = 0;
  const sites = world.atlas.sites ?? [];
  for (const s of sites) {
    D.p.x = s.apron.x + 0.5;
    D.p.y = s.apron.y + 0.5;
    if (s.locked) give(D.p, { [s.locked]: 1 });
    send(D, { t: 'enter', id: s.id });
    if ((D.p as Player).dungeon?.id !== siteRoom(s.id)) continue;
    const info = game.rooms.roomOf(D.p)!;
    tick();
    if (!last(D, 'welcome')?.interior?.props.length) continue;
    D.p.x = info.exit.x + 0.5;
    D.p.y = info.exit.y + 0.5;
    send(D, { t: 'leave' });
    if (!D.p.dungeon && Math.hypot(D.p.x - s.apron.x - 0.5, D.p.y - s.apron.y - 0.5) < 1.5) entered++;
  }
  check('every site building can be entered and left', sites.length > 0 && entered === sites.length, `${entered}/${sites.length}`);
  const locked = sites.find((s) => s.locked);
  if (locked) {
    give(D.p, {});
    D.p.x = locked.apron.x + 0.5;
    D.p.y = locked.apron.y + 0.5;
    send(D, { t: 'enter', id: locked.id });
    check('a locked building needs its key', !D.p.dungeon);
  }
  game = again;
}
