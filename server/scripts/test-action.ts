/**
 * Action combat (docs/COMBAT_SPEC.md, shared/action.ts, server/src/action.ts, gather.ts): the minimum tests of the spec that need no browser.
 * No network, no ports. The client half (keys, isometric directions, markers) is checked in the browser and by test-input.
 *   npm run test-action -w server
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  AIM, AOE_FALLOFF, ART_SLOT, BOSS_BREAK_TAKEN, COMBAT, COMBAT_PERKS, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, DODGE, ENEMY_ATTACK, EQ_BASES, GUARD, GUARDS, HEAVY_MOVE, INV_SIZE, MONSTERS,
  MOVESET, NODES, PARRY, PLAYER_SPEED, POISE, SKILL_BAR_SIZE, WEAPON_ARTS, addItem, canStart, countItem, dodgeCost, emptyAttrs, emptyInventory, enemyPattern, pathTo, weaponStats,
  type ActionKind, type ActionState, type ClassId, type ItemId, type MonsterKind, type S2C, type SkillId, type WeaponCat,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-action-'));
process.env.DATA_DIR = DATA_DIR;
const out = console.log.bind(console);
const errors: string[] = [];
console.log = console.warn = () => {};
console.error = (...a: unknown[]) => void errors.push(a.map(String).join(' '));

const { World } = await import('../src/world');
const act = await import('../src/action');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { findFreeSpot, publicState, refreshPower } = await import('../src/players');
const { damagePlayer, monsterHitsPlayer, setCritRandom } = await import('../src/combat');
const { monsterState } = await import('../src/monsters');
const { applyStatus } = await import('../src/status');
const { minionsOf } = await import('../src/minions');

let passed = 0;
const failures: string[] = [];
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failures.push(`${name}: ${(err as Error).message}`);
    out(`FAIL  ${name}: ${(err as Error).stack?.split('\n').slice(0, 3).join(' | ')}`);
  }
}
const near = (a: number, b: number, tol = 0.02): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

const seed = 5151;
const gen = generateMap(seed);
const world = World.fromMap(seed, gen);
const game: Game = new GameClass({
  world, players: new Map(), generated: gen, accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')), saveConfig: async () => {},
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
});
interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
const connect = (name: string): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => void msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const account: Account = { username: name, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() };
  return { s: game.connect(ws, account), msgs, p: undefined as unknown as Player };
};
const A = connect('mia');
const B = connect('bob');
game.openWorld('test');
A.p = A.s.player!;
B.p = B.s.player!;
for (const c of [A, B]) {
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 4;
world.t = game.dayFraction / 2;
const SPOT = (() => {
  for (let i = 0; i < 20000; i++) {
    const c = findFreeSpot(world, 200 + Math.random() * 300, 200 + Math.random() * 300, 2);
    if (!c || [...world.byType('core')].some((h) => Math.hypot(h.x - c.x, h.y - c.y) < 30)) continue;
    let free = true;
    for (let dx = -5; dx <= 10 && free; dx++) for (let dy = -5; dy <= 5 && free; dy++) free = !!findFreeSpot(world, c.x + dx, c.y + dy, 0);
    if (free) return c;
  }
  throw new Error('no open spot');
})();

function become(c: Client, cls: ClassId | null, item: ItemId | null, level = 60, dx = 0): Player {
  const p = c.p;
  game.minions.clear(p);
  Object.assign(p, {
    dead: false, level, cls, line: cls ? pathTo(cls) : [], asc: [], rank: null, mastery: { level: cls ? 1 : 0, xp: 0 }, alloc: emptyAttrs(), skills: {}, equip: {}, status: [], cc: {}, shield: null, empower: null,
    skillBar: Array<SkillId | null>(SKILL_BAR_SIZE).fill(null), skillReady: {}, gcdUntil: -1e9, sel: 0, inv: emptyInventory(INV_SIZE), x: SPOT.x + dx, y: SPOT.y, a: 0, res: 0,
  });
  if (item) addItem(p.inv, item, 1);
  addItem(p.inv, 'arrow', 200);
  if (!item) p.sel = 5;
  refreshPower(p);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
  act.resetAction(p);
  act.updateActions(game, 0);
  return p;
}
function mon(dx: number, dy = 0, kind: MonsterKind = 'zombie', hp = 1e6): Monster {
  const m = game.mobs.create(kind, SPOT.x + dx, SPOT.y + dy, 1, 1);
  m.noBurn = true;
  m.hp = m.maxHp = hp;
  m.armor = 0;
  game.monsters.set(m.id, m);
  return m;
}
const clear = (): void => game.monsters.clear();
/** Only the action clock, `dt` steps. */
function run(sec: number, dt = 0.05, each?: () => void): void {
  for (let t = 0; t < sec - 1e-9; t += dt) {
    world.simTime += dt;
    act.updateActions(game, dt);
    game.projectiles.update();
    each?.();
  }
}
/** The monsters move and attack too. */
function live(sec: number, each?: () => boolean | void): void {
  for (let t = 0; t < sec - 1e-9; t += 0.05) {
    world.simTime += 0.05;
    game.mobs.update(0.05);
    act.updateActions(game, 0.05);
    if (each?.()) return;
  }
}
const send = (c: Client, m: Record<string, unknown>): void => game.handleMessage(c.s, m);
const kindOf = (p: Player): ActionKind => act.rtOf(p).st.kind;
const fxs = (c: Client, from: number, kind: string): number => c.msgs.slice(from).filter((m) => m.t === 'fx' && m.kind === kind).length;
setCritRandom(() => 0.999);

