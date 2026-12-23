/**
 * Survival rules (2026-12-18, shared/survival.ts; server/src/survival.ts, weather.ts, players.ts, story.ts): thirst,
 * drinking and bottles, illness and cures, blueprints, recipe gates, sleep and the night skip, weather, wetness and
 * body temperature, spoilage, fishing, infection, the new story checks and rewards, old save defaults.
 * No network, no ports: the server modules run headless inside a Game with fake sockets (like test-rules.ts).
 *
 *   npx tsx scripts/test-survival.ts          (from server/; or: npm run test-survival -w server)
 *   npx tsx scripts/test-survival.ts 7 99     (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-survival.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  houseRoom,
  BLUEPRINTS,
  BODY_FREEZING,
  BODY_NORMAL,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  DRINK_RANGE,
  EXHAUSTED_DAMAGE,
  FISH_MAX_SEC,
  FREEZE_HP_FLOOR,
  INFECT_HP_FLOOR,
  INV_SIZE,
  ITEMS,
  JOURNAL_INTRO,
  REST_EXHAUSTED,
  REST_MAX,
  SICK_HP_FLOOR,
  SLEEP_FULL_SEC,
  SLEEP_TIME_MULT,
  STARTER_BLUEPRINTS,
  STORY,
  THIRST_EMPTY_SEC,
  WEATHERS,
  addItem,
  blueprintItem,
  countItem,
  emptyInventory,
  hasStatus,
  insideAnyClaim,
  isNight,
  SPOIL_TIME_MULT,
  ageStacks,
  applyTrade,
  freshMax,
  mergeFresh,
  type Slot,
  SURVIVAL_MAX,
  weatherWeights,
  type ItemId,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import { goTo } from './houseLib';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-survival-'));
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
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave, spotFree, updateVitals, refreshEffects } = await import('../src/players');
const { setCritRandom, playerHit } = await import('../src/combat');
const { applyStatus } = await import('../src/status');
const sv = await import('../src/survival');
const { pickWeather, setWeatherRandom } = await import('../src/weather');
setCritRandom(() => 1);

// ---------------------------------------------------------------- Reporting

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
const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : String(n));

// ---------------------------------------------------------------- Helpers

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
/** Read through a function: assertions narrow p.surv.sleeping for TypeScript, but the server changes it. */
function sleepKind(p: Player): string | undefined {
  return p.surv.sleeping?.kind;
}
function toasts(c: Client, from: number): string[] {
  return c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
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
    accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')),
    saveConfig: async () => {},
  });
  const connect = (name: string): Client => {
    const msgs: S2C[] = [];
    const s = game.connect(fakeSocket(msgs), account(name));
    return { s, msgs, p: undefined as unknown as Player };
  };
  const A = connect('alice');
  const B = connect('bob');
  game.openWorld('test-survival');
  A.p = A.s.player!;
  B.p = B.s.player!;
  const ha = world.coreOf(A.p.key)!;
  const cores = world.byType('core');

  const setNight = (night: boolean) => {
    const df = game.dayFraction;
    world.t = night ? (df + 1) / 2 : df / 2;
    assert(isNight(world.t, df) === night, 'setNight');
  };
  /** Steps the vitals (survival included) by `sec` seconds of open-world time. */
  const vitals = (sec: number, dt = 0.25) => {
    for (let t = 0; t < sec - 1e-9; t += dt) {
      world.simTime += dt;
      updateVitals(game, dt);
    }
  };
  const reset = (p: Player) => {
    game.monsters.clear();
    p.dead = false;
    p.status = [];
    refreshEffects(p);
    p.hp = p.eff.maxHp;
    p.hunger = p.eff.maxHunger;
    p.stamina = p.eff.maxStamina;
    p.surv.thirst = SURVIVAL_MAX;
    p.surv.rest = REST_MAX;
    p.surv.temp = BODY_NORMAL;
    p.surv.wet = 0;
    p.surv.sleeping = undefined;
    p.surv.fishing = undefined;
    p.inv = emptyInventory(INV_SIZE);
    p.sel = 0;
    p.lastDrinkAt = -1e9;
    p.lastCombatSim = -1e9;
    p.equip = {};
    game.weather.set('clear', false);
    sv.setSurvivalRandom(() => 0.99);
  };
  /** Inside the own house, next to the bed. */
  const atBed = (p: Player) => {
    const bed = [...world.inRoom(houseRoom(world.coreOf(p.key)!.id, 0))].find((q) => q.type === 'bed')!;
    goTo(game, p, bed);
  };
  const atHouse = (p: Player) => {
    game.rooms.takeOut(p);
    const b = world.coreOf(p.key)!;
    // A free spot within 2.5 tiles of the core (own claim).
    for (let r = 1; r <= 2.5; r += 0.25) {
      for (let k = 0; k < 16; k++) {
        const x = b.x + 0.5 + Math.cos((k / 16) * Math.PI * 2) * r;
        const y = b.y + 0.5 + Math.sin((k / 16) * Math.PI * 2) * r;
        if (spotFree(world, x, y)) {
          p.x = x;
          p.y = y;
          return;
        }
      }
    }
    throw new CheckError('no free spot near the house');
  };
  /** A free land spot outside every claim (and 10+ tiles from every core) where waterNear(range) matches `want`. */
  const findSpot = (want: (w: { fresh: boolean; sea: boolean }) => boolean, range: number): { x: number; y: number } | null => {
    for (let ty = 2; ty < world.h - 2; ty++) {
      for (let tx = 2; tx < world.w - 2; tx++) {
        const x = tx + 0.5;
        const y = ty + 0.5;
        if (!spotFree(world, x, y) || insideAnyClaim(cores, x, y)) continue;
        let near = false;
        for (const b of cores) if (Math.hypot(b.x - x, b.y - y) < 10) near = true;
        if (near) continue;
        if (want(sv.waterNear(world, x, y, range))) return { x, y };
      }
    }
    return null;
  };
  const lake = findSpot((w) => w.fresh, DRINK_RANGE);
  const sea = findSpot((w) => w.sea && !w.fresh, DRINK_RANGE);
  const dry = findSpot((w) => !w.fresh && !w.sea, 3);
  assert(lake && dry, 'no lake / dry spot on the map');
  const place = (p: Player, at: { x: number; y: number }) => {
    game.rooms.takeOut(p);
    p.x = at.x;
    p.y = at.y;
  };
  const drink = (c: Client) => {
    c.p.lastDrinkAt = -1e9;
    game.handleMessage(c.s, { t: 'drink' });
  };
  const use = (c: Client, item: ItemId) => {
    const slot = c.p.inv.findIndex((s) => s?.item === item);
    assert(slot >= 0, `no ${item} in the bag`);
    game.handleMessage(c.s, { t: 'use', slot });
  };

  check(`${tag} thirst: full → empty in THIRST_EMPTY_SEC (× weather, × hot, × sick); 0 thirst costs hp`, () => {
    reset(A.p);
    place(A.p, dry);
    setNight(false);
    const max = SURVIVAL_MAX;
    vitals(60);
    const want = max * (1 - 60 / THIRST_EMPTY_SEC);
    assert(Math.abs(A.p.surv.thirst - want) < 0.02, `thirst after 60 s ${fmt(A.p.surv.thirst, 3)} want ${fmt(want, 3)}`);
    // Heat wave drains × 1.5.
    A.p.surv.thirst = max;
    game.weather.set('heat', false);
    A.p.surv.temp = BODY_NORMAL; // keep "hot" out of it for 10 s
    vitals(10);
    const heat = max - A.p.surv.thirst;
    assert(Math.abs(heat - (max / THIRST_EMPTY_SEC) * 10 * WEATHERS.heat.thirst) < 0.02, `heat drain ${fmt(heat, 3)}`);
    game.weather.set('clear', false);
    // At 0 thirst hp falls 1 % of max per second.
    A.p.surv.thirst = 0;
    const hp0 = A.p.hp;
    vitals(10);
    assert(A.p.hp < hp0 - A.p.eff.maxHp * 0.09 && A.p.surv.cond.includes('dehydrated'), `hp ${fmt(hp0)} → ${fmt(A.p.hp)}, cond ${A.p.surv.cond}`);
    return `−${fmt(max - want, 2)} in 60 s at max ${max}`;
  });

  check(`${tag} drink: lake fills thirst + stamina (sick roll); bottles fill with dirty water; sea refused`, () => {
    reset(A.p);
    place(A.p, lake);
    A.p.surv.thirst = 1;
    A.p.stamina = 0;
    sv.setSurvivalRandom(() => 0);
    drink(A);
    assert(A.p.surv.thirst === SURVIVAL_MAX && A.p.stamina === A.p.eff.maxStamina, `thirst ${A.p.surv.thirst} stamina ${A.p.stamina}`);
    assert(hasStatus(A.p.status, 'sick', world.simTime), 'lake water at rng 0 did not make sick');
    // Bottles: the whole held stack.
    reset(A.p);
    place(A.p, lake);
    addItem(A.p.inv, 'empty_bottle', 3);
    drink(A);
    assert(A.p.inv[0]?.item === 'water_dirty' && A.p.inv[0].qty === 3, `bottles ${JSON.stringify(A.p.inv[0])}`);
    let note = 'no sea-only spot on this map';
    if (sea) {
      reset(A.p);
      place(A.p, sea);
      A.p.surv.thirst = 1;
      const mark = A.msgs.length;
      drink(A);
      assert(A.p.surv.thirst === 1 && toasts(A, mark).some((t) => t.includes('Nước biển')), `sea: ${toasts(A, mark)}`);
      note = 'sea refused';
    }
    return note;
  });

  check(`${tag} use: water gives the bottle back; illness by rng; full thirst refused; cures; buffs`, () => {
    reset(A.p);
    const max = SURVIVAL_MAX;
    A.p.surv.thirst = 0;
    addItem(A.p.inv, 'water_dirty', 2);
    sv.setSurvivalRandom(() => 0.99);
    use(A, 'water_dirty');
    assert(Math.abs(A.p.surv.thirst - (ITEMS.water_dirty.thirst! / 100) * max) < 1e-6 && countItem(A.p.inv, 'empty_bottle') === 1, `thirst ${A.p.surv.thirst}, bottles ${countItem(A.p.inv, 'empty_bottle')}`);
    assert(!hasStatus(A.p.status, 'sick', world.simTime), 'sick at rng 0.99');
    sv.setSurvivalRandom(() => 0);
    use(A, 'water_dirty');
    assert(hasStatus(A.p.status, 'sick', world.simTime) && countItem(A.p.inv, 'empty_bottle') === 2, 'not sick at rng 0');
    // Thirst-only item at full hunger is usable; at full thirst refused.
    A.p.hunger = A.p.eff.maxHunger;
    A.p.surv.thirst = 0;
    addItem(A.p.inv, 'water', 2);
    use(A, 'water');
    assert(A.p.surv.thirst > 0, 'water at full hunger not drunk');
    A.p.surv.thirst = max;
    A.p.stamina = A.p.eff.maxStamina;
    const mark = A.msgs.length;
    use(A, 'water');
    assert(countItem(A.p.inv, 'water') === 1 && toasts(A, mark).some((t) => t.includes('không khát')), `full thirst: ${toasts(A, mark)}`);
    // Cures: herbal medicine at full hp removes sick.
    A.p.hp = A.p.eff.maxHp;
    addItem(A.p.inv, 'herbal_medicine', 1);
    use(A, 'herbal_medicine');
    assert(!hasStatus(A.p.status, 'sick', world.simTime) && countItem(A.p.inv, 'herbal_medicine') === 0, 'herbal medicine did not cure');
    // Buff: soup gives well_fed (at full everything still usable because of the buff).
    addItem(A.p.inv, 'vegetable_soup', 1);
    use(A, 'vegetable_soup');
    assert(hasStatus(A.p.status, 'well_fed', world.simTime), 'no well_fed');
    // Full bag: the drink still counts, the bottle is lost.
    reset(A.p);
    for (let i = 0; i < INV_SIZE; i++) A.p.inv[i] = { item: 'stone', qty: 1 };
    A.p.inv[0] = { item: 'water', qty: 2 };
    A.p.surv.thirst = 0;
    use(A, 'water');
    assert(A.p.surv.thirst > 0 && countItem(A.p.inv, 'empty_bottle') === 0 && countItem(A.p.inv, 'water') === 1, 'full bag drink');
  });

  check(`${tag} blueprints: starter known, item learns once (kept when known), recipe gate, returns, medical station`, () => {
    reset(A.p);
    A.p.surv.blueprints = [...STARTER_BLUEPRINTS];
    assert(STARTER_BLUEPRINTS.every((id) => sv.knowsBlueprint(A.p, id)), 'starter blueprints');
    atHouse(A.p);
    addItem(A.p.inv, 'herb', 6);
    addItem(A.p.inv, 'water_filtered', 2);
    let mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'craft', recipe: 'herbal_medicine' });
    assert(countItem(A.p.inv, 'herbal_medicine') === 0 && toasts(A, mark).some((t) => t.includes('bản thiết kế')), `gate: ${toasts(A, mark)}`);
    addItem(A.p.inv, blueprintItem('herbal_medicine'), 2);
    use(A, blueprintItem('herbal_medicine'));
    assert(sv.knowsBlueprint(A.p, 'herbal_medicine') && countItem(A.p.inv, blueprintItem('herbal_medicine')) === 1, 'learn');
    mark = A.msgs.length;
    use(A, blueprintItem('herbal_medicine'));
    assert(countItem(A.p.inv, blueprintItem('herbal_medicine')) === 1 && toasts(A, mark).some((t) => t.includes('đã biết')), `known: ${toasts(A, mark)}`);
    // Build mode: an own alchemy lab within STATION_RANGE; the water bottle comes back.
    const ft = [[-1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1], [-2, 0]].map(([dx, dy]) => ({ x: Math.floor(A.p.x) + dx, y: Math.floor(A.p.y) + dy })).find((t) => !world.buildingObjAt(t.x, t.y) && !world.nodeObjAt(t.x, t.y) && Math.hypot(t.x + 0.5 - A.p.x, t.y + 0.5 - A.p.y) <= 2.5);
    assert(ft, 'no tile for the lab');
    const fire = world.addBuilding('alchemy_lab', ft.x, ft.y, A.p.name);
    game.handleMessage(A.s, { t: 'craft', recipe: 'herbal_medicine' });
    world.removeBuilding(fire);
    assert(countItem(A.p.inv, 'herbal_medicine') === 1 && countItem(A.p.inv, 'empty_bottle') === 1 && countItem(A.p.inv, 'water_filtered') === 1, `craft: med ${countItem(A.p.inv, 'herbal_medicine')}, bottles ${countItem(A.p.inv, 'empty_bottle')}`);
    // Medicine needs the lab at level 2.
    sv.learnBlueprint(A.p, 'advanced_medicine');
    addItem(A.p.inv, 'antiseptic', 1);
    addItem(A.p.inv, 'herb', 4);
    addItem(A.p.inv, 'water_pure', 1);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'craft', recipe: 'medicine' });
    assert(countItem(A.p.inv, 'medicine') === 0 && toasts(A, mark).some((t) => t.includes('Phòng giả kim cấp 2')), `medical: ${toasts(A, mark)}`);
    const st = world.addBuilding('alchemy_lab', Math.floor(A.p.x) + 1, Math.floor(A.p.y), A.p.name, { lvl: 2 });
    game.handleMessage(A.s, { t: 'craft', recipe: 'medicine' });
    world.removeBuilding(st);
    assert(countItem(A.p.inv, 'medicine') === 1, 'medicine at a level-2 lab');
  });

  check(`${tag} sleep: at the bed inside, tent out of claims by day, refusals, wake on move / attack / monster / rested`, () => {
    reset(A.p);
    setNight(false);
    atBed(A.p);
    A.p.surv.rest = 50;
    game.handleMessage(A.s, { t: 'sleep' });
    assert(sleepKind(A.p) === 'bed', 'no bed sleep at the house');
    vitals(2);
    assert(A.p.surv.rest > 50 + 2 * (100 / SLEEP_FULL_SEC.BED) - 0.5, `rest ${fmt(A.p.surv.rest)}`);
    A.p.x += 0.6;
    vitals(0.25);
    assert(!A.p.surv.sleeping, 'moving did not wake');
    // Rested: refused by day; asleep until full then woken (story event).
    atBed(A.p);
    A.p.surv.rest = REST_MAX;
    let mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'sleep' });
    assert(!A.p.surv.sleeping && toasts(A, mark).some((t) => t.includes('chưa buồn ngủ')), 'rested sleep');
    A.p.surv.rest = 95;
    game.handleMessage(A.s, { t: 'sleep' });
    vitals(SLEEP_FULL_SEC.BED * 0.1);
    assert(!A.p.surv.sleeping && A.p.surv.rest >= REST_MAX - 0.1, `rested wake ${A.p.surv.rest}`);
    // Attacking (a hit message) wakes.
    A.p.surv.rest = 50;
    game.handleMessage(A.s, { t: 'sleep' });
    game.handleMessage(A.s, { t: 'hit', id: 'm999' });
    assert(!A.p.surv.sleeping, 'a hit did not wake');
    // Being hit wakes.
    game.handleMessage(A.s, { t: 'sleep' });
    world.simTime += 0.5;
    A.p.lastCombatSim = world.simTime;
    vitals(0.25);
    assert(!A.p.surv.sleeping, 'combat did not wake');
    // Tent: out of every claim, by day, tent in the bag.
    place(A.p, dry);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'sleep' });
    assert(!A.p.surv.sleeping && toasts(A, mark).some((t) => t.includes('Lều')), 'no tent: sleep');
    addItem(A.p.inv, 'tent', 1);
    use(A, 'tent');
    assert(sleepKind(A.p) === 'tent' && countItem(A.p.inv, 'tent') === 1, 'tent sleep (tent kept)');
    vitals(0.25);
    assert(A.p.surv.cond.includes('sheltered'), 'tent not sheltered');
    // A monster comes near: woken.
    game.mobs.add('zombie', A.p.x + 2, A.p.y, {});
    vitals(0.25);
    assert(!A.p.surv.sleeping, 'monster did not wake');
    game.monsters.clear();
    // Monster near: refused; deer do not count.
    game.mobs.add('deer', A.p.x + 2, A.p.y, {});
    use(A, 'tent');
    assert(sleepKind(A.p) === 'tent', 'a deer kept the player awake');
    game.monsters.clear();
    sv.wake(game, A.p);
    // Night: tent refused.
    setNight(true);
    mark = A.msgs.length;
    use(A, 'tent');
    assert(!A.p.surv.sleeping && toasts(A, mark).some((t) => t.includes('Ban đêm')), 'tent at night');
    setNight(false);
  });

  check(`${tag} night skip: everyone asleep at night (not a Blood Moon) = clock × SLEEP_TIME_MULT; TimeState.fastNight`, () => {
    for (const c of [A, B]) {
      reset(c.p);
      atHouse(c.p);
    }
    const day0 = world.day;
    world.day = 1;
    setNight(true);
    sv.startSleep(game, A.s, A.p, 'bed');
    assert(A.p.surv.sleeping, 'rested players may sleep in bed at night');
    assert(sv.clockMult(game) === 1, 'skip with one awake');
    sv.startSleep(game, B.s, B.p, 'bed');
    assert(sv.clockMult(game) === SLEEP_TIME_MULT && game.timeState().fastNight === true, 'no skip with all asleep');
    // Bed sleepers at night stay asleep while rested.
    vitals(1);
    assert(A.p.surv.sleeping && B.p.surv.sleeping, 'woken at night while rested');
    world.day = 3; // blood moon (every 3rd day)
    assert(sv.clockMult(game) === 1, 'skip on a Blood Moon');
    world.day = day0;
    sv.wake(game, A.p);
    sv.wake(game, B.p);
    setNight(false);
  });

  check(`${tag} weather: day 1 always clear; rolls by weights; TimeState carries it; rain flags`, () => {
    const d1 = new Set<string>();
    for (let i = 0; i < 50; i++) d1.add(pickWeather(weatherWeights(1), i / 50));
    assert(d1.size === 1 && d1.has('clear'), `day 1 ${[...d1]}`);
    const d9 = new Set<string>();
    for (let i = 0; i < 200; i++) d9.add(pickWeather(weatherWeights(9), i / 200));
    assert(d9.size === Object.keys(WEATHERS).length, `day 9 kinds ${[...d9]}`);
    const day0 = world.day;
    world.day = 1;
    game.weather.set('storm', false);
    game.weather.left = 0;
    setWeatherRandom(() => 0.999);
    game.weather.update(0.1);
    assert(game.weather.kind === 'clear', `day 1 roll ${game.weather.kind}`);
    world.day = day0;
    setWeatherRandom(null);
    game.weather.set('heavy_rain', false);
    const ts = game.timeState();
    assert(game.weather.isRaining() && game.weather.isHeavyRain() && ts.weather === 'heavy_rain' && typeof ts.env === 'number', 'flags');
    game.weather.set('fog', false);
    assert(!game.weather.isRaining() && !game.weather.isHeavyRain(), 'fog is dry');
    game.weather.set('clear', false);
    return [...d9].join(',');
  });

  check(`${tag} wetness, feels, body temperature: rain wets outdoors (not under a roof, less with a raincoat), cold drifts down to the floors`, () => {
    reset(A.p);
    setNight(false);
    place(A.p, dry);
    game.weather.set('rain', false);
    vitals(10);
    const wet = A.p.surv.wet;
    assert(Math.abs(wet - WEATHERS.rain.wetPerSec * 10) < 0.3, `wet ${fmt(wet)}`);
    A.p.surv.wet = 0;
    A.p.equip.cloak = { item: 'raincoat', qty: 1 };
    vitals(10);
    assert(Math.abs(A.p.surv.wet - WEATHERS.rain.wetPerSec * ITEMS.raincoat.rain! * 10) < 0.3, `raincoat wet ${fmt(A.p.surv.wet)}`);
    A.p.equip = {};
    // Under the roof (next to the house): no rain, drying.
    const b = world.coreOf(A.p.key)!;
    A.p.x = b.x + 0.5 + 1.2;
    A.p.y = b.y + 0.5;
    A.p.surv.wet = 50;
    vitals(4);
    assert(A.p.surv.wet < 50 && A.p.surv.cond.includes('sheltered'), `roof wet ${fmt(A.p.surv.wet)}`);
    // Feels: wetness lowers it.
    place(A.p, dry);
    game.weather.set('cold', false);
    A.p.surv.wet = 0;
    vitals(0.25);
    const dryFeels = A.p.surv.feels;
    A.p.surv.wet = 100;
    vitals(0.25);
    assert(A.p.surv.feels < dryFeels - 7, `feels ${fmt(dryFeels)} → ${fmt(A.p.surv.feels)}`);
    // Cold night: the body drifts down, freezing stops at the hp floor.
    setNight(true);
    A.p.surv.temp = BODY_FREEZING - 0.5;
    A.p.surv.wet = 100;
    A.p.hp = A.p.eff.maxHp;
    game.weather.set('storm', false);
    vitals(300, 1);
    assert(A.p.surv.temp < BODY_FREEZING && A.p.hp >= A.p.eff.maxHp * FREEZE_HP_FLOOR - 1e-6 && A.p.hp <= A.p.eff.maxHp * FREEZE_HP_FLOOR + 1, `temp ${fmt(A.p.surv.temp)} hp ${fmt(A.p.hp)} / ${A.p.eff.maxHp}`);
    assert(A.p.surv.cond.includes('freezing') && !A.p.dead, `cond ${A.p.surv.cond}`);
    // Back in a dungeon-free comfortable day the body drifts back to normal.
    setNight(false);
    game.weather.set('clear', false);
    A.p.surv.wet = 0;
    A.p.surv.temp = 36;
    vitals(60, 1);
    assert(Math.abs(A.p.surv.temp - BODY_NORMAL) < 1e-6, `temp back ${fmt(A.p.surv.temp, 2)}`);
    return `rain ${fmt(wet)} wet / 10 s, feels dry ${fmt(dryFeels)}`;
  });

  check(`${tag} illness floors: sick and infected never take hp below their floor; infected blocks regen; bleed may infect, antiseptic protects`, () => {
    reset(A.p);
    place(A.p, dry);
    setNight(false);
    applyStatus(game, { kind: 'player', p: A.p }, 'sick', 1000, 1, '');
    vitals(200, 1);
    assert(A.p.hp >= A.p.eff.maxHp * SICK_HP_FLOOR - 1e-6 && !A.p.dead, `sick hp ${fmt(A.p.hp)}`);
    A.p.status = [];
    A.p.surv.thirst = SURVIVAL_MAX;
    A.p.hunger = A.p.eff.maxHunger;
    A.p.hp = A.p.eff.maxHp * 0.5;
    applyStatus(game, { kind: 'player', p: A.p }, 'infected', 1000, 1, '');
    world.simTime += 10;
    vitals(300, 1);
    assert(A.p.hp >= A.p.eff.maxHp * INFECT_HP_FLOOR - 1e-6 && A.p.hp <= A.p.eff.maxHp * 0.5, `infected hp ${fmt(A.p.hp)} (no regen)`);
    A.p.status = [];
    sv.setSurvivalRandom(() => 0);
    applyStatus(game, { kind: 'player', p: A.p }, 'bleed', 3, 1, 'm1');
    assert(hasStatus(A.p.status, 'infected', world.simTime), 'bleed did not infect at rng 0');
    A.p.status = [];
    applyStatus(game, { kind: 'player', p: A.p }, 'clean', 300, 1, '');
    applyStatus(game, { kind: 'player', p: A.p }, 'bleed', 3, 1, 'm1');
    assert(!hasStatus(A.p.status, 'infected', world.simTime), 'clean did not protect');
    A.p.status = [];
    applyStatus(game, { kind: 'player', p: A.p }, 'bleed', 3, 1, A.p.key);
    assert(!hasStatus(A.p.status, 'infected', world.simTime), 'a non-monster bleed infected');
  });

  check(`${tag} fatigue: rest drains awake, exhausted hits × EXHAUSTED_DAMAGE`, () => {
    reset(A.p);
    place(A.p, dry);
    vitals(24);
    assert(Math.abs(A.p.surv.rest - (REST_MAX - 1)) < 0.05, `rest ${fmt(A.p.surv.rest, 3)}`);
    A.p.inv[0] = { item: 'eq_sword_t1', qty: 1 };
    const fresh = playerHit(game, A.p, 1, false).amount;
    A.p.surv.rest = REST_EXHAUSTED - 1;
    const tired = playerHit(game, A.p, 1, false).amount;
    assert(Math.abs(tired - Math.round(fresh * EXHAUSTED_DAMAGE)) <= 1, `hit ${fresh} → ${tired}`);
    vitals(0.25);
    assert(A.p.surv.cond.includes('exhausted'), 'cond exhausted');
    return `${fresh} → ${tired}`;
  });

  check(`${tag} freshness: per-stack timer, whole stack spoils at 0, older wins on merge, never-spoiling food untouched`, () => {
    const max = freshMax('raw_meat');
    assert(max === ITEMS.raw_meat.spoilMin! * SPOIL_TIME_MULT * 60, `freshMax ${max}`);
    // New stacks start full; aging takes sec × mult.
    const slots: Slot[] | (Slot | null)[] = [null, null, null, null];
    addItem(slots, 'raw_meat', 10);
    addItem(slots, 'dried_meat', 5);
    assert(slots[0]?.fresh === max && slots[1]?.fresh === undefined, `new ${JSON.stringify(slots)}`);
    ageStacks(slots, 100, 1);
    assert(Math.abs(slots[0]!.fresh! - (max - 100)) < 1e-6 && slots[1]?.qty === 5 && slots[1].fresh === undefined, `aged ${JSON.stringify(slots)}`);
    ageStacks(slots, 100, 0.3);
    assert(Math.abs(slots[0]!.fresh! - (max - 130)) < 1e-6, `×0.3 ${slots[0]!.fresh}`);
    // Merge: a fresh unit joins the old stack, the stack stays old; an old unit joins a fresh stack, the stack gets old.
    addItem(slots, 'raw_meat', 1);
    assert(slots[0]?.qty === 11 && Math.abs(slots[0].fresh! - (max - 130)) < 1e-6, `fresh into old ${JSON.stringify(slots[0])}`);
    const b: (Slot | null)[] = [{ item: 'raw_meat', qty: 50 }, null];
    addItem(b, 'raw_meat', 1, 30);
    assert(b[0]?.qty === 51 && b[0].fresh === 30, `old into fresh ${JSON.stringify(b[0])}`);
    assert(mergeFresh('raw_meat', 10, 500) === 10 && mergeFresh('dried_meat', 10, 500) === undefined, 'mergeFresh');
    // At 0 the whole stack spoils (same slot, same quantity).
    const n = ageStacks(b, 31, 1);
    assert(n === 51 && b[0]?.item === 'spoiled_food' && b[0].qty === 51 && b[0].fresh === undefined, `spoiled ${JSON.stringify(b[0])}`);
    // Swapping two bag stacks merges with the lower freshness.
    reset(A.p);
    A.p.inv[0] = { item: 'berries', qty: 5, fresh: 100 };
    A.p.inv[1] = { item: 'berries', qty: 5, fresh: 9000 };
    game.handleMessage(A.s, { t: 'swap', from: 1, to: 0 });
    assert(A.p.inv[0]?.qty === 10 && A.p.inv[0].fresh === 100 && !A.p.inv[1], `swap merge ${JSON.stringify(A.p.inv.slice(0, 2))}`);
    // The check runs on online bags.
    reset(A.p);
    addItem(A.p.inv, 'fish_raw', 3);
    sv.runSpoilCheck(game, freshMax('fish_raw') + 1);
    assert(countItem(A.p.inv, 'spoiled_food') === 3 && countItem(A.p.inv, 'fish_raw') === 0, 'bag spoil');
    // Trades carry the giver's lowest freshness.
    const ga: (Slot | null)[] = [{ item: 'cooked_meat', qty: 4, fresh: 77 }, { item: 'cooked_meat', qty: 2, fresh: 900 }, null];
    const gb: (Slot | null)[] = [{ item: 'wood', qty: 5 }, null, null];
    const tr = applyTrade(ga, [{ item: 'cooked_meat', qty: 3 }], gb, [{ item: 'wood', qty: 5 }]);
    assert(tr.ok && tr.b.some((x) => x?.item === 'cooked_meat' && x.qty === 3 && x.fresh === 77), `trade ${JSON.stringify(tr)}`);
    return `raw meat lasts ${Math.round(max / 60)} min`;
  });

  check(`${tag} fishing: rod near a lake, bite after a while, catch goes to the bag; moving cancels; no rod refused`, () => {
    reset(A.p);
    place(A.p, dry);
    let mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'fish' });
    assert(!A.p.surv.fishing && toasts(A, mark).some((t) => t.includes('Cần câu')), 'no rod');
    A.p.inv[0] = { item: 'fishing_rod', qty: 1 };
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'fish' });
    assert(!A.p.surv.fishing, 'fishing away from water');
    // Lakes are within DRINK_RANGE of `lake`; FISH_RANGE (2) is larger.
    place(A.p, lake);
    sv.setSurvivalRandom(() => 0);
    game.handleMessage(A.s, { t: 'fish' });
    assert(A.p.surv.fishing, 'not fishing at the lake');
    vitals(FISH_MAX_SEC + 0.5);
    // (a spoilage check at rng 0 may have spoiled the fish already)
    assert(!A.p.surv.fishing && countItem(A.p.inv, 'fish_raw') + countItem(A.p.inv, 'spoiled_food') === 1, `catch: fish ${countItem(A.p.inv, 'fish_raw')} ${toasts(A, mark).join(" | ")} dead ${A.p.dead}`);
    game.handleMessage(A.s, { t: 'fish' });
    A.p.x += 0.5;
    vitals(0.25);
    assert(!A.p.surv.fishing, 'moving did not cancel');
    A.p.x -= 0.5;
    game.handleMessage(A.s, { t: 'fish' });
    game.handleMessage(A.s, { t: 'select', slot: 1 });
    assert(!A.p.surv.fishing, 'select did not cancel');
  });

  check(`${tag} story: place / sleep / harvest checks, item and blueprint rewards, journal pages; survival kit`, () => {
    reset(A.p);
    const idx = (id: string) => STORY.findIndex((g) => g.id === id);
    // place: a campfire owned by A completes "campfire".
    A.p.goal = idx('campfire');
    game.story.check(A.p);
    assert(A.p.goal === idx('campfire'), 'campfire without a campfire');
    const b = world.coreOf(A.p.key)!;
    const fire = world.addBuilding('campfire', b.x + 1, b.y + 1, A.p.name);
    game.story.check(A.p);
    assert(A.p.goal === idx('charcoal'), `after campfire: ${STORY[A.p.goal]?.id}`);
    assert(A.p.surv.journal.includes('campfire'), 'journal of the campfire goal');
    world.removeBuilding(fire);
    // cleanwater: item and blueprint rewards; filter journal.
    A.p.goal = idx('cleanwater');
    A.p.surv.blueprints = [...STARTER_BLUEPRINTS];
    addItem(A.p.inv, 'water_filtered', 2);
    game.story.check(A.p);
    assert(A.p.goal === idx('cleanwater') + 1 && sv.knowsBlueprint(A.p, 'farm_plot') && countItem(A.p.inv, 'carrot_seed') === 3, `cleanwater reward: seeds ${countItem(A.p.inv, 'carrot_seed')}`);
    // sleep event.
    A.p.goal = idx('sleep');
    atBed(A.p);
    A.p.surv.rest = 50;
    game.handleMessage(A.s, { t: 'sleep' });
    vitals(6);
    game.handleMessage(A.s, { t: 'wake' });
    assert(A.p.goal === idx('sleep') + 1 && sv.knowsBlueprint(A.p, 'warm_cloak'), `sleep goal: ${STORY[A.p.goal]?.id}`);
    // harvest event.
    A.p.goal = idx('harvest');
    game.story.onHarvest(A.p);
    assert(A.p.goal === idx('harvest') + 1 && sv.knowsBlueprint(A.p, 'herbal_medicine'), `harvest goal: ${STORY[A.p.goal]?.id}`);
    A.p.goal = 0;
    // The survival kit came with the first entry (new characters), with the intro page.
    assert(B.p.surv.kit2 && B.p.surv.journal.includes('intro'), 'kit / intro');
    const kitMark = B.msgs.length;
    assert(sv.giveSurvivalKit(game, B.p) === 'had' && B.msgs.length === kitMark, 'kit twice');
    const banner = [...B.msgs.filter((m): m is Extract<S2C, { t: 'banner' }> => m.t === 'banner').map((m) => m.sub), ...B.s.bannerQ.map((q) => q.sub)];
    assert(banner.includes(JOURNAL_INTRO), 'intro banner');
  });

  check(`${tag} saves: survival state round-trips; old saves get defaults; PlayerState / SelfState fields`, () => {
    reset(A.p);
    A.p.surv.thirst = 3.5;
    A.p.surv.rest = 42;
    A.p.surv.temp = 35.2;
    A.p.surv.wet = 12;
    sv.learnBlueprint(A.p, 'tent');
    const save = JSON.parse(JSON.stringify(playerToSave(A.p)));
    const back = playerFromSave('alice', save, world);
    assert(back.surv.thirst === 3.5 && back.surv.rest === 42 && back.surv.temp === 35.2 && back.surv.wet === 12 && back.surv.blueprints.includes('tent'), `back ${JSON.stringify(back.surv)}`);
    assert(back.surv.kit2 === A.p.surv.kit2, 'kit2 lost');
    delete save.surv;
    const old = playerFromSave('alice', save, world);
    assert(old.surv.thirst === SURVIVAL_MAX && old.surv.rest === REST_MAX && old.surv.temp === BODY_NORMAL && old.surv.wet === 0 && !old.surv.kit2, 'old save defaults');
    assert(STARTER_BLUEPRINTS.every((id) => old.surv.blueprints.includes(id)) && old.surv.blueprints.length === STARTER_BLUEPRINTS.length, 'old blueprints');
    save.surv = { blueprints: ['nope', 'well'], journal: ['intro', 'xx'] };
    const odd = playerFromSave('alice', save, world);
    assert(odd.surv.blueprints.includes('well') && !odd.surv.blueprints.includes('nope' as never) && odd.surv.journal.join() === 'intro', 'sanitize');
    // Worn cloak: saved, shown to others.
    A.p.equip.cloak = { item: 'warm_cloak', qty: 1 };
    const withCloak = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(A.p))), world);
    assert(withCloak.equip.cloak?.item === 'warm_cloak', 'cloak not saved');
    const me = game.selfStateFor(A.p);
    assert(typeof me.thirst === 'number' && me.maxThirst === SURVIVAL_MAX && Array.isArray(me.cond) && Array.isArray(me.blueprints) && Array.isArray(me.journal), 'SelfState');
    assert(Object.keys(BLUEPRINTS).length > 0, '');
    A.p.equip = {};
  });

  check(`${tag} no server errors logged`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.join('\n'));
  });
}

const seeds = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const t0 = Date.now();
for (const seed of seeds.length ? seeds : [2024, 7]) testSeed(seed);
out(`\n${passed} passed, ${failed} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (failures.length) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
