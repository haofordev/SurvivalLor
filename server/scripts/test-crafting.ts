/**
 * Crafting buildings (rework phase 2, 2026-12-21; shared/stations.ts, crafting.ts; server/src/stations.ts and handleCraft).
 * No network, no ports: the real server modules run headless inside a Game with fake sockets.
 *
 *   npx tsx scripts/test-crafting.ts           (from server/; or: npm run test-crafting -w server)
 *   VERBOSE=1 npx tsx scripts/test-crafting.ts
 */
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  placeWhere,
  BLUEPRINT_IDS,
  BUILDINGS,
  BUILD_MENU,
  CRAFT_ENTRIES,
  CRAFT_MAX_QTY,
  CRAFT_STATIONS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  DEMOLISH_REFUND,
  EQ_BASES,
  INV_SIZE,
  ITEMS,
  MATERIAL_MIN_LEVEL,
  MONSTERS,
  NODES,
  POTION_CD_SEC,
  RECIPES,
  SCROLL_ALTAR_LEVEL,
  SKILLS,
  STATIONS,
  STATION_ENTRIES,
  STATION_RANGE,
  TRADER_COMMON,
  TRADER_REGION_GOODS,
  XP_REWARDS,
  addItem,
  countItem,
  craftOnce,
  emptyInventory,
  entryCost,
  isCraftStation,
  itemStation,
  scrollMadeAt,
  skillScrollItem,
  stationMaxHp,
  stationPaid,
  stationUpgradeCost,
  stationUpgradeLevel,
  type BuildingType,
  type CraftStation,
  type ItemId,
  type RecipeDef,
  type S2C,
  type SkillId,
  type Slot,
} from '../../shared/index';
import type { Account } from '../src/auth';
import { indoorSpot, intoRoom, placeAt } from './houseLib';
import { standAt } from './roomlib';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import type { Building } from '../src/world';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-craft-'));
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
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave, refreshEffects } = await import('../src/players');
const { ALL_PLANS, updateSmithing } = await import('../src/smithing');
const { cappedRaidDamage } = await import('../src/lifecycle');
const { placementError } = await import('../src/buildings');
const { canWorkOn } = await import('../src/stations');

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
const entries = (c: object) => Object.entries(c) as [ItemId, number][];

// ---------------------------------------------------------------- the tables

/** Items that come from somewhere else than a crafting building: nodes, monsters, bosses, chests, lakes, fields, structures, traders. */
function rawSources(withTraders: boolean): Set<ItemId> {
  const s = new Set<ItemId>([
    'coin', 'relic', 'skill_fragment', 'scrap_metal', // bosses, lairs, chests
    'water_dirty', 'fish_raw', 'carrot', 'potato', 'herb', 'water', 'water_filtered', 'water_pure', // lake, farm, structures
    ...(Object.keys(MATERIAL_MIN_LEVEL) as ItemId[]),
  ]);
  for (const n of Object.values(NODES)) for (const d of [...n.drops, ...(n.bonus ?? [])]) s.add(d.item);
  for (const m of Object.values(MONSTERS)) for (const d of m.drops) s.add(d.item);
  for (const b of Object.values(BUILDINGS)) for (const r of b.process?.recipes ?? []) s.add(r.out);
  if (withTraders) for (const g of [...TRADER_COMMON, ...Object.values(TRADER_REGION_GOODS).flat()]) s.add(g.item);
  return s;
}