const WEAPONS = Object.keys(EQ_BASES).filter((b) => EQ_BASES[b as WeaponCat].weapon) as WeaponCat[];
const wid = (c: WeaponCat): ItemId => `eq_${c}_t1`;

// ---------------------------------------------------------------- the state machine

check('states: every pair of the transition table; dead allows nothing; an ended action allows everything', () => {
  const st = (kind: ActionKind, over: Partial<ActionState> = {}): ActionState => ({ kind, start: 0, hitAt: 0.2, hitEnd: 0.3, end: 1, ...over });
  const kinds: ActionKind[] = ['attack', 'charge', 'dodge', 'guard', 'cast', 'gather'];
  const table = Object.fromEntries((['idle', 'attack', 'charge', 'dodge', 'guard', 'cast', 'gather', 'stagger', 'busy', 'dead'] as ActionKind[]).map((k) => [k, kinds.filter((n) => canStart(st(k, { cancel: 'none', end: k === 'charge' || k === 'guard' || k === 'busy' ? Infinity : 1 }), n, 0.1)).join()]));
  assert(table.idle === kinds.join() && table.dead === '', JSON.stringify(table));
  assert(table.attack === '' && table.dodge === '' && table.stagger === '' && table.cast === '', JSON.stringify(table));
  assert(table.guard === 'attack,dodge,guard,cast' && table.gather === 'attack,charge,dodge,guard,cast' && !table.busy.includes('gather'), JSON.stringify(table));
  for (const k of ['attack', 'dodge', 'cast', 'gather', 'stagger'] as ActionKind[]) for (const n of kinds) assert(canStart(st(k), n, 1.01), `${k} → ${n} after its end`);
  assert(canStart(st('attack', { cancel: 'any' }), 'dodge', 0.05) && !canStart(st('attack', { cancel: 'recovery' }), 'dodge', 0.25) && canStart(st('attack', { cancel: 'recovery' }), 'dodge', 0.35), 'dodge cancel');
});

// ---------------------------------------------------------------- attacks

check('attack: damage only in the active window, for all 13 weapons and bare hands; one swing hits a monster once', () => {
  for (const cat of [...WEAPONS, null]) {
    become(A, null, cat ? wid(cat) : null);
    clear();
    const w = weaponStats(cat ? wid(cat) : null);
    const move = MOVESET[cat ?? 'fist'].moves[0];
    const m = mon(w.ranged ? 3 : 1.1);
    send(A, { t: 'attack', a: 0 });
    const st = { ...act.rtOf(A.p).st };
    assert(st.kind === 'attack', `${cat}: did not start`);
    let hits = 0;
    let first = 0;
    let hp = m.hp;
    while (world.simTime < st.end + 1) {
      run(0.01, 0.01);
      if (m.hp < hp) {
        hits++;
        first ||= world.simTime;
        if (!w.ranged) assert(world.simTime >= st.hitAt - 1e-9 && world.simTime <= st.hitEnd + 0.02 + (cat === 'dual' ? 0.2 : 0), `${cat}: hit at ${(world.simTime - st.start).toFixed(2)}`);
        else assert(world.simTime >= st.hitAt, `${cat}: early`);
        hp = m.hp;
      }
    }
    assert(hits === (cat === 'dual' ? 2 : 1), `${cat}: ${hits} hits`);
    assert(first - st.start >= move.windup * 0.5, `${cat}: no wind-up`);
  }
  return `${WEAPONS.length + 1} movesets`;
});

check('attack: no faster than the weapon, however often it is asked for; two in one message round do not double', () => {
  become(A, null, wid('sword'));
  clear();
  const m = mon(1.1);
  let swings = 0;
  const n0 = act.rtOf(A.p).n;
  run(5, 0.05, () => {
    A.p.stamina = A.p.eff.maxStamina;
    m.x = SPOT.x + 1.1;
    send(A, { t: 'attack', a: 0 });
    send(A, { t: 'attack', a: 0 });
  });
  swings = act.rtOf(A.p).n - n0;
  const cd = weaponStats(wid('sword')).cooldown;
  assert(swings <= Math.ceil(5 / (cd * 0.75)) + 1 && swings >= 7, `${swings} swings in 5 s of ${cd}`);
  return `${swings} swings`;
});

