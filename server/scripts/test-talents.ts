/**
 * Round B talents (2026-12-18): every new TalentEffects field (shared/progression.ts) is applied by the server.
 * No network, no ports: the real server modules run headless inside a Game with fake sockets (like test-survival.ts).
 * Talents are set straight to a tier with setTalents (rank F = 1 … SSS = 8); `bob` has none and is the baseline.
 *
 *   npx tsx scripts/test-talents.ts          (from server/; or: npm run test-talents -w server)
 *   npx tsx scripts/test-talents.ts 7 99     (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-talents.ts
 */
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BODY_NORMAL,
  CLASSES,
  CRAFT_RARITY_WEIGHTS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  DRINK_RANGE,
  FISH_MAX_SEC,
  FISH_MIN_SEC,
  INFECT_CHANCE,
  INV_SIZE,
  MARKET_MAX_LISTINGS,
  MONSTERS,
  PLAYER_SPEED,
  PLOT_WATER_SEC,
  REST_EMPTY_SEC,
  REST_MAX,
  TALENT_ORDER,
  TREASURE_OPEN_SEC,
  TREASURE_SEE_RANGE,
  Terrain,
  addItem,
  countItem,
  craftRarityWeights,
  cropOf,
  emptyInventory,
  houseDist,
  insideAnyClaim,
  isNight,
  itemUpgradeCost,
  itemUpgradeCostFor,
  marketOrderLimit,
  traderBasePrice,
  traderBuyTotal,
  traderSellTotal,
  talentEffects,
  SURVIVAL_MAX,
  type ItemId,
  type MonsterKind,
  type S2C,
  type TalentEffects,
  type TalentId,
  type TalentTiers,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import { atTrader } from './traderLib';
import type { Player } from '../src/players';
import type { Building } from '../src/world';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-talents-'));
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
const { setTalents, spotFree, updateVitals, refreshEffects } = await import('../src/players');
const sv = await import('../src/survival');
const { stepStructures } = await import('../src/structures');
const { learnBlueprint } = await import('../src/survival');
const hooks = await import('../src/talentHooks');
const { giveXp, scaledXp } = await import('../src/xp');

// ---------------------------------------------------------------- Reporting

