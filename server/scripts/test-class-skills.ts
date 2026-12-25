/**
 * Every skill of every class through the real engine (cast.ts, status.ts, combat.ts, resource.ts, minions.ts): each class path casts all its
 * skills at monsters with a suitable weapon; what the fields of the skill promise must happen. Then focused tests of each mechanism.
 * The engine knows no skill or class id, so the tests pick their examples from the data by field.
 *
 *   npm run test-class-skills -w server        (VERBOSE=1: server log)
 */
import { attacker } from './action-lib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  CLASSES,
  CLASS_IDS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  EQ_BASES,
  INV_SIZE,
  LIFESTEAL_CAP,
  MINIONS,
  SKILLS,
  SKILL_BAR_SIZE,
  SKILL_IDS,
  addItem,
  atRank,
  barSkill,
  countItem,
  emptyAttrs,
  emptyInventory,
  isNight,
  pathTo,
  vfxOf,
  type ClassId,
  type ItemId,
  type OwnSkill,
  type S2C,
  type SkillId,
  type StatusId,
  type WeaponCat,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-class-skills-'));
process.env.DATA_DIR = DATA_DIR;
const out = console.log.bind(console);
const serverErrors: string[] = [];
const quiet =
  (isError: boolean) =>
  (...args: unknown[]): void => {
    const line = args.map((a) => (a instanceof Error ? (a.stack ?? a.message) : String(a))).join(' ');
    if (isError) serverErrors.push(line);
    if (process.env.VERBOSE) out(`  ${line}`);
  };
console.log = quiet(false);
console.warn = quiet(false);
console.error = quiet(true);

const { World } = await import('../src/world');
const act = await import('../src/action');
const { resetAction } = act;
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { findFreeSpot, refreshPower } = await import('../src/players');
const { damagePlayer, monsterHitsPlayer, setCritRandom } = await import('../src/combat');
const { skillCooldown, skillStamina } = await import('../src/skills');
const { applyStatus, canBeTargeted, tickMonsterStatus, tickPlayerStatus } = await import('../src/status');
const { classStarter } = await import('../src/classes');
const { grantClass } = await import('../src/progression');
const { minionsOf } = await import('../src/minions');
const { addPoints, resourceEvent, tickResource } = await import('../src/resource');

let passed = 0;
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
    const msg = err instanceof CheckError ? err.message : ((err as Error).stack ?? String(err));
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}
const near = (a: number, b: number, tol = 0.02): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------- sandbox

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
  /** World time of each message. */
  times: number[];
}
const seed = 5151;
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
  const times: number[] = [];
  const ws = { readyState: 1, send: (d: string) => void (msgs.push(JSON.parse(d) as S2C), times.push(game.world.simTime)), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const account: Account = { username: name, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() };
  return { s: game.connect(ws, account), msgs, times, p: undefined as unknown as Player };
};
// "mia": a name starting with "m" must not be taken for a monster id.
const A = connect('mia');
const B = connect('bob');
game.openWorld('test');
A.p = A.s.player!;
B.p = B.s.player!;
const p = A.p;
const q = B.p;
for (const x of [p, q]) {
  x.lookSet = true;
  x.guard = null;
}
world.day = 4;
world.t = game.dayFraction / 2;
if (isNight(world.t, game.dayFraction)) throw new Error('not day');

/** An open spot far from every core. */
const SPOT = (() => {
  for (let i = 0; i < 20000; i++) {
    const c = findFreeSpot(world, 20 + Math.random() * (world.w - 40), 20 + Math.random() * (world.h - 40), 2);
    if (!c || [...world.byType('core')].some((h) => Math.hypot(h.x - c.x, h.y - c.y) < 30)) continue;
    let free = true;
    for (let dx = -6; dx <= 10 && free; dx++) for (let dy = -4; dy <= 4 && free; dy++) free = !!findFreeSpot(world, c.x + dx, c.y + dy, 0);
    if (free) return c;
  }
  throw new Error('no open spot');
})();

const weaponItem = (c: WeaponCat): ItemId => `eq_${c}_t1`;
/** A weapon the class may use and the skill accepts. */
function weaponFor(cls: ClassId | null, d: OwnSkill): WeaponCat {
  const spec = cls ? CLASSES[cls] : null;
  const fits = (w: WeaponCat): boolean => {
    const def = EQ_BASES[w].weapon!;
    const kind = def.type;
    if (spec?.forbidden?.includes(w)) return false;
    return d.needs === 'bow' ? kind === 'ranged' : d.needs === 'staff' ? kind === 'magic' : d.needs === 'melee' ? kind === 'melee' : true;
  };
  const all = [...(spec?.weapons ?? []), 'sword', 'spear', 'bow', 'staff', 'wand', 'crossbow', 'dagger', 'axe'] as WeaponCat[];
  const w = all.find((x) => EQ_BASES[x]?.weapon && fits(x));
  if (!w) throw new CheckError(`no usable weapon for ${d.id}`);
  return w;
}