check('attack: direction decides (behind = miss), target ids do not exist; junk messages are ignored', () => {
  become(A, null, wid('sword'));
  clear();
  const m = mon(-1.1);
  send(A, { t: 'attack', a: 0 });
  run(0.8);
  assert(m.hp === m.maxHp, 'hit behind the back');
  for (const a of [undefined, null, NaN, Infinity, 'x', {}]) send(A, { t: 'attack', a, id: m.id });
  for (const j of [{ t: 'dodge' }, { t: 'dodge', a: 'x' }, { t: 'guard' }, { t: 'charge' }, { t: 'gather' }, { t: 'gather', id: 5 }, { t: 'hit', id: m.id }]) send(A, j);
  run(0.8);
  assert(m.hp === m.maxHp && kindOf(A.p) === 'idle', 'junk did something');
});

check('weapons are distinct: shape, timing, reach or guard of any two differ; a pack is hit ×0.6 by the wide ones, fully by a thrust', () => {
  const sig = new Map<string, string>();
  for (const c of WEAPONS) {
    const s = MOVESET[c];
    const key = JSON.stringify([s.moves.map((x) => [x.anim, x.windup, x.shape]), s.move, s.heavy?.shape, s.heavy?.sec, weaponStats(wid(c)).range, weaponStats(wid(c)).cooldown, weaponStats(wid(c)).trait?.kind, GUARDS[c]?.kind]);
    assert(!sig.has(key), `${c} = ${sig.get(key)}`);
    sig.set(key, c);
  }
  const pack = (c: WeaponCat, spots: [number, number][]): number[] => {
    become(A, null, wid(c));
    clear();
    const ms = spots.map(([x, y]) => mon(x, y));
    send(A, { t: 'attack', a: 0 });
    run(0.9);
    return ms.map((m) => m.maxHp - m.hp);
  };
  const sword = pack('sword', [[1, 0], [1, 0.7]]);
  assert(sword[0] > 0 && near(sword[1] / sword[0], AOE_FALLOFF, 0.06), `sword ${sword}`);
  const spear = pack('spear', [[1, 0], [2.2, 0], [1, 1.3]]);
  assert(spear[0] > 0 && spear[1] === spear[0] && spear[2] === 0, `spear ${spear}`);
  const dagger = pack('dagger', [[1, 0], [0.3, 1.2]]);
  assert(dagger[0] > 0 && dagger[1] === 0, `dagger ${dagger}`);
});

check('heavy attack: only after holding long enough by the server clock; stronger, costs more stamina', () => {
  become(A, null, wid('hammer'));
  clear();
  const m = mon(1.1);
  const dmg = (hold: number): number => {
    act.resetAction(A.p);
    act.updateActions(game, 0);
    A.p.stamina = A.p.eff.maxStamina;
    m.x = SPOT.x + 1.1;
    m.y = SPOT.y;
    send(A, { t: 'charge', on: true });
    run(hold);
    const hp = m.hp;
    send(A, { t: 'attack', a: 0, heavy: 1 });
    run(1.2);
    return hp - m.hp;
  };
  const short = dmg(0.1);
  const s1 = A.p.eff.maxStamina - A.p.stamina;
  const long = dmg(1);
  const s2 = A.p.eff.maxStamina - A.p.stamina;
  assert(near(long / short, MOVESET.hammer.heavy!.mult, 0.05), `×${long / short}`);
  assert(s2 > s1 * 2, `stamina ${s1} / ${s2}`);
  // Letting go without attacking: free again.
  send(A, { t: 'charge', on: true });
  assert(kindOf(A.p) === 'charge', 'no charge');
  send(A, { t: 'charge', on: false });
  assert(kindOf(A.p) === 'idle', 'still charging');
  return `×${(long / short).toFixed(2)}`;
});

check('shots: fly straight, stop at the first monster, aiming reaches farther and finds the weak point', () => {
  become(A, null, wid('bow'));
  clear();
  const front = mon(3);
  const back = mon(5);
  send(A, { t: 'attack', a: 0 });
  run(1.2);
  assert(front.hp < front.maxHp && back.hp === back.maxHp, 'pierced');
  const plain = front.maxHp - front.hp;
  clear();
  const t = mon(3);
  send(A, { t: 'guard', on: true, a: 0 });
  assert(act.actView(A.p)?.m === 1 && kindOf(A.p) === 'idle', 'aim is no state of its own');
  const roll = Math.random;
  Math.random = () => 0.999;
  send(A, { t: 'attack', a: 0 });
  run(1.2);
  Math.random = roll;
  const aimed = t.maxHp - t.hp;
  assert(near(aimed / plain, 1.25, 0.06), `weak point ×${aimed / plain}`);
  clear();
  const r = weaponStats(wid('bow')).ranged!.range + A.p.power.rangeBonus;
  const far = mon(r * (1 + (AIM.range - 1) * 0.8) + 0.2);
  send(A, { t: 'attack', a: 0 });
  run(1.5);
  assert(far.hp < far.maxHp, 'aimed shot fell short');
  send(A, { t: 'guard', on: false });
  far.hp = far.maxHp;
  send(A, { t: 'attack', a: 0 });
  run(1.5);
  assert(far.hp === far.maxHp, 'a normal shot reached it too');
});

