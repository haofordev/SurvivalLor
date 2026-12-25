/**
 * Monsters of the layer zones and outlaws (shared/bestiaryLayers.ts): tables complete, every new trait (shock, circle, lob, parry, beam,
 * pull, echo) and boss special (gaze, chase, whirl, sanctuary) works in a headless Game, who is hostile to whom (hostility.ts), spawning
 * and caps per layer, further bosses of the fallen realm, every new kind fights for a while without a server error.
 *
 *   npx tsx scripts/test-layer-monsters.ts        (from server/; or: npm run test-layer-monsters -w server)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BOSS_SKILLS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  EXTRA_ZONE_BOSSES,
  LAYERS,
  LAYER_MONSTERS,
  LAYER_REGIONS,
  LAYER_ZONES,
  MONSTERS,
  OUTLAWS,
  Terrain,
  ZONES,
  ZONE_BOSS_KIND,
  ZONE_FAUNA,
  layerAt,
  zoneAt,
  type LayerId,
  type LayerKind,
  type MonsterKind,
  type S2C,
  type ZoneId,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-layermon-'));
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
const { startBossSkill, tickBossSkills, facesAway } = await import('../src/bossSkills');
const { isHostileTo, isCalm, outlawOf } = await import('../src/hostility');
const { LAYER_CAP, LAYER_WILD_PER_PLAYER, layerOf } = await import('../src/monsters');
const { pickWildKind } = await import('../src/ecology');
const { ZONE_BOSS_RELICS } = await import('../src/zoneBosses');
const { spotFree } = await import('../src/players');
const AI = await import('../src/monsterai');
AI.setTierRandom(() => 1);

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

// ---------------------------------------------------------------- Data

const KINDS = Object.keys(LAYER_MONSTERS) as LayerKind[];

check(`data: ${KINDS.length} kinds are complete and none is out of scale`, () => {
  const names = new Map<string, string>();
  for (const k of KINDS) {
    const d = MONSTERS[k];
    assert(d === LAYER_MONSTERS[k] && d.kind === k, `${k}: not in MONSTERS`);
    assert(d.lore && d.lore.length > 40, `${k}: lore`);
    assert(d.art && d.family && Object.values(d.resist ?? {}).some((v) => v! > 1), `${k}: art, family or a weakness`);
    assert(!names.has(d.name), `${k} and ${names.get(d.name)}: same name`);
    names.set(d.name, k);
    if (d.zoneBoss) assert(d.maxHp >= 1900 && d.maxHp <= 2900 && !d.drops.length && BOSS_SKILLS[k]?.special?.length, `${k}: boss`);
    else assert(d.maxHp >= 20 && d.maxHp <= 150 && d.damage <= 20 && d.drops.length >= 2, `${k}: ${d.maxHp} hp ${d.damage} dmg`);
  }
});

check('data: every layer zone has fauna of its own that drops its material, a boss, and everybody lives somewhere', () => {
  const placed = new Set<string>();
  for (const list of Object.values(ZONE_FAUNA)) for (const e of list) placed.add(e.kind);
  for (const z of LAYER_ZONES) {
    const own = ZONE_FAUNA[z].filter((e) => e.kind in LAYER_MONSTERS);
    assert(own.length >= 2, `${z}: ${own.length} kinds of its own`);
    assert(own.some((e) => MONSTERS[e.kind].drops.some((q) => q.item === ZONES[z].material)), `${z}: nobody drops ${ZONES[z].material}`);
    const b = ZONE_BOSS_KIND[z];
    assert(MONSTERS[b].name === ZONES[z].boss, `${z}: ${MONSTERS[b].name} / ${ZONES[z].boss}`);
    placed.add(b);
  }
  for (const list of Object.values(EXTRA_ZONE_BOSSES)) for (const k of list!) placed.add(k);
  for (const k of KINDS) assert(placed.has(k), `${k} spawns nowhere`);
  for (const o of Object.values(OUTLAWS)) for (const k of o.kinds) assert(MONSTERS[k] && outlawOf(k), `${o.id}: ${k}`);
  assert((ZONE_BOSS_RELICS.fallen ?? 0) >= 4, 'relics');
});

// ---------------------------------------------------------------- World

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
game.openWorld('test-layer-monsters');
for (const c of [A, B]) {
  c.p = c.s.player!;
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 5;
const mobs = game.mobs as unknown as { spawn: (dt: number, players: Player[]) => void };
const realSpawn = mobs.spawn.bind(game.mobs);
mobs.spawn = () => {};
(game.zoneBosses as unknown as { update: () => void }).update = () => {};
const setNight = (night: boolean) => {
  const df = game.dayFraction;
  world.t = night ? (df + 1) / 2 : df / 2;
};
setNight(false);
out(`world ${world.w} × ${world.h} in ${Date.now() - t0} ms`);


/** Clears a disc of open ground in the region of `zone` (independent of what the map generator put there). */
function arenaIn(zone: ZoneId, ground: Terrain = Terrain.CaveFloor, r = 20): { x: number; y: number } {
  const reg = LAYER_REGIONS.find((q) => q.zone === zone)!;
  const cx = reg.x + Math.floor(reg.w / 2);
  const cy = reg.y + Math.floor(reg.h / 2);
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy > r * r) continue;
    const n = world.nodeObjAt(cx + dx, cy + dy);
    if (n) world.removeNode(n);
    world.setTerrain(cx + dx, cy + dy, ground);
  }
  return { x: cx + 0.5, y: cy + 0.5 };
}
let arena = arenaIn('stonehalls');

