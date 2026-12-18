/**
 * World generation + hidden treasure test (v3). No network, no ports: it runs the real server modules
 * headless (mapgen, sites, nests, houses, treasures inside a real Game with fake sockets).
 *
 *   npx tsx scripts/test-world.ts            (from server/; or: npm run test-world -w server)
 *   npx tsx scripts/test-world.ts 7 99       (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-world.ts  (also print the server log)
 *
 * Math.random is replaced by a seeded PRNG per seed, so a run is reproducible.
 * DATA_DIR points to a fresh temp folder before any server module that reads config is loaded;
 * nothing is saved there anyway. Exit code 1 if any check fails.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BIOMES,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  BIOME_ORDER,
  HOME_BIOME_RADIUS,
  HOME_EDGE_MARGIN,
  HOME_LAIR_MIN,
  HOME_MIN_DISTANCE,
  INTERACT_RANGE,
  INV_SIZE,
  MAP_H,
  MAP_W,
  NEST_HOME_MIN,
  NODES,
  NODES_REGROW,
  STORY,
  TREASURES,
  TREASURE_FREE_SLOTS,
  TREASURE_OPEN_SEC,
  TREASURE_RESPAWN_SEC,
  TREASURE_SEE_RANGE,
  Terrain,
  addItem,
  countItem,
  emptyInventory,
  fenceRadius,
  houseDist,
  insideFence,
  xpToNext,
  type BiomeId,
  type ItemId,
  type NodeKind,
  type S2C,
  type TreasureTier,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { GeneratedMap, TerrainView, Tile } from '../src/mapgen';
import type { Player } from '../src/players';

// ---------------------------------------------------------------- Environment (before server modules load)

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-world-'));
process.env.DATA_DIR = DATA_DIR;
const VERBOSE = !!process.env.VERBOSE;

const out = console.log.bind(console);
/** Everything the server modules log (console.log / warn / error), and the error lines alone. */
const serverLines: string[] = [];
const serverErrors: string[] = [];
const quiet =
  (isError: boolean) =>
  (...args: unknown[]): void => {
    const line = args.map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    serverLines.push(line);
    if (isError) serverErrors.push(line);
    if (VERBOSE) out(`  ${line}`);
  };
console.log = quiet(false);
console.warn = quiet(false);
console.error = quiet(true);

const mapgen = await import('../src/mapgen');
const { World } = await import('../src/world');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { rollLoot, TreasureSystem } = await import('../src/treasures');
const { damagePlayer } = await import('../src/combat');
const { processRegrowth, refreshPower } = await import('../src/players');
const { houseLike } = await import('../src/houses');
const { generateMap, minTileDist, nestTerrainOk, regionTiles, siteTerrainOk, tileDist, mulberry32, NEST_NEAR_COUNT, NEST_NEAR_RANGE, NEST_MIN_APART, NEST_LAIR_MIN } =
  mapgen;

// ---------------------------------------------------------------- Rules mirrored from private constants

/** mapgen.ts NEST_COUNT (not exported): initial nests on a fresh map. */
const NEST_COUNT = 6;
/** mapgen.ts BIOME_NEIGHBOUR_DIST: two sites closer than this count as neighbours for biome assignment. */
const BIOME_NEIGHBOUR_DIST = HOME_MIN_DISTANCE * 1.5;
/** mapgen.ts SITE_OPEN_RADIUS: no blocking node this close to a site; none at all on its 3×3. */
const SITE_OPEN_RADIUS = 2.5;
/** treasures.ts placement constants (private). */
const T = { COMMON_MIN: 8, COMMON_MAX: 25, RARE_MIN_HOME: 25, EPIC_MIN: 3, EPIC_MAX: 8, CHEST_MIN_APART: 6, LAIR_MIN: 6, EDGE: 3, TOP_UP_EVERY: 10 };
const CANCEL_RANGE = INTERACT_RANGE + 0.5;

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

function info(text: string): void {
  out(`INFO  ${text}`);
}

const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : String(n));
const tileStr = (t: Tile) => `${t.x},${t.y}`;

// ---------------------------------------------------------------- Part A: map generation (pure)