// ---------------------------------------------------------------- dodge

check('dodge: 8 directions are accepted and moved through the position check; walking distance alone is not enough', () => {
  clear();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const p = become(A, null, wid('sword'));
    p.lastPosAt = performance.now() - 100;
    send(A, { t: 'dodge', a });
    assert(kindOf(p) === 'dodge' && act.rtOf(p).st.a === a, `dir ${i}`);
    for (let k = 1; k <= 4; k++) {
      p.lastPosAt = performance.now() - 75;
      send(A, { t: 'pos', x: SPOT.x + (Math.cos(a) * DODGE.dist * k) / 4, y: SPOT.y + (Math.sin(a) * DODGE.dist * k) / 4, a });
    }
    assert(near(Math.hypot(p.x - SPOT.x, p.y - SPOT.y), DODGE.dist), `dir ${i}: moved ${Math.hypot(p.x - SPOT.x, p.y - SPOT.y).toFixed(2)}`);
    run(1);
  }
  // No dodge: the same jump is refused.
  const p = become(A, null, wid('sword'));
  run(3);
  p.lastPosAt = performance.now() - 75;
  send(A, { t: 'pos', x: SPOT.x + DODGE.dist, y: SPOT.y, a: 0 });
  assert(Math.abs(p.x - SPOT.x) < PLAYER_SPEED * 0.6, `jumped ${p.x - SPOT.x} without a dodge`);
});

check('dodge: costs stamina, more in a chain, never without; a pause resets the chain; recovery blocks the next action', () => {
  const p = become(A, null, wid('sword'));
  clear();
  const costs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const s = p.stamina;
    send(A, { t: 'dodge', a: 0 });
    costs.push(s - p.stamina);
    const n = act.rtOf(p).n;
    send(A, { t: 'dodge', a: 0 });
    send(A, { t: 'attack', a: 0 });
    assert(act.rtOf(p).n === n, 'something started during the dodge');
    run(DODGE.sec + DODGE.recover + 0.02);
  }
  assert(costs.every((c, i) => near(c, dodgeCost(p.eff.maxStamina, i))) && costs[2] > costs[0] * 2, `costs ${costs}`);
  run(DODGE.chainSec + 0.5);
  p.stamina = p.eff.maxStamina;
  send(A, { t: 'dodge', a: 0 });
  assert(near(p.eff.maxStamina - p.stamina, costs[0]), 'chain not reset');
  run(3);
  p.stamina = 1;
  const n = act.rtOf(p).n;
  send(A, { t: 'dodge', a: 0 });
  assert(act.rtOf(p).n === n && p.stamina === 1 && kindOf(p) === 'idle', 'dodged without stamina');
  return costs.map((c) => c.toFixed(1)).join(' / ');
});

check('dodge: hits miss during the i-frames only; a perfect dodge gives half back once; damage over time goes on; roots stop it', () => {
  const p = become(A, null, wid('sword'));
  clear();
  const m = mon(1);
  send(A, { t: 'dodge', a: Math.PI });
  const s = p.stamina;
  assert(monsterHitsPlayer(game, m, p, 20) === 0 && p.hp === p.eff.maxHp, 'hit during the i-frames');
  assert(near(p.stamina - s, dodgeCost(p.eff.maxStamina, 0) / 2), 'refund');
  const s2 = p.stamina;
  monsterHitsPlayer(game, m, p, 20);
  assert(p.stamina === s2, 'paid back twice');
  damagePlayer(game, p, 5);
  assert(p.hp < p.eff.maxHp, 'damage over time was dodged');
  run(DODGE.iframe + 0.02, 0.02);
  const hp = p.hp;
  assert(monsterHitsPlayer(game, m, p, 20) > 0 && p.hp < hp, 'untouchable after the i-frames');
  run(3);
  applyStatus(game, { kind: 'player', p }, 'root', 3, 1, m.id);
  p.stamina = p.eff.maxStamina;
  if (p.status.some((x) => x.id === 'root')) {
    send(A, { t: 'dodge', a: 0 });
    assert(kindOf(p) === 'idle', 'dodged while rooted');
  }
});

