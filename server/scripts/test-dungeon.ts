/**
 * Dungeons (hầm ngục, shared/dungeon.ts, server/src/dungeons.ts + dungeonmap.ts) and gear (trang bị, shared/gear.ts,
 * server/src/gear.ts), added 2026-12-17. No network, no ports: floor maps are checked over many seeds, then the
 * real server modules run headless inside a Game with fake sockets (like test-rules.ts), time stepped by hand.
 *
 *   npx tsx scripts/test-dungeon.ts            (from server/; or: npm run test-dungeon -w server)
 *   npx tsx scripts/test-dungeon.ts 7 99       (only these world seeds)
 *   VERBOSE=1 npx tsx scripts/test-dungeon.ts  (also print the server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  DUNGEON_BOSS_SLAM,
  FIST,
  monsterHitOnPlayer,
  playerHitDamage,
  DUNGEON_BOSS,
  DUNGEON_FINAL_BOSS,
  DUNGEON_POWER,
  DUNGEON_FLOORS,
  DUNGEON_GATE_SEC,
  DUNGEON_MAP_SIZE,
  GEAR_SET_BONUS,
  INV_SIZE,
  ITEMS,
  MONSTERS,
  PLAYER_RADIUS,
  Terrain,
  addItem,
  countItem,
  dungeonBossReward,
  dungeonKillBonus,
  dungeonScale,
  emptyInventory,
  floorMonsterCount,
  gearAtkMult,
  gearDefMult,
  gearStats,
  insideFence,
  isNight,
  itemUpgradeCost,
  nestPower,
  xpToNext,
  type DungeonView,
  type GearPart,
  type ItemId,
  type Landmark,
  type MonsterKind,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

// ---------------------------------------------------------------- Environment (before server modules load)

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-dungeon-'));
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
const { damageMonster, damagePlayer, setCritRandom } = await import('../src/combat');
// No random crits: exact damage numbers (crits have their own tests in test-rules.ts).
setCritRandom(() => 1);
// No elite / champion rolls (exact floor numbers); test-monsters.ts covers tiers.
(await import('../src/monsterai')).setTierRandom(() => 1);
const { findFreeSpot, playerFromSave, playerToSave, publicState } = await import('../src/players');
const { generateMap, mulberry32: worldRng } = await import('../src/mapgen');
const { houseLike } = await import('../src/houses');
const { BIG_RADIUS, SPOT_MIN_EXIT_DIST, SPOT_RADIUS, bfsSteps, circleReach, DungeonFloorMap, generateFloor, mulberry32 } = await import('../src/dungeonmap');
const { AGGRO_MAX, BOSS_LEASH_STEPS, randomGear } = await import('../src/dungeons');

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
const json = (v: unknown) => JSON.stringify(v);

// ---------------------------------------------------------------- Floor maps (pure)

function testMaps(): void {
  const SEEDS = 30;
  check(`maps: ${SEEDS} dungeons × ${DUNGEON_FLOORS} floors: walls all round, one connected floor, exit / boss / stairs / ${'spots'} placed and reachable, deterministic`, () => {
    const t0 = performance.now();
    let floors = 0;
    let minBossSteps = Infinity;
    let rooms = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      for (let f = 1; f <= DUNGEON_FLOORS; f++) {
        const tag = `seed ${seed} floor ${f}`;
        const L = generateFloor(mulberry32((seed * 7919 + f) >>> 0), f);
        floors++;
        rooms += L.rooms.length;
        const { w, h, terrain } = L;
        assert(w === DUNGEON_MAP_SIZE && h === DUNGEON_MAP_SIZE && terrain.length === w * h, `${tag}: size ${w}×${h}`);
        let floorTiles = 0;
        for (let i = 0; i < terrain.length; i++) {
          const t = terrain[i];
          assert(t === Terrain.DungeonFloor || t === Terrain.DungeonWall, `${tag}: terrain ${t}`);
          if (t === Terrain.DungeonFloor) floorTiles++;
          const x = i % w;
          const y = (i - x) / w;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) assert(t === Terrain.DungeonWall, `${tag}: border ${x},${y} open`);
        }
        const map = new DungeonFloorMap(w, h, terrain);
        const steps = bfsSteps(w, h, terrain, L.exit.x, L.exit.y);
        let reached = 0;
        for (let i = 0; i < steps.length; i++) if (steps[i] >= 0) reached++;
        assert(reached === floorTiles, `${tag}: ${floorTiles - reached} floor tiles cut off`);
        const r0 = L.rooms[0];
        assert(L.exit.x >= r0.x && L.exit.x < r0.x + r0.w && L.exit.y >= r0.y && L.exit.y < r0.y + r0.h, `${tag}: exit not in room 0`);
        const bossSteps = steps[L.boss.y * w + L.boss.x];
        assert(bossSteps >= 16, `${tag}: boss ${bossSteps} steps from the exit`);
        minBossSteps = Math.min(minBossSteps, bossSteps);
        assert(circleReach(map, { x: L.boss.x + 0.5, y: L.boss.y + 0.5 }, BIG_RADIUS)(L.exit.x, L.exit.y), `${tag}: the boss cannot walk to the exit`);
        const reach = circleReach(map, { x: L.exit.x + 0.5, y: L.exit.y + 0.5 }, SPOT_RADIUS);
        assert(L.spots.length === floorMonsterCount(f), `${tag}: ${L.spots.length} spots`);
        const seen = new Set<number>();
        for (const s of L.spots) {
          const k = s.y * w + s.x;
          assert(!seen.has(k), `${tag}: spot ${s.x},${s.y} twice`);
          seen.add(k);
          assert(map.isFloor(s.x, s.y) && steps[k] >= SPOT_MIN_EXIT_DIST, `${tag}: spot ${s.x},${s.y} (${steps[k]} steps)`);
          assert(reach(s.x, s.y), `${tag}: spot ${s.x},${s.y} unreachable`);
        }
        if (f < DUNGEON_FLOORS) {
          const st = L.stairs;
          assert(st && map.isFloor(st.x, st.y) && Math.hypot(st.x - L.boss.x, st.y - L.boss.y) <= 2 && reach(st.x, st.y), `${tag}: stairs ${json(st)}`);
        } else assert(!L.stairs, `${tag}: stairs on the last floor`);
        if (seed <= 3) {
          const again = generateFloor(mulberry32((seed * 7919 + f) >>> 0), f);
          assert(Buffer.from(again.terrain).equals(Buffer.from(terrain)) && json(again.spots) === json(L.spots), `${tag}: not deterministic`);
        }
      }
    }
    const ms = performance.now() - t0;
    return `${floors} floors, ${fmt(rooms / floors)} rooms avg, boss ≥ ${minBossSteps} steps, ${fmt(ms / floors, 2)} ms/floor`;
  });

  check('tables: dungeonScale / kill bonus / boss reward grow with floor and rank; last floor: tier 3 gear for sure, ×2 coins, 2 shards', () => {
    const s1 = dungeonScale(1, 1, 0);
    const K = DUNGEON_POWER;
    assert(s1.hp === K && s1.damage === K, json(s1));
    const s10 = dungeonScale(10, 1, 0);
    assert(Math.abs(s10.hp - 3.25 * K) < 1e-9 && Math.abs(s10.damage - 2.08 * K) < 1e-9, json(s10));
    assert(Math.abs(dungeonScale(1, 1, 2).hp - nestPower(2) * K) < 1e-9, 'rank power');
    const r1 = dungeonBossReward(1, 0);
    const r5 = dungeonBossReward(5, 0);
    const r10 = dungeonBossReward(10, 1);
    assert(r1.gearTier === 1 && r1.shards === 0 && r1.gearChance < 1, json(r1));
    assert(r5.gearTier === 2 && r5.shards === 1, json(r5));
    assert(r10.gearTier === 3 && r10.gearChance === 1 && r10.shards === 2 && r10.coins === Math.round(120 * nestPower(1) * 2), json(r10));
    const k1 = dungeonKillBonus(1);
    const k10 = dungeonKillBonus(10);
    assert(k1.xpMult === 1 && k10.xpMult > k1.xpMult && k10.coins > k1.coins && k10.crystalChance <= 0.6, `${json(k1)} ${json(k10)}`);
    for (const tier of [1, 2, 3] as const) {
      const rng = mulberry32(tier);
      const got = new Set<ItemId>();
      for (let i = 0; i < 200; i++) got.add(randomGear(tier, rng));
      assert(got.size === 4 && [...got].every((id) => ITEMS[id].gear?.tier === tier), `tier ${tier}: ${[...got].join(', ')}`);
    }
    return `floor 10 ×${s10.hp} hp ×${s10.damage} dmg; boss 10: ${r10.coins} 🪙 ${r10.crystals} 🔷 ${r10.xp} XP`;
  });
}

// ---------------------------------------------------------------- Headless game helpers

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}

type Msg<K extends S2C['t']> = Extract<S2C, { t: K }>;

function fakeSocket(sink: S2C[]): WebSocket {
  return { readyState: 1, send: (data: string) => sink.push(JSON.parse(data) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
}

function account(username: string, isAdmin = false): Account {
  return { username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() };
}

function setNight(game: Game, night: boolean): void {
  const df = game.dayFraction;
  game.world.t = night ? (df + 1) / 2 : df / 2;
  assert(isNight(game.world.t, df) === night, 'setNight');
}

/** Steps open-world time and the dungeons by `sec` seconds. */
function sim(game: Game, sec: number, dt = 0.05, each?: () => boolean | void): void {
  for (let t = 0; t < sec - 1e-9; t += dt) {
    game.world.simTime += dt;
    game.dungeons.update(dt);
    game.projectiles.update(); // skeleton / necromancer bolts (RPG overhaul)
    if (each?.()) return;
  }
}

