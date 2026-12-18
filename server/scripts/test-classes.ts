/**
 * Round B classes (2026-12-18, "Class, Talent & Skill Progression F → SSS"): the server-side class passives, the new
 * skill mechanics, hidden classes via feats, and class scroll drops. No network, no ports: the real server modules run
 * headless inside a Game with fake sockets (like test-scrolls.ts).
 *
 *   npx tsx scripts/test-classes.ts          (from server/; or: npm run test-classes -w server)
 *   VERBOSE=1 npx tsx scripts/test-classes.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  CLASSES,
  CLASS_IDS,
  CLASS_PASSIVES,
  CLASS_SCROLLS,
  CLASS_SCROLL_DROPS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  FOG_BLOOD_MOON_SEC,
  BUILDINGS,
  REPAIR_COST_FRACTION,
  insideAnyClaim,
  repairCost,
  INV_SIZE,
  ITEMS,
  SICK_SEC,
  SKILLS,
  SKILL_BAR_SIZE,
  TIER_IDS,
  addItem,
  atRank,
  countItem,
  emptyAttrs,
  emptyInventory,
  isNight,
  pickDropClass,
  type ClassId,
  type ItemId,
  type S2C,
  type SkillId,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-classes-'));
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
const { PATH_GOAL, findFreeSpot, pathReady, playerFromSave, playerToSave, refreshPower } = await import('../src/players');
const { damageMonster, damagePlayer, playerHit, setCritRandom } = await import('../src/combat');
const { repairCostFor } = await import('../src/buildings');
const { classGatherPower, classGatherXp, classTurretMult, useClassScroll } = await import('../src/classes');
const { skillCooldown } = await import('../src/skills');
const { applyStatus, tickPlayerStatus } = await import('../src/status');
const { giveScrollDrop } = await import('../src/scrollDrops');
const { featBiome, tickFeats } = await import('../src/feats');
const { biomeAt } = await import('../src/monsterai');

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
const near = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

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
function lastToast(c: Client): string {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i];
    if (m.t === 'toast') return m.text;
  }
  return '';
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
  const s = game.connect(fakeSocket(msgs), account(name));
  return { s, msgs, p: undefined as unknown as Player };
};
const A = connect('alice');
const B = connect('bob');
game.openWorld('test-classes');
A.p = A.s.player!;
B.p = B.s.player!;
const p = A.p;
const q = B.p;

function setNight(night: boolean): void {
  const df = game.dayFraction;
  world.t = night ? (df + 1) / 2 : df / 2;
  assert(isNight(world.t, df) === night, 'setNight');
}

/** An open spot far from every core (outside every claim). */
let spot: { x: number; y: number } | null = null;
for (let i = 0; i < 2000 && !spot; i++) {
  const x = 20 + Math.floor(Math.random() * (world.w - 40));
  const y = 20 + Math.floor(Math.random() * (world.h - 40));
  const c = findFreeSpot(world, x + 0.5, y + 0.5, 2);
  if (!c) continue;
  const far = [...world.byType('core')].every((h) => Math.hypot(h.x - c.x, h.y - c.y) > 25);
  if (far) spot = c;
}
if (!spot) throw new Error('no open spot');
const SPOT = spot;