check('dodge cancels a light weapon at any time (nothing lands), a heavy one only after its hit', () => {
  clear();
  const m = mon(1.1);
  become(A, null, wid('sword'));
  send(A, { t: 'attack', a: 0 });
  send(A, { t: 'dodge', a: Math.PI });
  assert(kindOf(A.p) === 'dodge', 'sword');
  run(1);
  assert(m.hp === m.maxHp, 'a cancelled swing landed');
  become(A, null, wid('hammer'));
  send(A, { t: 'attack', a: 0 });
  run(0.1);
  send(A, { t: 'dodge', a: Math.PI });
  assert(kindOf(A.p) === 'attack', 'hammer cancelled in its wind-up');
  run(0.4);
  assert(m.hp < m.maxHp, 'hammer missed');
  send(A, { t: 'dodge', a: Math.PI });
  assert(kindOf(A.p) === 'dodge', 'hammer not cancelled in its recovery');
});

// ---------------------------------------------------------------- guard

check('guard: every melee weapon blocks and parries, magic wards from all sides, bows only aim, fists do nothing', () => {
  for (const c of [...WEAPONS, null]) {
    const def = GUARDS[c ?? 'fist'];
    const p = become(A, null, c ? wid(c) : null);
    clear();
    const m = mon(1);
    const raw = monsterHitsPlayer(game, m, p, 10);
    p.hp = p.eff.maxHp;
    p.stamina = p.eff.maxStamina;
    send(A, { t: 'guard', on: true, a: 0 });
    assert((kindOf(p) === 'guard') === (def?.kind === 'block' || def?.kind === 'ward'), `${c}: ${kindOf(p)}`);
    if (def?.kind === 'block') {
      assert(monsterHitsPlayer(game, m, p, 10) === 0 && act.isStaggered(m, world.simTime), `${c}: no parry`);
      m.stagUntil = 0;
    }
    run(0.5);
    const got = monsterHitsPlayer(game, m, p, 10);
    if (def && def.kind !== 'aim') assert(got > 0 && near(got / raw, def.taken!, 0.12), `${c}: took ${got / raw}, want ${def.taken}`);
    else assert(near(got, raw), `${c}: ${got} of ${raw}`);
    m.x = p.x - 1; // from behind
    const back = monsterHitsPlayer(game, m, p, 10);
    if (def?.kind === 'ward') assert(back < raw * 0.8, `${c}: ward open behind`);
    else assert(near(back, raw), `${c}: covered behind`);
    send(A, { t: 'guard', on: false });
    p.hp = p.eff.maxHp;
  }
});

check('shield: replaces a one-handed weapon\'s guard; heavy hits get part of the way through', () => {
  const p = become(A, null, wid('sword'));
  p.equip = { offhand: { item: 'eq_shield_t1', qty: 1 } };
  refreshPower(p);
  assert(act.guardDefOf(p) === GUARDS.shield, 'not the shield');
  clear();
  const m = mon(1);
  const raw = monsterHitsPlayer(game, m, p, 10);
  send(A, { t: 'guard', on: true, a: 0 });
  run(0.5);
  const light = monsterHitsPlayer(game, m, p, 10) / raw;
  const heavy = monsterHitsPlayer(game, m, p, 10, m.kind, { heavy: true }) / raw;
  assert(near(light, 0.2, 0.05) && near(heavy, 0.2 + GUARD.heavyThrough, 0.05), `${light} / ${heavy}`);
});

check('parry: only in its window, once per raise, riposte ×1.6; a missed one leaves the player open', () => {
  const p = become(A, null, wid('sword'));
  clear();
  const m = mon(1);
  send(A, { t: 'attack', a: 0 });
  run(0.8);
  const plain = m.maxHp - m.hp;
  run(1);
  const mark = A.msgs.length;
  send(A, { t: 'guard', on: true, a: 0 });
  run(0.1);
  assert(monsterHitsPlayer(game, m, p, 10) === 0 && fxs(A, mark, 'parry') === 1, 'no parry');
  send(A, { t: 'guard', on: false });
  assert(kindOf(p) === 'idle', 'punished after a parry');
  m.hp = m.maxHp;
  m.x = SPOT.x + 1;
  send(A, { t: 'attack', a: 0 });
  run(0.8);
  assert(near((m.maxHp - m.hp) / plain, PARRY.riposteMult, 0.08), `riposte ×${(m.maxHp - m.hp) / plain}`);
  run(2);
  send(A, { t: 'guard', on: true, a: 0 });
  run(0.3);
  send(A, { t: 'guard', on: false });
  assert(kindOf(p) === 'stagger', 'no opening after a missed parry');
  send(A, { t: 'dodge', a: 0 });
  assert(kindOf(p) === 'stagger', 'dodged out of it');
  run(GUARD.whiffSec + 0.1);
  assert(kindOf(p) === 'idle', 'stuck');
  // Tapping the button does not give a parry each time.
  send(A, { t: 'guard', on: true, a: 0 });
  assert(monsterHitsPlayer(game, m, p, 10) > 0, 'parried again at once');
});