const reset = () => {
  game.monsters.clear();
  game.projectiles.clear();
  for (const c of [A, B]) {
    c.p.dead = false;
    c.p.eff = { ...c.p.eff, maxHp: 1e6 };
    c.p.hp = 1e6;
    c.p.status = [];
    c.p.x = arena.x + 40;
    c.p.y = arena.y;
    c.p.dungeon = undefined;
  }
  B.p.x = arena.x - 40;
};
const place = (p: Player, dx: number, dy: number) => {
  p.x = arena.x + dx;
  p.y = arena.y + dy;
  assert(spotFree(world, p.x, p.y), `player spot ${fmt(p.x)},${fmt(p.y)} not free`);
};
const spawn = (kind: MonsterKind, dx: number, dy: number, level = 1): Monster => {
  const m = game.mobs.create(kind, arena.x + dx, arena.y + dy, 1, 1, level);
  m.noBurn = true;
  m.bornAt = world.simTime;
  game.monsters.set(m.id, m);
  return m;
};
const sim = (sec: number, each?: () => boolean | void, dt = 0.05) => {
  for (let t = 0; t < sec - 1e-9; t += dt) {
    world.simTime += dt;
    game.mobs.update(dt);
    game.projectiles.update();
    if (each?.()) return;
  }
};
const hitBy = (c: Client) => ({ player: c.p, session: c.s });

const count = (c: Client, from: number, kind: string) => c.msgs.slice(from).filter((q) => q.t === 'fx' && q.kind === kind).length;

// ---------------------------------------------------------------- Traits

check('shock (jelly): warned ring hits who stays, misses who leaves, and answers a hit from close by', () => {
  reset();
  place(A.p, 1.8, 0);
  const m = spawn('jelly_drifter', 0, 0);
  m.nextAttack = Infinity;
  const hp0 = A.p.hp;
  const n = A.msgs.length;
  damageMonster(game, m, 1, hitBy(A));
  assert(m.shockAt !== undefined && count(A, n, 'telegraph') === 1, 'no warned ring after a hit');
  sim(1.2);
  assert(A.p.hp < hp0, 'ring did not hit');
  const hp1 = A.p.hp;
  m.shockHurtAt = 0;
  m.shockAt = undefined;
  m.nextShock = Infinity;
  damageMonster(game, m, 1, hitBy(A));
  place(A.p, 6, 0);
  sim(1.2);
  assert(A.p.hp === hp1, 'hit out of the ring');
});