/** Fresh state for `who` as class `cls` (unlocked), level `level`, holding `held` (+ extra items). */
function become(who: Player, cls: ClassId | null, level = 15, held: ItemId | null = null, extra: [ItemId, number][] = []): void {
  who.dead = false;
  who.level = level;
  who.classes = cls ? [cls] : [];
  who.cls = cls;
  who.alloc = emptyAttrs();
  who.skills = {};
  who.skillBar = Array<SkillId | null>(SKILL_BAR_SIZE).fill(null);
  who.classBars = {};
  who.classAlloc = {};
  who.inv = emptyInventory(INV_SIZE);
  if (held) addItem(who.inv, held, 1);
  for (const [it, n] of extra) addItem(who.inv, it, n);
  who.sel = 0;
  who.status = [];
  who.cc = {};
  who.skillReady = {};
  who.gcdUntil = -1e9;
  who.lastHitAt = 0;
  who.lastCombatSim = -1e9;
  who.x = SPOT.x;
  who.y = SPOT.y;
  refreshPower(who);
  who.hp = who.eff.maxHp;
  who.stamina = who.eff.maxStamina;
}
function clearMonsters(): void {
  for (const m of [...game.monsters.values()]) game.monsters.delete(m.id);
}
function dummy(kind: Monster['kind'], dx: number, dy = 0, hp = 100000): Monster {
  const m = game.mobs.create(kind, SPOT.x + dx, SPOT.y + dy, 1, 1);
  m.noBurn = true;
  m.hp = m.maxHp = hp;
  game.monsters.set(m.id, m);
  return m;
}
function run(sec: number): void {
  for (let t = 0; t < sec; t += 0.05) {
    world.simTime += 0.05;
    game.projectiles.update();
    tickPlayerStatus(game, p, world.simTime);
  }
}
function cast(id: SkillId, x: number, y: number): void {
  p.skills = { ...p.skills, [id]: 1 };
  p.skillBar = [id, null, null, null];
  p.skillReady = {};
  p.gcdUntil = -1e9;
  p.lastHitAt = 0;
  p.stamina = p.eff.maxStamina;
  game.handleMessage(A.s, { t: 'skill', slot: 0, x, y });
}
/** playerHit of `p` on `m` × 100 (rounding noise small), with the class passives of `cls` but the same power. */
function hitAs(cls: ClassId | null, m: Monster | undefined, type?: 'melee' | 'ranged' | 'magic'): number {
  const keep = p.cls;
  p.cls = cls;
  const h = playerHit(game, p, 100, false, { target: m, type });
  p.cls = keep;
  return h.amount;
}

setCritRandom(() => 1); // never crit
setNight(false);
world.day = 4; // no day 1–2 rules (safe zone hunters)

// ---------------------------------------------------------------- data

check('data: 14 classes; every class skill exists, last is the ultimate; class scrolls exist, hidden ones bound', () => {
  assert(CLASS_IDS.length === 14, `classes ${CLASS_IDS.length}`);
  for (const c of CLASS_IDS) {
    const d = CLASSES[c];
    assert(d.skills.every((id) => SKILLS[id] && SKILLS[id].tree === c), `${c} skills`);
    assert(SKILLS[d.skills[d.skills.length - 1]].kind === 'ultimate', `${c} last skill not ultimate`);
    const it = ITEMS[CLASS_SCROLLS[c]];
    assert(it && it.classScroll === c, `${c} scroll item`);
    assert(!!it.bound === !!d.hidden, `${c} bound ${it.bound}`);
  }
});

// ---------------------------------------------------------------- passives

check('hunter: +25% on beasts (wolf) only; beasts killed drop +1 raw meat +1 hide', () => {
  become(p, 'hunter', 15, 'bow', [['arrow', 50]]);
  clearMonsters();
  const wolf = dummy('wolf', 1.5);
  const zombie = dummy('zombie', -1.5);
  const rw = hitAs('hunter', wolf) / hitAs(null, wolf);
  const rz = hitAs('hunter', zombie) / hitAs(null, zombie);
  assert(near(rw, 1 + CLASS_PASSIVES.hunter.beast) && near(rz, 1), `wolf ×${rw.toFixed(3)} zombie ×${rz.toFixed(3)}`);
  const meat0 = countItem(p.inv, 'raw_meat');
  const hide0 = countItem(p.inv, 'hide');
  wolf.hp = 1;
  damageMonster(game, wolf, 10, { player: p, session: A.s });
  const meat = countItem(p.inv, 'raw_meat') - meat0;
  const hide = countItem(p.inv, 'hide') - hide0;
  assert(meat === 2 + CLASS_PASSIVES.hunter.extraMeat && hide >= CLASS_PASSIVES.hunter.extraHide, `meat +${meat} hide +${hide}`);
  return `wolf ×${rw.toFixed(2)}, kill: +${meat} meat +${hide} hide`;
});

