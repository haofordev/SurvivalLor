/**
 * Tiered progression (2026-12-18, round A of "Class, Talent & Skill Progression F → SSS"), server core:
 * - old-save migration (talent ranks + innate → tiers / base / wheel, unspent points → essence, classes from cls,
 *   starter skills), and a save round trip of the new fields;
 * - the Talent Wheel: one spin, saved to world.json BEFORE the S2C wheel goes out, a second spin refused;
 * - talents with essence: learn at F, raise one tier, level and cap refusals, reset refunds to the base tiers (out of
 *   combat only); level-ups give ESSENCE_PER_LEVEL;
 * - classes: scroll unlock (first skill free, unlocked refused), classSwitch keeps alloc + bar per class;
 * - admin progression commands (grantClass / revokeClass / grantSkill / grantTalent / addEssence / resetWheel / inspect).
 * No network, no ports (fake sockets, like test-rules.ts).
 *
 *   npx tsx scripts/test-progression.ts      (from server/; or: npm run test-progression -w server)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  CLASS_CHANGE_COMBAT_SEC,
  CLASS_SCROLLS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  ESSENCE_PER_LEVEL,
  INNATE_BONUS,
  INV_SIZE,
  STARTER_SKILLS,
  TALENT_LEARN_ESSENCE,
  TALENT_ORDER,
  TALENT_UPGRADE_ESSENCE,
  TIER_IDS,
  addItem,
  countItem,
  emptyInventory,
  talentEffects,
  talentRank,
  withPower,
  xpToNext,
  type ClassId,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-progression-'));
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
const { PATHS } = await import('../src/config');
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave } = await import('../src/players');
const { giveXp } = await import('../src/xp');
const { applyWheel, handleWheelSpin } = await import('../src/progression');

let passed = 0;
let failed = 0;
const failures: string[] = [];
class CheckError extends Error {}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}
async function check(name: string, fn: () => string | void | Promise<string | void>): Promise<void> {
  try {
    const note = await fn();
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

function account(username: string, isAdmin = false): Account {
  return { username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() };
}

const seed = 4242;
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
/** When the client receives S2C wheel: what world.json held for that player at that moment. */
let wheelOnDisk: unknown = 'not read';
const connect = (name: string, isAdmin = false): Client => {
  const msgs: S2C[] = [];
  const ws = {
    readyState: 1,
    send: (data: string) => {
      const m = JSON.parse(data) as S2C;
      msgs.push(m);
      if (m.t === 'wheel') {
        try {
          const saved = JSON.parse(fs.readFileSync(PATHS.world, 'utf8')) as { players: Record<string, { wheel?: unknown }> };
          wheelOnDisk = saved.players[name]?.wheel ?? null;
        } catch (err) {
          wheelOnDisk = `unreadable: ${String(err)}`;
        }
      }
    },
    close: () => {},
    terminate: () => {},
  } as unknown as WebSocket;
  const s = game.connect(ws, account(name, isAdmin));
  return { s, p: null as unknown as Player, msgs };
};
const toasts = (c: Client, from: number) => c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);

const A = connect('alice');
const ADM = connect('admin', true);
game.openWorld('test-progression');
A.p = A.s.player!;
ADM.p = ADM.s.player!;

// ---------------------------------------------------------------- New characters, migration

await check('new character: no talents, no wheel, 0 essence, STARTER_SKILLS at level 1, no classes', () => {
  const p = A.p;
  assert(Object.keys(p.talents).length === 0 && p.wheel === null && !p.wheelSeen && p.essence === 0, `talents ${JSON.stringify(p.talents)} wheel ${JSON.stringify(p.wheel)}`);
  assert(STARTER_SKILLS.every((id) => p.skills[id] === 1) && Object.keys(p.skills).length === STARTER_SKILLS.length, `skills ${JSON.stringify(p.skills)}`);
  assert(p.cls === null && p.classes.length === 0, 'classes');
  const self = game.selfStateFor(p);
  assert(self.wheel === null && self.essence === 0 && Array.isArray(self.classes) && !('innate' in self) && !('talentPoints' in self), 'SelfState fields');
});