function testMap(seed: number, gen: GeneratedMap): void {
  const view: TerrainView = { w: gen.w, h: gen.h, terrainAt: (x, y) => gen.terrain[y * gen.w + x] as Terrain };
  const tag = `[seed ${seed}]`;
  const nodeAt = new Map<number, NodeKind>();
  for (const n of gen.nodes) nodeAt.set(n.y * gen.w + n.x, n.kind);
  const sites = gen.sites;

  check(`${tag} map is ${MAP_W}×${MAP_H} with a water border`, () => {
    assert(gen.w === MAP_W && gen.h === MAP_H, `size ${gen.w}×${gen.h}`);
    assert(gen.terrain.length === gen.w * gen.h, 'terrain length');
    let bad = 0;
    for (let y = 0; y < gen.h; y++) {
      for (let x = 0; x < gen.w; x++) {
        if (Math.min(x, y, gen.w - 1 - x, gen.h - 1 - y) <= 2 && view.terrainAt(x, y) !== Terrain.Water) bad++;
      }
    }
    assert(bad === 0, `${bad} tiles within 2 of the edge are not water`);
    for (const n of gen.nodes) assert(view.terrainAt(n.x, n.y) !== Terrain.Water, `node on water at ${n.x},${n.y}`);
    return `${gen.nodes.length} nodes`;
  });

  check(`${tag} generation is deterministic`, () => {
    const again = generateMap(seed);
    assert(Buffer.compare(Buffer.from(again.terrain), Buffer.from(gen.terrain)) === 0, 'terrain differs');
    assert(JSON.stringify(again.nodes) === JSON.stringify(gen.nodes), 'nodes differ');
    assert(JSON.stringify(again.sites) === JSON.stringify(gen.sites), 'sites differ');
    assert(JSON.stringify(again.nests) === JSON.stringify(gen.nests), 'nests differ');
    assert(tileStr(again.lair) === tileStr(gen.lair), 'lair differs');
  });

  check(`${tag} home sites: ≥${HOME_MIN_DISTANCE} apart, ≥${HOME_EDGE_MARGIN} from the edge, ≥${HOME_LAIR_MIN} from the lair, on good land`, () => {
    assert(sites.length >= 3, `only ${sites.length} sites`);
    let minPair = Infinity;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      assert(!s.owner, `site ${tileStr(s)} has an owner`);
      assert(s.x >= HOME_EDGE_MARGIN && s.y >= HOME_EDGE_MARGIN && s.x < gen.w - HOME_EDGE_MARGIN && s.y < gen.h - HOME_EDGE_MARGIN, `site ${tileStr(s)} too close to the edge`);
      const dl = tileDist(s.x, s.y, gen.lair.x, gen.lair.y);
      assert(dl >= HOME_LAIR_MIN, `site ${tileStr(s)} only ${fmt(dl)} from the lair`);
      assert(siteTerrainOk(view, s.x, s.y), `site ${tileStr(s)} fails siteTerrainOk`);
      for (let j = i + 1; j < sites.length; j++) minPair = Math.min(minPair, tileDist(s.x, s.y, sites[j].x, sites[j].y));
    }
    assert(minPair >= HOME_MIN_DISTANCE, `two sites only ${fmt(minPair)} apart`);
    return `${sites.length} sites, closest pair ${fmt(minPair)}`;
  });

  check(`${tag} home sites: no node on the 3×3, no tree/rock within ${SITE_OPEN_RADIUS}`, () => {
    for (const s of sites) {
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const k = nodeAt.get((s.y + dy) * gen.w + s.x + dx);
          if (!k) continue;
          assert(Math.abs(dx) > 1 || Math.abs(dy) > 1, `${k} on the 3×3 of site ${tileStr(s)}`);
          assert(!NODES[k].blocks || Math.hypot(dx, dy) > SITE_OPEN_RADIUS, `${k} at ${dx},${dy} from site ${tileStr(s)}`);
        }
      }
    }
  });

  check(`${tag} biomes: every site has one, all three used, neighbours differ`, () => {
    const used: Record<BiomeId, number> = { forest: 0, rocky: 0, meadow: 0 };
    for (const s of sites) {
      assert(s.biome in BIOMES, `site ${tileStr(s)} biome ${String(s.biome)}`);
      used[s.biome]++;
    }
    for (const b of BIOME_ORDER) assert(used[b] > 0, `biome ${b} unused`);
    const counts = BIOME_ORDER.map((b) => used[b]);
    assert(Math.max(...counts) - Math.min(...counts) <= Math.ceil(sites.length / 3), `unbalanced ${JSON.stringify(used)}`);
    let pairs = 0;
    let same = 0;
    let nearestSame = 0;
    for (let i = 0; i < sites.length; i++) {
      let nearest = -1;
      let nd = Infinity;
      for (let j = 0; j < sites.length; j++) {
        if (j === i) continue;
        const d = tileDist(sites[i].x, sites[i].y, sites[j].x, sites[j].y);
        if (d < nd) {
          nd = d;
          nearest = j;
        }
        if (j > i && d < BIOME_NEIGHBOUR_DIST) {
          pairs++;
          if (sites[i].biome === sites[j].biome) same++;
        }
      }
      if (nearest >= 0 && sites[nearest].biome === sites[i].biome) nearestSame++;
    }
    const differ = pairs ? 1 - same / pairs : 1;
    assert(differ >= 0.75, `only ${fmt(differ * 100, 0)}% of neighbour pairs (< ${BIOME_NEIGHBOUR_DIST}) differ (${same}/${pairs} same)`);
    return `${JSON.stringify(used)}, neighbour pairs differing ${pairs - same}/${pairs}, sites whose nearest neighbour shares the biome ${nearestSame}`;
  });

  // Biome regions: terrain and node densities.
  const measured: { biome: BiomeId; land: number; match: number; odd: string | null; dens: Record<NodeKind, number> }[] = [];
  const isWater = (x: number, y: number) => x < 0 || y < 0 || x >= gen.w || y >= gen.h || view.terrainAt(x, y) === Terrain.Water;
  for (let i = 0; i < sites.length; i++) {
    const tiles = regionTiles(view, i, sites, seed);
    const want = BIOMES[sites[i].biome];
    let match = 0;
    let odd: string | null = null;
    const cnt: Record<NodeKind, number> = { tree: 0, rock: 0, bush: 0, herb: 0, mushroom: 0, clay: 0, sand: 0 };
    for (const t of tiles) {
      const ter = view.terrainAt(t.x, t.y);
      if (ter === want.terrain) match++;
      else if (!odd) {
        // mapgen keeps shore sand (a water tile in the 8-neighbourhood) and the ground within LAIR_KEEP_RADIUS (6) of the lair.
        let shore = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isWater(t.x + dx, t.y + dy)) shore = true;
        const lair = tileDist(t.x, t.y, gen.lair.x, gen.lair.y) <= 6;
        if (!(ter === Terrain.Sand && shore) && !lair) odd = `${tileStr(t)} is terrain ${ter}`;
      }
      const k = nodeAt.get(t.y * gen.w + t.x);
      if (k) cnt[k]++;
    }
    const per100 = (n: number) => (tiles.length ? (n * 100) / tiles.length : 0);
    measured.push({ biome: sites[i].biome, land: tiles.length, match: tiles.length ? match / tiles.length : 0, odd, dens: { tree: per100(cnt.tree), rock: per100(cnt.rock), bush: per100(cnt.bush), herb: per100(cnt.herb), mushroom: per100(cnt.mushroom), clay: per100(cnt.clay), sand: per100(cnt.sand) } });
  }

  check(`${tag} biome regions: size about radius ${HOME_BIOME_RADIUS}; all land is biome terrain except shore sand and the lair ground`, () => {
    const area = Math.PI * HOME_BIOME_RADIUS * HOME_BIOME_RADIUS;
    let worst = 1;
    for (let i = 0; i < sites.length; i++) {
      const m = measured[i];
      assert(m.land >= area * 0.35, `site ${tileStr(sites[i])} region has only ${m.land} land tiles (disc ≈ ${Math.round(area)})`);
      assert(m.land <= area * 1.7, `site ${tileStr(sites[i])} region has ${m.land} land tiles (disc ≈ ${Math.round(area)})`);
      assert(!m.odd, `site ${tileStr(sites[i])} (${m.biome}): ${m.odd}`);
      assert(m.match >= 0.75, `site ${tileStr(sites[i])} (${m.biome}): only ${fmt(m.match * 100, 0)}% of land is ${m.biome} terrain`);
      worst = Math.min(worst, m.match);
    }
    const lands = measured.map((m) => m.land);
    return `land tiles per region ${Math.min(...lands)}..${Math.max(...lands)} (disc ${Math.round(area)}), lowest biome-terrain share ${fmt(worst * 100, 0)}% (rest = shore sand)`;
  });

  check(`${tag} biome regions: node densities follow BIOMES (per 100 land tiles)`, () => {
    for (let i = 0; i < sites.length; i++) {
      const m = measured[i];
      const want = BIOMES[m.biome].nodes;
      for (const k of ['tree', 'rock', 'bush'] as NodeKind[]) {
        const tol = want[k] * 0.15 + 100 / Math.max(1, m.land) + 0.05;
        assert(Math.abs(m.dens[k] - want[k]) <= tol, `site ${tileStr(sites[i])} (${m.biome}) ${k} ${fmt(m.dens[k], 2)} vs ${want[k]} (±${fmt(tol, 2)})`);
      }
    }
    const avg = (b: BiomeId, k: NodeKind) => {
      const list = measured.filter((m) => m.biome === b);
      return list.reduce((a, m) => a + m.dens[k], 0) / Math.max(1, list.length);
    };
    return BIOME_ORDER.map((b) => `${b} t${fmt(avg(b, 'tree'))}/r${fmt(avg(b, 'rock'))}/b${fmt(avg(b, 'bush'))}`).join(', ');
  });

  check(`${tag} biome regions: the main resource dominates`, () => {
    for (let i = 0; i < sites.length; i++) {
      const { biome, dens: d } = measured[i];
      const at = `site ${tileStr(sites[i])} (${biome}) t${fmt(d.tree, 2)} r${fmt(d.rock, 2)} b${fmt(d.bush, 2)}`;
      if (biome === 'forest') assert(d.tree >= 4 * d.rock && d.tree >= 3 * d.bush, at);
      if (biome === 'rocky') assert(d.rock >= 3 * d.tree && d.rock >= 4 * d.bush, at);
      if (biome === 'meadow') assert(d.bush >= 2.5 * d.tree && d.bush >= 4 * d.rock, at);
    }
  });

  check(`${tag} nests at generation: about ${NEST_COUNT}, ≥${NEST_HOME_MIN} from sites, ≥${NEST_MIN_APART} apart, ≥${NEST_LAIR_MIN} from the lair, on land, center clear`, () => {
    const nests = gen.nests;
    assert(nests.length >= NEST_COUNT - 2 && nests.length <= NEST_COUNT, `${nests.length} nests`);
    for (let i = 0; i < nests.length; i++) {
      const n = nests[i];
      const ds = minTileDist(n.x, n.y, sites);
      assert(ds >= NEST_HOME_MIN, `nest ${tileStr(n)} only ${fmt(ds)} from a site`);
      assert(tileDist(n.x, n.y, gen.lair.x, gen.lair.y) >= NEST_LAIR_MIN, `nest ${tileStr(n)} too close to the lair`);
      assert(nestTerrainOk(view, n.x, n.y), `nest ${tileStr(n)} fails nestTerrainOk`);
      for (let j = i + 1; j < nests.length; j++) assert(tileDist(n.x, n.y, nests[j].x, nests[j].y) >= NEST_MIN_APART, `nests ${tileStr(n)} and ${tileStr(nests[j])} too close`);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) assert(!nodeAt.has((n.y + dy) * gen.w + n.x + dx), `node on nest ${tileStr(n)}`);
    }
    const covered = sites.filter((s) => nests.filter((n) => tileDist(n.x, n.y, s.x, s.y) <= NEST_NEAR_RANGE).length >= NEST_NEAR_COUNT).length;
    return `${nests.length} nests; at generation ${covered}/${sites.length} sites already have ≥${NEST_NEAR_COUNT} nests within ${NEST_NEAR_RANGE} (the rest get theirs when a house is placed)`;
  });
}