check('gatherer: gather power +2 with a tool (0 without), deep dig ×(1 + power); melee +15% with an axe; gather XP ×1.25 on average', () => {
  become(p, 'gatherer', 15, 'stone_axe');
  assert(classGatherPower(game, p, 3) === 5 && classGatherPower(game, p, 0) === 0, `power ${classGatherPower(game, p, 3)}`);
  applyStatus(game, { kind: 'player', p }, 'gather_boost', 20, 1, p.key);
  assert(classGatherPower(game, p, 3) === 10, `boost ${classGatherPower(game, p, 3)}`);
  p.status = [];
  clearMonsters();
  const z = dummy('zombie', 1.2);
  const r = hitAs('gatherer', z, 'melee') / hitAs(null, z, 'melee');
  assert(near(r, 1 + CLASS_PASSIVES.gatherer.toolMelee), `axe ×${r.toFixed(3)}`);
  become(p, 'gatherer', 15, 'stone_sword');
  const r2 = hitAs('gatherer', z, 'melee') / hitAs(null, z, 'melee');
  assert(near(r2, 1), `sword ×${r2.toFixed(3)}`);
  let sum = 0;
  for (let i = 0; i < 4000; i++) sum += classGatherXp(p, 1);
  assert(Math.abs(sum / 4000 - 1.25) < 0.04, `xp avg ${sum / 4000}`);
  // Integration: a real tree hit with the axe pays power wood (3 + 2).
  become(p, 'gatherer', 15, 'stone_axe');
  const tree = [...world.nodes.values()].find((n) => n.kind === 'tree' && n.hp >= 10 && [...world.byType('core')].every((h) => Math.hypot(h.x - n.x, h.y - n.y) > 12));
  assert(tree, 'no tree');
  const st = findFreeSpot(world, tree.x + 0.5, tree.y + 0.5, 3);
  assert(st, 'no spot by the tree');
  p.x = st.x;
  p.y = st.y;
  const before = countItem(p.inv, 'wood');
  game.handleMessage(A.s, { t: 'hit', id: tree.id });
  const got = countItem(p.inv, 'wood') - before;
  assert(got === 5 || got === 10, `wood +${got} (${lastToast(A)})`); // 10 = lucky_gather double (talent), never here
  return `tree +${got} wood, axe ×${r.toFixed(2)}`;
});

check('engineer: turret ×1.4 (owner class), wall repair at 1 / (1 + repair bonus) of the cost', () => {
  become(p, 'engineer', 15, 'stone_sword');
  assert(near(classTurretMult(p), 1.4) && classTurretMult(q) === 1, 'turret mult');
  const b = game.houses.houseOf(p.key);
  assert(b, 'no house');
  p.x = b.x + 0.5;
  p.y = b.y + 1.5;
  let tile: { x: number; y: number } | null = null;
  for (let dy = -2; dy <= 2 && !tile; dy++) {
    for (let dx = -2; dx <= 2 && !tile; dx++) {
      const tx = Math.floor(p.x) + dx;
      const ty = Math.floor(p.y) + dy;
      if ((dx || dy) && !world.buildingObjAt(tx, ty) && !world.nodeObjAt(tx, ty) && Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) >= 1) tile = { x: tx, y: ty };
    }
  }
  assert(tile, 'no tile for a wall');
  const wall = world.addBuilding('wall_wood', tile.x, tile.y, p.name);
  wall.maxHp = 2000;
  wall.hp = 0.5; // missing 2000 (rounded up)
  const missing = Math.ceil(wall.maxHp - wall.hp);
  const cost = repairCostFor(p, wall, missing);
  const plain = repairCost(BUILDINGS.wall_wood.cost, missing, wall.maxHp, p.eff, REPAIR_COST_FRACTION);
  const want = repairCost(BUILDINGS.wall_wood.cost, missing, wall.maxHp, { ...p.eff, repairCostMult: p.eff.repairCostMult / (1 + CLASS_PASSIVES.engineer.repair) }, REPAIR_COST_FRACTION);
  assert(JSON.stringify(cost) === JSON.stringify(want) && (cost.wood ?? 0) < (plain.wood ?? 0), `engineer ${JSON.stringify(cost)}, plain ${JSON.stringify(plain)}`);
  p.inv = emptyInventory(INV_SIZE);
  addItem(p.inv, 'wood', cost.wood ?? 0);
  game.handleMessage(A.s, { t: 'buildRepair', id: wall.id });
  const got = wall.hp;
  world.removeBuilding(wall);
  assert(got === wall.maxHp && countItem(p.inv, 'wood') === 0, `repaired to ${got} / ${wall.maxHp} (${lastToast(A)})`);
  return `${missing} HP for ${cost.wood} wood (plain ${plain.wood})`;
});

