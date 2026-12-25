/**
 * Class passives in the world (gathering, repair, towers, items, conditional damage), feat counters and evolution scroll drops.
 * Skills: test-class-skills.ts; awakening and evolutions: test-awaken.ts. No network, no ports: the real server modules run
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
  SKILLS,
  SKILL_IDS,
  EVO_SCROLL_DROPS,
  EVO_SCROLL_FLOOR_BONUS,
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
  SKILL_BAR_SIZE,
  addItem,
  countItem,
  emptyAttrs,
  emptyInventory,
  isNight,
  pathTo,
  type DamageWhen,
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
const act = await import('../src/action');
const { resetAction } = act;
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { findFreeSpot, playerFromSave, playerToSave, refreshPower } = await import('../src/players');
const { playerHit, setCritRandom } = await import('../src/combat');
const { repairCostFor } = await import('../src/buildings');
const { classGatherPower, classGatherXp, classTurretMult } = await import('../src/classes');
const { applyStatus } = await import('../src/status');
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
  const y = 20 + Math.floor(Math.random() * (Math.min(world.h, world.w) - 40)); // the surface
  const c = findFreeSpot(world, x + 0.5, y + 0.5, 2);
  if (!c) continue;
  const far = [...world.byType('core')].every((h) => Math.hypot(h.x - c.x, h.y - c.y) > 25);
  if (far) spot = c;
}
if (!spot) throw new Error('no open spot');
const SPOT = spot;

/** Fresh state for `who` as class `cls` (its shortest path), level `level`, holding `held` (+ extra items). */
function become(who: Player, cls: ClassId | null, level = 15, held: ItemId | null = null, extra: [ItemId, number][] = []): void {
  who.dead = false;
  who.level = level;
  who.line = cls ? pathTo(cls) : [];
  who.rank = null;
  who.mastery = { level: cls ? 1 : 0, xp: 0 };
  who.cls = cls;
  who.alloc = emptyAttrs();
  who.skills = {};
  who.skillBar = Array<SkillId | null>(SKILL_BAR_SIZE).fill(null);
  who.inv = emptyInventory(INV_SIZE);
  if (held) addItem(who.inv, held, 1);
  for (const [it, n] of extra) addItem(who.inv, it, n);
  who.sel = 0;
  who.status = [];
  who.cc = {};
  who.skillReady = {};
  who.gcdUntil = -1e9;
  resetAction(who);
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
/** playerHit of `p` on `m` × 100 (rounding noise small). */
function hit100(m: Monster | undefined, type?: 'melee' | 'ranged' | 'magic'): number {
  return playerHit(game, p, 100, false, { target: m, type }).amount;
}

setCritRandom(() => 1); // never crit
setNight(false);
world.day = 4; // no day 1–2 rules (safe zone hunters)

// ---------------------------------------------------------------- passives

check('conditional damage: every condition a passive may have, on and off, in a real hit', () => {
  become(p, null, 15, 'eq_spear_t1');
  const on: Record<DamageWhen['when'], [DamageWhen, (m: Monster) => void, (m: Monster) => void]> = {
    targetStatus: [{ when: 'targetStatus', status: 'slow', bonus: 0.5 }, (m) => void applyStatus(game, { kind: 'monster', m }, 'slow', 30, 0.1, p.key), (m) => void (m.status = [])],
    targetFull: [{ when: 'targetFull', bonus: 0.5 }, (m) => void (m.hp = m.maxHp), (m) => void (m.hp = m.maxHp * 0.9)],
    targetLow: [{ when: 'targetLow', below: 0.3, bonus: 0.5 }, (m) => void (m.hp = m.maxHp * 0.2), (m) => void (m.hp = m.maxHp * 0.4)],
    boss: [{ when: 'boss', bonus: 0.5 }, (m) => void (m.kind = 'nest_lord'), (m) => void (m.kind = 'zombie')],
    beast: [{ when: 'beast', bonus: 0.5 }, (m) => void (m.kind = 'wolf'), (m) => void (m.kind = 'zombie')],
    undead: [{ when: 'undead', bonus: 0.5 }, (m) => void (m.kind = 'zombie'), (m) => void (m.kind = 'wolf')],
    ownMissingHp: [{ when: 'ownMissingHp', bonus: 1 }, () => void (p.hp = p.eff.maxHp / 2), () => void (p.hp = p.eff.maxHp)],
    ownFull: [{ when: 'ownFull', bonus: 0.5 }, () => void (p.hp = p.eff.maxHp), () => void (p.hp = p.eff.maxHp / 2)],
    crowd: [{ when: 'crowd', per: 0.25, max: 0.5, radius: 3 }, () => [0, 1, 2].forEach((i) => dummy('zombie', -1, i * 0.5)), (m) => { clearMonsters(); game.monsters.set(m.id, m); }],
    alone: [{ when: 'alone', bonus: 0.5 }, (m) => { clearMonsters(); game.monsters.set(m.id, m); }, () => void dummy('zombie', -1)],
    night: [{ when: 'night', bonus: 0.5 }, () => setNight(true), () => setNight(false)],
    far: [{ when: 'far', tiles: 3, bonus: 0.5 }, (m) => void (m.x = p.x + 4), (m) => void (m.x = p.x + 1)],
    still: [{ when: 'still', sec: 1, bonus: 0.5 }, () => void (p.movedSim = world.simTime - 2), () => void (p.movedSim = world.simTime)],
    behind: [{ when: 'behind', bonus: 0.5 }, (m) => void (m.a = 0), (m) => void (m.a = Math.PI)],
    perMinion: [{ when: 'perMinion', bonus: 0.5 }, () => void game.minions.summon(p, SKILLS[SKILL_IDS.find((x) => SKILLS[x].summon?.count[0] === 1)!], 1, p.x, p.y), () => game.minions.clear(p)],
  };
  for (const [k, [w, yes, no]] of Object.entries(on)) {
    become(p, null, 15, 'eq_spear_t1');
    clearMonsters();
    const m = dummy('zombie', 1.2);
    p.power.when = [w];
    no(m);
    const off = hit100(m);
    yes(m);
    const got = hit100(m) / off;
    no(m);
    assert(near(got, 1.5), `${k} ×${got.toFixed(3)}`);
  }
  setNight(false);
  game.minions.clear(p);
  return `${Object.keys(on).length} conditions`;
});

check('gatherer: gather power +2 with a tool (0 without), gather_boost ×(1 + power); gather XP ×1.25 on average', () => {
  become(p, 'gatherer', 15, 'stone_axe');
  assert(classGatherPower(game, p, 3) === 5 && classGatherPower(game, p, 0) === 0, `power ${classGatherPower(game, p, 3)}`);
  applyStatus(game, { kind: 'player', p }, 'gather_boost', 20, 1, p.key);
  assert(classGatherPower(game, p, 3) === 10, `boost ${classGatherPower(game, p, 3)}`);
  p.status = [];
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
  game.handleMessage(A.s, { t: 'gather', id: tree.id });
  const got = countItem(p.inv, 'wood') - before;
  assert(got === 5 || got === 10, `wood +${got} (${lastToast(A)})`); // 10 = lucky_gather double (talent), never here
  return `tree +${got} wood`;
});

check('engineer: turret ×1.4 (owner class), wall repair at (1 − repair) of the cost', () => {
  become(p, 'engineer', 15, 'eq_sword_t1');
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
  const want = repairCost(BUILDINGS.wall_wood.cost, missing, wall.maxHp, { ...p.eff, repairCostMult: p.eff.repairCostMult * (1 - CLASSES.engineer.passive.mods!.repair!) }, REPAIR_COST_FRACTION);
  assert(JSON.stringify(cost) === JSON.stringify(want) && (cost.wood ?? 0) < (plain.wood ?? 0), `engineer ${JSON.stringify(cost)}, plain ${JSON.stringify(plain)}`);
  p.inv = emptyInventory(INV_SIZE);
  addItem(p.inv, 'wood', cost.wood ?? 0);
  game.handleMessage(A.s, { t: 'buildRepair', id: wall.id });
  const got = wall.hp;
  world.removeBuilding(wall);
  assert(got === wall.maxHp && countItem(p.inv, 'wood') === 0, `repaired to ${got} / ${wall.maxHp} (${lastToast(A)})`);
  return `${missing} HP for ${cost.wood} wood (plain ${plain.wood})`;
});

check('healer: items heal more; sick / infected last shorter', () => {
  become(p, 'healer', 15, 'bandage');
  p.hp = 1;
  game.handleMessage(A.s, { t: 'use', slot: 0 });
  assert(near(p.hp - 1, Math.min(p.eff.maxHp - 1, (ITEMS.bandage.heal! / 100) * p.eff.maxHp * (1 + CLASSES.healer.passive.mods!.itemHeal!)), 0.001), `healed ${p.hp - 1}`); // fix round: heal is % of max hp
  applyStatus(game, { kind: 'player', p }, 'sick', SICK_SEC, 1, '');
  const s = p.status.find((x) => x.id === 'sick');
  assert(s && near(s.until - world.simTime, SICK_SEC * (1 - CLASSES.healer.passive.mods!.illness!), 0.001), `sick ${s && s.until - world.simTime}`);
  become(q, null);
  applyStatus(game, { kind: 'player', p: q }, 'sick', SICK_SEC, 1, '');
  const s2 = q.status.find((x) => x.id === 'sick');
  assert(s2 && near(s2.until - world.simTime, SICK_SEC, 0.001), 'no class: full duration');
});

// ---------------------------------------------------------------- feats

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

check('no class unlocks by itself any more: every old hidden condition met, still the same class', () => {
  become(p, 'guardian', 30);
  p.feats = { deepestFloor: 10, trees: 5000, fogBloodMoon: 3, walked: 90000, biomes: 3 };
  p.featBiomes = 7;
  for (let i = 0; i < 5; i++) {
    world.simTime += 2;
    tickFeats(game, p, 0.05);
  }
  assert(p.cls === 'guardian' && p.line.join() === 'warrior,guardian', `cls ${p.cls} line ${p.line}`);
});

// ---------------------------------------------------------------- evolution scroll drops

check('evolution scroll drops: chests / bosses only, stages and rates of EVO_SCROLL_DROPS; floor bonus; leans to the stage needed next', () => {
  const rate = (source: 'treasure' | 'nest_boss' | 'dungeon_boss' | 'world_boss' | 'normal', floor = 0, n = 3000, cls: ClassId | null = null): { rate: number; stages: Map<number, number> } => {
    let got = 0;
    const stages = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      become(q, cls, 1);
      q.eff.scrollChanceMult = 1;
      const r = giveScrollDrop(game, q, source, floor);
      if (r.evoScroll) {
        got++;
        assert(countItem(q.inv, r.evoScroll) === 1, 'scroll not in the bag');
        const st = ITEMS[r.evoScroll].evoScroll!;
        stages.set(st, (stages.get(st) ?? 0) + 1);
      }
    }
    return { rate: got / n, stages };
  };
  const stagesOk = (r: { stages: Map<number, number> }, source: keyof typeof EVO_SCROLL_DROPS) => [...r.stages.keys()].every((st) => EVO_SCROLL_DROPS[source].stages[st as 2 | 3 | 4]);
  const tr = rate('treasure');
  assert(Math.abs(tr.rate - EVO_SCROLL_DROPS.treasure.chance) < 0.015 && stagesOk(tr, 'treasure'), `treasure ${tr.rate} ${[...tr.stages]}`);
  const wb = rate('world_boss', 0, 1500);
  assert(Math.abs(wb.rate - EVO_SCROLL_DROPS.world_boss.chance) < 0.04 && stagesOk(wb, 'world_boss'), `world boss ${wb.rate} ${[...wb.stages]}`);
  const db = rate('dungeon_boss', 10);
  assert(Math.abs(db.rate - (EVO_SCROLL_DROPS.dungeon_boss.chance + 10 * EVO_SCROLL_FLOOR_BONUS)) < 0.025, `dungeon floor 10 ${db.rate}`);
  const own = rate('dungeon_boss', 10, 3000, 'guardian');
  const share = (r: { stages: Map<number, number> }) => (r.stages.get(3) ?? 0) / [...r.stages.values()].reduce((a, b) => a + b, 0);
  assert(share(own) > 0.55, `a stage 2 class gets stage 3 scrolls ${share(own).toFixed(2)} of the time`);
  assert(rate('normal', 0, 1000).rate === 0, 'normal kill dropped an evolution scroll');
  return `treasure ${tr.rate.toFixed(3)}, world ${wb.rate.toFixed(2)}, dungeon f10 ${db.rate.toFixed(3)}, own stage ${share(own).toFixed(2)}`;
});

check('using an evolution scroll item (C2S use) keeps it and points to the class tree', () => {
  become(p, 'warrior', 15, 'evo_2');
  game.handleMessage(A.s, { t: 'use', slot: 0 });
  assert(p.cls === 'warrior' && countItem(p.inv, 'evo_2') === 1 && /[Tt]iến hóa/.test(lastToast(A)), `cls ${p.cls} (${lastToast(A)})`);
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
