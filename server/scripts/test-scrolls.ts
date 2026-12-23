/**
 * Skill Scrolls, Skill Fragments, skill upgrades, scroll crafting, scroll drops, skill level scaling, bound items
 * (tiered progression round A, 2026-12-18; shared/scrolls.ts, server/src/skills.ts, server/src/scrollDrops.ts).
 * No network, no ports: the real server modules run headless inside a Game with fake sockets (like test-rules.ts).
 *
 *   npx tsx scripts/test-scrolls.ts          (from server/; or: npm run test-scrolls -w server)
 *   npx tsx scripts/test-scrolls.ts 7 99     (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-scrolls.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  DUPLICATE_FRAGMENTS,
  INV_SIZE,
  ITEMS,
  SCROLL_CRAFT_FRAGMENTS,
  SCROLL_DROPS,
  SKILLS,
  SKILL_BAR_SIZE,
  SKILL_MAX_LEVEL,
  addItem,
  atRank,
  countItem,
  emptyInventory,
  pathTo,
  PREFER_OWN_CLASS,
  droppableSkills,
  pickScrollSkill,
  rankSkillMaxLevel,
  reachable,
  rollScrollDrop,
  skillLevelCd,
  skillLevelMult,
  skillOfScroll,
  skillScrollItem,
  skillUpgradeCost,
  type ClassId,
  type ItemId,
  type S2C,
  type SkillId,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-scrolls-'));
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
const { generateMap, mulberry32 } = await import('../src/mapgen');
const { useSkillScroll, handleSkillUpgrade, handleScrollCraft, skillCooldown } = await import('../src/skills');
const { giveScrollDrop, giveEssence, classesOf } = await import('../src/scrollDrops');
const { findFreeSpot, refreshEffects } = await import('../src/players');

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
function give(p: Player, items: [ItemId, number][]): void {
  p.inv = emptyInventory(INV_SIZE);
  for (const [it, q] of items) addItem(p.inv, it, q);
}
/** Fills every empty slot with a distinct filler stack (no slot left; fragments do not stack anywhere). */
function fillBag(p: Player): void {
  const fillers = (Object.keys(ITEMS) as ItemId[]).filter((id) => ITEMS[id].maxStack > 1 && id !== 'skill_fragment' && !ITEMS[id].skillScroll && !p.inv.some((s) => s?.item === id));
  for (let i = 0; i < p.inv.length; i++) if (!p.inv[i]) p.inv[i] = { item: fillers.pop()!, qty: 1 };
}
function slotOf(p: Player, item: ItemId): number {
  const i = p.inv.findIndex((s) => s?.item === item);
  assert(i >= 0, `no ${item} in the bag`);
  return i;
}
/** Skill level cap without a class rank. */
const CAP = rankSkillMaxLevel(null);
const snap = (p: Player) => JSON.stringify({ inv: p.inv, skills: p.skills, bar: p.skillBar });
/** Sets the class line and the current class (tests: any list, the skills of all of them are usable). */
function setClasses(p: Player, classes: ClassId[], cls: ClassId | null): void {
  p.line = [...classes];
  p.cls = cls;
  refreshEffects(p);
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
  game.openWorld('test-scrolls');
  A.p = A.s.player!;
  const p = A.p;
  const fresh = (level: number, classes: ClassId[], cls: ClassId | null) => {
    p.dead = false;
    p.level = level;
    setClasses(p, classes, cls);
    p.skills = {};
    p.skillBar = Array<SkillId | null>(SKILL_BAR_SIZE).fill(null);
    p.inv = emptyInventory(INV_SIZE);
  };
  const use = (item: ItemId) => useSkillScroll(game, A.s, p, slotOf(p, item));

  check(`${tag} new character: owns the starter skill (second_wind), no class`, () => {
    assert((p.skills.second_wind ?? 0) === 1, `skills ${JSON.stringify(p.skills)}`);
    assert(classesOf(p).length === 0, `classes ${JSON.stringify(p.line)}`);
  });

  check(`${tag} scroll: level too low refuses and keeps the scroll; at the level it learns (level 1, on the bar, scroll gone)`, () => {
    fresh(1, [], null);
    give(p, [[skillScrollItem('battle_focus'), 1]]);
    const before = snap(p);
    assert(use(skillScrollItem('battle_focus')) === 'refused', 'learned below unlockLevel');
    assert(snap(p) === before, 'state changed on a refused scroll');
    assert(/Cần cấp 6/.test(lastToast(A)), lastToast(A));
    p.level = 6;
    assert(use(skillScrollItem('battle_focus')) === 'learned', lastToast(A));
    assert(p.skills.battle_focus === 1, JSON.stringify(p.skills));
    assert(countItem(p.inv, skillScrollItem('battle_focus')) === 0, 'scroll not consumed');
    assert(p.skillBar.includes('battle_focus'), `bar ${JSON.stringify(p.skillBar)}`);
    assert(/Đã học/.test(lastToast(A)), lastToast(A));
  });

  check(`${tag} scroll: duplicate converts into DUPLICATE_FRAGMENTS[tier] fragments`, () => {
    give(p, [[skillScrollItem('battle_focus'), 2]]);
    assert(use(skillScrollItem('battle_focus')) === 'fragments', lastToast(A));
    const n = DUPLICATE_FRAGMENTS[SKILLS.battle_focus.tier];
    assert(countItem(p.inv, 'skill_fragment') === n, `fragments ${countItem(p.inv, 'skill_fragment')} != ${n}`);
    assert(countItem(p.inv, skillScrollItem('battle_focus')) === 1, 'took more than one scroll');
    assert(p.skills.battle_focus === 1, 'a duplicate changed the level');
  });

  check(`${tag} scroll: class locked refuses and keeps the scroll; unlocked active class learns it onto the bar`, () => {
    fresh(1, [], null);
    give(p, [[skillScrollItem('heavy_strike'), 1]]);
    const before = snap(p);
    assert(use(skillScrollItem('heavy_strike')) === 'refused', 'learned a locked class skill');
    assert(snap(p) === before, 'state changed');
    assert(/Chiến binh/.test(lastToast(A)), lastToast(A));
    setClasses(p, ['warrior'], 'warrior');
    p.level = 5;
    assert(use(skillScrollItem('heavy_strike')) === 'learned', lastToast(A));
    assert(p.skillBar.includes('heavy_strike'), `bar ${JSON.stringify(p.skillBar)}`);
  });

  check(`${tag} scroll: a class locked duplicate is never converted`, () => {
    fresh(5, ['warrior'], 'warrior');
    p.skills = { piercing_arrow: 1 }; // stale ownership (e.g. a revoked class): still not convertible
    give(p, [[skillScrollItem('piercing_arrow'), 1]]);
    const before = snap(p);
    assert(use(skillScrollItem('piercing_arrow')) === 'refused', 'converted a locked class scroll');
    assert(snap(p) === before, 'state changed');
  });

  check(`${tag} scroll: a skill of an earlier class of the line is learned and goes on the bar`, () => {
    fresh(15, ['warrior', 'guardian'], 'guardian');
    give(p, [[skillScrollItem('heavy_strike'), 1]]);
    assert(use(skillScrollItem('heavy_strike')) === 'learned', lastToast(A));
    assert(p.skillBar.includes('heavy_strike'), `bar ${JSON.stringify(p.skillBar)}`);
  });

  check(`${tag} scroll: full bag refuses a duplicate (scroll stack of 2) and keeps everything; a last scroll frees its own slot`, () => {
    fresh(6, [], null);
    p.skills = { battle_focus: 1 };
    give(p, [[skillScrollItem('battle_focus'), 2]]);
    fillBag(p);
    const before = snap(p);
    assert(use(skillScrollItem('battle_focus')) === 'refused', 'converted with no room');
    assert(snap(p) === before, 'state changed on a refused duplicate');
    assert(/Túi đồ đầy/.test(lastToast(A)), lastToast(A));
    p.inv[slotOf(p, skillScrollItem('battle_focus'))]!.qty = 1;
    assert(use(skillScrollItem('battle_focus')) === 'fragments', lastToast(A));
    assert(countItem(p.inv, 'skill_fragment') === DUPLICATE_FRAGMENTS.E, 'fragments not in the freed slot');
  });

  check(`${tag} bar: at most one ultimate; a second learned ultimate does not go on the bar`, () => {
    const path = pathTo('inferno_caller');
    fresh(SKILLS.su_hellfire_sea.unlockLevel, path, 'inferno_caller');
    const [a, b] = ['su_grand_resonance', 'su_hellfire_sea'];
    give(p, [[skillScrollItem(a), 1], [skillScrollItem(b), 1]]);
    assert(use(skillScrollItem(a)) === 'learned', lastToast(A));
    assert(p.skillBar.includes(a), 'ultimate not on the bar');
    assert(use(skillScrollItem(b)) === 'learned' && !p.skillBar.includes(b), `second ultimate: ${lastToast(A)} ${p.skillBar}`);
    game.handleMessage(A.s, { t: 'skillBar', bar: [a, a, null, null] });
    assert(p.skillBar.filter((x) => x === a).length === 1, `bar ${JSON.stringify(p.skillBar)}`);
  });

  check(`${tag} upgrade: refused without fragments / coins (nothing taken); pays exactly; max level ${CAP}`, () => {
    fresh(1, ['warrior'], 'warrior');
    p.skills = { heavy_strike: 1 };
    p.rank = null;
    give(p, [['coin', 5]]);
    const before = snap(p);
    handleSkillUpgrade(game, A.s, p, { id: 'heavy_strike' });
    assert(snap(p) === before, 'state changed on a refused upgrade');
    let frags = 0;
    let coins = 0;
    for (let l = 1; l < CAP; l++) {
      const c = skillUpgradeCost(SKILLS.heavy_strike.tier, l);
      frags += c.fragments;
      coins += c.coins;
    }
    give(p, [['coin', coins], ['skill_fragment', frags]]);
    for (let l = 1; l < CAP; l++) handleSkillUpgrade(game, A.s, p, { id: 'heavy_strike' });
    assert(p.skills.heavy_strike === CAP, `level ${p.skills.heavy_strike}: ${lastToast(A)}`);
    assert(countItem(p.inv, 'coin') === 0 && countItem(p.inv, 'skill_fragment') === 0, 'cost not exact');
    give(p, [['coin', 9999], ['skill_fragment', 9999]]);
    handleSkillUpgrade(game, A.s, p, { id: 'heavy_strike' });
    assert(p.skills.heavy_strike === CAP && countItem(p.inv, 'coin') === 9999, 'upgraded past the max');
    // The class rank raises the cap (rankSkillMaxLevel): SSS reaches SKILL_MAX_LEVEL.
    p.rank = 'SSS';
    for (let l = 0; l < 10; l++) handleSkillUpgrade(game, A.s, p, { id: 'heavy_strike' });
    assert(p.skills.heavy_strike === SKILL_MAX_LEVEL && SKILL_MAX_LEVEL === 8, `SSS cap ${p.skills.heavy_strike}`);
    p.rank = null;
    give(p, [['coin', 9999], ['skill_fragment', 9999]]);
    handleSkillUpgrade(game, A.s, p, { id: 'whirlwind' });
    assert(!p.skills.whirlwind && countItem(p.inv, 'coin') === 9999, 'upgraded a skill not owned');
    return `${frags} 🧩 + ${coins} 🟡 for 1→${CAP}`;
  });

  check(`${tag} craft: locked class / too few fragments / full bag refused untouched; enough fragments make the scroll at the altar of its level (A: 5)`, () => {
    fresh(1, [], null);
    let altar = world.addBuilding('summon_altar', Math.floor(p.x) + 1, Math.floor(p.y), A.p.name, { lvl: 5 });
    const need = SCROLL_CRAFT_FRAGMENTS[SKILLS.earthshatter.tier]!;
    give(p, [['skill_fragment', need]]);
    let before = snap(p);
    handleScrollCraft(game, A.s, p, { id: 'earthshatter' });
    assert(snap(p) === before, 'crafted a locked class scroll');
    setClasses(p, pathTo('war_destroyer'), 'war_destroyer');
    give(p, [['skill_fragment', need - 1]]);
    before = snap(p);
    handleScrollCraft(game, A.s, p, { id: 'earthshatter' });
    assert(snap(p) === before, 'crafted with too few fragments');
    give(p, [['skill_fragment', need + 1]]);
    fillBag(p);
    before = snap(p);
    handleScrollCraft(game, A.s, p, { id: 'earthshatter' });
    assert(snap(p) === before, 'crafted into a full bag');
    give(p, [['skill_fragment', need]]);
    world.removeBuilding(altar);
    altar = world.addBuilding('summon_altar', Math.floor(p.x) + 1, Math.floor(p.y), A.p.name, { lvl: 4 });
    before = snap(p);
    handleScrollCraft(game, A.s, p, { id: 'earthshatter' });
    assert(snap(p) === before && /Tế đàn triệu hồi cấp 5/.test(lastToast(A)), `altar 4: ${lastToast(A)}`);
    world.removeBuilding(altar);
    altar = world.addBuilding('summon_altar', Math.floor(p.x) + 1, Math.floor(p.y), A.p.name, { lvl: 5 });
    fillBag(p); // the fragments' own slot frees up
    handleScrollCraft(game, A.s, p, { id: 'earthshatter' });
    assert(countItem(p.inv, skillScrollItem('earthshatter')) === 1 && countItem(p.inv, 'skill_fragment') === 0, lastToast(A));
    give(p, [['skill_fragment', 100]]);
    handleScrollCraft(game, A.s, p, { id: 'second_wind' });
    assert(countItem(p.inv, skillScrollItem('second_wind')) === 1 && countItem(p.inv, 'skill_fragment') === 100 - SCROLL_CRAFT_FRAGMENTS.F!, 'common scroll craft');
    world.removeBuilding(altar);
  });

  check(`${tag} drops: giveScrollDrop puts scroll + fragments in the bag; full bag loses them with a red toast; boss essence`, () => {
    fresh(10, ['warrior'], 'warrior');
    const always = () => 0; // scroll and fragments always roll, lowest tier, first pick
    let r = giveScrollDrop(game, p, 'world_boss', 0, always);
    assert(r.scroll && skillOfScroll(r.scroll) && SKILLS[skillOfScroll(r.scroll)!].tier === 'A', `scroll ${r.scroll}`);
    assert(countItem(p.inv, r.scroll) === 1 && countItem(p.inv, 'skill_fragment') === 10, `bag ${JSON.stringify(p.inv.filter(Boolean))}`);
    give(p, []);
    r = giveScrollDrop(game, p, 'dungeon_boss', 10, always);
    assert(r.fragments === SCROLL_DROPS.dungeon_boss.fragments[0] + 5, `dungeon floor 10 fragments ${r.fragments}`);
    give(p, []);
    fillBag(p);
    const before = snap(p);
    r = giveScrollDrop(game, p, 'nest_boss', 0, always);
    assert(r.lost && !r.scroll && r.fragments === 0 && snap(p) === before, 'full bag still took the drop');
    assert(A.msgs.some((m) => m.t === 'toast' && m.level === 'error' && /đầy/.test(m.text)), 'no red toast');
    const never = () => 0.999999;
    give(p, []);
    r = giveScrollDrop(game, p, 'normal', 0, never);
    assert(!r.scroll && r.fragments === 0 && p.inv.every((x) => !x), 'a failed roll gave something');
    const e0 = p.essence;
    giveEssence(game, p, 5);
    assert(p.essence === e0 + 5, `essence ${p.essence}`);
  });

  check(`${tag} level scaling: level 5 = last table row × skillLevelMult (1.24) and cooldown × skillLevelCd (0.84)`, () => {
    fresh(10, ['warrior'], 'warrior');
    const d = SKILLS.heavy_strike;
    assert(Math.abs(skillLevelMult(d, 3) - 1) < 1e-9 && Math.abs(skillLevelMult(d, 5) - 1.24) < 1e-9, 'skillLevelMult');
    const cd3 = skillCooldown(p, d, 3);
    const cd5 = skillCooldown(p, d, 5);
    assert(Math.abs(cd3 - atRank(d.cooldown, 3)) < 1e-9, `cd3 ${cd3}`);
    assert(Math.abs(cd5 - atRank(d.cooldown, 3) * skillLevelCd(d, 5)) < 1e-9 && cd5 < cd3, `cd5 ${cd5}`);
    // A real cast: Emergency heal at level 3 vs 5 heals × 1.24 more; casting ignores unlockLevel (owned is enough).
    const heal = (lvl: number): number => {
      p.skills = { emergency_heal: lvl };
      p.skillBar = ['emergency_heal', null, null, null];
      p.skillReady = {};
      p.gcdUntil = -1e9;
      resetAction(p);
      p.stamina = p.eff.maxStamina;
      p.hp = 1;
      p.status = [];
      game.handleMessage(A.s, { t: 'skill', slot: 0, x: p.x, y: p.y });
      return p.hp - 1;
    };
    p.eff = { ...p.eff, maxHp: 1000 }; // a big max hp: neither heal is capped nor rounded much
    const h3 = heal(3);
    const h5 = heal(5);
    assert(h3 > 0, `level 3 heal ${h3}: ${lastToast(A)}`);
    assert(Math.abs(h5 / h3 - 1.24) < 0.01, `heal ratio ${(h5 / h3).toFixed(3)} (${h3} → ${h5})`);
    return `heal ${h3.toFixed(1)} → ${h5.toFixed(1)}`;
  });

  check(`${tag} ultimates: earth quake (stun), arcane storm (slow), wrath of nature (root), bastion (guard) work`, () => {
    // An open spot far from the houses (no fence between the player and the dummy).
    let spot: { x: number; y: number } | null = null;
    for (let i = 0; i < 400 && !spot; i++) {
      const x = 20 + Math.floor(Math.random() * (world.w - 40));
      const y = 20 + Math.floor(Math.random() * (world.h - 40));
      const c = findFreeSpot(world, x + 0.5, y + 0.5, 2);
      if (!c) continue;
      const far = [...world.byType('core')].every((h) => Math.hypot(h.x - c.x, h.y - c.y) > 20);
      if (far) spot = c;
    }
    assert(spot, 'no open spot');
    const notes: string[] = [];
    const cases: [SkillId, ClassId, ItemId, string, (m: { status?: { id: string }[] }) => boolean][] = [
      ['earth_quake', 'earth_mage', 'eq_staff_t1', 'stun', (m) => !!m.status?.some((x) => x.id === 'stun')],
      ['arcane_storm', 'arcane_mage', 'eq_staff_t1', 'slow', (m) => !!m.status?.some((x) => x.id === 'slow')],
      ['wrath_of_nature', 'nature_mage', 'eq_staff_t1', 'root', (m) => !!m.status?.some((x) => x.id === 'root')],
    ];
    for (const [id, cls, held, label, hasStatus] of cases) {
      fresh(30, pathTo(cls), cls);
      p.x = spot.x;
      p.y = spot.y;
      give(p, [[held, 1]]);
      p.sel = 0;
      p.skills = { [id]: 1 };
      p.skillBar = [id, null, null, null];
      p.skillReady = {};
      p.gcdUntil = -1e9;
      resetAction(p);
      p.status = [];
      p.stamina = p.eff.maxStamina = 100;
      p.res = p.power.resource?.max ?? 0;
      for (const m of [...game.monsters.values()]) game.monsters.delete(m.id);
      const m = game.mobs.create('zombie', spot.x + 1.5, spot.y, 1, 1);
      m.noBurn = true;
      m.hp = m.maxHp = 100000;
      game.monsters.set(m.id, m);
      game.handleMessage(A.s, { t: 'skill', slot: 0, x: m.x, y: m.y });
      for (let t = 0; t < 2; t += 0.05) {
        world.simTime += 0.05;
        game.projectiles.update();
      }
      assert(m.hp < m.maxHp, `${id}: no damage (${lastToast(A)})`);
      assert(hasStatus(m), `${id}: no ${label} on the monster`);
      assert((p.skillReady[id] ?? 0) > 0, `${id}: no cooldown`);
      notes.push(`${id} −${Math.round(m.maxHp - m.hp)}`);
    }
    fresh(30, pathTo('guardian'), 'guardian');
    p.skills = { bastion: 1 };
    p.skillBar = ['bastion', null, null, null];
    p.skillReady = {};
    p.gcdUntil = -1e9;
    p.status = [];
    p.stamina = p.eff.maxStamina = 100;
    game.handleMessage(A.s, { t: 'skill', slot: 0, x: p.x + 1, y: p.y });
    assert(p.status.some((x) => x.id === 'guard'), `bastion: no guard (${lastToast(A)})`);
    return notes.join(', ');
  });

  check(`${tag} cast: a skill outside the class line is refused`, () => {
    fresh(10, ['warrior'], 'warrior');
    p.skills = { second_wind: 1, evasive_roll: 1 };
    p.skillBar = ['evasive_roll', null, null, null]; // stale bar entry
    p.skillReady = {};
    p.gcdUntil = -1e9;
    p.stamina = p.eff.maxStamina;
    const x = p.x;
    const y = p.y;
    game.handleMessage(A.s, { t: 'skill', slot: 0, x: x + 3, y });
    assert(p.x === x && p.y === y, 'a skill outside the line was cast');
  });

  check(`${tag} bound items: refused by the market, the shop and trade offers`, () => {
    const item = skillScrollItem('earthshatter');
    const def = ITEMS[item];
    const was = def.bound;
    def.bound = true;
    try {
      fresh(10, ['warrior'], 'warrior');
      give(p, [[item, 2], ['coin', 10]]);
      game.handleMessage(A.s, { t: 'marketPost', give: { item, qty: 1 }, want: { item: 'coin', qty: 5 } });
      assert(/khóa theo nhân vật/.test(lastToast(A)) && countItem(p.inv, item) === 2, `market: ${lastToast(A)}`);
      game.handleMessage(A.s, { t: 'marketPost', give: { item: 'coin', qty: 5 }, want: { item, qty: 1 } });
      assert(/khóa theo nhân vật/.test(lastToast(A)), `market want: ${lastToast(A)}`);
      game.handleMessage(A.s, { t: 'shopSell', item, qty: 1 });
      assert(countItem(p.inv, item) === 2 && countItem(p.inv, 'coin') === 10, 'shop bought a bound item');
      const B = connect('bob');
      B.p = B.s.player!;
      game.handleMessage(A.s, { t: 'tradeInvite', name: 'bob' });
      const inv = B.msgs.find((m) => m.t === 'tradeInvite');
      assert(inv && inv.t === 'tradeInvite', 'no invite');
      game.handleMessage(B.s, { t: 'tradeAccept', id: inv.id });
      assert(game.trades.trading('alice'), 'trade did not open');
      game.handleMessage(A.s, { t: 'tradeOffer', items: [{ item, qty: 1 }] });
      assert(/khóa theo nhân vật/.test(lastToast(A)), `trade: ${lastToast(A)}`);
      game.handleMessage(A.s, { t: 'tradeCancel' });
    } finally {
      def.bound = was;
    }
  });

  check(`${tag} no server errors`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.join('\n'));
  });
}