check('healer: items heal +50%; sick / infected last half as long', () => {
  become(p, 'healer', 15, 'bandage');
  p.hp = 1;
  game.handleMessage(A.s, { t: 'use', slot: 0 });
  assert(near(p.hp - 1, Math.min(p.eff.maxHp - 1, (ITEMS.bandage.heal! / 100) * p.eff.maxHp * 1.5), 0.001), `healed ${p.hp - 1}`); // fix round: heal is % of max hp
  applyStatus(game, { kind: 'player', p }, 'sick', SICK_SEC, 1, '');
  const s = p.status.find((x) => x.id === 'sick');
  assert(s && near(s.until - world.simTime, SICK_SEC * CLASS_PASSIVES.healer.illness, 0.001), `sick ${s && s.until - world.simTime}`);
  become(q, null);
  applyStatus(game, { kind: 'player', p: q }, 'sick', SICK_SEC, 1, '');
  const s2 = q.status.find((x) => x.id === 'sick');
  assert(s2 && near(s2.until - world.simTime, SICK_SEC, 0.001), 'no class: full duration');
});

check('assassin: ×1.5 on a monster at full hp only', () => {
  become(p, 'assassin', 15, 'stone_sword');
  clearMonsters();
  const z = dummy('zombie', 1.2);
  const full = hitAs('assassin', z) / hitAs(null, z);
  z.hp = z.maxHp - 1;
  const hurt = hitAs('assassin', z) / hitAs(null, z);
  assert(near(full, CLASS_PASSIVES.assassin.opener) && near(hurt, 1), `full ×${full.toFixed(3)} hurt ×${hurt.toFixed(3)}`);
});

check('night warden: night +30% damage, ×0.8 taken (no fog any more for anyone)', () => {
  become(p, 'night_warden', 15, 'spear');
  clearMonsters();
  const z = dummy('zombie', 1.2);
  setNight(false);
  const day = hitAs('night_warden', z);
  setNight(true);
  const night = hitAs('night_warden', z);
  assert(near(night / day, 1 + CLASS_PASSIVES.night_warden.nightDamage), `night ×${(night / day).toFixed(3)}`);
  p.hp = p.eff.maxHp = 100000;
  const taken = damagePlayer(game, p, 100, { fromMonster: true });
  p.cls = null;
  p.hp = 100000;
  const takenNone = damagePlayer(game, p, 100, { fromMonster: true });
  p.cls = 'night_warden';
  assert(near(taken / takenNone, CLASS_PASSIVES.night_warden.nightTaken, 0.03), `taken ${taken} vs ${takenNone}`);
  setNight(false);
  refreshPower(p);
  return `night ×${(night / day).toFixed(2)}, taken ${taken.toFixed(1)} vs ${takenNone.toFixed(1)}`;
});