check('circle (shark): keeps its distance until the charge is ready, then rushes', () => {
  reset();
  place(A.p, 5, 0);
  const m = spawn('reef_shark', 0, 0);
  m.nextCharge = world.simTime + 4;
  let min = Infinity;
  let a0 = Math.atan2(m.y - A.p.y, m.x - A.p.x);
  let turned = 0;
  sim(3.5, () => {
    min = Math.min(min, Math.hypot(m.x - A.p.x, m.y - A.p.y));
    const a = Math.atan2(m.y - A.p.y, m.x - A.p.x);
    turned += Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0)));
    a0 = a;
  });
  assert(min > 3, `came as close as ${fmt(min)}`);
  assert(turned > 1, `turned only ${fmt(turned)} rad`);
  let rushed = false;
  sim(4, () => (rushed ||= !!m.rush));
  assert(rushed, 'never charged');
  return `circled ${fmt(turned)} rad, closest ${fmt(min)}`;
});

check('lob (bomber): warned circle where the target stood, then it runs away', () => {
  reset();
  place(A.p, 4, 0);
  const m = spawn('goblin_bomber', 0, 0);
  const n = A.msgs.length;
  sim(3, () => m.dartUntil !== undefined);
  assert(m.dartUntil && count(A, n, 'rock') === 1, 'never threw');
  const d0 = Math.hypot(m.x - A.p.x, m.y - A.p.y);
  const hp0 = A.p.hp;
  sim(1.2);
  assert(Math.hypot(m.x - A.p.x, m.y - A.p.y) > d0 + 1.5, 'did not run');
  assert(A.p.hp < hp0, 'bomb missed a standing target');
  return `fled ${fmt(Math.hypot(m.x - A.p.x, m.y - A.p.y) - d0)} tiles`;
});

check('lob pool (cobra): the venom stays and poisons who steps in later', () => {
  reset();
  place(A.p, 5, 0);
  const m = spawn('temple_cobra', 0, 0);
  sim(3, () => (m.nextLob ?? 0) > world.simTime + 4);
  const at = { x: A.p.x, y: A.p.y };
  place(A.p, 5, 6);
  game.monsters.delete(m.id);
  sim(1.2);
  assert(!A.p.status.length, 'poisoned outside');
  A.p.x = at.x;
  A.p.y = at.y;
  sim(2);
  assert(A.p.status.some((q) => q.id === 'poison'), 'pool does nothing');
});

check('parry (duelist): blocks from the front and answers; open from behind and to those who wait', () => {
  reset();
  place(A.p, 1.5, 0);
  const m = spawn('vampire_duelist', 0, 0);
  m.maxHp = m.hp = 1e5;
  m.nextParry = 0;
  sim(1, () => (m.parryUntil ?? 0) > world.simTime);
  assert((m.parryUntil ?? 0) > world.simTime, 'never on guard');
  const h0 = m.hp;
  const back = { ...A.p, x: m.x - 1.5, y: m.y } as Player;
  damageMonster(game, m, 100, { player: back, session: A.s });
  assert(Math.abs(h0 - m.hp - 100) < 1, `from behind ${h0 - m.hp}`);
  const h1 = m.hp;
  const hp0 = A.p.hp;
  damageMonster(game, m, 100, hitBy(A));
  assert(Math.abs(h1 - m.hp - 100 * MONSTERS.vampire_duelist.parry!.taken) < 1, `front took ${h1 - m.hp}`);
  assert(m.riposte, 'no riposte');
  sim(0.7);
  assert(A.p.hp < hp0, 'riposte missed a standing target');
});

check('beam and pull (raider harpoon): hits on the line, drags toward it, misses beside it', () => {
  reset();
  place(A.p, 6, 0);
  place(B.p, 5, 5); // farther than A, so the raider aims at A
  const m = spawn('deep_raider', 0, 0);
  m.nextBeam = 0;
  sim(1, () => !!m.beam);
  assert(m.beam, 'no beam');
  const [a0, b0] = [A.p.hp, B.p.hp];
  sim(1.0, () => !m.beam);
  assert(A.p.hp < a0, 'line missed');
  assert(B.p.hp === b0, 'hit beside the line');
  const d = Math.hypot(A.p.x - m.x, A.p.y - m.y);
  assert(d < 3, `not dragged: ${fmt(d)} tiles away`);
  return `6 → ${fmt(d)} tiles`;
});