check('tables: every recipe is shown at its building, its level exists, every ingredient has a source', () => {
  const made = new Set(CRAFT_ENTRIES.map((e) => e.out));
  const raw = rawSources(true);
  let n = 0;
  for (const st of CRAFT_STATIONS) {
    assert(BUILDINGS[st] && BUILD_MENU.includes(st), `${st} can not be built`);
    assert(STATIONS[st].levels.length === STATIONS[st].maxLevel, `${st}: level texts`);
    for (const e of STATION_ENTRIES[st]) {
      n++;
      assert(e.lv >= 1 && e.lv <= STATIONS[e.station].maxLevel, `${e.id}: ${e.station} has no level ${e.lv}`);
      assert(ITEMS[e.out], `${e.id}: out ${e.out}`);
      for (const [it] of entries(entryCost(e))) assert(ITEMS[it] && (raw.has(it) || made.has(it)), `${e.id}: nothing gives ${it}`);
    }
  }
  for (const e of CRAFT_ENTRIES) assert(STATION_ENTRIES[e.station].includes(e), `${e.id} is shown nowhere`);
  for (const r of RECIPES) if (r.blueprint) assert((BLUEPRINT_IDS as string[]).includes(r.blueprint), `${r.id}: ${r.blueprint}`);
  for (const [id, d] of Object.entries(BUILDINGS)) if (d.needs) assert(d.needs.lv <= STATIONS[d.needs.station].maxLevel, `${id} needs an impossible level`);
  return `${n} entries`;
});

check('no dead-lock: from raw materials alone (no trader) every building reaches its highest level and every recipe can be made', () => {
  const have = rawSources(false);
  const lvl = Object.fromEntries(CRAFT_STATIONS.map((s) => [s, 0])) as Record<CraftStation, number>;
  const ok = (c: object | null) => !!c && entries(c).every(([it]) => have.has(it));
  for (let changed = true; changed; ) {
    changed = false;
    for (const st of CRAFT_STATIONS) {
      if (lvl[st] < STATIONS[st].maxLevel && ok(lvl[st] === 0 ? STATIONS[st].cost : stationUpgradeCost(st, lvl[st] + 1))) {
        lvl[st]++;
        changed = true;
      }
    }
    for (const e of CRAFT_ENTRIES) {
      if (have.has(e.out) || !(lvl[e.station] >= e.lv || (e.bench && lvl.workbench > 0)) || !ok(entryCost(e))) continue;
      have.add(e.out);
      changed = true;
    }
  }
  for (const st of CRAFT_STATIONS) assert(lvl[st] === STATIONS[st].maxLevel, `${st} stops at level ${lvl[st]}: ${json(stationUpgradeCost(st, lvl[st] + 1))}`);
  for (const e of CRAFT_ENTRIES) assert(have.has(e.out), `${e.id} can never be made`);
  for (const st of CRAFT_STATIONS) {
    for (let l = 2; l <= STATIONS[st].maxLevel; l++) assert(stationUpgradeLevel(st, l) > stationUpgradeLevel(st, l - 1) && stationUpgradeLevel(st, l) <= 100, `${st} ${l}: character level`);
  }
});

check('itemStation: tier-1 pieces at the workbench too, tools at the workbench, clothes at the tailor', () => {
  assert(json(itemStation('eq_sword_t1')) === json({ station: 'forge', lv: 1, bench: true }), json(itemStation('eq_sword_t1')));
  assert(json(itemStation('eq_ring_t7')) === json({ station: 'jewel_bench', lv: 7 }), json(itemStation('eq_ring_t7')));
  assert(itemStation('iron_axe').station === 'workbench' && itemStation('winter_coat').station === 'tailor_shop' && !!itemStation('winter_coat').bench, 'tools / clothes');
  for (const b of Object.keys(EQ_BASES)) assert(STATIONS[itemStation(`eq_${b}_t3` as ItemId).station], b);
});