function msgsOf<K extends S2C['t']>(c: Client, t: K, from = 0): Msg<K>[] {
  return c.msgs.slice(from).filter((m): m is Msg<K> => m.t === t);
}

function toasts(c: Client, from = 0): string[] {
  return msgsOf(c, 'toast', from).map((m) => m.text);
}

function banners(c: Client, from = 0): string[] {
  return [...msgsOf(c, 'banner', from).map((m) => m.text), ...c.s.bannerQ.map((b) => b.text)];
}

function lastWelcome(c: Client, from = 0): Msg<'welcome'> | undefined {
  return msgsOf(c, 'welcome', from).at(-1);
}

function lastView(c: Client, from = 0): DungeonView | undefined {
  return msgsOf(c, 'dungeon', from).at(-1)?.d;
}

/** p.dungeon, read fresh (TS keeps narrowing it to undefined after an assert). */
function dg(p: Player): Player['dungeon'] {
  return p.dungeon;
}

function totalXp(p: Player): number {
  let xp = p.xp;
  for (let l = 1; l < p.level; l++) xp += xpToNext(l);
  return xp;
}

function heal(p: Player, hp = 1e6): void {
  p.dead = false;
  p.hp = hp;
}

/** Internal state of the dungeon system (tests only). */
interface DungeonInternals {
  dungeons: Map<string, { id: string; x: number; y: number; seed: number; open: boolean; until: number; reached: number; inside: Set<string>; floors: Map<number, FloorInternals> }>;
  zones: Map<string, FloorInternals>;
}
interface FloorInternals {
  n: number;
  zone: string;
  layout: { exit: { x: number; y: number }; stairs?: { x: number; y: number }; boss: { x: number; y: number } };
  map: InstanceType<typeof DungeonFloorMap>;
  monsters: Map<string, Monster>;
  total: number;
  bossId: string | null;
  cleared: boolean;
  nextCharge: number;
  summoned: number;
  damage: Map<string, number>;
}
const internals = (game: Game) => game.dungeons as unknown as DungeonInternals;

function floorOf(game: Game, p: Player): FloorInternals {
  assert(p.dungeon, `${p.name} is not in a dungeon`);
  const f = internals(game).zones.get(`${p.dungeon.id}:${p.dungeon.floor}`);
  assert(f, `no floor ${p.dungeon.id}:${p.dungeon.floor}`);
  return f;
}

function sendSnapshots(game: Game): void {
  (game as unknown as { sendSnapshots(): void }).sendSnapshots();
}

/** Puts the player at the centre of a tile of the gate and sends dungeonEnter. */
function enter(game: Game, c: Client, id: string, floor?: number): number {
  const d = internals(game).dungeons.get(id);
  assert(d, `no dungeon ${id}`);
  if (!c.p.dungeon) {
    c.p.x = d.x + 0.5;
    c.p.y = d.y + 0.5;
  }
  const mark = c.msgs.length;
  game.handleMessage(c.s, { t: 'dungeonEnter', id, ...(floor !== undefined ? { floor } : {}) });
  return mark;
}

// ---------------------------------------------------------------- Game tests