check('summoner: spirit wolf lasts and hits ×1.5; spirit range from the class skill (auto turret 6 tiles)', () => {
  become(p, 'summoner', 15);
  clearMonsters();
  cast('spirit_wolf', p.x + 1, p.y);
  const s = p.status.find((x) => x.id === 'spirit');
  assert(s, `no spirit (${lastToast(A)})`);
  const d = SKILLS.spirit_wolf;
  assert(near(s.until - world.simTime, atRank(d.selfStatus!.dur, 1) * 1.5, 0.01) && near(s.power, atRank(d.mult, 1) * 1.5, 0.001), `dur ${s.until - world.simTime} power ${s.power}`);
  become(p, 'engineer', 15, 'stone_sword');
  const m = dummy('zombie', 5.4);
  cast('auto_turret', p.x + 1, p.y);
  assert(p.status.some((x) => x.id === 'spirit'), `no turret (${lastToast(A)})`);
  run(2);
  assert(m.hp < m.maxHp, 'turret did not hit at 5.4 tiles');
  return `wolf ${(s.until - world.simTime).toFixed(0)} s`;
});

// ---------------------------------------------------------------- new skill mechanics

check('direction skills without ammo: rock toss (pierce 1, slow), throwing knives (fan, no arrows), leaf blade (pierce 3)', () => {
  become(p, 'gatherer', 15);
  clearMonsters();
  const a = dummy('zombie', 3);
  const a2 = dummy('zombie', 5);
  cast('rock_toss', p.x + 6, p.y);
  run(1.5);
  assert(a.hp < a.maxHp && a2.hp === a2.maxHp, `rock ${a.maxHp - a.hp} / ${a2.maxHp - a2.hp} (${lastToast(A)})`);
  assert(a.status?.some((x) => x.id === 'slow'), 'rock: no slow');
  become(p, 'assassin', 15, 'stone_sword');
  clearMonsters();
  const k = dummy('zombie', 3);
  cast('throwing_knives', p.x + 6, p.y);
  run(1.5);
  assert(k.hp < k.maxHp && countItem(p.inv, 'arrow') === 0, `knives ${k.maxHp - k.hp} (${lastToast(A)})`);
  become(p, 'forest_saint', 15, 'stone_sword');
  clearMonsters();
  const l = [dummy('zombie', 1.5), dummy('zombie', 2.8), dummy('zombie', 4.1), dummy('zombie', 5.4)];
  cast('leaf_blade', p.x + 6, p.y);
  run(1.5);
  const hit = l.filter((m) => m.hp < m.maxHp).length;
  assert(hit === 3, `leaf blade hit ${hit} (${lastToast(A)})`);
  return `leaf blade ${hit}`;
});

check('gather_boost (deep dig) status; envenom: melee hits poison for status power × hit', () => {
  become(p, 'gatherer', 15, 'stone_axe');
  cast('deep_dig', p.x + 1, p.y);
  assert(p.status.some((x) => x.id === 'gather_boost'), `no gather_boost (${lastToast(A)})`);
  become(p, 'assassin', 15, 'stone_sword');
  clearMonsters();
  const z = dummy('zombie', 1.2);
  cast('envenom', p.x + 1, p.y);
  assert(p.status.some((x) => x.id === 'venom_blade'), `no venom_blade (${lastToast(A)})`);
  p.lastHitAt = 0;
  const hp0 = z.hp;
  game.handleMessage(A.s, { t: 'hit', id: z.id });
  const dealt = hp0 - z.hp;
  const poison = z.status?.find((x) => x.id === 'poison');
  assert(dealt > 0 && poison && near(poison.power, atRank(SKILLS.envenom.selfStatus!.power, 1) * dealt, 0.01), `dealt ${dealt} poison ${poison?.power}`);
});

check('cleanse: purify (aura) and sanctuary (point allies) remove poison / bleed / burn / sick / infected; regen in hp per second', () => {
  become(p, 'healer', 15);
  become(q, null, 15);
  q.x = p.x + 1;
  for (const who of [p, q]) {
    for (const id of ['poison', 'bleed', 'sick', 'infected'] as const) applyStatus(game, { kind: 'player', p: who }, id, 30, 1, 'mX');
  }
  cast('purify', p.x + 1, p.y);
  for (const who of [p, q]) {
    const bad = who.status.filter((x) => ['poison', 'bleed', 'burn', 'sick', 'infected'].includes(x.id));
    assert(!bad.length, `left ${bad.map((x) => x.id)} (${lastToast(A)})`);
  }
  const regen = q.status.find((x) => x.id === 'regen');
  assert(regen && near(regen.power, atRank(SKILLS.purify.selfStatus!.power, 1) * q.eff.maxHp * p.power.healMult, 0.01), `regen ${regen?.power}`);
  applyStatus(game, { kind: 'player', p: q }, 'burn', 30, 1, 'mX');
  q.hp = 1;
  cast('sanctuary', q.x, q.y);
  assert(!q.status.some((x) => x.id === 'burn') && q.hp > 1, `sanctuary hp ${q.hp} (${lastToast(A)})`);
});

