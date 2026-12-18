/**
 * Monster archetypes, tiers, ecology and boss phases (RPG overhaul 2026-12-18; server/src/monsterai.ts).
 * No network, no ports: the real server modules run headless inside a Game with fake sockets (like test-rules.ts),
 * and time is stepped by hand (monsters + projectiles only; random spawns and nests are switched off).
 *
 *   npx tsx scripts/test-monsters.ts            (from server/; or: npm run test-monsters -w server)
 *   npx tsx scripts/test-monsters.ts 7 99       (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-monsters.ts  (also print the server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  MONSTERS,
  MONSTER_ECOLOGY,
  MONSTER_TIERS,
  isNight,
  tierChance,
  tileBlocked,
  type MonsterKind,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

// ---------------------------------------------------------------- Environment (before server modules load)

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-monsters-'));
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
const { damageMonster, setCritRandom } = await import('../src/combat');
setCritRandom(() => 1);
const { generateMap } = await import('../src/mapgen');
const { findFreeSpot, spotFree } = await import('../src/players');
const { monsterState } = await import('../src/monsters');
const { applyStatus } = await import('../src/status');
const AI = await import('../src/monsterai');
AI.setTierRandom(() => 1); // spawns never tiered unless a test asks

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

/** Deterministic random numbers (tier / ecology statistics). */
function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- Pure checks (no world)

check('tiers: roll rates follow tierChance; nest guards at half; elite / champion multiply hp, damage, speed, add mods', () => {
  const N = 40000;
  const notes: string[] = [];
  for (const [day, floor] of [[1, 0], [6, 0], [10, 3]] as const) {
    const r = rng(day * 31 + floor);
    let e = 0;
    let c = 0;
    for (let i = 0; i < N; i++) {
      const t = AI.rollTier(day, floor, r);
      if (t === 'elite') e++;
      else if (t === 'champion') c++;
    }
    const want = tierChance(day, floor);
    const tol = (p: number) => 4 * Math.sqrt((p * (1 - p)) / N) + 1e-4;
    assert(Math.abs(e / N - want.elite) <= tol(want.elite), `day ${day} floor ${floor}: elite ${fmt((e / N) * 100, 2)}% want ${fmt(want.elite * 100, 2)}%`);
    assert(Math.abs(c / N - want.champion) <= tol(want.champion), `day ${day} floor ${floor}: champion ${fmt((c / N) * 100, 2)}% want ${fmt(want.champion * 100, 2)}%`);
    notes.push(`d${day}f${floor} ${fmt((e / N) * 100, 1)}%/${fmt((c / N) * 100, 1)}%`);
  }
  const r = rng(5);
  let half = 0;
  for (let i = 0; i < N; i++) if (AI.rollTier(10, 0, r, AI.NEST_TIER_FACTOR)) half++;
  const full = tierChance(10, 0);
  const want = (full.elite + full.champion) * AI.NEST_TIER_FACTOR;
  assert(Math.abs(half / N - want) < 0.01, `nest guards ${fmt((half / N) * 100, 2)}% want ${fmt(want * 100, 2)}%`);
  return notes.join(', ');
});