function clearMonsters(): void {
  game.monsters.clear();
}
function dummy(dx: number, dy = 0, kind: Monster['kind'] = 'zombie', hp = 1e6): Monster {
  const m = game.mobs.create(kind, SPOT.x + dx, SPOT.y + dy, 1, 1);
  m.noBurn = true;
  m.hp = m.maxHp = hp;
  game.monsters.set(m.id, m);
  return m;
}
function become(who: Player, cls: ClassId | null, weapon: ItemId | null, level = 60): void {
  game.minions.clear(who);
  game.projectiles.clear(); // zones and traps of the test before
  who.dead = false;
  who.level = level;
  who.line = cls ? pathTo(cls) : [];
  who.cls = cls;
  who.asc = [];
  who.rank = null;
  who.mastery = { level: cls ? 1 : 0, xp: 0 };
  who.alloc = emptyAttrs();
  who.skills = {};
  who.skillBar = Array<SkillId | null>(SKILL_BAR_SIZE).fill(null);
  who.inv = emptyInventory(INV_SIZE);
  if (weapon) addItem(who.inv, weapon, 1);
  addItem(who.inv, 'arrow', 500);
  who.sel = 0;
  who.equip = {};
  who.status = [];
  who.cc = {};
  who.shield = null;
  who.empower = null;
  who.skillReady = {};
  who.gcdUntil = -1e9;
  resetAction(who);
  who.lastCombatSim = -1e9;
  who.res = 0;
  who.resOf = '';
  who.x = SPOT.x;
  who.y = SPOT.y;
  refreshPower(who);
  tickResource(game, who, 0);
  who.hp = who.eff.maxHp;
  who.stamina = who.eff.maxStamina;
}
function setPoints(who: Player, n: number): void {
  who.res = Math.min(who.power.resource?.max ?? 0, n);
  refreshPower(who);
}
let onTick: (() => void) | null = null;
/** World time without monster AI. */
function run(sec: number, units = true): void {
  for (let t = 0; t < sec - 1e-9; t += 0.05) {
    world.simTime += 0.05;
    game.projectiles.update();
    for (const x of [p, q]) {
      tickPlayerStatus(game, x, world.simTime);
      tickResource(game, x, 0.05);
    }
    for (const m of [...game.monsters.values()]) tickMonsterStatus(game, m, world.simTime);
    if (units) game.minions.update(0.05);
    onTick?.();
  }
}
/** Puts the skill on the bar and casts it at (x, y); returns its text when refused. */
function cast(id: SkillId, x: number, y: number, target?: Monster, rank = 1): string | null {
  p.skills = { ...p.skills, [id]: rank };
  p.skillBar = [id, null, null, null];
  p.skillReady = {};
  p.gcdUntil = -1e9;
  resetAction(p);
  p.lastSkillToastAt = -1e9;
  const n = p.castN;
  const mark = A.msgs.length;
  game.handleMessage(A.s, { t: 'skill', slot: 0, x, y, ...(target ? { id: target.id } : {}) });
  if (p.castN !== n) return null;
  for (let i = A.msgs.length - 1; i >= mark; i--) {
    const m = A.msgs[i];
    if (m.t === 'toast') return m.text;
  }
  return 'refused without a text';
}
function hitNow(m: Monster): number {
  resetAction(p);
  p.stamina = p.eff.maxStamina;
  const hp = m.hp;
  attacker(act).attack(game, A.s, p, m);
  run(1.3, false);
  return hp - m.hp;
}
const own = (id: SkillId): OwnSkill => barSkill(id, [id, null, null, null], p.line, p.asc);
const has = (list: { id: StatusId }[] | undefined, id: StatusId): boolean => !!list?.some((s) => s.id === id);
/** First enabled class skill for which `f` holds. */
function find(f: (d: (typeof SKILLS)[string]) => unknown): { id: SkillId; cls: ClassId } {
  const id = SKILL_IDS.find((x) => SKILLS[x].tree !== 'common' && SKILLS[x].enabled !== false && f(SKILLS[x]));
  if (!id) throw new CheckError('no such skill in the data');
  return { id, cls: SKILLS[id].tree };
}
/** `find`, the caster ready for it with full points. */
function ready(f: (d: (typeof SKILLS)[string]) => unknown): OwnSkill {
  const { id, cls } = find(f);
  become(p, cls, null);
  const d = own(id);
  become(p, cls, weaponItem(weaponFor(cls, d)));
  setPoints(p, 1e9);
  clearMonsters();
  return d;
}

setCritRandom(() => 1);

// ---------------------------------------------------------------- the sweep

