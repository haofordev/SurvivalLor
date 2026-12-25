/**
 * Equipment and blacksmithing (2026-12-21; shared/equipment.ts, smithing.ts, eqslot.ts; server/src/smithing.ts, durability.ts,
 * weaponTraits.ts). No network, no ports: the real server modules run headless inside a Game with fake sockets.
 *
 *   npx tsx scripts/test-equipment.ts           (from server/; or: npm run test-equipment -w server)
 *   VERBOSE=1 npx tsx scripts/test-equipment.ts
 */
import { attacker } from './action-lib';
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  CRAFT_ENTRIES,
  CRAFT_RARITY_WEIGHTS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  EQ_BASES,
  EQ_BASE_IDS,
  EQ_TIERS,
  EQ_TIER_IDS,
  INV_MAX,
  INV_SIZE,
  ITEMS,
  NPC_SMITH_MAX_TIER,
  PLAN_MIN_TIER,
  QUALITIES,
  QUALITY_IDS,
  RECIPES,
  REFINE_RECIPES,
  SMITH_MAX,
  SMITH_RECIPES,
  addItem,
  applyRoll,
  isUpgradeable,
  applyTrade,
  bagSlots,
  canAfford,
  computePower,
  copyEqState,
  countItem,
  emptyInventory,
  eqId,
  eqMaxDur,
  eqOf,
  eqSetBonus,
  eqStats,
  gearStats,
  isPlainSlot,
  itemLevelReq,
  mergeOffer,
  npcRepairCoins,
  planItem,
  qualityOdds,
  repairMats,
  rollQuality,
  setSlotDur,
  slotBroken,
  slotDur,
  slotMaxDur,
  smithBlock,
  smithCraftXp,
  smithNext,
  smithRecipe,
  smithRepairXp,
  usableSlot,
  weaponStats,
  type Cost,
  type EqTier,
  type ItemId,
  type MonsterKind,
  type S2C,
  type Slot,
  houseRoom,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';
import { standAt } from './roomlib';
import type { Building } from '../src/world';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-equip-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PERMADEATH = '0';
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
const { playerFromSave, playerToSave, publicState, refreshEffects, refreshPower } = await import('../src/players');
const { ALL_PLANS, NPC_SMITH_LEVEL, sanitizeSmith, updateSmithing } = await import('../src/smithing');
const { damagePlayer, monsterHitsPlayer, setCritRandom } = await import('../src/combat');
const { noteHeld, setTraitRandom, sunderOf, traitState } = await import('../src/weaponTraits');
const { levelEquipment, rollEquipment } = await import('../src/worldLevel');
const { classStarter } = await import('../src/classes');
const { sanitizeSlots } = await import('../src/util');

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
    const msg = err instanceof CheckError ? err.message : (err as Error).stack ?? String(err);
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}
const json = (v: unknown) => JSON.stringify(v);

// ---------------------------------------------------------------- tables

check('data: 18 bases × 10 tiers exist as items, stats grow with every tier, all materials exist', () => {
  for (const b of EQ_BASE_IDS) {
    for (const t of EQ_TIER_IDS) {
      const id = eqId(b, t);
      const d = ITEMS[id];
      assert(d && d.maxStack === 1 && itemLevelReq(id) === (b === 'bag' ? 1 : EQ_TIERS[t].level), id);
      assert(!!d.gear !== !!EQ_BASES[b].weapon, `${id}: weapon xor worn`);
      if (t > 1 && b === 'bag') assert(bagSlots(t) > bagSlots((t - 1) as EqTier), `${id}: no more slots than the tier below`);
      else if (t > 1) {
        const a = eqStats(b, (t - 1) as EqTier);
        const c = eqStats(b, t);
        const s = (x: typeof a) => x.damage + x.atk + x.def + x.hp;
        assert(s(c) > s(a), `${id}: not stronger than the tier below`);
      }
    }
  }
  for (const r of [...SMITH_RECIPES, ...REFINE_RECIPES]) for (const it of Object.keys(r.cost)) assert(ITEMS[it as ItemId], `${r.id}: ${it}`);
  assert(!RECIPES.some((r) => eqOf(r.out)), 'equipment in RECIPES');
  return `${SMITH_RECIPES.length} recipes`;
});

check('recipes: every requirement has its own reason; none missing = no reasons; the plan only from tier 3', () => {
  for (const r of SMITH_RECIPES) {
    const none = smithBlock(r, { smith: 0, plans: new Set(), level: () => 0, count: () => 0 }, (i) => i);
    assert(none.filter((b) => b.kind === 'material').length === Object.keys(r.cost).length, `${r.id}: materials`);
    assert(none.some((b) => b.kind === 'smith') && none.some((b) => b.kind === 'station') && none.some((b) => b.kind === 'plan') === r.tier >= PLAN_MIN_TIER, `${r.id}: ${json(none)}`);
    assert(none.every((b) => b.text.length > 0), r.id);
    assert(!smithBlock(r, { smith: r.smith, plans: new Set(r.plan ? [r.plan] : []), level: (st) => (st === r.station ? r.lv : 0), count: () => 1e6 }, (i) => i).length, `${r.id} still blocked`);
  }
});

check('stats: tier × rarity × quality × upgrade once each; broken, too-high or shield + two-hander give nothing; set bonus', () => {
  const armor: Slot = { item: 'eq_armor_t4', qty: 1, q: 4, lvl: 3, rar: 2, aff: [{ id: 'str', v: 5 }] };
  const st = gearStats({ armor }, { level: 20 });
  assert(st.def === Math.round(eqStats('armor', 4).def * 1.25 * QUALITIES[4].mult * 1.6), `def ${st.def}`);
  const none = json({ atk: 0, def: 0, hp: 0, set: null });
  assert(json(gearStats({ armor }, { level: 19 })) === none, 'level 19');
  assert(json(gearStats({ armor: { ...armor, dur: 0 } }, { level: 20 })) === none, 'broken armor');
  const power = (s: Slot, level: number) => computePower({ line: [], level, alloc: {}, equip: { armor: s }, held: null, gearAtk: 0, gearDef: 0 }).attrs.str;
  assert(power(armor, 20) - power({ ...armor, dur: 0 }, 20) === 5 && power(armor, 19) === power({ ...armor, dur: 0 }, 19), 'affixes of a broken / too-high piece');
  const shield = { offhand: { item: 'eq_shield_t1' as ItemId, qty: 1 } };
  assert(gearStats(shield, { level: 1, held: { item: 'eq_sword_t1', qty: 1 } }).def === 6 && gearStats(shield, { level: 1, held: { item: 'eq_bow_t1', qty: 1 } }).def === 0, 'shield');
  assert(gearStats(shield, { level: 1, held: { item: 'eq_bow_t1', qty: 1, dur: 0 } }).def === 6, 'a broken bow switches the shield off');
  // Rework phase 4: the set is head + armor + hands + feet (4 parts); three of them are no set.
  const three = { armor: { item: 'eq_armor_t1' as ItemId, qty: 1 }, hands: { item: 'eq_hands_t1' as ItemId, qty: 1 }, feet: { item: 'eq_feet_t1' as ItemId, qty: 1 } };
  assert(gearStats(three, { level: 1 }).set === null && gearStats(three, { level: 1 }).def === 15, `three parts ${json(gearStats(three, { level: 1 }))}`);
  const set = { ...three, head: { item: 'eq_head_t1' as ItemId, qty: 1 } };
  assert(gearStats(set, { level: 1 }).set === 1 && gearStats(set, { level: 1 }).def === 20 + eqSetBonus(1).def && gearStats({ ...set, feet: { ...set.feet, dur: 0 } }, { level: 1 }).set === null, `set ${json(gearStats(set, { level: 1 }))}`);
  assert(gearStats({ ...set, head: { item: 'eq_head_t2' as ItemId, qty: 1 } }, { level: 5 }).set === null, 'mixed tiers');
});