// ---------------------------------------------------------------- a headless world

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
const account = (username: string): Account => ({ username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() });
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
const connect = (name: string): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, account(name));
  return { s, p: s.player as Player, msgs };
};
const A = connect('alice');
const B = connect('bob');
game.openWorld('test-crafting');
for (const c of [A, B]) {
  c.p = c.s.player!;
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 3;
const send = (c: Client, m: Record<string, unknown>) => game.handleMessage(c.s, m);
/** Sends and returns the toasts it caused. */
const say = (c: Client, m: Record<string, unknown>): string => {
  const mark = c.msgs.length;
  send(c, m);
  return c.msgs.slice(mark).filter((x): x is Extract<S2C, { t: 'toast' }> => x.t === 'toast').map((x) => x.text).join(' | ');
};

const home = game.houses.houseOf(A.p.key)!;
const at = { x: home.x + 0.5, y: home.y + 2.5 };
const tx = Math.floor(at.x);
const ty = Math.floor(at.y);
let station: Building | null = null;
/** One building of `type` next to the spot (removing the last one). */
const setStation = (type: BuildingType | null, lvl = 1, owner = A.p.name): Building => {
  if (station && world.buildings.has(station.id)) world.removeBuilding(station);
  station = type ? world.addBuilding(type, tx + 1, ty + 1, owner, { lvl }) : null;
  return station!;
};
const reset = (level = 100) => {
  const p = A.p;
  game.rooms.takeOut(p);
  p.x = at.x;
  p.y = at.y;
  p.dead = false;
  p.level = level;
  p.xp = 0;
  p.ms = 100; // milestone rewards already paid
  p.cls = null;
  p.talents = {};
  p.smith = { level: 100, xp: 0 };
  p.plans = new Set(ALL_PLANS);
  p.surv.blueprints = [...BLUEPRINT_IDS];
  p.smithJob = undefined;
  p.owed = [];
  p.inv = emptyInventory(INV_SIZE);
  p.equip = {};
  p.sel = 0;
  p.status = [];
  resetAction(p);
  p.potionReadyAt = 0;
  refreshEffects(p);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
  game.monsters.clear();
};
const give = (cost: object, times = 1) => {
  for (const [it, q] of entries(cost)) if (q * times > 0) addItem(A.p.inv, it, q * times);
};
const bag = () => json(A.p.inv);
const used = () => A.p.inv.filter(Boolean).length;
const n = (it: ItemId) => countItem(A.p.inv, it);
const recipeOf = (id: string): RecipeDef => RECIPES.find((r) => r.id === id)!;

check('no instant recipe works without its building; the wrong building and a level too low refuse; the right level crafts', () => {
  for (const r of RECIPES) {
    const tries: [BuildingType | null, number, boolean][] = [
      [null, 0, false],
      ['jewel_bench', 10, r.station === 'jewel_bench'],
      ['campfire', 1, false],
      ['workbench', 1, r.station === 'workbench' ? r.lv === 1 : !!r.bench],
      ...(r.lv > 1 ? [[r.station, r.lv - 1, false] as [BuildingType, number, boolean]] : []),
      [r.station, r.lv, true],
      [r.station, STATIONS[r.station].maxLevel, true],
    ];
    for (const [type, lvl, ok] of tries) {
      reset();
      setStation(type, lvl);
      give(r.cost);
      const before = bag();
      const t = say(A, { t: 'craft', recipe: r.id });
      if (ok) {
        assert(n(r.out) >= r.qty, `${r.id} at ${type} ${lvl}: ${t}`);
        for (const [it, q] of entries(r.returns ?? {})) assert(n(it) === q, `${r.id}: returned ${n(it)} ${it}`);
      } else assert(bag() === before && t.includes(`Đứng gần ${STATIONS[r.station].name}`), `${r.id} at ${type} ${lvl}: ${t}`);
    }
  }
  return `${RECIPES.length} recipes`;
});

const towns = game.towns as unknown as { towns: Map<string, unknown>; byMember: Map<string, unknown> };
const withTown = (fn: () => void) => {
  const town = { id: 't1', name: 'Test', mayorKey: 'alice', members: ['alice', 'bob'], created: 0 };
  towns.towns.set('t1', town);
  for (const k of town.members) towns.byMember.set(k, town);
  try {
    fn();
  } finally {
    towns.towns.clear();
    towns.byMember.clear();
  }
};

check('out of reach or someone else\'s building does not count; a town member\'s does (crafting and upgrading)', () => {
  const r = recipeOf('bandage');
  const works = () => {
    A.p.inv = emptyInventory(INV_SIZE);
    give(r.cost);
    send(A, { t: 'craft', recipe: r.id });
    return n(r.out) === 1;
  };
  reset();
  setStation('workbench');
  A.p.x -= STATION_RANGE;
  assert(!works(), 'crafted from too far away');
  reset();
  const b = setStation('workbench', 1, B.p.name);
  assert(!works(), 'crafted at a stranger\'s workbench');
  withTown(() => {
    assert(works(), 'refused at a town member\'s workbench');
    give(stationUpgradeCost('workbench', 2)!);
    const t = say(A, { t: 'stationUpgrade', id: b.id });
    assert(b.lvl === 2, `town upgrade: ${t}`);
  });
});

check(`quantity: exactly qty × cost, qty × output, qty × returned bottles; XP grows only to 5; up to ${CRAFT_MAX_QTY}`, () => {
  const med = recipeOf('antiseptic');
  for (const [r, qty] of [[med, 7], [recipeOf('arrow'), CRAFT_MAX_QTY], [med, 1]] as [RecipeDef, number][]) {
    reset(50);
    setStation(r.station, r.lv);
    give(r.cost, qty);
    addItem(A.p.inv, 'wood', 3);
    const t = say(A, { t: 'craft', recipe: r.id, qty });
    assert(n(r.out) === r.qty * qty, `${r.id} × ${qty}: ${t}`);
    for (const [it] of entries(r.cost)) assert(n(it) === (it === 'wood' ? 3 : 0), `${r.id}: ${it} left ${n(it)}`);
    for (const [it, q] of entries(r.returns ?? {})) assert(n(it) === q * qty, `${r.id}: returned ${n(it)}`);
    assert(A.p.xp === XP_REWARDS.craft * Math.min(qty, 5), `${r.id} × ${qty}: xp ${A.p.xp}`);
  }
  // One unit short: nothing happens.
  reset();
  setStation(med.station);
  give(med.cost, 6);
  const before = bag();
  assert(/Thiếu/.test(say(A, { t: 'craft', recipe: med.id, qty: 7 })) && bag() === before, 'paid for a missing unit');
});

check('invalid quantities are refused and take nothing; tools one at a time and only once; unknown recipes', () => {
  reset();
  setStation('workbench', 3);
  give({ fiber: 900, wood: 90, stone: 90 });
  const before = bag();
  for (const qty of [0, -1, 1.5, 1e9, CRAFT_MAX_QTY + 1, '5', null, NaN, [], {}, true]) {
    const t = say(A, { t: 'craft', recipe: 'cloth', qty });
    assert(bag() === before && t, `accepted ${json(qty)}: ${t}`);
  }
  assert(/một/.test(say(A, { t: 'craft', recipe: 'stone_axe', qty: 2 })) && bag() === before, 'two axes');
  for (const recipe of ['nope', 7, '__proto__', undefined]) send(A, { t: 'craft', recipe });
  assert(bag() === before, 'an unknown recipe took something');
  send(A, { t: 'craft', recipe: 'stone_axe' });
  const one = bag();
  assert(n('stone_axe') === 1 && craftOnce('stone_axe') && /Bạn đã có/.test(say(A, { t: 'craft', recipe: 'stone_axe' })) && bag() === one, 'a second axe');
});

check('a full bag loses nothing: refused as a whole, the returned bottles count too', () => {
  const r = recipeOf('antiseptic');
  reset();
  setStation(r.station);
  give(r.cost, 3);
  give({ herb: 1, charcoal: 1 }); // their slots stay taken: only the water's slot frees up
  while (used() < INV_SIZE) A.p.inv[A.p.inv.indexOf(null)] = { item: 'tent', qty: 1 };
  const before = bag();
  assert(/đầy/.test(say(A, { t: 'craft', recipe: r.id, qty: 3 })) && bag() === before, 'the bottles did not fit: all or nothing');
  A.p.inv[A.p.inv.findIndex((s) => s?.item === 'tent')] = null;
  const t = say(A, { t: 'craft', recipe: r.id, qty: 3 });
  assert(n(r.out) === 3 && n('empty_bottle') === 3, `after freeing one slot: ${t}`);
});

check('upgrade: cost, character level, maximum, owner, range, death, unknown id; hp keeps its share; everyone near sees it', () => {
  for (const type of CRAFT_STATIONS) {
    const b = setStation(type);
    assert(b.maxHp === stationMaxHp(type, 1), `${type} hp`);
    for (let to = 2; to <= STATIONS[type].maxLevel; to++) {
      const need = stationUpgradeLevel(type, to);
      const cost = stationUpgradeCost(type, to)!;
      reset(need - 1);
      give(cost);
      let before = bag();
      let t = say(A, { t: 'stationUpgrade', id: b.id });
      assert(b.lvl === to - 1 && bag() === before && t.includes(`cấp ${need}`), `${type} ${to} at character level ${need - 1}: ${t}`);
      reset(need);
      const [it, q] = entries(cost)[entries(cost).length - 1];
      give({ ...cost, [it]: q - 1 });
      before = bag();
      t = say(A, { t: 'stationUpgrade', id: b.id });
      assert(b.lvl === to - 1 && bag() === before && /Thiếu nguyên liệu/.test(t), `${type} ${to} with one ${it} missing: ${t}`);
      addItem(A.p.inv, it, 1);
      b.hp = b.maxHp / 2;
      B.p.x = A.p.x + 1;
      B.p.y = A.p.y;
      const mark = B.msgs.length;
      t = say(A, { t: 'stationUpgrade', id: b.id });
      assert(b.lvl === to && !used(), `${type} → ${to}: ${t} ${bag()}`);
      assert(t.includes(STATIONS[type].name) && t.includes(`cấp ${to}`) && t.includes(STATIONS[type].levels[to - 1]), `toast ${t}`);
      assert(b.maxHp === stationMaxHp(type, to) && Math.abs(b.hp - b.maxHp / 2) < 1e-6, `hp ${b.hp}/${b.maxHp}`);
      const seen = B.msgs.slice(mark).find((m) => m.t === 'building');
      assert(seen?.t === 'building' && seen.b.id === b.id && seen.b.lvl === to && seen.b.maxHp === b.maxHp, `bob saw ${json(seen)}`);
    }
    // Paid so far = build cost + upgrades (addBuilding fills the build cost).
    assert(json(Object.entries(b.paid).sort()) === json(Object.entries(stationPaid(type, b.lvl)).sort()), `${type} paid ${json(b.paid)}`);
    reset();
    give({ stone: 999, wood: 999, coin: 9999 });
    assert(/tối đa/.test(say(A, { t: 'stationUpgrade', id: b.id })) && b.lvl === STATIONS[type].maxLevel, 'above the maximum');
  }
  const refused = (name: string, want: RegExp, act: (b: Building) => unknown) => {
    reset();
    const b = setStation('forge');
    give(stationUpgradeCost('forge', 2)!);
    const id = act(b) ?? b.id;
    const before = bag();
    const t = say(A, { t: 'stationUpgrade', id });
    assert(want.test(t) && [...world.byType('forge')].every((x) => x.lvl === 1) && bag() === before, `${name}: ${t}`);
  };
  refused('not mine', /không phải công trình của bạn/, () => setStation('forge', 1, B.p.name).id);
  refused('far', /Đứng gần/, () => void (A.p.x -= STATION_RANGE + 1));
  refused('dead', /gục ngã/, () => void (A.p.dead = true));
  refused('in a dungeon', /Đứng gần/, () => void (A.p.dungeon = { id: 'x', level: 1 } as never));
  A.p.dungeon = null as never;
  refused('gone', /không còn/, () => 'b999999');
  refused('no id', /không còn/, () => 7);
  const fire = world.addBuilding('campfire', tx - 1, ty + 1, A.p.name);
  refused('a campfire', /không nâng cấp được/, () => fire.id);
  world.removeBuilding(fire);
});

check('level and hp: saved and loaded, broken saves clamped; raids and repair use the hp of the level', () => {
  const b = setStation('forge', 6);
  b.hp = 123;
  const max = stationMaxHp('forge', 6);
  assert(b.maxHp === max && max > BUILDINGS.forge.maxHp, `max ${b.maxHp}`);
  const load = (change: object) => {
    const save = JSON.parse(JSON.stringify(world.toSave()));
    Object.assign(save.buildings.find((x: { id: string }) => x.id === b.id), change);
    return World.fromSave(save, gen).buildings.get(b.id)!;
  };
  let c = load({});
  assert(c.lvl === 6 && c.hp === 123 && c.maxHp === max, `loaded ${c.lvl} ${c.hp}/${c.maxHp}`);
  c = load({ lvl: 99, hp: 1e9 });
  assert(c.lvl === 10 && c.hp === stationMaxHp('forge', 10), `lvl 99 → ${c.lvl} ${c.hp}`);
  for (const lvl of [-3, 0, 'x', null, 1.5]) assert(load({ lvl }).lvl === 1, `lvl ${json(lvl)}`);
  assert(load({ maxHp: 1e9, hp: 1e9 }).hp === max, 'a huge saved maxHp');
  // Nobody home: raids stop at 25 % of the maximum of the level.
  const d0 = setStation('forge', 6, 'nobody');
  assert(cappedRaidDamage(game, d0, 1e9) === max - Math.ceil(max * 0.25), `raid ${cappedRaidDamage(game, d0, 1e9)}`);
  const d = setStation('forge', 6);
  d.hp = 10;
  reset();
  give(STATIONS.forge.cost, 5);
  const t = say(A, { t: 'buildRepair', id: d.id });
  assert(d.hp === max, `repaired to ${d.hp}/${max}: ${t}`);
});

check('demolish: DEMOLISH_REFUND of the build cost and every upgrade; a running job there gives its materials back', () => {
  reset();
  const b = setStation('carpenter_shop', 4);
  send(A, { t: 'demolish', id: b.id });
  assert(!world.buildings.has(b.id), 'still there');
  for (const [it, q] of entries(stationPaid('carpenter_shop', 4))) assert(n(it) === Math.floor(q * DEMOLISH_REFUND), `${it}: ${n(it)} of ${q}`);
  reset();
  const f = setStation('forge', 2);
  give({ iron_ore: 20, charcoal: 10 });
  send(A, { t: 'smithCraft', recipe: 'rf_iron', qty: 10 });
  assert(A.p.smithJob && !n('iron_ore'), 'no job');
  world.removeBuilding(f);
  updateSmithing(game, 0.25);
  assert(!A.p.smithJob && n('iron_ore') === 20 && n('charcoal') === 10, 'materials of the job');
});

check('skill scrolls only at the summoning altar of the right level', () => {
  let tried = 0;
  for (const [tier, lv] of Object.entries(SCROLL_ALTAR_LEVEL)) {
    const id = (Object.keys(SKILLS) as SkillId[]).find((k) => SKILLS[k].tier === tier && SKILLS[k].tree === 'common' && SKILLS[k].enabled !== false);
    if (!id) continue;
    tried++;
    assert(scrollMadeAt(id)!.lv === lv, id);
    for (const [type, lvl, ok] of [[null, 0, false], ['workbench', 3, false], ['enchant_table', 10, false], ['summon_altar', lv - 1, false], ['summon_altar', lv, true]] as [BuildingType | null, number, boolean][]) {
      if (type === 'summon_altar' && lvl < 1) continue;
      reset();
      setStation(type, lvl);
      addItem(A.p.inv, 'skill_fragment', 500);
      const t = say(A, { t: 'scrollCraft', id });
      assert((n(skillScrollItem(id)) === 1) === ok && (ok || n('skill_fragment') === 500), `${id} at ${type} ${lvl}: ${t}`);
    }
  }
  assert(tried >= 2, `only ${tried} tiers tried`);
  return `${tried} tiers`;
});

check('upgrading and reforging an item: the building that makes it at its level; reforging at any enchanting table too', () => {
  const upgrade = (item: ItemId, type: BuildingType | null, lvl: number) => {
    reset();
    setStation(type, lvl);
    A.p.inv[0] = { item, qty: 1 };
    give({ wood: 200, stone: 200, coin: 5000, iron_ingot: 20, steel_ingot: 20, copper_ingot: 20 });
    send(A, { t: 'itemUpgrade', slot: 0 });
    return A.p.inv[0]!.lvl === 1;
  };
  assert(upgrade('stone_axe', 'workbench', 1) && !upgrade('stone_axe', 'forge', 10) && !upgrade('stone_axe', null, 0), 'tool');
  assert(upgrade('eq_sword_t1', 'workbench', 1) && upgrade('eq_sword_t3', 'forge', 3) && !upgrade('eq_sword_t3', 'forge', 2) && !upgrade('eq_sword_t3', 'workbench', 3), 'sword');
  assert(!upgrade('eq_bow_t2', 'forge', 5) && upgrade('eq_bow_t2', 'carpenter_shop', 2), 'bow');
  const reforge = (type: BuildingType | null, lvl: number) => {
    reset();
    setStation(type, lvl);
    const piece: Slot = { item: 'eq_sword_t3', qty: 1, rar: 2, aff: [{ id: 'str', v: 1 }, { id: 'vit', v: 1 }] };
    A.p.inv[0] = piece;
    give({ reforge_stone: 1 });
    send(A, { t: 'reforge', slot: 0 });
    return n('reforge_stone') === 0;
  };
  assert(reforge('forge', 3) && reforge('enchant_table', 1) && !reforge('forge', 2) && !reforge('workbench', 3) && !reforge(null, 0), 'reforge');
  // Worn pieces: the same rule.
  reset();
  setStation('tailor_shop', 2);
  A.p.equip = { hands: { item: 'eq_hands_t2', qty: 1 }, armor: { item: 'eq_armor_t2', qty: 1 } };
  give({ wood: 200, stone: 200, coin: 5000, copper_ingot: 20 });
  send(A, { t: 'gearUpgrade', part: 'hands' });
  send(A, { t: 'gearUpgrade', part: 'armor' });
  assert(A.p.equip.hands?.lvl === 1 && !A.p.equip.armor?.lvl, `gloves at the tailor, armor not: ${json(A.p.equip)}`);
});

check('potions: one cooldown for all, the seconds in the toast, nothing used up; a relog keeps it; buffs apply their power', () => {
  reset();
  setStation(null);
  const use = (item: ItemId) => say(A, { t: 'use', slot: A.p.inv.findIndex((s) => s?.item === item) });
  give({ potion_health: 2, potion_rage: 2, elixir_life: 1, berries: 5 });
  A.p.hp = 1;
  let t = use('potion_health');
  assert(A.p.hp > 1 && n('potion_health') === 1 && n('empty_bottle') === 1, `drink: ${t}`);
  world.simTime += 5;
  const hp = A.p.hp;
  t = use('potion_rage');
  assert(t.includes(`${POTION_CD_SEC - 5} giây`) && n('potion_rage') === 2 && !A.p.status.length && A.p.hp === hp, `on cooldown: ${t}`);
  const back = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(A.p))), world);
  assert(Math.abs(back.potionReadyAt - A.p.potionReadyAt) < 0.01, `relog: ${back.potionReadyAt} want ${A.p.potionReadyAt}`);
  A.p.hunger = 10;
  use('berries');
  assert(n('berries') === 4, 'berries waited for the potion cooldown');
  world.simTime += POTION_CD_SEC;
  use('potion_rage');
  const rage = A.p.status.find((s) => s.id === 'rage');
  assert(rage && rage.power === ITEMS.potion_rage.buff!.power && n('potion_rage') === 1, `rage ${json(A.p.status)}`);
  world.simTime += POTION_CD_SEC;
  use('elixir_life');
  const buff = ITEMS.elixir_life.buff!;
  const got = A.p.status.find((s) => s.id === buff.status);
  const want = (buff.power ?? 1) * (buff.status === 'regen' ? A.p.eff.maxHp : 1);
  assert(got && Math.abs(got.power - want) < 1e-6, `${buff.status} ${json(got)} want ${want}`);
});