/** Casts `d` once as class `cls` and returns everything that did not happen as its fields say. */
function sweep(cls: ClassId | null, id: SkillId): string[] {
  const bad: string[] = [];
  become(p, cls, null);
  const d = own(id);
  become(p, cls, weaponItem(weaponFor(cls, d)));
  become(q, null, null);
  q.x += 0.6;
  clearMonsters();
  const mobs = [dummy(1.3), dummy(1.5, 0.5), dummy(1.5, -0.5)];
  if (d.executeBelow) for (const m of mobs) m.hp = m.maxHp * d.executeBelow * 0.5;
  // Commands need troops: any summoning skill of the path.
  if (d.target === 'minions' || (d.minion && d.minion !== 'mark')) {
    const s = p.line.flatMap((c) => CLASSES[c].skills).find((x) => SKILLS[x].summon);
    if (!s) return ['no summoning skill in the path'];
    game.minions.summon(p, own(s), 1, p.x, p.y);
  }
  setPoints(p, 1e9);
  p.hp = q.hp = p.eff.maxHp * 0.5;
  q.eff.maxHp = Math.max(q.eff.maxHp, 100);
  p.stamina = p.eff.maxStamina * 0.8;
  if (d.cleanse) for (const x of [p, q]) applyStatus(game, { kind: 'player', p: x }, 'poison', 60, 0.01, mobs[0].id);
  if (d.versus) for (const m of mobs) applyStatus(game, { kind: 'monster', m }, d.versus.status, 60, 0.01, p.key);

  const before = { hp: p.hp, st: p.stamina, res: p.res, x: p.x, y: p.y, arrows: countItem(p.inv, 'arrow'), mob: mobs.map((m) => m.hp) };
  const units0 = new Set(minionsOf(game, p).map((u) => u.id));
  const cd = skillCooldown(p, d, 1);
  const cost = skillStamina(p, d, 1);
  const seen = { dealt: 0, hit: 0, status: new Set<StatusId>(), self: new Set<StatusId>(), heal: 0, restore: 0, shield: 0, units: 0, unitSelf: new Set<StatusId>() };
  let hp = p.hp;
  let qhp = q.hp;
  const look = (): void => {
    for (const m of mobs) for (const s of m.status ?? []) seen.status.add(s.id);
    for (const s of p.status) seen.self.add(s.id);
    seen.heal = Math.max(seen.heal, p.hp - hp, q.hp - qhp);
    seen.shield = Math.max(seen.shield, p.shield?.hp ?? 0);
    seen.units = Math.max(seen.units, minionsOf(game, p).filter((u) => !units0.has(u.id)).length);
    for (const u of game.minions.unitsOf(p)) for (const s of u.status) seen.unitSelf.add(s.id);
  };
  onTick = look;
  const refused = cast(id, mobs[0].x, mobs[0].y, mobs[0]);
  if (refused) {
    onTick = null;
    return [`refused: ${refused}`];
  }
  const left = p.skillReady[id]! - world.simTime;
  if (!near(left, cd, 0.01) && !(p.power.mods.killCd ?? 0)) bad.push(`cooldown ${left.toFixed(2)} not ${cd.toFixed(2)}`);
  const hpCost = atRank(d.hpCost, 1) * p.eff.maxHp;
  hp = before.hp - hpCost;
  look();
  if (cost > 0 && !d.restore && !near(before.st - p.stamina, cost, 0.01)) bad.push(`stamina −${before.st - p.stamina} not ${cost}`);
  if (atRank(d.ammo, 1) && before.arrows - countItem(p.inv, 'arrow') !== atRank(d.ammo, 1)) bad.push('arrows');
  if (d.dash && Math.hypot(p.x - before.x, p.y - before.y) < atRank(d.dash, 1) * 0.8) bad.push('did not move');
  if (d.empower && p.empower?.id !== id) bad.push('no empower');
  if (d.gain && !d.spend && before.res < (p.power.resource?.max ?? 0) && p.res <= before.res) bad.push('no points');
  seen.restore = p.stamina - (before.st - cost);
  // Long enough for the flight, every hit and pulse (a trap has its victim on it at once).
  const dur = 0.8 + atRank(d.hits, 1) * (d.gap ?? 0.15) + (d.zone ? atRank(d.zone.dur, 1) : 0) + (d.chain ? 0.6 : 0);
  qhp = q.hp;
  // Units would add damage of their own: without them the monsters lose hp only to the skill.
  run(dur, !!d.minion);
  onTick = null;
  mobs.forEach((m, i) => {
    seen.dealt += before.mob[i] - m.hp;
    if (m.hp < before.mob[i]) seen.hit++;
  });

  const harms = d.target !== 'self' && d.target !== 'minions';
  // A `point` skill without an area only calls units there.
  const lands = harms && !(d.target === 'point' && !d.radius);
  if (d.mult.length && lands && !(seen.dealt > 0)) bad.push('no damage');
  if (d.chain && seen.hit < Math.min(3, 1 + atRank(d.chain.n, 1))) bad.push(`chain hit ${seen.hit}`);
  if (d.status && lands) {
    for (const st of [d.status, ...(d.extraStatus ?? [])]) if (!seen.status.has(st.id) && !(d.versus?.consume && d.versus.status === st.id)) bad.push(`no ${st.id} on the target`);
  }
  if (d.selfStatus) {
    const on = d.minion === 'empower' ? seen.unitSelf : seen.self;
    if (!on.has(d.selfStatus.id)) bad.push(`no own ${d.selfStatus.id}`);
  }
  if (d.heal && d.target !== 'minions' && !(seen.heal > 0)) bad.push('no heal');
  if (d.leech && !(seen.heal > 0)) bad.push('no leech');
  if (d.restore && !(seen.restore > 0)) bad.push('no restore');
  if (d.shield && !(seen.shield > 0)) bad.push('no shield');
  if (d.cleanse && has(p.status, 'poison')) bad.push('not cleansed');
  if (d.summon) {
    const want = Math.min(Math.round(atRank(d.summon.count, 1)), MINIONS[d.summon.unit].cap + Math.floor(p.power.mods.minionMax ?? 0));
    if (seen.units < 1 || seen.units > Math.round(atRank(d.summon.count, 1))) bad.push(`${seen.units} of ${want} units`);
  }
  for (const [k, v] of Object.entries({ hp: p.hp, stamina: p.stamina, res: p.res, x: p.x, y: p.y, shield: p.shield?.hp ?? 0, ...Object.fromEntries(mobs.map((m, i) => [`mob${i}`, m.hp + m.x + m.y])) })) {
    if (!Number.isFinite(v)) bad.push(`${k} is ${v}`);
  }
  if (p.dead) bad.push('the caster died');
  return bad;
}

const started = Date.now();
let casts = 0;
for (const line of [...new Set(CLASS_IDS.map((c) => CLASSES[c].line))]) {
  check(`every skill of every ${line} class does what its fields say`, () => {
    const bad: string[] = [];
    let n = 0;
    const classes = CLASS_IDS.filter((c) => CLASSES[c].line === line);
    for (const c of classes) {
      for (const id of pathTo(c).flatMap((x) => CLASSES[x].skills)) {
        if (SKILLS[id].enabled === false) continue;
        n++;
        try {
          for (const b of sweep(c, id)) bad.push(`${c}/${id}: ${b}`);
        } catch (err) {
          bad.push(`${c}/${id}: ${err instanceof CheckError ? err.message : (err as Error).stack}`);
        }
      }
    }
    casts += n;
    const uniq = [...new Set(bad.map((b) => b.slice(b.indexOf('/') + 1)))];
    assert(!bad.length, `${bad.length} problems, ${uniq.length} different:\n    ${uniq.slice(0, 40).join('\n    ')}`);
    return `${classes.length} classes, ${n} casts`;
  });
}
check('common skills without a class', () => {
  const bad = SKILL_IDS.filter((id) => SKILLS[id].tree === 'common').flatMap((id) => sweep(null, id).map((b) => `${id}: ${b}`));
  assert(!bad.length, bad.join(' | '));
});
clearMonsters();
run(12);

// ---------------------------------------------------------------- effects (shared/vfx.ts)

