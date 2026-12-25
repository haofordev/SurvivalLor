/**
 * World zones (rework phase 5; shared/zones.ts, server/src/hazards.ts, waystones.ts, zoneBosses.ts): gates, boats,
 * waystones, hazards, zone levels, zone bosses, materials in tier recipes, outpost traders and quests, the "Vượt cổng" goal.
 * No network, no ports: the real server modules run headless inside a Game (full 768 × 768 map from mapgen) with fake sockets.
 *
 *   npx tsx scripts/test-zones.ts           (from server/; or: npm run test-zones -w server)
 *   VERBOSE=1 npx tsx scripts/test-zones.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BLUEPRINTS,
  BOG_POISON_EVERY_SEC,
  CORRUPT_CLEANSE_PER_SEC,
  CORRUPT_PER_SEC,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  FACTION_ORDER,
  FOLK_BLUEPRINT_IDS,
  FOLK_GOODS,
  FOLK_PRICES,
  FOLK_RECIPES,
  HAZARDS,
  ITEMS,
  LAVA_DAMAGE_FRAC,
  MAP_W,
  NODES,
  RECIPES,
  ROCKFALL_DAMAGE_FRAC,
  ROCKFALL_EVERY_SEC,
  ROCKFALL_WARN_SEC,
  SMITH_RECIPES,
  START_LEVEL_CAP,
  SURFACE_ZONES,
  STATIONS,
  STORY,
  THIN_AIR_STAMINA,
  Terrain,
  WARD_SEC,
  ZONES,
  ZONE_ORDER,
  addItem,
  blueprintsOfTiers,
  countItem,
  emptyInventory,
  gatherPower,
  layerMatsForTier,
  outpostGoods,
  smithBlock,
  smithCost,
  stationUpgradeLevel,
  tileBlocked,
  waystoneCost,
  zoneAt,
  zoneMatQty,
  zoneMatsForTier,
  type ItemId,
  type S2C,
  type ZoneId,
  ZONE_BOSS_KIND,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import { standAt } from './roomlib';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-zones-'));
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
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave, refreshEffects } = await import('../src/players');
const { damageMonster } = await import('../src/combat');
const { zoneTempOffset, hazardStaminaMult, LAVA_WARD_MULT, addCorruption, CORRUPT_AFTER_SHADE, CORRUPT_FADE_PER_SEC, SHADE_KIND } = await import('../src/hazards');
const { waystones } = await import('../src/waystones');
const { weatherOf } = await import('../src/survival');
const { hasStatus } = await import('../../shared/status');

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

// ---------------------------------------------------------------- tables (no world)

check('data: every zone node, material and ward exists; node tools like trees / rocks; a stone tool gathers each', () => {
  for (const z of ZONE_ORDER) {
    const d = ZONES[z];
    if (z === 'start') continue;
    assert(d.node && NODES[d.node], `${z}: node`);
    assert(d.material && ITEMS[d.material]?.kind === 'resource', `${z}: material`);
    assert(NODES[d.node].drops.some((x) => x.item === d.material), `${z}: node drops the material`);
    const tool = NODES[d.node].tool;
    if (tool) assert(gatherPower(null, d.node) === 0 && gatherPower(tool, d.node) >= 1, `${z}: ${tool} gathers ${d.node}`);
    else assert(gatherPower(null, d.node) === 1, `${z}: hand`);
  }
  for (const h of Object.values(HAZARDS)) {
    if (!h.ward) continue;
    assert(ITEMS[h.ward]?.ward === h.kind, `${h.ward}: ward ${h.kind}`);
    const r = RECIPES.find((x) => x.out === h.ward);
    assert(r && r.station === 'alchemy_lab', `${h.ward}: alchemy recipe`);
    assert(Object.keys(r.cost).some((i) => ITEMS[i as ItemId]?.zoneMat), `${h.ward}: needs a zone material`);
  }
});

check('smithing: gear of tier t needs zoneMatQty(t) of each zoneMatsForTier(t); tiers 1–2 none', () => {
  let n = 0;
  for (const r of SMITH_RECIPES) {
    const mats = zoneMatsForTier(r.tier);
    if (r.tier <= 2) assert(mats.length === 0, `tier ${r.tier}`);
    for (const m of mats) {
      assert((r.cost[m] ?? 0) >= zoneMatQty(r.tier), `${r.id}: ${m} ${r.cost[m]}`);
      n++;
    }
  }
  const sw3 = SMITH_RECIPES.find((r) => r.id === 'sm_sword_t3')!;
  assert(sw3.cost.heartwood === 2, `sword t3 heartwood ${sw3.cost.heartwood}`);
  const t6 = SMITH_RECIPES.find((r) => r.id === 'sm_armor_t6')!;
  assert(t6.cost.frost_shard === 3 && t6.cost.sunstone === 3, `armor t6 ${JSON.stringify(t6.cost)}`);
  return `${n} zone material lines`;
});

check('layer materials: every one replaces a surface material of its tier; one kind at a time, never a mix', () => {
  const used = new Set<string>();
  for (let t = 3; t <= 10; t++) for (const m of layerMatsForTier(t)) used.add(m);
  const layered = ZONE_ORDER.filter((z) => !SURFACE_ZONES.includes(z) && ZONES[z].material).map((z) => ZONES[z].material as string);
  for (const m of layered) assert(used.has(m), `${m} in no tier`);
  const bag = (b: Record<string, number>) => (i: string) => b[i] ?? 0;
  const s3 = SMITH_RECIPES.find((r) => r.id === 'sm_sword_t3')!;
  assert(smithCost(s3, bag({ heartwood: 2, glowcap: 9 })).heartwood === 2, 'surface first');
  const g = smithCost(s3, bag({ heartwood: 1, moonleaf: 1, glowcap: 2 }));
  assert(g.glowcap === 2 && !g.heartwood && !g.moonleaf, JSON.stringify(g));
  assert(smithCost(s3, bag({ heartwood: 1, moonleaf: 1 })).heartwood === 2, 'nothing enough: the surface one is asked');
  // Tier 6 wants two surface materials; both may be serpent scales, but then twice as many.
  const a6 = SMITH_RECIPES.find((r) => r.id === 'sm_armor_t6')!;
  const half = smithCost(a6, bag({ serpent_scale: 3 }));
  assert(half.serpent_scale === 3 && (half.frost_shard ?? 0) + (half.sunstone ?? 0) === 3, JSON.stringify(half));
  assert(smithCost(a6, bag({ serpent_scale: 6 })).serpent_scale === 6, 'six scales');
  const text = smithBlock(s3, { smith: 100, plans: new Set<string>(), level: () => 10, count: () => 0 }, (i) => i).find((b) => b.item === 'heartwood')?.text ?? '';
  assert(text.includes('moonleaf') && text.includes('glowcap'), `missing text: ${text}`);
  return `${used.size} layer materials`;
});

check('civilization recipes: blueprint, reachable building and level, real ingredients, price; never in a random pool', () => {
  assert(!blueprintsOfTiers([1, 2, 3]).some((b) => (FOLK_BLUEPRINT_IDS as string[]).includes(b)), 'random pool');
  for (const b of FOLK_BLUEPRINT_IDS) assert(BLUEPRINTS[b].tier === 0 && FOLK_RECIPES.some((r) => r.blueprint === b), `${b} teaches nothing`);
  for (const r of FOLK_RECIPES) {
    assert(ITEMS[r.out] && r.blueprint && r.level, r.id);
    for (const i of Object.keys(r.cost)) assert(ITEMS[i as ItemId], `${r.id}: ${i}`);
    assert(r.lv <= STATIONS[r.station!].maxLevel, `${r.id}: level ${r.lv}`);
    assert(r.lv <= 1 || stationUpgradeLevel(r.station!, r.lv) <= r.level!, `${r.id}: building ${r.lv} needs ${stationUpgradeLevel(r.station!, r.lv)}, recipe ${r.level}`);
  }
  assert(new Set(RECIPES.map((r) => r.id)).size === RECIPES.length, 'recipe id twice');
  for (const f of FACTION_ORDER) assert(FOLK_GOODS[f].length >= 2 && FOLK_GOODS[f].every((i) => i in FOLK_PRICES || ITEMS[i].ward), f);
  return `${FOLK_RECIPES.length} recipes`;
});

check('traders: outpost goods = supplies + the zone ward + its material, priced by zone level', () => {
  const swamp = outpostGoods('swamp').map((g) => g.item);
  assert(swamp.includes('ward_bog') && swamp.includes('bog_resin') && swamp.includes('water'), swamp.join(','));
  const gw = outpostGoods('greenwood').map((g) => g.item);
  assert(gw.includes('heartwood') && !gw.some((i) => ITEMS[i].ward), gw.join(','));
});

// ---------------------------------------------------------------- a headless full-size world

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
const account = (username: string, isAdmin = false): Account => ({ username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() });
const seed = 4242;
const t0 = Date.now();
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
const A = connect('alice');
const B = connect('bob');
game.openWorld('test-zones');
for (const c of [A, B]) {
  c.p = c.s.player!;
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 3;
world.t = 0.15; // morning: traders open, no night spawns
out(`world ${world.w} × ${world.h} in ${Date.now() - t0} ms`);
const send = (c: Client, m: Record<string, unknown>) => game.handleMessage(c.s, m);
const toasts = (c: Client, from: number) => c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
const W = world.w;
const H = world.h;
const zoneOfXY = (x: number, y: number) => zoneAt(x, y, W, H);
const atlas = world.atlas!;
const clearMonsters = () => game.monsters.clear();
const reset = (c: Client, level = 50) => {
  const p = c.p;
  p.dead = false;
  p.level = level;
  p.inv = emptyInventory(p.inv.length);
  p.status = [];
  p.wards = {};
  p.lastCombatSim = -1e9;
  refreshEffects(p);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
};
const place = (c: Client, x: number, y: number) => {
  c.p.dungeon = undefined;
  c.p.x = x;
  c.p.y = y;
  c.p.lastPosAt = performance.now() - 1000;
};
/** A tile of `ter` in `zone` (scanning), or null. */
const findTile = (ter: Terrain, zone?: ZoneId): { x: number; y: number } | null => {
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) if (world.terrainAt(x, y) === ter && (!zone || zoneOfXY(x + 0.5, y + 0.5) === zone)) return { x, y };
  return null;
};
const walkable = (x: number, y: number) => !tileBlocked(world, x, y, false);
/** A free land tile in `zone`, away from locations. */
const landIn = (zone: ZoneId): { x: number; y: number } => {
  for (let i = 0; i < 20000; i++) {
    const x = 4 + Math.floor(Math.random() * (W - 8));
    const y = 4 + Math.floor(Math.random() * (H - 8));
    if (zoneOfXY(x + 0.5, y + 0.5) !== zone || world.terrainAt(x, y) !== Terrain.Grass || !walkable(x, y)) continue;
    if (atlas.locations.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + 6)) continue;
    return { x: x + 0.5, y: y + 0.5 };
  }
  throw new CheckError(`no land in ${zone}`);
};

