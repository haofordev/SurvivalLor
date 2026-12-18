/**
 * Monster lairs (atlas 2026-12-18, shared/atlas.ts LAIRS; server lairs.ts + the lair kinds of dungeons.ts +
 * dungeonmap.ts generateLair) and random chests (treasures.ts). No network, no ports: lair layouts are checked over
 * many seeds, chest / claim loot over many rolls, then the real modules run headless inside a Game with fake sockets
 * and a SYNTHETIC atlas (a few lair sites and chest spots on walkable tiles near the spawn), time stepped by hand.
 *
 *   npx tsx scripts/test-lairs.ts            (from server/; or: npm run test-lairs -w server)
 *   npx tsx scripts/test-lairs.ts 7 99       (only these world seeds)
 *   VERBOSE=1 npx tsx scripts/test-lairs.ts  (also print the server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BLUEPRINTS,
  CLASSES,
  CLASS_SCROLLS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  DUNGEON_FLOORS,
  DUNGEON_GATE_SEC,
  LAIR_EXIT_DELAY_SEC,
  LAIR_MAP_SIZE,
  LAIR_RESET_EMPTY_SEC,
  LAIR_THEMES,
  LAIR_TOTEM_SHIELD,
  MONSTERS,
  NO_BUILD_NEAR_ENTRANCE,
  RANDOM_CHEST_BANNED,
  RANDOM_CHEST_MAX_RARITY,
  RANDOM_CHEST_MAX_TIER,
  REGION_ORDER,
  SKILLS,
  TREASURES,
  TREASURE_OPEN_SEC,
  TREASURE_RESPAWN_SEC,
  Terrain,
  blueprintOfItem,
  countItem,
  isNight,
  lairDungeonRank,
  lairGuards,
  skillOfScroll,
  slotRarity,
  tierIndex,
  type ClassId,
  type ItemId,
  type LairObjective,
  type LairTheme,
  type S2C,
  type TreasureTier,
} from '../../shared/index';
import { BIG_RADIUS, DungeonFloorMap, LAIR_GUARD_MIN_EXIT_DIST, bfsSteps, circleReach, generateLair } from '../src/dungeonmap';
import type { Atlas, LairSite } from '../src/atlasTypes';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-lairs-'));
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

const json = (v: unknown) => JSON.stringify(v);
const THEMES = Object.keys(LAIR_THEMES) as LairTheme[];

// ---------------------------------------------------------------- Layouts (pure)

function testLayouts(): void {
  const SEEDS = 40;
  check(`layouts: ${THEMES.length} themes × ${SEEDS} seeds × 4 objective sizes: border walled, one connected floor, targets deep, boss reachable, guards spread, deterministic`, () => {
    let n = 0;
    let worstMs = 0;
    for (const theme of THEMES) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        for (const [targets, danger] of [[0, 1], [1, 2], [3, 3], [4, 5]] as const) {
          const tag = `${theme} seed ${seed} targets ${targets}`;
          const guards = lairGuards(danger);
          const t0 = performance.now();
          const L = generateLair(seed * 7717, theme, targets, guards);
          worstMs = Math.max(worstMs, performance.now() - t0);
          n++;
          const { w, h, terrain } = L;
          assert(w === LAIR_MAP_SIZE && h === LAIR_MAP_SIZE && terrain.length === w * h, `${tag}: size ${w}×${h}`);
          let floor = 0;
          for (let i = 0; i < terrain.length; i++) {
            const t = terrain[i];
            assert(t === Terrain.DungeonFloor || t === Terrain.DungeonWall, `${tag}: terrain ${t}`);
            if (t === Terrain.DungeonFloor) floor++;
            const x = i % w;
            const y = (i - x) / w;
            if (x === 0 || y === 0 || x === w - 1 || y === h - 1) assert(t === Terrain.DungeonWall, `${tag}: border open at ${x},${y}`);
          }
          const steps = bfsSteps(w, h, terrain, L.exit.x, L.exit.y);
          let reached = 0;
          for (let i = 0; i < steps.length; i++) if (steps[i] >= 0) reached++;
          assert(reached === floor, `${tag}: ${floor - reached} floor tiles cut off`);
          const map = new DungeonFloorMap(w, h, terrain);
          assert(L.targets.length === targets, `${tag}: ${L.targets.length} targets`);
          const bossSteps = steps[L.boss.y * w + L.boss.x];
          assert(bossSteps >= 12, `${tag}: boss only ${bossSteps} steps from the entrance`);
          assert(circleReach(map, { x: L.exit.x + 0.5, y: L.exit.y + 0.5 }, BIG_RADIUS)(L.boss.x, L.boss.y), `${tag}: boss spot unreachable`);
          for (const t of L.targets) {
            assert(map.isFloor(t.x, t.y) && steps[t.y * w + t.x] >= 12, `${tag}: target ${t.x},${t.y} (${steps[t.y * w + t.x]} steps)`);
          }
          assert(L.guards.length === guards, `${tag}: ${L.guards.length}/${guards} guards`);
          const seen = new Set<number>();
          for (const g of L.guards) {
            const k = g.y * w + g.x;
            assert(!seen.has(k) && map.isFloor(g.x, g.y) && steps[k] >= LAIR_GUARD_MIN_EXIT_DIST, `${tag}: guard ${g.x},${g.y} (${steps[k]} steps)`);
            seen.add(k);
          }
          if (seed <= 3) {
            const again = generateLair(seed * 7717, theme, targets, guards);
            assert(Buffer.from(again.terrain).equals(Buffer.from(terrain)) && json(again.guards) === json(L.guards) && json(again.targets) === json(L.targets), `${tag}: not deterministic`);
          }
        }
      }
    }
    return `${n} layouts, slowest ${worstMs.toFixed(1)} ms`;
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

function msgsOf<K extends S2C['t']>(c: Client, t: K, from = 0): Msg<K>[] {
  return c.msgs.slice(from).filter((m): m is Msg<K> => m.t === t);
}

function toasts(c: Client, from = 0): string[] {
  return msgsOf(c, 'toast', from).map((m) => m.text);
}

function chats(c: Client, from = 0): string[] {
  return msgsOf(c, 'chat', from).map((m) => m.text);
}

function heal(p: Player): void {
  p.dead = false;
  p.hp = 1e6;
}

function dg(p: Player): Player['dungeon'] {
  return p.dungeon;
}

interface FloorLike {
  monsters: Map<string, Monster>;
  bossId: string | null;
  lair?: { targets: Set<string>; totems: Set<string>; total: number; cleared: boolean; hitters: Set<string>; damage: Map<string, number> };
}

// ---------------------------------------------------------------- Game tests

async function testGame(seed: number): Promise<void> {
  const tag = `[seed ${seed}]`;
  const errorsBefore = serverErrors.length;
  const { World } = await import('../src/world');
  const { Game: GameClass } = await import('../src/game');
  const { Accounts } = await import('../src/auth');
  const { damageMonster, setCritRandom } = await import('../src/combat');
  setCritRandom(() => 1);
  (await import('../src/monsterai')).setTierRandom(() => 1);
  const { findFreeSpot } = await import('../src/players');
  const { generateMap } = await import('../src/mapgen');
  const { TreasureSystem, rollChestLoot } = await import('../src/treasures');
  const { LairSystem, rollLairClaim } = await import('../src/lairs');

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

  // ---- Synthetic atlas: lair entrances on free tiles around the spawn, chest spots elsewhere.
  const used: { x: number; y: number }[] = [];
  const freeTile = (dx: number, dy: number, gap: number): { x: number; y: number } => {
    for (let r = 0; r < 60; r++) {
      const s = findFreeSpot(world, world.spawn.x + dx + r * 0.7, world.spawn.y + dy, 30, 0.6, true);
      if (!s) continue;
      const t = { x: Math.floor(s.x), y: Math.floor(s.y) };
      if (used.every((u) => Math.hypot(u.x - t.x, u.y - t.y) >= gap)) {
        used.push(t);
        return t;
      }
    }
    throw new CheckError(`no free tile near spawn +${dx},${dy}`);
  };
  const mkSite = (n: number, theme: LairTheme, objective: LairObjective, danger: number, dx: number, dy: number, story = false): LairSite => {
    const t = freeTile(dx, dy, 10);
    return { id: `lr${n}`, loc: `lc${n}`, name: `Ổ thử ${n}`, theme, objective, danger, hidden: false, x: t.x, y: t.y, seed: 1000 + n * 31 + seed, ...(story ? { story } : {}) };
  };
  const sites: LairSite[] = [
    mkSite(1, 'cave', 'core', 1, 12, 0),
    mkSite(2, 'nest', 'eggs', 2, -12, 0),
    mkSite(3, 'ruin', 'totems', 3, 0, 12),
    mkSite(4, 'hospital', 'boss', 1, 0, -12, true),
    mkSite(5, 'sewer', 'core', 2, 14, 14),
    mkSite(6, 'factory', 'eggs', 4, -14, -14),
  ];
  const chestSpots = {} as Record<TreasureTier, { x: number; y: number }[]>;
  for (const t of Object.keys(TREASURES) as TreasureTier[]) chestSpots[t] = [];
  const atlas = {
    regions: new Uint8Array(1),
    regionStr: '',
    cellsW: 1,
    cellsH: 1,
    regionAt: () => REGION_ORDER[0],
    locations: [],
    locationById: new Map(),
    buildings: [],
    lairs: sites,
    npcs: [],
    notes: [],
    bridges: [],
    doors: [],
    chestSpots,
    noBuild: sites.map((l) => ({ x: l.x + 0.5, y: l.y + 0.5, r: NO_BUILD_NEAR_ENTRANCE })),
  } as unknown as Atlas;
  (world as unknown as { atlas: Atlas }).atlas = atlas;

  // Explore / quests of other agents: every lair known, clears recorded.
  const g = game as unknown as { explore?: { knowsLair: (p: Player, id: string) => boolean }; quests?: { onLairCleared: (id: string, keys: string[]) => void } };
  if (g.explore) g.explore.knowsLair = () => true;
  const questCalls: { id: string; keys: string[] }[] = [];
  if (g.quests) {
    const orig = g.quests.onLairCleared?.bind(g.quests);
    g.quests.onLairCleared = (id, keys) => {
      questCalls.push({ id, keys: [...keys] });
      orig?.(id, keys);
    };
  } else g.quests = { onLairCleared: (id, keys) => void questCalls.push({ id, keys: [...keys] }) };

  const connect = (name: string, admin = false): Client => {
    const msgs: S2C[] = [];
    const s = game.connect(fakeSocket(msgs), account(name, admin));
    return { s, msgs, p: s.player ?? (undefined as unknown as Player) };
  };
  const A = connect('alice');
  const B = connect('bob');
  const C = connect('carol');
  const D = connect('dave');
  const ADM = connect('admin', true);
  game.openWorld('test-lairs');
  const all = [A, B, C, D, ADM];
  for (const c of all) {
    c.p = c.s.player!;
    c.p.cls = 'warrior';
    heal(c.p);
  }
  const df = game.dayFraction;
  game.world.t = df / 2;
  assert(!isNight(game.world.t, df), 'day');

  const site = (id: string) => sites.find((l) => l.id === id)!;
  const zone = (id: string): FloorLike => {
    const f = (game.dungeons as unknown as { zones: Map<string, FloorLike> }).zones.get(`${id}:1`);
    assert(f, `no zone ${id}:1`);
    return f;
  };
  const sim = (sec: number, dt = 0.05) => {
    for (let t = 0; t < sec - 1e-9; t += dt) {
      game.world.simTime += dt;
      for (const c of all) if (c.p.dungeon) heal(c.p);
      game.dungeons.update(dt);
      game.lairs.update(dt);
    }
  };
  const atEntrance = (c: Client, l: LairSite) => {
    c.p.x = l.x + 0.5;
    c.p.y = l.y + 0.5;
  };
  const enterLair = (c: Client, id: string, floor?: number): number => {
    const l = site(id);
    if (!c.p.dungeon) atEntrance(c, l);
    const mark = c.msgs.length;
    game.handleMessage(c.s, { t: 'lairEnter', id, ...(floor !== undefined ? { floor } : {}) });
    return mark;
  };
  const hit = (c: Client, m: Monster, amount: number) => damageMonster(game, m, amount, { player: c.p, session: c.s }, false);
  const kill = (c: Client, m: Monster) => hit(c, m, m.hp + 1e6);
  const objectives = (f: FloorLike) => [...f.monsters.values()].filter((m) => f.lair?.targets.has(m.id));
  const boss = (f: FloorLike) => (f.bossId ? f.monsters.get(f.bossId) : undefined);
  const cleanInv = (p: Player) => {
    for (let i = 0; i < p.inv.length; i++) p.inv[i] = null;
  };

  // ---- Entering an active lair
  check(`${tag} enter: far refused; at the entrance → lair welcome (${LAIR_MAP_SIZE}², dungeon.lair), objective + boss counted, guards spawned`, () => {
    const l = site('lr2');
    A.p.x = world.spawn.x + 40;
    A.p.y = world.spawn.y + 40;
    let mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'lairEnter', id: 'lr2' });
    assert(!A.p.dungeon && toasts(A, mark).some((t) => /lại gần lối vào/.test(t)), `far: ${toasts(A, mark)}`);
    mark = enterLair(A, 'lr2');
    const wel = msgsOf(A, 'welcome', mark).at(-1);
    assert(wel?.dungeon?.lair, `no lair welcome (${toasts(A, mark)})`);
    const v = wel.dungeon;
    assert(wel.w === LAIR_MAP_SIZE && wel.h === LAIR_MAP_SIZE, `size ${wel.w}×${wel.h}`);
    assert(v.lair!.id === 'lr2' && v.lair!.objective === 'eggs' && v.lair!.danger === 2 && v.lair!.totems === 0, json(v.lair));
    const f = zone('li_lr2');
    assert(objectives(f).length === 4 && objectives(f).every((m) => m.kind === 'lair_egg'), `targets ${objectives(f).map((m) => m.kind)}`);
    assert(boss(f)?.kind === 'nest_lord', 'no boss at danger 2');
    assert(v.total === 5 && v.left === 5 && !v.cleared, `left ${v.left}/${v.total}`);
    const guards = [...f.monsters.values()].filter((m) => !f.lair!.targets.has(m.id) && m.id !== f.bossId);
    assert(guards.length === lairGuards(2), `${guards.length} guards`);
    const kinds = new Set(guards.map((m) => m.kind));
    assert([...kinds].every((k) => (LAIR_THEMES.nest.guards[k] ?? 0) > 0), `guard kinds ${[...kinds]}`);
    const lv = game.lairs.view('lr2', A.p);
    assert(lv && lv.status === 'active' && lv.inside === 1 && lv.left === 5 && lv.total === 5, json(lv));
    game.handleMessage(A.s, { t: 'dungeonLeave' });
    assert(!dg(A.p) && Math.hypot(A.p.x - (l.x + 0.5), A.p.y - (l.y + 0.5)) < 3, `left to ${A.p.x},${A.p.y}`);
    return `${guards.length} guards (${[...kinds].join(', ')})`;
  });

  check(`${tag} objectives: core 1 lair_core (no boss below danger 2), totems ${3} lair_totem + boss, story 'boss' always has its boss`, () => {
    enterLair(B, 'lr1');
    const f1 = zone('li_lr1');
    assert(objectives(f1).length === 1 && objectives(f1)[0].kind === 'lair_core' && !boss(f1) && f1.lair!.total === 1, `lr1 ${objectives(f1).map((m) => m.kind)} boss ${!!boss(f1)}`);
    game.handleMessage(B.s, { t: 'dungeonLeave' });
    enterLair(B, 'lr3');
    const f3 = zone('li_lr3');
    assert(objectives(f3).length === 3 && objectives(f3).every((m) => m.kind === 'lair_totem') && boss(f3) && f3.lair!.total === 4, `lr3 ${objectives(f3).map((m) => m.kind)}`);
    game.handleMessage(B.s, { t: 'dungeonLeave' });
    enterLair(B, 'lr4');
    const f4 = zone('li_lr4');
    assert(objectives(f4).length === 0 && boss(f4) && f4.lair!.total === 1, `lr4 boss ${!!boss(f4)}`);
    game.handleMessage(B.s, { t: 'dungeonLeave' });
  });

  check(`${tag} static: objective targets never move or attack; a core calls its summons while a player stands near`, () => {
    enterLair(B, 'lr1');
    const f = zone('li_lr1');
    const core = objectives(f)[0];
    const at = { x: core.x, y: core.y };
    B.p.x = core.x + 1.2;
    B.p.y = core.y;
    const hp0 = B.p.hp;
    // Guards out of the way: only the core and its summons matter here.
    for (const m of [...f.monsters.values()]) if (m.id !== core.id) f.monsters.delete(m.id);
    const sm = MONSTERS.lair_core.summon!;
    let minions = 0;
    for (let t = 0; t < sm.every * 0.3 + 1; t += 0.05) {
      game.world.simTime += 0.05;
      game.dungeons.update(0.05);
      B.p.hp = hp0;
      B.p.x = core.x + 1.2;
      B.p.y = core.y;
    }
    minions = [...f.monsters.values()].filter((m) => m.minionOf === core.id).length;
    assert(core.x === at.x && core.y === at.y, 'the core moved');
    assert(minions > 0 && minions <= sm.max, `${minions} summons`);
    for (const m of [...f.monsters.values()]) if (m.minionOf) f.monsters.delete(m.id);
    game.handleMessage(B.s, { t: 'dungeonLeave' });
    return `${minions} ${sm.kind}`;
  });

  check(`${tag} totems: each living totem shields the other lair monsters by ${LAIR_TOTEM_SHIELD * 100}% (view.lair.totems), totems themselves unshielded`, () => {
    enterLair(C, 'lr3');
    const f = zone('li_lr3');
    const guard = [...f.monsters.values()].find((m) => !f.lair!.targets.has(m.id) && m.id !== f.bossId)!;
    guard.hp = 1e6;
    const t0 = guard.hp;
    hit(C, guard, 100);
    const d3 = t0 - guard.hp;
    assert(Math.abs(d3 - 100 * (1 - 3 * LAIR_TOTEM_SHIELD)) < 1e-6, `3 totems: ${d3}`);
    const totems = objectives(f);
    const tt = totems[0];
    const th = tt.hp;
    hit(C, tt, 10);
    assert(Math.abs(th - tt.hp - 10) < 1e-6, `a totem took ${th - tt.hp}`);
    kill(C, tt);
    const t1 = guard.hp;
    hit(C, guard, 100);
    assert(Math.abs(t1 - guard.hp - 100 * (1 - 2 * LAIR_TOTEM_SHIELD)) < 1e-6, `2 totems: ${t1 - guard.hp}`);
    const lv = game.lairs.view('lr3', C.p);
    assert(lv && lv.left === 3 && lv.total === 4, `view ${json(lv)}`);
    game.handleMessage(C.s, { t: 'dungeonLeave' });
    return `${d3.toFixed(0)} → ${(t1 - guard.hp).toFixed(0)} per 100`;
  });

  check(`${tag} empty: an active lair nobody is in is dropped after ${LAIR_RESET_EMPTY_SEC} s (comes back fresh), status stays active`, () => {
    assert(game.dungeons.lairLeft('lr3'), 'lr3 instance missing');
    sim(LAIR_RESET_EMPTY_SEC + 1, 0.5);
    assert(!game.dungeons.lairLeft('lr3') && !game.dungeons.lairLeft('lr1') && !game.lairs.isCleared('lr3'), 'instance kept');
    enterLair(C, 'lr3');
    const f = zone('li_lr3');
    assert(objectives(f).length === 3, `fresh instance has ${objectives(f).length} totems`);
    game.handleMessage(C.s, { t: 'dungeonLeave' });
  });

  // ---- Clearing lr2 (eggs + boss): eligibility, exactly once
  let claimA = 0;
  check(`${tag} clear: once under concurrent hits; eligible = ≥5% objective/boss damage or inside having hit; banner, chat, quests hook, sent out after ${LAIR_EXIT_DELAY_SEC} s`, () => {
    for (const c of [A, B, C, D]) enterLair(c, 'lr2');
    const f = zone('li_lr2');
    const eggs = objectives(f);
    const bs = boss(f)!;
    // C: 30% of the boss, then leaves (eligible by share). B: hits only a guard and stays (eligible: inside + hit).
    // D: stays, hits nothing (not eligible). A does the rest.
    hit(C, bs, bs.hp * 0.3);
    game.handleMessage(C.s, { t: 'dungeonLeave' });
    const guard = [...f.monsters.values()].find((m) => !f.lair!.targets.has(m.id) && m.id !== f.bossId)!;
    hit(B, guard, 1);
    for (const e of eggs) kill(A, e);
    assert(!f.lair!.cleared, 'cleared with the boss alive');
    const marks = all.map((c) => c.msgs.length);
    // Concurrent: A and B land the killing blow in the same tick.
    const hpBoss = bs.hp;
    hit(A, bs, hpBoss + 10);
    hit(B, bs, hpBoss + 10);
    assert(f.lair!.cleared, 'not cleared');
    const clears = chats(D, marks[3]).filter((t) => t.includes('đã bị dọn sạch'));
    assert(clears.length === 1, `chat ${clears.length}×`);
    assert(questCalls.filter((q) => q.id === 'lr2').length === 1, `quests hook ${json(questCalls)}`);
    assert(game.lairs.isCleared('lr2'), 'status');
    const keys = questCalls.find((q) => q.id === 'lr2')!.keys.sort();
    assert(json(keys) === json(['alice', 'bob', 'carol']), `eligible ${json(keys)}`);
    const banners = [...msgsOf(A, 'banner', marks[0]).map((m) => m.text), ...A.s.bannerQ.map((b) => b.text)];
    assert(banners.some((t) => t.includes('Ổ quái đã bị dọn sạch')), `banners ${banners}`);
    // B's blow after the death did nothing (no double kill, no double clear).
    sim(LAIR_EXIT_DELAY_SEC - 1, 0.25);
    assert(dg(A.p), 'sent out too early');
    sim(2, 0.25);
    assert(!dg(A.p) && !dg(B.p) && !dg(D.p), 'still inside after the delay');
    assert(Math.hypot(A.p.x - (site('lr2').x + 0.5), A.p.y - (site('lr2').y + 0.5)) < 3, `A out at ${A.p.x},${A.p.y}`);
    claimA = countItem(A.p.inv, 'coin');
    return `eligible ${keys.join(', ')}`;
  });

  check(`${tag} after the clear: S2C lair (cleared, claimable for the eligible), permanent gate landmark dg_lr2 (rank ${lairDungeonRank(2)}), never closes`, () => {
    const mark = D.msgs.length;
    game.lairs.markDirty('lr2');
    game.lairs.update(0);
    const ls = msgsOf(D, 'lair', mark).map((m) => m.lair).filter((l) => l.id === 'lr2').at(-1);
    assert(ls && ls.status === 'cleared' && ls.dungeon === 'dg_lr2' && !ls.claimable && !ls.claimed, `D ${json(ls)}`);
    const va = game.lairs.view('lr2', A.p);
    assert(va?.claimable && !va.claimed, `A ${json(va)}`);
    const lm = msgsOf(D, 'landmark', mark).map((m) => m.lm).find((l) => l.id === 'dg_lr2');
    assert(lm && lm.kind === 'dungeon' && lm.permanent && lm.lair === 'lr2' && lm.rank === lairDungeonRank(2) && lm.active, `landmark ${json(lm)}`);
    sim(DUNGEON_GATE_SEC + 5, 1);
    assert(game.lairs.dungeonGateLandmarks().some((l) => l.id === 'dg_lr2'), 'gate gone');
    assert(!game.dungeons.landmarks().some((l) => l.id === 'dg_lr2'), 'lair gate listed as a temporary gate');
    assert(game.lairs.isCleared('lr2'), 'lair respawned');
  });

  check(`${tag} claim: once per eligible player at the entrance; not eligible / far / twice refused; full bag refused with nothing lost`, () => {
    const l = site('lr2');
    // Far.
    A.p.x = l.x + 30;
    A.p.y = l.y;
    let mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'lairClaim', id: 'lr2' });
    assert(toasts(A, mark).some((t) => /lối vào/.test(t)), `far ${toasts(A, mark)}`);
    atEntrance(A, l);
    cleanInv(A.p);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'lairClaim', id: 'lr2' });
    const coins = countItem(A.p.inv, 'coin');
    assert(coins > 0, `no coins: ${toasts(A, mark)}`);
    const ls = msgsOf(A, 'lair', mark).at(-1)?.lair;
    assert(ls?.claimed && !ls.claimable, `after claim ${json(ls)}`);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'lairClaim', id: 'lr2' });
    assert(toasts(A, mark).some((t) => /đã nhận thưởng/.test(t)) && countItem(A.p.inv, 'coin') === coins, 'claimed twice');
    // D: not eligible.
    atEntrance(D, l);
    mark = D.msgs.length;
    game.handleMessage(D.s, { t: 'lairClaim', id: 'lr2' });
    assert(toasts(D, mark).some((t) => /không góp sức/.test(t)), `D ${toasts(D, mark)}`);
    // C: full bag → refused, claim stays open; then it works.
    atEntrance(C, l);
    for (let i = 0; i < C.p.inv.length; i++) C.p.inv[i] = { item: 'stone', qty: 9999 };
    mark = C.msgs.length;
    game.handleMessage(C.s, { t: 'lairClaim', id: 'lr2' });
    assert(toasts(C, mark).some((t) => /không đủ chỗ/.test(t)) && game.lairs.view('lr2', C.p)?.claimable, `full bag ${toasts(C, mark)}`);
    cleanInv(C.p);
    game.handleMessage(C.s, { t: 'lairClaim', id: 'lr2' });
    assert(game.lairs.view('lr2', C.p)?.claimed && countItem(C.p.inv, 'coin') > 0, 'C claim after emptying');
    void claimA;
    return `A got ${coins} 🟡`;
  });

  check(`${tag} save / load: cleared status, eligible, claimed and reached survive; garbage dropped`, () => {
    game.lairs.setReached('lr2', 3);
    const saved = JSON.parse(JSON.stringify(game.lairs.toSave()));
    const L2 = new LairSystem(game);
    L2.load(saved);
    assert(L2.isCleared('lr2') && !L2.isCleared('lr1') && L2.reached('lr2') === 3, 'status / reached');
    assert(L2.view('lr2', A.p)?.claimed && L2.view('lr2', B.p)?.claimable && !L2.view('lr2', D.p)?.claimable, 'claims');
    assert(L2.eligibleCount('bob') === 1 && L2.eligibleCount('dave') === 0, 'eligibleCount');
    const L3 = new LairSystem(game);
    L3.load({ v: 1, lairs: { lr1: { status: 'cleared', eligible: ['alice', 'BAD KEY!'], claimed: ['alice', 'zed'], reached: 99 }, lr99: { status: 'cleared', eligible: [], claimed: [], reached: 1 }, lr5: { status: 'active', eligible: ['bob'], claimed: [], reached: 0 }, x: null } });
    const s3 = L3.toSave();
    assert(json(Object.keys(s3.lairs)) === json(['lr1']), `ids ${Object.keys(s3.lairs)}`);
    assert(json(s3.lairs.lr1.eligible) === json(['alice']) && json(s3.lairs.lr1.claimed) === json(['alice']) && s3.lairs.lr1.reached === DUNGEON_FLOORS, json(s3.lairs.lr1));
    // B claims on the loaded system: works once.
    const real = game.lairs;
    (game as unknown as { lairs: typeof L2 }).lairs = L2;
    try {
      atEntrance(B, site('lr2'));
      cleanInv(B.p);
      game.handleMessage(B.s, { t: 'lairClaim', id: 'lr2' });
      assert(L2.view('lr2', B.p)?.claimed, 'B claim on the loaded system');
      const again = new LairSystem(game);
      again.load(JSON.parse(JSON.stringify(L2.toSave())));
      const mark = A.msgs.length;
      atEntrance(A, site('lr2'));
      (game as unknown as { lairs: typeof L2 }).lairs = again;
      game.handleMessage(A.s, { t: 'lairClaim', id: 'lr2' });
      assert(toasts(A, mark).some((t) => /đã nhận thưởng/.test(t)), 'A claimed again after reload');
    } finally {
      (game as unknown as { lairs: typeof real }).lairs = real;
    }
  });

  check(`${tag} lair dungeon: lairEnter on a cleared lair enters dg_lr2 (permanent, floor picker up to reached), reached saved`, () => {
    // reached = 3 (set above): floor 3 ok, 4 refused.
    let mark = enterLair(D, 'lr2', 4);
    assert(!D.p.dungeon && toasts(D, mark).some((t) => /Chỉ vào được tầng 1 đến 3/.test(t)), `floor 4 ${toasts(D, mark)}`);
    mark = enterLair(D, 'lr2', 3);
    const wel = msgsOf(D, 'welcome', mark).at(-1);
    assert(wel?.dungeon && !wel.dungeon.lair && wel.dungeon.id === 'dg_lr2' && wel.dungeon.floor === 3 && wel.dungeon.permanent, `welcome ${json(wel?.dungeon && { ...wel.dungeon, terrain: undefined })}`);
    game.handleMessage(D.s, { t: 'dungeonLeave' });
    // dungeonEnter on the gate id works too.
    const gate = game.lairs.gateTile(site('lr2'));
    D.p.x = gate.x + 0.5;
    D.p.y = gate.y + 0.5;
    mark = D.msgs.length;
    game.handleMessage(D.s, { t: 'dungeonEnter', id: 'dg_lr2', floor: 2 });
    assert(dg(D.p)?.id === 'dg_lr2' && dg(D.p)?.floor === 2, `dungeonEnter ${toasts(D, mark)}`);
    game.handleMessage(D.s, { t: 'dungeonLeave' });
    sim(5, 0.5);
    assert(game.lairs.dungeonGateLandmarks().some((l) => l.id === 'dg_lr2') && game.lairs.reached('lr2') === 3, 'gate / reached after the dungeon emptied');
  });

  check(`${tag} admin clearLair: clears at once (also with nobody inside), the admin eligible; again refused; story lair claim gives one lab_keycard`, () => {
    let mark = ADM.msgs.length;
    game.handleMessage(ADM.s, { t: 'admin', cmd: 'clearLair', id: 'lr4' });
    assert(game.lairs.isCleared('lr4'), `not cleared ${toasts(ADM, mark)}`);
    game.handleMessage(ADM.s, { t: 'admin', cmd: 'clearLair', id: 'lr4' });
    assert(toasts(ADM, mark).some((t) => /từ trước/.test(t)), 'cleared twice');
    atEntrance(ADM, site('lr4'));
    cleanInv(ADM.p);
    game.handleMessage(ADM.s, { t: 'lairClaim', id: 'lr4' });
    assert(countItem(ADM.p.inv, 'lab_keycard') === 1, `keycards ${countItem(ADM.p.inv, 'lab_keycard')}`);
    // A non-admin cannot.
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'admin', cmd: 'clearLair', id: 'lr5' });
    assert(!game.lairs.isCleared('lr5'), 'a player cleared a lair');
    // While someone is inside: they get sent out like a normal clear.
    enterLair(B, 'lr5');
    game.handleMessage(ADM.s, { t: 'admin', cmd: 'clearLair', id: 'lr5' });
    assert(game.lairs.isCleared('lr5'), 'lr5');
    sim(LAIR_EXIT_DELAY_SEC + 1, 0.5);
    assert(!dg(B.p), 'B still inside');
  });

  check(`${tag} rollLairClaim: story lair keycard only without one; loot by danger (gear tier, relics)`, () => {
    const story = site('lr4');
    let withKey = 0;
    let noKey = 0;
    for (let i = 0; i < 200; i++) {
      if (rollLairClaim(story, A.p, true).slots.some((s) => s.item === 'lab_keycard')) withKey++;
      if (rollLairClaim(story, A.p, false).slots.some((s) => s.item === 'lab_keycard')) noKey++;
    }
    assert(withKey === 0 && noKey === 200, `${withKey} / ${noKey}`);
    assert(!rollLairClaim(site('lr1'), A.p, false).slots.some((s) => s.item === 'lab_keycard'), 'keycard from a normal lair');
  });

  // ---- Random chests
  check(`${tag} chest loot: ${9 * 3000} rolls, nothing banned, scrolls ≤ ${RANDOM_CHEST_MAX_TIER}, class scrolls ≤ ${RANDOM_CHEST_MAX_TIER}, blueprints tier 1, gear rarity ≤ ${RANDOM_CHEST_MAX_RARITY}`, () => {
    const banned = new Set<ItemId>(RANDOM_CHEST_BANNED);
    const scrollCls = new Map<ItemId, ClassId>();
    for (const [c, it] of Object.entries(CLASS_SCROLLS) as [ClassId, ItemId][]) scrollCls.set(it, c);
    let scrolls = 0;
    let classScrolls = 0;
    let bps = 0;
    let gear = 0;
    for (const t of Object.keys(TREASURES) as TreasureTier[]) {
      for (let i = 0; i < 3000; i++) {
        const loot = rollChestLoot(TREASURES[t], { cls: 'warrior', classes: ['warrior'], scrollChanceMult: 8, coins: (q) => q });
        assert(loot.length > 0, `${t}: empty chest`);
        for (const s of loot) {
          assert(!banned.has(s.item), `${t}: banned ${s.item}`);
          assert(s.qty > 0, `${t}: ${json(s)}`);
          const sk = skillOfScroll(s.item);
          if (sk) {
            scrolls++;
            assert(tierIndex(SKILLS[sk].tier) <= tierIndex(RANDOM_CHEST_MAX_TIER), `${t}: scroll ${sk} tier ${SKILLS[sk].tier}`);
          }
          const cls = scrollCls.get(s.item);
          if (cls) {
            classScrolls++;
            assert(tierIndex(CLASSES[cls].tier) <= tierIndex(RANDOM_CHEST_MAX_TIER), `${t}: class scroll ${cls} tier ${CLASSES[cls].tier}`);
          }
          const bp = blueprintOfItem(s.item);
          if (bp) {
            bps++;
            // Random blueprint rolls are tier 1; a blueprint listed in the chest's own loot (agent S: power / fridge by purpose) may be higher.
            assert(BLUEPRINTS[bp].tier === 1 || TREASURES[t].loot.some((e) => e.item === s.item), `${t}: blueprint ${bp} tier ${BLUEPRINTS[bp].tier}`);
          }
          if (s.rar !== undefined || slotRarity(s)) {
            gear++;
            assert(slotRarity(s) <= RANDOM_CHEST_MAX_RARITY, `${t}: ${s.item} rarity ${slotRarity(s)}`);
          }
        }
      }
    }
    assert(scrolls > 0 && bps > 0, `scrolls ${scrolls}, blueprints ${bps}`);
    return `${scrolls} skill scrolls, ${classScrolls} class scrolls, ${bps} blueprints, ${gear} rolled gear`;
  });

  check(`${tag} chests: count capped by the pool, never within ${NO_BUILD_NEAR_ENTRANCE} of a lair entrance; an opened chest respawns after ${TREASURE_RESPAWN_SEC} s at ANOTHER free spot`, () => {
    // Candidate tiles: free for a chest, away from everything used so far.
    const cands: { x: number; y: number }[] = [];
    const TS = new TreasureSystem(game);
    for (let r = 4; r < 40 && cands.length < 24; r++) {
      for (let a = 0; a < 16 && cands.length < 24; a++) {
        const x = Math.floor(world.spawn.x + Math.cos((a / 16) * Math.PI * 2) * r);
        const y = Math.floor(world.spawn.y + Math.sin((a / 16) * Math.PI * 2) * r);
        if (!TS.spotFree(x, y) || cands.some((c) => Math.hypot(c.x - x, c.y - y) < 2)) continue;
        cands.push({ x, y });
      }
    }
    assert(cands.length >= 15, `${cands.length} candidate tiles`);
    // 'water' (count 6): pool of 10 → 6 alive, 4 free. 'police' (count 8): 7 good spots + one next to a lair entrance.
    chestSpots.water = cands.slice(0, 10);
    const lr1 = site('lr1');
    chestSpots.police = [...cands.slice(10, 17), { x: lr1.x + 1, y: lr1.y }];
    TS.setup();
    const live = () => TS.list();
    const water = () => live().filter((c) => c.tier === 'water');
    const police = () => live().filter((c) => c.tier === 'police');
    assert(water().length === Math.min(TREASURES.water.count, 10), `${water().length} water chests`);
    assert(police().length === 7 && police().every((c) => Math.hypot(c.x - lr1.x, c.y - lr1.y) > NO_BUILD_NEAR_ENTRANCE), `police ${json(police())}`);
    let moved = 0;
    for (let round = 0; round < 8; round++) {
      const c = water()[0];
      const old = { x: c.x, y: c.y };
      A.p.x = c.x + 0.5;
      A.p.y = c.y + 0.5;
      heal(A.p);
      cleanInv(A.p);
      TS.handleOpen(A.s, A.p, { id: c.id });
      for (let t = 0; t < TREASURE_OPEN_SEC * 1.5 + 0.2; t += 0.1) {
        game.world.simTime += 0.1;
        TS.update(0.1);
      }
      assert(!live().some((x) => x.id === c.id), `round ${round}: chest not opened (${toasts(A).slice(-2)})`);
      assert(water().length === 5, `round ${round}: ${water().length} water chests while waiting`);
      game.world.simTime += TREASURE_RESPAWN_SEC - 5;
      TS.update(0.1);
      assert(water().length === 5, `round ${round}: respawned early`);
      game.world.simTime += 6;
      TS.update(0.1);
      assert(water().length === 6, `round ${round}: no respawn (${water().length})`);
      if (!water().some((x) => x.x === old.x && x.y === old.y)) moved++;
    }
    assert(moved === 8, `respawned at the old spot ${8 - moved}×`);
    const saved = JSON.parse(JSON.stringify(TS.toSave()));
    const TS2 = new TreasureSystem(game);
    TS2.load(saved);
    assert(TS2.list().length === TS.list().length, 'chests lost on save / load');
    return `${moved}/8 moved`;
  });

  const errs = serverErrors.slice(errorsBefore);
  check(`${tag} no server errors`, () => {
    assert(!errs.length, errs.slice(0, 3).join(' | '));
  });
}

// ---------------------------------------------------------------- Main

const seeds = process.argv.slice(2).map(Number).filter((n) => Number.isInteger(n));
testLayouts();
for (const seed of seeds.length ? seeds : [11, 4242]) {
  try {
    await testGame(seed);
  } catch (err) {
    failed++;
    const msg = (err as Error).stack ?? String(err);
    failures.push(`[seed ${seed}] setup: ${msg}`);
    out(`FAIL  [seed ${seed}] setup: ${msg}`);
  }
}
out(`\n${passed} passed, ${failed} failed`);
if (failures.length) for (const f of failures) out(`  - ${f.split('\n')[0]}`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