// ---------------------------------------------------------------- Part B: the real Game (houses, nests, treasures)

interface Client {
  s: Session;
  msgs: S2C[];
}

interface ChestView {
  id: string;
  tier: TreasureTier;
  x: number;
  y: number;
}

function fakeSocket(sink: S2C[]): WebSocket {
  return { readyState: 1, send: (data: string) => sink.push(JSON.parse(data) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
}

function account(username: string, isAdmin = false): Account {
  return { username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() };
}

function chests(game: Game): ChestView[] {
  return game.treasures.toSave().chests;
}

function pending(game: Game) {
  return game.treasures.toSave().pending;
}

function tierCount(game: Game, tier: TreasureTier): number {
  return chests(game).filter((c) => c.tier === tier).length;
}

/** Home tiles as treasures.ts sees them: every site plus every house not on a site. */
function homesOf(game: Game): Tile[] {
  const sites = game.sites.list().map((s) => ({ x: s.x, y: s.y }));
  const homes = [...sites];
  for (const b of game.houses.all()) if (minTileDist(b.x, b.y, sites) > 1) homes.push({ x: b.x, y: b.y });
  return homes;
}

/** Placement rules of one chest; `tierRules` = also the tier's distance band. Returns the first broken rule. */
function chestProblem(game: Game, c: ChestView, all: ChestView[], tierRules: boolean): string | null {
  const world = game.world;
  const at = `${c.tier} ${c.id} at ${c.x},${c.y}`;
  if (c.x < T.EDGE || c.y < T.EDGE || c.x >= world.w - T.EDGE || c.y >= world.h - T.EDGE) return `${at}: too close to the map edge`;
  if (world.terrainAt(c.x, c.y) === Terrain.Water) return `${at}: on water`;
  const node = world.nodeObjAt(c.x, c.y);
  if (node) return `${at}: on a ${node.kind}`;
  if (world.buildingObjAt(c.x, c.y)) return `${at}: on a building`;
  if (tileDist(c.x, c.y, world.lair.x, world.lair.y) < T.LAIR_MIN) return `${at}: ${fmt(tileDist(c.x, c.y, world.lair.x, world.lair.y))} from the lair`;
  if (game.houses.nearAnyHouse(c.x + 0.5, c.y + 0.5, 0)) return `${at}: inside a house fence`;
  for (const o of all) if (o !== c && o.id !== c.id && tileDist(c.x, c.y, o.x, o.y) < T.CHEST_MIN_APART) return `${at}: ${fmt(tileDist(c.x, c.y, o.x, o.y))} from ${o.id}`;
  if (!tierRules) return null;
  const dh = minTileDist(c.x, c.y, homesOf(game));
  if (c.tier === 'common' && (dh < T.COMMON_MIN || dh > T.COMMON_MAX)) return `${at}: nearest home ${fmt(dh)} (want ${T.COMMON_MIN}..${T.COMMON_MAX})`;
  if (c.tier === 'rare' && dh < T.RARE_MIN_HOME) return `${at}: nearest home ${fmt(dh)} (want ≥ ${T.RARE_MIN_HOME})`;
  if (c.tier === 'epic') {
    const ok = game.nests.list().some((n) => {
      const d = tileDist(c.x, c.y, n.x, n.y);
      return d >= T.EPIC_MIN && d <= T.EPIC_MAX;
    });
    if (!ok) return `${at}: no nest ${T.EPIC_MIN}..${T.EPIC_MAX} away (nearest ${fmt(minTileDist(c.x, c.y, game.nests.list()))})`;
  }
  return null;
}

function assertChestsValid(game: Game, tierRules: boolean, only?: (c: ChestView) => boolean): number {
  const all = chests(game);
  let n = 0;
  for (const c of all) {
    if (only && !only(c)) continue;
    const p = chestProblem(game, c, all, tierRules);
    assert(!p, p ?? '');
    n++;
  }
  // At most one epic chest per nest.
  for (const nest of game.nests.list()) {
    const near = all.filter((c) => c.tier === 'epic' && tileDist(c.x, c.y, nest.x, nest.y) <= T.EPIC_MAX);
    assert(near.length <= 1, `nest ${nest.id} has ${near.length} epic chests within ${T.EPIC_MAX}`);
  }
  return n;
}

/** Any tile NEST_HOME_MIN..NEST_NEAR_RANGE from the house where nestSpotsNearHouse's rules allow a nest (full scan). */
function freeNestSpot(game: Game, house: Tile, homes: readonly Tile[]): Tile | null {
  const world = game.world;
  const nests = game.nests.list();
  const r = Math.ceil(NEST_NEAR_RANGE);
  for (let y = house.y - r; y <= house.y + r; y++) {
    for (let x = house.x - r; x <= house.x + r; x++) {
      const d = tileDist(x, y, house.x, house.y);
      if (d < NEST_HOME_MIN || d > NEST_NEAR_RANGE || !nestTerrainOk(world, x, y)) continue;
      if (minTileDist(x, y, homes) < NEST_HOME_MIN || minTileDist(x, y, nests) < NEST_MIN_APART) continue;
      if (tileDist(x, y, world.lair.x, world.lair.y) < NEST_LAIR_MIN) continue;
      return { x, y };
    }
  }
  return null;
}

function epicTarget(game: Game): number {
  return Math.min(TREASURES.epic.count, game.nests.list().length);
}

function assertCounts(game: Game): string {
  const c = tierCount(game, 'common');
  const r = tierCount(game, 'rare');
  const e = tierCount(game, 'epic');
  const pend = (t: TreasureTier) => pending(game).filter((p) => p.tier === t).length;
  assert(c + pend('common') === TREASURES.common.count, `common ${c} (+${pend('common')} pending), want ${TREASURES.common.count}`);
  assert(r + pend('rare') === TREASURES.rare.count, `rare ${r} (+${pend('rare')} pending), want ${TREASURES.rare.count}`);
  assert(e + pend('epic') === epicTarget(game), `epic ${e} (+${pend('epic')} pending), want min(${TREASURES.epic.count}, ${game.nests.list().length} nests) = ${epicTarget(game)}`);
  return `common ${c}, rare ${r}, epic ${e} (${game.nests.list().length} nests)`;
}

/** Advances open-world time by `sec` and runs the treasure system (as game.step does, minus everything else). */
function advance(game: Game, sec: number, stepSec = 0.05): void {
  let left = sec;
  while (left > 1e-9) {
    const dt = Math.min(stepSec, left);
    game.world.simTime += dt;
    game.treasures.update(dt);
    left -= dt;
  }
}

/** Jumps open-world time (one big step, then a tick). */
function jump(game: Game, sec: number): void {
  game.world.simTime += sec;
  game.treasures.update(0.05);
}

function lastOfType<K extends S2C['t']>(msgs: S2C[], t: K): Extract<S2C, { t: K }> | undefined {
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].t === t) return msgs[i] as Extract<S2C, { t: K }>;
  return undefined;
}