check('map: zones by position, gates, waystones, outposts and boss arenas in the atlas', () => {
  assert(W === MAP_W, `map ${W}`);
  const kinds = (k: string) => atlas.locations.filter((l) => l.kind === k);
  const zonesOf = (k: string) => new Set(kinds(k).map((l) => zoneOfXY(l.x, l.y)));
  assert(findTile(Terrain.ZoneGate), 'no ZoneGate tile');
  assert(zonesOf('waystone').size >= 9, `waystones in ${[...zonesOf('waystone')]}`);
  assert(zonesOf('outpost').size >= 8, `outposts in ${[...zonesOf('outpost')]}`);
  assert(zonesOf('zone_boss').size >= 8, `boss arenas in ${[...zonesOf('zone_boss')]}`);
  return `${kinds('waystone').length} waystones, ${kinds('outpost').length} outposts, ${kinds('zone_boss').length} arenas, ${kinds('zone_gate').length} gates`;
});

check('gates (server): a ZoneGate tile refuses a player below the gate level and lets one at it through; monsters never', () => {
  reset(A, 5);
  // A greenwood gate tile with a walkable non-gate neighbour.
  let gate: { x: number; y: number } | null = null;
  let from: { x: number; y: number } | null = null;
  for (let y = 2; y < H - 2 && !gate; y++) {
    for (let x = 2; x < W - 2 && !gate; x++) {
      if (world.terrainAt(x, y) !== Terrain.ZoneGate || zoneOfXY(x + 0.5, y + 0.5) !== 'greenwood') continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const t = world.terrainAt(x + dx, y + dy);
        if (t !== Terrain.ZoneGate && walkable(x + dx, y + dy)) {
          gate = { x, y };
          from = { x: x + dx, y: y + dy };
          break;
        }
      }
    }
  }
  assert(gate && from, 'no greenwood gate with a walkable side');
  assert(tileBlocked(world, gate.x, gate.y, true), 'monsters walk a gate');
  assert(tileBlocked(world, gate.x, gate.y, false, { level: 9 }) && !tileBlocked(world, gate.x, gate.y, false, { level: 10 }), 'gate level');
  place(A, from.x + 0.5, from.y + 0.5);
  const n = A.msgs.length;
  send(A, { t: 'pos', x: gate.x + 0.5, y: gate.y + 0.5 });
  assert(A.p.x === from.x + 0.5 && A.msgs.slice(n).some((m) => m.t === 'correct'), `level 5 passed: ${A.p.x},${A.p.y}`);
  A.p.level = ZONES.greenwood.gate;
  A.p.lastPosAt = performance.now() - 1000;
  send(A, { t: 'pos', x: gate.x + 0.5, y: gate.y + 0.5 });
  assert(A.p.x === gate.x + 0.5 && A.p.y === gate.y + 0.5, `level 10 refused at ${A.p.x},${A.p.y}`);
  return `gate ${gate.x},${gate.y}`;
});

