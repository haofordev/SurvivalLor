/**
 * Survival structures, renewable nodes, deer, blueprint drops and shop goods (survival 2026-12-18, agent B).
 * No network, no ports: the real server modules run headless inside a Game with fake sockets (like test-rules.ts),
 * and structure time is stepped by hand (stepStructures), so a run is reproducible.
 *
 *   npx tsx scripts/test-structures.ts          (from server/; or: npm run test-structures -w server)
 *   npx tsx scripts/test-structures.ts 7 99     (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-structures.ts
 */
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  freshMax,
  freshOf,
  BLUEPRINTS,
  BUILDINGS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  INV_SIZE,
  ITEMS,
  MONSTERS,
  NODES,
  PASSIVE_ANIMALS_PER_PLAYER,
  PLOT_WATER_SEC,
  REGROW_PLAYER_MIN,
  STRUCTURE_TYPES,
  SURVIVAL_NODE_DENSITY,
  Terrain,
  addItem,
  blueprintOfItem,
  countItem,
  emptyInventory,
  BUILD_LIMIT,
  BLUEPRINT_DROP,
  HOME_CLAIM_RADIUS,
  adjustedBuildCost,
  houseApron,
  houseDist,
  placeWhere,
  traderBasePrice,
  traderBuyTotal,
  traderSellTotal,
  tileBlocked,
  type BlueprintId,
  type BuildingType,
  type ItemId,
  type NodeKind,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import { goTo, placeAt, putBuilding, toApron } from './houseLib';
import { atTrader } from './traderLib';
import type { Player } from '../src/players';
import type { Building } from '../src/world';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-structures-'));
process.env.DATA_DIR = DATA_DIR;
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
const { generateMap, mulberry32 } = await import('../src/mapgen');
const { learnBlueprint } = await import('../src/survival');
const { stepStructures, rollBlueprintDrop, giveBlueprintDrop, structuresOf } = await import('../src/structures');
const { isPowered } = await import('../src/electric');
const { regrowNodes } = await import('../src/nodes');
const { isPassive } = await import('../src/monsters');

let passed = 0;
let failed = 0;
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
    failed++;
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
function fakeSocket(sink: S2C[]): WebSocket {
  return { readyState: 1, send: (data: string) => sink.push(JSON.parse(data) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
}
function account(username: string): Account {
  return { username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() };
}
function lastToast(c: Client): string {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i];
    if (m.t === 'toast') return m.text;
  }
  return '';
}
function give(p: Player, items: [ItemId, number][]): void {
  p.inv = emptyInventory(INV_SIZE);
  for (const [it, q] of items) addItem(p.inv, it, q);
}
/** The structure state, read fresh (no stale type narrowing between steps). */
function P(b: Building): NonNullable<Building['proc']> {
  return b.proc!;
}
function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
}
function slotOf(p: Player, item: ItemId): number {
  const i = p.inv.findIndex((s) => s?.item === item);
  assert(i >= 0, `no ${item} in the bag`);
  return i;
}