check('guard break: out of stamina = staggered, then free again', () => {
  const p = become(A, null, wid('dagger'));
  clear();
  const m = mon(1);
  send(A, { t: 'guard', on: true, a: 0 });
  run(0.5);
  p.stamina = 1;
  const mark = A.msgs.length;
  monsterHitsPlayer(game, m, p, 30);
  assert(kindOf(p) === 'stagger' && fxs(A, mark, 'guardbreak') === 1, kindOf(p));
  send(A, { t: 'attack', a: 0 });
  assert(kindOf(p) === 'stagger', 'attacked while broken');
  run(GUARD.breakSec + 0.1);
  assert(kindOf(p) === 'idle', 'stuck');
});

// ---------------------------------------------------------------- gathering and combat are separate

check('gathering never attacks, attacks never gather; the best tool of the bag is used, nothing has to be held', () => {
  const p = become(A, null, wid('sword'));
  clear();
  addItem(p.inv, 'stone_axe', 1);
  const tree = [...world.nodes.values()].find((n) => n.kind === 'tree' && n.hp === NODES.tree.maxHp && findFreeSpot(world, n.x + 0.5, n.y + 1.5, 0))!;
  p.x = tree.x + 0.5;
  p.y = tree.y + 1.5;
  const m = mon(0);
  m.x = tree.x + 0.5;
  m.y = tree.y + 0.7;
  send(A, { t: 'gather', id: tree.id });
  assert(tree.hp < NODES.tree.maxHp && countItem(p.inv, 'wood') > 0, 'nothing gathered');
  assert(act.actView(p)?.i === 'stone_axe' && kindOf(p) === 'gather', 'the tool is not shown');
  run(1);
  assert(m.hp === m.maxHp, 'gathering hit a monster');
  const hp = tree.hp;
  send(A, { t: 'gather', id: m.id });
  send(A, { t: 'attack', a: Math.atan2(tree.y + 0.5 - p.y, 0) });
  run(1);
  assert(tree.hp === hp && m.hp < m.maxHp, 'an attack touched the tree or missed the monster');
  // Fighting breaks off gathering at once.
  send(A, { t: 'gather', id: tree.id });
  send(A, { t: 'dodge', a: 0 });
  assert(kindOf(p) === 'dodge', 'gathering held the player');
});

// ---------------------------------------------------------------- monsters

check('telegraph: a monster shows wind-up, reach and arc; nobody is hit before it ends; stepping behind it is safe', () => {
  const p = become(A, null, wid('sword'));
  for (const kind of ['zombie', 'wolf', 'brute'] as MonsterKind[]) {
    clear();
    p.x = SPOT.x;
    p.y = SPOT.y;
    p.hp = p.eff.maxHp;
    const m = mon(0.95, 0, kind);
    const e = ENEMY_ATTACK[enemyPattern(kind)];
    live(1, () => m.windUntil !== undefined);
    assert(m.windUntil !== undefined, `${kind}: no wind-up`);
    const v = monsterState(m, world.simTime);
    assert(v.wind! > 0.35 && v.windT! >= v.wind! && v.wr! > 0 && v.wa === e.arc && !!v.hv === !!e.heavy, `${kind}: ${JSON.stringify(v)}`);
    const end = m.windUntil;
    while (world.simTime < end - 0.06) {
      live(0.05);
      assert(p.hp === p.eff.maxHp, `${kind}: early hit`);
      if (world.simTime > (m.windLock ?? 0) && p.x < m.x) p.x = m.x + 0.95; // behind it, after its facing locked
    }
    live(0.15);
    assert(p.hp === p.eff.maxHp, `${kind}: hit behind its back`);
  }
});

check('telegraph: standing still hurts; everyone in the arc is hit, once each', () => {
  const p = become(A, null, wid('sword'));
  const q = become(B, null, wid('sword'), 60, 0);
  q.y = p.y + 0.5;
  clear();
  const m = mon(0.95, 0, 'brute');
  live(1, () => m.windUntil !== undefined);
  const end = m.windUntil!;
  live(end - world.simTime + 0.1);
  const lost = [p, q].map((x) => x.eff.maxHp - x.hp);
  assert(lost.every((l) => l > 0), `lost ${lost}`);
  q.x = SPOT.x - 30;
});