let passed = 0;
let failed = 0;
const failures: string[] = [];
const covered = new Set<keyof TalentEffects>();
class CheckError extends Error {}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}
function check(name: string, fields: (keyof TalentEffects)[], fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    for (const f of fields) covered.add(f);
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failed++;
    const msg = err instanceof CheckError ? err.message : (err as Error).stack ?? String(err);
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const fmt = (n: number, d = 3) => (Number.isFinite(n) ? n.toFixed(d) : String(n));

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
function slotOf(p: Player, item: ItemId): number {
  const i = p.inv.findIndex((s) => s?.item === item);
  assert(i >= 0, `no ${item} in the bag`);
  return i;
}
/** Effects of one talent at `tier` (no other talents), level 1. */
const effOf = (id: TalentId, tier: TalentTiers[TalentId] = 'SSS'): TalentEffects => talentEffects({ [id]: tier }, 1);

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
  const B = connect('bob');
  game.openWorld('test-talents');
  A.p = A.s.player!;
  B.p = B.s.player!;
  const ha = game.houses.houseOf(A.p.key)!;
  assert(ha, 'alice has no house');
  const cores = world.byType('core');

  const setDay = () => {
    const df = game.dayFraction;
    world.t = df / 2;
    assert(!isNight(world.t, df), 'setDay');
  };
  const vitals = (sec: number, dt = 0.25) => {
    for (let t = 0; t < sec - 1e-9; t += dt) {
      world.simTime += dt;
      updateVitals(game, dt);
    }
  };
  const reset = (p: Player, talents: TalentTiers = {}) => {
    game.monsters.clear();
    p.dead = false;
    p.status = [];
    setTalents(p, talents);
    refreshEffects(p);
    p.hp = p.eff.maxHp;
    p.hunger = p.eff.maxHunger;
    p.stamina = p.eff.maxStamina;
    p.surv.thirst = SURVIVAL_MAX;
    p.surv.rest = REST_MAX;
    p.surv.temp = BODY_NORMAL;
    p.surv.wet = 0;
    p.surv.sleeping = undefined;
    p.surv.fishing = undefined;
    p.inv = emptyInventory(INV_SIZE);
    p.sel = 0;
    resetAction(p);
    p.lastCombatSim = -1e9;
    p.equip = {};
    game.weather.set('clear', false);
    sv.setSurvivalRandom(() => 0.99);
    hooks.setTalentRandom(null);
  };
  const findSpot = (want: (w: { fresh: boolean; sea: boolean }) => boolean, range: number): { x: number; y: number } | null => {
    for (let ty = 2; ty < world.h - 2; ty++) {
      for (let tx = 2; tx < world.w - 2; tx++) {
        const x = tx + 0.5;
        const y = ty + 0.5;
        if (!spotFree(world, x, y) || insideAnyClaim(cores, x, y)) continue;
        let close = false;
        for (const b of cores) if (Math.hypot(b.x - x, b.y - y) < 10) close = true;
        if (close) continue;
        if (want(sv.waterNear(world, x, y, range))) return { x, y };
      }
    }
    return null;
  };
  const lake = findSpot((w) => w.fresh, DRINK_RANGE);
  const dry = findSpot((w) => !w.fresh && !w.sea, 3);
  assert(dry, 'no dry spot');
  const placeAt = (p: Player, at: { x: number; y: number }) => {
    p.x = at.x;
    p.y = at.y;
  };
  const standHome = (c: Client) => {
    c.p.dead = false;
    c.p.x = ha.x + 0.5;
    c.p.y = ha.y + 0.5;
  };
  /** Free tiles within 4 of a core (own claim, in build reach from the core tile), nearest first. */
  const freeTiles = (h: Building): { x: number; y: number }[] => {
    const r = 4;
    const list: { x: number; y: number; d: number }[] = [];
    for (let y = h.y - r; y <= h.y + r; y++) {
      for (let x = h.x - r; x <= h.x + r; x++) {
        if (!world.inBounds(x, y) || (x === h.x && y === h.y)) continue;
        if (houseDist(h, x + 0.5, y + 0.5) > r) continue;
        if (world.buildingObjAt(x, y) || world.nodeObjAt(x, y) || world.terrainAt(x, y) === Terrain.Water) continue;
        list.push({ x, y, d: houseDist(h, x + 0.5, y + 0.5) });
      }
    }
    return list.sort((a, b) => a.d - b.d);
  };
  const clearStructures = () => {
    for (const b of [...world.buildings.values()]) if (b.type !== 'core' && b.ownerKey === A.p.key) world.removeBuilding(b);
  };
  const place = (c: Client, type: Building['type'], t: { x: number; y: number }): Building => {
    game.handleMessage(c.s, { t: 'place', type, x: t.x, y: t.y });
    const b = world.buildingObjAt(t.x, t.y);
    assert(b && b.type === type, `place ${type}: ${lastToast(c)}`);
    return b;
  };
  const struct = (c: Client, b: Building, op: string, extra: Record<string, unknown> = {}) => game.handleMessage(c.s, { t: 'struct', id: b.id, op, ...extra });

  setDay();

  // ---------------------------------------------------------------- combat helpers (combat.ts calls them)

  check(`${tag} crit_eye / boss_slayer / bloodlust helpers`, ['critBonus', 'bossDamageMult', 'killHeal'], () => {
    reset(A.p, { crit_eye: 'SS', boss_slayer: 'SS', bloodlust: 'SS' });
    reset(B.p);
    assert(near(hooks.talentCritBonus(A.p), 0.16) && hooks.talentCritBonus(B.p) === 0, `crit ${hooks.talentCritBonus(A.p)}`);
    const boss = (Object.keys(MONSTERS) as MonsterKind[]).find((k) => MONSTERS[k].boss)!;
    const nestBoss = (Object.keys(MONSTERS) as MonsterKind[]).find((k) => MONSTERS[k].nestBoss)!;
    assert(near(hooks.talentBossMult(A.p, { kind: boss }), 1.4) && near(hooks.talentBossMult(A.p, { kind: nestBoss }), 1.4), 'boss mult');
    assert(hooks.talentBossMult(A.p, { kind: 'zombie' }) === 1 && hooks.talentBossMult(B.p, { kind: boss }) === 1, 'boss mult on non-boss / no talent');
    A.p.hp = 1;
    const healed = hooks.onTalentKill(game, A.p);
    assert(near(healed, A.p.eff.maxHp * 0.08) && near(A.p.hp, 1 + A.p.eff.maxHp * 0.08), `healed ${healed}`);
    B.p.hp = 1;
    assert(hooks.onTalentKill(game, B.p) === 0 && B.p.hp === 1, 'heal without talent');
    return `${boss}, ${nestBoss}`;
  });

  // ---------------------------------------------------------------- loot

  check(`${tag} scavenger / coin_finder: monster drops and coins; scroll_seeker value`, ['dropChanceMult', 'coinMult', 'scrollChanceMult'], () => {
    reset(A.p, { scavenger: 'SS', coin_finder: 'SS', scroll_seeker: 'SS' });
    reset(B.p);
    hooks.setTalentRandom(() => 0.6);
    const drops = [
      { item: 'raw_meat' as ItemId, qty: 1, chance: 0.5 },
      { item: 'coin' as ItemId, qty: 10 },
    ];
    const a = hooks.rollMonsterDrops(A.p, drops);
    const b = hooks.rollMonsterDrops(B.p, drops);
    assert(a.some((d) => d.item === 'raw_meat') && !b.some((d) => d.item === 'raw_meat'), `drop chance: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    assert(a.find((d) => d.item === 'coin')?.qty === 18 && b.find((d) => d.item === 'coin')?.qty === 10, `coins ${JSON.stringify(a)}`);
    assert(hooks.talentDropChance(A.p, 0.9) === 1, 'drop chance capped at 1');
    hooks.setTalentRandom(() => 0.1);
    assert(hooks.talentCoins(A.p, 3) === 6, `3 × 1.8 rounded at random: ${hooks.talentCoins(A.p, 3)}`); // 5.4 → 6 when rng < 0.4
    assert(near(A.p.eff.scrollChanceMult, 1.8), `scroll ${A.p.eff.scrollChanceMult}`);
  });

  // ---------------------------------------------------------------- XP

  check(`${tag} scholar (+ wanderer class): every XP gain ×`, ['xpMult'], () => {
    reset(A.p, { scholar: 'SS' });
    hooks.setTalentRandom(() => 0);
    assert(scaledXp(A.p, 100) === 132, `scaled ${scaledXp(A.p, 100)}`);
    const wand = hooks.xpGainMult({ look: A.p.look, eff: A.p.eff, power: { ...A.p.power, mods: { xp: CLASSES.wanderer.passive.mods!.xp } } });
    assert(near(wand, 1.32 * (1 + CLASSES.wanderer.passive.mods!.xp!)), `wanderer ${wand}`);
    const lvl = A.p.level;
    const xp0 = A.p.xp;
    A.p.level = 29;
    A.p.xp = 0;
    giveXp(game, A.p, 100);
    const got = A.p.xp;
    A.p.level = lvl;
    A.p.xp = xp0;
    refreshEffects(A.p);
    assert(got === 132, `giveXp gave ${got}`);
  });

  // ---------------------------------------------------------------- survival

  check(`${tag} camel / night_owl / waterproof: thirst, fatigue, wetness drain ×`, ['thirstMult', 'fatigueMult', 'wetMult'], () => {
    reset(A.p, { camel: 'SSS', night_owl: 'SSS', waterproof: 'SSS' });
    reset(B.p);
    placeAt(A.p, dry);
    placeAt(B.p, dry);
    game.weather.set('rain', false);
    vitals(20);
    const max = SURVIVAL_MAX;
    const dA = SURVIVAL_MAX - A.p.surv.thirst;
    const dB = SURVIVAL_MAX - B.p.surv.thirst;
    assert(dB > 0 && near(dA / SURVIVAL_MAX / (dB / SURVIVAL_MAX), 0.3, 0.01), `thirst ${fmt(dA)} vs ${fmt(dB)}`);
    const rA = REST_MAX - A.p.surv.rest;
    const rB = REST_MAX - B.p.surv.rest;
    assert(near(rB, (REST_MAX / REST_EMPTY_SEC) * 20, 0.01) && near(rA / rB, 0.3, 0.01), `rest ${fmt(rA)} vs ${fmt(rB)}`);
    assert(B.p.surv.wet > 0 && near(A.p.surv.wet / B.p.surv.wet, 0.2, 0.01), `wet ${fmt(A.p.surv.wet)} vs ${fmt(B.p.surv.wet)}`);
    game.weather.set('clear', false);
    void max;
  });

  check(`${tag} cold_blood: felt temperature + coldResist while cold, capped at 22 °C`, ['coldResist'], () => {
    reset(A.p, { cold_blood: 'F' });
    reset(B.p);
    placeAt(A.p, dry);
    placeAt(B.p, dry);
    game.weather.set('cold', false);
    vitals(0.5);
    assert(B.p.surv.feels < 22 && near(A.p.surv.feels - B.p.surv.feels, 1.5, 1e-6), `feels ${fmt(A.p.surv.feels)} vs ${fmt(B.p.surv.feels)}`);
    assert(hooks.feelsWithColdResist(21, effOf('cold_blood')) === 22 && hooks.feelsWithColdResist(30, effOf('cold_blood')) === 30, 'cap / warm');
    game.weather.set('clear', false);
  });

  check(`${tag} immune: sickness and infection chances ×`, ['illnessMult'], () => {
    reset(A.p, { immune: 'SSS' });
    reset(B.p);
    sv.setSurvivalRandom(() => 0.3);
    assert(!sv.rollSick(game, A.p, 0.5) && sv.rollSick(game, B.p, 0.5), 'rollSick');
    sv.setSurvivalRandom(() => INFECT_CHANCE * 0.5);
    assert(!sv.maybeInfect(game, A.p) && sv.maybeInfect(game, B.p), 'maybeInfect');
    reset(B.p);
  });

  check(`${tag} fisher: fishing wait ×`, ['fishTimeMult'], () => {
    if (!lake) return 'no lake on this map: skipped';
    reset(A.p, { fisher: 'SSS' });
    placeAt(A.p, lake);
    give(A.p, [['fishing_rod', 1]]);
    A.p.sel = slotOf(A.p, 'fishing_rod');
    sv.setSurvivalRandom(() => 0.5);
    game.handleMessage(A.s, { t: 'fish' });
    const f = A.p.surv.fishing;
    assert(f, `not fishing: ${lastToast(A)}`);
    const want = (FISH_MIN_SEC + 0.5 * (FISH_MAX_SEC - FISH_MIN_SEC)) * 0.4;
    assert(near(f.until - world.simTime, want, 1e-6), `wait ${fmt(f.until - world.simTime)} want ${fmt(want)}`);
    sv.stopFishing(game, A.p);
  });

  // ---------------------------------------------------------------- gathering, moving

  check(`${tag} lucky_gather: a gather hit pays double`, ['doubleGather'], () => {
    reset(A.p, { lucky_gather: 'SSS' });
    let spot: { x: number; y: number; id: string } | null = null;
    for (const n of world.nodes.values()) {
      if (n.kind !== 'tree' || n.hp < 6) continue;
      for (const [dx, dy] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) {
        const x = n.x + 0.5 + dx;
        const y = n.y + 0.5 + dy;
        if (spotFree(world, x, y) && !insideAnyClaim(cores, x, y)) spot = { x, y, id: n.id };
        if (spot) break;
      }
      if (spot) break;
    }
    assert(spot, 'no reachable tree');
    placeAt(A.p, spot);
    give(A.p, [['stone_axe', 1]]);
    A.p.sel = 0;
    hooks.setTalentRandom(() => 0);
    game.handleMessage(A.s, { t: 'gather', id: spot.id });
    const wood1 = countItem(A.p.inv, 'wood');
    // Without the talent the same hit gives half.
    setTalents(A.p, {});
    resetAction(A.p);
    game.handleMessage(A.s, { t: 'gather', id: spot.id });
    const wood2 = countItem(A.p.inv, 'wood') - wood1;
    assert(wood2 > 0 && wood1 === 2 * wood2, `double ${wood1} vs single ${wood2}: ${lastToast(A)}`);
  });

  check(`${tag} swift: the movement check allows × moveMult`, ['moveMult'], () => {
    reset(A.p, { swift: 'SSS' });
    assert(near(A.p.eff.moveMult, 1.16), `moveMult ${A.p.eff.moveMult}`);
    const step = PLAYER_SPEED * A.p.power.moveMult * 1.25 + 0.25 + 0.4; // over the base limit, under the talent one (+0.7)
    let from: { x: number; y: number; dx: number; dy: number } | null = null;
    outer: for (let ty = 4; ty < world.h - 4; ty++) {
      for (let tx = 4; tx < world.w - 4; tx++) {
        const x = tx + 0.5;
        const y = ty + 0.5;
        if (insideAnyClaim(cores, x, y)) continue;
        let ok = true;
        for (let k = 0; k <= 12 && ok; k++) ok = spotFree(world, x + (step * k) / 12, y);
        if (ok) {
          from = { x, y, dx: step, dy: 0 };
          break outer;
        }
      }
    }
    assert(from, 'no straight free line');
    const tryMove = (): boolean => {
      placeAt(A.p, from!);
      A.p.lastPosAt = performance.now() - 1000;
      const n = A.msgs.length;
      game.handleMessage(A.s, { t: 'pos', x: from!.x + from!.dx, y: from!.y });
      return !A.msgs.slice(n).some((m) => m.t === 'correct') && near(A.p.x, from!.x + from!.dx);
    };
    assert(tryMove(), 'move refused with swift');
    setTalents(A.p, {});
    assert(!tryMove(), 'move accepted without swift');
  });

  // ---------------------------------------------------------------- treasures

  check(`${tag} treasure_sense / quick_hands: chest sight range and opening time`, ['treasureRange', 'treasureOpenMult'], () => {
    reset(A.p, { treasure_sense: 'SSS', quick_hands: 'SSS' });
    const chest = game.treasures.toSave().chests[0];
    assert(chest, 'no chests');
    const cx = chest.x + 0.5;
    const cy = chest.y + 0.5;
    A.p.x = cx + TREASURE_SEE_RANGE + 2;
    A.p.y = cy;
    const seen = game.treasures.visibleTo(A.p).some((t) => t.id === chest.id);
    setTalents(A.p, {});
    const seenBase = game.treasures.visibleTo(A.p).some((t) => t.id === chest.id);
    assert(seen && !seenBase, `seen ${seen} / ${seenBase}`);
    setTalents(A.p, { quick_hands: 'SSS' });
    A.p.x = cx + 1;
    A.p.y = cy;
    const n = A.msgs.length;
    game.handleMessage(A.s, { t: 'treasureOpen', id: chest.id });
    const op = A.msgs.slice(n).find((m): m is Extract<S2C, { t: 'opening' }> => m.t === 'opening');
    assert(op && near(op.dur, TREASURE_OPEN_SEC * 0.3, 0.01), `opening ${JSON.stringify(op)}: ${lastToast(A)}`);
    game.treasures.onPlayerDamaged(A.p); // cancel the channel
  });

  // ---------------------------------------------------------------- crafting, upgrades

  check(`${tag} thrifty: a free craft keeps the ingredients; artisan shifts the rarity weights`, ['craftRefund', 'craftRarity'], () => {
    reset(A.p, { thrifty: 'SS', artisan: 'SS' });
    standHome(A);
    give(A.p, [['fiber', 12]]);
    const bench = world.addBuilding('workbench', Math.floor(A.p.x) + 1, Math.floor(A.p.y) + 1, A.p.name);
    hooks.setTalentRandom(() => 0);
    game.handleMessage(A.s, { t: 'craft', recipe: 'bandage' });
    assert(countItem(A.p.inv, 'bandage') === 1 && countItem(A.p.inv, 'fiber') === 12, `free craft: ${countItem(A.p.inv, 'fiber')} fiber, ${lastToast(A)}`);
    hooks.setTalentRandom(() => 0.99);
    game.handleMessage(A.s, { t: 'craft', recipe: 'bandage' });
    assert(countItem(A.p.inv, 'bandage') === 2 && countItem(A.p.inv, 'fiber') === 6, 'paid craft');
    world.removeBuilding(bench);
    const w = craftRarityWeights(CRAFT_RARITY_WEIGHTS, A.p.eff.craftRarity);
    assert(A.p.eff.craftRarity === 8 && w[0] < CRAFT_RARITY_WEIGHTS[0] && w[2] > CRAFT_RARITY_WEIGHTS[2] && w[3] > CRAFT_RARITY_WEIGHTS[3], `weights ${w}`);
    return `weights ${w.join('/')}`;
  });

  check(`${tag} smith: item upgrade cost ×`, ['upgradeCostMult'], () => {
    reset(A.p, { smith: 'SSS' });
    standHome(A);
    clearStructures();
    const wb = freeTiles(ha)[0];
    world.addBuilding('workbench', wb.x, wb.y, A.p.name); // build mode: upgrades need an own workbench (or a smith NPC)
    give(A.p, [['stone_axe', 1], ['wood', 100], ['stone', 100], ['coin', 100]]);
    const want = itemUpgradeCostFor(1, 'stone_axe', A.p.eff);
    assert(want.wood === Math.ceil(itemUpgradeCost(1).wood! * 0.4), JSON.stringify(want));
    game.handleMessage(A.s, { t: 'itemUpgrade', slot: slotOf(A.p, 'stone_axe') });
    assert(A.p.inv[slotOf(A.p, 'stone_axe')]?.lvl === 1, `not upgraded: ${lastToast(A)}`);
    assert(countItem(A.p.inv, 'wood') === 100 - want.wood! && countItem(A.p.inv, 'coin') === 100 - want.coin!, `paid ${100 - countItem(A.p.inv, 'wood')} wood`);
  });

  // ---------------------------------------------------------------- structures, farming

  check(`${tag} cook: campfire processing ×`, ['processTimeMult'], () => {
    reset(A.p, { cook: 'SSS' });
    standHome(A);
    clearStructures();
    give(A.p, [['wood', 30], ['stone', 10], ['raw_meat', 2]]);
    const fire = place(A, 'campfire', freeTiles(ha)[0]);
    struct(A, fire, 'put', { slot: slotOf(A.p, 'wood'), qty: 5, as: 'fuel' });
    struct(A, fire, 'put', { slot: slotOf(A.p, 'raw_meat'), qty: 2, as: 'in' });
    stepStructures(game, 4); // 8 s recipe: 4 / 0.36 = 11 s with the talent
    assert(fire.proc?.out?.item === 'cooked_meat' && fire.proc.out.qty === 1, `with cook: ${JSON.stringify(fire.proc)} ${lastToast(A)}`);
    setTalents(A.p, {});
    stepStructures(game, 4);
    assert(fire.proc?.out?.qty === 1, `without cook: ${JSON.stringify(fire.proc)}`);
    clearStructures();
  });

  check(`${tag} green_thumb / irrigator / harvester / seed_saver: farming`, ['cropGrowMult', 'waterDurMult', 'harvestMult', 'seedReturn'], () => {
    reset(A.p, { green_thumb: 'SS', irrigator: 'SS', harvester: 'SS', seed_saver: 'SS' });
    standHome(A);
    clearStructures();
    learnBlueprint(A.p, 'farm_plot');
    give(A.p, [['wood', 10], ['fiber', 10], ['carrot_seed', 1], ['water', 2]]);
    const plot = place(A, 'farm_plot', freeTiles(ha)[0]);
    struct(A, plot, 'plant', { slot: slotOf(A.p, 'carrot_seed') });
    struct(A, plot, 'water', { slot: slotOf(A.p, 'water') });
    assert(near(plot.proc?.water ?? 0, PLOT_WATER_SEC * 2.2), `water ${plot.proc?.water}`);
    stepStructures(game, 100);
    const crop = cropOf('carrot_seed')!;
    assert(near(plot.proc?.grow ?? 0, (100 / crop.growSec) * 1.64, 1e-6), `grow ${plot.proc?.grow}`);
    plot.proc!.grow = 1;
    hooks.setTalentRandom(() => 0.1);
    struct(A, plot, 'harvest');
    const n = countItem(A.p.inv, 'carrot');
    // min 2 (rng 0.1 → min) × 1.8 = 3.6 → 4 (rng 0.1 < 0.6); seed 0.1 < 0.6 + 0.4.
    assert(n === 4 && countItem(A.p.inv, 'carrot_seed') === 1, `harvest ${n} carrots, ${countItem(A.p.inv, 'carrot_seed')} seeds: ${lastToast(A)}`);
    // seed_saver alone: a roll above the base chance still returns the seed.
    setTalents(A.p, { seed_saver: 'F' });
    struct(A, plot, 'plant', { slot: slotOf(A.p, 'carrot_seed') });
    plot.proc!.grow = 1;
    hooks.setTalentRandom(() => crop.seedChance + 0.02);
    struct(A, plot, 'harvest');
    assert(countItem(A.p.inv, 'carrot_seed') === 1, 'seed_saver F did not return the seed');
    clearStructures();
  });

  // ---------------------------------------------------------------- shop, market

  check(`${tag} bargainer / merchant: trader prices`, ['shopBuyMult', 'shopSellMult'], () => {
    reset(A.p, { bargainer: 'SSS', merchant: 'SSS' });
    for (const it of ['wood', 'stone', 'bandage', 'water'] as ItemId[]) {
      const base = traderBasePrice(it)!;
      for (const stock of [0, 5, 20]) {
        assert(traderSellTotal(base, stock, 20, 1, A.p.eff.shopSellMult) < traderBuyTotal(base, stock, 20, 1, A.p.eff.shopBuyMult), `sell < buy for ${it} at ${stock}`);
      }
    }
    // Economy round: at a trader NPC (traders.ts), full stock.
    const npc = atTrader(game, A.p, 'bandage');
    const max = game.traders.info(npc)!.goods.find((g) => g.item === 'bandage')!.max;
    const base = traderBasePrice('bandage')!;
    give(A.p, [['coin', 100]]);
    game.handleMessage(A.s, { t: 'shopBuy', item: 'bandage', qty: 1, npc });
    const paid = 100 - countItem(A.p.inv, 'coin');
    assert(paid === traderBuyTotal(base, max, max, 1, A.p.eff.shopBuyMult) && paid < traderBuyTotal(base, max, max, 1), `paid ${paid}: ${lastToast(A)}`);
    const stock = game.traders.stockOf(npc, 'bandage')!;
    game.handleMessage(A.s, { t: 'shopSell', item: 'bandage', qty: 1, npc });
    const back = countItem(A.p.inv, 'coin') - (100 - paid);
    assert(back === traderSellTotal(base, stock, max, 1, A.p.eff.shopSellMult) && back > traderSellTotal(base, stock, max, 1), `sold for ${back}`);
    return `bandage ${paid} / ${back} (base ${base})`;
  });

  check(`${tag} stall_keeper: more open market orders`, ['marketSlots'], () => {
    reset(A.p, { stall_keeper: 'E' });
    assert(marketOrderLimit(A.p.eff) === MARKET_MAX_LISTINGS + 2, `limit ${marketOrderLimit(A.p.eff)}`);
    give(A.p, [['wood', 50]]);
    for (let i = 0; i < MARKET_MAX_LISTINGS + 3; i++) game.handleMessage(A.s, { t: 'marketPost', give: { item: 'wood', qty: 1 }, want: { item: 'stone', qty: 1 } });
    const posted = 50 - countItem(A.p.inv, 'wood');
    assert(posted === MARKET_MAX_LISTINGS + 2, `posted ${posted}: ${lastToast(A)}`);
  });

  check(`${tag} no server errors logged`, [], () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.join('\n'));
  });
}

// Every round B field exists in talentEffects and differs from the no-talent value at some talent.
const base = talentEffects({}, 1);
const ROUND_B: (keyof TalentEffects)[] = [
  'critBonus', 'killHeal', 'bossDamageMult', 'fishTimeMult', 'doubleGather', 'treasureRange', 'dropChanceMult', 'coinMult',
  'scrollChanceMult', 'thirstMult', 'fatigueMult', 'coldResist', 'illnessMult', 'craftRefund', 'upgradeCostMult', 'craftRarity',
  'processTimeMult', 'moveMult', 'treasureOpenMult', 'wetMult', 'xpMult', 'cropGrowMult', 'harvestMult', 'seedReturn',
  'waterDurMult', 'shopBuyMult', 'shopSellMult', 'marketSlots',
];
check('every round B field is moved by some talent', [], () => {
  const moved = new Set<string>();
  for (const id of TALENT_ORDER) {
    const e = effOf(id);
    for (const f of ROUND_B) if (e[f] !== base[f]) moved.add(f);
  }
  const missing = ROUND_B.filter((f) => !moved.has(f));
  assert(!missing.length, `not moved: ${missing.join(', ')}`);
  return `${ROUND_B.length} fields (+ digger in gatherBonus)`;
});
check('digger: +1 gather power on sand and clay per rank', [], () => {
  const e = effOf('digger', 'C');
  assert(e.gatherBonus.sand === 4 && e.gatherBonus.clay === 4 && e.gatherBonus.tree === 0, JSON.stringify(e.gatherBonus));
});

const seeds = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const t0 = Date.now();
for (const seed of seeds.length ? seeds : [2024, 7]) testSeed(seed);
const notCovered = ROUND_B.filter((f) => !covered.has(f));
if (notCovered.length) {
  failed++;
  failures.push(`fields without a passing check: ${notCovered.join(', ')}`);
}
out(`\n${passed} passed, ${failed} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (failures.length) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
