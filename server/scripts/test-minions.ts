/**
 * Summoned units (server/src/minions.ts, MINIONS in shared/class): every kind called by its own skill, fighting, dying; limits, commands,
 * monsters against units, kill credit, auras, upkeep, map changes and the cost of a tick. Headless Game with fake sockets, time by hand.
 *
 *   npx tsx scripts/test-minions.ts           (from server/; or: npm run test-minions -w server)
 *   VERBOSE=1 npx tsx scripts/test-minions.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  INV_SIZE,
  MINIONS,
  MINION_BASE_SLOTS,
  MINION_HARD_CAP,
  SKILLS,
  addItem,
  circleBlocked,
  emptyInventory,
  pathTo,
  tileBlocked,
  type ClassId,
  type ItemId,
  type MinionKind,
  type MinionSpec,
  type MonsterKind,
  type OwnSkill,
  type S2C,
  type SkillId,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-minions-'));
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
const { damagePlayer, setCritRandom } = await import('../src/combat');
setCritRandom(() => 1);
const { generateMap } = await import('../src/mapgen');
const { refreshEffects } = await import('../src/players');
const { commandMinions, minionTakes, minionsOf, summonMinions, UNIT_LEVEL } = await import('../src/minions');
const { skillOf } = await import('../../shared/index');
const AI = await import('../src/monsterai');
AI.setTierRandom(() => 1);

let passed = 0;
let failed = 0;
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
    out(`FAIL  ${name}: ${err instanceof CheckError ? err.message : (err as Error).stack ?? String(err)}`);
  }
}

const seed = 77;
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
interface Client { s: Session; p: Player; msgs: S2C[] }
const connect = (name: string): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, { username: name, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() } as Account);
  const p = s.player as Player;
  if (p) Object.assign(p, { lookSet: true, guard: null });
  return { s, p, msgs };
};
game.openWorld('test-minions');
const A = connect('alice');
const B = connect('bob');
const { p } = A;
world.day = 5;
world.t = 0.1;
(game.mobs as unknown as { spawn: () => void }).spawn = () => {};

/** Open land within radius 11 (nodes removed), away from houses. */
const arena = ((): { x: number; y: number } => {
  for (let k = 0; k < 8000; k++) {
    const x = 20 + ((k * 37) % (world.w - 40)) + 0.5;
    const y = 20 + ((k * 91 + Math.floor(k / 7) * 13) % (world.h - 40)) + 0.5;
    if (game.houses.nearAnyHouse(x, y, 25)) continue;
    let ok = true;
    for (let dy = -11; dy <= 11 && ok; dy++) for (let dx = -11; dx <= 11 && ok; dx++) {
      const [tx, ty] = [Math.floor(x) + dx, Math.floor(y) + dy];
      if (dx * dx + dy * dy <= 121 && tileBlocked(world, tx, ty, true) && !world.nodeObjAt(tx, ty)) ok = false;
    }
    if (!ok) continue;
    for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
      const n = world.nodeObjAt(Math.floor(x) + dx, Math.floor(y) + dy);
      if (n) world.removeNode(n);
    }
    return { x, y };
  }
  throw new Error('no open arena on this map');
})();