check('quality odds: always sum to 1, shift up with the smith level and the artisan bonus; a big sample matches; no guaranteed masterpiece', () => {
  const mean = (o: number[]) => o.reduce((n, v, i) => n + v * i, 0);
  let prev = -1;
  for (let l = 1; l <= SMITH_MAX; l++) {
    const o = qualityOdds(l, 1);
    assert(Math.abs(o.reduce((a, b) => a + b, 0) - 1) < 1e-9 && o.every((v) => v >= 0 && v < 1), `level ${l}: ${o}`);
    assert(mean(o) >= prev, `level ${l} goes down`);
    prev = mean(o);
  }
  assert(mean(qualityOdds(30, 30, 0.1)) > mean(qualityOdds(30, 30)), 'bonus');
  const rand = mulberry32(5);
  const N = 100_000;
  const got = [0, 0, 0, 0, 0];
  for (let i = 0; i < N; i++) got[rollQuality(20, 10, 0, rand)]++;
  qualityOdds(20, 10).forEach((w, i) => assert(Math.abs(got[i] / N - w) < 0.006, `q${i}: ${got[i] / N} want ${w}`));
  assert(qualityOdds(SMITH_MAX, 1, 0.2)[4] <= 0.1, 'masterpiece too common');
  return `q4 at the recipe's level ${(qualityOdds(10, 10)[4] * 100).toFixed(1)} %, far above ${(qualityOdds(100, 10)[4] * 100).toFixed(1)} %`;
});

check('slots: sanitize keeps q / dur on equipment only, clamps them, drops defaults; an unknown item id becomes an empty slot', () => {
  const s = sanitizeSlots([
    { item: 'eq_sword_t3', qty: 1, q: 3, dur: 50 },
    { item: 'eq_sword_t1', qty: 1, q: 1, dur: 9999 },
    { item: 'eq_sword_t1', qty: 1, q: 9, dur: -5 },
    { item: 'wood', qty: 5, q: 4, dur: 1 },
    { item: 'stone_axe', qty: 1, q: 4, dur: 12 },
    { item: 'eq_armor_t5', qty: 1, lvl: 5, rar: 4, aff: [{ id: 'vit', v: 7 }, { id: 'def', v: 9 }, { id: 'str', v: 6 }] },
    { item: 'guardian_sword', qty: 1, lvl: 2 },
    { item: 'eq_ring_t1', qty: 1, q: 2, dur: 3 },
  ], 8);
  assert(json(s[0]) === json({ item: 'eq_sword_t3', qty: 1, q: 3, dur: 50 }), json(s[0]));
  assert(isPlainSlot(s[1]!) && s[1]!.dur === undefined, json(s[1]));
  assert(s[2]!.q === undefined && s[2]!.dur === 0 && slotBroken(s[2]), json(s[2]));
  assert(json(s[3]) === json({ item: 'wood', qty: 5 }), json(s[3]));
  assert(s[4]!.q === undefined && s[4]!.dur === 12, json(s[4]));
  assert(s[5]!.item === 'eq_armor_t5' && s[5]!.lvl === 5 && s[5]!.rar === 4 && s[5]!.aff?.length === 3, json(s[5]));
  assert(s[6] === null, json(s[6]));
  assert(s[7]!.dur === undefined && slotMaxDur(s[7]) === 0 && !slotBroken(s[7]), json(s[7]));
});

check('trade: quality and durability name the exact copy; the piece arrives unchanged; no copy appears or is lost', () => {
  const good: Slot = { item: 'eq_sword_t1', qty: 1, q: 3, dur: 40 };
  const plain: Slot = { item: 'eq_sword_t1', qty: 1 };
  assert(mergeOffer([good, plain]).length === 2, 'merged two variants');
  const a = emptyInventory(INV_SIZE);
  a[0] = { ...good };
  a[1] = { ...plain };
  const r = applyTrade(a, [good], emptyInventory(INV_SIZE), []);
  assert(r.ok && !r.a[0] && json(r.a[1]) === json(plain) && json(r.b[0]) === json(good), json(r));
  assert(!applyTrade(a, [{ ...good, dur: 41 }], emptyInventory(INV_SIZE), []).ok, 'a copy that does not exist was traded');
});

