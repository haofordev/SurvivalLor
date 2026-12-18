/**
 * Open-world rules (build mode, atlas 2026-12-18): building / demolish / repair, doors, night raids on player walls,
 * HUD alerts, no night fog, the days 1–2 safe zone (limited hunters, every monster near joins the chase, back inside
 * the red ring = safe), night stalkers, boss skills (world boss and the lair boss kind nest_lord), bow damage.
 * No network, no ports: the real server modules run headless inside a Game with fake sockets (like test-world.ts),
 * and time is stepped by hand (beats + monsters), so a run is reproducible.
 *
 *   npx tsx scripts/test-rules.ts            (from server/; or: npm run test-rules -w server)
 *   npx tsx scripts/test-rules.ts 7 99       (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-rules.ts  (also print the server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BOSS_LEASH,
  BOSS_RETURN_HEAL_PER_SEC,
  BOSS_SKILLS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  HIT_STAMINA_COST,
  HUNTERS_PER_TRIP_BASE,
  HUNTER_REFILL_SEC,
  HUNT_ALERT_RANGE,
  INV_SIZE,
  ITEMS,
  MONSTERS,
  NODES,
  STARTER_TOOLS,
  BUILDINGS,
  BUILD_LIMIT,
  BUILD_RANGE,
  DEMOLISH_REFUND,
  HOME_CLAIM_RADIUS,
  RAID_BUILDING_HITS,
  REPAIR_COST_FRACTION,
  SAFE_RADIUS,
  adjustedBuildCost,
  canPlaceOnTile,
  insideAnyClaim,
  raidBuildingDamage,
  repairCost,
  type BuildingType,
  tileBlocked,
  playerHitDamage,
  COMBAT,
  HIT_RANGE,
  MONSTER_SCALING,
  SKILLS,
  SKILL_GCD_SEC,
  critChance,
  monsterHitOnPlayer,
  monsterWindup,
  moveCircle,
  weaponStats,
  type ClassId,
  type SkillId,
  RAID_MARK_SEC,
  TRADE_IDLE_SEC,
  TRADE_INVITE_SEC,
  TRADE_MAX_QTY,
  addItem,
  addSlot,
  applyTrade,
  circleBlocked,
  countAtLevel,
  countItem,
  craftOnce,
  craftOnceItems,
  emptyInventory,
  holdsOffer,
  mergeOffer,
  ownsItem,
  gatherPower,
  gatherPowerWith,
  gearDefMult,
  hitDamage,
  houseDist,
  isNight,
  monsterScale,
  nightStalkers,
  talentEffects,
  healAmount,
  BOSS_CC_MULT,
  BOSS_STUN_AS_SLOW,
  CC_DR_STEPS,
  CC_DR_WINDOW_SEC,
  CLASS_CHANGE_COMBAT_SEC,
  CLASS_PASSIVES,
  CRAFT_RARITY_WEIGHTS,
  MAGIC_BASE_DAMAGE,
  RARITIES,
  STATUS_DOT_STACKS,
  applyRoll,
  armorMult,
  attrPointsForLevel,
  CLASS_SCROLLS,
  STORY,
  computePower,
  isPlainSlot,
  sanitizeRarity,
  typeMult,
  hpMax,
  staminaMax,
  SURVIVAL_MAX,
  warriorCrowdBonus,
  withPower,
  xpToNext,
  type Inventory,
  type ItemId,
  type MonsterKind,
  type S2C,
  type Slot,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';
import type { Building } from '../src/world';

// ---------------------------------------------------------------- Environment (before server modules load)

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-rules-'));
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
const { damageBuilding, damageMonster, damagePlayer, monsterHitsPlayer, setCritRandom, VAMPIRIC_HEAL } = await import('../src/combat');
const { applyStatus, monsterDisabled, monsterMoveMult, PLAYER_CC_AS_SLOW, tauntTarget, tickMonsterStatus, tickPlayerStatus } = await import('../src/status');
const { sanitizeSlots } = await import('../src/util');
// No random crits unless a test asks for them (exact damage numbers).
setCritRandom(() => 1);
(await import('../src/monsterai')).setTierRandom(() => 1);
const { PATH_GOAL, createPlayer, findFreeSpot, playerFromSave, playerToSave, refreshEffects, refreshPower, spotFree, updateVitals } = await import('../src/players');
const refreshPowerT = refreshPower;
const { giveStarterTools } = await import('../src/starter');
const { bossRage, resetBossSkills, startBossSkill, tickBossSkills } = await import('../src/bossSkills');
const { giveXp } = await import('../src/xp');
const { generateMap, mulberry32 } = await import('../src/mapgen');
const { placementError, removeBuilding, repairCostFor, builtCount } = await import('../src/buildings');
const { alertsFor } = await import('../src/alerts');
const { monsterState, separateMonsters } = await import('../src/monsters');

// ---------------------------------------------------------------- Reporting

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

const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : String(n));

interface WantOpts {
  crit?: boolean;
  upgrade?: number;
  /** Damage type (default melee). */
  type?: 'melee' | 'ranged' | 'magic';
  /** Monsters within the warrior's crowd radius (default 1: no bonus). */
  near?: number;
  rarity?: 0 | 1 | 2 | 3 | 4 | 5;
  armor?: number;
  statusMult?: number;
}

/** Sets the class of a test player and refreshes its power (keeps its skills; tests set those themselves). */
function setCls(p: Player, cls: Player['cls']): void {
  p.cls = cls;
  refreshPowerT(p);
}

/** The expected damage of one hit of `p` (full pipeline with its class power), for tests. */
function wantHit(p: Player, base: number, skillMult = 1, o: WantOpts = {}): number {
  return playerHitDamage({
    base,
    rarity: o.rarity ?? 0,
    upgrade: o.upgrade ?? 0,
    strengthMult: p.eff.damageMult,
    classMult: typeMult(p.power, o.type ?? 'melee') * (1 + warriorCrowdBonus(p.cls, o.near ?? 1)),
    gearAtk: p.power.atk,
    skillMult,
    statusMult: o.statusMult ?? 1,
    armor: o.armor ?? 0,
    pen: p.power.pen,
    crit: !!o.crit,
    critMult: p.power.critMult,
  });
}

// ---------------------------------------------------------------- Helpers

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

function setNight(game: Game, night: boolean): void {
  const df = game.dayFraction;
  game.world.t = night ? (df + 1) / 2 : df / 2;
  assert(isNight(game.world.t, df) === night, 'setNight');
}

/** Steps the parts of the tick these rules live in (beats, monsters) by `sec` seconds of open-world time. */
function sim(game: Game, sec: number, dt = 0.05): void {
  for (let t = 0; t < sec - 1e-9; t += dt) {
    game.world.simTime += dt;
    game.beats.update(dt);
    game.mobs.update(dt);
  }
}

/** A free spot for a player whose distance from core `b` is in [dMin, dMax], outside every other claim. */
function spotAround(game: Game, b: Building, dMin: number, dMax: number, avoid?: { x: number; y: number; r: number }): { x: number; y: number } {
  const world = game.world;
  const cx = b.x + 0.5;
  const cy = b.y + 0.5;
  for (let k = 0; k < 400; k++) {
    const ang = (k * 2.399963) % (Math.PI * 2);
    const d = dMin + ((k * 0.618034) % 1) * (dMax - dMin);
    const x = Math.floor(cx + Math.cos(ang) * d) + 0.5;
    const y = Math.floor(cy + Math.sin(ang) * d) + 0.5;
    if (!world.inBounds(Math.floor(x), Math.floor(y)) || !spotFree(world, x, y)) continue;
    const dh = houseDist(b, x, y);
    if (dh < dMin || dh > dMax) continue;
    if (insideAnyClaim([...world.byType('core')].filter((c) => c.id !== b.id), x, y)) continue; // inside some other claim
    if (avoid && Math.hypot(x - avoid.x, y - avoid.y) < avoid.r) continue;
    return { x, y };
  }
  throw new CheckError(`no free spot ${dMin}..${dMax} from ${b.owner}'s house`);
}

/** Adds a monster on a free tile near (x, y). */
function addMonster(game: Game, kind: MonsterKind, x: number, y: number, opts: Parameters<Game['mobs']['add']>[3] = {}): Monster {
  const r = MONSTERS[kind].radius ?? 0.35;
  const spot = findFreeSpot(game.world, x, y, 6, r, true);
  assert(spot, `no free spot for a ${kind} near ${fmt(x)},${fmt(y)}`);
  return game.mobs.add(kind, spot.x, spot.y, opts);
}

function hold(p: Player, item: ItemId, extra: [ItemId, number][] = []): void {
  p.inv = emptyInventory(INV_SIZE);
  addItem(p.inv, item, 1);
  for (const [it, q] of extra) addItem(p.inv, it, q);
  p.sel = 0;
}

/** Sends a hit as if the cooldown and stamina allowed it. */
function hit(game: Game, c: Client, id: string): void {
  c.p.lastHitAt = -1e9;
  c.p.stamina = c.p.eff.maxStamina;
  game.handleMessage(c.s, { t: 'hit', id });
}

function heal(p: Player): void {
  p.dead = false;
  p.hp = p.eff.maxHp;
}

/** Banners sent to the client since `from` (message index), plus the ones still queued (banners are rate-limited). */
function banners(c: Client, from = 0): string[] {
  const sent = c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'banner' }> => m.t === 'banner').map((m) => m.text);
  return [...sent, ...c.s.bannerQ.map((b) => b.text)];
}

