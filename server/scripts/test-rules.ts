/**
 * Rules added 2026-12-17: night fog (màn sương), nests with a daily garrison and a boss (Chúa ổ) that come back
 * stronger the next day after being destroyed, the days 1–2
 * safe zone (limited hunters, every monster near joins the chase, back inside the red ring = safe), bow damage.
 * No network, no ports: the real server modules run headless inside a Game with fake sockets (like test-world.ts),
 * and time is stepped by hand (beats + monsters + nests), so a run is reproducible.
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
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  FOG_DAMAGE_MULT,
  FOG_DAMAGE_TAKEN_MULT,
  HUNTERS_PER_TRIP_BASE,
  HUNTER_REFILL_SEC,
  HUNT_ALERT_RANGE,
  INV_SIZE,
  ITEMS,
  MONSTERS,
  NEST_REWARD,
  NEST_TIER_BONUS,
  RAID_MARK_SEC,
  addItem,
  countItem,
  emptyInventory,
  fenceRadius,
  hitDamage,
  houseDist,
  inFog,
  insideFence,
  isNight,
  monsterScale,
  nestGarrison,
  nestPower,
  safeRadius,
  type ItemId,
  type MonsterKind,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Nest } from '../src/nests';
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
const { damageMonster, damagePlayer } = await import('../src/combat');
const { findFreeSpot, spotFree } = await import('../src/players');
const { generateMap, mulberry32 } = await import('../src/mapgen');
const { houseLike } = await import('../src/houses');
const { maxGuards, NestSystem } = await import('../src/nests');
const { monsterState } = await import('../src/monsters');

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

/** Steps the parts of the tick these rules live in (beats, monsters, nests) by `sec` seconds of open-world time. */
function sim(game: Game, sec: number, dt = 0.05): void {
  for (let t = 0; t < sec - 1e-9; t += dt) {
    game.world.simTime += dt;
    game.beats.update(dt);
    game.mobs.update(dt);
  }
}

/** A free spot for a player whose distance from house `b` is in [dMin, dMax], outside every other fence. */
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
    const dh = houseDist(houseLike(b), x, y);
    if (dh < dMin || dh > dMax) continue;
    if (game.houses.nearAnyHouse(x, y, 0) !== insideFence(houseLike(b), x, y)) continue; // inside some other fence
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

function nestLandmarks(c: Client, id: string) {
  return c.msgs.filter((m): m is Extract<S2C, { t: 'landmark' }> => m.t === 'landmark' && m.lm.id === id).map((m) => m.lm);
}

/** Banners sent to the client since `from` (message index), plus the ones still queued (banners are rate-limited). */
function banners(c: Client, from = 0): string[] {
  const sent = c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'banner' }> => m.t === 'banner').map((m) => m.text);
  return [...sent, ...c.s.bannerQ.map((b) => b.text)];
}