/** DUMP=file.json: the fx messages of every cast below, for looking at them in the browser. */
const dump: Record<string, { t: number; m: S2C }[]> = {};
check('every harming skill shows itself, and nothing is hurt before its effect arrives', () => {
  const bad: string[] = [];
  let n = 0;
  let flying = 0;
  for (const id of SKILL_IDS) {
    const base = SKILLS[id];
    if (base.enabled === false || !base.mult.length || base.target === 'self' || base.target === 'minions' || (base.minion && base.minion !== 'mark')) continue;
    const cls = base.tree === 'common' ? null : base.tree;
    become(p, cls, null);
    const d = own(id);
    become(p, cls, weaponItem(weaponFor(cls, d)));
    setPoints(p, 1e9);
    clearMonsters();
    const v = vfxOf(d);
    const far = d.arrows ? 1.2 : d.target === 'enemy' || d.target === 'point' || d.target === 'direction' ? (d.range > 0 ? Math.min(5.5, d.range * 0.85) : 1.2) : Math.min(1.4, atRank(d.radius, 1) || 1.4);
    const m = dummy(far);
    dummy(far + 0.8, 0.9);
    dummy(far + 0.6, -1);
    if (d.versus) applyStatus(game, { kind: 'monster', m }, d.versus.status, 60, 0.01, p.key);
    run(0.2, false);
    const mark = A.msgs.length;
    const t0 = world.simTime;
    const refused = cast(id, m.x, m.y, m);
    if (refused) {
      bad.push(`${id}: ${refused}`);
      continue;
    }
    run(2.2, false);
    const fx = A.msgs.slice(mark).flatMap((x, i) => (x.t === 'fx' ? [{ m: x, t: A.times[mark + i] - t0 }] : []));
    if (process.env.DUMP) dump[id] = fx.map((x) => ({ t: Math.round(x.t * 1000), m: { ...x.m, x: x.m.x - SPOT.x, y: x.m.y - SPOT.y, ...(x.m.x2 === undefined ? {} : { x2: x.m.x2 - SPOT.x, y2: (x.m.y2 ?? 0) - SPOT.y }) } as S2C }));
    const isNum = (k: string): boolean => k === 'dmg' || k === 'crit' || k === 'text' || k === 'status' || k === 'heal' || k === 'stagger' || k === 'reaction' || k === 'gain';
    const show = fx.filter((x) => !isNum(x.m.kind));
    const hurt = fx.find((x) => (x.m.kind === 'dmg' || x.m.kind === 'crit') && x.m.elem);
    n++;
    if (d.trap) {
      if (!show.some((x) => x.m.kind === 'trap')) bad.push(`${id}: no trap shown`);
      continue;
    }
    if (!show.length || show[0].t > 0.06) bad.push(`${id}: nothing to see at the cast`);
    if (d.fx && !show.some((x) => x.m.skin === d.fx)) bad.push(`${id}: no effect in the colours of ${d.fx}`);
    if (!hurt) {
      if (!d.summon) bad.push(`${id}: no damage`);
      continue;
    }
    const first = show.find((x) => ['arrow', 'bolt', 'sky', 'strike', 'erupt', 'spikes', 'beam', 'chain'].includes(x.m.kind))?.m;
    if (v.motion === 'instant' || !first) continue;
    flying++;
    // A strike or a sky spell says when it lands; a flying one crosses the way to the monster first.
    const due = first.kind === 'arrow' || first.kind === 'bolt' || first.kind === 'spikes' ? (first.dur ?? 0) * Math.min(1, (Math.hypot(far, 0) - 1) / Math.max(1e-6, Math.hypot((first.x2 ?? 0) - first.x, (first.y2 ?? 0) - first.y))) : (first.dur ?? 0);
    if (hurt.t < due - 0.06) bad.push(`${id}: hurt after ${hurt.t.toFixed(2)} s, the effect arrives after ${due.toFixed(2)}`);
    if (hurt.t > due + 0.35) bad.push(`${id}: hurt ${(hurt.t - due).toFixed(2)} s after the effect arrived`);
  }
  if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, JSON.stringify(dump));
  assert(!bad.length, `${bad.length} problems:\n    ${bad.slice(0, 40).join('\n    ')}`);
  return `${n} skills, ${flying} travel`;
});
check('a straight shot of a staff wears its element and ends where it meets a monster', () => {
  become(p, 'mage', 'eq_staff_t1');
  clearMonsters();
  run(1);
  const m = dummy(4);
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    const mark = A.msgs.length;
    hitNow(m);
    run(0.6, false);
    const fx = A.msgs.slice(mark).flatMap((x) => (x.t === 'fx' ? [x] : []));
    const b = fx.find((x) => x.kind === 'bolt');
    const e = fx.find((x) => x.kind === 'shotEnd');
    assert(b?.skin && b.id !== undefined && e?.id === b.id && Math.hypot(e.x - m.x, e.y - m.y) < 0.1, JSON.stringify([b, e]));
    seen.push(b.skin);
  }
  assert(seen.join() === 'fire,ice,lightning', seen.join());
});

// ---------------------------------------------------------------- costs and refusals

check('spend: refused without points, takes them, perPoint raises the damage; refused casts give them back', () => {
  const d = ready((x) => x.spend?.points === 'all' && x.spend.perPoint && x.target === 'enemy' && !x.hits && x.mult.length && !x.hpCost);
  const m = dummy(1.2);
  const hits = [1, 4].map((n) => {
    setPoints(p, n);
    const hp = m.hp;
    p.stamina = p.eff.maxStamina;
    const r = cast(d.id, m.x, m.y, m);
    assert(!r, `refused: ${r}`);
    run(1, false);
    return hp - m.hp;
  });
  const per = d.spend!.perPoint!;
  // Points may also carry passives (`per`), so the ratio is at most the exact one, and well above 1.
  assert(hits[1] > hits[0] * (1 + per), `1 point ${hits[0]}, 4 points ${hits[1]}`);
  setPoints(p, 0);
  assert(/cần/.test(cast(d.id, m.x, m.y, m) ?? ''), 'cast with no points');
  setPoints(p, 4);
  clearMonsters();
  assert(cast(d.id, p.x + 1, p.y) && p.res === 4, `points after a cast without a target: ${p.res}`);
  return `${d.id}: ×${(hits[1] / hits[0]).toFixed(2)}`;
});
check('hpCost: takes the hp, refused when it would leave under 5%, never kills', () => {
  const d = ready((x) => x.hpCost && x.target === 'enemy' && !x.heal);
  const m = dummy(1.2);
  const max = p.eff.maxHp;
  p.hp = max;
  assert(!cast(d.id, m.x, m.y, m), 'refused');
  const paid = max - p.hp + (d.leech ? 1e-9 : 0);
  assert(paid > 0 && paid <= atRank(d.hpCost, 1) * max * 1.01, `hp −${paid}`);
  run(1, false);
  p.hp = max * (atRank(d.hpCost, 1) + 0.04);
  const hp = p.hp;
  assert(cast(d.id, m.x, m.y, m) && p.hp === hp, 'cast on too little hp');
  return d.id;
});
check('weapon needs: a melee skill with a bow, a bow skill with a sword', () => {
  const a = ready((x) => x.needs === 'melee');
  become(p, p.cls, 'eq_bow_t1');
  assert(/cận chiến/.test(cast(a.id, p.x + 1, p.y) ?? ''), 'melee skill with a bow');
  const b = ready((x) => x.needs === 'bow');
  become(p, p.cls, 'eq_sword_t1');
  assert(/cung/.test(cast(b.id, p.x + 1, p.y) ?? ''), 'bow skill with a sword');
});
check('a forbidden weapon halves the damage', () => {
  // No class forbids a weapon today; the rule is tried on a copy of the data field.
  const spec = CLASSES.warrior;
  const keep = spec.forbidden;
  clearMonsters();
  const m = dummy(1.2);
  become(p, 'warrior', 'eq_spear_t1');
  const free = hitNow(m);
  spec.forbidden = ['spear'];
  const as = hitNow(m);
  spec.forbidden = keep;
  assert(near(as / free, 0.5, 0.12), `${as} against ${free}`);
});