// ---------------------------------------------------------------- Tests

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
  game.openWorld('test-rules');
  A.p = A.s.player!;
  B.p = B.s.player!;
  // RPG overhaul 2026-12-18: hits need a class; the older tests play a warrior (want() applies its power).
  for (const c of [A, B]) {
    c.p.cls = 'warrior';
    refreshEffects(c.p);
    heal(c.p);
  }
  const ha = game.houses.houseOf(A.p.key)!;
  const hb = game.houses.houseOf(B.p.key)!;
  assert(ha && hb, 'players have no houses');
  const reset = () => {
    game.monsters.clear();
    game.projectiles.clear();
    setCritRandom(() => 1);
    for (const c of [A, B]) {
      refreshEffects(c.p); // undoes bigHp()
      heal(c.p);
      c.s.bannerQ.length = 0;
    }
  };
  /** A huge max hp (cached eff only, reset() undoes it), so the per-hit cap (COMBAT.hitCapFraction) stays out of the way. */
  const bigHp = (p: Player) => {
    p.eff = { ...p.eff, maxHp: 1e7 };
  };
  // ---- Vitals by level (2026-12-17: 10 × level, was 100 for everyone)
  check(`${tag} vitals: hp 40 + 10 × level, stamina 40 + 5 × level, hunger fixed SURVIVAL_MAX (+ talents); level up raises hp / stamina; drain and regen scale with the max`, () => {
    reset();
    setNight(game, false);
    const p = A.p;
    const saved = { level: p.level, xp: p.xp, talents: p.talents };
    try {
      p.talents = {};
      p.level = 1;
      p.xp = 0;
      refreshEffects(p);
      const t1 = talentEffects({}, 1);
      // RPG overhaul: the class power (VIT / END) multiplies max hp / stamina on top (withPower).
      const e1 = withPower(t1, p.power);
      assert(hpMax(1) === 50 && hpMax(2) === 60 && hpMax(30) === 340 && staminaMax(1) === 45 && staminaMax(30) === 190, `hpMax ${hpMax(1)} ${hpMax(30)} staminaMax ${staminaMax(1)} ${staminaMax(30)}`);
      assert(p.eff.maxHunger === SURVIVAL_MAX && p.eff.maxHp === e1.maxHp && p.eff.maxStamina === e1.maxStamina, `level 1 eff ${p.eff.maxHp}/${p.eff.maxHunger}/${p.eff.maxStamina}`);
      assert(t1.maxHp === 50 && t1.maxStamina === 45, `no talents: ${t1.maxHp} hp ${t1.maxStamina} stamina`);
      assert(HIT_STAMINA_COST === 1, `hit cost ${HIT_STAMINA_COST}`);
      // Level up: max hp +10, max stamina +5, current values rise by as much; hunger max stays SURVIVAL_MAX.
      p.hp = p.eff.maxHp - 3;
      p.hunger = 4;
      p.stamina = 2;
      giveXp(game, p, xpToNext(1));
      const e2: ReturnType<typeof talentEffects> = p.eff; // fresh type: TS still narrows p.eff.maxHunger
      const w2 = withPower(talentEffects({}, 2), p.power);
      assert(p.level === 2 && e2.maxHunger === SURVIVAL_MAX && e2.maxHp === w2.maxHp && e2.maxHp >= e1.maxHp + 10 && e2.maxStamina === w2.maxStamina, `level ${p.level}: ${e2.maxHp}/${e2.maxHunger}/${e2.maxStamina}`);
      const dSt = e2.maxStamina - e1.maxStamina;
      assert(Math.abs(p.hp - (p.eff.maxHp - 3)) < 1e-9 && Math.abs(p.hunger - 4) < 1e-9 && Math.abs(p.stamina - (2 + dSt)) < 1e-9, `after level up ${p.hp}/${p.hunger}/${p.stamina}`);
      // Hunger empties in 12 minutes at every level (hungerMult 1 unless the innate is iron_stomach).
      p.hunger = p.eff.maxHunger;
      updateVitals(game, 60);
      const want = p.eff.maxHunger * (1 - (60 / 720) * p.eff.hungerMult);
      assert(Math.abs(p.hunger - want) < 1e-6, `hunger after 60 s ${fmt(p.hunger, 3)}, want ${fmt(want, 3)}`);
      // HP regen 0.5% of max per second above half hunger; none at or below half.
      world.simTime += 100;
      p.lastDamageSim = world.simTime - 10;
      p.hp = 1;
      p.hunger = p.eff.maxHunger;
      updateVitals(game, 1);
      const regen = p.hp - 1;
      assert(Math.abs(regen - p.eff.maxHp * 0.005 * p.eff.regenMult) < 1e-6, `regen ${regen}`);
      p.hp = 1;
      p.hunger = p.eff.maxHunger * 0.5;
      updateVitals(game, 1);
      assert(p.hp === 1, `regen at half hunger: ${p.hp}`);
      // Starving: 1% of max hp per second.
      p.hp = p.eff.maxHp;
      p.hunger = 0;
      updateVitals(game, 1);
      assert(Math.abs(p.eff.maxHp - p.hp - p.eff.maxHp * 0.01) < 1e-6, `starve ${p.eff.maxHp - p.hp}`);
      // A hit costs HIT_STAMINA_COST: level 2 without endurance gets 20 hits from full.
      const tree = [...world.nodes.values()].find((n) => n.kind === 'tree')!;
      p.x = tree.x + 0.5 + 1.2;
      p.y = tree.y + 0.5;
      hold(p, 'stone_axe'); // trees need an axe since 2026-12-17
      p.stamina = 5;
      p.lastHitAt = -1e9;
      game.handleMessage(A.s, { t: 'hit', id: tree.id });
      assert(Math.abs(p.stamina - (5 - HIT_STAMINA_COST)) < 1e-9, `stamina after a hit ${p.stamina}`);
      return `level 1 ${e1.maxHp}/${SURVIVAL_MAX}/${e1.maxStamina}, level 2 ${p.eff.maxHp}/${p.eff.maxHunger}/${p.eff.maxStamina}`;
    } finally {
      p.level = saved.level;
      p.xp = saved.xp;
      p.talents = saved.talents;
      refreshEffects(p);
      heal(p);
      p.hunger = p.eff.maxHunger;
      p.stamina = p.eff.maxStamina;
    }
  });

  // ---- Direct trade timers (Date.now shifted by hand; the trade flows themselves are in smoke-trade.ts)
  check(`${tag} trade: an invite expires after ${TRADE_INVITE_SEC}s; a trade with no change for ${TRADE_IDLE_SEC}s is cancelled`, () => {
    const realNow = Date.now;
    let shift = 0;
    Date.now = () => realNow() + shift;
    try {
      const last = <K extends S2C['t']>(c: Client, t: K) => c.msgs.filter((m): m is Extract<S2C, { t: K }> => m.t === t).at(-1);
      A.msgs.length = 0;
      B.msgs.length = 0;
      game.handleMessage(A.s, { t: 'tradeInvite', name: 'Bob' });
      const inv1 = last(B, 'tradeInvite');
      assert(inv1 && inv1.from === 'alice', `bob got ${JSON.stringify(inv1)}`); // the name is case-insensitive
      shift += (TRADE_INVITE_SEC + 2) * 1000;
      game.trades.update();
      const expired = A.msgs.find((m) => m.t === 'toast' && /hết hạn/.test(m.text));
      assert(expired, 'no expiry toast for the inviter');
      game.handleMessage(B.s, { t: 'tradeAccept', id: inv1.id });
      assert(!last(B, 'trade') && !game.trades.trading('bob'), 'an expired invite opened a trade');
      game.handleMessage(A.s, { t: 'tradeInvite', name: 'bob' });
      const inv2 = last(B, 'tradeInvite');
      assert(inv2 && inv2.id !== inv1.id, 'second invite missing');
      game.handleMessage(B.s, { t: 'tradeAccept', id: inv2.id });
      assert(last(A, 'trade')?.trade?.with === 'bob' && last(B, 'trade')?.trade?.with === 'alice', 'trade not opened for both');
      shift += (TRADE_IDLE_SEC - 5) * 1000;
      game.trades.update();
      assert(game.trades.trading('alice'), 'cancelled before the idle time');
      shift += 10_000;
      game.trades.update();
      assert(!game.trades.trading('alice') && !game.trades.trading('bob'), 'idle trade still open');
      assert(last(A, 'trade')?.trade === null && last(B, 'trade')?.trade === null, 'no trade: null after the idle cancel');
      const idle = B.msgs.find((m) => m.t === 'toast' && /quá lâu/.test(m.text));
      assert(idle, 'no idle toast');
      return `"${expired.t === 'toast' ? expired.text : ''}"; "${idle.t === 'toast' ? idle.text : ''}"`;
    } finally {
      Date.now = realNow;
    }
  });

  // ---- Tools (2026-12-17): trees and rocks need their tool; every character gets a free axe and pickaxe.
  check(`${tag} tools: trees and rocks need their tool (bare hands, weapons refused with a hint, nothing spent); bushes with anything`, () => {
    reset();
    setNight(game, false);
    assert(gatherPower(null, 'tree') === 0 && gatherPower(null, 'rock') === 0 && gatherPower(null, 'bush') === 1, 'bare hands');
    assert(gatherPower('stone_sword', 'tree') === 0 && gatherPower('stone_axe', 'rock') === 0 && gatherPower('stone_pickaxe', 'tree') === 0, 'wrong tools gather');
    assert(gatherPower('stone_axe', 'tree') === 3 && gatherPower('stone_pickaxe', 'rock') === 3 && gatherPower('spear', 'bush') === 1, 'right tools');
    const lumber = talentEffects({ lumberjack: 'D' }, 5);
    assert(gatherPowerWith(null, 'tree', lumber) === 0, 'the lumberjack talent let bare hands chop');
    assert(gatherPowerWith('stone_axe', 'tree', lumber, 2) === 3 + 2 + 3, `axe +2 with lumberjack 3: ${gatherPowerWith('stone_axe', 'tree', lumber, 2)}`);
    const tree = [...world.nodes.values()].find((n) => n.kind === 'tree' && n.hp === NODES.tree.maxHp && !game.houses.nearAnyHouse(n.x + 0.5, n.y + 0.5, 2));
    assert(tree, 'no full tree away from houses');
    const spot = findFreeSpot(world, tree.x + 0.5, tree.y + 1.5, 2);
    assert(spot && Math.hypot(spot.x - tree.x - 0.5, spot.y - tree.y - 0.5) <= 1.9, 'no spot next to the tree');
    A.p.x = spot.x;
    A.p.y = spot.y;
    const notes: string[] = [];
    for (const item of [null, 'stone_sword', 'stone_pickaxe'] as (ItemId | null)[]) {
      if (item) hold(A.p, item);
      else A.p.inv = emptyInventory(INV_SIZE);
      A.p.lastHitToastAt = -1e9;
      const mark = A.msgs.length;
      hit(game, A, tree.id);
      assert(tree.hp === NODES.tree.maxHp, `${item ?? 'bare hands'} damaged the tree`);
      assert(A.p.stamina === A.p.eff.maxStamina, `${item ?? 'bare hands'} spent stamina on a refused hit`);
      const t = A.msgs.slice(mark).find((m) => m.t === 'toast' && /Tay không không chặt cây được: cầm 🪓 Rìu đá/.test(m.text));
      assert(t && t.t === 'toast', `no tool hint for ${item ?? 'bare hands'}`);
      if (!item) notes.push(`"${t.text}"`);
    }
    hold(A.p, 'stone_axe');
    hit(game, A, tree.id);
    const power = gatherPowerWith('stone_axe', 'tree', A.p.eff, 0);
    assert(tree.hp === NODES.tree.maxHp - power && countItem(A.p.inv, 'wood') === power, `axe: tree hp ${tree.hp}, wood ${countItem(A.p.inv, 'wood')}`);
    notes.push(`axe took ${power}`);
    return notes.join('; ');
  });

  check(`${tag} starter kit: ${STARTER_TOOLS.join(' + ')} once per character, skipping owned ones; a full bag waits; saved`, () => {
    for (const c of [A, B]) assert(c.p.kit, `${c.p.name} entered without the kit flag`);
    const fresh = () => createPlayer(`kit${Math.random()}`, 'kit', 10, 10);
    const p1 = fresh();
    assert(!p1.kit && countItem(p1.inv, 'stone_axe') === 0, 'a new character starts with tools before entering');
    const g1 = giveStarterTools(p1, []);
    assert(g1.given.join() === STARTER_TOOLS.join() && p1.kit && !g1.full, `given ${g1.given.join()}`);
    assert(p1.inv[0]?.item === 'stone_axe' && p1.inv[1]?.item === 'stone_pickaxe', `hotbar ${p1.inv[0]?.item} ${p1.inv[1]?.item}`);
    assert(!giveStarterTools(p1, []).given.length && countItem(p1.inv, 'stone_axe') === 1, 'given twice');
    const p2 = fresh();
    addItem(p2.inv, 'stone_axe', 1);
    assert(giveStarterTools(p2, []).given.join() === 'stone_pickaxe', 'gave an axe to a character that had one');
    const p3 = fresh();
    assert(giveStarterTools(p3, ['stone_pickaxe']).given.join() === 'stone_axe', 'gave a pickaxe that was in house storage');
    const p4 = fresh();
    for (let i = 0; i < INV_SIZE; i++) p4.inv[i] = { item: 'wood', qty: 9999 };
    const g4 = giveStarterTools(p4, []);
    assert(g4.full && !p4.kit && !g4.given.length, 'a full bag got the kit');
    const save = JSON.parse(JSON.stringify(playerToSave(p1)));
    assert(save.kit === true && playerFromSave('x', save, world).kit, 'kit not saved');
    delete save.kit;
    assert(!playerFromSave('x', save, world).kit, 'an old save (no kit) counts as having it');
    return `given ${g1.given.join(', ')}`;
  });

  // ---- Boss skills (2026-12-17, bossSkills.ts): unit steps on the world boss, then the lair boss kind (nest_lord) through its AI.
  check(`${tag} boss skills: slam / charge / rock throw land after their warning on who stays; dodged by leaving; summons and rage at their HP; heals walking home`, () => {
    reset();
    setNight(game, false);
    game.boss.forceSpawn();
    const g = game.boss.current();
    assert(g, 'no world boss');
    const sk = BOSS_SKILLS.guardian!;
    bigHp(A.p);
    const hitOf = (mult: number) => MONSTERS.guardian.damage * g.dmgMult * mult * A.p.eff.damageTakenMult * gearDefMult(A.p.power.def);
    /** A free spot at dMin..dMax from the boss (with `line`: a straight walkable line from the boss to it). */
    const around = (dMin: number, dMax: number, line = true) => {
      for (let k = 0; k < 400; k++) {
        const ang = (k * 2.399963) % (Math.PI * 2);
        const d = dMin + ((k * 0.618034) % 1) * (dMax - dMin);
        const x = g.x + Math.cos(ang) * d;
        const y = g.y + Math.sin(ang) * d;
        if (!spotFree(world, x, y) || game.houses.nearAnyHouse(x, y, 1)) continue;
        let clear = true;
        for (let f = 0; line && f <= 1 && clear; f += 0.05) clear = !circleBlocked(world, g.x + (x - g.x) * f, g.y + (y - g.y) * f, 0.95, true);
        if (clear) return { x, y };
      }
      throw new CheckError(`no clear spot ${dMin}..${dMax} from the boss`);
    };
    const place = (s: { x: number; y: number }) => {
      A.p.x = s.x;
      A.p.y = s.y;
    };
    const dist = () => Math.hypot(A.p.x - g.x, A.p.y - g.y);
    const telegraphs = (from: number) => A.msgs.slice(from).filter((m) => m.t === 'fx' && m.kind === 'telegraph');
    const step = () => {
      world.simTime += 0.05;
      return tickBossSkills(game, g, [A.p], 0.05);
    };
    /** Lets `sec` of fight time pass with nothing in range (a pause over FIGHT_GAP would restart the skill timers). */
    const wait = (sec: number) => {
      for (let t = 0; t < sec - 1e-9; t += 1) {
        world.simTime += Math.min(1, sec - t);
        startBossSkill(game, g, A.p, 100);
      }
    };
    A.p.hp = 1e6;
    const notes: string[] = [];
    resetBossSkills(g);

    // Slam: close by, after its first timer. Nothing lands during the warning; then the whole slam damage.
    place(around(1.6, 2.2));
    assert(!startBossSkill(game, g, A.p, dist()), 'a skill right at the start of the fight');
    wait(sk.slam!.every);
    let mark = A.msgs.length;
    let hp0 = A.p.hp;
    assert(startBossSkill(game, g, A.p, dist()), 'no slam with the target close');
    assert(telegraphs(mark).some((m) => m.t === 'fx' && m.r === sk.slam!.radius), 'no slam warning circle');
    for (let t = 0; t < sk.slam!.delay - 0.1; t += 0.05) assert(step(), 'the boss moved during its slam wind-up');
    assert(A.p.hp === hp0, 'slam damage before the warning ended');
    for (let i = 0; i < 6; i++) step();
    assert(Math.abs(hp0 - A.p.hp - hitOf(sk.slam!.mult)) < 1e-6, `slam took ${fmt(hp0 - A.p.hp)}, expected ${fmt(hitOf(sk.slam!.mult))}`);
    notes.push(`slam ${fmt(hp0 - A.p.hp)}`);

    // Charge: the target keeps its distance; the boss dashes to the marked spot and hits there.
    place(around(sk.charge!.minDist + 0.2, sk.charge!.maxDist - 0.5)); // dense forest around some lairs: any clear line
    wait(sk.charge!.every);
    mark = A.msgs.length;
    hp0 = A.p.hp;
    const d0 = dist();
    assert(startBossSkill(game, g, A.p, d0), `no charge at ${fmt(d0)} tiles`);
    assert(telegraphs(mark).some((m) => m.t === 'fx' && m.r === sk.charge!.radius && Math.abs(m.x - A.p.x) < 0.02), 'no charge warning at the target');
    let ticks = 0;
    while (step() && ticks++ < 200);
    assert(dist() <= sk.charge!.radius, `the boss stopped ${fmt(dist())} tiles away`);
    assert(Math.abs(hp0 - A.p.hp - hitOf(sk.charge!.mult)) < 1e-6, `charge took ${fmt(hp0 - A.p.hp)}, expected ${fmt(hitOf(sk.charge!.mult))}`);
    notes.push(`charge ${fmt(d0)} tiles in ${ticks} ticks, ${fmt(hp0 - A.p.hp)}`);

    // Rock throw: far, the charge still cooling down. It does not stop the boss; dodged by stepping out of the circle.
    // Rock volleys only from phase 2 (B's boss phases): the first rock lands on the target, the others around it.
    g.hp = g.maxHp * 0.6;
    g.phase = 2;
    wait(sk.throw!.every);
    place(around(sk.charge!.maxDist + 0.3, sk.throw!.maxDist - 0.3, false)); // beyond the charge
    mark = A.msgs.length;
    hp0 = A.p.hp;
    assert(!startBossSkill(game, g, A.p, dist()), 'the rock throw stopped the boss');
    assert(telegraphs(mark).some((m) => m.t === 'fx' && m.r === sk.throw!.radius), 'no rock throw warning');
    for (let t = 0; t < sk.throw!.delay + 0.2; t += 0.05) step();
    assert(Math.abs(hp0 - A.p.hp - hitOf(sk.throw!.mult)) < 1e-6, `rock throw took ${fmt(hp0 - A.p.hp)}, expected ${fmt(hitOf(sk.throw!.mult))}`);
    wait(sk.throw!.every);
    place(around(sk.charge!.maxDist + 0.3, sk.throw!.maxDist - 0.3, false)); // beyond the charge, the charge is ready again
    hp0 = A.p.hp;
    mark = A.msgs.length;
    assert(!startBossSkill(game, g, A.p, dist()) && telegraphs(mark).length, 'no second rock throw');
    A.p.x += sk.throw!.radius + 1.8 + 1.5; // stepped out of the circle (and away from the volley's other rocks)
    for (let t = 0; t < sk.throw!.delay + 0.2; t += 0.05) step();
    assert(A.p.hp === hp0, 'a dodged rock still hit');
    notes.push('throw hits, dodge works');

    // Summons below 33% and 15% (B's phases), rage with phase 3; healing to full forgets both.
    const count = () => [...game.monsters.values()].filter((m) => m.kind === sk.summon!.kind).length;
    const z0 = count();
    g.hp = g.maxHp * 0.34;
    g.phase = 2;
    startBossSkill(game, g, A.p, dist());
    assert(count() === z0, 'summoned above 33%');
    g.hp = g.maxHp * 0.32;
    startBossSkill(game, g, A.p, dist());
    const z1 = count();
    assert(z1 > z0 && bossRage(g).speed === 1, `summon 1: ${z0} -> ${z1}, rage ${bossRage(g).speed}`);
    g.hp = g.maxHp * 0.12;
    g.phase = 3;
    startBossSkill(game, g, A.p, dist());
    assert(count() > z1 && bossRage(g).speed === sk.enrage!.speed && bossRage(g).rate === sk.enrage!.rate, `summon 2 / rage: ${count()}, ${bossRage(g).speed}`);
    g.hp = g.maxHp;
    g.phase = 1;
    resetBossSkills(g);
    assert(bossRage(g).speed === 1, 'rage kept after a reset');
    notes.push(`summons ${z0} -> ${z1} -> ${count()}, rage ×${sk.enrage!.speed}`);

    // Pulled past its leash it walks home and heals BOSS_RETURN_HEAL_PER_SEC of its max HP per second.
    game.monsters.clear();
    game.boss.forceSpawn();
    const g2 = game.boss.current()!;
    const lair = world.lair;
    let far: { x: number; y: number } | null = null;
    for (let k = 0; k < 16 && !far; k++) {
      const a = (k / 16) * Math.PI * 2;
      const s = findFreeSpot(world, lair.x + 0.5 + Math.cos(a) * (BOSS_LEASH + 4), lair.y + 0.5 + Math.sin(a) * (BOSS_LEASH + 4), 3, MONSTERS.guardian.radius!, true);
      if (s && Math.hypot(s.x - lair.x - 0.5, s.y - lair.y - 0.5) > BOSS_LEASH + 1) far = s;
    }
    assert(far, 'no spot beyond the leash');
    g2.x = far.x;
    g2.y = far.y;
    g2.hp = g2.maxHp * 0.5;
    A.p.x = ha.x + 0.5;
    A.p.y = ha.y + 0.5;
    sim(game, 1.05);
    const healed = (g2.hp - g2.maxHp * 0.5) / g2.maxHp;
    assert(healed > BOSS_RETURN_HEAL_PER_SEC * 0.8 && healed < BOSS_RETURN_HEAL_PER_SEC * 1.2, `healed ${fmt(healed * 100)}% in 1 s`);
    notes.push(`walking home +${fmt(healed * 100)}%/s`);
    heal(A.p);
    return notes.join('; ');
  });

  // ---- Combat rebalance + active skills (2026-12-17, shared/combat.ts, shared/skills.ts, server/src/skills.ts)
  /** A free open-world spot outside every fence with a clear straight strip of `len` tiles toward +x (monster size). */
  const openStrip = (len: number): { x: number; y: number } => {
    // Tiles (x − 3 .. x + len) × (y − 2 .. y + 2) all free, away from every fence; the nearest such spot to A's house.
    const free = (tx: number, ty: number) => world.inBounds(tx, ty) && !tileBlocked(world, tx, ty, true) && !world.buildingObjAt(tx, ty);
    let best: { x: number; y: number; d: number } | null = null;
    for (let ty = 3; ty < world.h - 3; ty++) {
      for (let tx = 4; tx < world.w - len - 2; tx++) {
        const d = Math.hypot(tx - ha.x, ty - ha.y);
        if (best && d >= best.d) continue;
        let ok = true;
        for (let y = ty - 2; y <= ty + 2 && ok; y++) for (let x = tx - 3; x <= tx + Math.ceil(len) + 1 && ok; x++) ok = free(x, y);
        if (!ok || game.houses.nearAnyHouse(tx + 0.5, ty + 0.5, len + 6)) continue;
        best = { x: tx + 0.5, y: ty + 0.5, d };
      }
    }
    if (!best) throw new CheckError(`no clear strip of ${len} tiles`);
    return { x: best.x, y: best.y };
  };
  const toastsSince = (c: Client, mark: number) => c.msgs.slice(mark).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
  const fxSince = (c: Client, mark: number, kind: string) => c.msgs.slice(mark).filter((m): m is Extract<S2C, { t: 'fx' }> => m.t === 'fx' && m.kind === kind);
  /** A monster of `kind` exactly at (x, y) (positions set directly; these tests do not run the monster AI). */
  const monAt = (kind: MonsterKind, x: number, y: number): Monster => {
    const m = game.mobs.add(kind, x, y);
    m.x = x;
    m.y = y;
    return m;
  };
  const skillCast = (c: Client, slot: number, x: number, y: number, id?: string) =>
    game.handleMessage(c.s, { t: 'skill', slot, x, y, ...(id ? { id } : {}) });
  const want = (base: number, skillMult = 1, opts: WantOpts = {}) => wantHit(A.p, base, skillMult, opts);
  /** A at level 30, its skills / bar as given, cooldowns clear, full stamina, outside the fences by day (day 3). */
  const combatSetup = (skills: Partial<Record<SkillId, number>> = {}, bar: (SkillId | null)[] = [null, null, null]) => {
    reset();
    world.day = 3;
    setNight(game, false);
    A.p.level = 30;
    A.p.xp = 0;
    refreshEffects(A.p);
    heal(A.p);
    A.p.stamina = A.p.eff.maxStamina;
    A.p.skills = { ...skills };
    A.p.skillBar = [...bar];
    A.p.skillReady = {};
    A.p.gcdUntil = -1e9;
    A.p.status = [];
    A.p.cc = {};
    A.p.lastHitAt = -1e9;
    A.p.equip = {};
    A.p.gear = { atk: 0, def: 0, set: null };
    A.p.cls = 'warrior';
    A.p.classes = ['warrior', 'ranger', 'guardian', 'druid'];
    A.p.classAlloc = {};
    A.p.classBars = {};
    A.p.alloc = { str: 0, agi: 0, vit: 0, int: 0, end: 0 };
    refreshPower(A.p);
    A.p.stamina = A.p.eff.maxStamina;
  };
  const levelSaved = { level: A.p.level, xp: A.p.xp };

  // ---- Bow (build mode: no fence, the bow just shoots 8 tiles)
  check(`${tag} bow: ${ITEMS.bow.damage} damage per arrow, the arrow flies before it lands; one arrow per shot`, () => {
    reset();
    world.day = 3;
    setNight(game, false);
    const spot = openStrip(5);
    A.p.x = spot.x;
    A.p.y = spot.y;
    const z = game.mobs.add('wolf', spot.x + 4, spot.y);
    z.x = spot.x + 4;
    z.y = spot.y;
    assert(Math.hypot(z.x - A.p.x, z.y - A.p.y) <= ITEMS.bow.ranged!.range, 'wolf out of bow range');
    hold(A.p, 'bow', [['arrow', 5]]);
    const hp0 = z.hp;
    hit(game, A, z.id);
    assert(ITEMS.bow.damage === 6, `bow damage ${ITEMS.bow.damage}`);
    assert(z.hp === hp0 && game.projectiles.size === 1, `damage before the arrow arrived (${hp0} -> ${z.hp})`);
    world.simTime += 1;
    game.projectiles.update();
    const want = wantHit(A.p, ITEMS.bow.damage!, 1, { type: 'ranged' });
    assert(Math.abs(hp0 - z.hp - want) < 1e-6, `wolf hp ${hp0} -> ${z.hp}, want −${want}`);
    assert(countItem(A.p.inv, 'arrow') === 4, 'no arrow used');
    return `−${want}`;
  });

  // ---- No fog any more (build mode 2026-12-18): night outside every claim = day
  check(`${tag} no fog: at night outside every claim hits, gathering and damage taken are as by day; melee works where the old fence stood`, () => {
    reset();
    world.day = 3;
    const outside = spotAround(game, ha, HOME_CLAIM_RADIUS + 3, HOME_CLAIM_RADIUS + 8);
    hold(A.p, 'stone_sword');
    const results: string[] = [];
    for (const night of [false, true]) {
      setNight(game, night);
      A.p.x = outside.x;
      A.p.y = outside.y;
      const w = addMonster(game, 'wolf', A.p.x + 1.2, A.p.y);
      w.x = A.p.x + 0.9;
      w.y = A.p.y;
      const hp0 = w.hp;
      hit(game, A, w.id);
      const dealt = hp0 - w.hp;
      const want = wantHit(A.p, ITEMS.stone_sword.damage!);
      assert(Math.abs(dealt - want) < 1e-6, `night=${night}: dealt ${dealt}, want ${want}`);
      game.monsters.delete(w.id);
      heal(A.p);
      damagePlayer(game, A.p, 2, { fromMonster: true });
      const taken = A.p.eff.maxHp - A.p.hp;
      const wantTaken = 2 * A.p.eff.damageTakenMult * gearDefMult(A.p.power.def);
      assert(Math.abs(taken - wantTaken) < 1e-6, `night=${night}: took ${taken}, want ${wantTaken}`);
      heal(A.p);
      results.push(`${night ? 'night' : 'day'}: dealt ${fmt(dealt)}, took ${fmt(taken)}`);
    }
    // Gathering at night outside: full power, no "🌫️ trượt".
    setNight(game, true);
    hold(A.p, 'stone_axe');
    const power = gatherPowerWith('stone_axe', 'tree', A.p.eff, 0);
    let gathered = -1;
    for (const tree of world.nodes.values()) {
      if (tree.kind !== 'tree' || game.houses.nearAnyHouse(tree.x + 0.5, tree.y + 0.5, 1)) continue;
      const spot = findFreeSpot(world, tree.x + 0.5, tree.y + 1.5, 2);
      if (!spot || Math.hypot(spot.x - tree.x - 0.5, spot.y - tree.y - 0.5) > 1.9) continue;
      A.p.x = spot.x;
      A.p.y = spot.y;
      const mark = A.msgs.length;
      hit(game, A, tree.id);
      gathered = countItem(A.p.inv, 'wood');
      assert(!A.msgs.slice(mark).some((m) => m.t === 'fx' && m.kind === 'text' && m.text === '🌫️ trượt'), 'fog miss fx');
      break;
    }
    assert(gathered >= power, `night gathering gave ${gathered}, power ${power}`);
    // Where a level-1 fence stood (radius 3): player at 2.6 from the core, wolf at 3.5 on the same ray.
    setNight(game, false);
    hold(A.p, 'stone_sword');
    let across = 'no spot';
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2;
      const ix = ha.x + 0.5 + Math.cos(ang) * 2.6;
      const iy = ha.y + 0.5 + Math.sin(ang) * 2.6;
      const ox = ha.x + 0.5 + Math.cos(ang) * 3.5;
      const oy = ha.y + 0.5 + Math.sin(ang) * 3.5;
      if (!spotFree(world, ix, iy) || circleBlocked(world, ox, oy, 0.35, true)) continue;
      A.p.x = ix;
      A.p.y = iy;
      const f = game.mobs.add('wolf', ox, oy);
      f.x = ox;
      f.y = oy;
      const hp0 = f.hp;
      hit(game, A, f.id);
      assert(f.hp < hp0, `no hit where the fence was (${hp0} -> ${f.hp})`);
      across = `hit ${fmt(hp0 - f.hp)} across`;
      break;
    }
    game.monsters.clear();
    heal(A.p);
    results.push(`night gather ${gathered}/${power}`, across);
    return results.join('; ');
  });

  // ---- Build mode (2026-12-18, buildings.ts): placement, cost, limit, demolish, repair
  /** Gives `p` exactly the (carpenter-adjusted) cost of `type`, plus `extra`. */
  const giveCost = (p: Player, type: BuildingType, extra: [ItemId, number][] = []) => {
    p.inv = emptyInventory(INV_SIZE);
    for (const [it, q] of Object.entries(adjustedBuildCost(BUILDINGS[type].cost, p.eff)) as [ItemId, number][]) addItem(p.inv, it, q);
    for (const [it, q] of extra) addItem(p.inv, it, q);
  };
  /** A tile `p` may build on, between dMin and dMax tiles from the player (nearest first). */
  const buildTile = (p: Player, dMin = 1.5, dMax = 4): { x: number; y: number } => {
    let best: { x: number; y: number; d: number } | null = null;
    for (let ty = Math.floor(p.y - dMax - 1); ty <= p.y + dMax + 1; ty++) {
      for (let tx = Math.floor(p.x - dMax - 1); tx <= p.x + dMax + 1; tx++) {
        const d = Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y);
        if (d < dMin || d > dMax || (best && d >= best.d)) continue;
        if (placementError(game, p, 'wall_wood', tx, ty) !== null) continue;
        best = { x: tx, y: ty, d };
      }
    }
    if (!best) throw new CheckError(`no build tile ${dMin}..${dMax} around ${fmt(p.x)},${fmt(p.y)}`);
    return { x: best.x, y: best.y };
  };
  const build = (c: Client, type: BuildingType, t: { x: number; y: number }) => {
    game.handleMessage(c.s, { t: 'build', type, x: t.x, y: t.y });
    const b = world.buildingObjAt(t.x, t.y);
    return b && b.type === type && b.ownerKey === c.p.key ? b : undefined;
  };
  /** Removes every non-core building of A and B (tests leave the land as they found it). */
  const clearBuilt = () => {
    for (const b of [...world.buildings.values()]) if (b.type !== 'core' && (b.ownerKey === A.p.key || b.ownerKey === B.p.key)) removeBuilding(game, b);
  };
  const toastsAt = (c: Client, mark: number) => c.msgs.slice(mark).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);

  check(`${tag} build: anywhere allowed (own claim, open land), not in someone else's claim, not out of range / on a taken tile / a no-build zone / past BUILD_LIMIT ${BUILD_LIMIT}; carpenter cost`, () => {
    reset();
    clearBuilt();
    world.day = 3;
    setNight(game, false);
    const home = spotAround(game, ha, 1.5, 4);
    A.p.x = home.x;
    A.p.y = home.y;
    const n0 = builtCount(game, A.p.key);
    // Inside the own claim.
    const t1 = buildTile(A.p);
    giveCost(A.p, 'wall_wood');
    const w1 = build(A, 'wall_wood', t1);
    assert(w1, `own claim: wall not built (${toastsAt(A, 0).slice(-2)})`);
    assert(A.p.inv.every((s) => !s), `cost not taken: ${JSON.stringify(A.p.inv.filter(Boolean))}`);
    assert(builtCount(game, A.p.key) === n0 + 1 && game.selfStateFor(A.p).built === n0 + 1, `built ${builtCount(game, A.p.key)}`);
    // The same tile again: refused, nothing paid.
    giveCost(A.p, 'wall_wood');
    let mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'build', type: 'wall_wood', x: t1.x, y: t1.y });
    assert(builtCount(game, A.p.key) === n0 + 1 && countItem(A.p.inv, 'wood') === BUILDINGS.wall_wood.cost.wood, 'built on a taken tile');
    assert(toastsAt(A, mark).length > 0, 'no toast for a taken tile');
    // Out of range.
    let far: { x: number; y: number } | null = null;
    for (let k = 0; k < 16 && !far; k++) {
      const ang = (k / 16) * Math.PI * 2;
      const tx = Math.floor(A.p.x + Math.cos(ang) * (BUILD_RANGE + 2));
      const ty = Math.floor(A.p.y + Math.sin(ang) * (BUILD_RANGE + 2));
      if (canPlaceOnTile(world, tx, ty)) far = { x: tx, y: ty };
    }
    assert(far, 'no far tile');
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'build', type: 'wall_wood', x: far.x, y: far.y });
    assert(!world.buildingObjAt(far.x, far.y) && toastsAt(A, mark).some((t) => t.includes('Quá xa')), `far: ${toastsAt(A, mark)}`);
    // Open land outside every claim.
    const open = spotAround(game, ha, HOME_CLAIM_RADIUS + 3, HOME_CLAIM_RADIUS + 8);
    A.p.x = open.x;
    A.p.y = open.y;
    const t2 = buildTile(A.p);
    assert(!insideAnyClaim(world.byType('core'), t2.x + 0.5, t2.y + 0.5), 'open tile inside a claim');
    giveCost(A.p, 'wall_wood');
    assert(build(A, 'wall_wood', t2), `open land: wall not built (${toastsAt(A, 0).slice(-2)})`);
    // Bob inside Alice's claim: refused.
    const bHome = { x: B.p.x, y: B.p.y };
    B.p.x = home.x;
    B.p.y = home.y;
    A.p.x = open.x + 30; // out of the way (placementError refuses a tile a player stands on)
    const t3 = buildTile({ ...B.p, key: A.p.key, name: A.p.name } as Player); // a tile Alice could use, next to Bob
    giveCost(B.p, 'wall_wood');
    mark = B.msgs.length;
    game.handleMessage(B.s, { t: 'build', type: 'wall_wood', x: t3.x, y: t3.y });
    assert(!world.buildingObjAt(t3.x, t3.y) && toastsAt(B, mark).some((t) => t.includes('Đất này thuộc')), `claim: ${toastsAt(B, mark)}`);
    B.p.x = bHome.x;
    B.p.y = bHome.y;
    A.p.x = open.x;
    A.p.y = open.y;
    // A no-build circle (atlas) on the tile.
    const atlasHolder = world as unknown as { atlas?: Record<string, unknown> };
    const realAtlas = atlasHolder.atlas;
    const t4 = buildTile(A.p);
    try {
      atlasHolder.atlas = Object.assign(Object.create((realAtlas ?? null) as object | null) as Record<string, unknown>, { noBuild: [{ x: t4.x + 0.5, y: t4.y + 0.5, r: 1 }] });
      assert(placementError(game, A.p, 'wall_wood', t4.x, t4.y) === 'Không xây được trong khu vực này', `noBuild: ${placementError(game, A.p, 'wall_wood', t4.x, t4.y)}`);
    } finally {
      atlasHolder.atlas = realAtlas;
    }
    // BUILD_LIMIT (the count faked: 400 walls are slow).
    const realCount = world.buildingCount;
    try {
      world.buildingCount = () => BUILD_LIMIT + 1;
      assert((placementError(game, A.p, 'wall_wood', t4.x, t4.y) ?? '').includes(String(BUILD_LIMIT)), 'limit not enforced');
    } finally {
      world.buildingCount = realCount;
    }
    // Carpenter: the cost is adjustedBuildCost.
    A.p.eff = { ...A.p.eff, buildCostMult: 0.6 };
    const cheap = adjustedBuildCost(BUILDINGS.wall_stone.cost, A.p.eff);
    assert((cheap.stone ?? 0) < BUILDINGS.wall_stone.cost.stone!, `carpenter cost ${JSON.stringify(cheap)}`);
    giveCost(A.p, 'wall_stone');
    assert(build(A, 'wall_stone', t4), 'carpenter: wall not built with the reduced cost');
    assert(A.p.inv.every((s) => !s), 'carpenter: wrong amount taken');
    clearBuilt();
    return `limit ${BUILD_LIMIT}, stone wall ${JSON.stringify(BUILDINGS.wall_stone.cost)} → ${JSON.stringify(cheap)} at ×0.6`;
  });

  check(`${tag} build: demolish gives back ${DEMOLISH_REFUND * 100}% (own only, never the core); repair pays repairCost × ${REPAIR_COST_FRACTION} for the HP restored, partly when short`, () => {
    reset();
    clearBuilt();
    world.day = 3;
    const home = spotAround(game, ha, 1.5, 4);
    A.p.x = home.x;
    A.p.y = home.y;
    const t = buildTile(A.p);
    giveCost(A.p, 'wall_stone');
    const w = build(A, 'wall_stone', t);
    assert(w, 'wall not built');
    // Bob cannot demolish it (not his, not his claim).
    const bHome = { x: B.p.x, y: B.p.y };
    B.p.x = A.p.x;
    B.p.y = A.p.y;
    game.handleMessage(B.s, { t: 'demolish', id: w.id });
    assert(world.buildings.has(w.id), "bob demolished alice's wall");
    B.p.x = bHome.x;
    B.p.y = bHome.y;
    // The core never.
    game.handleMessage(A.s, { t: 'demolish', id: ha.id });
    assert(world.buildings.has(ha.id), 'the core was demolished');
    // Repair: nothing in the bag → refused; exact cost → full; half → part.
    w.hp = Math.floor(w.maxHp / 2);
    const missing = Math.ceil(w.maxHp - w.hp);
    A.p.inv = emptyInventory(INV_SIZE);
    game.handleMessage(A.s, { t: 'buildRepair', id: w.id });
    assert(w.hp === Math.floor(w.maxHp / 2), 'repaired for free');
    const full = repairCostFor(A.p, w, missing);
    const shared = repairCost(BUILDINGS.wall_stone.cost, missing, w.maxHp, A.p.eff, REPAIR_COST_FRACTION);
    assert(JSON.stringify(full) === JSON.stringify(shared), `repair cost ${JSON.stringify(full)} vs shared ${JSON.stringify(shared)}`);
    for (const [it, q] of Object.entries(full) as [ItemId, number][]) addItem(A.p.inv, it, q);
    game.handleMessage(A.s, { t: 'buildRepair' }); // key R: the most damaged in range
    assert(w.hp === w.maxHp && A.p.inv.every((s) => !s), `full repair: hp ${w.hp}/${w.maxHp}, left ${JSON.stringify(A.p.inv.filter(Boolean))}`);
    w.hp = 1;
    const all = repairCostFor(A.p, w, w.maxHp - 1);
    for (const [it, q] of Object.entries(all) as [ItemId, number][]) addItem(A.p.inv, it, Math.ceil(q / 2));
    game.handleMessage(A.s, { t: 'buildRepair', id: w.id });
    assert(w.hp > 1 && w.hp < w.maxHp, `partial repair: hp ${w.hp}`);
    // Demolish: DEMOLISH_REFUND of what was paid.
    A.p.inv = emptyInventory(INV_SIZE);
    game.handleMessage(A.s, { t: 'demolish', id: w.id });
    assert(!world.buildings.has(w.id), 'not demolished');
    for (const [it, q] of Object.entries(w.paid) as [ItemId, number][]) {
      assert(countItem(A.p.inv, it) === Math.floor(q * DEMOLISH_REFUND), `refund ${it}: ${countItem(A.p.inv, it)} of ${q}`);
    }
    clearBuilt();
    return `full repair of ${missing} HP: ${JSON.stringify(full)}`;
  });

  check(`${tag} doors block monsters, not players; walls block both`, () => {
    reset();
    clearBuilt();
    const home = spotAround(game, ha, 1.5, 4);
    A.p.x = home.x;
    A.p.y = home.y;
    const t = buildTile(A.p);
    const door = world.addBuilding('door_wood', t.x, t.y, A.p.name);
    assert(tileBlocked(world, t.x, t.y, true) && !tileBlocked(world, t.x, t.y, false), 'door: monsters pass or players blocked');
    removeBuilding(game, door);
    const wall = world.addBuilding('wall_wood', t.x, t.y, A.p.name);
    assert(tileBlocked(world, t.x, t.y, true) && tileBlocked(world, t.x, t.y, false), 'wall does not block');
    removeBuilding(game, wall);
    return `door at ${t.x},${t.y}`;
  });

  check(`${tag} raid: a raider sent at a walled-in core hits a wall (raidBuildingDamage), ${RAID_BUILDING_HITS} hits, then leaves; MonsterState.raid; a destroyed wall is gone with the wall_down alert`, () => {
    reset();
    clearBuilt();
    world.day = 2;
    setNight(game, true);
    // A ring of strong walls 2 tiles around A's core (tiles the terrain already blocks stay as they are).
    const walls: Building[] = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
        const tx = ha.x + dx;
        const ty = ha.y + dy;
        if (world.buildingObjAt(tx, ty) || tileBlocked(world, tx, ty, true)) continue;
        const w = world.addBuilding('wall_stone', tx, ty, A.p.name);
        w.hp = w.maxHp = 1e6;
        walls.push(w);
      }
    }
    assert(walls.length >= 4, `only ${walls.length} walls`);
    // A stays far away (the raider walks to the core, not after A).
    const away = spotAround(game, ha, HOME_CLAIM_RADIUS + 20, HOME_CLAIM_RADIUS + 30);
    A.p.x = away.x;
    A.p.y = away.y;
    const out = spotAround(game, ha, 6, 9);
    const z = addMonster(game, 'zombie', out.x, out.y, { raidCoreId: ha.id });
    z.hp = z.maxHp = 1e6;
    assert(monsterState(z, world.simTime).raid === ha.id, 'raider not marked');
    assert(alertsFor(game, A.p).includes('raid'), `alerts ${alertsFor(game, A.p)}`);
    let t = 0;
    for (; t < 120 && !z.leaving; t += 0.5) {
      // Only this raider: the night raids of the online players would add more.
      for (const m of [...game.monsters.values()]) if (m !== z) game.monsters.delete(m.id);
      sim(game, 0.5);
    }
    assert(z.leaving, `raider never left (hits ${z.raidHits}, at ${fmt(z.x)},${fmt(z.y)})`);
    assert(z.raidHits === RAID_BUILDING_HITS, `left after ${z.raidHits} hits`);
    const damaged = walls.filter((w) => w.hp < w.maxHp);
    assert(damaged.length >= 1, 'no wall was hit');
    const lost = damaged.reduce((s, w) => s + w.maxHp - w.hp, 0);
    const per = raidBuildingDamage(MONSTERS.zombie.damage * z.dmgMult, MONSTERS.zombie.buildingMult);
    assert(lost === per * RAID_BUILDING_HITS, `walls lost ${lost}, ${per} a hit × ${RAID_BUILDING_HITS}`);
    assert(monsterState(z, world.simTime).raid === undefined, 'leaving raider still marked');
    // A wall at 1 HP broken by a raider: gone, buildingGone broadcast, wall_down alert for the owner.
    const w0 = walls[0];
    w0.hp = w0.maxHp = 1;
    const mark = A.msgs.length;
    damageBuilding(game, w0, 5, true);
    assert(!world.buildings.has(w0.id), 'destroyed wall still there');
    assert(A.msgs.slice(mark).some((m) => m.t === 'buildingGone' && m.id === w0.id), 'no buildingGone');
    const al = alertsFor(game, A.p);
    assert(al.includes('wall_down') && al.includes('raid'), `alerts after the wall fell: ${al}`);
    assert(JSON.stringify(game.selfStateFor(A.p).alerts) === JSON.stringify(al), 'SelfState.alerts differs');
    world.simTime += 11;
    assert(!alertsFor(game, A.p).includes('wall_down'), 'wall_down alert did not expire');
    game.monsters.clear();
    clearBuilt();
    setNight(game, false);
    return `${walls.length} walls, left after ${z.raidHits} hits in ${fmt(t)} s, ${per} per hit`;
  });

  check(`${tag} raid marker: a stray monster hitting a wall of A's marks A's core for ${RAID_MARK_SEC}s`, () => {
    reset();
    clearBuilt();
    world.day = 2;
    setNight(game, true);
    const home = spotAround(game, ha, 1.5, 4);
    A.p.x = home.x;
    A.p.y = home.y;
    const t = buildTile(A.p);
    const wall = world.addBuilding('wall_wood', t.x, t.y, A.p.name);
    const stray = addMonster(game, 'wolf', t.x + 0.5, t.y + 1.5);
    assert(monsterState(stray, world.simTime).raid === undefined, 'stray marked before any hit');
    stray.nextAttack = 0;
    game.mobs.hitBuilding(stray, wall);
    assert(monsterState(stray, world.simTime).raid === ha.id, 'stray not marked after a wall hit');
    stray.hitCoreAt = world.simTime - RAID_MARK_SEC - 0.5;
    assert(monsterState(stray, world.simTime).raid === undefined, `still marked ${RAID_MARK_SEC}s after its last hit`);
    game.monsters.clear();
    clearBuilt();
    setNight(game, false);
  });

  // ---- Days 1–2 safe zone (SAFE_RADIUS around the own core)
  check(`${tag} day 1: within ${SAFE_RADIUS} of the own core no monster attacks (except raiders); outside every monster within ${HUNT_ALERT_RANGE} joins the hunt; the hunted alert`, () => {
    reset();
    world.day = 1;
    setNight(game, false);
    const safe = spotAround(game, ha, 2, SAFE_RADIUS - 0.5);
    A.p.x = safe.x;
    A.p.y = safe.y;
    const w = addMonster(game, 'wolf', safe.x + 0.9, safe.y);
    sim(game, 3);
    assert(A.p.hp === A.p.eff.maxHp, `sheltered player hurt: ${A.p.hp}`);
    assert(!w.huntKey, 'wolf hunts a sheltered player');
    assert(!alertsFor(game, A.p).includes('hunted'), 'hunted alert in the safe zone');
    game.monsters.clear();
    const outside = spotAround(game, ha, SAFE_RADIUS + 3, SAFE_RADIUS + 6);
    A.p.x = outside.x;
    A.p.y = outside.y;
    const farDx = (outside.x < world.w / 2 ? 1 : -1) * (HUNT_ALERT_RANGE - 4);
    const far = addMonster(game, 'wolf', outside.x + farDx, outside.y);
    const d0 = Math.hypot(far.x - A.p.x, far.y - A.p.y);
    sim(game, 0.1);
    assert(far.huntKey === A.p.key, `wolf ${fmt(d0)} away did not join the hunt`);
    assert(alertsFor(game, A.p).includes('hunted'), `alerts ${alertsFor(game, A.p)}`);
    sim(game, 1.5);
    const d1 = Math.hypot(far.x - A.p.x, far.y - A.p.y);
    assert(d1 < d0 - 1, `hunter did not come closer (${fmt(d0)} -> ${fmt(d1)})`);
    heal(A.p);
    return `wolf ${fmt(d0)} -> ${fmt(d1)} tiles`;
  });

  check(`${tag} day 1: at most ${HUNTERS_PER_TRIP_BASE}+day hunters per trip; refills after ${HUNTER_REFILL_SEC}s back inside`, () => {
    reset();
    world.day = 1;
    setNight(game, false);
    const outside = spotAround(game, ha, SAFE_RADIUS + 4, SAFE_RADIUS + 8);
    A.p.huntersSent = 0;
    A.p.danger = false;
    A.p.hunterAcc = 0;
    let maxSent = 0;
    for (let s = 0; s < 60; s++) {
      A.p.x = outside.x;
      A.p.y = outside.y;
      heal(A.p);
      sim(game, 1);
      for (const m of [...game.monsters.values()]) if (Math.hypot(m.x - A.p.x, m.y - A.p.y) <= 20) game.monsters.delete(m.id);
      maxSent = Math.max(maxSent, A.p.huntersSent);
    }
    const budget = HUNTERS_PER_TRIP_BASE + world.day;
    assert(maxSent === budget, `${maxSent} hunters sent in 60 s (budget ${budget})`);
    const home = spotAround(game, ha, 1.5, 4);
    A.p.x = home.x;
    A.p.y = home.y;
    sim(game, HUNTER_REFILL_SEC - 2);
    assert(A.p.huntersSent === budget, 'budget refilled too early');
    sim(game, 3);
    assert(A.p.huntersSent === 0, 'budget did not refill');
    return `budget ${budget}`;
  });

  check(`${tag} day 1: back inside the safe zone the hunters give up (walk away); night raiders still attack`, () => {
    reset();
    world.day = 1;
    setNight(game, false);
    const edge = spotAround(game, ha, SAFE_RADIUS + 1, SAFE_RADIUS + 2.5);
    const safe = spotAround(game, ha, SAFE_RADIUS - 2.5, SAFE_RADIUS - 0.5);
    A.p.x = safe.x;
    A.p.y = safe.y;
    const hunter = addMonster(game, 'wolf', edge.x, edge.y, { huntKey: A.p.key });
    sim(game, 0.2);
    assert(!hunter.huntKey && hunter.leaving, 'hunter did not give up');
    sim(game, 3);
    assert(A.p.hp === A.p.eff.maxHp, `hurt in the safe zone: ${A.p.hp}`);
    game.monsters.clear();
    setNight(game, true);
    const r = addMonster(game, 'zombie', safe.x + 0.9, safe.y, { raidCoreId: ha.id });
    r.x = safe.x + 0.8;
    r.y = safe.y;
    sim(game, 2);
    const lost = A.p.eff.maxHp - A.p.hp;
    assert(lost > 0, 'the raider did not attack');
    heal(A.p);
    setNight(game, false);
    return `raider hit for ${fmt(lost)}`;
  });

  check(`${tag} day 3: a night hunter left over from day 2 stops hunting and burns in the sun`, () => {
    reset();
    world.day = 3;
    setNight(game, false);
    const spot = spotAround(game, ha, HOME_CLAIM_RADIUS + 3, HOME_CLAIM_RADIUS + 6);
    A.p.x = spot.x;
    A.p.y = spot.y;
    const hunter = addMonster(game, 'zombie', spot.x + 8, spot.y, { huntKey: A.p.key, noBurn: true });
    const hp0 = hunter.hp;
    sim(game, 0.2);
    assert(!hunter.huntKey && !hunter.noBurn, `hunter: huntKey ${hunter.huntKey}, noBurn ${hunter.noBurn}`);
    sim(game, 2);
    const burnt = !game.monsters.has(hunter.id) || hunter.hp < hp0;
    assert(burnt, `the leftover hunter does not burn (${fmt(hp0)} -> ${fmt(hunter.hp)})`);
    heal(A.p);
    return `hunter hp ${fmt(hp0)} -> ${game.monsters.has(hunter.id) ? fmt(hunter.hp) : 'burnt'}`;
  });

  check(`${tag} night 4: outside every claim zombies stalk the player (at most nightStalkers(day) a trip, stalked alert); back home they raid that core; at dawn they stop`, () => {
    try {
      return stalkTest();
    } finally {
      game.monsters.clear();
    }
  });
  function stalkTest(): string {
    reset();
    world.day = 4;
    setNight(game, true);
    const spot = spotAround(game, ha, HOME_CLAIM_RADIUS + 3, HOME_CLAIM_RADIUS + 6);
    assert(!insideAnyClaim(world.byType('core'), spot.x, spot.y), 'spot inside a claim');
    const budget = nightStalkers(world.day);
    const lv = A.p.level;
    A.p.level = 30;
    refreshEffects(A.p);
    let maxSent = 0;
    let stalked = false;
    for (let s = 0; s < 160; s++) {
      A.p.x = spot.x;
      A.p.y = spot.y;
      heal(A.p);
      sim(game, 0.25);
      maxSent = Math.max(maxSent, A.p.stalkSent);
      stalked ||= alertsFor(game, A.p).includes('stalked');
    }
    A.p.level = lv;
    refreshEffects(A.p);
    heal(A.p);
    assert(maxSent === budget, `${maxSent} stalkers sent in 40 s (budget ${budget})`);
    assert(stalked, 'no stalked alert');
    const stalkers = [...game.monsters.values()].filter((m) => m.stalker && m.huntKey === A.p.key);
    assert(stalkers.length >= 1, 'no stalker hunting A');
    const z = stalkers[0];
    const scale = monsterScale(4, true);
    assert(Math.abs(z.dmgMult - scale.damage) < 1e-9, `stalker damage ×${z.dmgMult}, want ×${scale.damage}`);
    const home = spotAround(game, ha, 1.5, HOME_CLAIM_RADIUS - 1);
    A.p.x = home.x;
    A.p.y = home.y;
    sim(game, 0.2 + COMBAT.monsterWindupSec);
    assert(!z.huntKey && !z.stalker && z.raidCoreId === ha.id && !z.leaving, `stalker: huntKey ${z.huntKey}, raid ${z.raidCoreId}, leaving ${!!z.leaving}`);
    game.monsters.clear();
    A.p.x = spot.x;
    A.p.y = spot.y;
    const z2 = addMonster(game, 'zombie', spot.x + 8, spot.y, { huntKey: A.p.key, stalker: true });
    setNight(game, false);
    sim(game, 0.2);
    assert(!z2.huntKey && !z2.stalker && !z2.noBurn, `at dawn: huntKey ${z2.huntKey}, stalker ${z2.stalker}`);
    heal(A.p);
    return `${budget} stalkers, raid ${ha.id}`;
  }

  check(`${tag} day 3: no safe zone any more (a wolf next to a player attacks, even near the core)`, () => {
    reset();
    world.day = 3;
    setNight(game, false);
    const spot = spotAround(game, ha, 2, SAFE_RADIUS - 1);
    A.p.x = spot.x;
    A.p.y = spot.y;
    const w = addMonster(game, 'wolf', spot.x + 0.9, spot.y);
    w.x = spot.x + 0.8;
    w.y = spot.y;
    sim(game, 2);
    assert(A.p.hp < A.p.eff.maxHp, 'wolf did not attack on day 3');
    heal(A.p);
  });

  check(`${tag} alerts: no_station after a craft without its station (expires); crafting next to a workbench; boss alert for a hurt boss within 20 tiles`, () => {
    reset();
    clearBuilt();
    world.day = 3;
    setNight(game, false);
    const spot = spotAround(game, ha, HOME_CLAIM_RADIUS + 3, HOME_CLAIM_RADIUS + 8);
    A.p.x = spot.x;
    A.p.y = spot.y;
    A.p.inv = emptyInventory(INV_SIZE);
    addItem(A.p.inv, 'wood', 5);
    addItem(A.p.inv, 'stone', 12);
    addItem(A.p.inv, 'fiber', 4);
    game.handleMessage(A.s, { t: 'craft', recipe: 'stone_sword' });
    assert(countItem(A.p.inv, 'stone_sword') === 0, 'crafted without a workbench');
    assert(alertsFor(game, A.p).includes('no_station'), `alerts ${alertsFor(game, A.p)}`);
    world.simTime += 4;
    assert(!alertsFor(game, A.p).includes('no_station'), 'no_station did not expire');
    const t = buildTile(A.p, 1, 2.5);
    world.addBuilding('workbench', t.x, t.y, A.p.name);
    game.handleMessage(A.s, { t: 'craft', recipe: 'stone_sword' });
    assert(countItem(A.p.inv, 'stone_sword') === 1, 'not crafted next to the workbench');
    const boss = addMonster(game, 'nest_lord', spot.x + 6, spot.y);
    assert(!alertsFor(game, A.p).includes('boss'), 'boss alert before it noticed anyone');
    boss.hp = boss.maxHp - 1;
    assert(alertsFor(game, A.p).includes('boss'), 'no boss alert');
    game.monsters.clear();
    clearBuilt();
  });

  check(`${tag} combat: one pipeline (weapon × upgrade × Strength × gear Attack, rounded once; no fog); crits ×${COMBAT.critMult} with fx 'crit'; at least ${COMBAT.minDamage}`, () => {
    combatSetup();
    const spot = openStrip(2);
    A.p.x = spot.x;
    A.p.y = spot.y;
    hold(A.p, 'stone_sword');
    A.p.inv[0]!.lvl = 2;
    A.p.gear = { atk: 10, def: 0, set: null };
    refreshPower(A.p);
    const w = monAt('brute', spot.x + 1.2, spot.y);
    w.hp = w.maxHp = 1e4; // a strong innate talent + warrior must not kill it in four hits
    const notes: string[] = [];
    for (const [night, crit] of [[false, false], [false, true], [true, false], [true, true]] as const) {
      setNight(game, night);
      setCritRandom(() => (crit ? 0 : 1));
      const mark = A.msgs.length;
      const hp0 = w.hp;
      hit(game, A, w.id);
      const dealt = hp0 - w.hp;
      const exp = want(16, 1, { upgrade: 2, crit });
      const manual = Math.max(1, Math.round(16 * 1.4 * A.p.eff.damageMult * A.p.power.meleeMult * 1.1 * (crit ? A.p.power.critMult : 1)));
      assert(exp === manual && dealt === exp, `night=${night} crit=${crit}: dealt ${dealt}, pipeline ${exp}, by hand ${manual}`);
      const fx = A.msgs.slice(mark).filter((m) => m.t === 'fx' && (m.kind === 'crit' || m.kind === 'dmg'));
      assert(fx.length === 1 && fx[0].t === 'fx' && fx[0].kind === (crit ? 'crit' : 'dmg'), `fx ${JSON.stringify(fx)}`);
      notes.push(`${night ? 'night' : 'day'}${crit ? ' crit' : ''} ${dealt}`);
    }
    // A tiny hit (×0.1) still does at least minDamage.
    assert(playerHitDamage({ base: 5, upgrade: 0, strengthMult: 1, gearAtk: 0, skillMult: 0.1, crit: false }) === COMBAT.minDamage, 'min damage');
    assert(critChance(weaponStats('stone_sword'), 0) === ITEMS.stone_sword.crit && critChance(weaponStats(null), 0) === COMBAT.baseCritChance, 'crit chances');
    assert(critChance(weaponStats('guardian_sword'), 5) === COMBAT.maxCritChance, 'crit cap');
    setNight(game, false);
    game.monsters.clear();
    return notes.join(', ');
  });

  check(`${tag} combat: a monster hit takes at most ${COMBAT.hitCapFraction * 100}% of max hp (boss ${COMBAT.bossHitCapFraction * 100}%); hunger is not capped`, () => {
    combatSetup();
    const max = A.p.eff.maxHp;
    damagePlayer(game, A.p, 1e5, { fromMonster: true });
    assert(Math.abs(max - A.p.hp - max * COMBAT.hitCapFraction) < 1e-6 && !A.p.dead, `took ${max - A.p.hp} of ${max}`);
    heal(A.p);
    damagePlayer(game, A.p, 1e5, { fromMonster: true, boss: true });
    assert(Math.abs(max - A.p.hp - max * COMBAT.bossHitCapFraction) < 1e-6 && !A.p.dead, `boss took ${max - A.p.hp} of ${max}`);
    heal(A.p);
    const small = max * 0.1;
    damagePlayer(game, A.p, small, { fromMonster: true });
    const wantSmall = monsterHitOnPlayer({ amount: small, toughnessMult: A.p.eff.damageTakenMult, def: A.p.power.def, maxHp: max, boss: false });
    assert(Math.abs(max - A.p.hp - wantSmall) < 1e-6, `small hit ${max - A.p.hp}, want ${wantSmall}`);
    heal(A.p);
    damagePlayer(game, A.p, max * 0.9, { by: 'hunger' });
    assert(Math.abs(A.p.hp - max * 0.1) < 1e-6, `hunger damage capped: ${A.p.hp}`);
    heal(A.p);
    return `max ${max}: cap ${max * COMBAT.hitCapFraction}, boss ${max * COMBAT.bossHitCapFraction}`;
  });

  check(`${tag} combat: monster scaling is one capped curve (days 1/5/10/20/40, night and day); spawns use it`, () => {
    const curve = (c: { start: number; early: number; knee: number; late: number; cap: number }, day: number) => {
      const d = Math.max(0, day - 1);
      return Math.min(c.cap, c.start + c.early * Math.min(d, c.knee) + c.late * Math.max(0, d - c.knee));
    };
    const rows: string[] = [];
    for (const day of [1, 5, 10, 20, 40]) {
      for (const night of [true, false]) {
        const sc = monsterScale(day, night);
        const c = night ? MONSTER_SCALING.night : MONSTER_SCALING.day;
        assert(Math.abs(sc.hp - curve(c.hp, day)) < 1e-9 && Math.abs(sc.damage - curve(c.damage, day)) < 1e-9, `day ${day} night=${night}: ${JSON.stringify(sc)}`);
        assert(sc.hp <= c.hp.cap && sc.damage <= c.damage.cap, 'over the cap');
      }
      const n = monsterScale(day, true);
      rows.push(`d${day} night ×${fmt(n.hp, 2)}/×${fmt(n.damage, 2)}`);
    }
    assert(monsterScale(1, true).hp === 1 && Math.abs(monsterScale(1, true).damage - MONSTER_SCALING.night.damage.start) < 1e-9, 'day 1');
    assert(monsterScale(999, true).hp === MONSTER_SCALING.night.hp.cap && monsterScale(999, false).damage === MONSTER_SCALING.day.damage.cap, 'caps');
    for (let d = 2; d <= 60; d++) assert(monsterScale(d, true).hp >= monsterScale(d - 1, true).hp, `not monotonic at day ${d}`);
    combatSetup();
    world.day = 10;
    setNight(game, true);
    const z = game.mobs.add('zombie', A.p.x + 30, A.p.y);
    const sc = monsterScale(10, true);
    assert(z.maxHp === Math.round(MONSTERS.zombie.maxHp * sc.hp) && Math.abs(z.dmgMult - sc.damage) < 1e-9, `spawned zombie ${z.maxHp} hp ×${z.dmgMult}`);
    game.monsters.delete(z.id);
    setNight(game, false);
    return rows.join(', ');
  });

  check(`${tag} combat: weapons differ (spear reach + knockback, guardian sword best dps, bow range ${ITEMS.bow.ranged!.range} and arrows)`, () => {
    const sp = weaponStats('spear');
    const sw = weaponStats('stone_sword');
    const gs = weaponStats('guardian_sword');
    const bow = weaponStats('bow');
    const fist = weaponStats(null);
    const dps = (w: ReturnType<typeof weaponStats>) => w.damage / w.cooldown;
    assert(sp.range > sw.range && sp.range > gs.range && sw.range === HIT_RANGE, `reach spear ${sp.range} sword ${sw.range} guardian ${gs.range}`);
    assert(sp.knockback > 0 && sw.knockback === 0, 'knockback');
    assert(dps(gs) > dps(sw) && dps(sw) > dps(sp) && dps(sw) > dps(fist) && dps(gs) > dps(bow), `dps ${fmt(dps(fist))} ${fmt(dps(sp))} ${fmt(dps(sw))} ${fmt(dps(gs))} ${fmt(dps(bow))}`);
    assert(gs.stamina === 2 && sw.stamina === HIT_STAMINA_COST, 'stamina per hit');
    assert(bow.ranged && bow.ranged.range === 8 && bow.range === 8 && bow.ranged.ammo === 'arrow' && bow.ranged.speed === 14 && bow.damage === 6, `bow ${JSON.stringify(bow)}`);
    assert(!sp.ranged && !sw.ranged && fist.damage === 5, 'melee');
    return `dps fist ${fmt(dps(fist))}, spear ${fmt(dps(sp))}, sword ${fmt(dps(sw))}, guardian ${fmt(dps(gs))}, bow ${fmt(dps(bow))}`;
  });

  check(`${tag} combat: spear knockback pushes a monster ${ITEMS.spear.knockback} tiles away (not into walls); bosses stand`, () => {
    combatSetup();
    const spot = openStrip(4);
    A.p.x = spot.x;
    A.p.y = spot.y;
    hold(A.p, 'spear');
    const w = monAt('brute', spot.x + 1.5, spot.y);
    const x0 = w.x;
    hit(game, A, w.id);
    assert(w.hp < w.maxHp, 'no damage');
    const pushed = w.x - x0;
    assert(Math.abs(pushed - ITEMS.spear.knockback!) < 0.05 && Math.abs(w.y - spot.y) < 1e-6, `pushed ${fmt(pushed, 2)}`);
    game.monsters.clear();
    // Toward a solid tile: it stops before it, never inside.
    let wall: { x: number; y: number } | null = null;
    for (let ty = Math.floor(spot.y) - 40; ty < spot.y + 40 && !wall; ty++) {
      for (let tx = Math.floor(spot.x) - 40; tx < spot.x + 40 && !wall; tx++) {
        if (!world.inBounds(tx, ty) || !world.inBounds(tx - 4, ty)) continue;
        if (!circleBlocked(world, tx + 0.5, ty + 0.5, 0.3, true)) continue;
        if (!spotFree(world, tx - 2.1, ty + 0.5) || circleBlocked(world, tx - 1.1, ty + 0.5, 0.5, true) || game.houses.nearAnyHouse(tx, ty, 3)) continue;
        wall = { x: tx, y: ty };
      }
    }
    if (wall) {
      A.p.x = wall.x - 2.1;
      A.p.y = wall.y + 0.5;
      const b = monAt('brute', wall.x - 1.1, wall.y + 0.5);
      hit(game, A, b.id);
      assert(!circleBlocked(world, b.x, b.y, 0.5, true) && b.x < wall.x, `knocked into the wall: ${fmt(b.x, 2)}`);
      game.monsters.clear();
    }
    // A boss is not knocked back.
    A.p.x = spot.x;
    A.p.y = spot.y;
    const lord = monAt('nest_lord', spot.x + 1.6, spot.y);
    const lx = lord.x;
    hit(game, A, lord.id);
    assert(lord.hp < lord.maxHp && lord.x === lx, `boss moved ${lord.x - lx}`);
    game.monsters.clear();
    return `pushed ${fmt(pushed, 2)}${wall ? ', stopped by a wall' : ''}`;
  });

  check(`${tag} combat: a bow arrow flies (dist / ${ITEMS.bow.ranged!.speed}) before its damage lands, exactly once; a dead target takes nothing`, () => {
    combatSetup();
    const spot = openStrip(7);
    A.p.x = spot.x;
    A.p.y = spot.y;
    hold(A.p, 'bow', [['arrow', 10]]);
    const w = monAt('brute', spot.x + 7, spot.y);
    const mark = A.msgs.length;
    hit(game, A, w.id);
    const fx = fxSince(A, mark, 'arrow');
    const dur = 7 / ITEMS.bow.ranged!.speed!;
    assert(fx.length === 1 && Math.abs((fx[0].dur ?? 0) - dur) < 0.02 && fx[0].x2 === Math.round(w.x * 100) / 100, `arrow fx ${JSON.stringify(fx)}`);
    assert(countItem(A.p.inv, 'arrow') === 9, 'no arrow used');
    world.simTime += dur - 0.1;
    game.projectiles.update();
    assert(w.hp === w.maxHp, 'damage before arrival');
    world.simTime += 0.15;
    game.projectiles.update();
    assert(w.maxHp - w.hp === want(6, 1, { type: 'ranged' }), `arrival: −${w.maxHp - w.hp}, want ${want(6, 1, { type: 'ranged' })}`);
    world.simTime += 5;
    game.projectiles.update();
    assert(w.maxHp - w.hp === want(6, 1, { type: 'ranged' }) && game.projectiles.size === 0, 'damage twice');
    // The target dies before the arrow lands: nothing happens (no error).
    hit(game, A, w.id);
    damageMonster(game, w, 1e6);
    world.simTime += 1;
    game.projectiles.update();
    assert(!game.monsters.has(w.id) && game.projectiles.size === 0, 'arrow at a dead monster');
    return `${fmt(dur, 2)} s flight`;
  });

  check(`${tag} combat: monsters wind up ${COMBAT.monsterWindupSec}s (MonsterState.wind) before a melee hit; stepping out of reach makes it miss`, () => {
    combatSetup();
    const spot = openStrip(5);
    const runFor = (sec: number) => {
      for (let t = 0; t < sec - 1e-9; t += 0.05) {
        world.simTime += 0.05;
        game.mobs.update(0.05);
      }
    };
    A.p.x = spot.x;
    A.p.y = spot.y;
    const w = monAt('wolf', spot.x + 0.9, spot.y);
    runFor(0.05);
    assert(w.windUntil !== undefined, 'no wind-up next to the player');
    const st = monsterState(w, world.simTime);
    assert(st.wind !== undefined && st.wind > 0 && st.wind <= monsterWindup('wolf'), `wind ${st.wind}`);
    const hp0 = A.p.hp;
    runFor(0.1);
    assert(A.p.hp === hp0, 'hit before the wind-up ended');
    runFor(monsterWindup('wolf'));
    const took = hp0 - A.p.hp;
    assert(took > 0 && monsterState(w, world.simTime).wind === undefined, `no hit after the wind-up (took ${took})`);
    // Cancelled: the player steps away during the wind-up.
    heal(A.p);
    w.nextAttack = 0;
    w.x = spot.x + 0.9;
    w.y = spot.y;
    runFor(0.05);
    assert(w.windUntil !== undefined, 'no second wind-up');
    const end = w.windUntil;
    A.p.x = spot.x - 2.5; // out of reach + slack
    const hp1 = A.p.hp;
    while (world.simTime < end + 0.06) runFor(0.05);
    assert(A.p.hp === hp1, `hit landed although the player stepped out (${hp1} -> ${A.p.hp})`);
    game.monsters.clear();
    return `took ${fmt(took)} when staying`;
  });

  check(`${tag} combat: monsters push apart below (r1 + r2) × ${COMBAT.monsterSeparation}, not into walls`, () => {
    combatSetup();
    const spot = openStrip(3);
    const a = monAt('zombie', spot.x + 1, spot.y);
    const b = monAt('zombie', spot.x + 1, spot.y);
    const c = monAt('brute', spot.x + 1.2, spot.y);
    const list = [a, b, c];
    for (let i = 0; i < 6; i++) {
      separateMonsters(list, (m, dx, dy) => {
        const r = MONSTERS[m.kind].radius ?? 0.35;
        const res = moveCircle(world, m.x, m.y, dx, dy, r, true);
        m.x = res.x;
        m.y = res.y;
      });
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const ri = MONSTERS[list[i].kind].radius ?? 0.35;
        const rj = MONSTERS[list[j].kind].radius ?? 0.35;
        const d = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y);
        assert(d >= (ri + rj) * COMBAT.monsterSeparation * 0.95, `${i}-${j} still ${fmt(d, 2)} apart`);
      }
      assert(!circleBlocked(world, list[i].x, list[i].y, MONSTERS[list[i].kind].radius ?? 0.35, true), 'pushed into something solid');
    }
    game.monsters.clear();
    // Through the tick too (open world; the player near, or far monsters despawn).
    A.p.x = spot.x - 2;
    A.p.y = spot.y;
    const d0 = monAt('zombie', spot.x + 2, spot.y);
    const d1 = monAt('zombie', spot.x + 2, spot.y);
    game.mobs.update(0.05);
    assert(Math.hypot(d0.x - d1.x, d0.y - d1.y) > 0.3, `tick did not separate: ${fmt(d0.x,3)},${fmt(d0.y,3)} ${fmt(d1.x,3)},${fmt(d1.y,3)} alive ${game.monsters.has(d0.id)} ${game.monsters.has(d1.id)} spot ${spot.x},${spot.y}`);
    game.monsters.clear();
  });

  check(`${tag} skills: owned skills, the bar (sanitized), refusals (empty, cooldown, GCD, stamina, ammo, weapon, dead)`, () => {
    // Since 2026-12-18 skills are owned levels (scrolls, S2's test-scrolls); this test sets them directly.
    combatSetup({ heavy_strike: 1, second_wind: 1, whirlwind: 1 });
    A.p.level = 4;
    refreshEffects(A.p);
    heal(A.p);
    A.p.stamina = A.p.eff.maxStamina;
    const spot = openStrip(3);
    A.p.x = spot.x;
    A.p.y = spot.y;
    hold(A.p, 'stone_sword');
    game.handleMessage(A.s, { t: 'skillBar', bar: ['heavy_strike', 'second_wind', 'whirlwind', null] });
    assert(A.p.skillBar.join() === 'heavy_strike,second_wind,whirlwind,', `bar ${A.p.skillBar}`);
    const self = game.selfStateFor(A.p);
    assert(self.skills?.whirlwind === 1 && self.skillBar?.[2] === 'whirlwind', `SelfState ${JSON.stringify(self.skills)}`);
    game.handleMessage(A.s, { t: 'skillBar', bar: ['whirlwind', 'whirlwind', 'battle_focus', 'x'] });
    assert(A.p.skillBar.join() === 'whirlwind,,,', `sanitized bar ${JSON.stringify(A.p.skillBar)}`);
    game.handleMessage(A.s, { t: 'skillBar', bar: ['heavy_strike', 'second_wind', 'whirlwind'] });

    const w = monAt('brute', spot.x + 1.2, spot.y);
    const notes: string[] = [];
    const refused = (what: string, fn: () => void, text: string) => {
      const hp = w.hp;
      const st = A.p.stamina;
      A.p.lastSkillToastAt = -1e9;
      const m0 = A.msgs.length;
      fn();
      const ts = toastsSince(A, m0);
      assert(w.hp === hp && A.p.stamina === st && ts.some((t) => t.includes(text)), `${what}: hp ${hp}->${w.hp}, toasts ${JSON.stringify(ts)}`);
      notes.push(what);
    };
    refused(
      'empty slot',
      () => {
        A.p.skillBar = [null, null, null];
        skillCast(A, 0, w.x, w.y);
        A.p.skillBar = ['heavy_strike', 'second_wind', 'whirlwind'];
      },
      'trống',
    );
    // A cast: damage, stamina, cooldowns, cast counter, the normal hit cooldown.
    const hp0 = w.hp;
    const st0 = A.p.stamina;
    const n0 = A.p.castN;
    skillCast(A, 0, w.x, w.y, w.id);
    assert(hp0 - w.hp === want(16, SKILLS.heavy_strike.mult[0]) && A.p.stamina === st0 - SKILLS.heavy_strike.stamina[0], `heavy strike −${hp0 - w.hp}, want ${want(16, SKILLS.heavy_strike.mult[0])}`);
    assert(A.p.castN === n0 + 1 && A.p.cast === 'heavy_strike' && performance.now() - A.p.lastHitAt < 1000, 'cast counters / hit cooldown');
    const pub = game.selfStateFor(A.p);
    assert(pub.skillCd?.heavy_strike && Math.abs(pub.skillCd.heavy_strike - SKILLS.heavy_strike.cooldown[0]) < 0.11 && pub.skillCd.second_wind === SKILL_GCD_SEC, `skillCd ${JSON.stringify(pub.skillCd)}`);
    A.p.stamina = A.p.eff.maxStamina * 0.2;
    refused('GCD', () => skillCast(A, 1, w.x, w.y), 'đang hồi');
    world.simTime += SKILL_GCD_SEC + 0.01;
    refused('cooldown', () => skillCast(A, 0, w.x, w.y), 'đang hồi');
    world.simTime += SKILLS.heavy_strike.cooldown[0];
    A.p.stamina = 0;
    refused('stamina', () => skillCast(A, 0, w.x, w.y), 'thể lực');
    A.p.stamina = A.p.eff.maxStamina;
    // Wrong weapon both ways, ammo.
    hold(A.p, 'bow');
    refused('melee skill with a bow', () => skillCast(A, 0, w.x, w.y), 'cận chiến');
    A.p.level = 30;
    refreshEffects(A.p);
    A.p.stamina = A.p.eff.maxStamina;
    setCls(A.p, 'ranger'); // bow skills are the ranger's (RPG overhaul)
    A.p.skills = { piercing_arrow: 1, heavy_strike: 1 };
    A.p.skillBar = ['piercing_arrow', 'heavy_strike', null];
    refused('no arrows', () => skillCast(A, 0, w.x, w.y), 'mũi tên');
    hold(A.p, 'stone_sword', [['arrow', 5]]);
    refused('bow skill with a sword', () => skillCast(A, 0, w.x, w.y), 'cung');
    refused(
      'no monster in reach',
      () => {
        setCls(A.p, 'warrior');
        A.p.x = spot.x - 3;
        skillCast(A, 1, w.x, w.y, w.id);
        A.p.x = spot.x;
      },
      'Không có quái',
    );
    game.monsters.clear();
    game.monsters.clear();
    // Dead: nothing, silently.
    A.p.dead = true;
    const before = A.msgs.length;
    skillCast(A, 1, A.p.x + 1, A.p.y);
    assert(A.msgs.length === before, 'a dead player cast');
    heal(A.p);
    return notes.join(', ');
  });

  check(`${tag} skills: whirlwind hits all around, piercing arrow ×${SKILLS.piercing_arrow.pierceFalloff} per monster, multi shot uses its arrows, explosive arrow, heal, second wind, Battle Focus crits`, () => {
    combatSetup(
      { whirlwind: 1, shield_breaker: 1, piercing_arrow: 1, multi_shot: 1, explosive_arrow: 1, emergency_heal: 1, battle_focus: 1, second_wind: 1 },
      ['whirlwind', 'piercing_arrow', 'multi_shot'],
    );
    const spot = openStrip(7);
    A.p.x = spot.x;
    A.p.y = spot.y;
    const ready = () => {
      A.p.skillReady = {};
      A.p.gcdUntil = -1e9;
      A.p.stamina = A.p.eff.maxStamina;
    };
    const notes: string[] = [];
    // Whirlwind: three brutes around within the radius, one outside.
    hold(A.p, 'stone_sword');
    const r = SKILLS.whirlwind.radius![0];
    const around = [monAt('brute', spot.x + 1.3, spot.y), monAt('brute', spot.x - 1.3, spot.y), monAt('brute', spot.x, spot.y + 1.3)];
    const far = monAt('brute', spot.x + r + 2, spot.y);
    let mark = A.msgs.length;
    skillCast(A, 0, spot.x + 1, spot.y);
    const ww = want(16, SKILLS.whirlwind.mult[0], { near: 3 }); // warrior passive: 3 monsters around
    assert(around.every((m) => m.maxHp - m.hp === ww) && far.hp === far.maxHp, `whirlwind ${around.map((m) => m.maxHp - m.hp)} far ${far.maxHp - far.hp}, want ${ww}`);
    assert(fxSince(A, mark, 'burst').some((f) => f.r === r), 'no burst fx');
    notes.push(`whirlwind 3 × ${ww}`);
    game.monsters.clear();

    // Piercing arrow: three brutes on a line; damage on arrival, × falloff^i. Bow skills are the ranger's.
    setCls(A.p, 'ranger');
    ready();
    hold(A.p, 'bow', [['arrow', 20]]);
    const line = [2, 4, 6].map((d) => monAt('brute', spot.x + d, spot.y));
    const offLine = monAt('brute', spot.x + 3, spot.y + 2);
    mark = A.msgs.length;
    skillCast(A, 1, spot.x + 9, spot.y);
    assert(line.every((m) => m.hp === m.maxHp), 'piercing damage before arrival');
    assert(countItem(A.p.inv, 'arrow') === 20 - SKILLS.piercing_arrow.ammo![0] && fxSince(A, mark, 'arrow').length === 1, 'piercing ammo / fx');
    world.simTime += 1;
    game.projectiles.update();
    const pf = SKILLS.piercing_arrow.pierceFalloff!;
    const pm = SKILLS.piercing_arrow.mult[0];
    const got = line.map((m) => m.maxHp - m.hp);
    assert(got.every((g, i) => g === want(6, pm * pf ** i, { type: 'ranged' })) && offLine.hp === offLine.maxHp, `piercing ${got}, want ${[0, 1, 2].map((i) => want(6, pm * pf ** i, { type: 'ranged' }))}`);
    notes.push(`piercing ${got.join('/')}`);
    game.monsters.clear();

    // Multi shot: arrows fanned, one fx each, its arrows used.
    ready();
    const before = countItem(A.p.inv, 'arrow');
    const fan = monAt('brute', spot.x + 3, spot.y);
    mark = A.msgs.length;
    skillCast(A, 2, spot.x + 5, spot.y);
    const arrows = fxSince(A, mark, 'arrow');
    assert(arrows.length === SKILLS.multi_shot.arrows![0] && countItem(A.p.inv, 'arrow') === before - SKILLS.multi_shot.ammo![0], `multi shot ${arrows.length} fx, arrows ${before} -> ${countItem(A.p.inv, 'arrow')}`);
    world.simTime += 1;
    game.projectiles.update();
    assert(fan.hp < fan.maxHp, 'the middle arrow missed a monster straight ahead');
    notes.push(`multi shot ${arrows.length} arrows, −${fan.maxHp - fan.hp}`);
    game.monsters.clear();

    // Explosive arrow: flies to the aim point, then hits everything within the radius there.
    ready();
    A.p.skillBar = ['explosive_arrow', 'emergency_heal', 'battle_focus'];
    const e1 = monAt('brute', spot.x + 5, spot.y + 0.5);
    const e2 = monAt('brute', spot.x + 5.6, spot.y - 0.6);
    const e3 = monAt('brute', spot.x + 1, spot.y);
    mark = A.msgs.length;
    skillCast(A, 0, spot.x + 5, spot.y);
    assert(e1.hp === e1.maxHp, 'explosion before arrival');
    world.simTime += 1;
    game.projectiles.update();
    const ex = want(6, SKILLS.explosive_arrow.mult[0], { type: 'ranged' });
    assert(e1.maxHp - e1.hp === ex && e2.maxHp - e2.hp === ex && e3.hp === e3.maxHp, `explosion ${e1.maxHp - e1.hp}/${e2.maxHp - e2.hp}/${e3.maxHp - e3.hp}, want ${ex}`);
    assert(fxSince(A, mark, 'burst').some((f) => f.r === SKILLS.explosive_arrow.radius![0]), 'no explosion burst');
    game.monsters.clear();

    // Emergency heal: a fraction of max hp.
    ready();
    A.p.hp = A.p.eff.maxHp * 0.3;
    skillCast(A, 1, A.p.x, A.p.y);
    const healWant = A.p.eff.maxHp * 0.3 + healAmount(A.p.eff.maxHp * SKILLS.emergency_heal.heal![0], A.p.power.healMult);
    assert(Math.abs(A.p.hp - healWant) < 1e-6, `healed to ${A.p.hp}, want ${healWant}`);
    // Second wind: a fraction of max stamina.
    ready();
    A.p.skillBar = ['second_wind', 'emergency_heal', 'battle_focus'];
    A.p.stamina = 0;
    skillCast(A, 0, A.p.x, A.p.y);
    assert(Math.abs(A.p.stamina - A.p.eff.maxStamina * SKILLS.second_wind.restore![0]) < 1e-6, `stamina ${A.p.stamina}`);

    // Battle Focus: a roll of 0.15 is no crit for a warrior's sword (8% + AGI), but is with +20%; it ends on death.
    setCls(A.p, 'warrior');
    ready();
    hold(A.p, 'stone_sword');
    setCritRandom(() => 0.15);
    const t = monAt('brute', spot.x + 1.2, spot.y);
    hit(game, A, t.id);
    assert(t.maxHp - t.hp === want(16), `no focus: −${t.maxHp - t.hp}`);
    skillCast(A, 2, A.p.x, A.p.y);
    assert(game.selfStateFor(A.p).focus === SKILLS.battle_focus.selfStatus!.dur[0], `focus ${game.selfStateFor(A.p).focus}`);
    mark = A.msgs.length;
    const hpT = t.hp;
    hit(game, A, t.id);
    assert(hpT - t.hp === want(16, 1, { crit: true }) && fxSince(A, mark, 'crit').length === 1, `focus crit −${hpT - t.hp}, want ${want(16, 1, { crit: true })}`);
    world.simTime += SKILLS.battle_focus.selfStatus!.dur[0] + 0.1;
    assert(game.selfStateFor(A.p).focus === undefined, 'focus did not end');
    A.p.status.push({ id: 'focus', until: world.simTime + 5, power: 0.2, src: A.p.key });
    damagePlayer(game, A.p, 1e9, { by: 'test' });
    assert(A.p.dead && !A.p.status.some((x) => x.id === 'focus'), 'focus kept after death');
    heal(A.p);
    setCritRandom(() => 1);
    game.monsters.clear();
    return notes.join('; ');
  });

  check(`${tag} skills: shield breaker ×${SKILLS.shield_breaker.bossMult} on bosses; save → load keeps skills and the bar (old saves: none; corrupt: refunded)`, () => {
    combatSetup({ shield_breaker: 2, heavy_strike: 1 }, ['shield_breaker', null, 'heavy_strike']);
    const spot = openStrip(3);
    A.p.x = spot.x;
    A.p.y = spot.y;
    hold(A.p, 'stone_sword');
    const lord = monAt('nest_lord', spot.x + 1.4, spot.y);
    skillCast(A, 0, lord.x, lord.y, lord.id);
    const sb = want(16, SKILLS.shield_breaker.mult[1] * SKILLS.shield_breaker.bossMult!);
    assert(lord.maxHp - lord.hp === sb, `shield breaker on a boss −${lord.maxHp - lord.hp}, want ${sb}`);
    game.monsters.clear();
    // Save / load.
    const save = playerToSave(A.p);
    assert(JSON.stringify(save.skills) === JSON.stringify({ shield_breaker: 2, heavy_strike: 1 }) && save.skillBar?.join() === 'shield_breaker,,heavy_strike', `save ${JSON.stringify(save.skills)} ${save.skillBar}`);
    const back = playerFromSave('alice', JSON.parse(JSON.stringify(save)), world);
    assert(back.skills.shield_breaker === 2 && back.skills.heavy_strike === 1 && back.skillBar.join() === 'shield_breaker,,heavy_strike,', `loaded ${JSON.stringify(back.skills)} ${back.skillBar}`);
    const old = JSON.parse(JSON.stringify(save));
    delete old.skills;
    delete old.skillBar;
    const o = playerFromSave('alice', old, world);
    assert(Object.keys(o.skills).length === 0 && o.skillBar.length === 4 && o.skillBar.every((x) => x === null), `old save ${JSON.stringify(o.skills)}`);
    // Unknown ids dropped, levels clamped to SKILL_MAX_LEVEL, skills of a class not unlocked dropped.
    const bad = playerFromSave('alice', { ...JSON.parse(JSON.stringify(save)), cls: 'warrior', classes: ['warrior'], level: 1, skills: { heavy_strike: 9, taunt: 2, nope: 2 }, skillBar: ['taunt', 'nope', 'heavy_strike'] }, world);
    assert(JSON.stringify(bad.skills) === JSON.stringify({ heavy_strike: 5 }) && bad.skillBar.join() === ',,heavy_strike,', `corrupt ${JSON.stringify(bad.skills)} ${bad.skillBar}`);
    return `−${sb} on the lord`;
  });

  // ---- RPG overhaul 2026-12-18: classes, attributes, power, statuses, rarity (server/src/status.ts, classes.ts)
  check(`${tag} rpg: computePower per class (warrior melee, ranger bow + crit + range, guardian def + taken, druid magic + heal + stamina)`, () => {
    const at = (cls: Player['cls'], level = 10) => computePower({ cls, level, alloc: {}, equip: {}, held: null, gearAtk: 0, gearDef: 0 });
    const w = at('warrior');
    const r = at('ranger');
    const g = at('guardian');
    const d = at('druid');
    const n = at(null);
    assert(w.meleeMult > r.meleeMult && w.meleeMult > g.meleeMult && w.meleeMult > d.meleeMult, `melee ${w.meleeMult} ${r.meleeMult} ${g.meleeMult} ${d.meleeMult}`);
    assert(r.rangedMult > w.rangedMult && r.critBonus >= CLASS_PASSIVES.ranger.crit && r.rangeBonus === CLASS_PASSIVES.ranger.range, `ranger ${r.rangedMult} ${r.critBonus}`);
    assert(g.def > w.def && g.def >= CLASS_PASSIVES.guardian.defFlat && g.takenMult === CLASS_PASSIVES.guardian.taken && g.maxHpMult > w.maxHpMult, `guardian def ${g.def}`);
    assert(d.magicMult > w.magicMult && d.healMult >= CLASS_PASSIVES.druid.heal && d.skillStaminaMult === CLASS_PASSIVES.druid.skillStamina && d.magicCdMult < 1, `druid ${d.magicMult} ${d.healMult}`);
    assert(n.attrPoints === attrPointsForLevel(10) && w.attrPoints === 18, `points ${n.attrPoints} ${w.attrPoints}`);
    // Allocated points count, and a held weapon's affixes too.
    const str = computePower({ cls: 'warrior', level: 10, alloc: { str: 10 }, equip: {}, held: { item: 'stone_sword', qty: 1, rar: 2, aff: [{ id: 'str', v: 5 }, { id: 'pen', v: 7 }] }, gearAtk: 0, gearDef: 0 });
    assert(str.attrs.str === w.attrs.str + 15 && str.pen === 7 && str.attrPoints === 8, `alloc + affix: str ${str.attrs.str}, pen ${str.pen}, points ${str.attrPoints}`);
    return `melee W ${fmt(w.meleeMult, 2)}, ranged R ${fmt(r.rangedMult, 2)}, def G ${fmt(g.def)}, magic D ${fmt(d.magicMult, 2)}`;
  });

  check(`${tag} rpg: damage pipeline applies rarity, upgrade, class, gear atk, armor − pen and crit once each`, () => {
    combatSetup();
    const spot = openStrip(2);
    A.p.x = spot.x;
    A.p.y = spot.y;
    hold(A.p, 'stone_sword');
    A.p.inv[0] = { item: 'stone_sword', qty: 1, lvl: 1, rar: 2, aff: [{ id: 'pen', v: 10 }] };
    A.p.gear = { atk: 20, def: 0, set: null };
    refreshPower(A.p);
    setCritRandom(() => 0);
    const w = monAt('brute', spot.x + 1.2, spot.y);
    w.hp = w.maxHp = 1e5;
    w.armor = 40;
    hit(game, A, w.id);
    const dealt = 1e5 - w.hp;
    const pw = A.p.power;
    const manual = Math.round(16 * RARITIES[2].mult * 1.2 * A.p.eff.damageMult * pw.meleeMult * (1 + pw.atk / 100) * (100 / (100 + 40 - 10)) * pw.critMult);
    setCritRandom(() => 1);
    assert(pw.pen === 10 && pw.atk === 20 && dealt === manual && dealt === want(16, 1, { rarity: 2, upgrade: 1, armor: 40, crit: true }), `dealt ${dealt}, by hand ${manual}`);
    assert(armorMult(40, 10) === 100 / 130 && armorMult(10, 40) === 1, 'armorMult');
    game.monsters.clear();
    return `−${dealt}`;
  });

  check(`${tag} rpg: CC diminishing returns ${CC_DR_STEPS.join(' / ')} then immune; bosses ×${BOSS_CC_MULT} and stun → slow; players never stunned or rooted`, () => {
    combatSetup();
    const spot = openStrip(3);
    const wolf = monAt('wolf', spot.x + 2, spot.y);
    const now = () => world.simTime;
    const durs: number[] = [];
    for (let i = 0; i < 4; i++) {
      const ok = applyStatus(game, { kind: 'monster', m: wolf }, 'stun', 2, 1, A.p.key);
      const st = wolf.status?.find((x) => x.id === 'stun');
      durs.push(ok && st ? Math.round((st.until - now()) * 100) / 100 : 0);
      wolf.status = [];
    }
    assert(durs.join() === [2, 1, 0.5, 0].join(), `stun durations ${durs}`);
    world.simTime += CC_DR_WINDOW_SEC + 0.1;
    assert(applyStatus(game, { kind: 'monster', m: wolf }, 'root', 2, 1, A.p.key) && monsterMoveMult(wolf, now()) === 0, 'window passed: root works again');
    assert(applyStatus(game, { kind: 'monster', m: wolf }, 'slow', 3, 0.4, A.p.key) && wolf.status!.some((x) => x.id === 'slow'), 'slow is its own group');
    const lord = monAt('nest_lord', spot.x + 4, spot.y);
    applyStatus(game, { kind: 'monster', m: lord }, 'stun', 2, 1, A.p.key);
    const ls = lord.status ?? [];
    assert(!ls.some((x) => x.id === 'stun') && ls.some((x) => x.id === 'slow' && x.power === BOSS_STUN_AS_SLOW && Math.abs(x.until - now() - 2 * BOSS_CC_MULT) < 1e-6), `boss ${JSON.stringify(ls)}`);
    assert(!monsterDisabled(lord, now()), 'a boss got stunned');
    A.p.status = [];
    A.p.cc = {};
    applyStatus(game, { kind: 'player', p: A.p }, 'stun', 2, 1, 'm1');
    assert(!A.p.status.some((x) => x.id === 'stun') && A.p.status.some((x) => x.id === 'slow' && x.power === PLAYER_CC_AS_SLOW), `player ${JSON.stringify(A.p.status)}`);
    A.p.status = [];
    A.p.cc = {};
    game.monsters.clear();
    return `stun ${durs.join(' / ')}`;
  });

  check(`${tag} rpg: damage over time stacks per source (max ${STATUS_DOT_STACKS}), ticks every second, credits the caster; never takes a player below 1 hp`, () => {
    combatSetup();
    const spot = openStrip(3);
    const z = monAt('brute', spot.x + 2, spot.y);
    z.hp = z.maxHp = 1000;
    applyStatus(game, { kind: 'monster', m: z }, 'poison', 3, 5, A.p.key);
    applyStatus(game, { kind: 'monster', m: z }, 'poison', 3, 7, A.p.key); // same source: refresh, keep the higher
    applyStatus(game, { kind: 'monster', m: z }, 'poison', 3, 2, B.p.key);
    applyStatus(game, { kind: 'monster', m: z }, 'poison', 3, 3, 'm9');
    applyStatus(game, { kind: 'monster', m: z }, 'poison', 3, 4, 'm8'); // 4th source replaces the weakest (2)
    const ps = (z.status ?? []).filter((x) => x.id === 'poison').map((x) => x.power).sort((a, b) => a - b);
    assert(ps.join() === '3,4,7', `stacks ${ps}`);
    world.simTime += 1.0;
    tickMonsterStatus(game, z, world.simTime);
    assert(Math.abs(1000 - z.hp - 14) < 1e-6, `one tick: −${1000 - z.hp}`);
    world.simTime += 5;
    tickMonsterStatus(game, z, world.simTime);
    assert(Math.abs(1000 - z.hp - 42) < 1e-6 && !(z.status ?? []).length, `three ticks: −${1000 - z.hp}, left ${JSON.stringify(z.status)}`);
    // Kill credit: a bleed that kills gives the caster XP.
    const small = monAt('wolf', spot.x + 3, spot.y);
    small.hp = 3;
    const xp0 = B.p.xp + B.p.level * 1e6; // B: not at the max level
    applyStatus(game, { kind: 'monster', m: small }, 'bleed', 2, 5, B.p.key);
    world.simTime += 1;
    tickMonsterStatus(game, small, world.simTime);
    assert(!game.monsters.has(small.id) && B.p.xp + B.p.level * 1e6 > xp0, 'bleed kill gave no XP');
    // Players: dot never kills.
    A.p.hp = 3;
    applyStatus(game, { kind: 'player', p: A.p }, 'poison', 5, 50, 'm1');
    for (let i = 0; i < 6; i++) {
      world.simTime += 1;
      tickPlayerStatus(game, A.p, world.simTime);
    }
    assert(!A.p.dead && A.p.hp === 1, `player after poison: ${A.p.hp}`);
    // Antidote removes it.
    applyStatus(game, { kind: 'player', p: A.p }, 'poison', 5, 1, 'm1');
    hold(A.p, 'antidote', [['antidote', 1]]);
    heal(A.p);
    game.handleMessage(A.s, { t: 'use', slot: 0 });
    assert(!A.p.status.some((x) => x.id === 'poison') && countItem(A.p.inv, 'antidote') === 1, `antidote: ${JSON.stringify(A.p.status)}`);
    game.monsters.clear();
    return 'stacks 3,4,7';
  });

  check(`${tag} rpg: monster hits: evade misses, guard reduces, counter reflects, vampiric heals, onHit status`, () => {
    combatSetup();
    const spot = openStrip(3);
    A.p.x = spot.x;
    A.p.y = spot.y;
    bigHp(A.p);
    A.p.hp = 1e6;
    const wolf = monAt('corrupted_wolf', spot.x + 1, spot.y);
    wolf.hp = wolf.maxHp = 500;
    applyStatus(game, { kind: 'player', p: A.p }, 'evade', 1, 1, A.p.key);
    assert(monsterHitsPlayer(game, wolf, A.p, 10) === 0 && A.p.hp === 1e6, 'evade did not miss');
    A.p.status = [];
    const plain = monsterHitsPlayer(game, wolf, A.p, 10);
    A.p.status = [];
    applyStatus(game, { kind: 'player', p: A.p }, 'guard', 5, 0.25, A.p.key);
    const guarded = monsterHitsPlayer(game, wolf, A.p, 10);
    assert(Math.abs(guarded - plain * 0.75) < 1e-6, `guard ${guarded} vs ${plain}`);
    A.p.status = [];
    applyStatus(game, { kind: 'player', p: A.p }, 'counter', 5, 1.3, A.p.key);
    const hp0 = wolf.hp;
    monsterHitsPlayer(game, wolf, A.p, 10);
    assert(hp0 - wolf.hp === 13, `counter reflected ${hp0 - wolf.hp}`);
    A.p.status = [];
    wolf.mods = ['vampiric'];
    wolf.hp = 400;
    const got = monsterHitsPlayer(game, wolf, A.p, 10);
    assert(Math.abs(wolf.hp - 400 - got * VAMPIRIC_HEAL) < 1e-6, `vampiric ${wolf.hp}`);
    // onHit: corrupted wolves bleed (35%); 50 hits make one surely.
    A.p.status = [];
    for (let i = 0; i < 50; i++) monsterHitsPlayer(game, wolf, A.p, 10);
    assert(A.p.status.some((x) => x.id === 'bleed' && x.src === wolf.id), 'no bleed from a corrupted wolf');
    A.p.status = [];
    game.monsters.clear();
    heal(A.p);
    return `plain ${fmt(plain, 2)}, guarded ${fmt(guarded, 2)}`;
  });

  check(`${tag} rpg: classless hits; class scrolls unlock (out of combat ${CLASS_CHANGE_COMBAT_SEC} s, first skill, starter items, unlocked refused, own alloc per class); classSwitch; pathScroll once at the goal`, () => {
    combatSetup();
    const notes: string[] = [];
    const toastTexts = (from: number) => A.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
    const scrollSlot = (cls: ClassId) => A.p.inv.findIndex((x) => x?.item === CLASS_SCROLLS[cls]);
    A.p.cls = null;
    A.p.classes = [];
    A.p.level = 5;
    refreshEffects(A.p);
    A.p.inv = emptyInventory(INV_SIZE);
    const spot = openStrip(2);
    A.p.x = spot.x;
    A.p.y = spot.y;
    const w = monAt('wolf', spot.x + 1, spot.y);
    let mark = A.msgs.length;
    A.p.lastHitToastAt = -1e9;
    hit(game, A, w.id);
    assert(w.hp < w.maxHp && !toastTexts(mark).some((t) => t.includes('Chọn lớp')), `a classless hit was refused: ${toastTexts(mark)}`);
    game.monsters.clear();
    // First scroll (anywhere, out of combat): class unlocked + active, first skill learned onto the (new) bar,
    // starter items, scroll used up; the classless bar is kept under 'none'.
    A.p.lastCombatSim = -1e9;
    A.p.skills = { second_wind: 1 };
    A.p.skillBar = ['second_wind', null, null, null];
    addItem(A.p.inv, CLASS_SCROLLS.druid, 1);
    game.handleMessage(A.s, { t: 'use', slot: scrollSlot('druid') });
    assert(A.p.cls === 'druid' && A.p.classes.join() === 'druid' && countItem(A.p.inv, CLASS_SCROLLS.druid) === 0, `scroll: ${A.p.cls}, ${countItem(A.p.inv, CLASS_SCROLLS.druid)} left`);
    assert(countItem(A.p.inv, 'wood_staff') === 1 && A.p.skills.second_wind === 1 && A.p.skills.nature_burst === 1, `starter / skills ${JSON.stringify(A.p.skills)}`);
    assert(A.p.skillBar.join() === 'nature_burst,,,' && A.p.classBars.none?.[0] === 'second_wind', `bars ${A.p.skillBar} / ${JSON.stringify(A.p.classBars)}`);
    // An unlocked class refused (scroll kept).
    addItem(A.p.inv, CLASS_SCROLLS.druid, 1);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'use', slot: scrollSlot('druid') });
    assert(A.p.cls === 'druid' && countItem(A.p.inv, CLASS_SCROLLS.druid) === 1 && toastTexts(mark).some((t) => t.includes('Đã mở khóa lớp này')), `same class: ${toastTexts(mark)}`);
    A.p.inv[scrollSlot('druid')] = null;
    // Attribute points: level 5 = 8 points.
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'attrAdd', attr: 'int', n: 9 });
    assert(A.p.alloc.int === 0 && toastTexts(mark).some((t) => t.includes('8')), 'over-spent attributes');
    const magic0 = A.p.power.magicMult;
    game.handleMessage(A.s, { t: 'attrAdd', attr: 'int', n: 8 });
    assert(Number(A.p.alloc.int) === 8 && A.p.power.attrPoints === 0 && A.p.power.magicMult > magic0, `alloc ${JSON.stringify(A.p.alloc)}`);
    game.handleMessage(A.s, { t: 'attrAdd', attr: 'str', n: 1 });
    assert(A.p.alloc.str === 0, 'spent a point that was not there');
    A.p.lastCombatSim = world.simTime;
    game.handleMessage(A.s, { t: 'attrReset' });
    assert(Number(A.p.alloc.int) === 8, 'reset in combat');
    // A second class by scroll: refused in combat, then anywhere (far from the house) once the lockout is over.
    addItem(A.p.inv, CLASS_SCROLLS.guardian, 1);
    A.p.lastCombatSim = world.simTime - 2;
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'use', slot: scrollSlot('guardian') });
    assert(A.p.cls === 'druid' && countItem(A.p.inv, CLASS_SCROLLS.guardian) === 1 && toastTexts(mark).some((t) => t.includes('giao chiến')), `in combat: ${toastTexts(mark)}`);
    world.simTime += CLASS_CHANGE_COMBAT_SEC;
    const coins = countItem(A.p.inv, 'coin');
    game.handleMessage(A.s, { t: 'use', slot: scrollSlot('guardian') });
    assert(A.p.cls === 'guardian' && A.p.classes.join() === 'guardian,druid' && countItem(A.p.inv, CLASS_SCROLLS.guardian) === 0 && A.p.alloc.int === 0, `changed ${A.p.cls} ${JSON.stringify(A.p.alloc)}`);
    assert(A.p.skills.second_wind === 1 && A.p.skills.nature_burst === 1 && A.p.skills.shield_bash === 1 && A.p.skillBar.join() === 'shield_bash,,,', `skills ${JSON.stringify(A.p.skills)} bar ${A.p.skillBar}`);
    assert(A.p.classAlloc.druid?.int === 8 && A.p.classBars.druid?.[0] === 'nature_burst', `stored druid ${JSON.stringify(A.p.classAlloc)} ${JSON.stringify(A.p.classBars)}`);
    assert(countItem(A.p.inv, 'coin') === coins, 'the class change cost coins');
    assert(countItem(A.p.inv, 'spear') === 1 && countItem(A.p.inv, 'wood_staff') === 1, 'guardian starter spear');
    // classSwitch: locked / active refused; in combat refused; then free, anywhere, restores the druid's alloc and bar.
    for (const [cls, text] of [['warrior', 'Chưa mở khóa'], ['guardian', 'Bạn đang là']] as const) {
      mark = A.msgs.length;
      game.handleMessage(A.s, { t: 'classSwitch', cls });
      assert(A.p.cls === 'guardian' && toastTexts(mark).some((t) => t.includes(text)), `switch ${cls}: ${toastTexts(mark)}`);
    }
    A.p.alloc = { ...A.p.alloc, vit: 2 };
    A.p.lastCombatSim = world.simTime - 1;
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'classSwitch', cls: 'druid' });
    assert(A.p.cls === 'guardian' && toastTexts(mark).some((t) => t.includes('giao chiến')), 'switch in combat');
    world.simTime += CLASS_CHANGE_COMBAT_SEC;
    game.handleMessage(A.s, { t: 'classSwitch', cls: 'druid' });
    assert(A.p.cls === 'druid' && A.p.alloc.int === 8 && A.p.alloc.vit === 0 && A.p.skillBar.join() === 'nature_burst,,,' && A.p.power.magicMult > magic0, `switched ${JSON.stringify(A.p.alloc)} ${A.p.skillBar}`);
    assert(A.p.classAlloc.guardian?.vit === 2 && A.p.classBars.guardian?.[0] === 'shield_bash' && countItem(A.p.inv, 'coin') === coins, `stored guardian ${JSON.stringify(A.p.classAlloc)}`);
    game.handleMessage(A.s, { t: 'classSwitch', cls: 'guardian' });
    assert(A.p.cls === 'guardian' && Number(A.p.alloc.vit) === 2 && A.p.skillBar[0] === 'shield_bash', 'switch back');
    notes.push('switch keeps alloc + bar per class');
    // Ranger after a class: no starter arrows (arrows only on the first class).
    A.p.inv = emptyInventory(INV_SIZE);
    addItem(A.p.inv, CLASS_SCROLLS.ranger, 1);
    game.handleMessage(A.s, { t: 'use', slot: scrollSlot('ranger') });
    assert(A.p.cls === 'ranger' && countItem(A.p.inv, 'bow') === 1 && countItem(A.p.inv, 'arrow') === 0, `ranger: bow ${countItem(A.p.inv, 'bow')}, arrows ${countItem(A.p.inv, 'arrow')}`);
    game.handleMessage(A.s, { t: 'classSwitch', cls: 'guardian' });
    assert(A.p.cls === 'guardian' && Number(A.p.alloc.vit) === 2, 'back to guardian');
    // pathScroll: refused before the goal, one scroll at the goal, refused a second time.
    assert(PATH_GOAL >= 0 && STORY[PATH_GOAL].id === 'path' && STORY[PATH_GOAL - 1]?.id === 'night1', `PATH_GOAL ${PATH_GOAL}`);
    const goal0 = A.p.goal;
    const claimed0 = A.p.pathClaimed;
    A.p.inv = emptyInventory(INV_SIZE);
    A.p.pathClaimed = false;
    A.p.goal = PATH_GOAL - 1;
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'pathScroll', cls: 'ranger' });
    assert(countItem(A.p.inv, CLASS_SCROLLS.ranger) === 0 && !A.p.pathClaimed && toastTexts(mark).some((t) => t.includes('Hoàn thành nhiệm vụ')), `early path: ${toastTexts(mark)}`);
    A.p.goal = PATH_GOAL;
    game.handleMessage(A.s, { t: 'pathScroll', cls: 'nobody' });
    assert(countItem(A.p.inv, CLASS_SCROLLS.ranger) === 0 && !A.p.pathClaimed, 'pathScroll with a bad class');
    game.handleMessage(A.s, { t: 'pathScroll', cls: 'ranger' });
    assert(countItem(A.p.inv, CLASS_SCROLLS.ranger) === 1 && A.p.pathClaimed && A.p.goal === PATH_GOAL + 1, `path: scroll ${countItem(A.p.inv, CLASS_SCROLLS.ranger)}, claimed ${A.p.pathClaimed}, goal ${A.p.goal}`);
    mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'pathScroll', cls: 'druid' });
    assert(countItem(A.p.inv, CLASS_SCROLLS.druid) === 0 && toastTexts(mark).some((t) => t.includes('rồi')), `second path: ${toastTexts(mark)}`);
    A.p.goal = goal0;
    A.p.pathClaimed = claimed0;
    A.p.inv = emptyInventory(INV_SIZE);
    notes.push(`path goal #${PATH_GOAL}`);
    // Look: the first one sets lookSet.
    A.p.lookSet = false;
    game.handleMessage(A.s, { t: 'look', look: { body: 'f', skin: 2, hair: 9, hairColor: 3 } });
    assert(A.p.lookSet && A.p.look.body === 'f' && A.p.look.skin === 2 && A.p.look.hair === 0, `look ${A.p.lookSet} ${JSON.stringify(A.p.look)}`);
    // Save / load keeps class, look, points; an old save has no class.
    A.p.alloc = { str: 0, agi: 0, vit: 3, int: 0, end: 1 };
    const save = JSON.parse(JSON.stringify(playerToSave(A.p)));
    const back = playerFromSave('alice', save, world);
    assert(back.cls === 'guardian' && back.alloc.vit === 3 && back.alloc.end === 1 && back.look.body === 'f', `loaded ${back.cls} ${JSON.stringify(back.alloc)}`);
    assert(back.classes.join() === 'ranger,guardian,druid' && back.classAlloc.druid?.int === 8 && back.classBars.druid?.[0] === 'nature_burst' && back.skills.shield_bash === 1, `loaded classes ${back.classes} ${JSON.stringify(back.classAlloc)}`);
    delete save.cls;
    delete save.classes;
    delete save.classAlloc;
    delete save.classBars;
    delete save.look;
    delete save.lookSet;
    delete save.alloc;
    save.skills = { heavy_strike: 1, second_wind: 1 };
    const old = playerFromSave('alice', save, world);
    assert(old.cls === null && old.look && old.alloc.vit === 0 && !old.skills.heavy_strike && old.skills.second_wind === 1, `old save ${old.cls} ${JSON.stringify(old.skills)}`);
    assert(!old.lookSet, 'an old save without a look has lookSet');
    // Story migration (survival 2026-12-18: saves store the goal id, storyV 3): index-only saves map by the goal ids of
    // their list (v1 without "path", v2 with it); lookSet from the look.
    const saved = JSON.parse(JSON.stringify(playerToSave(A.p)));
    assert(saved.storyV === 3 && saved.goalId === (STORY[A.p.goal]?.id ?? 'done'), `storyV ${saved.storyV} goalId ${saved.goalId}`);
    delete saved.goalId;
    delete saved.storyV;
    delete saved.lookSet;
    saved.goal = 5; // v1 list: 'repair' (the goal right after night1)
    const migrated = playerFromSave('alice', saved, world);
    assert(STORY[migrated.goal]?.id === 'repair' && migrated.lookSet && !migrated.pathClaimed, `migrated goal ${STORY[migrated.goal]?.id}, lookSet ${migrated.lookSet}`);
    saved.goal = 4;
    assert(STORY[playerFromSave('alice', saved, world).goal]?.id === 'night1', 'a v1 night1 save');
    saved.goal = 5;
    saved.storyV = 2;
    assert(STORY[playerFromSave('alice', saved, world).goal]?.id === 'path', 'a v2 path save');
    saved.goalId = 'fish';
    assert(STORY[playerFromSave('alice', saved, world).goal]?.id === 'fish', 'goalId wins');
    saved.goalId = 'done';
    assert(playerFromSave('alice', saved, world).goal === STORY.length, 'finished story');
    const sOld = old.status;
    assert(Array.isArray(sOld) && !sOld.length && old.power.cls === null, 'old save runtime');
    setCls(A.p, 'warrior');
    A.p.level = 30;
    refreshEffects(A.p);
    heal(A.p);
    return notes.join(', ');
  });

  check(`${tag} rpg: rarity rolls, sanitize, save, trade variants; the market refuses non-plain items`, () => {
    combatSetup();
    const seq = (vals: number[]) => {
      let i = 0;
      return () => vals[i++ % vals.length];
    };
    // A roll of 0.99 on the craft weights is rarity 2 (Hiếm): 2 affixes.
    const sl = applyRoll({ item: 'stone_sword', qty: 1 }, CRAFT_RARITY_WEIGHTS, 'warrior', seq([0.99, 0.1, 0.5, 0.3, 0.5]));
    assert(sl.rar === 2 && sl.aff?.length === RARITIES[2].affixes, `roll ${JSON.stringify(sl)}`);
    const tool = applyRoll({ item: 'stone_axe', qty: 1 }, [0, 0, 0, 0, 0, 1], 'warrior');
    assert(!tool.rar && !tool.aff, 'a tool got a rarity');
    const dirty = sanitizeRarity({ item: 'stone_sword', qty: 1, rar: 1, aff: [{ id: 'str', v: 3 }, { id: 'agi', v: 2 }, { id: 'nope' as 'str', v: 1 }] });
    assert(dirty.rar === 1 && dirty.aff?.length === 1, `sanitized ${JSON.stringify(dirty)}`);
    const slots = sanitizeSlots([{ item: 'stone_sword', qty: 1, rar: 3, aff: [{ id: 'crit', v: 4 }] }, { item: 'wood', qty: 5, rar: 3 }], 4);
    assert(slots[0]?.rar === 3 && slots[0]?.aff?.[0].id === 'crit' && slots[1]?.rar === undefined, `sanitizeSlots ${JSON.stringify(slots)}`);
    // Trade: two swords of different rarity are two entries; the variant moves with its affixes.
    const rare: Slot = { item: 'stone_sword', qty: 1, rar: 3, aff: [{ id: 'crit', v: 4 }] };
    const merged = mergeOffer([rare, { item: 'stone_sword', qty: 1 }]);
    assert(merged.length === 2 && merged[0].rar === 3, `merge ${JSON.stringify(merged)}`);
    const a = emptyInventory(INV_SIZE);
    a[0] = { ...rare };
    a[1] = { item: 'stone_sword', qty: 1 };
    const b = emptyInventory(INV_SIZE);
    const r = applyTrade(a, [rare], b, []);
    assert(r.ok && r.b[0]?.rar === 3 && r.b[0]?.aff?.[0].v === 4 && r.a[1]?.item === 'stone_sword' && !r.a[0], `trade ${JSON.stringify(r)}`);
    assert(!holdsOffer(b, [rare]), 'holds a variant it does not have');
    // Same rarity, other affixes: still two entries, and only the offered copy moves.
    const other: Slot = { item: 'stone_sword', qty: 1, rar: 3, aff: [{ id: 'str', v: 2 }] };
    assert(mergeOffer([rare, other]).length === 2 && mergeOffer([rare, { ...rare }]).length === 1, 'merge by affixes');
    const a2 = emptyInventory(INV_SIZE);
    a2[0] = { ...rare };
    a2[1] = { ...other };
    const r2 = applyTrade(a2, [other], emptyInventory(INV_SIZE), []);
    assert(r2.ok && r2.a[0]?.aff?.[0].id === 'crit' && !r2.a[1] && r2.b[0]?.aff?.[0].id === 'str', `trade by affixes ${JSON.stringify(r2)}`);
    // Market: a rare sword cannot be listed; a plain one can.
    A.p.inv = emptyInventory(INV_SIZE);
    A.p.inv[0] = { ...rare };
    const toastTexts = (from: number) => A.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
    const mark = A.msgs.length;
    game.handleMessage(A.s, { t: 'marketPost', give: { item: 'stone_sword', qty: 1 }, want: { item: 'coin', qty: 10 } });
    assert(A.p.inv[0]?.rar === 3 && toastTexts(mark).some((t) => t.includes('đồ thường')), `market: ${toastTexts(mark)}`);
    assert(!isPlainSlot(rare) && isPlainSlot({ item: 'stone_sword', qty: 1 }), 'isPlainSlot');
    // Crafting a weapon rolls a rarity (or not) and keeps it in the bag; reforge needs a stone and an own workbench.
    A.p.inv = emptyInventory(INV_SIZE);
    A.p.inv[0] = { item: 'stone_sword', qty: 1, rar: 2, aff: [{ id: 'str', v: 3 }, { id: 'agi', v: 3 }] };
    const benchSpot = spotAround(game, ha, 1.5, 4);
    A.p.x = benchSpot.x;
    A.p.y = benchSpot.y;
    const bt = buildTile(A.p, 1, 2.5);
    const bench = world.addBuilding('workbench', bt.x, bt.y, A.p.name);
    game.handleMessage(A.s, { t: 'reforge', slot: 0 });
    assert(A.p.inv[0]?.aff?.[0].v === 3 && A.p.inv[0]?.aff?.[1].v === 3, 'reforged without a stone');
    addItem(A.p.inv, 'reforge_stone', 1);
    game.handleMessage(A.s, { t: 'reforge', slot: 0 });
    assert(countItem(A.p.inv, 'reforge_stone') === 0 && A.p.inv[0]?.rar === 2 && A.p.inv[0]?.aff?.length === 2, `reforge ${JSON.stringify(A.p.inv[0])}`);
    removeBuilding(game, bench);
    return `rolled ${JSON.stringify(sl.aff)}`;
  });

  check(`${tag} rpg: class skills (warrior bleed, druid nature burst magic, guardian taunt, ranger evasive roll) and class-locked skills`, () => {
    combatSetup({ heavy_strike: 1 }, ['heavy_strike', null, null, null]);
    const spot = openStrip(6);
    A.p.x = spot.x;
    A.p.y = spot.y;
    const ready = () => {
      A.p.skillReady = {};
      A.p.gcdUntil = -1e9;
      A.p.stamina = A.p.eff.maxStamina;
    };
    hold(A.p, 'stone_sword');
    refreshPower(A.p);
    const z = monAt('brute', spot.x + 1.2, spot.y);
    z.hp = z.maxHp = 1e4;
    skillCast(A, 0, z.x, z.y, z.id);
    const hs = want(16, SKILLS.heavy_strike.mult[0]);
    const bleed = z.status?.find((x) => x.id === 'bleed');
    assert(1e4 - z.hp === hs && bleed && Math.abs(bleed.power - SKILLS.heavy_strike.status!.power[0] * hs) < 1e-6, `heavy strike −${1e4 - z.hp} (want ${hs}), bleed ${JSON.stringify(bleed)}`);
    game.monsters.clear();
    // Druid: nature burst at a point (magic, MAGIC_BASE_DAMAGE without a staff).
    ready();
    setCls(A.p, 'druid');
    A.p.skills = { nature_burst: 1, heavy_strike: 1 };
    A.p.skillBar = ['nature_burst', 'heavy_strike', null, null];
    const b1 = monAt('brute', spot.x + 4, spot.y);
    const b2 = monAt('brute', spot.x + 4.8, spot.y + 0.5);
    for (const m of [b1, b2]) m.hp = m.maxHp = 1e4;
    let mark = A.msgs.length;
    skillCast(A, 0, spot.x + 4.3, spot.y);
    const nb = want(MAGIC_BASE_DAMAGE, SKILLS.nature_burst.mult[0], { type: 'magic' });
    assert(1e4 - b1.hp === nb && 1e4 - b2.hp === nb && fxSince(A, mark, 'burst').length === 1, `nature burst −${1e4 - b1.hp}/−${1e4 - b2.hp}, want ${nb}`);
    assert(Math.abs(A.p.skillReady.nature_burst! - world.simTime - SKILLS.nature_burst.cooldown[0] * A.p.power.magicCdMult) < 1e-6, 'INT cooldown');
    ready();
    mark = A.msgs.length;
    A.p.lastSkillToastAt = -1e9;
    skillCast(A, 1, b1.x, b1.y, b1.id);
    assert(b1.hp === 1e4 - nb, 'a druid used a warrior skill');
    game.monsters.clear();
    // Guardian: taunt.
    ready();
    setCls(A.p, 'guardian');
    A.p.skills = { taunt: 1 };
    A.p.skillBar = ['taunt', null, null, null];
    const t1 = monAt('wolf', spot.x + 2, spot.y);
    skillCast(A, 0, A.p.x, A.p.y);
    assert(tauntTarget(t1, world.simTime) === A.p.key && A.p.status.some((x) => x.id === 'guard'), `taunt ${t1.tauntKey}`);
    game.monsters.clear();
    A.p.status = [];
    // Ranger: evasive roll moves toward the aim and makes monster hits miss.
    ready();
    setCls(A.p, 'ranger');
    A.p.skills = { evasive_roll: 1 };
    A.p.skillBar = ['evasive_roll', null, null, null];
    const x0 = A.p.x;
    mark = A.msgs.length;
    skillCast(A, 0, A.p.x + 10, A.p.y);
    const moved = A.p.x - x0;
    assert(Math.abs(moved - SKILLS.evasive_roll.dash![0]) < 0.11 && A.msgs.slice(mark).some((m) => m.t === 'correct'), `rolled ${fmt(moved, 2)}`);
    const wolf = monAt('wolf', A.p.x + 1, A.p.y);
    assert(monsterHitsPlayer(game, wolf, A.p, 10) === 0, 'hit during the roll');
    game.monsters.clear();
    A.p.status = [];
    setCls(A.p, 'warrior');
    return `heavy strike ${hs}, nature burst ${nb}, roll ${fmt(moved, 2)}`;
  });

  A.p.level = levelSaved.level;
  A.p.xp = levelSaved.xp;
  A.p.skills = {};
  A.p.skillBar = [null, null, null];
  refreshEffects(A.p);
  heal(A.p);
  setCritRandom(() => 1);

  check(`${tag} no server errors logged`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.slice(0, 3).join(' | '));
  });
  game.stop();
}