check('BuildingDef.needs: the building must stand somewhere (own or town, at its level); the admin skips it', () => {
  const list = (Object.keys(BUILDINGS) as BuildingType[]).filter((t) => BUILDINGS[t].needs);
  assert(list.length >= 3, 'no building needs another');
  reset();
  setStation(null);
  home.lvl = 8; // room for everything
  let spot: { x: number; y: number } | null = null;
  for (let dy = -3; dy <= 3 && !spot; dy++) for (let dx = -3; dx <= 3 && !spot; dx++) if (!placementError(game, A.p, 'campfire', tx + dx, ty + dy)) spot = { x: tx + dx, y: ty + dy };
  assert(spot, 'no free tile');
  const place = (type: BuildingType, lvl: number, owner: string): string | true => {
    const need = BUILDINGS[type].needs!;
    reset();
    const other = lvl > 0 ? world.addBuilding(need.station, tx + 40, ty, owner, { lvl }) : null; // far away
    give(BUILDINGS[type].cost);
    const before = bag();
    let t = '';
    const b = placeAt(game, A.p, home, type, spot!.x, spot!.y, (m) => (t = say(A, m)), BUILD_MENU.includes(type) ? 'build' : 'place');
    if (b) world.removeBuilding(b);
    if (other) world.removeBuilding(other);
    if (b?.type === type) return true;
    assert(bag() === before && t.includes(STATIONS[need.station].name), `${type}: ${t}`);
    return t;
  };
  for (const type of list) {
    const { lv } = BUILDINGS[type].needs!;
    assert(place(type, 0, '') !== true && (lv < 2 || place(type, lv - 1, A.p.name) !== true) && place(type, lv, B.p.name) !== true, `${type} placed without its building`);
    assert(place(type, lv, A.p.name) === true, `${type} refused with its building`);
    withTown(() => assert(place(type, lv, B.p.name) === true, `${type} refused with a town member's building`));
    const free = placeWhere(type) === 'indoor' ? indoorSpot(game, home, type)! : { ...spot, room: '' };
    reset();
    if (free.room) intoRoom(game, A.p, free.room, free.x, free.y + 3);
    const why = placementError(game, A.p, type, free.x, free.y, true);
    assert(!why, `admin: ${type} ${why}`);
  }
  return list.join(', ');
});