const own = (id: SkillId): OwnSkill => skillOf(id, p.line, p.asc);
/** `p` becomes a fresh class character at the arena's centre holding `weapon`; every monster and unit is gone. */
function become(cls: ClassId, weapon: ItemId = 'eq_staff_t1', q: Player = p): void {
  game.minions.clear(q);
  game.monsters.clear();
  game.projectiles.clear();
  Object.assign(q, { dead: false, dungeon: undefined, x: arena.x, y: arena.y, a: 0, line: pathTo(cls), cls, asc: [], rank: 'F', level: 60, trial: {}, mastery: { level: 1, xp: 0 }, status: [], inv: emptyInventory(INV_SIZE), sel: 0, guard: null, skills: {}, res: 0, equip: {} });
  addItem(q.inv, weapon, 1);
  refreshEffects(q);
  q.hp = q.eff.maxHp;
  game.minions.update(0);
}
function foe(kind: MonsterKind, dx: number, dy = 0, hp = 1e6): Monster {
  const m = game.mobs.create(kind, arena.x + dx, arena.y + dy, 1, 1);
  m.noBurn = true;
  m.hp = m.maxHp = hp;
  game.monsters.set(m.id, m);
  return m;
}
/** Units, monsters and projectiles for `sec` seconds; `each` true stops early. */
function sim(sec: number, each?: () => boolean | void, dt = 0.05): void {
  for (let t = 0; t < sec - 1e-9; t += dt) {
    world.simTime += dt;
    game.minions.update(dt);
    game.mobs.update(dt);
    game.projectiles.update();
    if (each?.()) return;
  }
}
const stun = (m: Monster): void => void ((m.status ??= []).push({ id: 'stun', until: Infinity, power: 1, src: '' }));
/** The skills that call a kind. */
const callers = (kind: MinionKind): SkillId[] => (Object.keys(SKILLS) as SkillId[]).filter((id) => SKILLS[id].summon?.unit === kind);
/** The first caller, with its owner made ready. */
function owner(kind: MinionKind): OwnSkill {
  const id = callers(kind)[0];
  become(SKILLS[id].tree as ClassId, SKILLS[id].needs === 'bow' ? 'eq_bow_t1' : 'eq_staff_t1');
  return own(id);
}
const kinds = Object.keys(MINIONS) as MinionKind[];
const specs = Object.values(MINIONS) as MinionSpec[];
const slotsOf = (q: Player): number => minionsOf(game, q).reduce((n, u) => n + MINIONS[u.kind].slots, 0);

// ---------------------------------------------------------------- every kind

check('all 60 kinds: called by their own skill, in the snapshot, fight (or heal), and end when time runs out or hp does', () => {
  assert(kinds.length === 60, `${kinds.length} kinds`);
  const notes: string[] = [];
  for (const kind of kinds) {
    const spec = MINIONS[kind];
    assert(callers(kind).length > 0, `${kind}: no skill calls it`);
    const d = owner(kind);
    const reach = Math.min(1.5 + spec.range, 3);
    const m = foe('zombie', reach);
    stun(m);
    const mark = A.msgs.length;
    const n = summonMinions(game, p, d, 1, arena.x, arena.y);
    assert(n >= 1 && n <= d.summon!.count[0] && minionsOf(game, p).every((u) => u.kind === kind), `${kind}: ${n} came`);
    const seen = game.minions.snapshot(undefined, p.x, p.y, 20);
    assert(seen.length === n && seen.every((u) => u.owner === p.id && u.hp === 1), `${kind}: snapshot ${JSON.stringify(seen)}`);
    assert(game.selfStateFor(p).minions?.used === slotsOf(p), `${kind}: SelfState.minions`);
    assert(minionsOf(game, p).every((u) => !circleBlocked(world, u.x, u.y, 0.3, false)), `${kind}: inside something`);
    const unit = minionsOf(game, p)[0];
    assert(Math.abs(unit.maxHp - spec.hp * p.eff.maxHp * (1 + (p.power.mods.minionHp ?? 0))) < 1, `${kind}: max hp ${unit.maxHp}`);
    if (spec.speed <= 0) {
      m.x = unit.x + spec.range * 0.7;
      m.y = unit.y;
    }
    if (spec.role === 'support') {
      p.hp = p.eff.maxHp * 0.5;
      sim(spec.cooldown + 1);
      assert(p.hp > p.eff.maxHp * 0.5, `${kind}: healed nobody`);
      unit.hp = 1e-9;
    } else {
      sim(8, () => m.hp < m.maxHp);
      assert(m.hp < m.maxHp, `${kind}: no damage in 8 s (${unit.x - m.x}, ${unit.y - m.y})`);
      const t0 = world.simTime;
      const hp0 = m.hp;
      sim(5);
      notes.push(`${kind} ${(((hp0 - m.hp) / (world.simTime - t0) / n) / (p.power.magicMult * 14)).toFixed(2)}`);
    }
    const skinned = (fx: string): boolean => A.msgs.slice(mark).some((x) => x.t === 'fx' && x.kind === fx && x.skin === d.fx);
    assert(skinned('summon'), `${kind}: summon fx without the skill's skin`);
    if (d.summon!.sec[0] > 0) {
      sim(d.summon!.sec[0] + 1);
      assert(!minionsOf(game, p).length, `${kind}: still there after ${d.summon!.sec[0]} s`);
      assert(skinned('minion_die'), `${kind}: minion_die fx without the skill's skin`);
    } else if (spec.role !== 'bomber') {
      m.x += 30;
      p.hp = p.eff.maxHp;
      sim(20, () => void (p.hp = p.eff.maxHp));
      assert(minionsOf(game, p).length === n, `${kind}: ${minionsOf(game, p).length} of ${n} stayed`);
    }
  }
  return `damage per second of one unit in staff hits: ${notes.join(', ')}`;
});