check('boats (server): deep water refuses a player without a boat and carries one with it', () => {
  reset(A, 10);
  let water: { x: number; y: number } | null = null;
  let shore: { x: number; y: number } | null = null;
  for (let y = 10; y < H - 10 && !water; y++) {
    for (let x = 10; x < W - 10 && !water; x++) {
      if (world.terrainAt(x, y) !== Terrain.Water) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (world.terrainAt(x + dx, y + dy) !== Terrain.Water && walkable(x + dx, y + dy) && !world.buildingAt(x + dx, y + dy)) {
          water = { x, y };
          shore = { x: x + dx, y: y + dy };
          break;
        }
      }
    }
  }
  assert(water && shore, 'no shore');
  place(A, shore.x + 0.5, shore.y + 0.5);
  send(A, { t: 'pos', x: water.x + 0.5, y: water.y + 0.5 });
  assert(A.p.x === shore.x + 0.5, 'walked on water without a boat');
  addItem(A.p.inv, 'boat', 1);
  A.p.lastPosAt = performance.now() - 1000;
  send(A, { t: 'pos', x: water.x + 0.5, y: water.y + 0.5 });
  assert(A.p.x === water.x + 0.5 && A.p.y === water.y + 0.5, 'a boat did not carry the player');
});

check('waystones: attune by level (start free, greenwood 10), travel between attuned ones for waystoneCost, refused in combat, saved', () => {
  reset(A, 5);
  const list = waystones(game);
  const st = list.find((w) => w.zone === 'start');
  const gw = list.find((w) => w.zone === 'greenwood');
  assert(st && gw, `waystones ${list.map((w) => w.zone)}`);
  place(A, st.loc.x, st.loc.y + 1);
  send(A, { t: 'waystoneAttune' });
  assert(A.p.waystones.includes('start'), 'start attune');
  place(A, gw.loc.x, gw.loc.y + 1);
  let n = A.msgs.length;
  send(A, { t: 'waystoneAttune' });
  assert(!A.p.waystones.includes('greenwood') && toasts(A, n).some((t) => t.includes('Cần cấp 10')), `low level ${toasts(A, n)}`);
  A.p.level = 10;
  send(A, { t: 'waystoneAttune' });
  assert(A.p.waystones.includes('greenwood'), 'greenwood attune');
  // Travel greenwood → start.
  const cost = waystoneCost('start');
  addItem(A.p.inv, 'coin', cost - 1);
  n = A.msgs.length;
  send(A, { t: 'waystoneTravel', to: 'start' });
  assert(Math.hypot(A.p.x - gw.loc.x, A.p.y - gw.loc.y) < 5 && toasts(A, n).some((t) => t.includes('xu')), 'travel without the coins');
  addItem(A.p.inv, 'coin', 1);
  A.p.lastCombatSim = world.simTime;
  n = A.msgs.length;
  send(A, { t: 'waystoneTravel', to: 'start' });
  assert(Math.hypot(A.p.x - gw.loc.x, A.p.y - gw.loc.y) < 5 && toasts(A, n).some((t) => t.includes('đánh nhau')), 'travel in combat');
  A.p.lastCombatSim = -1e9;
  send(A, { t: 'waystoneTravel', to: 'start' });
  assert(Math.hypot(A.p.x - st.loc.x, A.p.y - st.loc.y) < 9 && countItem(A.p.inv, 'coin') === 0, `travel: at ${A.p.x},${A.p.y}, coins ${countItem(A.p.inv, 'coin')}`);
  assert(zoneOfXY(A.p.x, A.p.y) === 'start' && !tileBlocked(world, Math.floor(A.p.x), Math.floor(A.p.y), false), 'landed on a blocked tile');
  const again = playerFromSave(A.p.key, JSON.parse(JSON.stringify(playerToSave(A.p))), world);
  assert(again.waystones.join() === A.p.waystones.join(), `saved ${again.waystones}`);
  return `cost to start ${cost}, to celestial ${waystoneCost('celestial')}`;
});

