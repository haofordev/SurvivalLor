/**
 * Atlas world generation test (2026-12-18). No network, no ports, no Game: it runs mapgen.ts and world.ts headless.
 *
 *   npx tsx scripts/test-world.ts            (from server/; or: npm run test-world -w server)
 *   npx tsx scripts/test-world.ts 7 99       (only these seeds)
 *
 * Per seed: sizes and region grid, required location kinds, lairs (count, danger, themes, story lair), buildings
 * (walls, floors, doors), locked doors listed, bridges (broken ones block), reachability on foot from the spawn
 * (homes, lairs, NPCs, notes, chest spots; the island only by boat), home rules (spacing, lairs near, no-build,
 * region), chest pools (size, valid tiles), NPC roles, one note per lore entry, node placement (never on roads,
 * floors, bridges; ores on mountain rocky), sea border, generation time. Once: determinism and the World save
 * round trip (terrain mods, chunks). Exit code 1 if any check fails.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-world-'));
process.env.DATA_DIR = DATA_DIR;
const out = console.log.bind(console);
if (!process.env.VERBOSE) {
  console.log = () => {};
  console.warn = () => {};
}

import type { BuildingPurpose, LocationKind, MapLocation, NodeKind, TreasureTier } from '../../shared/index';

const S = await import('../../shared/index');
const { HOME_MIN_DISTANCE, LAIR_COUNT, LAIR_HOME_MIN, LAIR_HOME_RANGE, LAIR_NEAR_HOME, LORE, MAP_H, MAP_W, NODES, NODE_CHUNK, REGION_CELL, REGION_ORDER, Terrain, TREASURES, LAIR_THEMES } = S;
const mapgen = await import('../src/mapgen');
const { World } = await import('../src/world');
const { generateMap, bfsReach, tileDist, regionBiome } = mapgen;

type Gen = ReturnType<typeof generateMap>;

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++;
  else {
    failed++;
    failures.push(`${name}${detail ? `: ${detail}` : ''}`);
    out(`  FAIL ${name}${detail ? `: ${detail}` : ''}`);
  }
}
const notes: string[] = [];

const REQUIRED: [LocationKind, number][] = [
  ['city', 1], ['district', 3], ['cave', 2], ['mine', 1], ['factory', 1], ['hospital', 1], ['lab', 1], ['water_plant', 1],
  ['farm', 2], ['cabin', 3], ['radio_tower', 1], ['island', 1], ['bridge', 2], ['pass', 1], ['ruin', 1],
];
const WALKABLE_NOBOAT = (t: number) =>
  t !== Terrain.Water && t !== Terrain.BrokenBridge && t !== Terrain.Mountain && t !== Terrain.Wall && t !== Terrain.DungeonWall;

function nodeIndex(g: Gen): Uint8Array {
  const kinds = Object.keys(NODES) as NodeKind[];
  const a = new Uint8Array(g.w * g.h);
  for (const n of g.nodes) a[n.y * g.w + n.x] = kinds.indexOf(n.kind) + 1;
  return a;
}

function testSeed(seed: number): void {
  const t0 = performance.now();
  const g = generateMap(seed);
  const ms = performance.now() - t0;
  const { w, h, terrain: ter, atlas } = g;
  const tag = `seed ${seed}`;
  check(`${tag} generation < 3 s`, ms < 3000, `${ms.toFixed(0)} ms`);
  check(`${tag} size`, w === MAP_W && h === MAP_H && ter.length === w * h);
  check(`${tag} region grid`, atlas.cellsW === Math.ceil(w / REGION_CELL) && atlas.regionStr.length === atlas.cellsW * atlas.cellsH && /^[0-9]+$/.test(atlas.regionStr) && [...atlas.regionStr].every((c) => +c < REGION_ORDER.length));
  check(`${tag} tile regions`, g.tileRegions.length === w * h);
  // Sea border.
  let seaBad = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.min(x, y, w - 1 - x, h - 1 - y) < 3 && ter[y * w + x] !== Terrain.Water) seaBad++;
  check(`${tag} sea border`, seaBad === 0, `${seaBad} land tiles at the edge`);

  // Locations.
  const byKind = new Map<string, MapLocation[]>();
  for (const L of atlas.locations) byKind.set(L.kind, [...(byKind.get(L.kind) ?? []), L]);
  for (const [k, n] of REQUIRED) check(`${tag} ${k} ≥ ${n}`, (byKind.get(k)?.length ?? 0) >= n, `${byKind.get(k)?.length ?? 0}`);
  const settlements = [...(byKind.get('town') ?? []), ...(byKind.get('village') ?? [])];
  check(`${tag} towns + villages ≥ 4, 2 friendly`, settlements.length >= 4 && settlements.filter((L) => L.friendly).length >= 2, `${settlements.length}`);
  const camps = byKind.get('camp') ?? [];
  check(`${tag} camps ≥ 6, 3 friendly`, camps.length >= 6 && camps.filter((L) => L.friendly).length >= 3, `${camps.length}/${camps.filter((L) => L.friendly).length}`);
  check(`${tag} location ids unique`, new Set(atlas.locations.map((L) => L.id)).size === atlas.locations.length);
  check(`${tag} startKnown = non-hidden`, atlas.startKnown.length === atlas.locations.filter((L) => !L.hidden).length);
  for (const k of ['lab', 'island', 'cave'] as const) check(`${tag} ${k} hidden`, (byKind.get(k) ?? []).every((L) => L.hidden));
  for (const k of ['city', 'town', 'radio_tower'] as const) check(`${tag} ${k} known`, (byKind.get(k) ?? []).every((L) => !L.hidden));

  // Lairs.
  check(`${tag} lair count`, atlas.lairs.length === LAIR_COUNT, `${atlas.lairs.length}`);
  check(`${tag} lair ids unique`, new Set(atlas.lairs.map((l) => l.id)).size === atlas.lairs.length);
  check(`${tag} lair danger 1..5`, atlas.lairs.every((l) => Number.isInteger(l.danger) && l.danger >= 1 && l.danger <= 5));
  check(`${tag} lair themes / objectives`, atlas.lairs.every((l) => !!LAIR_THEMES[l.theme] && LAIR_THEMES[l.theme].objectives.includes(l.objective)));
  check(`${tag} story lair (hospital)`, atlas.lairs.filter((l) => l.story).length === 1 && atlas.lairs.some((l) => l.story && l.theme === 'hospital'));
  check(`${tag} lair entrances walkable`, atlas.lairs.every((l) => WALKABLE_NOBOAT(ter[l.y * w + l.x])));
  check(`${tag} lair danger rises away from homes`, (() => {
    const md = (l: { x: number; y: number }) => Math.min(...g.sites.map((s) => tileDist(s.x, s.y, l.x, l.y)));
    const near = atlas.lairs.filter((l) => !l.story && md(l) <= LAIR_HOME_RANGE);
    const far = atlas.lairs.filter((l) => !l.story && md(l) >= 70);
    const avg = (a: typeof near) => a.reduce((s, l) => s + l.danger, 0) / Math.max(1, a.length);
    return !far.length || avg(far) >= avg(near);
  })());

  // Buildings.
  let bldBad = 0;
  const doorSet = new Set(atlas.doors.map((d) => d.y * w + d.x));
  for (const b of atlas.buildings) {
    const doorTiles = new Set(b.doors.map((d) => d.y * w + d.x));
    for (let y = b.y - 1; y <= b.y + b.h; y++) {
      for (let x = b.x - 1; x <= b.x + b.w; x++) {
        const i = y * w + x;
        const edge = x === b.x - 1 || y === b.y - 1 || x === b.x + b.w || y === b.y + b.h;
        const t = ter[i];
        if (doorTiles.has(i)) {
          if (t !== Terrain.Floor && t !== Terrain.LockedDoor) bldBad++;
        } else if (edge ? t !== Terrain.Wall : t !== Terrain.Floor && t !== Terrain.Wall) bldBad++;
      }
    }
    if (!b.doors.length) bldBad++;
  }
  check(`${tag} buildings: walls, floors, doors`, bldBad === 0 && atlas.buildings.length > 20, `${bldBad} bad tiles, ${atlas.buildings.length} buildings`);
  const purposes = new Set(atlas.buildings.map((b) => b.purpose));
  for (const p of ['hospital', 'supermarket', 'police', 'factory', 'warehouse', 'workshop', 'apartment'] as BuildingPurpose[]) check(`${tag} building purpose ${p}`, purposes.has(p));

  // Locked doors.
  let lockedTiles = 0;
  for (let i = 0; i < ter.length; i++) if (ter[i] === Terrain.LockedDoor) lockedTiles++;
  check(`${tag} locked doors listed`, atlas.doors.length > 0 && lockedTiles === atlas.doors.length && atlas.doors.every((d) => ter[d.y * w + d.x] === Terrain.LockedDoor && d.key === 'lab_keycard'), `${lockedTiles} tiles / ${atlas.doors.length} listed`);
  check(`${tag} doors unique`, doorSet.size === atlas.doors.length);

  // Bridges.
  const broken = atlas.bridges.filter((b) => b.broken);
  check(`${tag} bridges ≥ 2, ≥ 1 broken`, atlas.bridges.length >= 2 && broken.length >= 1, `${atlas.bridges.length} (${broken.length} broken)`);
  check(`${tag} bridge decks`, atlas.bridges.every((b) => b.tiles.length > 0 && b.tiles.every((t) => ter[t.y * w + t.x] === (b.broken ? Terrain.BrokenBridge : Terrain.Bridge))));
  if (broken.length < 2) notes.push(`${tag}: only ${broken.length} broken bridge(s) of ${atlas.bridges.length}`);

  // Reachability on foot from the spawn (blocking nodes block; locked doors count as passable: a key opens them).
  const nidx = nodeIndex(g);
  const terOpen = ter.slice();
  for (const d of atlas.doors) terOpen[d.y * w + d.x] = Terrain.Floor;
  const spawnI = Math.floor(g.spawn.y) * w + Math.floor(g.spawn.x);
  const foot = bfsReach(terOpen, nidx, w, h, [spawnI], false, true);
  const boat = bfsReach(terOpen, nidx, w, h, [spawnI], true, true);
  const island = byKind.get('island')![0];
  const onIsland = (x: number, y: number) => tileDist(x, y, island.x, island.y) <= island.r + 2;
  const unreachable = (pts: { x: number; y: number }[], label: string) => {
    const bad = pts.filter((p) => !onIsland(p.x, p.y) && !foot[Math.floor(p.y) * w + Math.floor(p.x)]);
    check(`${tag} reachable on foot: ${label}`, bad.length === 0, bad.slice(0, 3).map((p) => `${Math.floor(p.x)},${Math.floor(p.y)}`).join(' '));
  };
  unreachable(g.sites, 'homes');
  unreachable(atlas.lairs, 'lairs');
  unreachable(atlas.npcs, 'NPCs');
  unreachable(atlas.notes, 'notes');
  unreachable(Object.values(atlas.chestSpots).flat(), 'chest spots');
  unreachable([g.lair], 'boss lair');
  check(`${tag} island boat-only`, !foot[island.y * w + island.x] && !!boat[island.y * w + island.x]);
  // Every broken bridge blocks: its deck is not walkable without a boat.
  check(`${tag} broken bridges block`, broken.every((b) => b.tiles.every((t) => !WALKABLE_NOBOAT(ter[t.y * w + t.x]))));

  // Homes.
  const homes = g.sites;
  check(`${tag} homes ≥ 12`, homes.length >= 12, `${homes.length}`);
  let spacing = Infinity;
  for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) spacing = Math.min(spacing, tileDist(homes[i].x, homes[i].y, homes[j].x, homes[j].y));
  check(`${tag} homes ≥ ${HOME_MIN_DISTANCE} apart`, spacing >= HOME_MIN_DISTANCE, `${spacing.toFixed(1)}`);
  const lairBad = homes.filter((s) => {
    const ds = atlas.lairs.map((l) => tileDist(s.x, s.y, l.x, l.y));
    return ds.some((d) => d < LAIR_HOME_MIN) || ds.filter((d) => d >= LAIR_HOME_MIN && d <= LAIR_HOME_RANGE).length < LAIR_NEAR_HOME;
  });
  check(`${tag} homes: ≥ ${LAIR_NEAR_HOME} lairs in ${LAIR_HOME_MIN}..${LAIR_HOME_RANGE}, none closer`, lairBad.length === 0, lairBad.map((s) => `${s.x},${s.y}`).join(' '));
  check(`${tag} homes outside no-build circles`, homes.every((s) => atlas.noBuild.every((c) => tileDist(s.x, s.y, c.x, c.y) >= c.r)));
  check(`${tag} homes not in the city / wild`, homes.every((s) => !['city', 'wild'].includes(REGION_ORDER[g.tileRegions[s.y * w + s.x]])));
  check(`${tag} home biome = region biome`, homes.every((s) => s.biome === regionBiome(REGION_ORDER[g.tileRegions[s.y * w + s.x]])));
  check(`${tag} homes on clear ground`, homes.every((s) => [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => { const i = (s.y + dy) * w + s.x + dx; return (ter[i] === Terrain.Grass || ter[i] === Terrain.Forest || ter[i] === Terrain.Rocky || ter[i] === Terrain.Sand) && !nidx[i]; }))));

  // Chest pools.
  const stats: string[] = [];
  for (const kind of Object.keys(TREASURES) as TreasureTier[]) {
    const pool = atlas.chestSpots[kind] ?? [];
    const need = TREASURES[kind].count;
    stats.push(`${kind} ${pool.length}/${need}`);
    check(`${tag} chest pool ${kind} ≥ count`, pool.length >= need, `${pool.length} < ${need}`);
    if (pool.length < need * 1.5) notes.push(`${tag}: chest pool ${kind} ${pool.length} < 1.5 × ${need}`);
    const bad = pool.filter((p) => {
      const t = ter[p.y * w + p.x];
      return !WALKABLE_NOBOAT(t) || t === Terrain.Shallow || t === Terrain.LockedDoor || t === Terrain.Bridge || nidx[p.y * w + p.x];
    });
    check(`${tag} chest pool ${kind} tiles valid`, bad.length === 0, bad.slice(0, 3).map((p) => `${p.x},${p.y}`).join(' '));
  }

  // NPCs.
  const friendly = atlas.locations.filter((L) => L.friendly);
  const npcBad = friendly.filter((L) => L.kind !== 'radio_tower' && !atlas.npcs.some((n) => n.loc === L.id && n.role === 'quest'));
  check(`${tag} every friendly settlement has a quest giver`, npcBad.length === 0, npcBad.map((L) => L.name).join(', '));
  check(`${tag} radio NPC`, atlas.npcs.some((n) => n.role === 'radio'));
  check(`${tag} NPC roles trader/medic/smith/scout/elder`, ['trader', 'medic', 'smith', 'scout', 'elder'].every((r) => atlas.npcs.some((n) => n.role === r)));
  check(`${tag} NPC ids unique`, new Set(atlas.npcs.map((n) => n.id)).size === atlas.npcs.length);

  // Notes.
  const loreKeys = Object.keys(LORE);
  check(`${tag} one note per lore entry`, atlas.notes.length === loreKeys.length && new Set(atlas.notes.map((n) => n.lore)).size === loreKeys.length, `${atlas.notes.length}/${loreKeys.length}`);

  // Nodes.
  let nodeBad = 0;
  let oreBad = 0;
  const seen = new Set<number>();
  for (const n of g.nodes) {
    const i = n.y * w + n.x;
    const t = ter[i];
    if (seen.has(i) || !(t === Terrain.Grass || t === Terrain.Sand || t === Terrain.Forest || t === Terrain.Rocky)) nodeBad++;
    seen.add(i);
    if ((n.kind === 'iron_vein' || n.kind === 'copper_vein') && (t !== Terrain.Rocky || REGION_ORDER[g.tileRegions[i]] !== 'mountain')) oreBad++;
  }
  check(`${tag} nodes on plain ground, one per tile`, nodeBad === 0, `${nodeBad}`);
  check(`${tag} ore veins on mountain rocky`, oreBad === 0 && g.nodes.some((n) => n.kind === 'iron_vein') && g.nodes.some((n) => n.kind === 'copper_vein'), `${oreBad}`);
  const bldNodes = g.nodes.filter((n) => atlas.buildings.some((b) => n.x >= b.x - 1 && n.x <= b.x + b.w && n.y >= b.y - 1 && n.y <= b.y + b.h));
  check(`${tag} no nodes in buildings`, bldNodes.length === 0, `${bldNodes.length}`);

  out(`  seed ${seed}: ${ms.toFixed(0)} ms, ${homes.length} homes, ${atlas.locations.length} locations, ${atlas.lairs.length} lairs, ${atlas.npcs.length} NPCs, ${atlas.notes.length} notes, ${atlas.bridges.length} bridges (${broken.length} broken), ${g.nodes.length} nodes; chests ${stats.join(', ')}`);
}

function testOnce(seed: number): void {
  const a = generateMap(seed);
  const b = generateMap(seed);
  const sameTer = a.terrain.length === b.terrain.length && a.terrain.every((v, i) => v === b.terrain[i]);
  const strip = (g: Gen) => JSON.stringify({ n: g.nodes, s: g.sites, l: g.atlas.lairs, p: g.atlas.npcs, c: g.atlas.chestSpots, r: g.atlas.regionStr, loc: g.atlas.locations });
  check('determinism (same seed, same map)', sameTer && strip(a) === strip(b));
  const c = generateMap(seed + 1);
  check('different seed, different map', !c.terrain.every((v, i) => v === a.terrain[i]));

  // World round trip: terrain is rebuilt from the seed, tile changes saved as terrainMods.
  const world = World.fromMap(seed, a);
  const br = a.atlas.bridges.find((x) => x.broken);
  const t = br?.tiles[0] ?? { x: a.atlas.doors[0].x, y: a.atlas.doors[0].y };
  world.setTerrain(t.x, t.y, br ? Terrain.Bridge : Terrain.Floor);
  const save = JSON.parse(JSON.stringify(world.toSave()));
  check('save has no full terrain', typeof save.terrain !== 'string' && Array.isArray(save.terrainMods) && save.terrainMods.length === 1, JSON.stringify(save.terrainMods));
  const back = World.fromSave(save, generateMap(seed));
  check('terrain mod restored', back.terrainAt(t.x, t.y) === (br ? Terrain.Bridge : Terrain.Floor));
  check('terrainString', back.terrainString.length === a.w * a.h && back.terrainString === world.terrainString);
  check('nodes restored', back.nodes.size === world.nodes.size);
  check('door key', a.atlas.doors.every((d) => world.doorKey(d.x, d.y) === 'lab_keycard'));
  const cw = Math.ceil(a.w / NODE_CHUNK);
  let inChunks = 0;
  for (let ci = 0; ci < cw * Math.ceil(a.h / NODE_CHUNK); ci++) inChunks += world.nodesInChunk(ci).length;
  check('node chunks cover every node', inChunks === world.nodes.size);
  const n0 = [...world.nodes.values()][0];
  const chunk = Math.floor(n0.y / NODE_CHUNK) * cw + Math.floor(n0.x / NODE_CHUNK);
  world.removeNode(n0);
  check('node chunks follow removal', !world.nodesInChunk(chunk).includes(n0));
}

const args = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const seeds = args.length ? args : [1, 2, 3, 12345, 987654321];
const t0 = performance.now();
for (const s of seeds) testSeed(s);
testOnce(seeds[0]);
for (const n of notes) out(`  note: ${n}`);
out(`\ntest-world: ${passed} passed, ${failed} failed (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
if (failed) {
  for (const f of failures) out(`  - ${f}`);
  process.exit(1);
}