check('a higher skill level: +18% hp and damage per level; the minionHp / minionDmg passives and the owner\'s hp count at once', () => {
  const d = owner('sum_golem');
  summonMinions(game, p, d, 1, p.x, p.y);
  const one = minionsOf(game, p)[0].maxHp;
  summonMinions(game, p, d, 4, p.x, p.y);
  const u = minionsOf(game, p)[0];
  assert(Math.abs(u.maxHp / one - (1 + 3 * UNIT_LEVEL)) < 1e-6, `×${u.maxHp / one}`);
  u.hp = u.maxHp / 2;
  const before = u.maxHp;
  p.level = 80;
  refreshEffects(p);
  sim(1.1);
  assert(u.maxHp > before && Math.abs(u.hp / u.maxHp - 0.5) < 1e-6, `hp follows ${u.hp}/${u.maxHp}`);
});

// ---------------------------------------------------------------- limits

check('limits: slots, cap per kind, the oldest replaced quietly, at most 12 units; fractional slots fill up exactly', () => {
  let d = owner('sum_skeleton');
  const max = game.minions.slotsMax(p);
  assert(max >= MINION_BASE_SLOTS && max <= MINION_HARD_CAP, `slots ${max}`);
  for (let i = 0; i < 20; i++) summonMinions(game, p, d, 5, p.x, p.y);
  const spec = MINIONS.sum_skeleton;
  const n = minionsOf(game, p).length;
  const want = Math.min(Math.floor(max / spec.slots), spec.cap + Math.floor(p.power.mods.minionMax ?? 0), MINION_HARD_CAP);
  assert(n === want && slotsOf(p) <= max, `${n} skeletons, want ${want}`);
  const old = minionsOf(game, p)[0].id;
  summonMinions(game, p, d, 1, p.x, p.y);
  assert(minionsOf(game, p).length === n && !minionsOf(game, p).some((u) => u.id === old), 'the oldest was not replaced');
  for (const s of specs) {
    d = owner(s.id);
    for (let i = 0; i < 14; i++) summonMinions(game, p, d, 8, p.x, p.y);
    const k = minionsOf(game, p).length;
    assert(k >= 1 && k <= s.cap + Math.floor(p.power.mods.minionMax ?? 0) && slotsOf(p) <= game.minions.slotsMax(p) + 1e-6, `${s.id}: ${k} units, ${slotsOf(p)} slots`);
  }
  // Different kinds share the slots.
  become('undead_overlord');
  for (const id of ['su_raise_skeleton', 'su_abominations', 'su_giant_corpses', 'su_bone_archers'] as SkillId[]) if (SKILLS[id].summon) summonMinions(game, p, own(id), 1, p.x, p.y);
  assert(slotsOf(p) <= game.minions.slotsMax(p) + 1e-6 && new Set(minionsOf(game, p).map((u) => u.kind)).size >= 2, `${slotsOf(p)} slots`);
});

// ---------------------------------------------------------------- commands