check('lava: LAVA_DAMAGE_FRAC of max hp per second, × LAVA_WARD_MULT with the ember ward (a potion use)', () => {
  reset(A, 60);
  clearMonsters();
  let lava = findTile(Terrain.Lava, 'volcano');
  if (!lava) {
    const s = landIn('volcano');
    lava = { x: Math.floor(s.x), y: Math.floor(s.y) };
    world.setTerrain(lava.x, lava.y, Terrain.Lava);
  }
  place(A, lava.x + 0.5, lava.y + 0.5);
  const hp0 = A.p.hp;
  game.hazards.tick(1);
  const lost = hp0 - A.p.hp;
  assert(Math.abs(lost - A.p.eff.maxHp * LAVA_DAMAGE_FRAC) < 0.5, `lost ${lost}`);
  A.p.inv[0] = { item: 'ward_ember', qty: 1 };
  send(A, { t: 'use', slot: 0 });
  assert((A.p.wards.lava ?? 0) > WARD_SEC - 1 && countItem(A.p.inv, 'empty_bottle') === 1, `ward ${JSON.stringify(A.p.wards)}`);
  const hp1 = A.p.hp;
  game.hazards.tick(1);
  const lost2 = hp1 - A.p.hp;
  assert(Math.abs(lost2 - A.p.eff.maxHp * LAVA_DAMAGE_FRAC * LAVA_WARD_MULT) < 0.5, `warded lost ${lost2}`);
  return `${lost.toFixed(1)} → ${lost2.toFixed(1)} hp/s`;
});