// ---------------------------------------------------------------- shapes

check('hits: a flurry lands `hits` times, `gap` apart', () => {
  const d = ready((x) => x.target === 'enemy' && atRank(x.hits, 1) >= 3 && !x.zone && !x.versus && !x.executeBelow && !x.chain && !x.status);
  const m = dummy(1.2);
  let n = 0;
  let last = m.hp;
  onTick = () => {
    if (m.hp < last) n++;
    last = m.hp;
  };
  assert(!cast(d.id, m.x, m.y, m), 'refused');
  if (m.hp < last) n++;
  last = m.hp;
  run(0.6 + atRank(d.hits, 1) * (d.gap ?? 0.15), false);
  onTick = null;
  assert(n === atRank(d.hits, 1), `${n} hits of ${atRank(d.hits, 1)}`);
  return `${d.id}: ${n}`;
});
check('chain: jumps monster to monster, weaker each time, not farther than its range', () => {
  const d = ready((x) => x.chain && !x.hits && !x.versus && !x.executeBelow && x.target === 'enemy');
  const line = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => dummy(1.2 + i * Math.min(1.5, d.chain!.range * 0.8)));
  const far = dummy(-6);
  assert(!cast(d.id, line[0].x, line[0].y, line[0]), 'refused');
  run(1.5, false);
  const dmg = line.map((m) => m.maxHp - m.hp).filter((x) => x > 0);
  assert(dmg.length === 1 + atRank(d.chain!.n, 1), `${dmg.length} hit, chain ${atRank(d.chain!.n, 1)}`);
  assert(d.chain!.falloff >= 1 || dmg.every((x, i) => i === 0 || x < dmg[i - 1] * 1.001), dmg.join());
  assert(far.hp === far.maxHp, 'the far one was hit');
  return `${d.id}: ${dmg.join(' → ')}`;
});
check('zone: pulses every `every` s on the ground; `follow` stays on the caster', () => {
  const d = ready((x) => x.zone && !x.zone.follow && x.target === 'point' && x.mult.length && !x.push && !x.status);
  const m = dummy(2);
  let n = 0;
  let last = m.hp;
  onTick = () => {
    // Damage over time also takes hp: a pulse is the bigger step.
    if (last - m.hp > first * 0.6) n++;
    last = m.hp;
  };
  assert(!cast(d.id, m.x, m.y, m), 'refused');
  let first = last - m.hp;
  if (!first) {
    // A bow zone lands after its flight.
    for (let i = 0; i < 40 && m.hp === last; i++) run(0.05, false);
    first = m.maxHp - m.hp;
  }
  n = 1;
  last = m.hp;
  run(atRank(d.zone!.dur, 1) + 0.5, false);
  onTick = null;
  const want = Math.round(atRank(d.zone!.dur, 1) / d.zone!.every);
  assert(n === want, `${n} pulses of ${want}`);
  const f = ready((x) => x.zone?.follow && x.mult.length && x.target === 'around');
  const o = dummy(6);
  assert(!cast(f.id, p.x + 1, p.y), 'refused');
  p.x = SPOT.x + 5;
  run(atRank(f.zone!.dur, 1), false);
  assert(o.hp < o.maxHp, 'the zone did not follow');
  return `${d.id}: ${n} pulses; ${f.id}`;
});
check('trap: waits hidden, triggers once when stepped on, at most `max` at a time, gone after `sec`', () => {
  const d = ready((x) => x.trap && x.mult.length && !x.zone);
  const reach = Math.min(3, d.range);
  assert(!cast(d.id, p.x + reach, p.y), 'refused');
  run(1, false);
  const m = dummy(reach);
  run(0.3, false);
  const once = m.maxHp - m.hp;
  assert(once > 0, 'did not trigger');
  if (d.status) assert(has(m.status, d.status.id), 'no status');
  m.status = [];
  const hp = m.hp;
  run(2, false);
  assert(m.hp === hp, 'triggered twice');
  clearMonsters();
  const max = d.trap!.max ?? 1;
  for (let i = 0; i <= max; i++) {
    setPoints(p, 1e9);
    p.stamina = p.eff.maxStamina;
    assert(!cast(d.id, p.x + reach, p.y + (i ? 0 : 3)), 'refused');
  }
  const first = dummy(reach * Math.cos(Math.atan2(3, reach)), reach * Math.sin(Math.atan2(3, reach)));
  run(0.3, false);
  assert(first.hp === first.maxHp, 'the oldest trap is still there');
  clearMonsters();
  run(d.trap!.sec + 1, false);
  const late = dummy(reach);
  run(0.3, false);
  assert(late.hp === late.maxHp, 'still there after its time');
  return `${d.id}, max ${max}`;
});
check('push away, pull closer; bosses stay', () => {
  const a = ready((x) => (x.push ?? 0) > 0 && x.target === 'around' && !x.zone);
  const m = dummy(1.2);
  const boss = dummy(0, 1.2, 'nest_lord');
  assert(!cast(a.id, m.x, m.y), 'refused');
  run(0.3, false);
  assert(m.x - SPOT.x > 1.2 + a.push! * 0.5 && near(boss.y - SPOT.y, 1.2, 0.001), `pushed to ${m.x - SPOT.x}`);
  const b = ready((x) => (x.push ?? 0) < 0 && x.target === 'around' && atRank(x.radius, 1) >= 2);
  const o = dummy(2.4);
  assert(!cast(b.id, o.x, o.y), 'refused');
  run(0.3, false);
  assert(o.x - SPOT.x < 2.3 && o.x - SPOT.x > 0.3, `pulled to ${o.x - SPOT.x}`);
  return `${a.id}, ${b.id}`;
});
check('versus: more on a marked target; consume removes the status', () => {
  const d = ready((x) => x.versus?.consume && x.target === 'enemy' && !x.hits && x.mult.length && x.status?.id !== x.versus.status);
  const st = d.versus!.status;
  const plain = dummy(1.2);
  assert(!cast(d.id, plain.x, plain.y, plain), 'refused');
  run(1, false);
  const a = plain.maxHp - plain.hp;
  clearMonsters();
  setPoints(p, 1e9);
  p.stamina = p.eff.maxStamina;
  const m = dummy(1.2);
  applyStatus(game, { kind: 'monster', m }, st, 60, 0.001, p.key);
  assert(!cast(d.id, m.x, m.y, m), 'refused');
  run(1, false);
  const b = m.maxHp - m.hp;
  assert(b > a * Math.min(1.1, d.versus!.mult) && !has(m.status, st), `${a} → ${b}, status left ${has(m.status, st)}`);
  return `${d.id} on ${st}: ×${(b / a).toFixed(2)}`;
});
check('ignoreArmor: armor does not matter', () => {
  const d = ready((x) => x.ignoreArmor && x.target === 'enemy' && !x.versus && !x.executeBelow);
  const hits = [0, 200].map((armor) => {
    clearMonsters();
    setPoints(p, 1e9);
    p.stamina = p.eff.maxStamina;
    const m = dummy(1.2);
    m.armor = armor;
    assert(!cast(d.id, m.x, m.y, m), 'refused');
    run(1, false);
    return m.maxHp - m.hp;
  });
  assert(near(hits[0], hits[1]), `${d.id} ${hits.join()}`);
  return `${d.id}: ${hits.join(' / ')}`;
});
check('leech heals a part of the damage, past the lifesteal cap', () => {
  const d = ready((x) => x.leech && x.target === 'enemy' && !x.hpCost);
  const m = dummy(1.2);
  p.hp = 10;
  assert(!cast(d.id, m.x, m.y, m), 'refused');
  run(0.5, false);
  assert(near(p.hp - 10, (m.maxHp - m.hp) * atRank(d.leech, 1), 0.2), `+${p.hp - 10} of ${m.maxHp - m.hp}`);
  return d.id;
});
check('empower: the next normal hit is stronger, with its status, only once', () => {
  const d = ready((x) => x.empower && x.target === 'self' && !x.selfStatus);
  become(p, p.cls, 'eq_spear_t1'); // no combo hits (a combo counts in real time)
  setPoints(p, 0);
  const m = dummy(1.2);
  const plain = hitNow(m);
  run(3, false);
  setPoints(p, 1e9);
  assert(!cast(d.id, m.x, m.y), 'refused');
  setPoints(p, 0);
  const strong = hitNow(m);
  run(3, false);
  const after = hitNow(m);
  assert(near(strong / plain, atRank(d.empower!.mult, 1), 0.2), `${plain} → ${strong}, ×${atRank(d.empower!.mult, 1)}`);
  assert(after < strong * 0.8 || atRank(d.empower!.mult, 1) < 1.3, `again ${after}`);
  return `${d.id}: ${plain} → ${strong} → ${after}`;
});