function toasts(msgs: S2C[]): string[] {
  return msgs.filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
}

function totalXp(p: Player): number {
  let sum = p.xp;
  for (let l = 1; l < p.level; l++) sum += xpToNext(l);
  return sum;
}

function invCounts(p: Player): Map<ItemId, number> {
  const m = new Map<ItemId, number>();
  for (const s of p.inv) if (s) m.set(s.item, (m.get(s.item) ?? 0) + s.qty);
  return m;
}

/** Puts the player `d` tiles east (or along `ang`) of the chest tile center. */
function placeAt(p: Player, c: ChestView, d: number, ang = 0): void {
  p.x = c.x + 0.5 + Math.cos(ang) * d;
  p.y = c.y + 0.5 + Math.sin(ang) * d;
}

function testGame(seed: number, gen: GeneratedMap): void {
  const tag = `[seed ${seed}]`;
  const errorsBefore = serverErrors.length;
  const linesBefore = serverLines.length;
  const world = World.fromMap(seed, gen);
  const game: Game = new GameClass({
    world,
    players: new Map(),
    generated: gen,
    cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
    accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')),
    saveConfig: async () => {},
  });
  const priv = game as unknown as { step(): void; sendSnapshots(): void };

  check(`${tag} Game: sites and nests come from the generated map`, () => {
    assert(JSON.stringify(game.sites.list().map((s) => [s.x, s.y, s.biome])) === JSON.stringify(gen.sites.map((s) => [s.x, s.y, s.biome])), 'sites differ');
    assert(JSON.stringify(game.nests.list().map((n) => [n.x, n.y])) === JSON.stringify(gen.nests.map((n) => [n.x, n.y])), 'nests differ');
    assert(tileStr(world.lair) === tileStr(gen.lair), 'lair differs');
  });

  check(`${tag} treasures at world creation: counts per tier`, () => assertCounts(game));
  check(`${tag} treasures at world creation: placement rules`, () => `${assertChestsValid(game, true)} chests ok`);

  // ---- One player per site (houses + nests near every house).
  const clients: Client[] = [];
  const connect = (name: string): Client => {
    const msgs: S2C[] = [];
    const s = game.connect(fakeSocket(msgs), account(name));
    const c = { s, msgs };
    clients.push(c);
    return c;
  };
  const siteCount = game.sites.list().length;
  const nestsBefore = game.nests.list().length;
  for (let i = 0; i < siteCount; i++) connect(`p${String(i + 1).padStart(2, '0')}`);
  game.openWorld('test-world');

  check(`${tag} every player gets a house on a distinct site, inside their fence, biome = site biome`, () => {
    const houses = game.houses.all();
    assert(houses.length === siteCount, `${houses.length} houses for ${siteCount} players`);
    const seen = new Set<string>();
    for (const c of clients) {
      const p = c.s.player;
      assert(p && c.s.inWorld, `${c.s.name} not in the world`);
      const b = game.houses.houseOf(p.key);
      assert(b, `${c.s.name} has no house`);
      const site = game.sites.siteOf(p.key);
      assert(site && site.x === b.x && site.y === b.y, `${c.s.name}'s house ${b.x},${b.y} is not on their site`);
      assert(b.biome === site.biome, `${c.s.name}: house biome ${b.biome} vs site ${site.biome}`);
      assert(!seen.has(tileStr(b)), `two houses on ${tileStr(b)}`);
      seen.add(tileStr(b));
      assert(insideFence(houseLike(b), p.x, p.y), `${c.s.name} at ${fmt(p.x)},${fmt(p.y)} is outside their fence`);
      assert(b.level === 1 && b.hp === b.maxHp && b.maxHp === 5, `${c.s.name}: level ${b.level} armor ${b.hp}/${b.maxHp}`);
      assert(c.msgs.some((m) => m.t === 'welcome'), `${c.s.name} got no welcome`);
    }
    let minPair = Infinity;
    for (let i = 0; i < houses.length; i++) for (let j = i + 1; j < houses.length; j++) minPair = Math.min(minPair, tileDist(houses[i].x, houses[i].y, houses[j].x, houses[j].y));
    assert(minPair >= HOME_MIN_DISTANCE, `two houses only ${fmt(minPair)} apart`);
    return `${houses.length} houses, closest pair ${fmt(minPair)}`;
  });

  check(`${tag} nests after houses: every house has ≥${NEST_NEAR_COUNT} within ${NEST_NEAR_RANGE}; spacing rules kept`, () => {
    const nests = game.nests.list();
    const homes = [...game.sites.list(), ...game.houses.all()];
    const short: string[] = [];
    const impossible: string[] = [];
    for (const b of game.houses.all()) {
      const near = nests.filter((n) => tileDist(n.x, n.y, b.x, b.y) <= NEST_NEAR_RANGE).length;
      if (near >= NEST_NEAR_COUNT) continue;
      // Allowed only if no tile could take a nest (the rules can only have tightened since the house was placed).
      const spot = freeNestSpot(game, b, homes);
      if (spot) short.push(`${b.owner}@${tileStr(b)} has ${near} although ${tileStr(spot)} is valid`);
      else impossible.push(`${b.owner}@${tileStr(b)} has ${near}`);
    }
    if (impossible.length) info(`${tag} no valid nest spot left near ${impossible.join('; ')} (map corner / crowded): fewer than ${NEST_NEAR_COUNT} nests within ${NEST_NEAR_RANGE}`);
    for (let i = 0; i < nests.length; i++) {
      const n = nests[i];
      const dh = minTileDist(n.x, n.y, homes);
      assert(dh >= NEST_HOME_MIN, `nest ${n.id} at ${tileStr(n)} only ${fmt(dh)} from a home`);
      assert(tileDist(n.x, n.y, world.lair.x, world.lair.y) >= NEST_LAIR_MIN, `nest ${n.id} too close to the lair`);
      assert(nestTerrainOk(world, n.x, n.y), `nest ${n.id} at ${tileStr(n)} fails nestTerrainOk`);
      for (let j = i + 1; j < nests.length; j++) assert(tileDist(n.x, n.y, nests[j].x, nests[j].y) >= NEST_MIN_APART, `nests ${n.id} and ${nests[j].id} too close`);
    }
    assert(!short.length, `${short.length} houses lack nests: ${short.join('; ')}`);
    // Nests added for a house (nests.ts logs "Nest <id> added at x,y near <owner>'s house") lie
    // NEST_HOME_MIN..NEST_NEAR_RANGE from it; NEST_NEW_MIN..NEST_NEW_MAX (28..36) is only preferred.
    const genKeys = new Set(gen.nests.map(tileStr));
    const added = nests.filter((n) => !genKeys.has(tileStr(n)));
    const forHouse = new Map<string, string>();
    for (const line of serverLines.slice(linesBefore)) {
      const m = /Nest (nest\d+) added at \d+,\d+ near (.+)'s house/.exec(line);
      if (m) forHouse.set(m[1], m[2]);
    }
    let inPreferred = 0;
    for (const n of added) {
      const owner = forHouse.get(n.id);
      assert(owner, `no log line for new nest ${n.id}`);
      const b = game.houses.houseOf(owner.toLowerCase());
      assert(b, `nest ${n.id}: no house of ${owner}`);
      const d = tileDist(n.x, n.y, b.x, b.y);
      assert(d >= NEST_HOME_MIN && d <= NEST_NEAR_RANGE, `new nest ${n.id} at ${tileStr(n)} is ${fmt(d)} from ${owner}'s house`);
      if (d >= 28 && d <= 36) inPreferred++;
    }
    return `${nestsBefore} → ${nests.length} nests; ${inPreferred}/${added.length} new ones 28–36 from their house, the rest ${NEST_HOME_MIN}–${NEST_NEAR_RANGE}${impossible.length ? `; ${impossible.length} houses short with no valid spot` : ''}`;
  });

  check(`${tag} treasures after houses + top-up: counts (epic follows the new nests) and placement rules`, () => {
    advance(game, T.TOP_UP_EVERY + 0.1, 0.5);
    const counts = assertCounts(game);
    return `${counts}; ${assertChestsValid(game, true)} chests ok`;
  });

  // ---- Visibility.
  const A = clients[0];
  const B = clients[1];
  const pa = A.s.player!;
  const pb = B.s.player!;
  // Warriors (as before the class scrolls); classless characters can hit too.
  for (const p of [pa, pb]) {
    p.cls = 'warrior';
    refreshPower(p);
  }
  pa.goal = STORY.length; // story rewards must not mix into the XP / loot checks
  pb.goal = STORY.length;

  check(`${tag} visibility: a chest is seen within ${TREASURE_SEE_RANGE} tiles only`, () => {
    const c = chests(game)[0];
    placeAt(pa, c, TREASURE_SEE_RANGE - 0.05, 0.7);
    assert(game.treasures.visibleTo(pa).some((v) => v.id === c.id), `not visible at ${TREASURE_SEE_RANGE - 0.05}`);
    placeAt(pa, c, TREASURE_SEE_RANGE + 0.05, 0.7);
    assert(!game.treasures.visibleTo(pa).some((v) => v.id === c.id), `visible at ${TREASURE_SEE_RANGE + 0.05}`);
    // Random positions: exactly the chests within range.
    const rng = mulberry32(seed + 5);
    const all = chests(game);
    let seenAny = 0;
    for (let k = 0; k < 400; k++) {
      const target = all[Math.floor(rng() * all.length)];
      pa.x = target.x + 0.5 + (rng() - 0.5) * 20;
      pa.y = target.y + 0.5 + (rng() - 0.5) * 20;
      const want = all.filter((o) => Math.hypot(pa.x - (o.x + 0.5), pa.y - (o.y + 0.5)) <= TREASURE_SEE_RANGE).map((o) => o.id).sort();
      const got = game.treasures.visibleTo(pa).map((o) => o.id).sort();
      assert(JSON.stringify(want) === JSON.stringify(got), `at ${fmt(pa.x)},${fmt(pa.y)}: got ${got} want ${want}`);
      if (got.length) seenAny++;
    }
    return `400 random spots, ${seenAny} saw a chest`;
  });

  check(`${tag} visibility: snapshots carry only near chests; welcome carries none`, () => {
    const c = chests(game)[1];
    const all = chests(game);
    placeAt(pa, c, 2, 1.1);
    A.msgs.length = 0;
    priv.sendSnapshots();
    const snap = lastOfType(A.msgs, 'snap');
    assert(snap, 'no snapshot');
    const want = all.filter((o) => Math.hypot(pa.x - (o.x + 0.5), pa.y - (o.y + 0.5)) <= TREASURE_SEE_RANGE).map((o) => o.id).sort();
    const got = (snap.treasures ?? []).map((t) => t.id).sort();
    assert(got.includes(c.id), `snapshot lacks ${c.id}`);
    assert(JSON.stringify(got) === JSON.stringify(want), `snapshot chests ${got} vs ${want}`);
    // Far from every chest: no treasures field at all.
    let far: Tile | null = null;
    for (let y = 10; y < world.h - 10 && !far; y += 3) {
      for (let x = 10; x < world.w - 10 && !far; x += 3) if (minTileDist(x, y, all) > TREASURE_SEE_RANGE + 2) far = { x, y };
    }
    assert(far, 'no spot far from every chest');
    pa.x = far.x + 0.5;
    pa.y = far.y + 0.5;
    A.msgs.length = 0;
    priv.sendSnapshots();
    const snap2 = lastOfType(A.msgs, 'snap');
    assert(snap2 && snap2.treasures === undefined, `far snapshot has treasures ${JSON.stringify(snap2?.treasures)}`);
    for (const cl of clients) {
      const w = cl.msgs.find((m) => m.t === 'welcome');
      if (w) assert(!JSON.stringify(w).includes('"treasures"') && !JSON.stringify(w).includes('"tier"'), 'welcome mentions treasures');
    }
  });

  // ---- Opening.
  const common = chests(game).find((c) => c.tier === 'common')!;
  const resetInv = (p: Player) => {
    p.inv = emptyInventory(INV_SIZE);
  };

  check(`${tag} open: refused beyond ${INTERACT_RANGE} tiles`, () => {
    resetInv(pa);
    placeAt(pa, common, INTERACT_RANGE + 0.2);
    A.msgs.length = 0;
    game.handleMessage(A.s, { t: 'treasureOpen', id: common.id });
    assert(!lastOfType(A.msgs, 'opening'), 'opening started');
    assert(toasts(A.msgs).some((t) => /lại gần/.test(t)), `toasts: ${toasts(A.msgs)}`);
  });

  check(`${tag} open: refused with fewer than ${TREASURE_FREE_SLOTS} free slots`, () => {
    resetInv(pa);
    for (let i = 0; i < INV_SIZE - (TREASURE_FREE_SLOTS - 1); i++) pa.inv[i] = { item: 'stone_axe', qty: 1 };
    placeAt(pa, common, 1.5);
    A.msgs.length = 0;
    game.handleMessage(A.s, { t: 'treasureOpen', id: common.id });
    assert(!lastOfType(A.msgs, 'opening'), 'opening started');
    assert(toasts(A.msgs).some((t) => /ô trống/.test(t)), `toasts: ${toasts(A.msgs)}`);
    resetInv(pa);
  });

  check(`${tag} open: one opener at a time; moving beyond ${CANCEL_RANGE} cancels, ${CANCEL_RANGE - 0.1} does not`, () => {
    resetInv(pa);
    resetInv(pb);
    placeAt(pa, common, 1.5);
    A.msgs.length = 0;
    game.handleMessage(A.s, { t: 'treasureOpen', id: common.id });
    const op = lastOfType(A.msgs, 'opening');
    assert(op && op.id === common.id && op.dur === TREASURE_OPEN_SEC, `opening ${JSON.stringify(op)}`);
    placeAt(pb, common, 1, 2);
    B.msgs.length = 0;
    game.handleMessage(B.s, { t: 'treasureOpen', id: common.id });
    assert(!lastOfType(B.msgs, 'opening'), 'second opener started');
    assert(toasts(B.msgs).some((t) => /người khác/.test(t)), `B toasts: ${toasts(B.msgs)}`);
    advance(game, 1);
    placeAt(pa, common, CANCEL_RANGE - 0.1);
    A.msgs.length = 0;
    advance(game, 0.2);
    assert(!lastOfType(A.msgs, 'opening'), 'cancelled within range');
    placeAt(pa, common, CANCEL_RANGE + 0.1);
    advance(game, 0.1);
    const c = lastOfType(A.msgs, 'opening');
    assert(c && c.dur === 0, `no cancel: ${JSON.stringify(c)}`);
    assert(toasts(A.msgs).some((t) => /quá xa/.test(t)), `toasts: ${toasts(A.msgs)}`);
    assert(chests(game).some((x) => x.id === common.id), 'chest vanished after a cancel');
    assert(countItem(pa.inv, 'coin') + pa.inv.filter(Boolean).length === 0, 'loot given after a cancel');
  });

  check(`${tag} open: monster damage and death cancel; starvation damage does not`, () => {
    placeAt(pa, common, 1.5);
    game.handleMessage(A.s, { t: 'treasureOpen', id: common.id });
    A.msgs.length = 0;
    damagePlayer(game, pa, 0.5, { fromMonster: false, fx: false });
    advance(game, 0.1);
    assert(!lastOfType(A.msgs, 'opening'), 'starvation damage cancelled');
    damagePlayer(game, pa, 0.5, { fromMonster: true, fx: false });
    const c = lastOfType(A.msgs, 'opening');
    assert(c && c.dur === 0 && toasts(A.msgs).some((t) => /tấn công/.test(t)), `damage did not cancel: ${toasts(A.msgs)}`);
    pa.hp = pa.eff.maxHp;
    game.handleMessage(A.s, { t: 'treasureOpen', id: common.id });
    A.msgs.length = 0;
    pa.dead = true;
    advance(game, 0.1);
    pa.dead = false;
    const d = lastOfType(A.msgs, 'opening');
    assert(d && d.dur === 0 && toasts(A.msgs).some((t) => /gục ngã/.test(t)), `death did not cancel: ${toasts(A.msgs)}`);
    assert(chests(game).some((x) => x.id === common.id), 'chest vanished after a cancel');
  });

  // Full open + respawn, one chest of every tier.
  for (const tier of ['common', 'rare', 'epic'] as TreasureTier[]) {
    const c = chests(game).find((x) => x.tier === tier);
    if (!c) {
      check(`${tag} open ${tier}: a chest exists`, () => assert(false, `no ${tier} chest`));
      continue;
    }
    const def = TREASURES[tier];
    const liveBefore = tierCount(game, tier);
    let openedAt = 0;
    check(`${tag} open ${tier}: completes after ${TREASURE_OPEN_SEC}s, loot in inventory, +${def.xp} XP, chest gone`, () => {
      resetInv(pa);
      pa.inv[0] = { item: 'wood', qty: 1 }; // a partial stack must not matter
      pb.x = pb.y = 1; // far away
      placeAt(pa, c, 2, 0.3);
      const invBefore = invCounts(pa);
      const xpBefore = totalXp(pa);
      A.msgs.length = 0;
      game.handleMessage(A.s, { t: 'treasureOpen', id: c.id });
      assert(lastOfType(A.msgs, 'opening')?.dur === TREASURE_OPEN_SEC, 'did not start');
      advance(game, TREASURE_OPEN_SEC - 0.1);
      assert(chests(game).some((x) => x.id === c.id), `opened before ${TREASURE_OPEN_SEC}s`);
      advance(game, 0.15);
      openedAt = game.world.simTime;
      assert(!chests(game).some((x) => x.id === c.id), 'chest still there');
      assert(!game.treasures.visibleTo(pa).some((x) => x.id === c.id), 'chest still visible');
      assert(game.treasures.occupies(c.x, c.y) === false, 'tile still occupied');
      const done = lastOfType(A.msgs, 'opening');
      assert(done && done.dur === 0, 'no final opening message');
      const after = invCounts(pa);
      const got: string[] = [];
      let any = false;
      for (const [item, qty] of after) {
        const diff = qty - (invBefore.get(item) ?? 0);
        if (diff <= 0) continue;
        any = true;
        // Survival 2026-12-18: a chest may also hold one blueprint item (BLUEPRINT_DROP).
        if (item.startsWith('bp_')) {
          assert(diff === 1, `${diff} blueprint items ${item}`);
          got.push(`1 ${item}`);
          continue;
        }
        // Tiers 2026-12-18: rare / epic chests may also roll a skill scroll and fragments (SCROLL_DROPS.treasure).
        if (item.startsWith('sk_') || item === 'skill_fragment') {
          got.push(`${diff} ${item}`);
          continue;
        }
        const entries = def.loot.filter((e) => e.item === item);
        assert(entries.length, `unexpected loot ${item}`);
        const maxQ = Math.max(...entries.map((e) => e.max)) * def.rolls;
        const minQ = Math.min(...entries.map((e) => e.min));
        assert(diff >= minQ && diff <= maxQ, `${item} ×${diff} outside ${minQ}..${maxQ}`);
        got.push(`${diff} ${item}`);
      }
      assert(any, 'no loot');
      assert(totalXp(pa) - xpBefore === def.xp, `XP +${totalXp(pa) - xpBefore}, want +${def.xp}`);
      const pend = pending(game).filter((p) => p.tier === tier);
      assert(pend.length === 1 && Math.abs(pend[0].at - (openedAt + TREASURE_RESPAWN_SEC)) < 0.2, `pending ${JSON.stringify(pend)} (now ${fmt(openedAt)})`);
      assert(tierCount(game, tier) === liveBefore - 1, `${tier} live ${tierCount(game, tier)}`);
      return got.join(', ');
    });

    check(`${tag} respawn ${tier}: nothing before ${TREASURE_RESPAWN_SEC}s, a new ${tier} chest at a new valid spot after`, () => {
      assert(openedAt > 0, 'not opened');
      const ids = new Set(chests(game).map((x) => x.id));
      jump(game, TREASURE_RESPAWN_SEC - 5);
      advance(game, T.TOP_UP_EVERY * 0.4, 0.5); // a top-up must not refill early either
      assert(tierCount(game, tier) === liveBefore - 1, `early: ${tier} live ${tierCount(game, tier)}`);
      advance(game, openedAt + TREASURE_RESPAWN_SEC + 0.1 - game.world.simTime, 0.5);
      assert(tierCount(game, tier) === liveBefore, `after: ${tier} live ${tierCount(game, tier)}, want ${liveBefore} (pending ${JSON.stringify(pending(game))})`);
      assert(!pending(game).some((p) => p.tier === tier), 'still pending');
      const fresh = chests(game).filter((x) => !ids.has(x.id));
      assert(fresh.length === 1 && fresh[0].tier === tier, `new chests ${JSON.stringify(fresh)}`);
      const n = fresh[0];
      assert(n.id !== c.id, 'same id');
      assert(n.x !== c.x || n.y !== c.y, `respawned on the same tile ${tileStr(c)}`);
      const p = chestProblem(game, n, chests(game), true);
      assert(!p, p ?? '');
      return `${tileStr(c)} → ${tileStr(n)} (${fmt(tileDist(c.x, c.y, n.x, n.y))} tiles)`;
    });
  }

  check(`${tag} treasures still complete and valid after the open / respawn cycles`, () => `${assertCounts(game)}; ${assertChestsValid(game, true)} ok`);

  // ---- A house on an upgraded fence pushes chests out; a dynamic house (sites all taken).
  check(`${tag} upgraded fence (level 10): chests under it move to new valid spots`, () => {
    const r = fenceRadius(10);
    const underOf = (h: ReturnType<typeof game.houses.all>[number]) => chests(game).filter((c) => houseDist({ x: h.x, y: h.y, level: 10 }, c.x + 0.5, c.y + 0.5) < r);
    // The house with the most chests that a level-10 fence would cover.
    const b = game.houses.all().reduce((best, h) => (underOf(h).length > underOf(best).length ? h : best));
    const under = underOf(b);
    b.level = 10;
    advance(game, T.TOP_UP_EVERY + 0.1, 0.5);
    for (const c of chests(game)) assert(houseDist(houseLike(b), c.x + 0.5, c.y + 0.5) >= r, `${c.id} still inside the fence`);
    for (const c of under) assert(!chests(game).some((x) => x.id === c.id), `${c.id} not moved`);
    assertCounts(game);
    assertChestsValid(game, false);
    b.level = 1;
    if (!under.length) info(`${tag} no chest lay within ${r} of any house: the fence push-out was not exercised`);
    return `${under.length} chests were under ${b.owner}'s fence`;
  });

  check(`${tag} extra player when every site is taken: dynamic house, nests, no chest under any fence`, () => {
    const ex = connect('extra');
    const p = ex.s.player;
    assert(p, 'extra player not in the world');
    const b = game.houses.houseOf(p.key);
    assert(b, 'no house');
    assert(insideFence(houseLike(b), p.x, p.y), 'extra player outside their fence');
    const others = game.houses.all().filter((o) => o !== b);
    const d = minTileDist(b.x, b.y, others);
    const nestsNear = game.nests.list().filter((n) => tileDist(n.x, n.y, b.x, b.y) <= NEST_NEAR_RANGE).length;
    assert(nestsNear >= NEST_NEAR_COUNT, `dynamic house has ${nestsNear} nests within ${NEST_NEAR_RANGE}`);
    const nd = minTileDist(b.x, b.y, game.nests.list());
    assert(nd >= NEST_HOME_MIN, `dynamic house only ${fmt(nd)} from a nest`);
    assert(tileDist(b.x, b.y, world.lair.x, world.lair.y) >= HOME_LAIR_MIN, 'dynamic house too close to the lair');
    const homes = [...game.sites.list(), ...game.houses.all()];
    for (const n of game.nests.list()) assert(minTileDist(n.x, n.y, homes) >= NEST_HOME_MIN, `nest ${n.id} within ${NEST_HOME_MIN} of a home`);
    advance(game, T.TOP_UP_EVERY + 0.1, 0.5);
    for (const h of game.houses.all()) {
      for (const c of chests(game)) assert(houseDist(houseLike(h), c.x + 0.5, c.y + 0.5) >= fenceRadius(h.level ?? 1), `${c.id} inside ${h.owner}'s fence`);
    }
    assertCounts(game);
    assertChestsValid(game, false);
    const note = `dynamic house at ${tileStr(b)} (${b.biome}), ${fmt(d)} from the nearest house${d < HOME_MIN_DISTANCE ? ` — RELAXED below ${HOME_MIN_DISTANCE}` : ''}, ${nestsNear} nests within ${NEST_NEAR_RANGE}`;
    if (d < HOME_MIN_DISTANCE) info(`${tag} ${note}`);
    return note;
  });

  // ---- Time only runs while the world is open; saves round-trip.
  check(`${tag} treasure timers use open-world time (simTime stands still while closed)`, () => {
    game.open = false;
    const t0 = game.world.simTime;
    const until = performance.now() + 30;
    while (performance.now() < until) {
      /* let real time pass */
    }
    priv.step();
    assert(game.world.simTime === t0, `simTime moved while closed: ${t0} → ${game.world.simTime}`);
    game.open = true;
    const until2 = performance.now() + 30;
    while (performance.now() < until2) {
      /* let real time pass */
    }
    priv.step();
    assert(game.world.simTime > t0, 'simTime did not move while open');
  });

  check(`${tag} treasure save → load round trip`, () => {
    const saved = JSON.parse(JSON.stringify(game.treasures.toSave()));
    const t2 = new TreasureSystem(game);
    t2.load(saved);
    assert(JSON.stringify(t2.toSave()) === JSON.stringify(saved), 'differs after load');
  });

  // ---- Resource nodes are gone for good once depleted (NODES_REGROW off since 2026-12-17).
  check(`${tag} resources do not regrow: a felled tree stays gone; a saved regrow list is dropped on load`, () => {
    assert(!NODES_REGROW, 'NODES_REGROW is on');
    const tree = [...world.nodes.values()].find((n) => n.kind === 'tree');
    assert(tree, 'no tree on the map');
    pa.dead = false;
    pa.inv = emptyInventory(INV_SIZE);
    pa.inv[0] = { item: 'stone_axe', qty: 1 }; // trees need an axe since 2026-12-17
    pa.sel = 0;
    pa.x = tree.x + 0.5;
    pa.y = tree.y + 1.6;
    let hits = 0;
    for (; hits < 100 && world.nodes.has(tree.id); hits++) {
      pa.lastHitAt = -1e9; // skip the real-time hit cooldown
      pa.stamina = pa.eff.maxStamina;
      game.handleMessage(A.s, { t: 'hit', id: tree.id });
    }
    assert(!world.nodes.has(tree.id) && !world.nodeObjAt(tree.x, tree.y), `tree still there after ${hits} hits`);
    assert(countItem(pa.inv, 'wood') === NODES.tree.maxHp, `got ${countItem(pa.inv, 'wood')} wood`);
    assert(!world.regrow.length, `regrow list has ${world.regrow.length} entries`);
    jump(game, NODES.tree.respawnSec * 3);
    processRegrowth(game);
    assert(!world.nodes.has(tree.id) && !world.nodeObjAt(tree.x, tree.y), 'the tree grew back');
    const save = JSON.parse(JSON.stringify(world.toSave()));
    save.regrow = [{ id: tree.id, kind: 'tree', x: tree.x, y: tree.y, at: 0 }];
    const loaded = World.fromSave(save);
    assert(!loaded.regrow.length && !loaded.nodeObjAt(tree.x, tree.y), 'a saved regrow entry survived the load');
    return `felled in ${hits} hits, still gone ${NODES.tree.respawnSec * 3}s later`;
  });

  check(`${tag} no server errors logged`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.slice(0, 3).join(' | '));
  });
  game.stop();
}