check('self heal + restore (timeless), heal + regen (forest embrace); refused when nothing changes', () => {
  become(p, 'wanderer', 15);
  p.hp = 1;
  p.stamina = 0;
  cast('timeless', p.x + 1, p.y);
  assert(p.hp > 1 && p.stamina > p.eff.maxStamina * 0.5, `timeless hp ${p.hp} st ${p.stamina} (${lastToast(A)})`);
  p.hp = p.eff.maxHp;
  const mark = A.msgs.length;
  cast('timeless', p.x + 1, p.y);
  assert(A.msgs.slice(mark).some((m) => m.t === 'toast' && /đã đầy/.test(m.text)), 'timeless at full: not refused');
  become(p, 'forest_saint', 15);
  p.hp = 1;
  cast('forest_embrace', p.x + 1, p.y);
  assert(p.hp > 1 && p.status.some((x) => x.id === 'regen'), `forest embrace (${lastToast(A)})`);
});

check('traveler strike: melee with whatever is held (fist when nothing)', () => {
  become(p, 'wanderer', 15);
  clearMonsters();
  const z = dummy('zombie', 1.2);
  cast('traveler_strike', z.x, z.y);
  assert(z.hp < z.maxHp, `no damage (${lastToast(A)})`);
});

check('magicCdMult on magic-type skills only (elementalist fireball shorter, hunter snare trap not)', () => {
  become(p, 'elementalist', 15);
  const fb = skillCooldown(p, SKILLS.fireball, 1);
  assert(p.power.magicCdMult < 1 && near(fb, atRank(SKILLS.fireball.cooldown, 1) * p.power.magicCdMult, 0.001), `fireball cd ${fb}`);
  become(p, 'hunter', 15);
  assert(skillCooldown(p, SKILLS.snare_trap, 1) === atRank(SKILLS.snare_trap.cooldown, 1), 'snare trap cd changed');
  return `fireball ${fb.toFixed(2)} s`;
});

// ---------------------------------------------------------------- hidden classes

check('feats: walk counts open-world steps (not teleports); deepest floor; biomes; saved and loaded', () => {
  become(p, null, 1);
  p.feats = {};
  p.featBiomes = 0;
  tickFeats(game, p, 0.05);
  const w0 = p.feats.walked ?? 0;
  for (let i = 0; i < 16; i++) {
    p.x += 0.125;
    tickFeats(game, p, 0.05);
  }
  p.x += 10; // teleport
  tickFeats(game, p, 0.05);
  assert((p.feats.walked ?? 0) - w0 === 2, `walked ${(p.feats.walked ?? 0) - w0}`);
  p.dungeon = { id: 'dX', floor: 4, backX: p.x, backY: p.y };
  tickFeats(game, p, 0.05);
  p.dungeon = undefined;
  assert(p.feats.deepestFloor === 4, `floor ${p.feats.deepestFloor}`);
  const site = game.sites.list()[0];
  p.feats.biomes = 0;
  p.featBiomes = 0;
  p.x = site.x + 0.5;
  p.y = site.y + 0.5;
  world.simTime += 2;
  tickFeats(game, p, 0.05);
  assert(p.feats.biomes === 1 && biomeAt(game, p.x, p.y, 22) === site.biome, `biomes ${p.feats.biomes}`);
  featBiome(p, site.biome);
  assert(p.feats.biomes === 1, 'same biome counted twice');
  const back = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(p))), world);
  const same = (['walked', 'deepestFloor', 'biomes', 'trees', 'fogBloodMoon'] as const).every((k) => (back.feats[k] ?? 0) === (p.feats[k] ?? 0));
  assert(same && back.featBiomes === p.featBiomes, `round trip ${JSON.stringify(back.feats)} vs ${JSON.stringify(p.feats)}`);
});