// ---------------------------------------------------------------- shields, statuses

check('shield: takes the damage before hp, ends after its time', () => {
  const d = ready((x) => x.shield && x.target === 'self' && !x.selfStatus);
  assert(!cast(d.id, p.x + 1, p.y), 'refused');
  const sh = p.shield!.hp;
  assert(near(sh, atRank(d.shield!.frac, 1) * p.eff.maxHp * (1 + (d.spend?.perPoint ?? 0) * (p.power.resource?.max ?? 0)), 0.05), `shield ${sh}`);
  const hp = p.hp;
  damagePlayer(game, p, 3, { dot: true });
  assert(p.hp === hp && p.shield!.hp < sh, `hp ${p.hp} of ${hp}`);
  run(d.shield!.sec + 0.2, false);
  assert(!p.shield, 'still there');
  return d.id;
});
check('freeze: the monster stands still, a big hit breaks it; a boss is only slowed', () => {
  become(p, null, null);
  clearMonsters();
  const m = dummy(1.2, 0, 'zombie', 1000);
  applyStatus(game, { kind: 'monster', m }, 'freeze', 5, 1, p.key);
  assert(has(m.status, 'freeze'), 'not frozen');
  const boss = dummy(3, 0, 'nest_lord');
  applyStatus(game, { kind: 'monster', m: boss }, 'freeze', 5, 1, p.key);
  assert(!has(boss.status, 'freeze') && has(boss.status, 'slow'), 'boss frozen');
  become(p, null, 'eq_greatsword_t1');
  m.hp = m.maxHp = 60;
  hitNow(m);
  assert(!has(m.status, 'freeze'), 'a big hit did not break it');
});
check('weaken: monsters hit softer; curse: damage over time', () => {
  become(p, null, 'eq_spear_t1');
  clearMonsters();
  const m = dummy(1.2);
  applyStatus(game, { kind: 'monster', m }, 'curse', 3, 20, p.key);
  run(4, false);
  assert(near(m.maxHp - m.hp, 60, 0.1), `curse took ${m.maxHp - m.hp}`);
  const hurt = (): number => {
    p.hp = p.eff.maxHp;
    return monsterHitsPlayer(game, m, p, 20);
  };
  const x = hurt();
  applyStatus(game, { kind: 'monster', m }, 'weaken', 30, 0.3, p.key);
  const y = hurt();
  assert(y < x * 0.85, `weaken ${x} → ${y}`);
});
check('stealth: monsters cannot pick the player, bosses can; the attack out of it is stronger and ends it', () => {
  become(p, null, 'eq_spear_t1');
  clearMonsters();
  const m = dummy(1.2);
  const boss = dummy(4, 0, 'nest_lord');
  const a = hitNow(m);
  run(3, false);
  applyStatus(game, { kind: 'player', p }, 'stealth', 10, 0.5, p.key);
  assert(!canBeTargeted(p, m, world.simTime) && canBeTargeted(p, boss, world.simTime), 'targeting');
  const b = hitNow(m);
  assert(near(b / a, 1.5, 0.15) && !has(p.status, 'stealth'), `${a} → ${b}`);
  assert(canBeTargeted(p, m, world.simTime), 'still hidden');
});
check('stealth in the real monster AI: a chasing zombie loses the player', () => {
  become(p, null, null);
  p.level = 10;
  clearMonsters();
  const m = dummy(3);
  for (let i = 0; i < 20; i++) {
    world.simTime += 0.05;
    game.mobs.update(0.05);
  }
  const d1 = Math.hypot(m.x - p.x, m.y - p.y);
  assert(d1 < 2.9, `does not chase (${d1})`);
  applyStatus(game, { kind: 'player', p }, 'stealth', 60, 0.5, p.key);
  for (let i = 0; i < 80; i++) {
    world.simTime += 0.05;
    game.mobs.update(0.05);
    if (!game.monsters.has(m.id)) break;
  }
  assert(p.hp === p.eff.maxHp, 'was hit while hidden');
  p.status = [];
});