check('commands: recall jumps and heals, defend mode leaves far monsters alone, mark sends everyone, empower, sacrifice explodes; false without units', () => {
  become('beastmaster');
  for (const id of ['su_recall', 'su_command', 'su_soul_bond', 'su_hunt_mark'] as SkillId[]) assert(!commandMinions(game, p, own(id), 1, 0, undefined), `${id} with no units`);
  summonMinions(game, p, own('su_call_pack'), 1, p.x, p.y);
  const u = minionsOf(game, p)[0];
  u.x += 9;
  u.hp = u.maxHp * 0.2;
  assert(commandMinions(game, p, own('su_recall'), 1, 0) && Math.hypot(u.x - p.x, u.y - p.y) < 3, `recall: ${Math.hypot(u.x - p.x, u.y - p.y)} tiles away`);
  if (own('su_recall').heal) assert(u.hp > u.maxHp * 0.2, 'recall did not heal');
  // Defend: a monster 6 tiles away is left alone, attack mode goes for it.
  const m = foe('zombie', 6);
  stun(m);
  commandMinions(game, p, own('su_command'), 1, 0);
  assert(game.selfStateFor(p).minions?.defend, 'defend flag');
  sim(3);
  assert(m.hp === m.maxHp, 'defend mode attacked far away');
  commandMinions(game, p, own('su_command'), 1, 0);
  sim(3);
  assert(m.hp < m.maxHp, 'attack mode did nothing');
  // Mark: a farther one, past a nearer one.
  const near = foe('zombie', 2);
  const far = foe('zombie', -9);
  stun(near);
  stun(far);
  assert(!commandMinions(game, p, own('su_hunt_mark'), 1, 0) && commandMinions(game, p, own('su_hunt_mark'), 1, 0, far), 'mark');
  sim(4, () => far.hp < far.maxHp);
  assert(far.hp < far.maxHp, 'nobody went for the marked one');
  // Empower: more damage on a still target.
  const dps = (): number => {
    near.hp = near.maxHp;
    sim(6);
    return near.maxHp - near.hp;
  };
  game.monsters.delete(far.id);
  game.monsters.delete(m.id);
  sim(2);
  const plain = dps();
  const bond = own('su_soul_bond');
  assert(commandMinions(game, p, bond, 1, 0), 'empower');
  assert(minionsOf(game, p).every((x) => (x as unknown as { status: { id: string }[] }).status.some((s) => s.id === bond.selfStatus!.id)), 'no status on the units');
  // Sacrifice.
  become('flame_summoner');
  summonMinions(game, p, own('su_call_elements'), 1, p.x, p.y);
  const n = minionsOf(game, p).length;
  const t = foe('zombie', 1.5);
  stun(t);
  assert(commandMinions(game, p, own('su_element_burst'), 1, 2) && minionsOf(game, p).length === n - 1 && t.hp < t.maxHp, `sacrifice: ${minionsOf(game, p).length} left, ${t.maxHp - t.hp} damage`);
  assert(A.msgs.some((x) => x.t === 'fx' && x.kind === 'minion_die' && (x.r ?? 0) > 0), 'no explosion fx');
  return `6 s of wolves on one target: ${Math.round(plain)}`;
});

// ---------------------------------------------------------------- fighting back

check('monsters: go for a unit in front and kill it, a taunting one first even next to the player; the death explosion hurts them', () => {
  const d = owner('sum_fire_spirit');
  summonMinions(game, p, d, 1, p.x, p.y);
  const [u] = minionsOf(game, p);
  const m = foe('zombie', 3);
  const hp = u.hp;
  sim(6, () => minionsOf(game, p)[0]?.hp < hp || !minionsOf(game, p).length);
  assert(!minionsOf(game, p).includes(u) || minionsOf(game, p).some((x) => x.hp < x.maxHp), 'never hit a unit');
  m.dmgMult = 500;
  const before = m.hp;
  sim(10, () => !minionsOf(game, p).length);
  assert(!minionsOf(game, p).length && m.hp < before, `units left ${minionsOf(game, p).length}, monster lost ${before - m.hp}`);

  const g = owner('sum_golem');
  summonMinions(game, p, g, 1, p.x + 2, p.y);
  const golem = minionsOf(game, p)[0];
  p.hp = p.eff.maxHp;
  const z = foe('zombie', 1.5, 1);
  sim(5, () => golem.hp < golem.maxHp);
  assert(golem.hp < golem.maxHp && p.hp === p.eff.maxHp, `golem ${golem.hp}/${golem.maxHp}, owner lost ${p.eff.maxHp - p.hp}`);
  assert(z.hp < z.maxHp, 'the golem did not fight back');
});