// ---------------------------------------------------------------- Part C: loot tables (pure)

function testLoot(): void {
  for (const tier of ['common', 'rare', 'epic'] as TreasureTier[]) {
    const def = TREASURES[tier];
    check(`loot ${tier}: never empty, items and amounts from the table, always fits in ${TREASURE_FREE_SLOTS} free slots`, () => {
      const rng = mulberry32(1234 + def.rolls);
      const seen = new Map<ItemId, number>();
      const N = 20000;
      for (let i = 0; i < N; i++) {
        const loot = rollLoot(def, rng);
        assert(loot.size > 0, 'empty loot');
        const inv = emptyInventory(TREASURE_FREE_SLOTS);
        for (const [item, qty] of loot) {
          const entries = def.loot.filter((e) => e.item === item);
          assert(entries.length, `item ${item} not in the table`);
          assert(qty >= Math.min(...entries.map((e) => e.min)) && qty <= Math.max(...entries.map((e) => e.max)) * def.rolls, `${item} ×${qty}`);
          assert(addItem(inv, item, qty) === 0, `loot ${JSON.stringify([...loot])} does not fit in ${TREASURE_FREE_SLOTS} slots`);
          seen.set(item, (seen.get(item) ?? 0) + 1);
        }
      }
      for (const e of def.loot) assert(seen.has(e.item), `${e.item} never dropped in ${N} rolls`);
      // Chance entries: P(at least one in `rolls` picks) = 1 - (1 - chance / n)^rolls.
      const notes: string[] = [];
      for (const e of def.loot) {
        if (e.chance === undefined) continue;
        const expect = 1 - Math.pow(1 - e.chance / def.loot.length, def.rolls);
        const got = (seen.get(e.item) ?? 0) / N;
        assert(Math.abs(got - expect) < 0.02, `${e.item}: ${fmt(got * 100)}% of chests, expected ≈ ${fmt(expect * 100)}%`);
        notes.push(`${e.item} ${fmt(got * 100)}%`);
      }
      return notes.length ? `per-chest chance: ${notes.join(', ')}` : undefined;
    });
  }
}

// ---------------------------------------------------------------- Main

const args = process.argv.slice(2).map(Number).filter((n) => Number.isInteger(n));
const SEEDS = args.length ? args : [1, 42, 1337, 2024, 987654321];
const realRandom = Math.random;
const t0 = performance.now();
out(`test-world: seeds ${SEEDS.join(', ')} (DATA_DIR ${DATA_DIR})`);
try {
  testLoot();
  for (const seed of SEEDS) {
    out(`\n---- seed ${seed}`);
    Math.random = mulberry32((seed ^ 0x2545f491) >>> 0);
    let gen: GeneratedMap;
    const tGen = performance.now();
    try {
      gen = generateMap(seed);
    } catch (err) {
      check(`[seed ${seed}] generateMap runs`, () => {
        throw err;
      });
      continue;
    }
    const g = gen;
    check(`[seed ${seed}] generateMap runs`, () => `${Math.round(performance.now() - tGen)} ms, ${g.sites.length} sites, ${g.nests.length} nests, lair ${tileStr(g.lair)}`);
    testMap(seed, gen);
    try {
      testGame(seed, gen);
    } catch (err) {
      check(`[seed ${seed}] Game part ran to the end`, () => {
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