check('bog: poison every BOG_POISON_EVERY_SEC unwarded; the bog ward stops it', () => {
  reset(A, 30);
  clearMonsters();
  let bog = findTile(Terrain.Bog, 'swamp');
  if (!bog) {
    const s = landIn('swamp');
    bog = { x: Math.floor(s.x), y: Math.floor(s.y) };
    world.setTerrain(bog.x, bog.y, Terrain.Bog);
  }
  place(A, bog.x + 0.5, bog.y + 0.5);
  game.hazards.tick(0.05);
  assert(hasStatus(A.p.status, 'poison', world.simTime), 'no poison on bog');
  A.p.status = [];
  A.p.wards = { poison: WARD_SEC };
  A.p.bogNextSim = 0;
  game.hazards.tick(0.05);
  assert(!hasStatus(A.p.status, 'poison', world.simTime), 'poisoned through the ward');
  return `every ${BOG_POISON_EVERY_SEC} s`;
});

check('temperature: frozen −18 (ward 0), desert +16 by day, −6 at night (ward 0); celestial thin air stamina', () => {
  reset(A, 50);
  const f = landIn('frozen');
  place(A, f.x, f.y);
  assert(zoneTempOffset(game, A.p) === ZONES.frozen.temp, `frozen ${zoneTempOffset(game, A.p)}`);
  A.p.wards = { cold: 10 };
  assert(zoneTempOffset(game, A.p) === 0, 'frost ward');
  const d = landIn('desert');
  place(A, d.x, d.y);
  A.p.wards = {};
  const t = world.t;
  world.t = 0.3;
  assert(zoneTempOffset(game, A.p) === ZONES.desert.temp, `desert day ${zoneTempOffset(game, A.p)}`);
  world.t = 0.97;
  assert(zoneTempOffset(game, A.p) === -6, `desert night ${zoneTempOffset(game, A.p)}`);
  A.p.wards = { heat: 10 };
  assert(zoneTempOffset(game, A.p) === 0, 'sun ward');
  world.t = t;
  const c = landIn('celestial');
  place(A, c.x, c.y);
  A.p.wards = {};
  assert(hazardStaminaMult(game, A.p) === THIN_AIR_STAMINA, 'thin air');
  A.p.wards = { thin_air: 10 };
  assert(hazardStaminaMult(game, A.p) === 1, 'air ward');
});