check('echo (hollow echo): each hit comes once more where the player stood, and never a third time', () => {
  reset();
  place(A.p, 0.9, 0);
  const m = spawn('hollow_echo', 0, 0);
  const hits: number[] = [];
  let last = A.p.hp;
  sim(4, () => {
    if (A.p.hp < last - 0.01) hits.push(world.simTime);
    last = A.p.hp;
    if (hits.length === 1) m.nextAttack = Infinity;
  });
  assert(hits.length === 2, `${hits.length} hits`);
  assert(Math.abs(hits[1]! - hits[0]! - MONSTERS.hollow_echo.echo!.after) < 0.15, `after ${fmt(hits[1]! - hits[0]!, 2)} s`);
});

// ---------------------------------------------------------------- Boss specials

/** Lets boss `kind` cast exactly its special `id` at A and returns the hp A lost. */
function cast(kind: MonsterKind, id: string, dist: number, during: (m: Monster, t: number) => void, sec = 4): number {
  reset();
  A.msgs.length = 0; // the name of an earlier cast must not count
  place(A.p, dist, 0);
  const m = spawn(kind, 0, 0);
  m.hp = m.maxHp * 0.6; // phase 2
  m.phase = 2;
  const sk = BOSS_SKILLS[kind]!;
  const keep = { ...sk };
  BOSS_SKILLS[kind] = { special: sk.special!.filter((q) => q.id === id) };
  try {
    startBossSkill(game, m, A.p, dist);
    let started = false;
    const hp0 = A.p.hp;
    for (let t = 0; t < sec + 12; t += 0.05) {
      world.simTime += 0.05;
      tickBossSkills(game, m, [A.p], 0.05);
      if (!started) started = startBossSkill(game, m, A.p, dist) || A.msgs.some((q) => q.t === 'fx' && q.kind === 'text' && q.text === sk.special!.find((z) => z.id === id)!.name);
      else during(m, (sec -= 0.05));
      if (sec <= 0) break;
    }
    assert(started, `${kind} never cast ${id}`);
    return hp0 - A.p.hp;
  } finally {
    BOSS_SKILLS[kind] = keep;
  }
}
const face = (p: Player, m: Monster, away: boolean) => (p.a = Math.atan2(m.y - p.y, m.x - p.x) + (away ? Math.PI : 0));

check('gaze (medusa): only who looks at her is hit', () => {
  const looked = cast('medusa_queen', 'gaze', 5, (m) => face(A.p, m, false));
  const away = cast('medusa_queen', 'gaze', 5, (m) => face(A.p, m, true));
  assert(looked > 0 && away === 0, `looking ${fmt(looked)}, away ${fmt(away)}`);
  assert(facesAway({ x: 0, y: 0, a: Math.PI }, 5, 0) && !facesAway({ x: 0, y: 0, a: 1 }, 5, 0), 'facesAway');
});

check('chase (matriarch): a runner is missed, somebody standing still is hit', () => {
  let t0 = 0;
  const still = cast('storm_matriarch', 'chase', 6, () => {}, 5);
  const run = cast('storm_matriarch', 'chase', 6, () => {
    t0 += 0.05;
    A.p.x = arena.x + Math.cos(t0 * 0.6) * 6;
    A.p.y = arena.y + Math.sin(t0 * 0.6) * 6;
  }, 5);
  assert(still > 0 && run === 0, `still ${fmt(still)}, running ${fmt(run)}`);
});