check('ecology: biome tables, minDay and nightOnly filters', () => {
  const kindsOf = (biome: keyof typeof MONSTER_ECOLOGY, night: boolean, day: number) => {
    const r = rng(day * 7 + (night ? 1 : 0));
    const seen = new Set<MonsterKind>();
    for (let i = 0; i < 3000; i++) seen.add(AI.ecologyKind(biome, night, day, r));
    return seen;
  };
  const same = (a: Set<MonsterKind>, b: MonsterKind[]) => a.size === b.length && b.every((k) => a.has(k));
  const f1 = kindsOf('forest', false, 1);
  assert(same(f1, ['wolf']), `forest day 1: ${[...f1]}`);
  const f5 = kindsOf('forest', false, 5);
  assert(same(f5, ['wolf', 'corrupted_wolf', 'poison_crawler']), `forest day 5: ${[...f5]}`);
  const r2 = kindsOf('rocky', false, 2);
  assert(same(r2, ['wolf', 'rock_golem']), `rocky day 2: ${[...r2]}`);
  const m1n = kindsOf('meadow', true, 1);
  assert(same(m1n, ['zombie']), `meadow night 1: ${[...m1n]}`);
  const m2n = kindsOf('meadow', true, 2);
  assert(same(m2n, ['zombie', 'shadow_stalker']), `meadow night 2: ${[...m2n]}`);
  const w9 = kindsOf('wild', false, 9);
  assert(same(w9, ['wolf', 'corrupted_wolf', 'necromancer']), `wild day 9: ${[...w9]}`);
  for (const b of ['forest', 'rocky', 'meadow', 'wild'] as const) {
    for (const k of kindsOf(b, false, 30)) assert(!MONSTERS[k].nightOnly, `${b} day spawns night-only ${k}`);
  }
  return `forest d5 ${[...f5].join('/')}, meadow n2 ${[...m2n].join('/')}`;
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

type Fx = Extract<S2C, { t: 'fx' }>;
function fxOf(c: Client, from: number, kind?: Fx['kind']): Fx[] {
  return c.msgs.slice(from).filter((m): m is Fx => m.t === 'fx' && (!kind || m.kind === kind));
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
  game.openWorld('test-monsters');
  A.p = A.s.player!;
  B.p = B.s.player!;
  world.day = 5;
  // Only the AI under test: no random spawns, no nests.
  (game.mobs as unknown as { spawn: () => void }).spawn = () => {};
  game.nests.update = () => {};

  const setNight = (night: boolean) => {
    const df = game.dayFraction;
    world.t = night ? (df + 1) / 2 : df / 2;
    assert(isNight(world.t, df) === night, 'setNight');
  };
  setNight(false);

  /** An open area: free land within radius 9, far from every house; nodes there removed. */
  const arena = (() => {
    for (let k = 0; k < 4000; k++) {
      const x = 20 + ((k * 37) % (world.w - 40)) + 0.5;
      const y = 20 + ((k * 91 + Math.floor(k / 7) * 13) % (world.h - 40)) + 0.5;
      if (game.houses.nearAnyHouse(x, y, 30)) continue;
      let ok = true;
      for (let dy = -9; dy <= 9 && ok; dy++) for (let dx = -9; dx <= 9 && ok; dx++) {
        if (dx * dx + dy * dy > 81) continue;
        if (tileBlocked(world, Math.floor(x) + dx, Math.floor(y) + dy, true) && !world.nodeObjAt(Math.floor(x) + dx, Math.floor(y) + dy)) ok = false;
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
      c.p.eff = { ...c.p.eff, maxHp: 1e6 };
      c.p.hp = 1e6;
      c.p.status = [];
      c.p.x = arena.x + 30; // out of the way
      c.p.y = arena.y;
      c.p.dungeon = undefined;
    }
    B.p.x = arena.x - 30;
  };
  const place = (p: Player, dx: number, dy: number) => {
    p.x = arena.x + dx;
    p.y = arena.y + dy;
    assert(spotFree(world, p.x, p.y), `player spot ${fmt(p.x)},${fmt(p.y)} not free`);
  };
  const spawn = (kind: MonsterKind, dx: number, dy: number): Monster => {
    const m = game.mobs.create(kind, arena.x + dx, arena.y + dy, 1, 1);
    m.noBurn = true;
    game.monsters.set(m.id, m);
    return m;
  };
  /** Monsters + projectiles for `sec` seconds; `each` true stops early. */
  const sim = (sec: number, each?: () => boolean | void, dt = 0.05) => {
    for (let t = 0; t < sec - 1e-9; t += dt) {
      world.simTime += dt;
      game.mobs.update(dt);
      game.projectiles.update();
      if (each?.()) return;
    }
  };
  const near = (m: Monster, p: Player) => Math.hypot(m.x - p.x, m.y - p.y);

  check(`${tag} tiers at spawn: applyTier multiplies hp / damage, picks distinct mods, armored adds armor, level; MonsterState carries tier / mods / lv`, () => {
    reset();
    const m = game.mobs.create('wolf', arena.x, arena.y, 1, 1);
    AI.applyTier(m, 'champion', 7, 0, rng(3));
    const t = MONSTER_TIERS.champion;
    assert(m.maxHp === Math.round(MONSTERS.wolf.maxHp * t.hp) && m.hp === m.maxHp, `hp ${m.maxHp}`);
    assert(Math.abs(m.dmgMult - t.damage) < 1e-9, `dmg ×${m.dmgMult}`);
    assert(m.mods && m.mods.length === t.mods && new Set(m.mods).size === t.mods, `mods ${m.mods}`);
    assert(m.lv === 7 + 4, `lv ${m.lv}`);
    const armored = game.mobs.create('wolf', arena.x, arena.y, 1, 1);
    armored.mods = [];
    AI.applyTier(armored, 'elite', 7, 0, () => 1.5 / 6); // MONSTER_MODS index 1 = armored
    assert(armored.mods!.includes('armored') && armored.armor === (MONSTERS.wolf.armor ?? 0) + AI.ARMORED_BONUS, `armored ${armored.mods} armor ${armored.armor}`);
    const st = monsterState(m, world.simTime);
    assert(st.tier === 'champion' && st.mods?.length === t.mods && st.lv === 11, `state ${JSON.stringify(st)}`);
    // swift: faster; frenzied: attacks faster.
    const swift = game.mobs.create('wolf', arena.x, arena.y, 1, 1);
    swift.mods = ['swift'];
    assert(Math.abs(game.mobs.speedOf(swift) - MONSTERS.wolf.speed * AI.SWIFT_MULT) < 1e-9, `swift ${game.mobs.speedOf(swift)}`);
    swift.mods = ['frenzied'];
    assert(AI.attackRate(swift) === AI.FRENZY_RATE, 'frenzied');
    // The spawn path: game.mobs.add with a pinned roll gives a champion; bosses and minions never.
    AI.setTierRandom(() => 0);
    try {
      const w = game.mobs.add('wolf', arena.x + 2, arena.y);
      const minion = game.mobs.add('skeleton', arena.x + 3, arena.y, { minionOf: w.id });
      const lord = game.mobs.add('nest_lord', arena.x + 4, arena.y);
      assert(w.tier === 'champion' && !minion.tier && !lord.tier, `tiers ${w.tier} ${minion.tier} ${lord.tier}`);
      world.day = 2;
      const raider = game.mobs.add('zombie', arena.x + 5, arena.y, { raidCoreId: 'x' });
      assert(!raider.tier, 'raider tiered on day 2');
    } finally {
      AI.setTierRandom(() => 1);
      world.day = 5;
    }
    return `champion ${m.mods!.join('+')}`;
  });

  check(`${tag} regenerating: heals ${AI.REGEN_FRAC * 100}%/s after ${AI.REGEN_DELAY} s without damage`, () => {
    reset();
    const m = spawn('wolf', 0, 0);
    m.mods = ['regenerating'];
    m.hp = m.maxHp / 2;
    sim(1);
    const a = m.hp;
    sim(AI.REGEN_DELAY + 1);
    assert(m.hp > a + m.maxHp * AI.REGEN_FRAC * 0.5, `hp ${fmt(a)} → ${fmt(m.hp)}`);
    damageMonster(game, m, 1);
    const b = m.hp;
    sim(1);
    assert(Math.abs(m.hp - b) < 1e-6, `healed right after damage: ${fmt(b)} → ${fmt(m.hp)}`);
    return `${fmt(a)} → regen`;
  });

  check(`${tag} skeleton (ranged): backs off to its keep-away distance, shoots bone arrows; a still target is hit, a dodging one is not`, () => {
    reset();
    place(A.p, 0, 0);
    const m = spawn('skeleton', 1.5, 0);
    const r = MONSTERS.skeleton.ranged!;
    const mark = A.msgs.length;
    const hp0 = A.p.hp;
    sim(4);
    const d = near(m, A.p);
    assert(d >= r.keepAway - 0.9, `skeleton stayed at ${fmt(d)} tiles (keepAway ${r.keepAway})`);
    const bones = fxOf(A, mark, 'bone');
    assert(bones.length >= 1, 'no bone arrow fx');
    assert(A.p.hp < hp0, 'a still target was not hit');
    // Dodge: move 2 tiles sideways right after each shot is fired; no arrow lands.
    game.monsters.clear();
    game.projectiles.clear();
    place(A.p, 0, 0);
    const m2 = spawn('skeleton', 5, 0);
    m2.nextAttack = 0;
    let shots = 0;
    let hp1 = A.p.hp;
    let dodgedHits = 0;
    let side = 1;
    const mark2 = A.msgs.length;
    sim(6, () => {
      const n = fxOf(A, mark2, 'bone').length;
      if (n > shots) {
        shots = n;
        side = -side;
        A.p.y = arena.y + side * 1.2; // step aside as the arrow flies
        hp1 = A.p.hp;
      }
      if (A.p.hp < hp1) dodgedHits++;
      hp1 = A.p.hp;
    });
    assert(shots >= 2, `only ${shots} shots`);
    assert(dodgedHits === 0, `${dodgedHits} hits landed on a dodging player`);
    return `kept ${fmt(d)} tiles, ${bones.length} shots; ${shots} dodged`;
  });

  check(`${tag} shadow stalker (ambush): hidden until a player is within ${MONSTERS.shadow_stalker.ambushRange} tiles, then leaps (fx dash) and hits; MonsterState.hide`, () => {
    reset();
    setNight(true);
    try {
      place(A.p, 0, 0);
      const m = spawn('shadow_stalker', 7, 0);
      assert(m.hidden && monsterState(m, world.simTime).hide, 'not hidden at spawn');
      const hp0 = A.p.hp;
      sim(2);
      assert(m.hidden && A.p.hp === hp0 && Math.abs(m.x - (arena.x + 7)) < 0.01, `moved or attacked while hidden (at ${fmt(m.x - arena.x)}, hidden ${m.hidden})`);
      const mark = A.msgs.length;
      place(A.p, 3.5, 0);
      sim(3, () => A.p.hp < hp0);
      assert(!m.hidden, 'not revealed');
      assert(fxOf(A, mark, 'dash').length === 1, 'no leap fx');
      assert(A.p.hp < hp0, 'no hit after the leap');
      // Nobody around for REHIDE_SEC: hides again.
      A.p.x = arena.x + 40;
      sim(AI.REHIDE_SEC + 1);
      assert(m.hidden, 'did not hide again');
      return 'hidden → leap → hit → hidden';
    } finally {
      setNight(false);
    }
  });

  check(`${tag} necromancer (caster): summons skeletons up to its cap of ${MONSTERS.necromancer.summon!.max}; minions crumble when it dies`, () => {
    reset();
    place(A.p, 0, 0);
    const m = spawn('necromancer', 6, 0);
    const mark = A.msgs.length;
    let most = 0;
    sim(40, () => {
      const n = [...game.monsters.values()].filter((x) => x.minionOf === m.id).length;
      most = Math.max(most, n);
      A.p.hp = 1e6;
    });
    const minions = [...game.monsters.values()].filter((x) => x.minionOf === m.id);
    assert(most <= MONSTERS.necromancer.summon!.max && minions.length >= MONSTERS.necromancer.summon!.n, `minions now ${minions.length}, most ${most}`);
    assert(minions.every((x) => !x.tier && monsterState(x, world.simTime).minion), 'a minion is tiered or not flagged');
    assert(fxOf(A, mark, 'summon').length >= minions.length, 'no summon fx');
    assert(fxOf(A, mark, 'bone').some((f) => f.text === 'dark'), 'no dark bolt');
    damageMonster(game, m, 1e9);
    sim(0.1);
    const left = [...game.monsters.values()].filter((x) => x.minionOf === m.id).length;
    assert(left === 0, `${left} minions left after the necromancer died`);
    return `max ${most} minions`;
  });

  check(`${tag} rock golem (brute): telegraphed slam around itself, then damage to players inside; stepping out dodges it`, () => {
    reset();
    place(A.p, 0, 0);
    const m = spawn('rock_golem', 1.4, 0);
    const sl = MONSTERS.rock_golem.slam!;
    m.nextSlam = 0;
    m.nextAttack = 1e9; // no melee swings: only the slam
    const mark = A.msgs.length;
    const hp0 = A.p.hp;
    sim(0.1);
    const tg = fxOf(A, mark, 'telegraph');
    assert(tg.length === 1 && tg[0].r === sl.r && Math.abs(tg[0].x - m.x) < 0.05, `telegraph ${JSON.stringify(tg)}`);
    assert(A.p.hp === hp0, 'hit before the warning ended');
    sim(sl.warn + 0.1);
    assert(A.p.hp < hp0, 'slam missed a player inside');
    // Dodge: leave the circle during the warning.
    const hp1 = A.p.hp;
    m.nextSlam = 0;
    sim(0.1);
    assert(m.slam, 'no second slam');
    A.p.x = arena.x - 4;
    sim(sl.warn + 0.1);
    assert(A.p.hp === hp1, 'slam hit a player outside the circle');
    return `slam r ${sl.r}`;
  });

  check(`${tag} poison crawler: its spit lands at the target's spot and poisons`, () => {
    reset();
    place(A.p, 0, 0);
    const m = spawn('poison_crawler', 4, 0);
    m.nextSlam = 0;
    m.nextAttack = 1e9;
    const mark = A.msgs.length;
    sim(0.1);
    const tg = fxOf(A, mark, 'telegraph')[0];
    assert(tg && Math.hypot(tg.x - A.p.x, tg.y - A.p.y) < 0.1, `telegraph not at the target: ${JSON.stringify(tg)}`);
    sim(MONSTERS.poison_crawler.slam!.warn + 0.1);
    assert(A.p.status.some((s) => s.id === 'poison'), `no poison (${JSON.stringify(A.p.status)})`);
    assert(fxOf(A, mark, 'poison').length >= 1, 'no poison cloud fx');
    return 'poisoned';
  });

  check(`${tag} statuses: a stunned monster neither moves nor attacks; slow slows it; a taunt switches its target`, () => {
    reset();
    setNight(true);
    try {
      place(A.p, 0, 0);
      const m = spawn('zombie', 3, 0);
      const hp0 = A.p.hp;
      applyStatus(game, { kind: 'monster', m }, 'stun', 2, 1, B.p.key);
      const x0 = m.x;
      sim(1.5);
      assert(Math.abs(m.x - x0) < 1e-6 && A.p.hp === hp0, `stunned zombie moved ${fmt(m.x - x0, 2)} / hit ${fmt(hp0 - A.p.hp)}`);
      assert(monsterState(m, world.simTime).st?.includes('stun'), 'stun not in MonsterState.st');
      sim(2, () => A.p.hp < hp0);
      assert(A.p.hp < hp0, 'never attacked after the stun');
      // Slow: speed × (1 − power).
      applyStatus(game, { kind: 'monster', m }, 'slow', 3, 0.5, B.p.key);
      assert(Math.abs(game.mobs.speedOf(m) - MONSTERS.zombie.speed * 0.5) < 1e-6, `slowed speed ${game.mobs.speedOf(m)}`);
      // Taunt: B (8 tiles away, beyond A) taunts it; it turns and walks to B.
      m.status = [];
      place(B.p, -6, 0);
      applyStatus(game, { kind: 'monster', m }, 'taunted', 4, 1, B.p.key);
      const dB0 = near(m, B.p);
      sim(2);
      assert(near(m, B.p) < dB0 - 2, `taunted zombie did not go for B (${fmt(dB0)} → ${fmt(near(m, B.p))})`);
      return 'stun / slow / taunt';
    } finally {
      setNight(false);
    }
  });

  check(`${tag} wolves: one that aggroes alerts its pack within ${AI.PACK_RANGE} tiles`, () => {
    reset();
    place(A.p, 0, 0);
    const a = spawn('wolf', 5, 0); // within aggro 7
    const b = spawn('wolf', 7.5, 3.5); // 8.3 tiles: beyond aggro, within PACK_RANGE of a
    const db0 = near(b, A.p);
    sim(1);
    assert(b.packKey === A.p.key, `pack not alerted (b.packKey ${b.packKey})`);
    assert(near(b, A.p) < db0 - 1, `alerted wolf did not come (${fmt(db0)} → ${fmt(near(b, A.p))})`);
    return `a at ${fmt(near(a, A.p))}`;
  });

  check(`${tag} boss phases: 66% / 33% lines, fx 'phase' on change, MonsterState.phase; multiplayer hp scaling keeps the fraction`, () => {
    reset();
    place(A.p, 0, 0);
    const boss = game.mobs.add('nest_lord', arena.x + 5, arena.y);
    assert(boss.phase === 1, 'phase not 1 at spawn');
    AI.bossTick(game, boss, [A.p]);
    const base = boss.maxHp;
    const mark = A.msgs.length;
    boss.hp = base * 0.5;
    AI.bossTick(game, boss, [A.p]);
    const phaseNow = () => boss.phase as number; // (TS narrows boss.phase after the first assert)
    assert(phaseNow() === 2 && monsterState(boss, world.simTime).phase === 2, `phase ${phaseNow()}`);
    boss.hp = base * 0.2;
    AI.bossTick(game, boss, [A.p]);
    assert(phaseNow() === 3, `phase ${phaseNow()}`);
    const ph = fxOf(A, mark, 'phase').map((f) => f.amount);
    assert(ph.join() === '2,3', `phase fx ${ph}`);
    // Scaling: B comes near → ×1.5 max hp, same fraction.
    boss.hp = base * 0.5;
    AI.bossTick(game, boss, [A.p]);
    place(B.p, 3, 3);
    AI.bossTick(game, boss, [A.p, B.p]);
    assert(boss.maxHp === Math.round(base * 1.5) && Math.abs(boss.hp / boss.maxHp - 0.5) < 1e-6, `2 players: ${fmt(boss.hp)}/${boss.maxHp} (base ${base})`);
    assert(AI.bossHpFactor(10) === AI.BOSS_SCALE_MAX, 'cap');
    B.p.x = arena.x - 40;
    AI.bossTick(game, boss, [A.p, B.p]);
    assert(boss.maxHp === base && Math.abs(boss.hp / boss.maxHp - 0.5) < 1e-6, `back to 1 player: ${fmt(boss.hp)}/${boss.maxHp}`);
    return `base ${base} → ×1.5`;
  });

  check(`${tag} nest lord phases: no slam in phase 1, slam in phase 2, bigger slam + poison pool in phase 3`, () => {
    reset();
    // Its skills run in the nest AI (nests.ts): a lord of a real nest, nodes around it cleared.
    const n = game.nests.list()[0];
    assert(n, 'no nest');
    for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
      const node = world.nodeObjAt(n.x + dx, n.y + dy);
      if (node) world.removeNode(node);
    }
    const spot = findFreeSpot(world, n.x + 0.5, n.y + 0.5, 5, MONSTERS.nest_lord.radius, true);
    assert(spot, 'no spot at the nest');
    const boss = game.mobs.add('nest_lord', spot.x, spot.y, { nestId: n.id, noBurn: true });
    n.lordId = boss.id;
    const stick = () => {
      A.p.hp = 1e6;
      A.p.x = boss.x + 1.2;
      A.p.y = boss.y;
    };
    stick();
    const mark = A.msgs.length;
    sim(6, stick);
    const p1 = fxOf(A, mark, 'text').filter((f) => f.text === '⚠ Đập đất!').length;
    assert(p1 === 0, `slammed ${p1}× in phase 1`);
    boss.hp = boss.maxHp * 0.5;
    const mark2 = A.msgs.length;
    sim(8, () => {
      A.p.hp = 1e6;
      A.p.x = boss.x + 1.2;
      A.p.y = boss.y;
    });
    const tg2 = fxOf(A, mark2, 'telegraph').map((f) => f.r ?? 0);
    assert(tg2.length >= 1, 'no slam in phase 2');
    boss.hp = boss.maxHp * 0.25;
    const mark3 = A.msgs.length;
    sim(10, () => {
      A.p.hp = 1e6;
      A.p.x = boss.x + 1.2;
      A.p.y = boss.y;
    });
    const big = fxOf(A, mark3, 'telegraph').filter((f) => (f.r ?? 0) > tg2[0] + 0.1);
    assert(big.length >= 1, `no bigger slam in phase 3 (${JSON.stringify(fxOf(A, mark3, 'telegraph').map((f) => f.r))})`);
    assert(fxOf(A, mark3, 'poison').length >= 1, 'no poison pool');
    return `slam r ${tg2[0]} → ${big[0].r}`;
  });

  check(`${tag} ecology at spawn: a tile in a home site region takes the site's biome, open land is 'wild'`, () => {
    const site = game.sites.list()[0];
    assert(site, 'no sites');
    assert(game.mobs.biomeAt(site.x + 0.5, site.y + 0.5) === site.biome, 'site tile biome');
    let wild = 0;
    for (let k = 0; k < 400; k++) {
      const x = (k * 53) % world.w;
      const y = (k * 97) % world.h;
      if (game.sites.list().every((s) => Math.hypot(s.x - x, s.y - y) > 40)) {
        assert(game.mobs.biomeAt(x, y) === 'wild', `(${x}, ${y}) not wild`);
        wild++;
      }
    }
    return `site ${site.biome}, ${wild} wild tiles`;
  });

  check(`${tag} open-world spawns follow the biome tables (day and night), night-only kinds never by day`, () => {
    reset();
    const real = Object.getPrototypeOf(game.mobs).spawn as (dt: number, players: Player[]) => void;
    const mobs = game.mobs as unknown as { spawn: (dt: number, players: Player[]) => void };
    world.day = 9;
    place(A.p, 0, 0);
    place(B.p, 2, 0);
    const seen = { day: new Set<MonsterKind>(), night: new Set<MonsterKind>() };
    try {
      for (const night of [false, true]) {
        setNight(night);
        game.monsters.clear();
        for (let t = 0; t < 400; t++) {
          world.simTime += 0.5;
          real.call(mobs, 0.5, [A.p, B.p]);
          for (const m of game.monsters.values()) seen[night ? 'night' : 'day'].add(m.kind);
          game.monsters.clear(); // under the caps: keep sampling
        }
      }
    } finally {
      world.day = 5;
      setNight(false);
      game.monsters.clear();
    }
    const allowed = (night: boolean) => {
      // Passive animals (deer, survival 2026-12-18) spawn day and night by their own biomes, outside the tables.
      const out = new Set<MonsterKind>(night ? ['wolf', 'deer'] : ['deer']);
      for (const b of Object.values(MONSTER_ECOLOGY)) for (const k of Object.keys(night ? b.night : b.day) as MonsterKind[]) out.add(k);
      return out;
    };
    for (const k of seen.day) assert(allowed(false).has(k) && !MONSTERS[k].nightOnly, `day spawn ${k}`);
    for (const k of seen.night) assert(allowed(true).has(k), `night spawn ${k}`);
    assert(seen.day.size >= 2 && seen.night.size >= 2, `too few kinds: day ${[...seen.day]}, night ${[...seen.night]}`);
    return `day ${[...seen.day].join('/')}; night ${[...seen.night].join('/')}`;
  });

  check(`${tag} no server errors logged`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.join(' | '));
  });
}

const seeds = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
for (const seed of seeds.length ? seeds : [42, 7]) testSeed(seed);

out(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