check('coast: its own weather, storm and heavy rain much more often; players there live in it', () => {
  reset(A, 50);
  const c = landIn('coast');
  place(A, c.x, c.y);
  game.weather.coastKind = 'storm';
  game.weather.kind = 'clear';
  assert(weatherOf(game, A.p) === 'storm', 'coast weather');
  const s = landIn('start');
  place(A, s.x, s.y);
  assert(weatherOf(game, A.p) === 'clear', 'start weather');
});

check('corruption: grows on corrupted ground, ward stops it, an altar cleanses, fades elsewhere; at 100 the shade comes', () => {
  reset(A, 95);
  clearMonsters();
  const s = landIn('fallen');
  place(A, s.x, s.y);
  const tx = Math.floor(s.x);
  const ty = Math.floor(s.y);
  const old = world.terrainAt(tx, ty);
  const atlas = world.atlas!;
  const spots = atlas.spots;
  atlas.spots = [];
  world.setTerrain(tx, ty, Terrain.Corrupt);
  A.p.corruption = 0;
  game.hazards.tick(10);
  assert(Math.abs(A.p.corruption - CORRUPT_PER_SEC * 10) < 1e-6, `grew ${A.p.corruption}`);
  A.p.wards.corrupt = 100;
  game.hazards.tick(10);
  assert(Math.abs(A.p.corruption - CORRUPT_PER_SEC * 10) < 1e-6, 'ward');
  const back = playerFromSave(A.p.key, playerToSave(A.p), world);
  assert(back?.corruption === Math.round(CORRUPT_PER_SEC * 10), `save ${back?.corruption}`);
  A.p.wards = {};
  atlas.spots = [{ id: 'spx', kind: 'altar', x: tx, y: ty, zone: 'fallen', loc: '' }];
  A.p.corruption = 50;
  game.hazards.tick(1);
  assert(Math.abs(A.p.corruption - (50 - CORRUPT_CLEANSE_PER_SEC)) < 1e-6, `altar ${A.p.corruption}`);
  atlas.spots = [];
  A.p.corruption = 99.9;
  game.hazards.tick(1);
  assert(A.p.corruption === CORRUPT_AFTER_SHADE, `after the shade ${A.p.corruption}`);
  const shade = [...game.monsters.values()].find((m) => m.kind === SHADE_KIND);
  assert(shade?.provokeKey === A.p.key, 'no shade after its player');
  world.setTerrain(tx, ty, old);
  atlas.spots = spots;
  clearMonsters();
  const st = landIn('start');
  place(A, st.x, st.y);
  game.hazards.tick(5);
  assert(Math.abs(A.p.corruption - (CORRUPT_AFTER_SHADE - 5 * CORRUPT_FADE_PER_SEC)) < 1e-6, 'fade');
  addCorruption(game, A.p, -1000);
  assert(!(A.p.corruption > 0), 'clamp');
});