// ---------------------------------------------------------------- a headless world

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
const account = (username: string, isAdmin = false): Account => ({ username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() });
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
const connect = (name: string, isAdmin = false): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, account(name, isAdmin));
  return { s, p: s.player as Player, msgs };
};
let A = connect('alice');
const B = connect('bob');
const ADM = connect('admin', true);
game.openWorld('test-equipment');
for (const c of [A, B, ADM]) {
  c.p = c.s.player!;
  // Past the look picker: a character still choosing is in protected time (shared/protection.ts).
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 3;
setCritRandom(() => 1);
setTraitRandom(() => 1);
const toasts = (c: Client, from: number) => c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
const send = (c: Client, m: Record<string, unknown>) => game.handleMessage(c.s, m);

const home = game.houses.houseOf(A.p.key)!;
assert(home, 'alice has no home');
const at = { x: home.x + 0.5, y: home.y + 2.5 };
const stand = (c: Client) => {
  c.p.dungeon = undefined;
  c.p.x = at.x;
  c.p.y = at.y;
};
let station: Building | null = null;
/** Puts one station of `type` next to the spot (removing the last one). */
const setStation = (type: Building['type'] | null, owner = A.p.name, lvl = 1): Building | null => {
  if (station) world.removeBuilding(station);
  station = null;
  if (type) station = world.addBuilding(type, Math.floor(at.x) + 1, Math.floor(at.y) + 1, owner, { lvl });
  return station;
};
const reset = (level = 100, smith = 100) => {
  stand(A);
  const p = A.p;
  p.dead = false;
  p.level = level;
  p.xp = 0;
  p.ms = 100; // milestone rewards already paid
  p.cls = null;
  p.talents = {};
  p.smith = { level: smith, xp: 0 };
  p.plans = new Set(ALL_PLANS);
  p.smithJob = undefined;
  p.owed = [];
  p.inv = emptyInventory(INV_SIZE);
  p.equip = {};
  p.sel = 0;
  p.status = [];
  resetAction(p);
  refreshEffects(p);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
  game.monsters.clear();
};
const give = (p: Player, cost: Cost, times = 1) => {
  for (const [it, q] of Object.entries(cost) as [ItemId, number][]) addItem(p.inv, it, q * times);
};
/** Runs only the smithing clock. */
const smithFor = (sec: number) => {
  for (let t = 0; t < sec - 1e-9; t += 0.25) updateSmithing(game, 0.25);
};
const stock = (p: Player) => {
  const n: Record<string, number> = {};
  for (const s of [...p.inv, ...p.owed, ...(p.smithJob?.taken ?? [])]) if (s) n[s.item] = (n[s.item] ?? 0) + s.qty;
  return json(Object.fromEntries(Object.entries(n).sort()));
};
const stockHas = (list: (Slot | null)[], item: ItemId) => list.some((x) => x?.item === item);
const sword1 = smithRecipe('sm_sword_t1')!;
const costOf = (id: string) => smithRecipe(id)!.cost as Cost;

check('smithCraft: takes the materials at once, gives one piece after the time, smith XP only (never character XP)', () => {
  reset(10, 1);
  setStation('workbench');
  give(A.p, sword1.cost as Cost);
  const xp = [A.p.level, A.p.xp];
  const mark = A.msgs.length;
  send(A, { t: 'smithCraft', recipe: sword1.id });
  assert(A.p.smithJob && A.p.inv.every((s) => !s), `job ${json(A.p.smithJob)}, bag ${json(A.p.inv.filter(Boolean))}`);
  const v = game.selfStateFor(A.p).smithJob;
  assert(v && v.recipe === sword1.id && v.sec === sword1.sec && v.left === sword1.sec, json(v));
  smithFor(sword1.sec - 0.5);
  assert(!countItem(A.p.inv, 'eq_sword_t1'), 'too early');
  smithFor(1);
  assert(countItem(A.p.inv, 'eq_sword_t1') === 1 && !A.p.smithJob, 'no piece');
  const done = A.msgs.slice(mark).filter((m) => m.t === 'smithDone');
  assert(done.length === 1 && done[0].t === 'smithDone' && done[0].slot.item === 'eq_sword_t1' && done[0].xp === smithCraftXp(1, 1), json(done));
  assert(A.p.smith.xp + (A.p.smith.level > 1 ? smithNext(1) : 0) === smithCraftXp(1, 1), `smith ${json(A.p.smith)}`);
  assert(A.p.level === xp[0] && A.p.xp === xp[1], 'character XP changed');
  smithFor(20);
  assert(countItem(A.p.inv, 'eq_sword_t1') === 1, 'a second piece');
});

check('smithCraft refusals: every reason in the toast, nothing taken (level, plan, station, materials, qty, unknown recipe, someone else\'s station)', () => {
  reset(100, 1);
  setStation(null);
  A.p.plans = new Set();
  let mark = A.msgs.length;
  send(A, { t: 'smithCraft', recipe: 'sm_sword_t5' });
  const t = toasts(A, mark).join();
  assert(/thợ rèn 40/.test(t) && /bản vẽ/.test(t) && /Lò rèn cấp 5/.test(t) && /Thiếu/.test(t) && !A.p.smithJob, t);
  reset(100, 100);
  for (const [type, owner, lvl] of [[null, '', 1], ['workbench', A.p.name, 3], ['forge', A.p.name, 4], ['tailor_shop', A.p.name, 10], ['forge', B.p.name, 10]] as [Building['type'] | null, string, number][]) {
    setStation(type, owner, lvl);
    give(A.p, costOf('sm_sword_t5'));
    const before = stock(A.p);
    send(A, { t: 'smithCraft', recipe: 'sm_sword_t5' });
    assert(!A.p.smithJob && stock(A.p) === before, `${type} ${lvl} of ${owner || 'nobody'} worked`);
  }
  setStation('forge', A.p.name, 10);
  for (const m of [{ recipe: 'sm_sword_t5', qty: 2 }, { recipe: 'rf_iron', qty: 0 }, { recipe: 'rf_iron', qty: 31 }, { recipe: 'rf_iron', qty: 1.5 }, { recipe: 'nope' }, { recipe: 7 }, { recipe: '__proto__' }]) {
    send(A, { t: 'smithCraft', ...m });
    assert(!A.p.smithJob, `accepted ${json(m)}`);
  }
  mark = A.msgs.length;
  send(A, { t: 'smithCraft', recipe: 'sm_sword_t5' });
  assert(A.p.smithJob, `a better station does not work: ${toasts(A, mark)}`);
  send(A, { t: 'smithCancel' });
});

check('one job, one result: double start, double cancel, cancel + finish, death, walking away, station gone: materials exactly once', () => {
  const start = () => {
    reset(100, 100);
    setStation('workbench');
    give(A.p, sword1.cost as Cost, 3);
    const before = stock(A.p);
    send(A, { t: 'smithCraft', recipe: sword1.id });
    assert(A.p.smithJob, 'not started');
    return before;
  };
  let before = start();
  send(A, { t: 'smithCraft', recipe: sword1.id });
  send(A, { t: 'smithCraft', recipe: 'sm_ring_t1' });
  assert(stock(A.p) === before, 'a second job took materials');
  send(A, { t: 'smithCancel' });
  send(A, { t: 'smithCancel' });
  assert(stock(A.p) === before && !A.p.smithJob, `cancel twice: ${stock(A.p)} want ${before}`);
  smithFor(30);
  assert(stock(A.p) === before, 'a cancelled job paid');
  for (const [name, act] of [
    ['walk', () => { A.p.x += 1.3; }],
    ['station gone', () => { setStation(null); }],
    ['death', () => { damagePlayer(game, A.p, 1e9, { by: 'test' }); }],
  ] as [string, () => void][]) {
    before = start();
    act();
    smithFor(30);
    assert(stock(A.p) === before && !A.p.smithJob, `${name}: ${stock(A.p)} want ${before}`);
  }
  start();
  smithFor(30);
  send(A, { t: 'smithCancel' });
  assert(countItem(A.p.inv, 'eq_sword_t1') === 1, 'cancel after the end');
  for (const [it, q] of Object.entries(sword1.cost)) assert(countItem(A.p.inv, it as ItemId) === q * 2, `${it} after one craft`);
});

check('disconnect, a second tab, a crash save and closing the world give the materials back once', () => {
  const start = () => {
    reset(100, 100);
    setStation('workbench');
    give(A.p, sword1.cost as Cost, 2);
    const before = stock(A.p);
    send(A, { t: 'smithCraft', recipe: sword1.id });
    assert(A.p.smithJob, 'not started');
    return before;
  };
  // What the autosave writes while a job runs: loading it (server restart) has everything, and no job.
  let before = start();
  const raw = JSON.parse(json(playerToSave(A.p)));
  const back = playerFromSave('alice', raw, world);
  assert(stock(back) === before && !back.smithJob && !back.owed.length, `restart: ${stock(back)} want ${before}`);
  assert(stock(playerFromSave('alice', JSON.parse(json(playerToSave(back))), world)) === before, 'second restart');
  // Disconnect.
  game.disconnect(A.s);
  assert(stock(A.p) === before && !A.p.smithJob, `disconnect: ${stock(A.p)}`);
  A = connect('alice');
  assert(stock(A.p) === before, `reconnect: ${stock(A.p)}`);
  // A second tab replaces the first one while a job runs.
  before = start();
  A = connect('alice');
  assert(stock(A.p) === before && !A.p.smithJob, `second tab: ${stock(A.p)}`);
  // Closing the world.
  before = start();
  void game.closeWorld('test');
  assert(stock(A.p) === before && !A.p.smithJob, `close: ${stock(A.p)}`);
  game.openWorld('test');
  A.p = A.s.player!;
  smithFor(30);
  assert(stock(A.p) === before, 'something came later');
});

check('bag full at the end: the piece waits (saved too) and arrives when there is room; refunds the same', () => {
  reset(100, 100);
  setStation('workbench');
  give(A.p, sword1.cost as Cost);
  send(A, { t: 'smithCraft', recipe: sword1.id });
  assert(A.p.smithJob, 'not started');
  for (let i = 0; i < INV_SIZE; i++) A.p.inv[i] = { item: 'stone_axe', qty: 1 };
  smithFor(sword1.sec + 1);
  assert(A.p.owed.length === 1 && A.p.owed[0].item === 'eq_sword_t1' && game.selfStateFor(A.p).owed?.length === 1, `owed ${json(A.p.owed)}`);
  const back = playerFromSave('alice', JSON.parse(json(playerToSave(A.p))), world);
  assert(json(back.owed) === json(A.p.owed), `saved ${json(back.owed)}`);
  smithFor(3);
  assert(A.p.owed.length === 1, 'lost while waiting');
  A.p.inv[5] = null;
  smithFor(1.5);
  assert(!A.p.owed.length && (A.p.inv[5] as Slot | null)?.item === 'eq_sword_t1', `delivered ${json(A.p.inv[5])}`);
});

check('refining: qty × output, materials and time (capped), XP; 30 at most', () => {
  reset(100, 30);
  setStation('forge', A.p.name, 2);
  const r = REFINE_RECIPES.find((x) => x.id === 'rf_iron')!;
  give(A.p, r.cost as Cost, 30);
  send(A, { t: 'smithCraft', recipe: 'rf_iron', qty: 30 });
  assert(A.p.smithJob?.sec === 60 && A.p.smithJob.qty === 30, json(A.p.smithJob));
  smithFor(61);
  assert(countItem(A.p.inv, 'iron_ingot') === 30 && !countItem(A.p.inv, 'iron_ore') && !countItem(A.p.inv, 'charcoal'), stock(A.p));
  assert(A.p.smith.level > 30 || A.p.smith.xp > 0, 'no smith XP');
});

check('smith level: XP carries over levels, stops at the cap; saves clean broken values', () => {
  assert(json(sanitizeSmith({ level: 9999, xp: 5 })) === json({ level: SMITH_MAX, xp: 0 }) && json(sanitizeSmith(null)) === json({ level: 1, xp: 0 }), 'sanitize');
  assert(sanitizeSmith({ level: 3, xp: 1e9 }).xp === smithNext(3) - 1 && sanitizeSmith({ level: 2.5, xp: -4 }).xp === 0, 'xp clamp');
  let total = 0;
  for (let l = 1; l < SMITH_MAX; l++) {
    assert(smithNext(l) > 0 && (l === 1 || smithNext(l) >= smithNext(l - 1)), `next ${l}`);
    total += smithNext(l);
  }
  return `${total} XP to ${SMITH_MAX}`;
});

check('admin: setSmith, givePlan (one, all, nonsense)', () => {
  reset(10, 1);
  A.p.plans = new Set();
  send(ADM, { t: 'admin', cmd: 'setSmith', name: 'alice', level: 42 });
  send(ADM, { t: 'admin', cmd: 'setSmith', name: 'alice', level: 101 });
  assert(A.p.smith.level === 42, `smith ${A.p.smith.level}`);
  send(ADM, { t: 'admin', cmd: 'givePlan', name: 'alice', plan: 'armor_t5' });
  send(ADM, { t: 'admin', cmd: 'givePlan', name: 'alice', plan: 'armor_t2' });
  assert(A.p.plans.size === 1 && game.selfStateFor(A.p).plans.join() === 'armor_t5', json([...A.p.plans]));
  send(ADM, { t: 'admin', cmd: 'givePlan', name: 'alice', plan: 'all' });
  assert(A.p.plans.size === ALL_PLANS.length, `${A.p.plans.size} plans`);
  send(A, { t: 'admin', cmd: 'setSmith', name: 'alice', level: 99 });
  assert(A.p.smith.level === 42, 'a player used an admin command');
});

check('plans: using one learns it and uses it up; a known one is kept', () => {
  reset(10, 1);
  A.p.plans = new Set();
  const item = planItem('blade', 3);
  addItem(A.p.inv, item, 2);
  send(A, { t: 'use', slot: 0 });
  assert(A.p.plans.has('blade_t3') && countItem(A.p.inv, item) === 1, `${json([...A.p.plans])} ${countItem(A.p.inv, item)}`);
  send(A, { t: 'use', slot: 0 });
  assert(countItem(A.p.inv, item) === 1, 'a known plan was used up');
});

// ---------------------------------------------------------------- wearing, durability, repair

check('level requirement: refused for wearing; a too-high weapon hits like bare hands', () => {
  reset(19, 1);
  A.p.inv[0] = { item: 'eq_armor_t4', qty: 1 };
  const mark = A.msgs.length;
  send(A, { t: 'equip', slot: 0 });
  assert(!A.p.equip.armor && A.p.inv[0] && toasts(A, mark).some((t) => /cấp 20/.test(t)), toasts(A, mark).join());
  A.p.inv[1] = { item: 'eq_sword_t4', qty: 1, aff: [{ id: 'str', v: 9 }], rar: 1 };
  A.p.sel = 1;
  refreshPower(A.p);
  assert(!usableSlot(A.p.inv[1], 19) && usableSlot(A.p.inv[1], 20), 'usableSlot');
  const m = monAt('brute', 1.1);
  const bare = (A.p.sel = 5, refreshPower(A.p), hit(m));
  A.p.sel = 1;
  refreshPower(A.p);
  assert(hit(m) === bare, 'a level-20 weapon worked at level 19');
  A.p.level = 20;
  refreshEffects(A.p);
  assert(hit(m) > bare * 2, 'does not work at level 20');
});

check('equip / unequip keep quality, durability, rarity, affixes and level', () => {
  reset();
  const piece: Slot = { item: 'eq_shield_t3', qty: 1, lvl: 2, rar: 2, aff: [{ id: 'vit', v: 3 }, { id: 'def', v: 4 }], q: 3, dur: 77 };
  A.p.inv[0] = structuredClone(piece);
  send(A, { t: 'equip', slot: 0 });
  assert(A.p.equip.offhand && !A.p.inv[0], 'not worn');
  send(A, { t: 'unequip', part: 'offhand' });
  const s = A.p.inv.find(Boolean)!;
  const norm = (x: Slot) => json(Object.entries(x).sort());
  assert(norm(s) === norm(piece), `${json(s)} want ${json(piece)}`);
  // Home storage and back.
  const store = home as Building;
  const homeChest = [...world.buildings.values()].find((b) => b.type === 'home_chest' && b.room === houseRoom(home.id, 0))!;
  game.rooms.put(A.p, houseRoom(home.id, 0), { x: homeChest.x + 0.5, y: homeChest.y + 1.5 });
  send(A, { t: 'chestOpen', id: homeChest.id });
  send(A, { t: 'chestPut', id: homeChest.id, invSlot: A.p.inv.indexOf(s) });
  const i = (store.slots ?? []).findIndex((x) => x?.item === piece.item);
  assert(i >= 0 && norm(store.slots![i]!) === norm(piece) && !A.p.inv.some(Boolean), `stored ${json(store.slots)}`);
  send(A, { t: 'chestTake', id: homeChest.id, chestSlot: i });
  assert(norm(A.p.inv.find(Boolean)!) === norm(piece) && !store.slots![i], 'taken back');
  send(A, { t: 'chestClose' });
});

/** One accepted hit; returns the damage dealt. */
function hit(m: Monster, charge?: number, combo = false): number {
  return attacker(act).attack(game, A.s, A.p, m, { charge, combo });
}
/** A strong monster `dx`, `dy` tiles from A. */
function monAt(kind: MonsterKind, dx: number, dy = 0): Monster {
  const m = game.mobs.add(kind, A.p.x + dx, A.p.y + dy);
  m.x = A.p.x + dx;
  m.y = A.p.y + dy;
  m.hp = m.maxHp = 1e7;
  m.a = Math.atan2(-dy, -dx); // looks at A
  m.armor = 0;
  return m;
}
const holdItem = (slot: Slot) => {
  A.p.inv[0] = slot;
  A.p.sel = 0;
  refreshPower(A.p);
  noteHeld(A.p);
};
const land = () => {
  world.simTime += 2;
  game.projectiles.update();
};

check('durability: −1 per attack that lands (not per monster), 0 = bare hands and no affixes, never destroyed; one toast', () => {
  reset();
  const sp: Slot = { item: 'eq_spear_t1', qty: 1, dur: 3 };
  holdItem(sp);
  const m = monAt('brute', 1.2);
  const m2 = monAt('brute', 2.2);
  const dmg = hit(m);
  assert(m2.hp < 1e7, 'the thrust missed the second monster');
  assert(A.p.inv[0]!.dur === 2, `dur ${A.p.inv[0]!.dur}`);
  hit(m);
  m.x = A.p.x + 1.2; // back from the knockback
  const mark = A.msgs.length;
  hit(m);
  m.x = A.p.x + 1.2;
  assert(slotBroken(A.p.inv[0]) && toasts(A, mark).filter((t) => /hỏng/.test(t)).length === 1, `${json(A.p.inv[0])} ${toasts(A, mark)}`);
  const weak = hit(m);
  assert(weak > 0 && weak < dmg && A.p.inv[0]?.item === 'eq_spear_t1' && slotDur(A.p.inv[0]) === 0, `broken hit ${weak} of ${dmg}`);
  assert(hit(monAt('wolf', 40)) === 0, 'far');
  holdItem({ item: 'eq_spear_t1', qty: 1, dur: 3 });
  game.monsters.clear();
  hit(monAt('wolf', 40));
  assert(slotDur(A.p.inv[0]) === 3, 'a miss wore the weapon');
});

check('durability: a monster hit wears every worn defensive piece, not jewels or clothes; an arrow wears the bow when it lands', () => {
  reset();
  A.p.equip = Object.fromEntries((['shield', 'head', 'armor', 'hands', 'feet', 'ring', 'amulet'] as const).map((b) => [EQ_BASES[b].part!, { item: eqId(b, 2), qty: 1 }]));
  refreshPower(A.p);
  const m = monAt('wolf', 0.8);
  monsterHitsPlayer(game, m, A.p, 5);
  for (const part of ['offhand', 'head', 'armor', 'hands', 'feet'] as const) assert(slotDur(A.p.equip[part]) === slotMaxDur(A.p.equip[part]) - 1, `${part} ${json(A.p.equip[part])}`);
  assert(A.p.equip.ring!.dur === undefined && A.p.equip.amulet!.dur === undefined, 'jewels wear');
  for (const s of Object.values(A.p.equip)) if (slotMaxDur(s) > 0) s!.dur = 1;
  monsterHitsPlayer(game, m, A.p, 5);
  assert(A.p.gear.def === eqStats('amulet', 2).def && A.p.equip.armor, `def after breaking ${A.p.gear.def}`);
  A.p.hp = A.p.eff.maxHp;
  holdItem({ item: 'eq_bow_t1', qty: 1 });
  addItem(A.p.inv, 'arrow', 5);
  const far = monAt('brute', 5);
  hit(far);
  assert(slotDur(A.p.inv[0]) === slotMaxDur(A.p.inv[0]) - 1 && countItem(A.p.inv, 'arrow') === 4, `bow ${json(A.p.inv[0])}`);
});

check('repair: own station, smith level and materials; keeps everything else; XP only for restored points; full = refused and free', () => {
  reset(100, 1);
  setStation('forge', A.p.name, 3);
  const piece: Slot = { item: 'eq_sword_t3', qty: 1, lvl: 3, rar: 1, aff: [{ id: 'str', v: 2 }], q: 2, dur: 0 };
  A.p.inv[0] = structuredClone(piece);
  const need = repairMats('eq_sword_t3', 1) as Cost;
  give(A.p, need, 2);
  send(A, { t: 'repairItem', where: 'bag', slot: 0 });
  assert(slotBroken(A.p.inv[0]), 'repaired without the smith level');
  A.p.smith = { level: 30, xp: 0 };
  send(A, { t: 'repairItem', where: 'bag', slot: 0 });
  const got = A.p.inv[0]!;
  assert(!slotBroken(got) && got.dur === undefined && got.lvl === 3 && got.q === 2 && got.aff?.length === 1 && got.rar === 1, json(got));
  assert(canAfford(A.p.inv, need) && Object.entries(need).every(([it, q]) => countItem(A.p.inv, it as ItemId) === q), `cost ${stock(A.p)}`);
  const xp = A.p.smith.xp;
  assert(xp === smithRepairXp(3, slotMaxDur(got)), `xp ${xp}`);
  const before = stock(A.p);
  send(A, { t: 'repairItem', where: 'bag', slot: 0 });
  assert(A.p.smith.xp === xp && stock(A.p) === before, 'repairing a full piece did something');
  // One point missing still costs at least one main material.
  setSlotDur(got, slotMaxDur(got) - 1);
  send(A, { t: 'repairItem', where: 'bag', slot: 0 });
  assert(stock(A.p) !== before && got.dur === undefined, 'a scratch was repaired for free');
  // Worn pieces; junk targets.
  A.p.equip = { armor: { item: 'eq_armor_t1', qty: 1, dur: 10 } };
  give(A.p, repairMats('eq_armor_t1', 1) as Cost);
  send(A, { t: 'repairItem', where: 'worn', part: 'armor' });
  assert(!A.p.equip.armor!.dur, 'worn armor');
  for (const m of [{ where: 'bag', slot: -1 }, { where: 'bag', slot: 999 }, { where: 'worn', part: '__proto__' }, { where: 'x' }]) send(A, { t: 'repairItem', ...m });
  // Tools at a workbench.
  setStation('workbench');
  A.p.inv[3] = { item: 'stone_axe', qty: 1, dur: 5, lvl: 1 };
  give(A.p, { wood: 4, stone: 4 });
  send(A, { t: 'repairItem', where: 'bag', slot: 3 });
  assert(A.p.inv[3]!.dur === undefined && A.p.inv[3]!.lvl === 1, json(A.p.inv[3]));
});

// ---------------------------------------------------------------- NPC smiths

const npc = (game.world.atlas?.npcs ?? []).find((n) => n.role === 'smith');
check('NPC smith: forges tiers ≤ 4 for materials + fee at once, repairs any tier for coins; refused far away, asleep, without coins, with a full bag', () => {
  assert(npc, 'no smith NPC on this map');
  reset(100, 1);
  A.p.plans = new Set();
  setStation(null);
  const here = game.npcs.at(npc);
  standAt(game, A.p, here, 0, 1);
  const ai = game.npcs.ai;
  const block = ai.block.bind(ai);
  let why: string | null = null;
  ai.block = (id, service) => (id === npc.id ? why : block(id, service));
  const r = smithRecipe('sm_sword_t4')!;
  give(A.p, r.cost as Cost);
  let before = stock(A.p);
  const forge = (recipe = r.id) => send(A, { t: 'npcForge', npc: npc.id, recipe });
  forge();
  assert(stock(A.p) === before, 'forged without the fee');
  addItem(A.p.inv, 'coin', r.npcFee);
  before = stock(A.p);
  why = 'nghỉ đêm';
  forge();
  assert(stock(A.p) === before, 'a sleeping smith worked');
  why = null;
  A.p.x += 30;
  forge();
  assert(stock(A.p) === before, 'forged from far away');
  A.p.x -= 30;
  forge();
  assert(countItem(A.p.inv, 'eq_sword_t4') === 1 && countItem(A.p.inv, 'coin') === 0 && A.p.smith.xp === 0 && A.p.smith.level === 1, `${stock(A.p)}`);
  assert(A.p.inv.filter(Boolean).length === 1, `materials left ${stock(A.p)}`);
  forge();
  assert(countItem(A.p.inv, 'eq_sword_t4') === 1, 'a second one for free');
  const hi = smithRecipe('sm_sword_t5')!;
  give(A.p, hi.cost as Cost);
  addItem(A.p.inv, 'coin', 5000);
  before = stock(A.p);
  forge(hi.id);
  assert(hi.tier > NPC_SMITH_MAX_TIER && stock(A.p) === before, 'an NPC made tier 5');
  // Full bag: refused, nothing paid.
  A.p.inv = emptyInventory(INV_SIZE);
  give(A.p, r.cost as Cost, 2);
  addItem(A.p.inv, 'coin', 9000);
  for (let i = 0; i < INV_SIZE; i++) A.p.inv[i] ??= { item: 'stone_axe', qty: 1 };
  before = stock(A.p);
  forge();
  assert(stock(A.p) === before, 'paid with a full bag');
  // Repair: tier 10 too, for coins only.
  A.p.inv = emptyInventory(INV_SIZE);
  A.p.inv[0] = { item: 'eq_hammer_t10', qty: 1, dur: 0 };
  const coins = npcRepairCoins('eq_hammer_t10', 1);
  addItem(A.p.inv, 'coin', coins - 1);
  const repair = () => send(A, { t: 'repairItem', where: 'bag', slot: 0, npc: npc.id });
  repair();
  assert(slotBroken(A.p.inv[0]) && countItem(A.p.inv, 'coin') === coins - 1, 'repaired without enough coins');
  addItem(A.p.inv, 'coin', 1);
  repair();
  assert(!slotBroken(A.p.inv[0]) && countItem(A.p.inv, 'coin') === 0 && A.p.smith.xp === 0, stock(A.p));
  ai.block = block;
  return `tier-4 fee ${r.npcFee}, tier-10 repair ${coins} coins, quality as smith level ${NPC_SMITH_LEVEL}`;
});

// ---------------------------------------------------------------- traits

const near = (a: number, b: number) => Math.abs(a - b) <= 1.01; // both rounded
check('sword: the third quick hit is ×1.4 and sweeps; a pause starts over', () => {
  reset();
  holdItem({ item: 'eq_sword_t3', qty: 1 });
  const m = monAt('brute', 1.2);
  const side = monAt('brute', 0, 1.3); // beside the player: only the wide third swing reaches it
  const d = [hit(m), hit(m, undefined, true)];
  assert(d[0] === d[1] && side.hp === 1e7, `hits ${d}`);
  const third = hit(m, undefined, true);
  assert(near(third, d[0] * 1.4) && near(1e7 - side.hp, third), `third ${third} of ${d[0]}, side ${1e7 - side.hp}`);
  assert(hit(m, undefined, true) === d[0], 'fourth');
  hit(m, undefined, true);
  assert(hit(m) === d[0], 'after a pause');
});

check('charge: greatsword ×0.8 … ×2 with a sweep at full; the client can not ask for more than the time allows', () => {
  reset();
  holdItem({ item: 'eq_greatsword_t3', qty: 1 });
  const m = monAt('brute', 1.3);
  const side = monAt('brute', 1, 1);
  const none = hit(m);
  const full = hit(m, 1);
  assert(near(full / 2, none / 0.8) && side.hp < 1e7, `none ${none}, full ${full}, side ${side.hp}`);
  assert(hit(m, 50) === full && hit(m, NaN) === none && hit(m, -3) === none, 'nonsense charges');
  // The server's own clock: charge 1 asked for after half a second of holding.
  act.resetAction(A.p);
  A.p.stamina = A.p.eff.maxStamina;
  send(A, { t: 'charge', on: true });
  attacker(act).run(game, 0.5);
  const hp = m.hp;
  send(A, { t: 'attack', a: Math.atan2(m.y - A.p.y, m.x - A.p.x), charge: 1 });
  attacker(act).run(game, 0.6);
  const half = (hp - m.hp) / (none / 0.8);
  assert(half > 1.3 && half < 1.65, `half a second gave ×${half}`);
});

check('bow: full charge pierces one more; crossbow ignores 25 armor; both use arrows', () => {
  reset();
  holdItem({ item: 'eq_bow_t3', qty: 1 });
  addItem(A.p.inv, 'arrow', 20);
  const a = monAt('brute', 3);
  const b = monAt('brute', 5);
  const c = monAt('brute', 7);
  hit(a);
  land();
  const weak = 1e7 - a.hp;
  assert(weak > 0 && b.hp === 1e7, 'uncharged pierced');
  hit(a, 1);
  land();
  assert(near((1e7 - a.hp - weak) / 1.7, weak / 0.8) && b.hp < 1e7 && c.hp === 1e7, `charged ${1e7 - a.hp - weak}, b ${b.hp}, c ${c.hp}`);
  holdItem({ item: 'eq_crossbow_t3', qty: 1 });
  addItem(A.p.inv, 'arrow', 5);
  const shot = (armor: number) => {
    a.armor = armor;
    const hp = a.hp;
    hit(a);
    land();
    return hp - a.hp;
  };
  const plain = shot(0);
  assert(shot(25) === plain && near(shot(75), plain * (100 / 150)), 'penetration');
  return `bow ${weak}, crossbow ${plain}`;
});

check('axe: −8 armor per hit up to 40, helps everyone, ends after 6 s', () => {
  reset();
  holdItem({ item: 'eq_axe_t3', qty: 1 });
  const m = monAt('brute', 1.1);
  m.armor = 40;
  const first = hit(m);
  for (let i = 0; i < 7; i++) hit(m);
  assert(sunderOf(m, world.simTime) === 40 && near(hit(m), first * 1.4), `sunder ${sunderOf(m, world.simTime)}`);
  world.simTime += 7;
  assert(sunderOf(m, world.simTime) === 0 && hit(m) === first, 'did not end');
});

check('spear: everything on the line; hammer: stun by chance, a boss is only slowed and never pushed', () => {
  reset();
  holdItem({ item: 'eq_spear_t3', qty: 1 });
  const m = monAt('brute', 1.2);
  const behind = monAt('brute', 2.4);
  const beside = monAt('brute', 1.2, 1.9);
  const d = hit(m);
  assert(1e7 - behind.hp === d && beside.hp === 1e7, `line ${1e7 - behind.hp}, beside ${beside.hp}`);
  game.monsters.clear();
  holdItem({ item: 'eq_hammer_t3', qty: 1 });
  setTraitRandom(() => 0);
  const w = monAt('brute', 1.2);
  hit(w);
  assert(w.status?.some((s) => s.id === 'stun'), 'no stun');
  const boss = monAt('nest_lord', -1.5);
  const x = boss.x;
  hit(boss);
  assert(!boss.status?.some((s) => s.id === 'stun') && boss.status?.some((s) => s.id === 'slow') && boss.x === x, json(boss.status));
  setTraitRandom(() => 1);
  const w2 = monAt('brute', 0, 1.2);
  hit(w2);
  assert(!w2.status?.length, 'stunned without luck');
});

check('dagger: ×1.5 from behind or on a busy target', () => {
  reset();
  holdItem({ item: 'eq_dagger_t3', qty: 1 });
  const m = monAt('brute', 1.1);
  const front = hit(m);
  m.a = 0;
  assert(near(hit(m), front * 1.5), 'from behind');
  m.a = Math.PI;
  m.targetKey = 'bob';
  assert(near(hit(m), front * 1.5), 'busy');
  m.targetKey = 'alice';
  assert(hit(m) === front, 'looking at me');
});

check('staff: fire, ice, lightning in turn (jumps to 2 for half); wand cuts running cooldowns once a second', () => {
  reset();
  holdItem({ item: 'eq_staff_t3', qty: 1 });
  traitState(A.p).element = 0;
  const m = monAt('brute', 4);
  const others = [monAt('brute', 4, 1.5), monAt('brute', 5.5), monAt('brute', 4, -3)];
  hit(m);
  land();
  assert(m.status?.some((s) => s.id === 'burn') && !m.status.some((s) => s.id === 'slow'), `fire ${json(m.status)}`);
  hit(m);
  land();
  assert(m.status?.some((s) => s.id === 'slow') && others.every((o) => o.hp === 1e7), 'ice');
  const hp = m.hp;
  hit(m);
  land();
  const jumped = others.filter((o) => o.hp < 1e7);
  assert(jumped.length === 2 && near(1e7 - jumped[0].hp, (hp - m.hp) / 2), `lightning ${others.map((o) => 1e7 - o.hp)} of ${hp - m.hp}`);
  game.monsters.clear();
  holdItem({ item: 'eq_wand_t3', qty: 1 });
  const t = monAt('brute', 3);
  const now = world.simTime;
  A.p.skillReady = { whirlwind: now + 60 };
  hit(t);
  assert(Math.abs(A.p.skillReady.whirlwind! - (now + 59.7)) < 1e-6, `cooldown ${A.p.skillReady.whirlwind! - now}`);
  A.p.skillReady = {};
});

check('holy staff heals the most injured one near (capped); grimoire: every 4th hit a spirit', () => {
  reset();
  holdItem({ item: 'eq_holy_staff_t3', qty: 1 });
  B.p.x = A.p.x + 1;
  B.p.y = A.p.y;
  B.p.dead = false;
  B.p.hp = 5;
  const m = monAt('brute', 4);
  hit(m);
  land();
  assert(B.p.hp > 5 && B.p.hp <= 5 + 0.04 * B.p.eff.maxHp + 1e-6, `bob ${B.p.hp} of ${B.p.eff.maxHp}`);
  assert(A.p.hp === A.p.eff.maxHp, 'alice');
  game.monsters.clear();
  holdItem({ item: 'eq_grimoire_t3', qty: 1 });
  traitState(A.p).hits = 0;
  const t = monAt('brute', 4);
  const d: number[] = [];
  for (let i = 0; i < 4; i++) {
    const hp = t.hp;
    hit(t);
    land();
    d.push(hp - t.hp);
  }
  for (let i = 0; i < 4; i++) land();
  const extra = 1e7 - t.hp - 4 * d[0];
  assert(Math.abs(extra - 2 * d[0]) <= 3, `spirit ${extra}, hit ${d[0]}`);
});

check('sanitize: broken saved smith, plans, job and owed fields never throw or create items', () => {
  const save = JSON.parse(json(playerToSave(A.p)));
  for (const bad of [null, 7, 'x', [], {}, [null, 3, { item: 'nope', qty: 1 }, { item: 'eq_sword_t1', qty: -4 }]]) {
    const p = playerFromSave('alice', { ...save, inv: [], equip: {}, smith: bad, plans: bad, owed: bad, smithJob: { taken: [{ item: 'relic', qty: 99 }] } } as never, world);
    assert(p.smith.level === 1 && p.plans.size === 0 && !p.smithJob && p.owed.length === 0 && p.inv.every((s) => !s), `${json(bad)}: ${json([p.smith, p.owed, p.inv.filter(Boolean)])}`);
  }
  const t = copyEqState({ item: 'eq_sword_t1', qty: 1 }, { q: 4, dur: 1e9 });
  assert(t.q === 4 && t.dur === undefined && slotMaxDur(t) === eqMaxDur('sword', 1, 4), json(t));
});

check('tier 1 at the workbench too; higher tiers only at their own building at level = tier', () => {
  for (const [recipe, type, lvl, ok] of [
    ['sm_sword_t1', 'workbench', 1, true], ['sm_bow_t1', 'workbench', 1, true], ['sm_sword_t2', 'workbench', 3, false],
    ['sm_bow_t3', 'forge', 10, false], ['sm_bow_t3', 'carpenter_shop', 2, false], ['sm_bow_t3', 'carpenter_shop', 3, true],
    ['sm_hands_t4', 'tailor_shop', 5, true], ['sm_ring_t1', 'jewel_bench', 1, true], ['sm_staff_t6', 'enchant_table', 6, true], ['sm_staff_t6', 'enchant_table', 5, false],
  ] as [string, Building['type'], number, boolean][]) {
    reset(100, 100);
    setStation(type, A.p.name, lvl);
    give(A.p, costOf(recipe));
    const before = stock(A.p);
    send(A, { t: 'smithCraft', recipe });
    assert(!!A.p.smithJob === ok && stock(A.p) === before, `${recipe} at ${type} ${lvl}: ${json(A.p.smithJob)}`);
  }
  assert(CRAFT_RARITY_WEIGHTS.length === 6 && QUALITY_IDS.length === 5, 'tables');
});

// ---------------------------------------------------------------- rework phase 4: bags, helmet, dual blades

const bag = (t: EqTier): Slot => ({ item: eqId('bag', t), qty: 1 });
const bagOn = (): string | undefined => A.p.equip.bag?.item;
const lastToast = (from: number) => toasts(A, from).join(' | ');

check('bag: wearing one grows the inventory, full detection uses the new size, no level need, no rarity', () => {
  reset(1);
  assert(A.p.inv.length === INV_SIZE, `start ${A.p.inv.length}`);
  A.p.inv[5] = bag(10);
  send(A, { t: 'equip', slot: 5 });
  assert(bagOn() === 'eq_bag_t10' && A.p.inv.length === INV_SIZE + bagSlots(10) && A.p.inv.length === INV_MAX, `t10 at level 1: ${A.p.inv.length}`);
  reset();
  A.p.inv[5] = bag(1);
  send(A, { t: 'equip', slot: 5 });
  const size = INV_SIZE + bagSlots(1);
  assert(A.p.inv.length === size && !A.p.inv[5], `t1 ${A.p.inv.length}`);
  for (let i = 0; i < size - 1; i++) A.p.inv[i] = { item: 'stone_axe', qty: 1 };
  const left = addItem(A.p.inv, 'wood', 20000);
  assert(left === 20000 - ITEMS.wood.maxStack && A.p.inv[size - 1]?.item === 'wood', `leftover ${left}`);
  assert(addItem(A.p.inv, 'stone', 3) === 3, 'room beyond the bag');
  // Bags never get a rarity: no affixes, nothing to reforge.
  const rolled = applyRoll({ ...bag(3) }, [0, 0, 0, 0, 0, 1], null);
  assert(!rolled.rar && !rolled.aff, json(rolled));
  return `t1 ${size}, t10 ${INV_MAX}`;
});

check('bag: taking it off or a smaller one is refused while the vanishing slots hold something; a bigger one is fine', () => {
  reset();
  A.p.inv[3] = bag(1);
  send(A, { t: 'equip', slot: 3 });
  const s1 = INV_SIZE + bagSlots(1);
  A.p.inv[s1 - 2] = { item: 'stone', qty: 7 };
  let mark = A.msgs.length;
  send(A, { t: 'unequip', part: 'bag' });
  assert(A.p.equip.bag && A.p.inv.length === s1 && /dọn ra trước/.test(lastToast(mark)), `unequip with items: ${lastToast(mark)}`);
  // Bigger: fine, the old bag takes the new one's slot.
  A.p.inv[4] = bag(4);
  send(A, { t: 'equip', slot: 4 });
  const s4 = INV_SIZE + bagSlots(4);
  assert(bagOn() === 'eq_bag_t4' && A.p.inv[4]?.item === 'eq_bag_t1' && A.p.inv.length === s4 && A.p.inv[s1 - 2]?.qty === 7, `bigger ${A.p.inv.length}`);
  // Smaller back while slot s4 − 1 (past the t1 size) holds something: refused.
  A.p.inv[s4 - 1] = { item: 'wood', qty: 1 };
  mark = A.msgs.length;
  send(A, { t: 'equip', slot: 4 });
  assert(bagOn() === 'eq_bag_t4' && A.p.inv.length === s4 && /dọn ra trước/.test(lastToast(mark)), `smaller: ${lastToast(mark)}`);
  A.p.inv[s4 - 1] = null;
  // The smaller bag sitting in a slot that would vanish: refused with its own reason.
  A.p.inv[s4 - 1] = A.p.inv[4];
  A.p.inv[4] = null;
  mark = A.msgs.length;
  send(A, { t: 'equip', slot: s4 - 1 });
  assert(bagOn() === 'eq_bag_t4' && A.p.inv[s4 - 1]?.item === 'eq_bag_t1' && /Ô này sẽ mất/.test(lastToast(mark)), `from a vanishing slot: ${lastToast(mark)}`);
  A.p.inv[4] = A.p.inv[s4 - 1];
  A.p.inv[s4 - 1] = null;
  send(A, { t: 'equip', slot: 4 });
  assert(bagOn() === 'eq_bag_t1' && A.p.inv.length === s1 && A.p.inv[4]?.item === 'eq_bag_t4', `smaller once empty ${A.p.inv.length}`);
  // Off: the bag lands in a slot that stays.
  A.p.inv[s1 - 2] = null;
  for (let i = 0; i < INV_SIZE; i++) A.p.inv[i] ??= { item: 'stone_axe', qty: 1 };
  mark = A.msgs.length;
  send(A, { t: 'unequip', part: 'bag' });
  assert(A.p.equip.bag && /đầy/.test(lastToast(mark)), `no room in the first ${INV_SIZE}: ${lastToast(mark)}`);
  A.p.inv[10] = null;
  send(A, { t: 'unequip', part: 'bag' });
  assert(!A.p.equip.bag && A.p.inv.length === INV_SIZE && (A.p.inv[10] as Slot | null)?.item === 'eq_bag_t1', `off ${A.p.inv.length}`);
  // Out-of-range slots of the old size are ignored.
  send(A, { t: 'use', slot: INV_SIZE + 1 });
  send(A, { t: 'swap', from: 0, to: INV_SIZE + 2 });
  assert(A.p.inv.length === INV_SIZE, 'junk slots grew the bag');
});

check('bag: save / load keeps the size and every item, also a save longer than its bag allows', () => {
  reset();
  A.p.inv[0] = bag(3);
  send(A, { t: 'equip', slot: 0 });
  const size = INV_SIZE + bagSlots(3);
  A.p.inv[size - 1] = { item: 'stone', qty: 42 };
  const save = JSON.parse(JSON.stringify(playerToSave(A.p)));
  const q = playerFromSave(A.p.key, save, world);
  assert(q.inv.length === size && q.inv[size - 1]?.qty === 42 && q.equip.bag?.item === 'eq_bag_t3', `load ${q.inv.length}`);
  // A long inventory without the bag keeps what it holds (length up to the last item), never more than INV_MAX.
  const odd = { ...save, equip: {} };
  const q2 = playerFromSave(A.p.key, odd, world);
  assert(q2.inv.length === size && q2.inv[size - 1]?.qty === 42, `no bag ${q2.inv.length}`);
  const huge = { ...save, equip: {}, inv: [...Array.from({ length: 60 }, () => null), { item: 'wood', qty: 5 }] };
  const q3 = playerFromSave(A.p.key, huge, world);
  assert(q3.inv.length === INV_SIZE && countItem(q3.inv, 'wood') + q3.owed.filter((x) => x.item === 'wood').reduce((n, x) => n + x.qty, 0) === 5, `past INV_MAX ${q3.inv.length} ${json(q3.owed)}`);
  const plain = playerFromSave(A.p.key, { ...save, equip: {}, inv: [] }, world);
  assert(plain.inv.length === INV_SIZE, `empty ${plain.inv.length}`);
});

check('dual blades: a hit that lands strikes again once, × second, after the delay; no extra stamina or wear; not on a dead or gone target', () => {
  reset();
  const tr = EQ_BASES.dual.weapon!.trait;
  assert(tr.kind === 'twin', 'trait');
  holdItem({ item: 'eq_dual_t1', qty: 1 });
  const m = monAt('brute', 1.1);
  act.resetAction(A.p);
  A.p.stamina = A.p.eff.maxStamina;
  send(A, { t: 'attack', a: 0 });
  const tick = () => {
    world.simTime += 0.01;
    act.updateActions(game, 0.01);
    game.projectiles.update();
  };
  for (let i = 0; i < 40 && m.hp === m.maxHp; i++) tick();
  const first = m.maxHp - m.hp;
  const st = A.p.stamina;
  const dur = slotDur(A.p.inv[0]);
  assert(first > 0, 'no first hit');
  const hp = m.hp;
  for (let i = 0; i < (tr.delay / 2) * 100; i++) tick();
  assert(m.hp === hp, 'struck before the delay');
  land();
  const second = hp - m.hp;
  assert(Math.abs(second - first * tr.second) <= 1, `second ${second} of ${first}`);
  land();
  assert(hp - m.hp === second, 'struck more than once');
  assert(A.p.stamina === st && slotDur(A.p.inv[0]) === dur && dur === slotMaxDur(A.p.inv[0]) - 1, `stamina ${A.p.stamina}/${st}, dur ${dur}`);
  // Target gone before the second blade: nothing.
  const m2 = monAt('brute', 1.1);
  act.resetAction(A.p);
  send(A, { t: 'attack', a: 0 });
  for (let i = 0; i < 40 && m2.hp === m2.maxHp; i++) tick();
  const hp2 = m2.hp;
  game.monsters.delete(m2.id);
  land();
  assert(m2.hp === hp2, 'struck a removed monster');
  // A killing first hit schedules nothing (and nothing throws).
  const m3 = monAt('wolf', 1.1);
  m3.hp = 1;
  hit(m3);
  land();
  assert(m3.hp <= 0, 'not killed');
  // Swords do not strike twice.
  holdItem({ item: 'eq_sword_t1', qty: 1 });
  const m4 = monAt('brute', 1.1);
  const one = hit(m4);
  land();
  assert(1e7 - m4.hp === one, 'a sword struck twice');
  return `${first} + ${second}`;
});

check('dual blader: evolving gives Song đao, its melee skills work with it', () => {
  const { items } = classStarter(['warrior'], 'dual_blader');
  assert(items.includes('eq_dual_t1'), json(items));
  assert(EQ_BASES.dual.weapon!.skill === 'melee' && weaponStats('eq_dual_t1').damage > 0, 'skill kind');
});

check('loot: drops include helmets, bags (rarer) and dual blades', () => {
  const seen = new Map<string, number>();
  const rand = mulberry32(7);
  for (let i = 0; i < 6000; i++) {
    const s = rollEquipment(1, CRAFT_RARITY_WEIGHTS, null, rand);
    const b = eqOf(s.item)!.base;
    seen.set(b, (seen.get(b) ?? 0) + 1);
  }
  const n = (b: string) => seen.get(b) ?? 0;
  assert(n('head') > 0 && n('bag') > 0 && n('dual') > 0, json([...seen]));
  assert(n('bag') < n('head') * 0.6, `bags ${n('bag')} vs helmets ${n('head')}`);
  const own = levelEquipment({ level: 10, cls: 'dual_blader' }, 10, 'boss', false, () => 0);
  assert(eqOf(own.item)!.base === 'dual', `own weapon ${own.item}`);
  return `head ${n('head')}, bag ${n('bag')}, dual ${n('dual')}`;
});

check('admin give of a bag; trade keeps a bigger inventory', () => {
  reset();
  send(ADM, { t: 'admin', cmd: 'give', name: A.p.key, item: 'eq_bag_t2', qty: 1 });
  assert(countItem(A.p.inv, 'eq_bag_t2') === 1, `give ${json(A.p.inv.filter(Boolean))}`);
  const slot = A.p.inv.findIndex((x) => x?.item === 'eq_bag_t2');
  send(A, { t: 'equip', slot });
  const big = A.p.inv.map((x) => x);
  big[big.length - 1] = { item: 'stone', qty: 3 };
  const r = applyTrade(big, [{ item: 'stone', qty: 3 }], emptyInventory(INV_SIZE), [{ item: 'wood', qty: 2 } as Slot]);
  assert(!r.ok || r.a.length === big.length, 'trade changed the size');
  // Others see the helmet and the bag; a bag cannot be upgraded or reforged.
  A.p.equip.head = { item: 'eq_head_t1', qty: 1 };
  const ps = publicState(A.p, null);
  assert(ps.head === 'eq_head_t1' && ps.bag === 'eq_bag_t2', `PlayerState ${ps.head} ${ps.bag}`);
  assert(!isUpgradeable('eq_bag_t2') && isUpgradeable('eq_head_t2') && CRAFT_ENTRIES.find((e) => e.out === 'eq_bag_t2')?.cat === 'clothing', 'bag upgradeable');
  setStation('tailor_shop', A.p.name, 3);
  A.p.inv[0] = bag(1);
  addItem(A.p.inv, 'reforge_stone', 1);
  give(A.p, { wood: 50, stone: 50, coin: 50 });
  const before = stock(A.p);
  send(A, { t: 'gearUpgrade', part: 'bag' });
  send(A, { t: 'itemUpgrade', slot: 0 });
  send(A, { t: 'reforge', slot: 0 });
  assert(stock(A.p) === before && !A.p.equip.bag!.lvl && !A.p.inv[0]!.lvl, `bag upgraded: ${json(A.p.equip.bag)} ${json(A.p.inv[0])}`);
  setStation(null);
});

check('no server errors', () => {
  assert(!serverErrors.length, serverErrors.join('\n'));
});

out(`\ntest-equipment: ${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