await check('migration: old ranks + innate (+5) → tiers (rank r → TIER_IDS[r − 1]), all base; innate = wheel; unspent points → essence; classes from cls', () => {
  const old = {
    name: 'old',
    level: 6, // 5 talent points, 3 spent → 2 × ESSENCE_PER_LEVEL
    talents: { lumberjack: 2, vitality: 1 },
    innate: 'vitality',
    cls: 'warrior',
    skills: { heavy_strike: 3, taunt: 1, nope: 1 },
    skillBar: ['heavy_strike', 'taunt', null, null],
    goal: 0,
  };
  const p = playerFromSave('old', old as never, world);
  assert(p.talents.lumberjack === 'E' && p.talents.vitality === TIER_IDS[1 + INNATE_BONUS - 1], `tiers ${JSON.stringify(p.talents)}`);
  assert(JSON.stringify(p.talentBase) === JSON.stringify(p.talents), `base ${JSON.stringify(p.talentBase)}`);
  assert(p.wheel?.talent === 'vitality' && p.wheel.tier === p.talents.vitality && p.wheelSeen, `wheel ${JSON.stringify(p.wheel)}`);
  assert(p.essence === 2 * ESSENCE_PER_LEVEL, `essence ${p.essence}`);
  assert(p.cls === 'warrior' && p.classes.join() === 'warrior', `classes ${p.classes}`);
  assert(p.skills.heavy_strike === 3 && !p.skills.taunt && p.skills.second_wind === 1, `skills ${JSON.stringify(p.skills)}`);
  assert(p.skillBar.join() === 'heavy_strike,,,', `bar ${p.skillBar}`);
  const e = talentEffects(p.talents, p.level);
  assert(e.maxHp > talentEffects({}, p.level).maxHp, 'vitality tier has no effect');
  // A huge rank is capped at SSS; no innate = no wheel (spin later); overspent = no essence.
  const q = playerFromSave('q', { name: 'q', level: 2, talents: { miner: 3 }, innate: 'miner', goal: 0 } as never, world);
  assert(q.talents.miner === 'SSS' && q.essence === 0 && q.wheel?.tier === 'SSS', `capped ${JSON.stringify(q.talents)} ${q.essence}`);
  const r = playerFromSave('r', { name: 'r', level: 4, goal: 0 } as never, world);
  assert(r.wheel === null && r.essence === 3 * ESSENCE_PER_LEVEL && r.classes.length === 0, `no innate ${JSON.stringify(r.wheel)} ${r.essence}`);
  // Round trip with talentV 2: nothing migrates twice.
  const save = JSON.parse(JSON.stringify(playerToSave(p)));
  assert(save.talentV === 2 && !('innate' in save) && save.essence === p.essence, `save ${JSON.stringify(save).slice(0, 120)}`);
  const back = playerFromSave('old', save, world);
  assert(JSON.stringify(back.talents) === JSON.stringify(p.talents) && JSON.stringify(back.wheel) === JSON.stringify(p.wheel) && back.essence === p.essence && back.wheelSeen, 'round trip');
  return `vitality r${1 + INNATE_BONUS} → ${p.talents.vitality}, lumberjack r2 → E, essence ${p.essence}`;
});

// ---------------------------------------------------------------- Wheel

await check('wheel: one spin; saved to world.json before S2C wheel; tier owned + base; second spin refused; wheelSeen', async () => {
  const mark = A.msgs.length;
  await handleWheelSpin(game, A.s, A.p);
  const w = A.msgs.slice(mark).find((m): m is Extract<S2C, { t: 'wheel' }> => m.t === 'wheel');
  assert(w, 'no S2C wheel');
  assert(JSON.stringify(wheelOnDisk) === JSON.stringify({ talent: w.talent, tier: w.tier }), `world.json at send time: ${JSON.stringify(wheelOnDisk)}`);
  assert(A.p.wheel?.talent === w.talent && A.p.talents[w.talent] === w.tier && A.p.talentBase[w.talent] === w.tier && !A.p.wheelSeen, 'state');
  const m2 = A.msgs.length;
  await handleWheelSpin(game, A.s, A.p);
  assert(!A.msgs.slice(m2).some((m) => m.t === 'wheel') && toasts(A, m2).some((t) => t.includes('đã quay')), 'second spin');
  game.handleMessage(A.s, { t: 'wheelSeen' });
  assert(A.p.wheelSeen, 'wheelSeen');
  return `${w.talent} ${w.tier}`;
});