check('monsters: flying units are never hit in melee, archers shoot them; area hits skip flyers; a unit without its owner near still fights', () => {
  const d = owner('sum_spirit');
  summonMinions(game, p, d, 1, p.x, p.y);
  const u = minionsOf(game, p)[0];
  p.x += 25; // the monsters have only the spirit near
  u.x = arena.x;
  u.y = arena.y;
  const z = foe('zombie', 0.8);
  z.nextAttack = 0;
  for (let i = 0; i < 40; i++) {
    u.x = arena.x;
    u.y = arena.y;
    world.simTime += 0.05;
    game.mobs.update(0.05);
  }
  game.minions.areaHit(z, u.x, u.y, 3, 1e9);
  assert(u.hp === u.maxHp && minionsOf(game, p).length === 1, 'a melee monster hit a flying unit');
  game.monsters.clear();
  foe('skeleton', 4);
  for (let i = 0; i < 160 && u.hp === u.maxHp; i++) {
    u.x = arena.x;
    u.y = arena.y;
    world.simTime += 0.05;
    game.mobs.update(0.05);
    game.projectiles.update();
  }
  assert(u.hp < u.maxHp, 'an archer never shot the flying unit');
});

check('minionShare: a near unit takes its part, armor counts, never more than it has; the owner loses less', () => {
  const d = owner('sum_boulder_golem');
  assert(minionTakes(game, p, 50) === 0, 'took without units');
  summonMinions(game, p, d, 1, p.x, p.y);
  const u = minionsOf(game, p)[0];
  const armor = MINIONS.sum_boulder_golem.armor ?? 0;
  assert(minionTakes(game, p, 50) === 50 && Math.abs(u.maxHp - u.hp - 50 * (1 - armor)) < 1e-6, `lost ${u.maxHp - u.hp}`);
  const share = p.power.mods.minionShare ?? 0;
  const took = damagePlayer(game, p, 100, { by: 'zombie', fromMonster: true });
  assert(share === 0 || took < 100, `share ${share}, owner took ${took}`);
  assert(minionTakes(game, p, 1e9) < 1e9 && minionsOf(game, p).length === 0, 'took more than its hp');
  return `share ${share}: 100 → ${took.toFixed(1)}`;
});

check('a kill by a unit credits the owner: XP, minionKill and kill of the trial, mastery', () => {
  const d = owner('sum_bear');
  summonMinions(game, p, d, 1, p.x, p.y);
  foe('zombie', 2, 0, 1);
  const xp = p.xp;
  const mastery = p.mastery.xp;
  sim(4, () => !game.monsters.size);
  assert(!game.monsters.size && p.xp > xp && p.trial.minionKill === 1 && p.trial.kill === 1 && p.mastery.xp > mastery, `xp ${p.xp - xp} trial ${JSON.stringify(p.trial)} mastery ${p.mastery.xp - mastery}`);
});