function guardsOf(game: Game, n: Nest): Monster[] {
  return [...game.monsters.values()].filter((m) => m.nestId === n.id && m.kind !== 'nest_lord');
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
  const ha = game.houses.houseOf(A.p.key)!;
  const hb = game.houses.houseOf(B.p.key)!;
  assert(ha && hb, 'players have no houses');
  const realNestUpdate = game.nests.update.bind(game.nests);
  const noNests = () => {
    game.nests.update = () => {};
  };
  const withNests = () => {
    game.nests.update = realNestUpdate;
  };
  const reset = () => {
    game.monsters.clear();
    for (const c of [A, B]) {
      heal(c.p);
      c.s.bannerQ.length = 0;
    }
  };

  // ---- Bow
  check(`${tag} bow: ${ITEMS.bow.damage} damage per arrow (was 10), over the fence by day`, () => {
    reset();
    noNests();
    world.day = 3;
    setNight(game, false);
    const fr = fenceRadius(ha.level ?? 1);
    // A wolf just outside the fence, the player just inside on the same side (well within 8 tiles).
    const out = spotAround(game, ha, fr + 1.5, fr + 3);
    const ang = Math.atan2(out.y - ha.y - 0.5, out.x - ha.x - 0.5);
    const inside = findFreeSpot(world, ha.x + 0.5 + Math.cos(ang) * (fr - 1.5), ha.y + 0.5 + Math.sin(ang) * (fr - 1.5), 3)!;
    assert(inside && insideFence(houseLike(ha), inside.x, inside.y), 'no spot inside the fence');
    A.p.x = inside.x;
    A.p.y = inside.y;
    const z = addMonster(game, 'wolf', out.x, out.y);
    assert(Math.hypot(z.x - A.p.x, z.y - A.p.y) <= ITEMS.bow.ranged!.range, 'wolf out of bow range');
    hold(A.p, 'bow', [['arrow', 5]]);
    const hp0 = z.hp;
    hit(game, A, z.id);
    assert(ITEMS.bow.damage === 5, `bow damage ${ITEMS.bow.damage}`);
    const want = hitDamage('bow', A.p.eff);
    assert(Math.abs(hp0 - z.hp - want) < 1e-6, `wolf hp ${hp0} -> ${z.hp}, want −${want}`);
    assert(countItem(A.p.inv, 'arrow') === 4, 'no arrow used');
    return `−${want} (innate ${A.p.innate})`;
  });

  // ---- Fog
  check(`${tag} fog: at night outside every fence, hits do ×${FOG_DAMAGE_MULT} and monsters hit ×${FOG_DAMAGE_TAKEN_MULT}; none inside a fence or by day`, () => {
    reset();
    noNests();
    world.day = 3;
    const fr = fenceRadius(ha.level ?? 1);
    const outside = spotAround(game, ha, fr + 3, fr + 8);
    const inside = spotAround(game, ha, 0.8, fr - 0.8);
    hold(A.p, 'stone_sword');
    const swordDmg = hitDamage('stone_sword', A.p.eff);
    const results: string[] = [];
    for (const night of [false, true]) {
      setNight(game, night);
      A.p.x = outside.x;
      A.p.y = outside.y;
      assert(game.fogged(A.p) === night, `fogged ${game.fogged(A.p)} at night=${night} outside`);
      assert(inFog(night, world.byType('core'), A.p.x, A.p.y) === night, 'shared inFog disagrees');
      const w = addMonster(game, 'wolf', A.p.x + 1.2, A.p.y);
      // Put it right next to the player, in reach.
      w.x = A.p.x + 0.9;
      w.y = A.p.y;
      const hp0 = w.hp;
      hit(game, A, w.id);
      const dealt = hp0 - w.hp;
      const want = night ? swordDmg * FOG_DAMAGE_MULT : swordDmg;
      assert(Math.abs(dealt - want) < 1e-6, `night=${night}: dealt ${dealt}, want ${want}`);
      game.monsters.delete(w.id);
      heal(A.p);
      damagePlayer(game, A.p, 10, { fromMonster: true });
      const taken = A.p.eff.maxHp - A.p.hp;
      const wantTaken = 10 * A.p.eff.damageTakenMult * (night ? FOG_DAMAGE_TAKEN_MULT : 1);
      assert(Math.abs(taken - wantTaken) < 1e-6, `night=${night}: took ${taken}, want ${wantTaken}`);
      heal(A.p);
      damagePlayer(game, A.p, 10); // starvation etc.: never scaled
      assert(Math.abs(A.p.eff.maxHp - A.p.hp - 10) < 1e-6, 'non-monster damage was scaled');
      results.push(`${night ? 'night' : 'day'}: dealt ${fmt(dealt)}, took ${fmt(taken)}`);
    }
    setNight(game, true);
    A.p.x = inside.x;
    A.p.y = inside.y;
    assert(!game.fogged(A.p), 'fog inside the own fence');
    heal(A.p);
    damagePlayer(game, A.p, 10, { fromMonster: true });
    assert(Math.abs(A.p.eff.maxHp - A.p.hp - 10 * A.p.eff.damageTakenMult) < 1e-6, 'took fog damage inside the fence');
    // Inside someone else's fence counts too.
    const inB = spotAround(game, hb, 0.8, fenceRadius(hb.level ?? 1) - 0.8);
    A.p.x = inB.x;
    A.p.y = inB.y;
    assert(!game.fogged(A.p), "fog inside another player's fence");
    heal(A.p);
    return results.join('; ');
  });

  check(`${tag} fog: gathering at night outside gives about ×0.1 (random rounding, "🌫️ trượt")`, () => {
    reset();
    noNests();
    setNight(game, true);
    A.p.inv = emptyInventory(INV_SIZE);
    const fr = fenceRadius(ha.level ?? 1);
    const trees = [...world.nodes.values()].filter((n) => n.kind === 'tree' && !game.houses.nearAnyHouse(n.x + 0.5, n.y + 0.5, 1));
    const HITS = 200;
    let hits = 0;
    const mark = A.msgs.length;
    for (const tree of trees) {
      const spot = findFreeSpot(world, tree.x + 0.5, tree.y + 1.5, 2);
      if (!spot || Math.hypot(spot.x - tree.x - 0.5, spot.y - tree.y - 0.5) > 1.9) continue;
      A.p.x = spot.x;
      A.p.y = spot.y;
      if (!game.fogged(A.p)) continue;
      while (hits < HITS && world.nodes.has(tree.id)) {
        hit(game, A, tree.id);
        hits++;
      }
      if (hits >= HITS) break;
    }
    assert(hits === HITS, `only ${hits} hits`);
    const wood = countItem(A.p.inv, 'wood');
    const misses = A.msgs.slice(mark).filter((m) => m.t === 'fx' && m.kind === 'text' && m.text === '🌫️ trượt').length;
    // Bare hands: power 1 (+ lumberjack ranks) → about 0.1 per hit.
    const power = 1 + A.p.eff.gatherBonus.tree;
    const expect = HITS * power * 0.1;
    assert(wood > 0 && wood <= expect * 2 + 5, `${wood} wood from ${HITS} hits (expected about ${fmt(expect)})`);
    assert(misses > 0, 'no "🌫️ trượt" fx');
    void fr;
    return `${wood} wood from ${HITS} hits at power ${power} (expected about ${fmt(expect)}), ${misses} misses`;
  });

  // ---- Nests
  const nest = [...game.nests.list()].sort((a, b) => Math.hypot(a.x - ha.x, a.y - ha.y) - Math.hypot(b.x - ha.x, b.y - ha.y))[0];
  check(`${tag} nests: fixed garrison nestGarrison(day) in the landmark; guards out ≤ maxGuards; a killed guard is gone, a despawned one comes back`, () => {
    reset();
    withNests();
    world.day = 3;
    setNight(game, false);
    assert(nest, 'no nest');
    const lm = game.nests.landmark(nest);
    assert(lm.active && lm.total === nestGarrison(1) && lm.left === lm.total && !lm.lord, `landmark ${JSON.stringify(lm)}`);
    // Stand near the nest (B stays home, far away).
    const stand = findFreeSpot(world, nest.x + 0.5 + 9, nest.y + 0.5, 6)!;
    A.p.x = stand.x;
    A.p.y = stand.y;
    sim(game, 20);
    const out = guardsOf(game, nest);
    assert(out.length > 0 && out.length <= Math.min(maxGuards(world.day), nest.left), `${out.length} guards out, max ${maxGuards(world.day)}, left ${nest.left}`);
    const left0 = nest.left;
    const mark = A.msgs.length;
    damageMonster(game, out[0], 1e6, { player: A.p, session: A.s });
    assert(nest.left === left0 - 1, `left ${left0} -> ${nest.left} after a kill`);
    const sent = nestLandmarks(A, nest.id).slice(-1)[0];
    assert(A.msgs.length > mark && sent?.left === nest.left, 'no landmark update after the kill');
    game.monsters.delete(guardsOf(game, nest)[0]?.id ?? '');
    assert(nest.left === left0 - 1, 'a despawned guard counted as killed');
    heal(A.p);
    return `garrison ${lm.total}, ${out.length} out at once, left ${left0} -> ${nest.left}`;
  });

  check(`${tag} nests: all guards dead → Chúa ổ comes out (banner); its death destroys the nest and rewards helpers ≥5%; next dawn it is back +${NEST_TIER_BONUS * 100}%`, () => {
    withNests();
    world.day = 3;
    setNight(game, false);
    const stand = findFreeSpot(world, nest.x + 0.5 + 9, nest.y + 0.5, 6)!;
    // Kill guards as they come out until none are left.
    let kills = 0;
    for (let i = 0; i < 400 && nest.left > 0; i++) {
      A.p.x = stand.x;
      A.p.y = stand.y;
      heal(A.p);
      sim(game, 0.5);
      for (const g of guardsOf(game, nest)) {
        damageMonster(game, g, 1e6, { player: A.p, session: A.s });
        kills++;
      }
    }
    assert(nest.left === 0, `left ${nest.left} after ${kills} kills`);
    const mark = A.msgs.length;
    const markB = B.msgs.length;
    let lord: Monster | undefined;
    for (let i = 0; i < 40 && !lord; i++) {
      A.p.x = stand.x;
      A.p.y = stand.y;
      heal(A.p);
      sim(game, 0.5);
      lord = [...game.monsters.values()].find((m) => m.kind === 'nest_lord' && m.nestId === nest.id);
    }
    assert(lord, 'no Chúa ổ');
    assert(game.nests.landmark(nest).lord, 'landmark lord false');
    assert(banners(A, mark).includes('👑 Chúa ổ đã xuất hiện!'), 'no lord banner for A');
    assert(!banners(B, markB).includes('👑 Chúa ổ đã xuất hiện!'), 'B (far away) got the lord banner');
    assert(lord.maxHp >= MONSTERS.nest_lord.maxHp, `lord hp ${lord.maxHp}`);
    // B chips 3% (no share), A deals the rest.
    const coinsA = countItem(A.p.inv, 'coin');
    const shardsA = countItem(A.p.inv, 'ancient_shard');
    const coinsB = countItem(B.p.inv, 'coin');
    const lvA = A.p.level * 1e6 + A.p.xp;
    damageMonster(game, lord, lord.maxHp * 0.03, { player: B.p, session: B.s });
    damageMonster(game, lord, lord.maxHp, { player: A.p, session: A.s });
    assert(!game.monsters.has(lord.id), 'lord still alive');
    const gotCoins = countItem(A.p.inv, 'coin') - coinsA;
    assert(gotCoins >= NEST_REWARD.coinMin && gotCoins <= NEST_REWARD.coinMax, `A got ${gotCoins} coins`);
    assert(countItem(A.p.inv, 'ancient_shard') - shardsA === NEST_REWARD.shards, 'A got no shard');
    assert(A.p.level * 1e6 + A.p.xp > lvA, 'A got no XP');
    assert(countItem(B.p.inv, 'coin') === coinsB, 'B (3%) got coins');
    const lm = game.nests.landmark(nest);
    assert(!lm.active && !lm.lord && nest.destroyed && lm.rank === 1, `after the kill: ${JSON.stringify(lm)}`);
    assert(banners(B, markB).includes('🔥 Ổ quái đã bị tiêu diệt!'), 'no destroyed banner for everyone');
    // Destroyed: nothing comes out, not even after a long time, until the next dawn.
    sim(game, 60);
    assert(!guardsOf(game, nest).length && nest.destroyed, 'guards came out of a destroyed nest');
    world.day = 4;
    game.nests.onDawn();
    const lm2 = game.nests.landmark(nest);
    assert(lm2.active && lm2.total === nestGarrison(4) && lm2.left === lm2.total && lm2.rank === 1, `after dawn: ${JSON.stringify(lm2)}`);
    // Its monsters are now ×1.5.
    A.p.x = stand.x;
    A.p.y = stand.y;
    sim(game, 6);
    const g = guardsOf(game, nest)[0];
    assert(g, 'no guard after the rebuild');
    const want = Math.round(MONSTERS[g.kind].maxHp * monsterScale(4, false).hp * nestPower(1));
    const wantDmg = monsterScale(4, false).damage * nestPower(1);
    assert(g.maxHp === want && Math.abs(g.dmgMult - wantDmg) < 1e-9, `guard ${g.kind} hp ${g.maxHp} (want ${want}), dmg ×${fmt(g.dmgMult, 2)} (want ×${fmt(wantDmg, 2)})`);
    heal(A.p);
    return `${kills} guards killed, lord ${lord.maxHp} hp, A +${gotCoins} 🪙 +${NEST_REWARD.shards} 💎; back at dawn with ${lm2.total} guards, ${g.kind} hp ${g.maxHp} (×${nestPower(1)})`;
  });

  check(`${tag} nests: killed guards come back at the next dawn (garrison refilled to nestGarrison(day)); untouched nests too`, () => {
    reset();
    withNests();
    world.day = 4;
    setNight(game, false);
    const stand = findFreeSpot(world, nest.x + 0.5 + 9, nest.y + 0.5, 6)!;
    A.p.x = stand.x;
    A.p.y = stand.y;
    sim(game, 6);
    for (const g of guardsOf(game, nest)) damageMonster(game, g, 1e6, { player: A.p, session: A.s });
    const left = nest.left;
    assert(left < nest.total, 'nothing killed');
    sim(game, 30);
    assert(nest.left <= left, 'killed guards came back the same day');
    world.day = 5;
    game.nests.onDawn();
    assert(nest.left === nestGarrison(5) && nest.total === nestGarrison(5), `after dawn ${nest.left}/${nest.total}`);
    assert(game.nests.list().every((n) => n.destroyed || n.lordId || n.total === nestGarrison(5)), 'some nest not refilled');
    heal(A.p);
    return `left ${left} -> ${nest.left}/${nest.total}`;
  });

  check(`${tag} nests: save → load keeps garrisons and destroyed state; old saves get a full garrison`, () => {
    const saved = JSON.parse(JSON.stringify(game.nests.toSave()));
    const n2 = new NestSystem(game);
    n2.load(saved);
    assert(JSON.stringify(n2.toSave()) === JSON.stringify(saved), 'differs after load');
    const old = { nextId: saved.nextId, list: saved.list.map((n: { id: string; x: number; y: number }) => ({ id: n.id, x: n.x, y: n.y })) };
    const n3 = new NestSystem(game);
    world.day = 2;
    n3.load(old);
    assert(n3.list().every((n) => n.total === nestGarrison(2) && n.left === n.total && !n.destroyed && n.tier === 0), 'old save not filled');
    assert(saved.list.some((n: { tier: number }) => n.tier === 1), 'tier not saved');
    return `${saved.list.length} nests`;
  });

  // ---- Days 1–2 safe zone
  check(`${tag} day 1: inside the red ring no monster attacks (except raiders); outside every monster within ${HUNT_ALERT_RANGE} joins the hunt`, () => {
    reset();
    noNests();
    world.day = 1;
    setNight(game, false);
    const sr = safeRadius(ha.level ?? 1);
    const fr = fenceRadius(ha.level ?? 1);
    // Sheltered: between the fence and the ring, a wolf right next to the player does nothing.
    const safe = spotAround(game, ha, fr + 2, sr - 3);
    A.p.x = safe.x;
    A.p.y = safe.y;
    const w = addMonster(game, 'wolf', safe.x + 0.9, safe.y);
    sim(game, 3);
    assert(A.p.hp === A.p.eff.maxHp, `sheltered player hurt: ${A.p.hp}`);
    assert(!w.huntKey, 'wolf hunts a sheltered player');
    // Outside the ring: monsters within the alert range start hunting.
    game.monsters.clear();
    const outside = spotAround(game, ha, sr + 3, sr + 6);
    A.p.x = outside.x;
    A.p.y = outside.y;
    const far = addMonster(game, 'wolf', outside.x + HUNT_ALERT_RANGE - 4, outside.y);
    const d0 = Math.hypot(far.x - A.p.x, far.y - A.p.y);
    sim(game, 0.1);
    assert(far.huntKey === A.p.key, `wolf ${fmt(d0)} away did not join the hunt`);
    sim(game, 1.5);
    const d1 = Math.hypot(far.x - A.p.x, far.y - A.p.y);
    assert(d1 < d0 - 1, `hunter did not come closer (${fmt(d0)} -> ${fmt(d1)})`);
    heal(A.p);
    return `wolf ${fmt(d0)} -> ${fmt(d1)} tiles`;
  });

  check(`${tag} day 1: at most ${HUNTERS_PER_TRIP_BASE}+day hunters per trip; refills after ${HUNTER_REFILL_SEC}s back inside`, () => {
    reset();
    noNests();
    world.day = 1;
    setNight(game, false);
    const sr = safeRadius(ha.level ?? 1);
    const outside = spotAround(game, ha, sr + 4, sr + 8);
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
    const home = spotAround(game, ha, 0.8, fenceRadius(ha.level ?? 1) - 0.8);
    A.p.x = home.x;
    A.p.y = home.y;
    sim(game, HUNTER_REFILL_SEC - 2);
    assert(A.p.huntersSent === budget, 'budget refilled too early');
    sim(game, 3);
    assert(A.p.huntersSent === 0, 'budget did not refill');
    return `budget ${budget}`;
  });

  check(`${tag} day 1: back inside the red ring the hunters give up (walk away), nest guards go home; night raiders still attack`, () => {
    reset();
    noNests();
    world.day = 1;
    setNight(game, false);
    const sr = safeRadius(ha.level ?? 1);
    const fr = fenceRadius(ha.level ?? 1);
    // A hunter and a recruited nest guard right outside the ring, hunting A who just got back inside.
    const edge = spotAround(game, ha, sr + 1, sr + 2.5);
    const dir = Math.atan2(edge.y - ha.y - 0.5, edge.x - ha.x - 0.5);
    const safe = findFreeSpot(world, ha.x + 0.5 + Math.cos(dir) * (sr - 3), ha.y + 0.5 + Math.sin(dir) * (sr - 3), 3)!;
    assert(safe && houseDist(houseLike(ha), safe.x, safe.y) > fr + 0.5 && houseDist(houseLike(ha), safe.x, safe.y) < sr, 'no spot inside the ring');
    A.p.x = safe.x;
    A.p.y = safe.y;
    const hunter = addMonster(game, 'wolf', edge.x, edge.y, { huntKey: A.p.key });
    const guard = addMonster(game, 'wolf', edge.x, edge.y, { huntKey: A.p.key, nestId: nest.id });
    sim(game, 0.2);
    assert(!hunter.huntKey && hunter.leaving, 'hunter did not give up');
    assert(!guard.huntKey && !guard.leaving, 'guard did not drop the hunt (or walks away instead of home)');
    sim(game, 3);
    assert(A.p.hp === A.p.eff.maxHp, `hurt in the red ring: ${A.p.hp}`);
    // Night: a raider still attacks a player standing between the fence and the ring.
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

  check(`${tag} day 3: no safe zone any more (a wolf next to a player outside the fence attacks)`, () => {
    reset();
    noNests();
    world.day = 3;
    setNight(game, false);
    const fr = fenceRadius(ha.level ?? 1);
    const spot = spotAround(game, ha, fr + 2, fr + 6);
    A.p.x = spot.x;
    A.p.y = spot.y;
    const w = addMonster(game, 'wolf', spot.x + 0.9, spot.y);
    w.x = spot.x + 0.8;
    w.y = spot.y;
    sim(game, 2);
    assert(A.p.hp < A.p.eff.maxHp, 'wolf did not attack on day 3');
    heal(A.p);
  });

  check(`${tag} raid marker: MonsterState.raid = the house a raider is sent at, or whose fence it hit in the last ${RAID_MARK_SEC}s; gone once it leaves`, () => {
    reset();
    noNests();
    world.day = 2;
    setNight(game, true);
    const fr = fenceRadius(ha.level ?? 1);
    A.p.x = ha.x + 0.5;
    A.p.y = ha.y + 1.6;
    const out = spotAround(game, ha, fr + 1.5, fr + 3);
    const raider = addMonster(game, 'zombie', out.x, out.y, { raidCoreId: ha.id });
    const stray = addMonster(game, 'wolf', out.x, out.y);
    const now = () => world.simTime;
    assert(monsterState(raider, now()).raid === ha.id, 'raider not marked');
    assert(monsterState(stray, now()).raid === undefined, 'stray marked before any hit');
    game.houses.fenceHit(stray, ha);
    assert(monsterState(stray, now()).raid === ha.id, 'stray not marked after a fence hit');
    stray.hitCoreAt = now() - RAID_MARK_SEC - 0.5;
    assert(monsterState(stray, now()).raid === undefined, `stray still marked ${RAID_MARK_SEC}s after its last hit`);
    // The client gets it in the snapshot.
    A.msgs.length = 0;
    (game as unknown as { sendSnapshots(): void }).sendSnapshots();
    const snap = A.msgs.find((m) => m.t === 'snap');
    assert(snap && snap.t === 'snap', 'no snapshot');
    const ms = snap.monsters.find((m) => m.id === raider.id);
    assert(ms?.raid === ha.id, `snapshot raid: ${JSON.stringify(ms)}`);
    game.mobs.startLeaving(raider, ha);
    assert(monsterState(raider, now()).raid === undefined, 'leaving raider still marked');
    setNight(game, false);
    return `fence radius ${fr}, raider marked, stray marked for ${RAID_MARK_SEC}s after its hit`;
  });

  check(`${tag} no server errors logged`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.slice(0, 3).join(' | '));
  });
  game.stop();
}

const args = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const SEEDS = args.length ? args : [42, 7, 2024];
const realRandom = Math.random;
const t0 = performance.now();
out(`test-rules: seeds ${SEEDS.join(', ')}`);
try {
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