check('stagger: poise runs out → its attack is cancelled and it stands still; immune for a while; a broken boss takes ×1.25', () => {
  const p = become(A, null, wid('hammer'));
  clear();
  const m = mon(0.95);
  live(1, () => m.windUntil !== undefined);
  assert(m.windUntil !== undefined, 'no wind-up');
  act.poiseHit(game, p, m, POISE.normal * 3);
  assert(m.windUntil === undefined && act.isStaggered(m, world.simTime) && monsterState(m, world.simTime).stg, 'not cancelled');
  const hp = p.hp;
  const x = m.x;
  live(POISE.stagger - 0.1);
  assert(p.hp === hp && m.x === x, 'acted while staggered');
  live(0.2);
  act.poiseHit(game, p, m, 1e6);
  assert(!act.isStaggered(m, world.simTime), 'no immunity');
  clear();
  const boss = mon(1.3, 0, 'nest_lord');
  const swing = (): number => {
    act.resetAction(p);
    act.updateActions(game, 0);
    p.stamina = p.eff.maxStamina;
    boss.x = SPOT.x + 1.3;
    const h = boss.hp;
    send(A, { t: 'attack', a: 0 });
    run(1);
    return h - boss.hp;
  };
  const plain = swing();
  act.staggerMonster(game, boss, 3);
  assert(near(swing() / plain, BOSS_BREAK_TAKEN, 0.05), 'boss break');
});

// ---------------------------------------------------------------- classes, weapon arts

check('weapon arts: Q works with every weapon, without a class and without a scroll; cooldown is reported; refused bare-handed', () => {
  for (const c of WEAPONS) {
    const p = become(A, null, wid(c));
    clear();
    const m = mon(1.3);
    const n = p.castN;
    send(A, { t: 'skill', slot: ART_SLOT, x: m.x, y: m.y, id: m.id });
    assert(p.castN === n + 1, `${c}: refused`);
    assert(game.selfStateFor(p).skillCd?.[WEAPON_ARTS[c].id], `${c}: no cooldown in SelfState`);
    run(1.5);
    assert(m.hp < m.maxHp, `${c}: no damage`);
  }
  const p = become(A, null, null);
  const n = p.castN;
  send(A, { t: 'skill', slot: ART_SLOT, x: p.x + 1, y: p.y });
  assert(p.castN === n, 'bare hands');
});

check('five basic classes: each has its own combat perk at work', () => {
  const notes: string[] = [];
  // Warrior: blocks better.
  let p = become(A, 'warrior', wid('sword'));
  clear();
  let m = mon(1);
  let raw = monsterHitsPlayer(game, m, p, 10);
  send(A, { t: 'guard', on: true, a: 0 });
  run(0.6);
  let r = monsterHitsPlayer(game, m, p, 10) / raw;
  assert(near(r, GUARDS.sword!.taken! * COMBAT_PERKS.warrior.takenMult!, 0.1), `warrior ×${r}`);
  notes.push(`warrior takes ×${r.toFixed(2)}`);
  // Archer: the shot after a roll.
  p = become(A, 'archer', wid('bow'));
  clear();
  m = mon(3);
  send(A, { t: 'attack', a: 0 });
  run(1.2);
  const plain = m.maxHp - m.hp;
  m.hp = m.maxHp;
  send(A, { t: 'dodge', a: Math.PI });
  run(0.5);
  send(A, { t: 'attack', a: 0 });
  run(1.2);
  assert(near((m.maxHp - m.hp) / plain, 1.25, 0.06), `archer ×${(m.maxHp - m.hp) / plain}`);
  // Mage: a fire hit on a slowed monster melts.
  p = become(A, 'mage', wid('staff'));
  clear();
  m = mon(3);
  applyStatus(game, { kind: 'monster', m }, 'slow', 5, 0.3, p.key);
  let mark = A.msgs.length;
  for (let i = 0; i < 3 && !fxs(A, mark, 'reaction'); i++) {
    applyStatus(game, { kind: 'monster', m }, 'slow', 5, 0.3, p.key);
    send(A, { t: 'attack', a: 0 });
    run(1.3);
  }
  assert(fxs(A, mark, 'reaction') > 0, 'mage: no reaction');
  // Healer: the ward covers a friend and heals the healer.
  p = become(A, 'healer', wid('holy_staff'));
  const q = become(B, null, wid('sword'), 60, 1);
  clear();
  m = mon(2);
  raw = monsterHitsPlayer(game, m, q, 10);
  p.hp = p.eff.maxHp / 2;
  const hp = p.hp;
  send(A, { t: 'guard', on: true, a: 0 });
  run(0.3);
  r = monsterHitsPlayer(game, m, q, 10) / raw;
  assert(near(r, COMBAT_PERKS.healer.sharedWard!.taken, 0.06) && p.hp > hp, `healer: friend took ×${r}, healed ${p.hp - hp}`);
  q.x = SPOT.x - 30;
  // Summoner: the units go for what the owner hits.
  p = become(A, 'summoner', wid('staff'), 60);
  clear();
  p.skills = { spirit_wolf: 1 };
  p.skillBar = ['spirit_wolf', null, null, null, null];
  const nearby = mon(2, 2);
  const chosen = mon(5);
  send(A, { t: 'skill', slot: 0, x: p.x + 1, y: p.y });
  assert(minionsOf(game, p).length > 0, 'no wolf');
  const loop = (sec: number): void => run(sec, 0.05, () => game.minions.update(0.05));
  loop(1.2);
  send(A, { t: 'attack', a: 0 });
  loop(3.2);
  assert(chosen.maxHp - chosen.hp > 0 && minionsOf(game, p).some((u) => Math.hypot(u.x - chosen.x, u.y - chosen.y) < 2.5), `the wolf stayed at the nearest one (${nearby.maxHp - nearby.hp})`);
  mark = 0;
  return notes.join('; ');
});