// ---------------------------------------------------------------- Pure helpers: crafting rule and trade (shared/trade.ts)

function bag(...slots: (Slot | null)[]): Inventory {
  const inv = emptyInventory(INV_SIZE);
  slots.forEach((s, i) => (inv[i] = s));
  return inv;
}

function testTradeHelpers(): void {
  const tag = '[trade]';
  const json = (v: unknown) => JSON.stringify(v);

  check(`${tag} craftOnce: tools and weapons only; ownsItem looks in the bag and the stored list; craftOnceItems`, () => {
    for (const it of ['stone_axe', 'stone_pickaxe', 'spear', 'stone_sword', 'guardian_sword', 'bow'] as ItemId[]) assert(craftOnce(it), `${it} not craftOnce`);
    for (const it of ['arrow', 'bandage', 'cooked_meat', 'wood', 'coin', 'water'] as ItemId[]) assert(!craftOnce(it), `${it} is craftOnce`);
    const inv = bag({ item: 'stone_axe', qty: 1, lvl: 2 }, { item: 'wood', qty: 3 });
    assert(ownsItem(inv, null, 'stone_axe'), 'upgraded axe in the bag not owned');
    assert(!ownsItem(inv, null, 'bow') && !ownsItem(inv, [], 'bow'), 'bow owned from nowhere');
    assert(ownsItem(inv, ['bow'], 'bow'), 'stored bow not owned');
    const stored = craftOnceItems([{ item: 'bow', qty: 1 }, { item: 'wood', qty: 5 }, null, { item: 'bow', qty: 1, lvl: 3 }, { item: 'spear', qty: 1 }, { item: 'arrow', qty: 9 }]);
    assert(json(stored) === '["bow","spear"]', `craftOnceItems ${json(stored)}`);
    assert(craftOnceItems(undefined).length === 0, 'craftOnceItems(undefined)');
    return json(stored);
  });

  check(`${tag} mergeOffer: merges item + level, drops qty < 1, caps at ${TRADE_MAX_QTY}, lvl only on upgraded tools`, () => {
    const m = mergeOffer([
      { item: 'wood', qty: 5 },
      { item: 'stone_axe', qty: 1, lvl: 2 },
      { item: 'wood', qty: 7 },
      { item: 'stone_axe', qty: 1 },
      { item: 'stone_axe', qty: 1, lvl: 2 },
      { item: 'coin', qty: 0 },
      { item: 'stone', qty: 3, lvl: 4 },
      { item: 'coin', qty: TRADE_MAX_QTY + 50 },
      { item: 'wood', qty: TRADE_MAX_QTY },
    ]);
    const want = [
      { item: 'wood', qty: TRADE_MAX_QTY },
      { item: 'stone_axe', qty: 2, lvl: 2 },
      { item: 'stone_axe', qty: 1 },
      { item: 'stone', qty: 3 },
      { item: 'coin', qty: TRADE_MAX_QTY },
    ];
    assert(json(m) === json(want), `got ${json(m)}`);
    return `${m.length} entries`;
  });

  check(`${tag} holdsOffer: every entry at its exact level`, () => {
    const inv = bag({ item: 'stone_axe', qty: 1, lvl: 2 }, { item: 'wood', qty: 6 }, { item: 'wood', qty: 4 }, { item: 'coin', qty: 30 });
    assert(holdsOffer(inv, mergeOffer([{ item: 'stone_axe', qty: 1, lvl: 2 }, { item: 'wood', qty: 10 }, { item: 'coin', qty: 30 }])), 'held offer refused');
    assert(holdsOffer(inv, []), 'empty offer refused');
    assert(!holdsOffer(inv, [{ item: 'stone_axe', qty: 1 }]), 'a plain axe counted from an upgraded one');
    assert(!holdsOffer(inv, [{ item: 'stone_axe', qty: 1, lvl: 3 }]), 'wrong level accepted');
    assert(!holdsOffer(inv, [{ item: 'wood', qty: 11 }]), 'more wood than held accepted');
    assert(countAtLevel(inv, 'wood', 0) === 10 && countAtLevel(inv, 'stone_axe', 2) === 1 && countAtLevel(inv, 'stone_axe', 0) === 0, 'countAtLevel');
  });

  check(`${tag} applyTrade: coins + an upgraded tool + wood swap; the level is kept; the inputs are not changed`, () => {
    const a = bag({ item: 'stone_axe', qty: 1, lvl: 3 }, { item: 'wood', qty: 20 }, { item: 'coin', qty: 5 });
    const b = bag({ item: 'coin', qty: 100 }, { item: 'bow', qty: 1 });
    const before = json([a, b]);
    const giveA = mergeOffer([{ item: 'stone_axe', qty: 1, lvl: 3 }, { item: 'wood', qty: 10 }]);
    const giveB = mergeOffer([{ item: 'coin', qty: 50 }]);
    const r = applyTrade(a, giveA, b, giveB);
    assert(r.ok, `failed: ${json(r)}`);
    assert(json([a, b]) === before, 'applyTrade changed its inputs');
    assert(countItem(r.a, 'stone_axe') === 0 && countItem(r.a, 'wood') === 10 && countItem(r.a, 'coin') === 55, `a: ${json(r.a.filter(Boolean))}`);
    assert(countAtLevel(r.b, 'stone_axe', 3) === 1 && countItem(r.b, 'wood') === 10, `b: ${json(r.b.filter(Boolean))}`);
    assert(countItem(r.b, 'coin') === 50 && countItem(r.b, 'bow') === 1, `b: ${json(r.b.filter(Boolean))}`);
    return `b now ${json(r.b.filter(Boolean))}`;
  });

  check(`${tag} applyTrade: 'missing' / 'full' name the side and nothing moves; a slot freed by the swap counts`, () => {
    const a = bag({ item: 'wood', qty: 5 });
    const b = bag({ item: 'coin', qty: 10 });
    const before = json([a, b]);
    const m1 = applyTrade(a, [{ item: 'wood', qty: 6 }], b, []);
    assert(!m1.ok && m1.error === 'missing' && m1.side === 'a', json(m1));
    const m2 = applyTrade(a, [], b, [{ item: 'coin', qty: 11 }]);
    assert(!m2.ok && m2.error === 'missing' && m2.side === 'b', json(m2));
    // A bag full of plain swords has no room for wood, unless the swap takes a sword out of it.
    const full: Inventory = Array.from({ length: INV_SIZE }, () => ({ item: 'stone_sword' as ItemId, qty: 1 }));
    const fullBefore = json(full);
    const f1 = applyTrade(a, [{ item: 'wood', qty: 5 }], full, []);
    assert(!f1.ok && f1.error === 'full' && f1.side === 'b', json(f1));
    const f2 = applyTrade(full, [], a, [{ item: 'wood', qty: 5 }]);
    assert(!f2.ok && f2.error === 'full' && f2.side === 'a', json(f2));
    assert(json([a, b]) === before && json(full) === fullBefore, 'a failed trade changed its inputs');
    const ok = applyTrade(a, [{ item: 'wood', qty: 5 }], full, [{ item: 'stone_sword', qty: 1 }]);
    assert(ok.ok && countItem(ok.b, 'wood') === 5 && countItem(ok.b, 'stone_sword') === INV_SIZE - 1 && countItem(ok.a, 'stone_sword') === 1, json(ok));
  });

  check(`${tag} addSlot: upgraded copies take one empty slot each and keep lvl; plain items stack; returns what did not fit`, () => {
    const inv = emptyInventory(3);
    assert(addSlot(inv, { item: 'stone_axe', qty: 2, lvl: 2 }) === 0, 'two axes did not fit in 3 slots');
    assert(json(inv.slice(0, 2)) === json([{ item: 'stone_axe', qty: 1, lvl: 2 }, { item: 'stone_axe', qty: 1, lvl: 2 }]), json(inv));
    assert(addSlot(inv, { item: 'bow', qty: 2, lvl: 1 }) === 1, 'second bow fitted into a full bag');
    assert(addSlot(inv, { item: 'wood', qty: 5 }) === 5, 'wood fitted into a full bag');
    const woods = bag({ item: 'wood', qty: 9990 });
    assert(addSlot(woods, { item: 'wood', qty: 20 }) === 0 && woods[0]!.qty === 9999 && woods[1]!.qty === 11, json(woods.slice(0, 2)));
    const plainTools = emptyInventory(3);
    assert(addSlot(plainTools, { item: 'spear', qty: 2 }) === 0 && plainTools[0]?.item === 'spear' && plainTools[1]?.item === 'spear' && !plainTools[0]!.lvl, json(plainTools));
  });
}

const args = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const SEEDS = args.length ? args : [42, 7, 2024];
const realRandom = Math.random;
const t0 = performance.now();
out(`test-rules: seeds ${SEEDS.join(', ')}`);
try {
  out('\n---- trade helpers');
  testTradeHelpers();
  for (const seed of SEEDS) {
    out(`\n---- seed ${seed}`);
    Math.random = mulberry32((seed ^ 0x5eed1234) >>> 0);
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