check('Blood Moon feat: ≥ FOG_BLOOD_MOON_SEC outside every claim that night, alive at dawn → +1 (not on a normal night)', () => {
  become(p, null, 1);
  p.feats = {};
  p.hp = p.eff.maxHp = 1e6;
  world.day = 3;
  assert(game.blood.isBloodDay(3), 'day 3 not blood');
  setNight(true);
  assert(!insideAnyClaim(world.byType('core'), p.x, p.y), 'inside a claim');
  for (let t = 0; t < FOG_BLOOD_MOON_SEC + 2; t += 0.5) {
    world.simTime += 0.5;
    tickFeats(game, p, 0.5);
  }
  world.day = 4;
  setNight(false);
  tickFeats(game, p, 0.05);
  assert(p.feats.fogBloodMoon === 1, `fogBloodMoon ${p.feats.fogBloodMoon}`);
  setNight(true); // night of day 4: not a blood moon
  for (let t = 0; t < FOG_BLOOD_MOON_SEC + 2; t += 0.5) tickFeats(game, p, 0.5);
  world.day = 5;
  setNight(false);
  tickFeats(game, p, 0.05);
  assert(p.feats.fogBloodMoon === 1, 'counted a normal night');
  world.day = 4;
  refreshPower(p);
});

check('hidden unlocks: each class unlocks when its conditions hold (not before); not active; non-ultimates learned; banner + chat', () => {
  const cases: [ClassId, number, ClassId[], Player['feats']][] = [
    ['summoner', 12, ['druid'], { deepestFloor: 5 }],
    ['forest_saint', 15, ['warrior'], { trees: 1000 }],
    ['night_warden', 18, [], { fogBloodMoon: 1 }],
    ['wanderer', 25, ['warrior', 'ranger', 'guardian', 'druid'], { walked: 50000, biomes: 3 }],
  ];
  const notes: string[] = [];
  for (const [cls, level, classes, feats] of cases) {
    become(p, classes[0] ?? null, level);
    p.classes = [...classes];
    p.feats = { ...feats };
    p.featBiomes = feats.biomes ? 7 : 0; // the biomes feat is the bitmask's count
    // One short: level − 1.
    p.level = level - 1;
    world.simTime += 2;
    tickFeats(game, p, 0.05);
    assert(!p.classes.includes(cls), `${cls} unlocked one level early`);
    p.level = level;
    const mark = A.msgs.length;
    world.simTime += 2;
    tickFeats(game, p, 0.05);
    assert(p.classes.includes(cls) && p.cls === (classes[0] ?? null), `${cls}: classes ${p.classes} active ${p.cls}`);
    const want = CLASSES[cls].skills.filter((id) => SKILLS[id].kind !== 'ultimate');
    assert(want.every((id) => p.skills[id] === 1), `${cls} skills ${JSON.stringify(p.skills)}`);
    const ult = CLASSES[cls].skills[CLASSES[cls].skills.length - 1];
    assert(!p.skills[ult], `${cls} ultimate learned`);
    const msgs = A.msgs.slice(mark);
    // Banners are queued (one every few seconds): look in the queue too.
    const banners = [...msgs.filter((m) => m.t === 'banner'), ...A.s.bannerQ];
    assert(banners.some((m) => /Bí mật được hé lộ/.test(JSON.stringify(m))), `${cls}: no banner`);
    A.s.bannerQ.length = 0;
    assert(msgs.some((m) => m.t === 'chat' && /lớp ẩn/.test(JSON.stringify(m))), `${cls}: no chat`);
    notes.push(cls);
  }
  return notes.join(', ');
});

// ---------------------------------------------------------------- class scroll drops

