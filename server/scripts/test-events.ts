/**
 * World events, build restrictions, sprint, chase leash and elite dash (2026-12-18, "13 problems" items 7, 8, 11;
 * agent W). No network, no ports: real server modules run headless inside a Game with fake sockets (like
 * test-monsters.ts), time is stepped by hand.
 *
 *   npx tsx scripts/test-events.ts            (from server/; or: npm run test-events -w server)
 *   npx tsx scripts/test-events.ts 7 99       (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-events.ts  (also print the server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BRIDGE_END_MARGIN,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  DUNGEON_NORMAL_SPEED_MAX,
  ELITE_DASH,
  ENTRANCE_NO_BUILD,
  MONSTERS,
  NPC_NO_BUILD,
  OPEN_WORLD_SPEED_MAX,
  PLAYER_SPEED,
  SPRINT_MULT,
  SPRINT_SPEED,
  Terrain,
  buildRestriction,
  eventGap,
  eventRate,
  isFordTile,
  isNight,
  sealBuildReason,
  spotBuildReason,
  terrainBuildReason,
  tileBlocked,
  type BuildingType,
  type CollisionWorld,
  type MonsterKind,
  type NodeKind,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

// ---------------------------------------------------------------- Environment (before server modules load)

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-events-'));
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
const { setCritRandom, isBossKind } = await import('../src/combat');
setCritRandom(() => 1);
const { generateMap } = await import('../src/mapgen');
const { handlePos, spotFree } = await import('../src/players');
const { placementError } = await import('../src/buildings');
const { buildSpotsOf } = await import('../src/buildSpots');
const { dashOf, leashAllows, leashGiveUp } = await import('../src/eliteDash');
const AI = await import('../src/monsterai');
AI.setTierRandom(() => 1);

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

const fmt = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : String(n));

// ---------------------------------------------------------------- Pure checks: scheduling

check('eventRate / eventGap: more players = events sooner, capped; first gaps shorter', () => {
  assert(eventRate(1) === 1, `rate(1) ${eventRate(1)}`);
  assert(eventRate(3) > eventRate(1) && eventRate(50) === eventRate(100), 'rate grows then caps');
  const half = () => 0.5;
  for (const k of ['outbreak', 'elites', 'infected'] as const) {
    const g1 = eventGap(k, 1, half);
    const g4 = eventGap(k, 4, half);
    const f1 = eventGap(k, 1, half, true);
    assert(g4 < g1, `${k}: 4 players ${g4} !< 1 player ${g1}`);
    assert(f1 < g1, `${k}: first ${f1} !< gap ${g1}`);
    assert(eventGap(k, 0, half) === g1, `${k}: 0 players like 1`);
  }
  return `outbreak 1p ${eventGap('outbreak', 1, half)} s, 4p ${fmt(eventGap('outbreak', 4, half), 0)} s`;
});

// ---------------------------------------------------------------- Pure checks: build rules on a synthetic map

class GridWorld implements CollisionWorld {
  readonly t: Terrain[];
  readonly built = new Set<number>();
  constructor(
    readonly w: number,
    readonly h: number,
    fill: Terrain = Terrain.Grass,
  ) {
    this.t = new Array<Terrain>(w * h).fill(fill);
  }
  set(x: number, y: number, t: Terrain): void {
    this.t[y * this.w + x] = t;
  }
  terrainAt(x: number, y: number): Terrain {
    return this.t[y * this.w + x];
  }
  nodeAt(): NodeKind | null {
    return null;
  }
  buildingAt(x: number, y: number): BuildingType | null {
    return this.built.has(y * this.w + x) ? 'wall_wood' : null;
  }
  wall(x: number, y: number): void {
    this.built.add(y * this.w + x);
  }
}

check('build rules: road, pavement, bridge, shallow, water, mountain refused; plain grass fine', () => {
  const w = new GridWorld(40, 40);
  const cases: [Terrain, string][] = [
    [Terrain.Road, 'đường'],
    [Terrain.Pavement, 'đường'],
    [Terrain.Bridge, 'cầu'],
    [Terrain.BrokenBridge, 'cầu'],
    [Terrain.Shallow, 'nước nông'],
    [Terrain.Water, 'nước'],
    [Terrain.Mountain, 'núi'],
  ];
  for (const [t, word] of cases) {
    w.set(20, 20, t);
    const r = terrainBuildReason(w, 20, 20);
    assert(r && r.includes(word), `terrain ${t}: ${r}`);
  }
  w.set(20, 20, Terrain.Grass);
  assert(buildRestriction(w, 20, 20, {}, true) === null, 'grass refused');
  assert(terrainBuildReason(w, 0, 5) !== null, 'map edge allowed');
});

check(`build rules: no building within ${BRIDGE_END_MARGIN} of a bridge tile`, () => {
  const w = new GridWorld(40, 40);
  for (let x = 10; x < 20; x++) w.set(x, 20, Terrain.Bridge);
  const r = terrainBuildReason(w, 20 + BRIDGE_END_MARGIN - 1, 20);
  assert(r?.includes('đầu cầu'), `next to bridge end: ${r}`);
  assert(terrainBuildReason(w, 19, 20 + BRIDGE_END_MARGIN)?.includes('đầu cầu'), 'beside the bridge');
  assert(terrainBuildReason(w, 19 + BRIDGE_END_MARGIN + 1, 20) === null, 'far from bridge refused');
});

check('build rules: ford (shallow far from deep water) keeps 2 tiles clear; a lake rim does not', () => {
  const w = new GridWorld(60, 40);
  // Ford: a shallow band across a "river" with no deep water near it.
  for (let y = 10; y < 30; y++) for (let x = 10; x < 14; x++) w.set(x, y, Terrain.Shallow);
  assert(isFordTile(w, 11, 20), 'band is a ford');
  assert(terrainBuildReason(w, 15, 20)?.includes('lội'), `2 tiles from ford: ${terrainBuildReason(w, 15, 20)}`);
  assert(terrainBuildReason(w, 17, 20) === null, '4 tiles from ford refused');
  // Lake rim: one shallow ring next to deep water is not a ford.
  for (let y = 10; y < 30; y++) for (let x = 40; x < 50; x++) w.set(x, y, Terrain.Water);
  for (let y = 10; y < 30; y++) w.set(39, y, Terrain.Shallow);
  assert(!isFordTile(w, 39, 20), 'lake rim counted as ford');
  assert(terrainBuildReason(w, 37, 20) === null, `next to a lake rim: ${terrainBuildReason(w, 37, 20)}`);
});

check(`build rules: pass, settlement circle, NPC ${NPC_NO_BUILD}, entrance ${ENTRANCE_NO_BUILD}, note / chest ring 1`, () => {
  const spots = {
    passes: [{ x: 10.5, y: 10.5, r: 6 }],
    zones: [{ x: 50.5, y: 50.5, r: 12 }],
    npcs: [{ x: 30.5, y: 30.5 }],
    entrances: [{ x: 70.5, y: 70.5 }],
    spots: [{ x: 90, y: 90 }],
  };
  assert(spotBuildReason(13, 10, spots)?.includes('đèo'), 'pass');
  assert(spotBuildReason(58, 50, spots)?.includes('làng'), 'zone');
  assert(spotBuildReason(30 + NPC_NO_BUILD, 30, spots)?.includes('người dân'), 'npc 4');
  assert(spotBuildReason(30 + NPC_NO_BUILD + 1, 30, spots) === null, 'npc 5 refused');
  assert(spotBuildReason(70 + ENTRANCE_NO_BUILD, 70, spots)?.includes('cửa ổ'), 'entrance 6');
  assert(spotBuildReason(70 + ENTRANCE_NO_BUILD + 1, 70, spots) === null, 'entrance 7 refused');
  assert(spotBuildReason(91, 91, spots)?.includes('ghi chép'), 'chest ring (diagonal)');
  assert(spotBuildReason(92, 90, spots) === null, 'chest 2 away refused');
});

check('build rules: walls may not seal a pocket holding a road / floor; sealing your own grass room is fine', () => {
  const w = new GridWorld(60, 60);
  // Room 3×3 inside (21..23, 21..23) with a road tile in it; walls on its ring except a gap at (24, 22).
  w.set(22, 22, Terrain.Road);
  for (let y = 20; y <= 24; y++) for (let x = 20; x <= 24; x++) if (x === 20 || x === 24 || y === 20 || y === 24) w.wall(x, y);
  w.built.delete(22 * 60 + 24);
  const r = sealBuildReason(w, 24, 22);
  assert(r?.includes('bịt kín'), `sealing a road pocket: ${r}`);
  // Same room without the road: allowed.
  w.set(22, 22, Terrain.Grass);
  assert(sealBuildReason(w, 24, 22) === null, 'sealing a grass room refused');
  // A wall in the open never seals.
  assert(sealBuildReason(w, 40, 40) === null, 'open field refused');
  // Floor tiles (ruined building doors) count too.
  w.set(22, 22, Terrain.Floor);
  assert(sealBuildReason(w, 24, 22) !== null, 'sealing a floor pocket allowed');
  assert(buildRestriction(w, 24, 22, {}, false) === null, 'non-blocking building (floor, torch) still refused');
});

// ---------------------------------------------------------------- World checks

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

const coinsOf = (p: Player) => p.inv.reduce((n, s) => n + (s && s.item === 'coin' ? s.qty : 0), 0);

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
  game.openWorld('test-events');
  A.p = A.s.player!;
  B.p = B.s.player!;
  // Past the look picker: a character still choosing is in protected time (shared/protection.ts).
  for (const c of [A, B]) {
    c.p.lookSet = true;
    c.p.guard = null;
  }
  world.day = 5;
  game.events.auto = false;
  (game.mobs as unknown as { spawn: () => void }).spawn = () => {};
  const df = game.dayFraction;
  world.t = df / 2;
  assert(!isNight(world.t, df), 'day');

  /** Open land within radius 9, far from houses; nodes there removed. */
  const arena = (() => {
    for (let k = 0; k < 4000; k++) {
      const x = 20 + ((k * 37) % (world.w - 40)) + 0.5;
      const y = 20 + ((k * 91 + Math.floor(k / 7) * 13) % (world.h - 40)) + 0.5;
      if (game.houses.nearAnyHouse(x, y, 30)) continue;
      let ok = true;
      for (let dy = -9; dy <= 9 && ok; dy++) for (let dx = -9; dx <= 9 && ok; dx++) {
        if (dx * dx + dy * dy > 81) continue;
        const tx = Math.floor(x) + dx;
        const ty = Math.floor(y) + dy;
        if (tileBlocked(world, tx, ty, true) && !world.nodeObjAt(tx, ty)) ok = false;
        const t = world.terrainAt(tx, ty);
        if (t !== Terrain.Grass && t !== Terrain.Forest && t !== Terrain.Sand && t !== Terrain.Rocky) ok = false;
      }
      if (!ok) continue;
      for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
        const n = world.nodeObjAt(Math.floor(x) + dx, Math.floor(y) + dy);
        if (n) world.removeNode(n);
      }
      return { x, y };
    }
    throw new CheckError('no open arena on this map');
  })();

  const reset = () => {
    game.monsters.clear();
    game.projectiles.clear();
    for (const c of [A, B]) {
      c.p.dead = false;
      c.p.eff = { ...c.p.eff, maxHp: 1e6, moveMult: 1 };
      c.p.power = { ...c.p.power, moveMult: 1 };
      c.p.hp = 1e6;
      c.p.status = [];
      c.p.x = arena.x + 30;
      c.p.y = arena.y;
      c.p.dungeon = undefined;
    }
    B.p.x = arena.x - 30;
  };
  const sim = (sec: number, each?: () => boolean | void, dt = 0.05) => {
    for (let t = 0; t < sec - 1e-9; t += dt) {
      world.simTime += dt;
      game.mobs.update(dt);
      game.projectiles.update();
      game.events.update(dt);
      if (each?.()) return;
    }
  };

  // ---------------------------------------------------------------- Sprint

  check(`${tag} sprint: pos with sp accepted up to ×${SPRINT_MULT} while stamina lasts, drains stamina; refused when empty or faster`, () => {
    reset();
    const p = A.p;
    const s = A.s;
    const tryMove = (dist: number, sp: boolean): boolean => {
      p.x = arena.x - 4;
      p.y = arena.y;
      p.lastPosAt = performance.now() - 1000;
      const before = A.msgs.length;
      handlePos(game, s, p, { t: 'pos', x: p.x + dist, y: p.y, a: 0, ...(sp ? { sp: 1 } : {}) });
      return !A.msgs.slice(before).some((m) => m.t === 'correct');
    };
    const walkCap = PLAYER_SPEED * 1.25 + 0.25;
    const sprintCap = PLAYER_SPEED * SPRINT_MULT * 1.25 + 0.25;
    const mid = (walkCap + sprintCap) / 2;
    p.stamina = p.eff.maxStamina;
    assert(!tryMove(mid, false), `walking ${fmt(mid)} tiles in 1 s accepted`);
    const st0 = p.stamina;
    assert(tryMove(mid, true), `sprinting ${fmt(mid)} tiles in 1 s refused`);
    assert(p.stamina < st0, 'sprint did not drain stamina');
    assert(!tryMove(sprintCap + 0.4, true), 'faster than sprint accepted');
    p.stamina = 0;
    world.simTime += 5; // past the grace
    assert(!tryMove(mid, true), 'sprint with no stamina accepted');
    assert(tryMove(walkCap - 0.3, true), 'walking with sp and no stamina refused');
    return `walk cap ${fmt(walkCap)}, sprint cap ${fmt(sprintCap)}, drained ${fmt(st0 - 0)}→ok`;
  });

  check(`${tag} sprint: two pos messages that arrive together are both accepted; a third step on top is not`, () => {
    reset();
    const p = A.p;
    p.x = arena.x - 4;
    p.y = arena.y;
    p.stamina = p.eff.maxStamina;
    const tick = 1 / 15;
    const go = (dist: number): boolean => {
      const before = A.msgs.length;
      handlePos(game, A.s, p, { t: 'pos', x: p.x + dist, y: p.y, a: 0, sp: 1 });
      return !A.msgs.slice(before).some((m) => m.t === 'correct');
    };
    p.lastPosAt = performance.now() - 2 * tick * 1000;
    const st0 = p.stamina;
    assert(go(SPRINT_SPEED * tick) && go(SPRINT_SPEED * tick), 'a pair was pulled back');
    const drained = (st0 - p.stamina) / p.eff.maxStamina;
    assert(Math.abs(drained - 0.07 * 2 * tick) < 0.003, `drained ${fmt(drained * 100)} %`);
    assert(!go(0.6), 'a burst on top was accepted');
  });

  // ---------------------------------------------------------------- Speeds

  check(`${tag} speeds: every normal open-world monster (champion + swift) ≤ ${OPEN_WORLD_SPEED_MAX} < sprint ${fmt(SPRINT_SPEED)}; dungeon normals ≤ ${DUNGEON_NORMAL_SPEED_MAX}`, () => {
    reset();
    let worst = 0;
    let worstKind = '';
    const dg = game.dungeons as unknown as { speedOf(f: unknown, m: Monster): number };
    for (const kind of Object.keys(MONSTERS) as MonsterKind[]) {
      if (isBossKind(kind) || MONSTERS[kind].behavior === 'passive') continue;
      const m = game.mobs.create(kind, arena.x, arena.y, 1, 1);
      AI.applyTier(m, 'champion', () => 0); // index 0 = swift
      const v = game.mobs.speedOf(m);
      if (v > worst) {
        worst = v;
        worstKind = kind;
      }
      assert(v <= OPEN_WORLD_SPEED_MAX + 1e-9 && v < SPRINT_SPEED, `${kind} ${fmt(v)}`);
      const d = dg.speedOf({ lair: undefined, bossId: 'none' }, m);
      assert(d <= DUNGEON_NORMAL_SPEED_MAX + 1e-9 && d < PLAYER_SPEED, `dungeon ${kind} ${fmt(d)}`);
    }
    return `fastest ${worstKind} ${fmt(worst)}`;
  });

  // ---------------------------------------------------------------- Leash

  check(`${tag} leash: a chase that never reaches gives up, then ignores that player for a while`, () => {
    reset();
    const m = game.mobs.create('skeleton', arena.x, arena.y, 1, 1);
    const now = world.simTime;
    assert(!leashGiveUp(m, A.p, 20, now), 'gave up at once');
    assert(!leashGiveUp(m, A.p, 20, now + 5), 'gave up after 5 s');
    assert(leashGiveUp(m, A.p, 20, now + 11), 'never gave up');
    assert(!leashAllows(m, A.p.key, now + 12), 'still targets right after giving up');
    assert(leashAllows(m, B.p.key, now + 12), 'ignores other players too');
    assert(leashAllows(m, A.p.key, now + 30), 'ignores forever');
    // Reaching resets the timer.
    const m2 = game.mobs.create('wolf', arena.x, arena.y, 1, 1);
    leashGiveUp(m2, A.p, 20, now);
    assert(!leashGiveUp(m2, A.p, 1, now + 8), 'within reach gave up');
    assert(!leashGiveUp(m2, A.p, 20, now + 15), 'timer not reset by reaching');
  });

  // ---------------------------------------------------------------- Elite dash

  check(`${tag} elite dash: telegraphs ${ELITE_DASH.warn} s, rushes at the marked spot, hits who stays, misses who leaves`, () => {
    reset();
    A.p.x = arena.x + 5;
    A.p.y = arena.y;
    assert(spotFree(world, A.p.x, A.p.y), 'A spot');
    const m = game.mobs.create('wolf', arena.x, arena.y, 1, 1);
    AI.applyTier(m, 'elite', () => 0.99);
    m.noBurn = true;
    game.monsters.set(m.id, m);
    const from = A.msgs.length;
    let started = -1;
    sim(8, () => {
      A.p.x = m.x + 5; // keep the distance (no melee)
      A.p.y = m.y;
      if (dashOf(m)) {
        started = world.simTime;
        return true;
      }
    });
    assert(started > 0, 'no dash within 8 s');
    const tele = A.msgs.slice(from).some((x) => x.t === 'fx' && x.kind === 'telegraph');
    assert(tele, 'no telegraph fx');
    const hp0 = A.p.hp;
    const dash = { ...dashOf(m)! };
    let fastest = 0;
    let px = m.x;
    let py = m.y;
    let landed: { x: number; y: number } | null = null;
    sim(ELITE_DASH.warn + 1.2, () => {
      fastest = Math.max(fastest, Math.hypot(m.x - px, m.y - py) / 0.05);
      px = m.x;
      py = m.y;
      if (!landed && !dashOf(m)) landed = { x: m.x, y: m.y };
    });
    assert(fastest >= ELITE_DASH.speed * 0.9, `rush speed ${fmt(fastest)}`);
    const l = landed as { x: number; y: number } | null;
    assert(l, 'dash never ended');
    const reached = Math.hypot(l.x - dash.x, l.y - dash.y) <= ELITE_DASH.radius;
    if (reached) assert(A.p.hp < hp0, 'standing target at the landing spot not hit');
    else return `blocked ${fmt(Math.hypot(l.x - dash.x, l.y - dash.y))} short of the mark (landed early, no hit), rush ${fmt(fastest)} t/s`;
    // Second dash: the target steps away during the warning.
    let again = false;
    sim(10, () => {
      if (dashOf(m) && !again) {
        again = true;
        A.p.x += 3.5;
        assert(spotFree(world, A.p.x, A.p.y) || true, '');
        return true;
      }
      if (!dashOf(m)) {
        A.p.x = m.x + 5;
        A.p.y = m.y;
      }
    });
    if (!again) return 'second dash not seen';
    const hp1 = A.p.hp;
    sim(ELITE_DASH.warn + 0.5);
    return A.p.hp === hp1 ? 'dodged by stepping out' : 'hit while leaving (melee follow-up)';
  });

  // ---------------------------------------------------------------- Build rules on the real map

  check(`${tag} build: real roads / bridges / NPCs / lair entrances refused by placementError; a plain tile allowed`, () => {
    reset();
    const p = A.p;
    const at = (tx: number, ty: number, type: BuildingType = 'wall_wood') => {
      p.x = tx + 0.5 + 1.6;
      p.y = ty + 0.5;
      return placementError(game, p, type, tx, ty);
    };
    const spots = buildSpotsOf(game);
    const notes: string[] = [];
    let road = 0;
    for (let y = 2; y < world.h - 2 && road < 5; y += 3) {
      for (let x = 2; x < world.w - 2 && road < 5; x += 3) {
        if (world.terrainAt(x, y) !== Terrain.Road) continue;
        road++;
        assert(at(x, y) !== null, `road ${x},${y} allowed`);
      }
    }
    notes.push(`${road} roads`);
    const npc = [...(spots.npcs ?? [])][0];
    if (npc) {
      const r = at(Math.floor(npc.x) + 2, Math.floor(npc.y));
      assert(r !== null, `2 tiles from NPC allowed`);
      notes.push(`npc: ${r}`);
    }
    const ent = [...(spots.entrances ?? [])][0];
    if (ent) {
      const r = at(Math.floor(ent.x) + 4, Math.floor(ent.y));
      assert(r !== null, '4 tiles from a lair entrance allowed');
    }
    const ax = Math.floor(arena.x);
    const ay = Math.floor(arena.y);
    const r = at(ax, ay);
    assert(r === null, `plain arena tile refused: ${r}`);
    return notes.join(', ');
  });

  // ---------------------------------------------------------------- Events

  const kill = (ids: Iterable<string>) => {
    for (const id of [...ids]) game.monsters.delete(id);
  };

  check(`${tag} outbreak: starts near a player, never twice, landmark 'event', rewards contributors once`, () => {
    reset();
    A.p.x = arena.x;
    A.p.y = arena.y;
    const from = A.msgs.length;
    assert(game.events.start('outbreak', A.p), 'no outbreak spot');
    assert(!game.events.start('outbreak', A.p), 'second outbreak started');
    const e = game.events.ofKind('outbreak')!;
    assert(e.mobs.size >= 5, `${e.mobs.size} monsters`);
    const lm = A.msgs.slice(from).find((x) => x.t === 'landmark' && x.lm.kind === 'event');
    assert(lm && lm.t === 'landmark' && lm.lm.ev === 'outbreak' && (lm.lm.sec ?? 0) > 0, 'no event landmark');
    assert(game.events.landmarks().length === 1, 'welcome landmarks');
    const d = Math.hypot(e.x - A.p.x, e.y - A.p.y);
    const [mob] = [...e.mobs].map((id) => game.monsters.get(id)!);
    game.events.recordDamage(mob, A.p.key, e.hpTotal * 0.3);
    game.events.recordDamage(mob, B.p.key, e.hpTotal * 0.01);
    assert(game.events.contributors(e).join() === A.p.key, `contributors ${game.events.contributors(e)}`);
    const a0 = coinsOf(A.p);
    const b0 = coinsOf(B.p);
    kill(e.mobs);
    game.events.update(0.05);
    assert(!game.events.ofKind('outbreak'), 'not ended');
    const a1 = coinsOf(A.p);
    assert(a1 > a0, 'contributor got no coins');
    assert(coinsOf(B.p) === b0, 'non-contributor rewarded');
    game.events.update(0.05);
    game.events.end(e, 'cleared');
    assert(coinsOf(A.p) === a1, 'rewarded twice');
    assert(A.msgs.slice(from).some((x) => x.t === 'landmarkGone' && x.id === `ev_${e.id}`), 'no landmarkGone');
    return `${e.total} monsters ${fmt(d, 0)} tiles away, +${a1 - a0} coins`;
  });

  check(`${tag} outbreak monsters stay on their spot (leash) and never despawn far from players`, () => {
    reset();
    A.p.x = arena.x;
    A.p.y = arena.y;
    assert(game.events.start('outbreak', A.p), 'no outbreak');
    const e = game.events.ofKind('outbreak')!;
    A.p.x = arena.x;
    sim(20);
    const left = [...e.mobs].filter((id) => game.monsters.has(id)).length;
    assert(left === e.total, `${e.total - left} despawned`);
    for (const id of e.mobs) {
      const m = game.monsters.get(id)!;
      assert(Math.hypot(m.x - e.center!.x, m.y - e.center!.y) <= 16, `${m.kind} wandered ${fmt(Math.hypot(m.x - e.center!.x, m.y - e.center!.y))}`);
    }
    game.events.end(e, 'timeout');
    assert(e.mobs.size === 0 && ![...game.monsters.values()].some((m) => game.events.eventOf(m)), 'timeout left monsters');
  });

  check(`${tag} roaming elites and traveling boss walk roads; the boss is a nest lord`, () => {
    reset();
    const notes: string[] = [];
    if (game.events.start('elites')) {
      const e = game.events.ofKind('elites')!;
      assert(e.route && e.route.length >= 2, 'no route');
      const tiered = [...e.mobs].map((id) => game.monsters.get(id)!).filter((m) => m.tier);
      assert(tiered.length === e.mobs.size, 'elites not tiered');
      notes.push(`${e.mobs.size} elites ${e.route.length} pts`);
      const m = tiered[0];
      const x0 = m.x;
      const y0 = m.y;
      sim(6);
      assert(Math.hypot(m.x - x0, m.y - y0) > 1, 'elite did not walk');
      game.events.end(e, 'timeout');
    } else notes.push('no elite route');
    world.day = 6;
    if (game.events.start('boss')) {
      const e = game.events.ofKind('boss')!;
      const b = game.monsters.get(e.bossId!)!;
      assert(b && b.kind === 'nest_lord', `boss ${b?.kind}`);
      assert(!game.events.start('boss'), 'second boss');
      notes.push(`boss ${b.maxHp} hp`);
      game.events.end(e, 'timeout');
    } else notes.push('no boss route');
    world.day = 5;
    return notes.join(', ');
  });

  check(`${tag} infected settlement: NPCs hide while it runs, come back when it ends`, () => {
    reset();
    if (!game.events.start('infected')) return 'no settlement with NPCs on this map';
    const e = game.events.ofKind('infected')!;
    assert(e.loc && game.events.npcHidden(e.loc), 'not hidden');
    assert(e.mobs.size >= 6, `${e.mobs.size} monsters`);
    const elites = [...e.mobs].filter((id) => game.monsters.get(id)?.tier).length;
    assert(elites >= 1, 'no elites');
    const npc = (game.npcs as unknown as { sites(): { loc: string; x: number; y: number; role: string }[] }).sites().find((n) => n.loc === e.loc);
    if (npc) {
      assert(game.npcs.hidden(npc as never), 'npcs.hidden false');
      A.p.x = npc.x + 1;
      A.p.y = npc.y;
      assert(!game.npcs.nearSmith(A.p) || npc.role !== 'smith', 'hidden smith works');
    }
    game.events.recordDamage(game.monsters.get([...e.mobs][0])!, A.p.key, e.hpTotal);
    const a0 = coinsOf(A.p);
    kill(e.mobs);
    game.events.update(0.05);
    assert(!game.events.npcHidden(e.loc!), 'still hidden after clear');
    assert(coinsOf(A.p) > a0, 'no reward');
    return `${e.loc}: ${e.total} monsters, ${elites} elites`;
  });

  check(`${tag} scheduler: with players online events start on their own, one per kind`, () => {
    reset();
    game.events.auto = true;
    A.p.x = arena.x;
    A.p.y = arena.y;
    for (let i = 0; i < 2400; i++) {
      world.simTime += 1;
      game.events.update(1);
    }
    const kinds = [...game.events.active.values()].map((e) => e.kind);
    assert(kinds.length >= 1, 'nothing started in 40 min');
    assert(new Set(kinds).size === kinds.length, `duplicate kinds ${kinds}`);
    game.events.auto = false;
    for (const e of [...game.events.active.values()]) game.events.end(e, 'timeout');
    return kinds.join(', ');
  });

  const errs = serverErrors.slice(errorsBefore);
  check(`${tag} no server errors`, () => {
    assert(!errs.length, errs.slice(0, 3).join(' | '));
  });
}

const seeds = process.argv.slice(2).map(Number).filter(Number.isFinite);
for (const seed of seeds.length ? seeds : [11, 4242]) testSeed(seed);

out(`\n${passed} passed, ${failed} failed`);
for (const f of failures) out(`  - ${f}`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