check('whirl (leviathan): drags a standing player into the blow, a swimmer gets out', () => {
  let d = 0;
  const still = cast('leviathan', 'whirl', 7, (m) => (d = Math.hypot(A.p.x - m.x, A.p.y - m.y)), 4);
  assert(still > 0 && d < 4, `lost ${fmt(still)} at ${fmt(d)} tiles`);
  const out2 = cast('leviathan', 'whirl', 7, () => (A.p.x += 3.5 * 0.85 * 0.05), 4);
  assert(out2 === 0, `swimmer lost ${fmt(out2)}`);
});

check('sanctuary (gate warden, morvath): the lights are safe, the rest is not, and one is in walking reach', () => {
  for (const k of ['gate_warden', 'fallen_morvath'] as const) {
    const sp = BOSS_SKILLS[k]!.special!.find((q) => q.id === 'sanctuary')!;
    assert(cast(k, 'sanctuary', 5, () => {}, 0.05 + sp.delay + 0.2) >= 0, 'cast');
    let reach = Infinity;
    const lost = cast(k, 'sanctuary', 5, () => {
      const z = [...A.msgs].reverse().find((q) => q.t === 'fx' && q.kind === 'zone' && q.skin === 'holy');
      const all = A.msgs.filter((q) => q.t === 'fx' && q.kind === 'zone' && q.skin === 'holy').slice(-sp.n!) as { x: number; y: number }[];
      if (!z || !all.length) return;
      const near = all[0]!;
      if (reach === Infinity) reach = Math.hypot(near.x - A.p.x, near.y - A.p.y);
      A.p.x = near.x;
      A.p.y = near.y;
    }, sp.delay + 0.3);
    assert(lost === 0, `${k}: hit in the light (${fmt(lost)})`);
    assert(reach < 3.5 * sp.delay, `${k}: light ${fmt(reach)} tiles away`);
    const outside = cast(k, 'sanctuary', 5, (m) => {
      const all = A.msgs.filter((q) => q.t === 'fx' && q.kind === 'zone' && q.skin === 'holy').slice(-sp.n!) as { x: number; y: number }[];
      // Somewhere outside every light.
      for (let a = 0; a < 6.2; a += 0.3) {
        const x = m.x + Math.cos(a) * 4;
        const y = m.y + Math.sin(a) * 4;
        if (all.every((q) => Math.hypot(q.x - x, q.y - y) > sp.spread! + 0.2)) {
          A.p.x = x;
          A.p.y = y;
          return;
        }
      }
    }, sp.delay + 0.3);
    assert(outside > 0, `${k}: nobody is judged`);
  }
});

// ---------------------------------------------------------------- Hostility

check('hostility: outlaws fight everybody, a patrol only who hits it, nobody fights their own people', () => {
  reset();
  place(A.p, 3, 0);
  place(B.p, 3, 5); // seen, but out of a swing meant for A
  const now = () => world.simTime;
  const o = spawn('elf_renegade', 0, 0);
  assert(isHostileTo(o, A.p, now()) && isHostileTo(o, { npc: true, faction: 'canopy' }, now()) && !isCalm(o, now()), 'outlaw');
  game.monsters.clear();
  const g = spawn('dwarf_oathbreaker', 0, 0);
  const mate = spawn('dwarf_oathbreaker', -1, 1);
  for (const q of [g, mate]) {
    q.faction = 'stoneforge';
    q.stance = 'neutral';
    q.packId = 'patrol';
  }
  const [a0, b0] = [A.p.hp, B.p.hp];
  sim(5, () => {
    A.p.x = g.x + 1.2;
    A.p.y = g.y;
  });
  assert(A.p.hp === a0 && isCalm(g, now()), 'patrol attacked somebody who only stood there');
  assert(!isHostileTo(g, { npc: true, faction: 'stoneforge' }, now()), 'fights its own');
  damageMonster(game, g, 1, hitBy(A));
  assert(isHostileTo(g, A.p, now()) && isHostileTo(mate, A.p, now()), 'pack not provoked');
  assert(!isHostileTo(g, B.p, now()), 'angry at a bystander');
  sim(5);
  assert(A.p.hp < a0, 'never hit back');
  assert(B.p.hp === b0, 'hit the bystander');
  sim(1, () => {
    A.p.x = arena.x + 18;
  });
  world.simTime += 60;
  assert(isCalm(g, now()), 'never calms down');
});