function rollTests(): void {
  check('roll: normal drops ≈ 0.8 % scrolls of tier F / E, ≈ 4 % one fragment', () => {
    const rand = mulberry32(12345);
    const N = 200000;
    let scrolls = 0;
    let frags = 0;
    for (let i = 0; i < N; i++) {
      const r = rollScrollDrop(SCROLL_DROPS.normal, [], rand);
      if (r.scroll) {
        scrolls++;
        const t = SKILLS[skillOfScroll(r.scroll)!].tier;
        assert(t === 'F' || t === 'E', `tier ${t}`);
      }
      if (r.fragments) {
        frags++;
        assert(r.fragments === 1, `fragments ${r.fragments}`);
      }
    }
    assert(Math.abs(scrolls / N - 0.008) < 0.0015, `scroll rate ${scrolls / N}`);
    assert(Math.abs(frags / N - 0.04) < 0.003, `fragment rate ${frags / N}`);
    return `${((scrolls / N) * 100).toFixed(2)} % / ${((frags / N) * 100).toFixed(2)} %`;
  });
  check('roll: every rule drops only enabled, non-hidden skills within its tiers (or lower when a tier is empty)', () => {
    const rand = mulberry32(777);
    for (const [src, rule] of Object.entries(SCROLL_DROPS)) {
      for (let i = 0; i < 3000; i++) {
        const r = rollScrollDrop(rule, pathTo('ranger'), rand, src === 'dungeon_boss' ? 0.2 : 0);
        if (!r.scroll) continue;
        const id = skillOfScroll(r.scroll)!;
        const d = SKILLS[id];
        assert(d.enabled !== false && !d.hidden, `${src}: ${id} disabled / hidden`);
        assert(rule.tiers[d.tier] !== undefined, `${src}: tier ${d.tier} not in ${JSON.stringify(rule.tiers)}`);
        const [a, b] = rule.fragments;
        assert(r.fragments === 0 || (r.fragments >= a && r.fragments <= b), `${src}: fragments ${r.fragments}`);
      }
    }
  });
  check('roll: pickScrollSkill leans to the own class (≈ 60 % + share), falls back to a lower tier with skills', () => {
    const rand = mulberry32(99);
    let own = 0;
    const path = pathTo('war_destroyer');
    const N = 20000;
    for (let i = 0; i < N; i++) if (pickScrollSkill('A', path, rand) === 'earthshatter') own++;
    const rate = own / N;
    const want = PREFER_OWN_CLASS + (1 - PREFER_OWN_CLASS) / droppableSkills('A', path).length;
    assert(Math.abs(rate - want) < 0.015, `own-class rate ${rate}, want ${want}`);
    const s = pickScrollSkill('SSS', [], rand);
    assert(s && SKILLS[s].tier === 'SS', `SSS fallback ${s}`);
    // Nothing of that tier on the path yet: classes still ahead of it.
    const ahead = reachable(['warrior']);
    let near = 0;
    for (let i = 0; i < N; i++) if (ahead.has(SKILLS[pickScrollSkill('B', ['warrior'], rand)!].tree)) near++;
    assert(near / N > PREFER_OWN_CLASS, `ahead ${near / N}`);
    return `own class ${(rate * 100).toFixed(1)} %`;
  });
}

const args = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const SEEDS = args.length ? args : [42, 7];
const realRandom = Math.random;
const t0 = performance.now();
out(`test-scrolls: seeds ${SEEDS.join(', ')}`);
try {
  rollTests();
  for (const seed of SEEDS) {
    out(`\n---- seed ${seed}`);
    Math.random = mulberry32((seed ^ 0x5c0115) >>> 0);
    try {
      testSeed(seed);
    } catch (err) {
      check(`[seed ${seed}] ran to the end`, () => {
        throw err;
      });
    }
  }
} finally {
  Math.random = realRandom;
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
}
out(`\n${passed} passed, ${failed} failed (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
if (failed) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
process.exit(failed ? 1 : 0);