function testSeed(seed: number): void {
  const tag = `[seed ${seed}]`;
  const errorsBefore = serverErrors.length;
  const gen = generateMap(seed);
  const world = World.fromMap(seed, gen);
  const game: Game = new GameClass({
    world,
    players: new Map(),
    generated: gen,
    cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
    accounts: new Accounts(path.join(DATA_DIR, `accounts-${seed}.json`)),
    saveConfig: async () => {},
  });
  const connect = (name: string): Client => {
    const msgs: S2C[] = [];
    const s = game.connect(fakeSocket(msgs), account(name));
    return { s, msgs, p: undefined as unknown as Player };
  };
  const A = connect('alice');
  const B = connect('bob');
  game.openWorld('test-structures');
  A.p = A.s.player!;
  B.p = B.s.player!;
  const ha = game.houses.houseOf(A.p.key)!;
  const hb = game.houses.houseOf(B.p.key)!;
  assert(ha && hb, 'players have no houses');
  game.weather.set('clear', false);

  /** Build mode: structures go anywhere a building may; these tests use tiles within NEAR of the apron (own claim, in reach of the door). */
  const NEAR = 3;
  /** Free tiles within NEAR of the apron (not the apron, no node / building / water), nearest first. */
  const freeTiles = (core: Building): { x: number; y: number }[] => {
    const h = houseApron(core);
    const r = NEAR;
    const list: { x: number; y: number; d: number }[] = [];
    for (let y = h.y - r; y <= h.y + r; y++) {
      for (let x = h.x - r; x <= h.x + r; x++) {
        if (!world.inBounds(x, y) || (x === h.x && y === h.y)) continue;
        if (houseDist(h, x + 0.5, y + 0.5) > NEAR - 0.1) continue;
        if (world.buildingObjAt(x, y) || world.nodeObjAt(x, y) || world.terrainAt(x, y) === Terrain.Water) continue;
        list.push({ x, y, d: houseDist(h, x + 0.5, y + 0.5) });
      }
    }
    return list.sort((a, b) => a.d - b.d);
  };
  /** Stand at the door (every freeTiles tile is within BUILD_RANGE). */
  const standAt = (c: Client, h: Building) => toApron(game, c.p, h);
  /** Alice's things: outdoors on tile t from her door, furniture on a free spot inside her house. */
  const place = (c: Client, type: BuildingType, t: { x: number; y: number }): Building | undefined => {
    if (c === A && placeWhere(type) !== 'indoor') standAt(A, ha);
    return placeAt(game, c.p, ha, type, t.x, t.y, (m) => game.handleMessage(c.s, m));
  };
  /** Alice walks to the building first; Bob acts from where he stands. */
  const struct = (c: Client, b: Building, op: string, extra: Record<string, unknown> = {}) => {
    if (c === A) goTo(game, A.p, b);
    game.handleMessage(c.s, { t: 'struct', id: b.id, op, ...extra });
  };
  const chestPut = (b: Building, invSlot: number) => {
    goTo(game, A.p, b);
    game.handleMessage(A.s, { t: 'chestPut', id: b.id, invSlot });
  };
  const learn = (p: Player, ...ids: BlueprintId[]) => ids.forEach((id) => learnBlueprint(p, id));
  const clearStructures = () => {
    for (const b of [...world.buildings.values()]) if (STRUCTURE_TYPES.includes(b.type)) world.removeBuilding(b);
  };

  // Bigger structures need a workbench 2 / carpenter's shop (BuildingDef.needs), the fridge a house of level 2.
  ha.lvl = 3;
  putBuilding(game, ha, 'workbench', 0, 0, 2);
  putBuilding(game, ha, 'carpenter_shop', 0, 0);

  standAt(A, ha);
  standAt(B, hb);

  check(`${tag} place: refused without the blueprint, in someone else's claim, on the core tile, on a used tile, without materials`, () => {
    clearStructures();
    const tiles = freeTiles(ha);
    assert(tiles.length >= 4, `only ${tiles.length} free tiles near the core`);
    give(A.p, [['wood', 100], ['stone', 100], ['clay', 50], ['cloth', 50]]);
    assert(!place(A, 'rain_collector', tiles[0]), 'placed without the blueprint');
    assert(/bản thiết kế/.test(lastToast(A)), lastToast(A));
    assert(!place(A, 'campfire', { x: ha.x, y: ha.y }) && world.buildingObjAt(ha.x, ha.y)?.type === 'core', 'placed on the core tile');
    // Bob in Alice's claim (standing on her core tile's neighbour area): refused.
    const bAt = { x: B.p.x, y: B.p.y };
    standAt(B, ha);
    give(B.p, [['wood', 100], ['stone', 100]]);
    assert(!place(B, 'campfire', tiles[0]) && /Đất này thuộc/.test(lastToast(B)), `bob placed in alice's claim: ${lastToast(B)}`);
    B.p.x = bAt.x;
    B.p.y = bAt.y;
    const fire = place(A, 'campfire', tiles[0]);
    assert(fire, `campfire not placed: ${lastToast(A)}`);
    const paid = adjustedBuildCost(BUILDINGS.campfire.cost, A.p.eff);
    assert(countItem(A.p.inv, 'wood') === 100 - paid.wood! && countItem(A.p.inv, 'stone') === 100 - paid.stone!, 'cost not taken');
    assert(!place(A, 'bed', tiles[0]), 'placed on a used tile');
    give(A.p, [['wood', 1]]);
    assert(!place(A, 'campfire', tiles[1]) && /Thiếu/.test(lastToast(A)), `placed without materials: ${lastToast(A)}`);
    const node = [...world.nodes.values()].find((n) => houseDist(ha, n.x + 0.5, n.y + 0.5) <= NEAR);
    if (node) {
      give(A.p, [['wood', 100], ['stone', 100]]);
      assert(!place(A, 'campfire', node), 'placed on a node');
    }
    return `${tiles.length} free tiles near the core`;
  });

  check(`${tag} place: counts toward BUILD_LIMIT (${BUILD_LIMIT}) with the walls; a failed create gives the cost back`, () => {
    clearStructures();
    learn(A.p, 'farm_plot');
    const tiles = freeTiles(ha);
    give(A.p, [['wood', 999], ['fiber', 999]]);
    assert(place(A, 'farm_plot', tiles[0]), `farm plot not placed: ${lastToast(A)}`);
    assert(structuresOf(game, A.p.key).length === 1, 'structuresOf count');
    const realCount = world.buildingCount;
    try {
      world.buildingCount = () => BUILD_LIMIT + 2; // + house and home chest
      assert(!place(A, 'farm_plot', tiles[1]), 'placed past the limit');
      assert(lastToast(A).includes(String(BUILD_LIMIT)), lastToast(A));
    } finally {
      world.buildingCount = realCount;
    }
    // Failure path: creating throws → cost back, nothing placed.
    clearStructures();
    give(A.p, [['wood', 50], ['stone', 50]]);
    const real = world.addBuilding.bind(world);
    world.addBuilding = (() => {
      throw new Error('simulated failure');
    }) as typeof world.addBuilding;
    try {
      assert(!place(A, 'campfire', tiles[0]), 'placed although creating failed');
    } finally {
      world.addBuilding = real;
    }
    assert(countItem(A.p.inv, 'wood') === 50 && countItem(A.p.inv, 'stone') === 50, `cost not given back: ${countItem(A.p.inv, 'wood')} wood`);
    return `limit ${BUILD_LIMIT}`;
  });

  check(`${tag} campfire: input waits for fuel; wood as fuel cooks; take output; wood as input burns one unit itself`, () => {
    clearStructures();
    const t = freeTiles(ha)[0];
    give(A.p, [['wood', 100], ['stone', 100], ['raw_meat', 3]]);
    const fire = place(A, 'campfire', t)!;
    assert(fire && fire.proc, 'no campfire / proc');
    struct(A, fire, 'put', { slot: slotOf(A.p, 'raw_meat') });
    assert(P(fire).in?.item === 'raw_meat' && P(fire).in?.qty === 3 && countItem(A.p.inv, 'raw_meat') === 0, JSON.stringify(fire.proc));
    stepStructures(game, 30);
    assert(!P(fire).out, 'cooked without fuel');
    struct(A, fire, 'put', { slot: slotOf(A.p, 'wood'), qty: 1, as: 'fuel' });
    assert(P(fire).fuel === 2, `fuel ${P(fire).fuel}`);
    stepStructures(game, 30);
    assert(P(fire).out?.item === 'cooked_meat' && P(fire).out?.qty === 2 && P(fire).in?.qty === 1, JSON.stringify(fire.proc));
    struct(A, fire, 'take');
    assert(countItem(A.p.inv, 'cooked_meat') === 2 && !P(fire).out, 'take output');
    struct(A, fire, 'put', { slot: slotOf(A.p, 'wood'), qty: 3 });
    assert(/Đang có/.test(lastToast(A)), `mixed input accepted: ${lastToast(A)}`);
    struct(A, fire, 'take'); // no output: the raw meat comes back
    assert(countItem(A.p.inv, 'raw_meat') === 1 && !P(fire).in, 'take input back');
    struct(A, fire, 'put', { slot: slotOf(A.p, 'wood'), qty: 3 });
    assert(P(fire).in?.item === 'wood' && P(fire).in?.qty === 3, JSON.stringify(fire.proc));
    stepStructures(game, 60);
    assert(P(fire).out?.item === 'charcoal' && P(fire).out?.qty === 2, `3 wood → ${JSON.stringify(fire.proc)}`);
    // Clients got the state.
    const sent = A.msgs.filter((m) => m.t === 'building' && m.b.id === fire.id && m.b.proc);
    assert(sent.length >= 3, `${sent.length} building updates with proc`);
    return `3 wood → ${P(fire).out?.qty} charcoal`;
  });

  check(`${tag} water filter: needs charcoal; dirty → filtered`, () => {
    clearStructures();
    const t = freeTiles(ha)[0];
    give(A.p, [['wood', 10], ['cloth', 5], ['sand', 5], ['gravel', 5], ['charcoal', 5], ['water_dirty', 4]]);
    const f = place(A, 'water_filter', t)!; // starter blueprint
    assert(f, `filter not placed: ${lastToast(A)}`);
    struct(A, f, 'put', { slot: slotOf(A.p, 'water_dirty') });
    stepStructures(game, 60);
    assert(!P(f).out, 'filtered without charcoal');
    struct(A, f, 'put', { slot: slotOf(A.p, 'charcoal'), qty: 1 });
    assert(P(f).fuel === 6, `fuel ${P(f).fuel}`);
    stepStructures(game, 60);
    assert(P(f).out?.item === 'water_filtered' && P(f).out?.qty === 4 && P(f).fuel === 2, JSON.stringify(f.proc));
  });

  check(`${tag} rain collector fills only in rain (×2 heavy), up to capacity; well produces always`, () => {
    clearStructures();
    learn(A.p, 'rain_collector', 'well');
    const tiles = freeTiles(ha);
    give(A.p, [['wood', 100], ['cloth', 10], ['clay', 50], ['stone', 100], ['gravel', 50]]);
    const rc = place(A, 'rain_collector', tiles[0])!;
    const well = place(A, 'well', tiles[1])!;
    assert(rc && well, `placed: ${lastToast(A)}`);
    const def = BUILDINGS.rain_collector.rain!;
    stepStructures(game, def.sec * 3);
    assert(!P(rc).out, 'filled while clear');
    game.weather.set('rain', false);
    stepStructures(game, def.sec * 3);
    assert(P(rc).out?.qty === 3 && P(rc).out?.item === def.out, JSON.stringify(rc.proc));
    game.weather.set('heavy_rain', false);
    stepStructures(game, def.sec);
    assert(P(rc).out?.qty === 5, `heavy rain: ${JSON.stringify(rc.proc)}`);
    stepStructures(game, def.sec * 20);
    assert(P(rc).out?.qty === def.capacity, `capacity: ${JSON.stringify(rc.proc)}`);
    game.weather.set('clear', false);
    const w = BUILDINGS.well.produce!;
    assert(P(well).out?.item === w.out && P(well).out?.qty === Math.min(w.capacity, Math.floor((def.sec * 27) / w.sec)), `well ${JSON.stringify(well.proc)}`);
    struct(A, rc, 'take');
    assert(countItem(A.p.inv, def.out) === def.capacity && !P(rc).out, 'take from the collector');
  });

  check(`${tag} farm: plant, no growth without water, water gives the bottle back, fertilizer, harvest`, () => {
    clearStructures();
    learn(A.p, 'farm_plot');
    const t = freeTiles(ha)[0];
    give(A.p, [['wood', 10], ['fiber', 10], ['carrot_seed', 2], ['water_dirty', 3], ['fertilizer', 1], ['berries', 1]]);
    const plot = place(A, 'farm_plot', t)!;
    assert(plot, lastToast(A));
    struct(A, plot, 'plant', { slot: slotOf(A.p, 'berries') });
    assert(!P(plot).crop, 'planted berries');
    struct(A, plot, 'plant', { slot: slotOf(A.p, 'carrot_seed') });
    assert(P(plot).crop === 'carrot_seed' && countItem(A.p.inv, 'carrot_seed') === 1, JSON.stringify(plot.proc));
    struct(A, plot, 'plant', { slot: slotOf(A.p, 'carrot_seed') });
    assert(countItem(A.p.inv, 'carrot_seed') === 1, 'planted twice');
    stepStructures(game, 100);
    assert(!P(plot).grow, 'grew without water');
    struct(A, plot, 'harvest');
    assert(/chưa lớn/.test(lastToast(A)), lastToast(A));
    struct(A, plot, 'water', { slot: slotOf(A.p, 'water_dirty') });
    assert(P(plot).water === PLOT_WATER_SEC && countItem(A.p.inv, 'water_dirty') === 2 && countItem(A.p.inv, 'empty_bottle') === 1, JSON.stringify(plot.proc));
    struct(A, plot, 'fertilize', { slot: slotOf(A.p, 'fertilizer') });
    assert(P(plot).fert, 'not fertilized');
    stepStructures(game, PLOT_WATER_SEC + 50);
    assert(!P(plot).water && (P(plot).grow ?? 0) >= 1, `grow ${P(plot).grow} after ${PLOT_WATER_SEC}s fertilized (growSec 420)`);
    struct(A, plot, 'harvest');
    const carrots = countItem(A.p.inv, 'carrot');
    assert(carrots >= 2 && carrots <= 4 && !P(plot).crop && !P(plot).fert, `harvest ${carrots}, ${JSON.stringify(plot.proc)}`);
    // Rain waters the plot.
    struct(A, plot, 'plant', { slot: slotOf(A.p, 'carrot_seed') });
    game.weather.set('rain', false);
    stepStructures(game, 60);
    game.weather.set('clear', false);
    assert((P(plot).grow ?? 0) > 0 && P(plot).water === PLOT_WATER_SEC, `rain: ${JSON.stringify(plot.proc)}`);
    return `${carrots} carrots`;
  });

  check(`${tag} water barrel only takes bottles (chestPut and struct put); town access; pickup refunds and refuses a full bag`, () => {
    clearStructures();
    learn(A.p, 'water_barrel');
    const tiles = freeTiles(ha);
    give(A.p, [['wood', 100], ['clay', 20], ['stone', 20], ['raw_meat', 2], ['water', 3]]);
    const barrel = place(A, 'water_barrel', tiles[0])!;
    assert(barrel && barrel.slots?.length === BUILDINGS.water_barrel.container, 'barrel');
    chestPut(barrel, slotOf(A.p, 'raw_meat'));
    assert(!barrel.slots!.some((s) => s) && countItem(A.p.inv, 'raw_meat') === 2, 'barrel took meat (chestPut)');
    struct(A, barrel, 'put', { slot: slotOf(A.p, 'raw_meat') });
    assert(!barrel.slots!.some((s) => s), 'barrel took meat (struct)');
    chestPut(barrel, slotOf(A.p, 'water'));
    assert(barrel.slots!.some((s) => s?.item === 'water' && s.qty === 3), 'barrel refused water');
    // Bob (no town) cannot use it; standing right next to it.
    B.p.x = barrel.x + 0.5;
    B.p.y = barrel.y + 1.5;
    struct(B, barrel, 'take', { slot: 0 });
    assert(countItem(B.p.inv, 'water') === 0 || !barrel.slots!.every((s) => !s), "bob took from alice's barrel");
    struct(B, barrel, 'pickup');
    assert(world.buildings.has(barrel.id), 'bob picked it up');
    standAt(B, hb);
    // Pickup into a full bag: refused, nothing changes.
    A.p.inv = emptyInventory(INV_SIZE);
    for (let i = 0; i < INV_SIZE; i++) A.p.inv[i] = { item: 'tent', qty: 1 };
    struct(A, barrel, 'pickup');
    assert(world.buildings.has(barrel.id) && barrel.slots!.some((s) => s?.item === 'water'), 'picked up into a full bag');
    give(A.p, []);
    struct(A, barrel, 'pickup');
    assert(!world.buildings.has(barrel.id) && !world.buildingObjAt(barrel.x, barrel.y), 'not picked up');
    const cost = BUILDINGS.water_barrel.cost;
    assert(countItem(A.p.inv, 'wood') === cost.wood && countItem(A.p.inv, 'clay') === cost.clay && countItem(A.p.inv, 'water') === 3, 'refund: cost + contents');
    assert(A.msgs.some((m) => m.t === 'buildingGone' && m.id === barrel.id), 'no buildingGone');
  });

  check(`${tag} preservation: fridge takes only food; clay jar ×0.6, insulated box ×0.3, fridge ×0.3 unpowered / ×0.05 powered; discard`, () => {
    clearStructures();
    const tiles = freeTiles(ha);
    assert(tiles.length >= 4, `only ${tiles.length} free tiles`);
    give(A.p, [['scrap_metal', 40], ['copper_wire', 20], ['electronic_parts', 10], ['stone', 20], ['clay', 20], ['wood', 40], ['fiber', 20], ['cloth', 10], ['sand', 20]]);
    assert(!place(A, 'fridge', tiles[0]) && /bản thiết kế/.test(lastToast(A)), `fridge without the blueprint: ${lastToast(A)}`);
    learn(A.p, 'fridge');
    const fridge = place(A, 'fridge', tiles[0])!;
    assert(fridge && fridge.slots?.length === BUILDINGS.fridge.container, `no fridge: ${lastToast(A)}`);
    const jar = place(A, 'clay_jar', tiles[1])!;
    assert(jar && jar.slots?.length === BUILDINGS.clay_jar.container, `no clay jar: ${lastToast(A)}`);
    const box = place(A, 'insulated_box', tiles[2])!;
    assert(box && box.slots?.length === BUILDINGS.insulated_box.container, `no insulated box: ${lastToast(A)}`);
    const putMeat = (b: Building) => {
      addItem(A.p.inv, 'raw_meat', 10);
      chestPut(b, slotOf(A.p, 'raw_meat'));
    };
    chestPut(fridge, slotOf(A.p, 'wood'));
    assert(!fridge.slots!.some((s) => s?.item === 'wood'), 'fridge took wood');
    putMeat(fridge);
    putMeat(jar);
    putMeat(box);
    const fr = (b: Building) => {
      const s = b.slots!.find((x) => x?.item === 'raw_meat');
      return s ? freshOf(s) : -1;
    };
    const max = freshMax('raw_meat');
    assert(fr(fridge) === max && fr(jar) === max && fr(box) === max, `not full when stored: ${fr(fridge)} ${fr(jar)} ${fr(box)} / ${max}`);
    stepStructures(game, 100);
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
    assert(near(max - fr(jar), 60) && near(max - fr(box), 30) && near(max - fr(fridge), 30), `100 s aged jar ${max - fr(jar)}, box ${max - fr(box)}, unpowered fridge ${max - fr(fridge)}`);
    assert(!isPowered(fridge), 'fridge powered without a source');
    // Power it: solar panel by day.
    learn(A.p, 'solar_panel');
    world.t = 0.2;
    game.weather.set('clear', false);
    const panel = place(A, 'solar_panel', tiles[3])!;
    assert(panel, `no solar panel: ${lastToast(A)}`);
    const before = fr(fridge);
    stepStructures(game, 100);
    assert(isPowered(fridge) && near(before - fr(fridge), 5), `powered fridge aged ${before - fr(fridge)} in 100 s (powered ${isPowered(fridge)})`);
    // Whole stack spoils at 0 (a very long unpowered wait in the jar).
    stepStructures(game, max / 0.6 + 10);
    assert(!jar.slots!.some((s) => s?.item === 'raw_meat') && jar.slots!.some((s) => s?.item === 'spoiled_food' && s.qty === 10), 'jar stack did not spoil whole');
    // Discard: part of a stack, then the rest; bad input ignored.
    give(A.p, [['stone', 10]]);
    const st = slotOf(A.p, 'stone');
    game.handleMessage(A.s, { t: 'discard', slot: st, qty: 4 });
    assert(countItem(A.p.inv, 'stone') === 6, `discard 4 left ${countItem(A.p.inv, 'stone')}`);
    game.handleMessage(A.s, { t: 'discard', slot: st, qty: -3 });
    game.handleMessage(A.s, { t: 'discard', slot: 999 });
    assert(countItem(A.p.inv, 'stone') === 6, 'bad discard changed the bag');
    game.handleMessage(A.s, { t: 'discard', slot: st });
    assert(countItem(A.p.inv, 'stone') === 0 && A.p.inv[st] === null, 'discard all');
    return `100 s: jar −60, box −30, fridge −30 unpowered, −5 powered`;
  });

  check(`${tag} electricity: solar day/night, battery charge/drain, generator fuel burns only when used, networks by range and owner`, () => {
    clearStructures();
    world.t = 0.2;
    game.weather.set('clear', false);
    const tiles = freeTiles(ha);
    give(A.p, [['scrap_metal', 60], ['copper_wire', 30], ['electronic_parts', 12], ['iron_ore', 20], ['stone', 20], ['sand', 20], ['wood', 40], ['charcoal', 10]]);
    learn(A.p, 'fridge', 'solar_panel', 'generator');
    const panel = place(A, 'solar_panel', tiles[0])!;
    const battery = place(A, 'battery', tiles[1])!;
    assert(panel && battery, `no panel/battery: ${lastToast(A)}`);
    // Day, no consumer: the panel charges the battery.
    stepStructures(game, 10);
    const prod = BUILDINGS.solar_panel.power!.produce!;
    assert(Math.abs((P(battery).chg ?? 0) - prod * 10) < 0.01, `battery charged ${P(battery).chg} in 10 s by day`);
    // Night: the panel gives nothing.
    world.t = game.dayFraction + (1 - game.dayFraction) / 2;
    const chg = P(battery).chg ?? 0;
    stepStructures(game, 10);
    assert((P(battery).chg ?? 0) === chg && !P(panel).pw, `panel produced at night: chg ${P(battery).chg} pw ${P(panel).pw}`);
    // A fridge at night runs on the battery and drains it.
    const fridge = place(A, 'fridge', tiles[2])!;
    assert(fridge, `no fridge: ${lastToast(A)}`);
    const use = BUILDINGS.fridge.power!.use!;
    stepStructures(game, 10);
    assert(isPowered(fridge) && Math.abs((P(battery).chg ?? 0) - (chg - use * 10)) < 0.01, `battery drain: ${P(battery).chg} (was ${chg}), powered ${isPowered(fridge)}`);
    assert(P(fridge).net?.[1] === use, `network line ${JSON.stringify(P(fridge).net)}`);
    // Drain the battery dry: the fridge loses power.
    for (let i = 0; i < chg / use + 5; i++) stepStructures(game, 1); // the server steps power once a second
    assert(!isPowered(fridge) && !(P(battery).chg ?? 0), `battery empty but fridge powered (chg ${P(battery).chg})`);
    // A generator with charcoal powers it again and burns fuel only while running.
    const gen2 = place(A, 'generator', tiles[3])!;
    assert(gen2, `no generator: ${lastToast(A)}`);
    struct(A, gen2, 'put', { slot: slotOf(A.p, 'charcoal'), qty: 2, as: 'fuel' });
    const charcoalSec = BUILDINGS.generator.power!.fuel!.find((f) => f.item === 'charcoal')!.sec;
    assert(P(gen2).fuel === 2 * charcoalSec && countItem(A.p.inv, 'charcoal') === 8, `fuel ${P(gen2).fuel}, charcoal left ${countItem(A.p.inv, 'charcoal')}`);
    stepStructures(game, 10);
    assert(isPowered(fridge) && P(gen2).fuel === 2 * charcoalSec - 10 && (P(gen2).pw ?? 0) > 0, `generator: fuel ${P(gen2).fuel}, fridge ${isPowered(fridge)}`);
    // Nothing to feed (fridge gone, battery full): the generator idles and keeps its fuel.
    world.removeBuilding(fridge);
    battery.proc!.chg = BUILDINGS.battery.power!.store!;
    const f0 = P(gen2).fuel!;
    stepStructures(game, 10);
    assert(P(gen2).fuel === f0 && !P(gen2).pw, `idle generator burned fuel: ${f0} → ${P(gen2).fuel}`);
    // Wrong fuel is refused.
    struct(A, gen2, 'put', { slot: slotOf(A.p, 'stone'), as: 'fuel' });
    assert(countItem(A.p.inv, 'stone') > 0 && P(gen2).fuel === f0, 'generator took stone');
    world.t = 0.2;
    return `solar ${prod}/s, fridge ${use}/s, charcoal ${charcoalSec} s`;
  });

  check(`${tag} structure state survives save → load (proc, container)`, () => {
    clearStructures();
    const t = freeTiles(ha)[0];
    give(A.p, [['wood', 100], ['stone', 100], ['raw_meat', 5]]);
    const fire = place(A, 'campfire', t)!;
    struct(A, fire, 'put', { slot: slotOf(A.p, 'raw_meat') });
    struct(A, fire, 'put', { slot: slotOf(A.p, 'wood'), qty: 2, as: 'fuel' });
    stepStructures(game, 12);
    const save = JSON.parse(JSON.stringify(world.toSave()));
    const w2 = World.fromSave(save, gen);
    const b2 = w2.buildings.get(fire.id)!;
    assert(b2 && canon(b2.proc) === canon(fire.proc), `${JSON.stringify(b2?.proc)} vs ${JSON.stringify(fire.proc)}`);
    assert(JSON.stringify(w2.nodeTargets) === JSON.stringify(world.nodeTargets), 'node targets not saved');
    // A damaged save without proc still loads with an empty state.
    delete save.buildings.find((b: { id: string }) => b.id === fire.id).proc;
    assert(JSON.stringify(World.fromSave(save, gen).buildings.get(fire.id)!.proc) === '{}', 'no proc');
  });

  check(`${tag} nodes: a new map has the survival nodes on their terrain; regrowth away from players and fences`, () => {
    const counts: Partial<Record<NodeKind, number>> = {};
    for (const n of gen.nodes) counts[n.kind] = (counts[n.kind] ?? 0) + 1;
    for (const k of Object.keys(SURVIVAL_NODE_DENSITY) as NodeKind[]) assert((counts[k] ?? 0) > 0, `no ${k} on the new map`);
    for (const n of gen.nodes) {
      if (n.kind === 'sand') assert(gen.terrain[n.y * gen.w + n.x] === Terrain.Sand, `sand node on terrain ${gen.terrain[n.y * gen.w + n.x]}`);
      if (n.kind === 'mushroom' && n.y < 768) assert(gen.terrain[n.y * gen.w + n.x] === Terrain.Forest, 'mushroom off forest');
    }
    assert((world.nodeTargets.herb ?? 0) > 0 && (world.nodeTargets.tree ?? 0) > 0, JSON.stringify(world.nodeTargets));
    for (const n of world.nodes.values()) {
      if (!(n.kind in SURVIVAL_NODE_DENSITY)) continue;
      for (const h of world.byType('core')) assert(houseDist(h, n.x + 0.5, n.y + 0.5) >= 1.5, `${n.kind} on or next to a core`);
    }
    // Regrowth: remove 6 herbs and 6 trees far from everyone, run time, they come back elsewhere.
    const herbsBefore = world.countRenewable().herb!;
    const removed = [...world.nodes.values()].filter((n) => n.kind === 'herb').slice(0, 6);
    for (const n of removed) world.removeNode(n);
    const trees = [...world.nodes.values()].filter((n) => n.kind === 'tree').slice(0, 6);
    for (const n of trees) world.removeNode(n);
    assert(regrowNodes(game, 1) === 0, 'regrew at once');
    const maxId = Math.max(...[...world.nodes.values()].map((n) => Number(n.id.slice(1))));
    let added2 = 0;
    for (let i = 0; i < 160; i++) added2 += regrowNodes(game, (Math.max(NODES.herb.regrowSec!, NODES.tree.regrowSec!) * 4) / 80);
    const c = world.countRenewable();
    assert(c.herb === herbsBefore && c.tree === world.nodeTargets.tree, `after regrowth herb ${c.herb}/${herbsBefore}, tree ${c.tree}/${world.nodeTargets.tree} (+${added2})`);
    const fresh = [...world.nodes.values()].filter((n) => (n.kind === 'herb' || n.kind === 'tree') && Number(n.id.slice(1)) > maxId);
    assert(fresh.length >= 12, `fresh ${fresh.length}`);
    for (const n of fresh) {
      for (const p of [A.p, B.p]) assert(Math.hypot(p.x - n.x - 0.5, p.y - n.y - 0.5) >= REGROW_PLAYER_MIN, `${n.kind} regrew near a player`);
      for (const h of world.byType('core')) assert(houseDist(h, n.x + 0.5, n.y + 0.5) >= 1.5, `${n.kind} regrew on or next to a core`);
    }
    return `new map ${JSON.stringify(counts)}; +${added2} regrown`;
  });

  check(`${tag} deer: passive (flees, never hurts), not recruited as a hunter, spawns untiered up to ${PASSIVE_ANIMALS_PER_PLAYER} per player`, () => {
    game.monsters.clear();
    A.p.dead = false;
    A.p.hp = A.p.eff.maxHp;
    // Somewhere open, outside every fence.
    let spot: { x: number; y: number } | null = null;
    for (let k = 0; k < 400 && !spot; k++) {
      const x = 20 + ((k * 37) % (world.w - 40)) + 0.5;
      const y = 20 + ((k * 61) % (world.h - 40)) + 0.5;
      if (game.houses.nearAnyHouse(x, y, 10)) continue;
      // A clear row: the player 2 tiles east, 8 free tiles west to run into.
      let clear = true;
      for (let dx = -8; dx <= 3 && clear; dx++) for (let dy = -1; dy <= 1 && clear; dy++) if (tileBlocked(world, Math.floor(x) + dx, Math.floor(y) + dy, true)) clear = false;
      if (clear) spot = { x, y };
    }
    assert(spot, 'no open spot');
    const deer = game.mobs.add('deer', spot.x, spot.y, { noTier: true });
    assert(isPassive(deer) && !deer.tier, 'deer');
    A.p.x = spot.x + 2;
    A.p.y = spot.y;
    const d0 = Math.hypot(A.p.x - deer.x, A.p.y - deer.y);
    game.mobs.recruitHunters(A.p);
    game.mobs.recruitStalkers(A.p);
    assert(!deer.huntKey, 'deer recruited');
    for (let i = 0; i < 40; i++) {
      game.world.simTime += 0.05;
      game.mobs.update(0.05);
    }
    const d1 = Math.hypot(A.p.x - deer.x, A.p.y - deer.y);
    if (VERBOSE) out(`deer ${JSON.stringify({ x: deer.x, y: deer.y, ai: deer.ai, st: deer.status, hp: deer.hp, alive: game.monsters.has(deer.id) })} player ${A.p.x},${A.p.y}`);
    assert(A.p.hp === A.p.eff.maxHp, `deer hurt the player: ${A.p.hp}/${A.p.eff.maxHp}`);
    assert(d1 > d0 + 1, `deer did not flee: ${d0.toFixed(2)} → ${d1.toFixed(2)}`);
    game.monsters.clear();
    standAt(A, ha);
    standAt(B, hb);
    let spawned = 0;
    for (let i = 0; i < 60; i++) {
      const m = game.mobs.trySpawnPassive([A.p, B.p], [A.p, B.p]);
      if (m) {
        spawned++;
        assert(m.kind === 'deer' && !m.tier && MONSTERS.deer.biomes!.includes(game.mobs.biomeAt(m.x, m.y)), 'bad deer spawn');
      }
    }
    assert(spawned > 0, 'no deer spawned');
    game.monsters.clear();
    return `fled ${d0.toFixed(1)} → ${d1.toFixed(1)} tiles`;
  });

  check(`${tag} blueprint drops: tiers per pool; giveBlueprintDrop puts the item in the bag`, () => {
    let r = 0;
    const seq = (vals: number[]) => () => vals[r++ % vals.length];
    for (const pool of ['chest', 'dungeon'] as const) {
      for (let k = 0; k < 20; k++) {
        r = 0;
        const item = rollBlueprintDrop(pool, seq([0, k / 20]));
        assert(item, `${pool}: no drop at roll 0`);
        const id = blueprintOfItem(item);
        assert(id, `${item} is not a blueprint item`);
        const tiers = BLUEPRINT_DROP[pool].tiers as number[];
        assert(tiers.includes(BLUEPRINTS[id].tier), `${pool} gave tier ${BLUEPRINTS[id].tier}`);
      }
      r = 0;
      assert(rollBlueprintDrop(pool, seq([0.999])) === null, `${pool}: dropped at roll 0.999`);
    }
    give(A.p, []);
    r = 0;
    const got = giveBlueprintDrop(game, A.p, 'dungeon', seq([0, 0]));
    assert(got && countItem(A.p.inv, got) === 1, 'not given');
  });

  check(`${tag} traders: bottles, seeds, cloth, charcoal and priced blueprints have base prices; buy and sell at a town trader (city goods)`, () => {
    for (const [item, price] of [['empty_bottle', 5], ['carrot_seed', 4], ['potato_seed', 6], ['herb_seed', 6], ['cloth', 8], ['charcoal', 6]] as [ItemId, number][]) {
      assert(traderBasePrice(item) === price, `${item} price ${traderBasePrice(item)}`);
    }
    for (const id of Object.keys(BLUEPRINTS) as BlueprintId[]) {
      const item = `bp_${id}` as ItemId;
      if (BLUEPRINTS[id].tier === 0) continue; // of a people: priced by its own traders (folk.ts)
      assert(traderBasePrice(item) === (BLUEPRINTS[id].price ?? null), `${item} price ${traderBasePrice(item)}`);
      assert(ITEMS[item], `no item ${item}`);
    }
    // Economy round: the shop is a trader NPC's; blueprints are city goods (also at town traders).
    const npc = atTrader(game, A.p, 'bp_fishing_rod');
    const max = game.traders.info(npc)!.goods.find((g) => g.item === 'bp_fishing_rod')!.max;
    const base = BLUEPRINTS.fishing_rod.price!;
    give(A.p, [['coin', 5000]]);
    const cost = traderBuyTotal(base, max, max, 1);
    game.handleMessage(A.s, { t: 'shopBuy', item: 'bp_fishing_rod', qty: 1, npc });
    assert(countItem(A.p.inv, 'bp_fishing_rod') === 1 && countItem(A.p.inv, 'coin') === 5000 - cost, `buy: ${lastToast(A)}`);
    const gain = traderSellTotal(base, game.traders.stockOf(npc, 'bp_fishing_rod')!, max, 1);
    game.handleMessage(A.s, { t: 'shopSell', item: 'bp_fishing_rod', qty: 1, npc });
    assert(countItem(A.p.inv, 'coin') === 5000 - cost + gain && gain < cost, `sell: ${lastToast(A)}`);
  });

  check(`${tag} no server errors`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.join('\n'));
  });
}

const args = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const SEEDS = args.length ? args : [42, 7];
const realRandom = Math.random;
const t0 = performance.now();
out(`test-structures: seeds ${SEEDS.join(', ')}`);
try {
  for (const seed of SEEDS) {
    out(`\n---- seed ${seed}`);
    Math.random = mulberry32((seed ^ 0x51c0ffee) >>> 0);
    try {
      testSeed(seed);
    } catch (err) {
      check(`[seed ${seed}] ran to the end`, () => {
        throw err;
      });
    }
  }
} finally {
  Math.random = realRandom;
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
}
out(`\n${passed} passed, ${failed} failed (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
if (failed) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
process.exit(failed ? 1 : 0);