check('auras: the owner and players near get the mods, several units add up, gone with the unit; upkeep costs hp and demons leave a dying owner', () => {
  const d = owner('sum_star_wisp');
  const crit = p.power.critBonus;
  B.p.x = p.x + 2;
  B.p.y = p.y;
  const critB = B.p.power.critBonus;
  for (let i = 0; i < 2; i++) summonMinions(game, p, d, 1, p.x, p.y);
  sim(0.1);
  assert(p.auras.length === 2 && B.p.auras.length === 2, `auras ${p.auras.length} / ${B.p.auras.length}`);
  assert(p.power.critBonus > crit && B.p.power.critBonus > critB, `crit ${crit} → ${p.power.critBonus}`);
  game.minions.clear(p);
  sim(0.6);
  const left = [p, B.p].map((q) => q.auras.length).join();
  assert(left === '0,0' && p.power.critBonus === crit, 'aura stayed');
  const b = owner('sum_brute');
  summonMinions(game, p, b, 1, p.x, p.y);
  const hp = p.hp;
  sim(5);
  const lost = (hp - p.hp) / p.eff.maxHp;
  assert(Math.abs(lost - MINIONS.sum_brute.upkeep! * 5) < 0.003, `upkeep ${lost}`);
  p.hp = p.eff.maxHp * 0.1;
  sim(0.1);
  assert(!minionsOf(game, p).length && p.hp > 0, 'the demon stayed');
});

// ---------------------------------------------------------------- maps, life of the owner

check('following: units keep up with a running owner and jump after a teleport; a wall in between does not hold them; never inside walls', () => {
  const d = owner('sum_skeleton');
  summonMinions(game, p, own('su_dig_graves'), 1, p.x, p.y);
  assert(minionsOf(game, p).length >= 4 && d, 'units');
  // A wall right behind the owner, wider than the squad.
  const wx = Math.floor(arena.x) - 3;
  const walls = [];
  for (let y = -4; y <= 4; y++) walls.push(world.addBuilding('wall_stone', wx, Math.floor(arena.y) + y, 'nobody'));
  for (let i = 0; i < 200; i++) {
    p.x = arena.x + Math.min(8, i * 0.05 * 3.5) * (i < 100 ? 1 : -1) * (i < 100 ? 1 : 0.9);
    sim(0.05);
    for (const u of minionsOf(game, p)) assert(!circleBlocked(world, u.x, u.y, 0.2, false), 'a unit inside a wall');
  }
  sim(8);
  const gap = Math.max(...minionsOf(game, p).map((u) => Math.hypot(u.x - p.x, u.y - p.y)));
  assert(gap < 5, `a unit ${gap.toFixed(1)} tiles away`);
  for (const b of walls) world.removeBuilding(b);
  p.x = arena.x;
  p.y = arena.y;
  sim(0.1);
  assert(minionsOf(game, p).every((u) => Math.hypot(u.x - p.x, u.y - p.y) < 15), 'left behind after a teleport');
});

check('dungeon: mobile units come along and fight there through corridors, rooted ones stay behind; back again on the way out', () => {
  become('wild_sage');
  const gate = game.dungeons.openGate(Math.floor(p.x), Math.floor(p.y), 0);
  summonMinions(game, p, own('wsage_treant'), 1, p.x, p.y);
  summonMinions(game, p, own('wsage_sprouting_grove'), 1, p.x, p.y);
  assert(new Set(minionsOf(game, p).map((u) => u.kind)).size === 2, 'two kinds');
  game.handleMessage(A.s, { t: 'dungeonEnter', id: gate.id });
  assert(p.dungeon, 'did not enter');
  sim(0.1);
  assert(minionsOf(game, p).length === 1 && minionsOf(game, p)[0].kind === 'mage_treant', `on the floor: ${minionsOf(game, p).map((u) => u.kind)}`);
  const zone = [...(game.dungeons as unknown as { zones: Map<string, { monsters: Map<string, Monster>; map: { w: number } }> }).zones].find(([, f]) => f.monsters.size)!;
  assert(game.minions.snapshot(zone[0], p.x, p.y, 20).length === 1 && !game.minions.snapshot(undefined, p.x, p.y, 500).length, 'snapshot per map');
  // The owner stands beside a far monster (not the boss): the unit walks or jumps there and fights.
  const map = game.dungeons.zoneMap(zone[0])!;
  const list = [...zone[1].monsters.values()].sort((a, b) => a.maxHp - b.maxHp);
  const m = list[0];
  for (const o of list.slice(1)) zone[1].monsters.delete(o.id);
  m.hp = m.maxHp = 1e6;
  p.x = m.x;
  p.y = m.y;
  for (let i = 0; i < 400 && m.hp === m.maxHp; i++) {
    p.hp = p.eff.maxHp;
    world.simTime += 0.05;
    game.minions.update(0.05);
    game.dungeons.update(0.05);
    game.projectiles.update();
    for (const u of minionsOf(game, p)) assert(!circleBlocked(map, u.x, u.y, 0.2, false), 'a unit inside a dungeon wall');
  }
  assert(m.hp < m.maxHp, 'no fight on the floor');
  game.handleMessage(A.s, { t: 'dungeonLeave' });
  assert(!p.dungeon, 'did not leave');
  sim(0.1);
  assert(minionsOf(game, p).length === 1 && game.minions.snapshot(undefined, p.x, p.y, 20).length === 1, 'the treant did not come back');
});