await check('wheel: rolled tier never lowers an owned / base tier (maxTier); odds roughly WHEEL_ODDS', () => {
  const p = playerFromSave('w', { name: 'w', level: 1, goal: 0, talentV: 2, talents: { strength: 'S' }, talentBase: { strength: 'S' } } as never, world);
  // rand: first call picks the tier (0 → F), second the talent (strength's index in TALENT_ORDER; round B: 42 talents).
  let k = 0;
  const seq = [0, (TALENT_ORDER.indexOf('strength') + 0.5) / TALENT_ORDER.length];
  const r = applyWheel(p, () => seq[k++ % 2]);
  assert(r.tier === 'F' && r.talent === 'strength' && p.talents.strength === 'S' && p.talentBase.strength === 'S', `${JSON.stringify(r)} ${JSON.stringify(p.talents)}`);
  const counts: Record<string, number> = {};
  for (let i = 0; i < 20000; i++) {
    const q = playerFromSave('x', { name: 'x', level: 1, goal: 0, talentV: 2 } as never, world);
    const t = applyWheel(q).tier;
    counts[t] = (counts[t] ?? 0) + 1;
  }
  assert(Math.abs(counts.F / 20000 - 0.4) < 0.03 && Math.abs((counts.E ?? 0) / 20000 - 0.25) < 0.03, `odds ${JSON.stringify(counts)}`);
  return JSON.stringify(counts);
});

// ---------------------------------------------------------------- Talents

await check('talents: level-up gives essence; learn at F, raise one tier, refusals (essence, level, cap); reset refunds to base, out of combat only', () => {
  const p = A.p;
  p.level = 1;
  p.xp = 0;
  p.essence = 0;
  p.talents = {};
  p.talentBase = { strength: 'C' };
  p.talents.strength = 'C';
  giveXp(game, p, xpToNext(1) + xpToNext(2));
  assert(p.level === 3 && p.essence === 2 * ESSENCE_PER_LEVEL, `level ${p.level} essence ${p.essence}`);
  let mark = A.msgs.length;
  game.handleMessage(A.s, { t: 'talent', id: 'vitality' });
  assert(!p.talents.vitality && toasts(A, mark).some((t) => t.includes('tinh hoa')), `too poor: ${toasts(A, mark)}`);
  p.essence = 100;
  mark = A.msgs.length;
  game.handleMessage(A.s, { t: 'talent', id: 'toughness' }); // minLevel 5
  assert(!p.talents.toughness && toasts(A, mark).some((t) => t.includes('cấp 5')), `level: ${toasts(A, mark)}`);
  const hp0 = p.eff.maxHp;
  game.handleMessage(A.s, { t: 'talent', id: 'vitality' });
  assert(p.talents.vitality === 'F' && p.essence === 100 - TALENT_LEARN_ESSENCE && p.eff.maxHp > hp0, `learn ${p.talents.vitality} ${p.essence}`);
  game.handleMessage(A.s, { t: 'talent', id: 'vitality' });
  assert(p.talents.vitality === 'E' && p.essence === 100 - TALENT_LEARN_ESSENCE - TALENT_UPGRADE_ESSENCE.F!, `raise ${p.talents.vitality} ${p.essence}`);
  assert(p.eff.maxHp === withPower(talentEffects(p.talents, p.level), p.power).maxHp && talentRank('E') === 2, 'effects follow tiers');
  // Cap: A (and above) cannot be bought.
  p.talents.miner = 'A';
  p.essence = 1000;
  mark = A.msgs.length;
  game.handleMessage(A.s, { t: 'talent', id: 'miner' });
  assert(p.talents.miner === 'A' && p.essence === 1000 && toasts(A, mark).some((t) => t.includes('bậc cao nhất')), `cap ${toasts(A, mark)}`);
  delete p.talents.miner;
  // Strength C (base) → B costs TALENT_UPGRADE_ESSENCE.C; reset gives everything above the base back.
  game.handleMessage(A.s, { t: 'talent', id: 'strength' });
  assert(String(p.talents.strength) === 'B', `raise from base: ${p.talents.strength} ${toasts(A, mark)}`);
  const spent = 1000 - p.essence;
  p.lastCombatSim = world.simTime;
  mark = A.msgs.length;
  game.handleMessage(A.s, { t: 'talentReset' });
  assert(p.talents.vitality === 'E' && toasts(A, mark).some((t) => t.includes('giao chiến')), 'reset in combat');
  world.simTime += CLASS_CHANGE_COMBAT_SEC + 0.1;
  const refundWant = spent + TALENT_LEARN_ESSENCE + TALENT_UPGRADE_ESSENCE.F!;
  const before = p.essence;
  game.handleMessage(A.s, { t: 'talentReset' });
  assert(JSON.stringify(p.talents) === JSON.stringify({ strength: 'C' }) && p.essence === before + refundWant, `reset ${JSON.stringify(p.talents)} +${p.essence - before}, want +${refundWant}`);
  mark = A.msgs.length;
  game.handleMessage(A.s, { t: 'talentReset' });
  assert(toasts(A, mark).some((t) => t.includes('Chưa dùng')), 'nothing to reset');
  return `refund ${refundWant}`;
});