check('rockfall: a telegraph near a player in stonefall, then ROCKFALL_DAMAGE_FRAC to whoever stays in the circle', () => {
  reset(A, 50);
  clearMonsters();
  const s = landIn('stonefall');
  place(A, s.x, s.y);
  game.hazards.random = () => 0.5; // the rock falls right on the player
  const n = A.msgs.length;
  const hp0 = A.p.hp;
  game.hazards.tick(ROCKFALL_EVERY_SEC + 0.01);
  const tele = A.msgs.slice(n).find((m) => m.t === 'fx' && m.kind === 'telegraph');
  assert(tele && game.hazards.pending().length === 1, 'no telegraph');
  assert(A.p.hp === hp0, 'hit before the warning ended');
  world.simTime += ROCKFALL_WARN_SEC + 0.01;
  game.hazards.tick(0.01);
  assert(Math.abs(hp0 - A.p.hp - A.p.eff.maxHp * ROCKFALL_DAMAGE_FRAC) < 1, `rock ${hp0 - A.p.hp}`);
  game.hazards.random = Math.random;
});

check('monster level by zone: ring zones within [min, max], the start zone at most START_LEVEL_CAP', () => {
  clearMonsters();
  const lines: string[] = [];
  for (const z of ['greenwood', 'frozen', 'shadow', 'celestial'] as ZoneId[]) {
    const s = landIn(z);
    const m = game.mobs.add('wolf', s.x, s.y, { noTier: true });
    assert((m.lv ?? 0) >= ZONES[z].min && (m.lv ?? 0) <= ZONES[z].max, `${z}: wolf level ${m.lv}`);
    lines.push(`${z} ${m.lv}`);
  }
  for (let i = 0; i < 30; i++) {
    const s = landIn('start');
    const m = game.mobs.add('wolf', s.x, s.y, { noTier: true });
    assert((m.lv ?? 0) <= Math.max(START_LEVEL_CAP, 7), `start wolf level ${m.lv} at ${s.x},${s.y}`);
  }
  clearMonsters();
  return lines.join(', ');
});

check('zone bosses: one per arena, named, level zone.max; killing it pays every helper (material, coins, XP) and respawns later', () => {
  clearMonsters();
  game.zoneBosses.update(0);
  const list = game.zoneBosses.list();
  assert(list.length >= 8, `${list.length} bosses`);
  const fz = game.zoneBosses.current('frozen');
  assert(fz && fz.name === ZONES.frozen.boss && fz.kind === ZONE_BOSS_KIND.frozen && (fz.lv ?? 0) >= ZONES.frozen.max, `frozen boss ${fz?.name} ${fz?.lv}`);
  reset(A, 50);
  reset(B, 50);
  place(A, fz.x + 2, fz.y);
  place(B, fz.x - 2, fz.y);
  const n = A.msgs.length;
  damageMonster(game, fz, fz.maxHp * 0.1, { player: B.p, session: B.s });
  damageMonster(game, fz, fz.hp + 10, { player: A.p, session: A.s });
  assert(!game.monsters.has(fz.id), 'boss alive');
  for (const c of [A, B]) assert(countItem(c.p.inv, 'frost_shard') >= 5 && countItem(c.p.inv, 'coin') > 0, `${c.p.name} rewards`);
  assert(A.msgs.slice(n).some((m) => m.t === 'chat' && m.text.includes(ZONES.frozen.boss!)), 'no chat');
  game.zoneBosses.update(0);
  assert(!game.zoneBosses.current('frozen'), 'respawned at once');
  world.simTime += 1801;
  game.zoneBosses.update(0);
  assert(game.zoneBosses.current('frozen'), 'no respawn after 30 min');
  const saved = game.boss.toSave();
  assert(saved, 'save');
  clearMonsters();
  return `${list.map((b) => b.zone).join(', ')}`;
});