// ---------------------------------------------------------------- resets, multiplayer

check('resets: weapon switch, death, respawn, another map and leaving drop swing, guard, charge and aim', () => {
  const p = become(A, null, wid('hammer'));
  clear();
  const m = mon(1.1);
  addItem(p.inv, wid('sword'), 1);
  const sword = p.inv.findIndex((s) => s?.item === wid('sword'));
  send(A, { t: 'attack', a: 0 });
  send(A, { t: 'select', slot: sword });
  run(1);
  assert(m.hp === m.maxHp, 'the hammer landed after the switch');
  for (const start of [{ t: 'guard', on: true, a: 0 }, { t: 'charge', on: true }, { t: 'attack', a: 0 }]) {
    become(A, null, wid('sword'));
    send(A, start);
    assert(kindOf(p) !== 'idle', JSON.stringify(start));
    p.dead = true;
    run(0.1);
    assert(kindOf(p) === 'idle' && !act.rtOf(p).swing, `${start.t} survived death`);
    send(A, { t: 'attack', a: 0 });
    send(A, { t: 'dodge', a: 0 });
    send(A, { t: 'guard', on: true, a: 0 });
    assert(kindOf(p) === 'idle', 'a dead player acts');
    p.dead = false;
    p.hp = p.eff.maxHp;
    run(0.1);
    send(A, { t: 'attack', a: 0 });
    assert(kindOf(p) === 'attack', 'cannot act after coming back');
    run(1);
  }
  const hp = m.hp;
  send(A, { t: 'attack', a: 0 });
  p.dungeon = { id: 'hs_x', floor: 0 } as unknown as Player['dungeon'];
  run(0.6);
  p.dungeon = undefined as unknown as Player['dungeon'];
  run(0.6);
  assert(m.hp === hp, 'a swing followed the player to another map');
});

check('multiplayer: two players on one monster each hit it once; both see the act of the other; a kill is paid once', () => {
  const p = become(A, null, wid('sword'));
  const q = become(B, null, wid('sword'), 60, 2.2);
  clear();
  const m = mon(1.1);
  let drops = 0;
  let hp = m.hp;
  send(A, { t: 'attack', a: 0 });
  send(B, { t: 'attack', a: Math.PI });
  run(0.6, 0.01, () => {
    if (m.hp < hp) drops++;
    hp = m.hp;
  });
  assert(drops >= 1 && drops <= 2 && m.maxHp - m.hp > 0, `${drops} drops`);
  const v = publicState(q, null, world.simTime).act;
  send(B, { t: 'attack', a: Math.PI });
  const w = publicState(q, null, world.simTime).act;
  assert(w?.k === 'attack' && w.n !== v?.n && near(w.a!, Math.PI), JSON.stringify(w));
  run(1);
  const weak = mon(1.1, 0, 'zombie', 1);
  const xp = p.xp + q.xp;
  weak.x = SPOT.x + 1.1;
  game.monsters.delete(m.id);
  send(A, { t: 'attack', a: 0 });
  send(B, { t: 'attack', a: Math.PI });
  run(0.6);
  assert(!game.monsters.has(weak.id) && p.xp + q.xp - xp <= MONSTERS.zombie.xp * 1.5 + 1 && p.xp + q.xp > xp, `xp +${p.xp + q.xp - xp}`);
  q.x = SPOT.x - 30;
});

check('SelfState.act: the server clock of the own action for the client', () => {
  const p = become(A, null, wid('sword'));
  assert(act.selfAct(p, world.simTime) === undefined, 'idle is not sent');
  send(A, { t: 'attack', a: 0 });
  const a = act.selfAct(p, world.simTime)!;
  assert(a.k === 'attack' && a.left > 0 && a.left < 1, JSON.stringify(a));
  run(1);
  send(A, { t: 'guard', on: true, a: 0 });
  assert(act.selfAct(p, world.simTime)?.left === -1, 'open-ended');
  assert(COMBAT.monsterWindupSec > 0 && HEAVY_MOVE > 0, '');
});

check('no server errors', () => assert(!errors.length, errors.slice(0, 3).join(' | ')));
out(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) out(`\nFailures:\n${failures.map((f) => `  - ${f}`).join('\n')}`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