// ---------------------------------------------------------------- Classes

await check('classes: scroll unlock (first skill free + on bar, unlocked refused, kept); classSwitch keeps alloc + bar per class; save round trip', () => {
  const p = A.p;
  p.level = 10;
  p.cls = null;
  p.classes = [];
  p.classAlloc = {};
  p.classBars = {};
  p.alloc = { str: 0, agi: 0, vit: 0, int: 0, end: 0 };
  p.skills = { second_wind: 1 };
  p.skillBar = ['second_wind', null, null, null];
  p.inv = emptyInventory(INV_SIZE);
  p.lastCombatSim = -1e9;
  const use = (cls: ClassId) => {
    addItem(p.inv, CLASS_SCROLLS[cls], 1);
    game.handleMessage(A.s, { t: 'use', slot: p.inv.findIndex((x) => x?.item === CLASS_SCROLLS[cls]) });
  };
  use('warrior');
  assert(p.cls === 'warrior' && p.classes.join() === 'warrior' && p.skills.heavy_strike === 1 && p.skillBar[0] === 'heavy_strike', `warrior ${JSON.stringify(p.skills)} ${p.skillBar}`);
  p.alloc = { ...p.alloc, str: 6 };
  p.skillBar = ['heavy_strike', 'second_wind', null, null];
  const mark = A.msgs.length;
  use('warrior');
  assert(countItem(p.inv, CLASS_SCROLLS.warrior) === 1 && toasts(A, mark).some((t) => t.includes('Đã mở khóa lớp này')), 'unlocked refused');
  p.inv = emptyInventory(INV_SIZE);
  use('ranger');
  assert(p.cls === 'ranger' && p.classes.join() === 'warrior,ranger' && p.alloc.str === 0 && p.skillBar.join() === 'piercing_arrow,,,', `ranger ${JSON.stringify(p.alloc)} ${p.skillBar}`);
  assert(countItem(p.inv, 'arrow') === 0, 'arrows on a second class');
  p.alloc = { ...p.alloc, agi: 4 };
  game.handleMessage(A.s, { t: 'classSwitch', cls: 'warrior' });
  assert(p.cls === 'warrior' && p.alloc.str === 6 && p.alloc.agi === 0 && p.skillBar.join() === 'heavy_strike,second_wind,,', `switch ${JSON.stringify(p.alloc)} ${p.skillBar}`);
  assert(p.classAlloc.ranger?.agi === 4 && p.classBars.ranger?.[0] === 'piercing_arrow', 'ranger stored');
  // A bar with a skill of another class or two ultimates is cleaned for the active class.
  p.skills = { ...p.skills, earthshatter: 1, piercing_arrow: 1 };
  const save = JSON.parse(JSON.stringify(playerToSave(p)));
  save.skillBar = ['piercing_arrow', 'earthshatter', 'heavy_strike', null];
  const back = playerFromSave('alice', save, world);
  assert(back.cls === 'warrior' && back.classes.join() === 'warrior,ranger' && back.classAlloc.ranger?.agi === 4 && back.classBars.ranger?.[0] === 'piercing_arrow', `loaded ${JSON.stringify(back.classAlloc)}`);
  assert(back.skillBar.join() === ',earthshatter,heavy_strike,' && back.alloc.str === 6, `loaded bar ${back.skillBar}`);
  return `classes ${p.classes}`;
});