check('outlaws: a kill is reported to the faction system once, wild monsters are not', () => {
  reset();
  place(A.p, 3, 0);
  const got: string[] = [];
  const f = game.factions as unknown as { onKill: (p: Player, k: MonsterKind) => void };
  const real = f.onKill;
  f.onKill = (_p, k) => void got.push(k);
  for (const k of ['imp', 'cave_crawler', 'deep_raider'] as MonsterKind[]) {
    const m = spawn(k, 0, 0);
    damageMonster(game, m, m.hp + 1, hitBy(A));
  }
  f.onKill = real;
  assert(got.join() === 'imp,deep_raider', got.join());
});

// ---------------------------------------------------------------- Layers

const GROUND: Partial<Record<LayerId, Terrain>> = { underwater: Terrain.Seabed, canopy: Terrain.Platform, divine: Terrain.Marble };

check('spawning: a player in a layer gets its zone fauna on their own ground, within the cap; the surface is left alone', () => {
  const notes: string[] = [];
  for (const z of LAYER_ZONES) {
    const layer = LAYER_REGIONS.find((q) => q.zone === z)!.layer;
    arena = arenaIn(z, GROUND[layer] ?? Terrain.CaveFloor, 40);
    reset();
    A.p.x = arena.x;
    A.p.y = arena.y;
    B.p.x = arena.x + 3;
    B.p.y = arena.y;
    const allowed = new Set(ZONE_FAUNA[z].map((e) => e.kind));
    for (const e of ZONE_FAUNA[z]) {
      const pk = MONSTERS[e.kind].pack;
      if (pk?.leader) allowed.add(pk.leader);
    }
    for (let i = 0; i < 80; i++) realSpawn(4, [A.p, B.p]);
    const all = [...game.monsters.values()].filter((m) => !m.trialKey);
    assert(all.length >= 4, `${z}: ${all.length} monsters`);
    assert(all.length <= LAYER_CAP && all.length <= 2 * (LAYER_WILD_PER_PLAYER - 1 + 5) /* each player's last pack may go over */, `${z}: ${all.length} monsters`);
    for (const m of all) {
      assert(layerOf(m) === layer && zoneAt(m.x, m.y, world.w, world.h) === z, `${z}: ${m.kind} in ${layerOf(m)}`);
      assert(allowed.has(m.kind), `${z}: ${m.kind}`);
    }
    notes.push(`${z} ${all.length}`);
  }
  return notes.join(', ');
});

check('caps: a full underground leaves the whole cap to the surface', () => {
  arena = arenaIn('ironroot', Terrain.CaveFloor, 30);
  reset();
  for (let i = 0; i < LAYER_CAP; i++) spawn('cave_crawler', (i % 20) - 10, Math.floor(i / 20));
  assert(game.mobs.roomAt(arena.x, arena.y) <= 0, 'layer not full');
  assert(game.mobs.roomAt(300, 300) === game.mobs.cap, `surface room ${game.mobs.roomAt(300, 300)}`);
  assert(game.mobs.spawnAround('cave_crawler', arena.x, arena.y, 3, 3, 8) === 0, 'spawned over the cap');
});

check('no sun without a sky: night kinds stay alive by day underground, and burn on the surface', () => {
  reset();
  setNight(false);
  A.p.x = arena.x + 15;
  A.p.y = arena.y;
  const m = spawn('undead_soldier', -10, 0);
  m.noBurn = false;
  sim(3);
  assert(m.hp === m.maxHp, `burnt underground: ${m.hp}/${m.maxHp}`);
  const c = [...world.byType('core')][0]!;
  A.p.x = c.x + 30;
  A.p.y = c.y;
  const s2 = game.mobs.create('undead_soldier', c.x + 40, c.y, 1, 1, 1);
  game.monsters.set(s2.id, s2);
  sim(2);
  assert(s2.hp < s2.maxHp, 'did not burn on the surface');
  assert(pickWildKind(game, arena.x, arena.y, false), 'nothing by day');
});