check('outposts: the trader sells the ward and buys the material; the quest giver has 3 zone quests', () => {
  reset(A, 40);
  const z: ZoneId = 'swamp';
  const outpost = atlas.locations.find((l) => l.kind === 'outpost' && zoneOfXY(l.x, l.y) === z);
  assert(outpost, 'no swamp outpost');
  const trader = atlas.npcs.find((n) => n.loc === outpost.id && n.role === 'trader');
  assert(trader, 'no trader');
  const at = game.npcs.at(trader);
  standAt(game, A.p, at, 0.6);
  const n = A.msgs.length;
  send(A, { t: 'traderOpen', npc: trader.id });
  const view = A.msgs.slice(n).find((m): m is Extract<S2C, { t: 'trader' }> => m.t === 'trader');
  assert(view && view.stock.some((e) => e.item === 'ward_bog') && view.stock.some((e) => e.item === 'bog_resin'), `stock ${view?.stock.map((e) => e.item)} ${toasts(A, n)}`);
  addItem(A.p.inv, 'bog_resin', 5);
  send(A, { t: 'shopSell', npc: trader.id, item: 'bog_resin', qty: 5 });
  assert(countItem(A.p.inv, 'bog_resin') === 0 && countItem(A.p.inv, 'coin') > 0, 'sell material');
  const quests = game.quests.defs.filter((q) => q.zone === z && !q.minRel); // personal requests have a minRel
  assert(quests.length === 3, `${quests.length} swamp quests: ${quests.map((q) => q.title)}`);
  assert(quests.some((q) => q.kind === 'bring' && q.item === 'bog_resin'), 'bring material');
  assert(quests.some((q) => q.kind === 'kill' && !q.target), 'hunt');
  return `${game.quests.defs.filter((q) => q.zone).length} zone quests`;
});

check('zone quests: kills count only inside the zone; the boss quest completes for every helper', () => {
  reset(A, 40);
  const hunt = game.quests.defs.find((q) => q.zone === 'greenwood' && q.kind === 'kill' && !q.target && !q.minRel)!;
  const boss = game.quests.defs.find((q) => q.zone === 'greenwood' && q.monster === ZONE_BOSS_KIND.greenwood);
  A.p.quests.set(hunt.id, { progress: 0 });
  const g = landIn('greenwood');
  const s = landIn('start');
  game.quests.onKill(A.p, 'wolf', s.x, s.y);
  game.quests.onKill(A.p, 'wolf', g.x, g.y);
  assert(A.p.quests.get(hunt.id)!.progress === 1, `progress ${A.p.quests.get(hunt.id)!.progress}`);
  if (boss) {
    A.p.quests.set(boss.id, { progress: 0 });
    game.quests.onZoneBoss(A.p, 'greenwood');
    assert(A.p.quests.get(boss.id)!.progress === 1, 'boss quest');
  }
  A.p.quests.clear();
});

check('story: "Vượt cổng" after "Kẻ dày dạn", met by standing in Greenwood', () => {
  const i = STORY.findIndex((x) => x.id === 'gate');
  assert(i > 0 && STORY[i - 1]!.id === 'level20', 'order');
  reset(A, 20);
  A.p.goal = i;
  place(A, landIn('start').x, landIn('start').y);
  game.story.check(A.p);
  assert(A.p.goal === i, 'met in the start zone');
  const g = landIn('greenwood');
  place(A, g.x, g.y);
  game.story.check(A.p);
  assert(A.p.goal === i + 1, 'not met in greenwood');
});

check('server log has no errors', () => assert(!serverErrors.length, serverErrors.slice(0, 2).join(' | ')));

out(`\n${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
if (failures.length) process.exitCode = 1;