// ---------------------------------------------------------------- Admin

await check('admin: grantClass / revokeClass / grantSkill / grantTalent / addEssence / resetWheel / inspect (by username or nickname)', () => {
  const p = A.p;
  const cmd = (m: Record<string, unknown>) => {
    const mark = ADM.msgs.length;
    game.handleMessage(ADM.s, { t: 'admin', ...m });
    return toasts(ADM, mark).concat(ADM.msgs.slice(mark).filter((x) => x.t === 'adminInspect').map((x) => (x as { text: string }).text));
  };
  // Not admin: refused.
  const m0 = A.msgs.length;
  game.handleMessage(A.s, { t: 'admin', cmd: 'addEssence', name: 'alice', n: 5 });
  assert(toasts(A, m0).some((t) => t.includes('quyền')), 'non-admin');
  const e0 = p.essence;
  cmd({ cmd: 'addEssence', name: 'ALICE', n: 7 });
  assert(p.essence === e0 + 7, 'addEssence by username');
  A.s.display = 'Ali Nick';
  cmd({ cmd: 'addEssence', name: 'ali nick', n: -1e5 });
  assert(p.essence === 0, 'addEssence by nickname, floor 0');
  assert(cmd({ cmd: 'addEssence', name: 'nobody', n: 1 }).some((t) => t.includes('Không tìm thấy')), 'unknown player');
  cmd({ cmd: 'grantClass', name: 'alice', cls: 'druid' });
  assert(p.classes.includes('druid') && p.cls === 'warrior' && p.skills.nature_burst === 1, `grantClass ${p.cls} ${p.classes}`);
  cmd({ cmd: 'grantClass', name: 'alice', cls: 'guardian', activate: true });
  assert(String(p.cls) === 'guardian' && p.skills.shield_bash === 1, 'grantClass activate');
  cmd({ cmd: 'revokeClass', name: 'alice', cls: 'guardian' });
  assert(!p.classes.includes('guardian') && p.cls === p.classes[0] && !p.skills.shield_bash, `revoke active → ${p.cls}`);
  cmd({ cmd: 'grantSkill', name: 'alice', skill: 'battle_focus', level: 4 });
  assert(p.skills.battle_focus === 4, 'grantSkill');
  cmd({ cmd: 'grantSkill', name: 'alice', skill: 'battle_focus', level: 0 });
  assert(!p.skills.battle_focus && !p.skillBar.includes('battle_focus'), 'grantSkill 0 removes');
  assert(cmd({ cmd: 'grantSkill', name: 'alice', skill: 'battle_focus', level: 9 }).some((t) => t.includes('Cấp kỹ năng')), 'grantSkill range');
  cmd({ cmd: 'grantTalent', name: 'alice', talent: 'forager', tier: 'SSS' });
  assert(p.talents.forager === 'SSS' && p.talentBase.forager === 'SSS', 'grantTalent');
  cmd({ cmd: 'grantTalent', name: 'alice', talent: 'forager', tier: null });
  assert(!p.talents.forager && !p.talentBase.forager, 'grantTalent null');
  cmd({ cmd: 'resetWheel', name: 'alice' });
  assert(p.wheel === null && !p.wheelSeen, 'resetWheel');
  const text = cmd({ cmd: 'inspect', name: 'alice' }).find((t) => t.includes('Tinh hoa'));
  assert(text && text.includes('Lớp:') && text.includes('Vòng quay: chưa quay'), `inspect ${text}`);
  return text.split('\n')[1];
});

await check('server log has no errors', () => {
  assert(serverErrors.length === 0, serverErrors.slice(0, 3).join(' | '));
});

out(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