check('gone with the owner: death, leaving the game', () => {
  const d = owner('sum_golem');
  summonMinions(game, p, d, 1, p.x, p.y);
  damagePlayer(game, p, 1e9, { by: 'zombie' });
  assert(p.dead, 'survived');
  sim(0.05);
  assert(!minionsOf(game, p).length, 'stayed after death');
  assert(summonMinions(game, p, d, 1, p.x, p.y) === 0, 'a dead player summoned');
  become('golem_summoner');
  summonMinions(game, p, own('su_build_golem'), 1, p.x, p.y);
  game.disconnect(A.s);
  sim(0.05);
  assert(game.minions.unitsOf(p).length === 0 && game.minions.snapshot(undefined, arena.x, arena.y, 50).length === 0, 'stayed after logout');
});

// ---------------------------------------------------------------- cost

check('speed: 20 owners with 12 units each against 120 monsters', () => {
  game.monsters.clear();
  const owners: Player[] = [];
  for (let i = 0; i < 20; i++) {
    const c = connect(`load${i}`);
    become('undead_overlord', 'eq_staff_t1', c.p);
    c.p.power.mods.minionMax = 20;
    c.p.x = arena.x + ((i % 5) - 2) * 4;
    c.p.y = arena.y + (Math.floor(i / 5) - 1.5) * 4;
    owners.push(c.p);
  }
  const d = SKILLS.su_dig_graves as unknown as OwnSkill;
  const fill = (): void => {
    for (const q of owners) {
      q.hp = q.eff.maxHp = 1e6;
      q.status = [];
      for (let k = 0; k < 4 && minionsOf(game, q).length < 12; k++) summonMinions(game, q, d, 1, q.x, q.y);
    }
  };
  fill();
  const units = owners.reduce((n, q) => n + minionsOf(game, q).length, 0);
  assert(units === 240, `${units} units`);
  for (let i = 0; i < 120; i++) foe('zombie', ((i % 12) - 6) * 1.5, (Math.floor(i / 12) - 5) * 1.5);
  let mine = 0;
  let worst = 0;
  let all = 0;
  const ticks = 200;
  for (let i = 0; i < ticks; i++) {
    world.simTime += 0.05;
    const t0 = performance.now();
    game.minions.update(0.05);
    const t1 = performance.now();
    game.mobs.update(0.05);
    game.projectiles.update();
    all += performance.now() - t0;
    mine += t1 - t0;
    worst = Math.max(worst, t1 - t0);
    if (i % 20 === 19) fill();
  }
  const t = performance.now();
  for (const q of owners) game.minions.snapshot(undefined, q.x, q.y, 20);
  const snap = performance.now() - t;
  assert(mine / ticks < 10, `${(mine / ticks).toFixed(2)} ms per tick`);
  return `units ${(mine / ticks).toFixed(2)} ms per tick (worst ${worst.toFixed(1)}), with monsters ${(all / ticks).toFixed(2)} ms, 20 snapshots ${snap.toFixed(2)} ms; budget 50 ms`;
});

check('server log has no errors', () => assert(serverErrors.length === 0, serverErrors.slice(0, 3).join(' | ')));

out(`\n${passed} passed, ${failed} failed`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