check('building each crafting building by hand takes its cost and starts at level 1', () => {
  for (const type of CRAFT_STATIONS) {
    reset();
    setStation(null);
    give(STATIONS[type].cost);
    const b = placeAt(game, A.p, home, type, 0, 0, (m) => send(A, m), 'build');
    assert(b && b.room && isCraftStation(b.type) && b.lvl === 1 && b.maxHp === STATIONS[type].hp && !used(), `${type}: ${json(b)} ${bag()}`);
    world.removeBuilding(b);
  }
  return `${CRAFT_STATIONS.length} buildings`;
});

check('a smith NPC upgrades items; one that has stopped working says why', () => {
  reset();
  setStation(null);
  const smith = game.npcs.sites().find((x) => x.role === 'smith')!;
  assert(smith, 'no smith on the map');
  const { x, y, room } = game.npcs.at(smith);
  const block = game.npcs.ai.block;
  const from = { x: A.p.x, y: A.p.y };
  standAt(game, A.p, { x, y, room });
  const toasts: string[] = [];
  const toast = game.toast;
  game.toast = (...a) => (toasts.push(a[1]), undefined as never);
  try {
    game.npcs.ai.block = () => null;
    assert(canWorkOn(game, A.s, A.p, 'stone_axe'), 'working smith refused');
    game.npcs.ai.block = () => 'Có quái quanh đây';
    assert(!canWorkOn(game, A.s, A.p, 'stone_axe') && toasts[0] === 'Có quái quanh đây', json(toasts));
    standAt(game, A.p, at);
    assert(!canWorkOn(game, A.s, A.p, 'stone_axe') && toasts[1].includes(STATIONS.workbench.name), json(toasts));
  } finally {
    game.npcs.ai.block = block;
    game.toast = toast;
    Object.assign(A.p, from);
  }
  return toasts[0];
});

check('no server errors', () => {
  assert(!serverErrors.length, serverErrors.join('\n'));
});

out(`\ntest-crafting: ${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