function testGame(seed: number): void {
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
  const connect = (name: string, admin = false): Client => {
    const msgs: S2C[] = [];
    const s = game.connect(fakeSocket(msgs), account(name, admin));
    return { s, msgs, p: s.player ?? (undefined as unknown as Player) };
  };
  const A = connect('alice');
  const B = connect('bob');
  const C = connect('carol');
  game.openWorld('test-dungeon');
  for (const c of [A, B, C]) c.p = c.s.player!;
  // RPG overhaul: a character without a class cannot hit (it picks one first).
  for (const c of [A, B, C]) game.handleMessage(c.s, { t: 'classPick', cls: 'warrior', look: { body: 'm', skin: 0, hair: 0, hairColor: 0 } });
  setNight(game, false);
  world.day = 3;
  game.nests.update = () => {};

  // ---- Gate from a destroyed nest
  let gateId = '';
  let gate!: Landmark;
  check(`${tag} gate: killing a Chúa ổ opens a dungeon gate on the nest (landmark to the open world, banner + chat say where)`, () => {
    const nest = game.nests.list().find((n) => !n.destroyed);
    assert(nest, 'no nest');
    const spot = findFreeSpot(world, nest.x + 0.5, nest.y + 0.5, 6, MONSTERS.nest_lord.radius ?? 0.35, true);
    assert(spot, 'no spot for the lord');
    const lord = game.mobs.add('nest_lord', spot.x, spot.y, { nestId: nest.id, noBurn: true, power: nestPower(nest.tier) });
    nest.lordId = lord.id;
    nest.left = 0;
    const tier = nest.tier;
    const mark = B.msgs.length;
    damageMonster(game, lord, lord.maxHp * 2, { player: A.p, session: A.s });
    assert(nest.destroyed, 'nest not destroyed');
    const lm = msgsOf(B, 'landmark', mark).map((m) => m.lm).find((l) => l.kind === 'dungeon');
    assert(lm, 'B got no dungeon landmark');
    assert(lm.x === nest.x && lm.y === nest.y && lm.active && lm.sec === DUNGEON_GATE_SEC && lm.rank === tier && lm.reached === 0 && lm.inside === 0, json(lm));
    const sub = msgsOf(B, 'banner', mark).find((b) => b.text === '🔥 Ổ quái đã bị tiêu diệt!')?.sub ?? B.s.bannerQ.find((b) => b.text === '🔥 Ổ quái đã bị tiêu diệt!')?.sub;
    assert(sub?.includes(`⛓ Cổng hầm ngục đã mở tại (${nest.x}, ${nest.y}) trong 20 phút`), `banner sub: ${sub}`);
    assert(msgsOf(B, 'chat', mark).some((m) => m.text.includes('Cổng hầm ngục đã mở')), 'no chat line');
    assert(game.dungeons.landmarks().some((l) => l.id === lm.id), 'landmarks() misses the gate');
    gateId = lm.id;
    gate = lm;
    return `${lm.id} at ${lm.x},${lm.y}, rank ${lm.rank}`;
  });

  // ---- Entering
  check(`${tag} enter: too far is refused; at the gate → floor 1 welcome (48×48, nothing of the open world), banner; an open trade is cancelled`, () => {
    // An open trade between A and B first.
    A.p.x = world.spawn.x;
    A.p.y = world.spawn.y;
    let mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'dungeonEnter', id: gateId });
    assert(toasts(A, mark).some((t) => /Hãy lại gần cổng hầm ngục hơn/.test(t)) && !A.p.dungeon, `far: ${toasts(A, mark)}`);
    game.handleMessage(A.s, { t: 'tradeInvite', name: 'bob' });
    const inv = msgsOf(B, 'tradeInvite').at(-1);
    assert(inv, 'no trade invite');
    game.handleMessage(B.s, { t: 'tradeAccept', id: inv.id });
    assert(msgsOf(A, 'trade').at(-1)?.trade, 'trade did not open');
    const markB = B.msgs.length;
    mark = enter(game, A, gateId, 2);
    assert(toasts(A, mark).some((t) => /Chỉ vào được tầng 1/.test(t)) && !A.p.dungeon, `floor 2: ${toasts(A, mark)}`);
    const backX = A.p.x;
    const backY = A.p.y;
    mark = enter(game, A, gateId);
    const wel = lastWelcome(A, mark);
    assert(wel && wel.dungeon, 'no dungeon welcome');
    const v = wel.dungeon;
    assert(wel.w === DUNGEON_MAP_SIZE && wel.h === DUNGEON_MAP_SIZE && wel.terrain.length === wel.w * wel.h, `size ${wel.w}×${wel.h}`);
    assert(!wel.nodes.length && !wel.buildings.length && !wel.landmarks.length, 'open-world things in the floor welcome');
    assert(v.id === gateId && v.floor === 1 && !v.cleared && v.total === floorMonsterCount(1) + 1 && v.left === v.total && v.reached === 1 && v.inside === 1, json(v));
    assert(Math.hypot(wel.x - (v.exit.x + 0.5), wel.y - (v.exit.y + 0.5)) < 1.5, `arrived at ${wel.x},${wel.y}, exit ${json(v.exit)}`);
    const ad = dg(A.p);
    assert(ad?.id === gateId && ad.floor === 1 && ad.backX === backX && ad.backY === backY, json(ad));
    assert(banners(A, mark).includes(`⛓ HẦM NGỤC · TẦNG 1/${DUNGEON_FLOORS}`), `banners ${banners(A, mark)}`);
    assert(toasts(A, mark).includes('Giao dịch đã bị hủy vì bạn chuyển bản đồ'), `A toasts ${toasts(A, mark)}`);
    assert(toasts(B, markB).some((t) => /đã chuyển bản đồ \(hầm ngục\), giao dịch bị hủy/.test(t)), `B toasts ${toasts(B, markB)}`);
    assert(!game.trades.trading(A.p.key) && msgsOf(A, 'trade', mark).at(-1)?.trade === null, 'trade still open');
    const lm = msgsOf(B, 'landmark', markB).map((m) => m.lm).filter((l) => l.id === gateId).at(-1);
    assert(lm && lm.inside === 1 && lm.reached === 1, `B landmark ${json(lm)}`);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'dungeonEnter', id: gateId });
    assert(toasts(A, mark).includes('Bạn đang ở trong hầm ngục'), 'entered twice');
    return `${v.total} monsters, exit ${v.exit.x},${v.exit.y}, stairs ${json(v.stairs)}`;
  });

  check(`${tag} isolation: snapshots, fx and presence are per map; open-world monsters never touch a dungeon player`, () => {
    const f = floorOf(game, A.p);
    heal(A.p);
    // B stands in the open world at the very same coordinates.
    B.p.x = A.p.x;
    B.p.y = A.p.y;
    // Floor monsters spawn away from the exit, maybe out of view: bring one next to A for the snapshot.
    const near = [...f.monsters.values()].find((m) => m.id !== f.bossId)!;
    const was = { x: near.x, y: near.y };
    near.x = A.p.x + 1;
    near.y = A.p.y;
    const ma = A.msgs.length;
    const mb = B.msgs.length;
    sendSnapshots(game);
    near.x = was.x;
    near.y = was.y;
    const sa = msgsOf(A, 'snap', ma).at(-1)!;
    const sb = msgsOf(B, 'snap', mb).at(-1)!;
    assert(sa.players.length === 1 && sa.players[0].id === A.p.id, `A sees ${sa.players.map((p) => p.name)}`);
    assert(sa.monsters.length > 0 && sa.monsters.every((m) => f.monsters.has(m.id)), `A sees ${sa.monsters.map((m) => m.id)}`);
    assert(!sa.treasures, 'treasures in a dungeon snap');
    assert(!sb.players.some((p) => p.id === A.p.id), 'B sees A');
    assert(!sb.monsters.some((m) => f.monsters.has(m.id)), 'B sees dungeon monsters');
    damagePlayer(game, A.p, 1, { fromMonster: true });
    assert(msgsOf(A, 'fx', ma).some((m) => m.kind === 'dmg') && !msgsOf(B, 'fx', mb).some((m) => m.kind === 'dmg'), 'dmg fx leaked to B');
    assert(!game.present(A.p.key) && game.present(B.p.key), 'present()');
    assert(!game.worldPlayers().includes(A.p) && game.allPlayers().includes(A.p), 'worldPlayers / allPlayers');
    // An open-world zombie right on A's coordinates, at night: it goes for B (open world) or nobody, never A.
    setNight(game, true);
    assert(!game.fogged(A.p), 'fog in a dungeon');
    B.p.x = world.spawn.x;
    B.p.y = world.spawn.y;
    const z = game.mobs.add('zombie', A.p.x, A.p.y, { noBurn: true });
    const hp0 = A.p.hp;
    for (let i = 0; i < 60; i++) {
      game.world.simTime += 0.05;
      game.mobs.update(0.05);
    }
    game.monsters.delete(z.id);
    game.monsters.clear();
    setNight(game, false);
    assert(A.p.hp === hp0, `an open-world zombie hit A (${hp0} → ${A.p.hp})`);
    // The player list shows the floor instead of a distance.
    const mp = B.msgs.length;
    game.handleMessage(B.s, { t: 'players' });
    const list = msgsOf(B, 'players', mp).at(-1)?.list ?? [];
    const ea = list.find((e) => e.name.toLowerCase() === A.p.key);
    assert(ea && ea.dungeon === 1 && ea.dist === undefined, `list entry ${json(ea)}`);
    return `${sa.monsters.length} monsters in A's snap`;
  });

  check(`${tag} inside: house actions, drinking, stations and gathering are refused; crafting without a station works`, () => {
    let mark = A.msgs.length;
    for (const t of ['coreRepair', 'coreUpgrade', 'drink', 'treasureOpen', 'gearUpgrade']) game.handleMessage(A.s, { t, part: 'armor', id: 'x' });
    const refused = toasts(A, mark).filter((t) => t === 'Không làm được trong hầm ngục').length;
    assert(refused === 5, `refused ${refused}/5: ${toasts(A, mark)}`);
    A.p.inv = emptyInventory(INV_SIZE);
    addItem(A.p.inv, 'wood', 50);
    addItem(A.p.inv, 'stone', 50);
    addItem(A.p.inv, 'fiber', 50);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'craft', recipe: 'stone_sword' });
    assert(toasts(A, mark).some((t) => /^Không có .+ trong hầm ngục$/.test(t)) && !countItem(A.p.inv, 'stone_sword'), `sword: ${toasts(A, mark)}`);
    game.handleMessage(A.s, { t: 'craft', recipe: 'arrow' });
    assert(countItem(A.p.inv, 'arrow') >= 10, `arrows ${countItem(A.p.inv, 'arrow')}`);
    const node = [...world.nodes.values()][0];
    const hp = node.hp;
    A.p.lastHitAt = -1e9;
    game.handleMessage(A.s, { t: 'hit', id: node.id });
    assert(node.hp === hp, 'gathered an open-world node from a dungeon');
  });

  // ---- Fighting
  check(`${tag} kills: a floor monster pays its drops, XP × floor bonus, coins; S2C dungeon counts it`, () => {
    const f = floorOf(game, A.p);
    const m = [...f.monsters.values()].find((x) => x.id !== f.bossId)!;
    const xp0 = totalXp(A.p);
    const coins0 = countItem(A.p.inv, 'coin');
    const mark = A.msgs.length;
    damageMonster(game, m, 1e6, { player: A.p, session: A.s });
    assert(!f.monsters.has(m.id), 'still on the floor');
    const xp = Math.round(MONSTERS[m.kind].xp * dungeonKillBonus(1).xpMult);
    assert(totalXp(A.p) - xp0 === xp, `xp +${totalXp(A.p) - xp0}, want +${xp}`);
    assert(countItem(A.p.inv, 'coin') - coins0 >= dungeonKillBonus(1).coins, `coins +${countItem(A.p.inv, 'coin') - coins0}`);
    const v = lastView(A, mark);
    assert(v && v.left === v.total - 1, `view ${json(v)}`);
    assert(msgsOf(A, 'fx', mark).some((x) => x.kind === 'text' && !!x.text?.includes(`+${xp} XP`)), 'no reward text');
    return `${m.kind}: +${xp} XP`;
  });

  check(`${tag} gear in combat: worn công multiplies hit damage, worn thủ divides damage taken`, () => {
    const f = floorOf(game, A.p);
    heal(A.p);
    A.p.inv = emptyInventory(INV_SIZE);
    A.p.equip = {};
    for (const id of ['royal_scepter', 'royal_armor', 'royal_gloves', 'royal_boots'] as ItemId[]) addItem(A.p.inv, id, 1);
    // A dummy monster next to A, far from the others' minds (the floor does not tick here).
    const mk = () => {
      const m = game.mobs.create('skeleton', A.p.x + 1, A.p.y, 100, 1);
      m.zone = f.zone;
      f.monsters.set(m.id, m);
      return m;
    };
    const hitOnce = (m: Monster) => {
      A.p.lastHitAt = -1e9;
      A.p.stamina = A.p.eff.maxStamina;
      A.p.sel = 6; // an empty slot: bare hands
      const hp = m.hp;
      game.handleMessage(A.s, { t: 'hit', id: m.id });
      return hp - m.hp;
    };
    const m = mk();
    const bare = hitOnce(m);
    assert(bare > 0, 'no damage');
    const def0 = A.p.power.def; // class / attribute defense before the gear (RPG overhaul)
    const taken0 = (() => {
      heal(A.p, 1000);
      damagePlayer(game, A.p, 2, { fromMonster: true }); // small: under the per-hit cap (COMBAT.hitCapFraction)
      return 1000 - A.p.hp;
    })();
    for (let i = 0; i < 4; i++) game.handleMessage(A.s, { t: 'equip', slot: i });
    const st = gearStats(A.p.equip);
    assert(st.set === 3 && A.p.gear.atk === st.atk && A.p.gear.def === st.def && st.atk === 45 + 18 + GEAR_SET_BONUS[3].atk, `gear ${json(A.p.gear)}`);
    const geared = hitOnce(m);
    // One pipeline (shared/combat.ts playerHitDamage), rounded once at the end. Since the RPG overhaul the class,
    // attributes and the monster's armor multiply too, so only the ratio is checked (within the rounding).
    const mult = gearAtkMult(A.p.power.atk);
    const tol = (0.5 + 0.5 * mult) / bare + 1e-9;
    assert(A.p.power.atk >= st.atk && Math.abs(geared / bare - mult) <= tol, `hit ${fmt(bare, 2)} → ${fmt(geared, 2)} (want ×${fmt(mult, 2)} ± ${fmt(tol, 2)})`);
    heal(A.p, 1000);
    damagePlayer(game, A.p, 2, { fromMonster: true });
    const taken1 = 1000 - A.p.hp;
    const defRatio = gearDefMult(A.p.power.def) / gearDefMult(def0);
    assert(A.p.power.def - def0 >= st.def && Math.abs(taken1 / taken0 - defRatio) < 1e-6, `taken ${fmt(taken0, 2)} → ${fmt(taken1, 2)} (want ×${fmt(defRatio, 3)})`);
    f.monsters.delete(m.id);
    heal(A.p);
    return `atk ${st.atk} ×${fmt(gearAtkMult(st.atk), 2)}, def ${st.def} ×${fmt(gearDefMult(st.def), 2)}`;
  });

  check(`${tag} AI: floor monsters chase a player around walls and hit; an idle one stays near home`, () => {
    // A private floor for this: carol in a second dungeon (admin-style gate), its monsters replaced. Floors are random
    // (crypto seed), so try a few gates until one has wall detours for (almost) every kind.
    const kinds: MonsterKind[] = ['skeleton', 'bat', 'zombie', 'brute'];
    type Pair = { pt: { x: number; y: number }; from: { x: number; y: number }; ratio: number };
    /** Per kind: the (player, monster) tile pair with the longest detour on foot, straight distance in [3.5, aggro − 1]. */
    const detourPairs = (map: FloorInternals['map']): (Pair | null)[] => {
      const w = map.w;
      const tiles: { x: number; y: number }[] = [];
      for (let y = 1; y < map.h - 1; y++) for (let x = 1; x < w - 1; x++) if (map.isFloor(x, y) && map.isFloor(x + 1, y) && map.isFloor(x, y + 1)) tiles.push({ x, y });
      const maxE = kinds.map((k) => Math.min(MONSTERS[k].aggroRange, AGGRO_MAX) - 1);
      const best: (Pair | null)[] = kinds.map(() => null);
      for (const pt of tiles) {
        const steps = bfsSteps(w, map.h, map.terrain, pt.x, pt.y);
        for (const t of tiles) {
          const e = Math.hypot(t.x - pt.x, t.y - pt.y);
          if (e < 3.5) continue;
          const ratio = steps[t.y * w + t.x] / e;
          for (let i = 0; i < kinds.length; i++) if (e <= maxE[i] && (!best[i] || ratio > best[i]!.ratio)) best[i] = { pt, from: t, ratio };
        }
      }
      return best.map((b) => (b && b.ratio >= 2 ? b : null));
    };
    let f: FloorInternals | null = null;
    let found: (Pair | null)[] = [];
    let floorSeed = 0;
    for (let attempt = 0; attempt < 6; attempt++) {
      if (C.p.dungeon) game.handleMessage(C.s, { t: 'dungeonLeave' });
      heal(C.p, 1e6);
      const d2 = game.dungeons.openGate(Math.floor(world.spawn.x), Math.floor(world.spawn.y), 0);
      // Reproducible floors for this check (gates get a crypto seed): from the test seed and the attempt.
      internals(game).dungeons.get(d2.id)!.seed = floorSeed = seed * 100 + attempt + 1;
      const mk = enter(game, C, d2.id);
      assert(C.p.dungeon, `carol not let in: ${toasts(C, mk).join(' | ')}`);
      f = floorOf(game, C.p);
      found = detourPairs(f.map);
      if (found.filter(Boolean).length >= kinds.length - 1) break;
    }
    assert(f, 'no floor');
    const keep = [...f.monsters.values()];
    f.monsters.clear();
    const map = f.map;
    const w = map.w;
    const notes: string[] = [];
    try {
      let pairs = 0;
      for (const [ki, kind] of kinds.entries()) {
        const pair = found[ki];
        if (!pair) {
          notes.push(`${kind}: no detour on this floor`);
          continue;
        }
        const { pt, from } = pair;
        const steps = bfsSteps(w, map.h, map.terrain, pt.x, pt.y);
        pairs++;
        heal(C.p, 1e6);
        C.p.x = pt.x + 0.5;
        C.p.y = pt.y + 0.5;
        const m = game.mobs.create(kind, from.x + 0.5, from.y + 0.5, 1, 1);
        m.zone = f.zone;
        m.noBurn = true;
        m.homeX = m.x;
        m.homeY = m.y;
        f.monsters.set(m.id, m);
        const hp0 = C.p.hp;
        let t = 0;
        const walk = steps[from.y * w + from.x];
        // Generous: the walk on tile centres at full speed, ×1.5, plus 5 s.
        const limit = (walk / MONSTERS[kind].speed) * 1.5 + 5;
        // Every 0.5 s: where it was ("!" = no target) for the failure message.
        const trace: string[] = [];
        sim(game, limit, 0.05, () => {
          t += 0.05;
          if (Math.round(t * 20) % 10 === 0) trace.push(`${fmt(m.x)},${fmt(m.y)}${m.targetKey ? '' : '!'}`);
          return C.p.hp < hp0;
        });
        f.monsters.delete(m.id);
        assert(C.p.hp < hp0, `${kind} did not reach the player in ${fmt(limit)} s (floor seed ${floorSeed}, ${walk} steps around, ${fmt(Math.hypot(from.x - pt.x, from.y - pt.y))} straight; ended at ${fmt(m.x)},${fmt(m.y)} vs ${fmt(C.p.x)},${fmt(C.p.y)}; path ${trace.join(' ')})`);
        notes.push(`${kind} ${walk} steps in ${fmt(t)} s`);
      }
      assert(pairs >= kinds.length - 1, `only ${pairs} wall-detour pairs found`);
      // Idle: nobody near → wanders within a few tiles of home.
      const tiles: { x: number; y: number }[] = [];
      for (let y = 1; y < map.h - 1; y++) for (let x = 1; x < w - 1; x++) if (map.isFloor(x, y) && map.isFloor(x + 1, y) && map.isFloor(x, y + 1)) tiles.push({ x, y });
      const far = tiles.reduce((a, b) => (Math.hypot(b.x - C.p.x, b.y - C.p.y) > Math.hypot(a.x - C.p.x, a.y - C.p.y) ? b : a));
      const idle = game.mobs.create('skeleton', far.x + 0.5, far.y + 0.5, 1, 1);
      idle.zone = f.zone;
      idle.homeX = idle.x;
      idle.homeY = idle.y;
      f.monsters.set(idle.id, idle);
      let maxAway = 0;
      sim(game, 20, 0.05, () => {
        maxAway = Math.max(maxAway, Math.hypot(idle.x - idle.homeX!, idle.y - idle.homeY!));
      });
      f.monsters.delete(idle.id);
      if (Math.hypot(far.x - C.p.x, far.y - C.p.y) > Math.min(MONSTERS.skeleton.aggroRange, AGGRO_MAX) * 2 + 5) assert(maxAway <= 5.5, `idle skeleton strayed ${fmt(maxAway)} tiles`);
      notes.push(`idle ≤ ${fmt(maxAway)} tiles`);
    } finally {
      f.monsters.clear();
      for (const m of keep) f.monsters.set(m.id, m);
    }
    return notes.join(', ');
  });

  check(`${tag} boss: telegraphed slam (×${DUNGEON_BOSS_SLAM.mult}) hits players inside the ring; it heals when nobody is within 20 tiles`, () => {
    const f = floorOf(game, C.p);
    const boss = f.monsters.get(f.bossId!)!;
    assert(boss && boss.kind === 'dungeon_lord', 'no boss');
    const others = [...f.monsters.values()].filter((m) => m !== boss);
    for (const m of others) f.monsters.delete(m.id);
    try {
      heal(C.p, 1e6);
      C.p.x = boss.x + 1.2;
      C.p.y = boss.y;
      // RPG overhaul: the slam comes with phase 2 (below 66% hp). 0.6 is above the first summon (0.66 is the phase
      // line, summons at 0.66 too): count summons as done so no skeleton joins in.
      boss.hp = boss.maxHp * 0.6;
      f.summoned = 2;
      const mark = C.msgs.length;
      let slamAt = -1;
      sim(game, DUNGEON_BOSS_SLAM.every + DUNGEON_BOSS_SLAM.delay + 1.5, 0.05, () => {
        if (slamAt < 0 && msgsOf(C, 'fx', mark).some((m) => m.kind === 'telegraph')) slamAt = game.world.simTime;
        C.p.x = boss.x + 1.2;
        C.p.y = boss.y;
      });
      const tg = msgsOf(C, 'fx', mark).find((m) => m.kind === 'telegraph');
      assert(tg && tg.kind === 'telegraph' && tg.r === DUNGEON_BOSS_SLAM.radius, `telegraph ${json(tg)}`);
      const dmgs = msgsOf(C, 'fx', mark).filter((m) => m.kind === 'dmg' && Math.abs(m.x - C.p.x) < 0.05).map((m) => (m.kind === 'dmg' ? m.amount : 0));
      // Boss hits are capped at COMBAT.bossHitCapFraction of max hp (monsterHitOnPlayer).
      const slam = Math.round(
        monsterHitOnPlayer({
          amount: MONSTERS.dungeon_lord.damage * boss.dmgMult * DUNGEON_BOSS_SLAM.mult,
          toughnessMult: C.p.eff.damageTakenMult,
          def: C.p.power.def,
          envMult: 1,
          maxHp: C.p.eff.maxHp,
          boss: true,
        }),
      );
      assert(dmgs.includes(slam), `no slam hit of ${slam} among ${json(dmgs)}`);
      // The boss (radius 0.6) follows a player out of its room into the corridors (within its leash, on foot), then walks back home.
      const hx = boss.homeX!;
      const hy = boss.homeY!;
      const map0 = f.map;
      const hs = bfsSteps(map0.w, map0.h, map0.terrain, Math.floor(hx), Math.floor(hy));
      let lure: { x: number; y: number; s: number } | null = null;
      for (let y = 1; y < map0.h - 1; y++) {
        for (let x = 1; x < map0.w - 1; x++) {
          const e = Math.hypot(x + 0.5 - hx, y + 0.5 - hy);
          const st = hs[y * map0.w + x];
          if (e > 8 || st < 0 || st > BOSS_LEASH_STEPS - 1 || !map0.isFloor(x + 1, y) || !map0.isFloor(x, y + 1)) continue;
          if (!lure || st - e > lure.s) lure = { x, y, s: st - e };
        }
      }
      let lureNote = '';
      if (lure && lure.s >= 3) {
        heal(C.p, 1e6);
        C.p.x = lure.x + 0.5;
        C.p.y = lure.y + 0.5;
        const hp0 = C.p.hp;
        let t = 0;
        sim(game, 25, 0.05, () => {
          t += 0.05;
          return C.p.hp < hp0;
        });
        assert(C.p.hp < hp0, `boss never reached ${lure.x},${lure.y} (${hs[lure.y * map0.w + lure.x]} steps from home), at ${fmt(boss.x)},${fmt(boss.y)}`);
        C.p.x = hx + 30;
        C.p.y = hy;
        let home = false;
        sim(game, 25, 0.05, () => (home = Math.hypot(boss.x - hx, boss.y - hy) <= 1.6));
        assert(home, `boss stuck at ${fmt(boss.x)},${fmt(boss.y)} on its way home ${fmt(hx)},${fmt(hy)}`);
        lureNote = `, lured ${hs[lure.y * map0.w + lure.x]} steps in ${fmt(t)} s and back`;
      }
      // Hurt it, walk far away: full HP again, damage shares forgotten.
      damageMonster(game, boss, boss.maxHp * 0.3, { player: C.p, session: C.s });
      assert(boss.hp < boss.maxHp, 'not hurt');
      const map = f.map;
      let far: { x: number; y: number } | null = null;
      for (let y = 1; y < map.h - 1 && !far; y++) for (let x = 1; x < map.w - 1 && !far; x++) if (map.isFloor(x, y) && Math.hypot(x - boss.x, y - boss.y) > 22) far = { x, y };
      if (!far) return 'no tile 22 away: heal not checked';
      C.p.x = far.x + 0.5;
      C.p.y = far.y + 0.5;
      sim(game, 1);
      assert(boss.hp === boss.maxHp, `boss ${boss.hp}/${boss.maxHp} after everyone left`);
      return `slam ${slam}, telegraph r ${tg.r}${lureNote}`;
    } finally {
      for (const m of others) f.monsters.set(m.id, m);
    }
  });

  check(`${tag} boss skills: summons skeletons below ${DUNGEON_BOSS.summon.at.join(' / ')} HP; charges a player ${DUNGEON_BOSS.charge.minDist}+ tiles away`, () => {
    const f = floorOf(game, C.p);
    const boss = f.monsters.get(f.bossId!)!;
    assert(boss && boss.kind === 'dungeon_lord', 'no boss');
    const others = [...f.monsters.values()].filter((m) => m !== boss);
    for (const m of others) f.monsters.delete(m.id);
    try {
      heal(C.p, 1e6);
      // Summon: next to the boss, hurt it below the first threshold.
      C.p.x = boss.x + 1.2;
      C.p.y = boss.y;
      // RPG overhaul: summons at phase 2 (66%) and 40% hp; 0.6 is past the first only.
      f.summoned = 0;
      boss.hp = boss.maxHp * 0.6;
      sim(game, 0.1);
      const adds = [...f.monsters.values()].filter((m) => m !== boss && m.kind === 'skeleton');
      assert(adds.length >= 1 && adds.length <= DUNGEON_BOSS.summon.count, `${adds.length} skeletons summoned`);
      for (const m of adds) f.monsters.delete(m.id);
      boss.hp = boss.maxHp;
      // Charge: stand 4–8 tiles from the boss in a straight line on its floor; it rushes over and hits.
      const map = f.map;
      let spot: { x: number; y: number } | null = null;
      for (let y = 1; y < map.h - 1 && !spot; y++) {
        for (let x = 1; x < map.w - 1 && !spot; x++) {
          const d = Math.hypot(x + 0.5 - boss.x, y + 0.5 - boss.y);
          if (d < 4.5 || d > 7 || !map.isFloor(x, y)) continue;
          let clear = true;
          for (let k = 1; k < 20 && clear; k++) {
            const t = k / 20;
            if (!map.isFloor(Math.floor(boss.x + (x + 0.5 - boss.x) * t), Math.floor(boss.y + (y + 0.5 - boss.y) * t))) clear = false;
          }
          if (clear) spot = { x: x + 0.5, y: y + 0.5 };
        }
      }
      if (!spot) return `${adds.length} skeletons; no open spot for a charge`;
      C.p.x = spot.x;
      C.p.y = spot.y;
      f.nextCharge = 0;
      const mark = C.msgs.length;
      const hp0 = C.p.hp;
      sim(game, 4, 0.05, () => {
        C.p.x = spot!.x;
        C.p.y = spot!.y;
        return C.p.hp < hp0;
      });
      const texts = msgsOf(C, 'fx', mark).map((m) => (m.kind === 'text' ? m.text : ''));
      assert(texts.includes('⚡ Lao tới!'), `no charge (texts ${json(texts.filter(Boolean))})`);
      assert(C.p.hp < hp0, `charge missed; boss at ${fmt(boss.x)},${fmt(boss.y)}, player ${fmt(spot.x)},${fmt(spot.y)}`);
      return `${adds.length} skeletons, charge hit at ${fmt(Math.hypot(spot.x - boss.homeX!, spot.y - boss.homeY!))} tiles`;
    } finally {
      for (const m of others) f.monsters.set(m.id, m);
      boss.hp = boss.maxHp;
      f.damage.clear();
    }
  });

  check(`${tag} boss reward: helpers ≥5% get coins, crystals, XP (and maybe a tier-1 gear piece); the stairs open for everyone on the floor`, () => {
    // B joins A on floor 1 (co-op): the default floor is the deepest reached.
    heal(B.p);
    const mb = enter(game, B, gateId);
    assert(lastWelcome(B, mb)?.dungeon?.floor === 1 && B.p.dungeon?.floor === 1, 'B not on floor 1');
    const f = floorOf(game, A.p);
    const boss = f.monsters.get(f.bossId!)!;
    const want = Math.round(MONSTERS.dungeon_lord.maxHp * dungeonScale(1, 3, gate.rank ?? 0).hp * DUNGEON_BOSS.hpMult);
    assert(boss.maxHp === want, `boss hp ${boss.maxHp}, want ${want}`);
    const reward = dungeonBossReward(1, gate.rank ?? 0);
    const a0 = { coin: countItem(A.p.inv, 'coin'), crystal: countItem(A.p.inv, 'crystal'), xp: totalXp(A.p) };
    const b0 = { coin: countItem(B.p.inv, 'coin'), crystal: countItem(B.p.inv, 'crystal') };
    const ma = A.msgs.length;
    damageMonster(game, boss, boss.maxHp * 0.03, { player: B.p, session: B.s });
    damageMonster(game, boss, boss.maxHp, { player: A.p, session: A.s });
    assert(!f.monsters.has(boss.id) && f.cleared, 'boss alive / floor not cleared');
    assert(countItem(A.p.inv, 'coin') - a0.coin === reward.coins && countItem(A.p.inv, 'crystal') - a0.crystal === reward.crystals, `A got ${countItem(A.p.inv, 'coin') - a0.coin} coins, ${countItem(A.p.inv, 'crystal') - a0.crystal} crystals`);
    assert(totalXp(A.p) - a0.xp === reward.xp, `A xp +${totalXp(A.p) - a0.xp}, want +${reward.xp}`);
    assert(countItem(B.p.inv, 'coin') === b0.coin && countItem(B.p.inv, 'crystal') === b0.crystal, 'B (3%) got a reward');
    for (const c of [A, B]) {
      assert(banners(c, c === A ? ma : mb).includes('⬇ Cầu thang đã mở'), `${c.p.name}: no stairs banner`);
      const v = lastView(c, c === A ? ma : mb);
      assert(v && v.cleared && v.stairs, `${c.p.name}: view ${json(v)}`);
    }
    assert(toasts(A, ma).some((t) => t.startsWith('Phần thưởng Chúa hầm ngục tầng 1')), 'no reward toast');
    return `+${reward.coins} 🪙 +${reward.crystals} 🔷 +${reward.xp} XP${toasts(A, ma).some((t) => t.startsWith('🎁')) ? ' + gear' : ''}`;
  });

  check(`${tag} stairs: refused far away; next to them → floor 2 welcome; newcomers start at the deepest floor or any floor above it`, () => {
    const f = floorOf(game, A.p);
    let mark = A.msgs.length;
    A.p.x = f.layout.exit.x + 0.5;
    A.p.y = f.layout.exit.y + 0.5;
    game.handleMessage(A.s, { t: 'dungeonDown' });
    assert(toasts(A, mark).includes('Hãy lại gần cầu thang hơn') && A.p.dungeon?.floor === 1, `far: ${toasts(A, mark)}`);
    A.p.x = f.layout.stairs!.x + 0.5;
    A.p.y = f.layout.stairs!.y + 0.5;
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'dungeonDown' });
    const wel = lastWelcome(A, mark);
    assert(wel?.dungeon?.floor === 2 && dg(A.p)?.floor === 2 && wel.dungeon.reached === 2 && !wel.dungeon.cleared, `welcome ${json(wel?.dungeon)}`);
    assert(banners(A, mark).includes(`⛓ HẦM NGỤC · TẦNG 2/${DUNGEON_FLOORS}`), `banners ${banners(A, mark)}`);
    const f2 = floorOf(game, A.p);
    const s2 = dungeonScale(2, 3, gate.rank ?? 0);
    const sk = [...f2.monsters.values()].find((m) => m.kind === 'skeleton');
    assert(sk && sk.maxHp === Math.round(MONSTERS.skeleton.maxHp * s2.hp) && Math.abs(sk.dmgMult - s2.damage) < 1e-9, `floor 2 skeleton ${sk?.maxHp} ×${sk?.dmgMult}`);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'dungeonDown' });
    assert(toasts(A, mark).some((t) => t.startsWith('Cầu thang còn khóa')), `locked: ${toasts(A, mark)}`);
    // Bob (floor 1) leaves; then re-enters choosing floor 1, floor 3 is refused, the default is floor 2.
    mark = B.msgs.length;
    game.handleMessage(B.s, { t: 'dungeonLeave' });
    assert(!B.p.dungeon && lastWelcome(B, mark) && !lastWelcome(B, mark)!.dungeon && toasts(B, mark).includes('Đã rời hầm ngục'), 'B did not leave');
    mark = enter(game, B, gateId, 3);
    assert(toasts(B, mark).includes('Chỉ vào được tầng 1 đến 2') && !B.p.dungeon, `floor 3: ${toasts(B, mark)}`);
    mark = enter(game, B, gateId, 1);
    assert(dg(B.p)?.floor === 1 && lastWelcome(B, mark)?.dungeon?.cleared, 'B not back on the cleared floor 1');
    game.handleMessage(B.s, { t: 'dungeonLeave' });
    mark = enter(game, B, gateId);
    assert(dg(B.p)?.floor === 2, `default floor ${dg(B.p)?.floor}`);
    return `floor 2: ${f2.total} monsters`;
  });

  check(`${tag} leave / death / disconnect / save: back at the gate (death: at home); the open-world welcome has the gate landmark`, () => {
    const gx = gate.x + 0.5;
    const gy = gate.y + 0.5;
    // Leave (HUD button: anywhere on the floor).
    const back = { x: B.p.dungeon!.backX, y: B.p.dungeon!.backY };
    let mark = B.msgs.length;
    game.handleMessage(B.s, { t: 'dungeonLeave' });
    let wel = lastWelcome(B, mark);
    assert(wel && !wel.dungeon && wel.w === world.w && Math.hypot(wel.x - back.x, wel.y - back.y) < 1.5 && Math.hypot(wel.x - gx, wel.y - gy) < 4, `leave: at ${wel?.x},${wel?.y}`);
    assert(wel.landmarks.some((l) => l.id === gateId && l.kind === 'dungeon' && l.active), 'no gate in the open-world welcome');
    assert(wel.nodes.length > 0, 'no nodes in the open-world welcome');
    // Save while inside: the gate position is stored.
    const saved = playerToSave(A.p);
    assert(Math.hypot(saved.x - A.p.dungeon!.backX, saved.y - A.p.dungeon!.backY) < 0.01, `saved at ${saved.x},${saved.y}`);
    // Death inside → respawn at home with an open-world welcome.
    heal(A.p, 5);
    damagePlayer(game, A.p, 1e6, { fromMonster: true });
    assert(A.p.dead, 'A did not die');
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'respawn' });
    wel = lastWelcome(A, mark);
    const home = game.houses.houseOf(A.p.key)!;
    assert(wel && !wel.dungeon && !A.p.dungeon && !A.p.dead && insideFence(houseLike(home), A.p.x, A.p.y), `respawn at ${A.p.x},${A.p.y}`);
    assert(!msgsOf(A, 'correct', mark).length, 'correct after a dungeon respawn');
    // Disconnect inside → at the gate; reconnect → open world.
    assert(C.p.dungeon, 'C not inside');
    const cb = { x: C.p.dungeon.backX, y: C.p.dungeon.backY, id: C.p.dungeon.id };
    game.disconnect(C.s);
    assert(!C.p.dungeon && C.p.x === cb.x && C.p.y === cb.y, `after disconnect ${C.p.x},${C.p.y}`);
    const C2 = connect('carol');
    C2.p = C2.s.player!;
    const w2 = lastWelcome(C2);
    assert(C2.p === C.p && w2 && !w2.dungeon, 'reconnect not in the open world');
    C.s = C2.s;
    C.msgs = C2.msgs;
    const v = internals(game).dungeons.get(gateId)!;
    assert(v.inside.size === 0, `inside ${[...v.inside]}`);
    return `B back at ${fmt(back.x)},${fmt(back.y)}; ${cb.id} kept with nobody inside`;
  });

  check(`${tag} last floor: final boss ×${DUNGEON_FINAL_BOSS.hp} HP; its death is announced to everyone and drops a tier-3 gear piece`, () => {
    const d = internals(game).dungeons.get(gateId)!;
    d.reached = DUNGEON_FLOORS;
    heal(A.p);
    let mark = enter(game, A, gateId);
    assert(A.p.dungeon?.floor === DUNGEON_FLOORS, `floor ${A.p.dungeon?.floor}`);
    const v = lastWelcome(A, mark)!.dungeon!;
    assert(!v.stairs, 'stairs on the last floor');
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'dungeonDown' });
    assert(toasts(A, mark).includes('Đây là tầng cuối của hầm ngục'), 'down on the last floor');
    const f = floorOf(game, A.p);
    const boss = f.monsters.get(f.bossId!)!;
    const want = Math.round(MONSTERS.dungeon_lord.maxHp * dungeonScale(DUNGEON_FLOORS, 3, gate.rank ?? 0).hp * DUNGEON_BOSS.hpMult * DUNGEON_FINAL_BOSS.hp);
    assert(boss.maxHp === want, `final boss ${boss.maxHp}, want ${want}`);
    A.p.inv = emptyInventory(INV_SIZE);
    const ma = A.msgs.length;
    const mb = B.msgs.length;
    damageMonster(game, boss, boss.maxHp, { player: A.p, session: A.s });
    const gear = A.p.inv.filter((s) => s && ITEMS[s.item].gear);
    assert(gear.length === 1 && ITEMS[gear[0]!.item].gear!.tier === 3, `gear ${json(gear)}`);
    assert(toasts(A, ma).some((t) => t.startsWith('🎁 Rơi trang bị')), 'no gear toast');
    assert(countItem(A.p.inv, 'ancient_shard') === 2, `shards ${countItem(A.p.inv, 'ancient_shard')}`);
    for (const [c, m] of [[A, ma], [B, mb]] as const) assert(banners(c, m).includes('🏆 Chinh phục hầm ngục!'), `${c.p.name}: no victory banner`);
    assert(msgsOf(B, 'chat', mb).some((m) => m.text.includes('chinh phục')), 'no chat line');
    assert(lastView(A, ma)?.cleared, 'view not cleared');
    game.handleMessage(A.s, { t: 'dungeonLeave' });
    return `final boss ${boss.maxHp} HP → ${ITEMS[gear[0]!.item].name}`;
  });

  check(`${tag} gate lifecycle: it closes after ${DUNGEON_GATE_SEC / 60} min (landmarkGone; nobody new gets in, players inside carry on); the dungeon ends when the last one leaves`, () => {
    const d = internals(game).dungeons.get(gateId)!;
    heal(B.p);
    enter(game, B, gateId);
    assert(B.p.dungeon, 'B not inside');
    const zone = `${gateId}:${B.p.dungeon.floor}`;
    const mb = B.msgs.length;
    const mc = C.msgs.length;
    world.simTime = d.until + 0.01;
    sim(game, 0.1);
    assert(!d.open, 'gate still open');
    assert(msgsOf(C, 'landmarkGone', mc).some((m) => m.id === gateId), 'C got no landmarkGone');
    assert(toasts(B, mb).some((t) => t.startsWith('Cổng hầm ngục đã đóng')), `B toasts ${toasts(B, mb)}`);
    assert(!game.dungeons.landmarks().some((l) => l.id === gateId), 'closed gate still listed');
    const mark = enter(game, C, gateId);
    assert(toasts(C, mark).includes('Cổng hầm ngục đã đóng') && !C.p.dungeon, 'entered a closed gate');
    assert(game.dungeons.monstersOf(zone), 'floor gone while B is inside');
    game.handleMessage(B.s, { t: 'dungeonLeave' });
    sim(game, 0.1);
    assert(!internals(game).dungeons.has(gateId) && !game.dungeons.monstersOf(zone), 'dungeon kept after the last player left');
    return `closed at simTime ${fmt(d.until)}`;
  });

  check(`${tag} gates: a nest beaten again replaces its old gate; closing the world brings everyone out and ends every dungeon`, () => {
    const g1 = game.dungeons.openGate(10, 10, 1, 'nestX');
    const mc = C.msgs.length;
    const g2 = game.dungeons.openGate(10, 10, 2, 'nestX');
    assert(msgsOf(C, 'landmarkGone', mc).some((m) => m.id === g1.id), 'old gate not gone');
    assert(game.dungeons.landmarks().filter((l) => l.x === 10 && l.y === 10).length === 1, 'two gates on one nest');
    assert(!internals(game).dungeons.has(g1.id), 'empty old dungeon kept');
    enter(game, B, g2.id);
    assert(B.p.dungeon?.id === g2.id, 'B not in g2');
    const back = { x: B.p.dungeon.backX, y: B.p.dungeon.backY };
    void game.closeWorld('test-dungeon');
    assert(!B.p.dungeon && B.p.x === back.x && B.p.y === back.y, 'B not back at the gate');
    assert(!game.dungeons.landmarks().length && !internals(game).dungeons.size && !internals(game).zones.size, 'dungeons left');
    game.openWorld('test-dungeon');
  });

  // ---- Gear
  check(`${tag} gear: equip swaps with the worn piece, a full set adds its bonus, unequip needs a free slot; non-gear is refused`, () => {
    const p = A.p;
    p.inv = emptyInventory(INV_SIZE);
    p.equip = {};
    for (const id of ['hunter_knife', 'hunter_vest', 'hunter_gloves', 'hunter_boots', 'crystal_armor', 'wood'] as ItemId[]) addItem(p.inv, id, id === 'wood' ? 5 : 1);
    let mark = A.msgs.length;
    for (let i = 0; i < 4; i++) game.handleMessage(A.s, { t: 'equip', slot: i });
    assert(p.gear.set === 1 && p.gear.atk === 10 + 4 + GEAR_SET_BONUS[1].atk && p.gear.def === 10 + 4 + 6 + GEAR_SET_BONUS[1].def, `T1 set ${json(p.gear)}`);
    assert(toasts(A, mark).filter((t) => t.startsWith('Đã trang bị')).length === 4, `toasts ${toasts(A, mark)}`);
    const armorSlot = p.inv.findIndex((s) => s?.item === 'crystal_armor');
    game.handleMessage(A.s, { t: 'equip', slot: armorSlot });
    assert(p.equip.armor?.item === 'crystal_armor' && p.inv[armorSlot]?.item === 'hunter_vest' && p.gear.set === null, `swap ${json(p.equip.armor)} / ${json(p.inv[armorSlot])}`);
    assert(publicState(p, null).armor === 'crystal_armor', 'PlayerState.armor');
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'equip', slot: p.inv.findIndex((s) => s?.item === 'wood') });
    assert(toasts(A, mark).includes('Không phải trang bị'), 'wood equipped');
    for (let i = 0; i < INV_SIZE; i++) if (!p.inv[i]) p.inv[i] = { item: 'stone', qty: 1 };
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'unequip', part: 'feet' });
    assert(toasts(A, mark).includes('Túi đồ đã đầy') && p.equip.feet, 'unequipped into a full bag');
    p.inv[INV_SIZE - 1] = null;
    game.handleMessage(A.s, { t: 'unequip', part: 'feet' });
    assert(!p.equip.feet && p.inv[INV_SIZE - 1]?.item === 'hunter_boots', 'unequip');
    // Crafted once: the worn knife blocks a second one.
    p.inv = emptyInventory(INV_SIZE);
    for (const [id, q] of Object.entries({ wood: 20, stone: 20, fiber: 20, coin: 20 }) as [ItemId, number][]) addItem(p.inv, id, q);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'craft', recipe: 'hunter_knife' });
    assert(toasts(A, mark).some((t) => t.startsWith('Bạn đã có')) && !countItem(p.inv, 'hunter_knife'), `craft: ${toasts(A, mark)}`);
    return `T1 set atk ${10 + 4 + 5} def ${10 + 4 + 6 + 5}`;
  });

  check(`${tag} gear: a worn piece is upgraded at home (tier ≥ 2 costs crystals too); saves keep it, bad saves are cleaned`, () => {
    const p = A.p;
    const home = game.houses.houseOf(p.key)!;
    p.x = home.x + 0.5;
    p.y = home.y + 0.5 + 1;
    p.equip = { armor: { item: 'crystal_armor', qty: 1 } };
    p.gear = gearStats(p.equip);
    p.inv = emptyInventory(INV_SIZE);
    const cost = itemUpgradeCost(1, 'crystal_armor');
    assert(cost.crystal === 2, `cost ${json(cost)}`);
    for (const [id, q] of Object.entries(cost) as [ItemId, number][]) addItem(p.inv, id, q + 1);
    const mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'gearUpgrade', part: 'armor' as GearPart });
    assert(p.equip.armor?.lvl === 1, `lvl ${p.equip.armor?.lvl}: ${toasts(A, mark)}`);
    assert(countItem(p.inv, 'crystal') === 1, `crystals left ${countItem(p.inv, 'crystal')}`);
    assert(p.gear.def === Math.round(25 * 1.2), `def ${p.gear.def}`);
    const raw = JSON.parse(JSON.stringify(playerToSave(p)));
    const back = playerFromSave(p.key, raw, world);
    assert(json(back.equip) === json(p.equip) && back.gear.def === p.gear.def, `reload ${json(back.equip)}`);
    raw.equip = { armor: { item: 'hunter_knife', qty: 1 }, weapon: { item: 'nope', qty: 1 }, feet: { item: 'royal_boots', qty: 3, lvl: 99 } };
    const bad = playerFromSave(p.key, raw, world);
    assert(!bad.equip.armor && !bad.equip.weapon && bad.equip.feet?.qty === 1 && (bad.equip.feet.lvl ?? 0) <= 5, `sanitized ${json(bad.equip)}`);
    return `crystal armor +1: def ${p.gear.def}`;
  });

  const errs = serverErrors.slice(errorsBefore);
  check(`${tag} no server errors logged`, () => {
    assert(!errs.length, errs.join('\n'));
  });
}

const args = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const SEEDS = args.length ? args : [42, 7];
const realRandom = Math.random;
const t0 = performance.now();
out(`test-dungeon: seeds ${SEEDS.join(', ')}`);
try {
  out('\n---- floor maps');
  testMaps();
  for (const seed of SEEDS) {
    out(`\n---- seed ${seed}`);
    Math.random = worldRng((seed ^ 0x0d0e0f) >>> 0);
    try {
      testGame(seed);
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