check('class scroll drops: chests / bosses only, never hidden classes, roughly CLASS_SCROLL_DROPS; floor bonus', () => {
  for (const t of TIER_IDS) {
    for (let i = 0; i < 50; i++) {
      const c = pickDropClass(t);
      assert(!c || !CLASSES[c].hidden, `hidden ${c} dropped at ${t}`);
    }
  }
  assert(pickDropClass('E', () => 0) === 'hunter' && pickDropClass('F', () => 0) === 'warrior', 'pick');
  const rate = (source: 'treasure' | 'nest_boss' | 'dungeon_boss' | 'world_boss' | 'normal', floor = 0, n = 3000): { rate: number; classes: Set<ClassId> } => {
    let got = 0;
    const classes = new Set<ClassId>();
    for (let i = 0; i < n; i++) {
      become(q, null, 1);
      q.eff.scrollChanceMult = 1;
      const r = giveScrollDrop(game, q, source, floor);
      if (r.classScroll) {
        got++;
        classes.add(ITEMS[r.classScroll].classScroll!);
      }
    }
    return { rate: got / n, classes };
  };
  const tr = rate('treasure');
  assert(Math.abs(tr.rate - CLASS_SCROLL_DROPS.treasure.chance) < 0.015, `treasure ${tr.rate}`);
  assert([...tr.classes].every((c) => ['E', 'D', 'C'].includes(CLASSES[c].tier)), `treasure classes ${[...tr.classes]}`);
  const wb = rate('world_boss', 0, 1500);
  assert(Math.abs(wb.rate - 0.2) < 0.04 && [...wb.classes].every((c) => CLASSES[c].tier === 'C'), `world boss ${wb.rate} ${[...wb.classes]}`);
  const db = rate('dungeon_boss', 10);
  assert(Math.abs(db.rate - (CLASS_SCROLL_DROPS.dungeon_boss.chance + 0.1)) < 0.025, `dungeon floor 10 ${db.rate}`);
  assert(rate('normal', 0, 1000).rate === 0, 'normal kill dropped a class scroll');
  return `treasure ${tr.rate.toFixed(3)}, world ${wb.rate.toFixed(2)}, dungeon f10 ${db.rate.toFixed(3)}`;
});

check('using a dropped new-class scroll: unlocks (first class: active), skills[0] free, starter bow + arrows', () => {
  become(p, null, 15, CLASS_SCROLLS.hunter);
  p.inv = emptyInventory(INV_SIZE);
  addItem(p.inv, CLASS_SCROLLS.hunter, 1);
  useClassScroll(game, A.s, p, 0);
  assert(p.cls === 'hunter' && p.classes.includes('hunter'), `cls ${p.cls} (${lastToast(A)})`);
  assert(p.skills.snare_trap === 1, `skills ${JSON.stringify(p.skills)}`);
  assert(countItem(p.inv, 'bow') === 1 && countItem(p.inv, 'arrow') === CLASSES.hunter.starterArrows, `bow ${countItem(p.inv, 'bow')} arrows ${countItem(p.inv, 'arrow')}`);
});

check('pathScroll: only the 4 tier F classes (hidden / higher tier refused, nothing claimed); warrior accepted', () => {
  become(p, null, 15);
  p.pathClaimed = false;
  p.goal = PATH_GOAL;
  assert(pathReady(p), 'not path ready');
  for (const cls of ['night_warden', 'wanderer', 'assassin', 'hunter'] as ClassId[]) {
    game.handleMessage(A.s, { t: 'pathScroll', cls });
    assert(!p.pathClaimed && countItem(p.inv, CLASS_SCROLLS[cls]) === 0, `${cls} accepted (${lastToast(A)})`);
  }
  game.handleMessage(A.s, { t: 'pathScroll', cls: 'warrior' });
  assert(p.pathClaimed && countItem(p.inv, CLASS_SCROLLS.warrior) === 1, `warrior refused (${lastToast(A)})`);
});

check('server log has no errors', () => {
  assert(!serverErrors.length, serverErrors.slice(0, 3).join(' | '));
});

out(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