check('night stalkers and early hunters stay on the surface', () => {
  reset();
  setNight(true);
  world.day = 1;
  A.p.x = arena.x;
  A.p.y = arena.y;
  B.p.x = arena.x + 2;
  B.p.y = arena.y;
  const beats = (game as unknown as { beats?: { update(dt: number): void } }).beats;
  assert(beats, 'game.beats');
  for (let i = 0; i < 100; i++) {
    world.simTime += 0.5;
    beats.update(0.5);
  }
  assert(![...game.monsters.values()].some((m) => m.huntKey), 'hunted underground');
  assert(!A.p.danger && !A.p.stalkOut, 'alerts underground');
  setNight(false);
  world.day = 5;
});

check('swimming ground: monsters walk on seabed and currents', () => {
  arena = arenaIn('reef', Terrain.Seabed, 25);
  for (let x = -20; x <= 20; x++) world.setTerrain(Math.floor(arena.x) + x, Math.floor(arena.y), Terrain.Current);
  reset();
  place(A.p, 8, 0);
  const m = spawn('spine_puffer', 0, 0);
  damageMonster(game, m, 1, hitBy(A));
  const d0 = Math.hypot(m.x - A.p.x, m.y - A.p.y);
  sim(2);
  assert(Math.hypot(m.x - A.p.x, m.y - A.p.y) < d0 - 2, 'did not move');
});

check('fallen realm: three bosses, own names, own respawn, only Morvath is the zone boss', () => {
  type Z = { zone: ZoneId; kind: MonsterKind; extra?: boolean; bossId: string | null };
  const list = (game.zoneBosses.list() as unknown as Z[]).filter((b) => b.zone === 'fallen');
  const kinds = list.map((b) => b.kind).sort().join();
  assert(kinds === 'fallen_belthas,fallen_ishkara,fallen_morvath', kinds || 'none');
  for (const b of list) {
    const m = game.zoneBosses.forceSpawn('fallen', b.kind);
    assert(m && m.name === MONSTERS[b.kind].name && layerAt(m.x, m.y) === 'divine', `${b.kind}: ${m?.name}`);
  }
  assert(game.zoneBosses.current('fallen')?.kind === 'fallen_morvath', 'zone boss');
  const isk = game.zoneBosses.current('fallen', 'fallen_ishkara')!;
  game.zoneBosses.recordDamage(isk, A.p.key, isk.maxHp);
  assert(game.zoneBosses.onDeath(isk), 'death not handled');
  const saved = game.zoneBosses.toSave();
  assert(saved['extra:fallen_ishkara'] && !saved.fallen, JSON.stringify(saved));
});

check('every new kind fights for 12 s (hp full, then low) without an error', () => {
  arena = arenaIn('stonehalls', Terrain.CaveFloor, 25);
  let hurt = 0;
  for (const k of KINDS) {
    reset();
    place(A.p, 4, 0);
    const m = spawn(k, 0, 0, 20);
    if (MONSTERS[k].behavior === 'neutral') damageMonster(game, m, 1, hitBy(A));
    const hp0 = A.p.hp;
    sim(7);
    m.hp = m.maxHp * 0.3;
    sim(5);
    if (A.p.hp < hp0) hurt++;
    else throw new CheckError(`${k} never hurt a standing player`);
    assert(m.burrowed || damageMonster(game, m, m.hp * 20 + 1e4, hitBy(A)) > 0 || m.untargetable || !game.monsters.has(m.id), `${k} cannot be hit`);
    sim(1.5);
  }
  return `${hurt} kinds`;
});

check('no server errors', () => {
  assert(!serverErrors.length, serverErrors.slice(0, 3).join(' | '));
});

void LAYERS;
out(`\n${passed} passed, ${failed} failed`);
if (failures.length) out(failures.map((f) => `  - ${f}`).join('\n'));
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