// ---------------------------------------------------------------- passives and resources

check('block (with a shield or a two-handed weapon only), thorns', () => {
  const cls = CLASS_IDS.find((c) => (CLASSES[c].passive.mods?.block ?? 0) > 0)!;
  clearMonsters();
  const m = dummy(1.2);
  const hits = (weapon: ItemId): number[] => {
    become(p, cls, weapon);
    p.power.mods = { ...p.power.mods, thorns: 0.5 };
    p.power.block = 0.5;
    return Array.from({ length: 300 }, () => {
      p.hp = p.eff.maxHp;
      p.shield = null;
      return monsterHitsPlayer(game, m, p, 10);
    });
  };
  setCritRandom(null);
  const two = hits('eq_greatsword_t1');
  const one = hits('eq_dagger_t1');
  setCritRandom(() => 1);
  const kinds = (xs: number[]): number => new Set(xs.map((x) => x.toFixed(3))).size;
  assert(kinds(two) > 1 && Math.min(...two) < Math.max(...two) * 0.8, 'never blocked');
  assert(Math.min(...one) > Math.max(...one) * 0.8, 'blocked with a dagger');
  assert(m.hp < m.maxHp, 'no thorns');
  return `blocked hits do ×${(Math.min(...two) / Math.max(...two)).toFixed(2)}`;
});
check('lifesteal: a part of the damage, at most the cap per second; killHeal, killCd', () => {
  become(p, null, 'eq_spear_t1');
  clearMonsters();
  const m = dummy(1.2);
  p.power.mods = { ...p.power.mods, lifesteal: 100 };
  p.hp = 1;
  attacker(act).attack(game, A.s, p, m);
  assert(near(p.hp - 1, LIFESTEAL_CAP * p.eff.maxHp, 0.03), `+${p.hp - 1}, cap ${LIFESTEAL_CAP * p.eff.maxHp}`);
  p.power.mods = { killHeal: 0.1, killCd: 2 };
  p.skillReady = { second_wind: world.simTime + 10 };
  p.hp = 10;
  m.hp = 1;
  const t0 = world.simTime;
  attacker(act).attack(game, A.s, p, m);
  assert(near(p.hp - 10, 0.1 * p.eff.maxHp, 0.05), `killHeal +${p.hp - 10}`);
  assert(near(p.skillReady.second_wind! - t0, 8, 0.02), `killCd ${p.skillReady.second_wind! - t0}`);
});
check('conditional damage and procs of the passives (onHit, onCrit, onLow)', () => {
  const note: string[] = [];
  const by = (k: 'onHit' | 'onCrit' | 'onLow') => CLASS_IDS.find((c) => CLASSES[c].passive[k])!;
  for (const k of ['onHit', 'onCrit'] as const) {
    const cls = by(k);
    const proc = CLASSES[cls].passive[k]!;
    const w = (CLASSES[cls].weapons.find((x) => EQ_BASES[x].weapon) ?? 'sword') as WeaponCat;
    become(p, cls, weaponItem(w));
    clearMonsters();
    const m = dummy(1.2);
    let seen = false;
    onTick = () => (seen ||= has(m.status, proc.status));
    setCritRandom(() => 0);
    hitNow(m);
    setCritRandom(() => 1);
    onTick = null;
    assert(seen, `${cls} ${k}: no ${proc.status}`);
    note.push(`${cls} ${proc.status}`);
  }
  const low = by('onLow');
  const pr = CLASSES[low].passive.onLow!;
  become(p, low, null);
  p.hp = p.eff.maxHp * pr.below + 1;
  damagePlayer(game, p, 60, { fromMonster: true });
  assert(has(p.status, pr.status), `${low}: no ${pr.status}`);
  p.status = [];
  p.hp = p.eff.maxHp * pr.below + 1;
  damagePlayer(game, p, 60, { fromMonster: true });
  assert(!has(p.status, pr.status), `${low}: twice within ${pr.cd} s`);
  note.push(`${low} ${pr.status}`);
  return note.join(', ');
});
check('resources: every mechanic gains by its events, decays or regenerates, never passes 0..max, empties or keeps at full', () => {
  const seen = new Set<string>();
  clearMonsters(); // a burst at full must not gain points by hitting
  for (const cls of CLASS_IDS) {
    become(p, cls, null);
    const r = p.power.resource;
    if (!r || seen.has(r.name)) continue;
    seen.add(r.name);
    if (r.startFull) assert(p.res === r.max, `${r.name}: starts at ${p.res}`);
    for (const ev of Object.keys(r.gain) as (keyof typeof r.gain)[]) {
      if (ev === 'still' || ev === 'moving') continue;
      setPoints(p, 0);
      resourceEvent(game, p, ev);
      const g = r.gain[ev]!;
      assert(near(p.res, Math.max(0, Math.min(r.max, g)), 0.001) || (g >= r.max && r.onFull), `${r.name} ${ev}: ${p.res} of ${g}`);
    }
    setPoints(p, r.max / 2);
    p.resAt = -1e9;
    p.movedSim = world.simTime + 1e6; // neither still nor …
    const was = p.res;
    if (r.gain.moving === undefined && r.gain.still === undefined && r.decay) {
      run(1.5, false);
      assert(r.decay > 0 ? p.res < was : p.res > was, `${r.name}: ${was} → ${p.res}, decay ${r.decay}`);
    }
    p.movedSim = world.simTime;
    setPoints(p, r.max - 0.5);
    addPoints(game, p, 5);
    assert(p.res <= r.max && (r.onFull && !r.onFull.keep ? p.res === 0 : p.res === r.max), `${r.name}: ${p.res} at full`);
    if (r.onFull?.status) assert(has(p.status, r.onFull.status.id), `${r.name}: no ${r.onFull.status.id}`);
  }
  return `${seen.size} mechanics`;
});
check('points held raise the power they promise (per)', () => {
  const cls = CLASS_IDS.find((c) => CLASSES[c].resource?.per?.melee || CLASSES[c].resource?.per?.all || CLASSES[c].resource?.per?.atkSpeed)!;
  become(p, cls, 'eq_sword_t1');
  setPoints(p, 0);
  const a = p.power.rating;
  setPoints(p, 1e9);
  assert(p.power.rating > a, `${cls}: ${a} → ${p.power.rating}`);
  return `${cls}: ${a} → ${p.power.rating}`;
});
check('class quests count: kill, crit, skillKill, statusKill, farKill, elite, healed', () => {
  const d = ready((x) => x.target === 'enemy' && x.needs === 'bow' && x.mult.length && !x.hits);
  const m = dummy(6);
  p.trial = {};
  m.hp = 1;
  m.tier = 'elite';
  applyStatus(game, { kind: 'monster', m }, 'poison', 30, 0.001, p.key);
  setCritRandom(() => 0);
  assert(!cast(d.id, m.x, m.y, m), 'refused');
  run(2, false);
  setCritRandom(() => 1);
  for (const k of ['kill', 'crit', 'skillKill', 'statusKill', 'farKill', 'elite'] as const) assert((p.trial[k] ?? 0) >= 1, `${k} missing in ${JSON.stringify(p.trial)}`);
  p.hp = 5;
  const h = find((x) => x.heal && x.target === 'aura' && !x.spend);
  become(p, h.cls, weaponItem(weaponFor(h.cls, SKILLS[h.id])));
  p.hp = 5;
  p.trial = {};
  assert(!cast(h.id, p.x, p.y), 'heal refused');
  run(1, false);
  assert((p.trial.healed ?? 0) > 1, `healed ${p.trial.healed}`);
});
check('fx: skills send their own look (skin) and the new kinds', () => {
  const kinds = new Set(A.msgs.flatMap((m) => (m.t === 'fx' ? [m.kind] : [])));
  for (const k of ['zone', 'trap', 'chain', 'pull', 'shield', 'gain', 'block'] as const) assert(kinds.has(k), `no fx ${k} (${[...kinds].join()})`);
  assert(A.msgs.some((m) => m.t === 'fx' && m.skin), 'no skin');
});
check('empower skills with other effects still cast without minions; pure minion orders are refused', () => {
  const ids = SKILL_IDS.filter((id) => SKILLS[id].minion && SKILLS[id].enabled !== false && SKILLS[id].tree !== 'common');
  let free = 0;
  let orders = 0;
  for (const id of ids) {
    const cls = SKILLS[id].tree;
    become(p, cls, null);
    p.inv[0] = { item: weaponItem(weaponFor(cls, own(id))), qty: 1 };
    addItem(p.inv, 'arrow', 50);
    refreshPower(p);
    setPoints(p, 1e9);
    clearMonsters();
    const m = dummy(1.3);
    assert(!minionsOf(game, p).length, 'units left over');
    const why = cast(id, m.x, m.y, m);
    if (SKILLS[id].target === 'minions') {
      orders++;
      assert(why, `${id} accepted with no units`);
    } else {
      free++;
      assert(why === null, `${id}: ${why}`);
      run(1);
      assert(SKILLS[id].mult.length === 0 || m.hp < m.maxHp, `${id} did no damage`);
    }
  }
  assert(free >= 4 && orders >= 3, `${free} / ${orders}`);
  return `${free} cast, ${orders} refused`;
});
check('every class can use its new skills when it is reached: a weapon of each needed kind was given on the way', () => {
  const kinds = { melee: 'melee', bow: 'ranged', staff: 'magic' };
  const typeOf = (i: ItemId): string | undefined => EQ_BASES[i.replace(/^eq_|_t1$/g, '') as WeaponCat]?.weapon?.type;
  const extra: string[] = [];
  // Every way into the class, not only the shortest path.
  const walk = (line: ClassId[], given: Set<string | undefined>, arrows: number): void => {
    const cls = line[line.length - 1];
    const st = classStarter(line.slice(0, -1), cls);
    const now = new Set([...given, ...st.items.map(typeOf)]);
    const shots = arrows + st.arrows;
    for (const id of CLASSES[cls].skills) {
      const n = SKILLS[id].needs;
      assert(!n || now.has(kinds[n]), `${line.join(' > ')}: ${id} needs ${n}`);
      assert(n !== 'bow' || shots > 0, `${line.join(' > ')}: ${id} without arrows`);
    }
    if (st.items.length > (CLASSES[cls].starter?.length ?? 0)) extra.push(`${line.join(' > ')}: ${st.items.at(-1)}`);
    for (const c of CLASS_IDS) if (CLASSES[c].from.includes(cls)) walk([...line, c], now, shots);
  };
  for (const c of CLASS_IDS) if (CLASSES[c].stage === 1) walk([c], new Set(), 0);
  if (process.env.VERBOSE) out(extra.join('\n'));
  return `${extra.length} paths get an extra weapon: ${extra.slice(0, 3).join('; ')}`;
});
check('a class change clears shield, empowered hit and points', () => {
  become(p, 'warrior', null);
  p.shield = { hp: 50, until: world.simTime + 99 };
  p.empower = { id: 'x', mult: 2, rank: 1, until: world.simTime + 99 };
  p.res = 5;
  grantClass(p, 'fire_mage');
  assert(!p.shield && !p.empower && !p.res && p.cls === 'fire_mage', JSON.stringify([p.shield, p.empower, p.res, p.cls]));
});
check('server log has no errors', () => assert(!serverErrors.length, serverErrors.slice(0, 3).join(' | ')));

out(`\n${passed} passed, ${failures.length} failed; ${casts} casts, ${((Date.now() - started) / 1000).toFixed(1)} s`);
for (const f of failures) out(`  - ${f}`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
