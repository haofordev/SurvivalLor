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
 *
 * Zones (rework phase 5, shared/zones.ts): the old checks apply to the start zone (the middle START_MAP square); per
 * seed also: every zone reachable at level 100 (celestial by boat), a level-1 player never leaves the start zone, each
 * ring zone reachable at its gate level and not below, gate tiles open the higher zone, every land border has
 * GATES_PER_BORDER gates, each non-start zone has waystone / outpost (with its NPCs) / zone_boss / ≥ 2 lairs / its own
 * node, coast and island docks, no lava / bog in the start zone, home sites only in the start zone.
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
const { generateMap, bfsReach, tileDist, regionBiome, HOUSE_CLEAR } = mapgen;
const { generateSiteRoom } = await import('../src/roomgen');
const { GATES_PER_BORDER, RING_ORDER, ZONES, ZONE_ORDER, gateLevelAt, tileBlocked, zoneAt } = S;
type ZoneId = (typeof ZONE_ORDER)[number];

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
  t !== Terrain.Water && t !== Terrain.BrokenBridge && t !== Terrain.Mountain && t !== Terrain.Wall && t !== Terrain.DungeonWall && t !== Terrain.Building;

const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function nodeIndex(g: Gen): Uint8Array {
  const kinds = Object.keys(NODES) as NodeKind[];
  const a = new Uint8Array(g.w * g.h);
  for (const n of g.nodes) a[n.y * g.w + n.x] = kinds.indexOf(n.kind) + 1;
  return a;
}

function testSeed(seed: number): void {
  const t0 = performance.now();
  const g = generateMap(seed, MAP_W, MAP_H);
  const ms = performance.now() - t0;
  const { w, h, terrain: ter, atlas } = g;
  const tag = `seed ${seed}`;
  check(`${tag} generation < 8 s`, ms < 8000, `${ms.toFixed(0)} ms`);
  const zoneOf = (x: number, y: number): ZoneId => zoneAt(Math.floor(x) + 0.5, Math.floor(y) + 0.5, w, h);
  const inStart = (p: { x: number; y: number }) => zoneOf(p.x, p.y) === 'start';
  check(`${tag} size`, w === MAP_W && h === MAP_H && ter.length === w * h);
  check(`${tag} region grid`, atlas.cellsW === Math.ceil(w / REGION_CELL) && atlas.regionStr.length === atlas.cellsW * atlas.cellsH && /^[0-9]+$/.test(atlas.regionStr) && [...atlas.regionStr].every((c) => +c < REGION_ORDER.length));
  check(`${tag} tile regions`, g.tileRegions.length === w * h);
  // Sea border.
  let seaBad = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.min(x, y, w - 1 - x, h - 1 - y) < 3 && ter[y * w + x] !== Terrain.Water && ter[y * w + x] !== Terrain.ZoneGate) seaBad++;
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
  check(`${tag} start lair count`, atlas.lairs.filter(inStart).length === LAIR_COUNT, `${atlas.lairs.filter(inStart).length}`);
  check(`${tag} lair ids unique`, new Set(atlas.lairs.map((l) => l.id)).size === atlas.lairs.length);
  check(`${tag} lair danger 1..5`, atlas.lairs.every((l) => Number.isInteger(l.danger) && l.danger >= 1 && l.danger <= 5));
  check(`${tag} lair themes / objectives`, atlas.lairs.every((l) => !!LAIR_THEMES[l.theme] && LAIR_THEMES[l.theme].objectives.includes(l.objective)));
  check(`${tag} story lair (hospital)`, atlas.lairs.filter((l) => l.story).length === 1 && atlas.lairs.some((l) => l.story && l.theme === 'hospital'));
  check(`${tag} lair entrances walkable`, atlas.lairs.every((l) => WALKABLE_NOBOAT(ter[l.y * w + l.x])));
  check(`${tag} lair danger rises away from homes`, (() => {
    const md = (l: { x: number; y: number }) => Math.min(...g.sites.map((s) => tileDist(s.x, s.y, l.x, l.y)));
    const near = atlas.lairs.filter((l) => inStart(l) && !l.story && md(l) <= LAIR_HOME_RANGE);
    const far = atlas.lairs.filter((l) => inStart(l) && !l.story && md(l) >= 70);
    const avg = (a: typeof near) => a.reduce((s, l) => s + l.danger, 0) / Math.max(1, a.length);
    return !far.length || avg(far) >= avg(near);
  })());

  // Open ruins.
  let bldBad = 0;
  for (const b of atlas.buildings) {
    const doorTiles = new Set(b.doors.map((d) => d.y * w + d.x));
    for (let y = b.y - 1; y <= b.y + b.h; y++) {
      for (let x = b.x - 1; x <= b.x + b.w; x++) {
        const i = y * w + x;
        const edge = x === b.x - 1 || y === b.y - 1 || x === b.x + b.w || y === b.y + b.h;
        const t = ter[i];
        if (doorTiles.has(i)) {
          if (t !== Terrain.Floor) bldBad++;
        } else if (edge ? t !== Terrain.Wall : t !== Terrain.Floor && t !== Terrain.Wall) bldBad++;
      }
    }
    if (!b.doors.length) bldBad++;
  }
  check(`${tag} ruins: walls, floors, doors`, bldBad === 0 && atlas.buildings.length >= 3, `${bldBad} bad tiles, ${atlas.buildings.length} ruins`);

  // Closed buildings (interiors.ts SiteBuilding): solid footprint, one door on the S or E side, a walkable door step.
  const owner = new Int32Array(w * h).fill(-1);
  let footBad = 0;
  let doorBad = 0;
  atlas.sites.forEach((b, k) => {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        if (ter[y * w + x] !== Terrain.Building || owner[y * w + x] >= 0) footBad++;
        owner[y * w + x] = k;
      }
    }
    const { door: d, apron: a } = b;
    const ok = b.side === 'S' ? d.y === b.y + b.h - 1 && d.x >= b.x && d.x < b.x + b.w && a.x === d.x && a.y === d.y + 1 : d.x === b.x + b.w - 1 && d.y >= b.y && d.y < b.y + b.h && a.y === d.y && a.x === d.x + 1;
    if (!ok || !WALKABLE_NOBOAT(ter[a.y * w + a.x]) || ter[a.y * w + a.x] === Terrain.Shallow) doorBad++;
  });
  let loose = 0;
  for (let i = 0; i < ter.length; i++) if (ter[i] === Terrain.Building && owner[i] < 0) loose++;
  check(`${tag} site footprints solid, disjoint, nothing loose`, footBad === 0 && loose === 0 && atlas.sites.length > 100, `${footBad} bad, ${loose} loose, ${atlas.sites.length} sites`);
  check(`${tag} site doors on the S / E side with a walkable step`, doorBad === 0, `${doorBad}`);
  check(`${tag} site ids, names, look, location`, new Set(atlas.sites.map((b) => b.id)).size === atlas.sites.length && atlas.sites.every((b) => /^bd\d+$/.test(b.id) && b.name.trim().length > 2 && b.look >= 0 && b.look <= 3 && atlas.locationById.has(b.loc) && atlas.siteById.get(b.id) === b));
  const purposes = new Set(atlas.sites.map((b) => b.purpose));
  for (const p of ['hospital', 'supermarket', 'police', 'factory', 'warehouse', 'workshop', 'apartment', 'lab', 'farmhouse', 'barn', 'cabin', 'tent'] as BuildingPurpose[]) check(`${tag} building purpose ${p}`, purposes.has(p));
  const locked = atlas.sites.filter((b) => b.locked);
  check(`${tag} the lab is the only locked building`, locked.length === 1 && locked[0].purpose === 'lab' && locked[0].locked === 'lab_keycard');
  const homesOf = (kind: string) => atlas.locations.filter((l) => l.kind === kind && l.friendly).map((l) => atlas.sites.filter((b) => b.loc === l.id).length);
  check(`${tag} buildings per settlement`, homesOf('town').every((n) => n >= 12) && homesOf('village').every((n) => n >= 8) && homesOf('camp').every((n) => n >= 2) && homesOf('outpost').every((n) => n >= 4), `${homesOf('town')} / ${homesOf('village')} / ${homesOf('camp')} / ${homesOf('outpost')}`);
  // Residents: homes and workplaces exist, in their own settlement.
  const lost = atlas.npcs.filter((n) => [n.home, n.work].some((id) => id !== undefined && atlas.siteById.get(id)?.loc !== n.loc));
  check(`${tag} NPC homes and workplaces in their settlement`, lost.length === 0, `${lost.length}`);
  const homeless = atlas.npcs.filter((n) => !n.home);
  check(`${tag} nearly every NPC has a home`, homeless.length <= 3, homeless.map((n) => `${n.name} ${n.role}`).join(', '));
  const outdoorsOf = (o: { x: number; y: number; site?: string }) => (o.site ? atlas.siteById.get(o.site)!.apron : o);

  // Bridges.
  const broken = atlas.bridges.filter((b) => b.broken);
  check(`${tag} bridges ≥ 2, ≥ 1 broken`, atlas.bridges.length >= 2 && broken.length >= 1, `${atlas.bridges.length} (${broken.length} broken)`);
  check(`${tag} bridge decks`, atlas.bridges.every((b) => b.tiles.length > 0 && b.tiles.every((t) => ter[t.y * w + t.x] === (b.broken ? Terrain.BrokenBridge : Terrain.Bridge))));
  if (broken.length < 2) notes.push(`${tag}: only ${broken.length} broken bridge(s) of ${atlas.bridges.length}`);

  // Reachability on foot from the spawn (blocking nodes block).
  const nidx = nodeIndex(g);
  const spawnI = Math.floor(g.spawn.y) * w + Math.floor(g.spawn.x);
  const foot = bfsReach(ter, nidx, w, h, [spawnI], false, true);
  const boat = bfsReach(ter, nidx, w, h, [spawnI], true, true);
  const island = byKind.get('island')![0];
  const onIsland = (x: number, y: number) => tileDist(x, y, island.x, island.y) <= island.r + 2 || zoneOf(x, y) === 'celestial';
  const unreachable = (pts: { x: number; y: number }[], label: string) => {
    const bad = pts.filter((p) => !onIsland(p.x, p.y) && !foot[Math.floor(p.y) * w + Math.floor(p.x)]);
    check(`${tag} reachable on foot: ${label}`, bad.length === 0, bad.slice(0, 3).map((p) => `${Math.floor(p.x)},${Math.floor(p.y)}`).join(' '));
  };
  unreachable(g.sites, 'homes');
  unreachable(atlas.lairs, 'lairs');
  unreachable(atlas.npcs, 'NPCs');
  unreachable(atlas.sites.map((b) => b.apron), 'doors of buildings');
  unreachable(atlas.notes.map(outdoorsOf), 'notes');
  unreachable(Object.values(atlas.chestSpots).flat().map(outdoorsOf), 'chest spots');
  unreachable([g.lair], 'boss lair');
  const landing = atlas.sites.find((b) => b.loc === island.id)?.apron ?? island;
  check(`${tag} island boat-only`, !foot[landing.y * w + landing.x] && !!boat[landing.y * w + landing.x]);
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
  check(`${tag} homes on clear ground`, homes.every((s) => span(HOUSE_CLEAR.dy0, HOUSE_CLEAR.dy1).every((dy) => span(HOUSE_CLEAR.dx0, HOUSE_CLEAR.dx1).every((dx) => { const i = (s.y + dy) * w + s.x + dx; return (ter[i] === Terrain.Grass || ter[i] === Terrain.Forest || ter[i] === Terrain.Rocky || ter[i] === Terrain.Sand) && !nidx[i]; }))));

  // Chest pools.
  const stats: string[] = [];
  for (const kind of Object.keys(TREASURES) as TreasureTier[]) {
    const pool = atlas.chestSpots[kind] ?? [];
    const need = TREASURES[kind].count;
    stats.push(`${kind} ${pool.length}/${need}`);
    check(`${tag} chest pool ${kind} ≥ count`, pool.length >= need, `${pool.length} < ${need}`);
    if (pool.length < need * 1.5) notes.push(`${tag}: chest pool ${kind} ${pool.length} < 1.5 × ${need}`);
    const bad = pool.filter((p) => {
      if (p.site) return !generateSiteRoom(atlas.siteById.get(p.site)!, seed).chests.some((c) => c.x === p.x && c.y === p.y);
      const t = ter[p.y * w + p.x];
      return !WALKABLE_NOBOAT(t) || t === Terrain.Shallow || t === Terrain.Bridge || nidx[p.y * w + p.x];
    });
    check(`${tag} chest pool ${kind} tiles valid`, bad.length === 0, bad.slice(0, 3).map((p) => `${p.x},${p.y}`).join(' '));
  }

  // NPCs.
  const friendly = atlas.locations.filter((L) => L.friendly);
  const npcBad = friendly.filter((L) => L.kind !== 'radio_tower' && L.kind !== 'dock' && !atlas.npcs.some((n) => n.loc === L.id && n.role === 'quest'));
  check(`${tag} every friendly settlement has a quest giver`, npcBad.length === 0, npcBad.map((L) => L.name).join(', '));
  check(`${tag} radio NPC`, atlas.npcs.some((n) => n.role === 'radio'));
  check(`${tag} NPC roles trader/medic/smith/scout/elder`, ['trader', 'medic', 'smith', 'scout', 'elder'].every((r) => atlas.npcs.some((n) => n.role === r)));
  check(`${tag} NPC ids unique`, new Set(atlas.npcs.map((n) => n.id)).size === atlas.npcs.length);

  // Notes.
  const loreKeys = Object.keys(LORE).filter((k) => !LORE[k].zone); // layer notes: test-layers.ts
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
    const z = zoneOf(n.x, n.y);
    if ((n.kind === 'iron_vein' || n.kind === 'copper_vein') && (t !== Terrain.Rocky || (z === 'start' ? REGION_ORDER[g.tileRegions[i]] !== 'mountain' : z !== 'stonefall'))) oreBad++;
  }
  check(`${tag} nodes on plain ground, one per tile`, nodeBad === 0, `${nodeBad}`);
  check(`${tag} ore veins on mountain rocky`, oreBad === 0 && g.nodes.some((n) => n.kind === 'iron_vein') && g.nodes.some((n) => n.kind === 'copper_vein'), `${oreBad}`);
  // Ruins keep a free ring; bushes may grow against the walls of a closed building, not on its door step.
  const bldNodes = g.nodes.filter((n) => atlas.buildings.some((b) => n.x >= b.x - 1 && n.x <= b.x + b.w && n.y >= b.y - 1 && n.y <= b.y + b.h) || atlas.sites.some((b) => (n.x >= b.x && n.x < b.x + b.w && n.y >= b.y && n.y < b.y + b.h) || (n.x === b.apron.x && n.y === b.apron.y)));
  check(`${tag} no nodes in buildings`, bldNodes.length === 0, `${bldNodes.length}`);

  testZones(g, tag, nidx);

  out(`  seed ${seed}: ${ms.toFixed(0)} ms, ${homes.length} homes, ${atlas.locations.length} locations, ${atlas.lairs.length} lairs, ${atlas.npcs.length} NPCs, ${atlas.notes.length} notes, ${atlas.bridges.length} bridges (${broken.length} broken), ${g.nodes.length} nodes; chests ${stats.join(', ')}`);
}

/** Zone checks (shared/zones.ts). */
function testZones(g: Gen, tag: string, nidx: Uint8Array): void {
  const { w, h, terrain: ter, atlas } = g;
  const zi = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) zi[y * w + x] = ZONE_ORDER.indexOf(zoneAt(x + 0.5, y + 0.5, w, h));
  const Z = (x: number, y: number): ZoneId => ZONE_ORDER[zi[Math.floor(y) * w + Math.floor(x)]];
  const cw = { w, h, terrainAt: (x: number, y: number) => ter[y * w + x] as never, nodeAt: () => null, buildingAt: () => null };
  const spawnI = Math.floor(g.spawn.y) * w + Math.floor(g.spawn.x);
  /** BFS with the shared collision rules (terrain only) for a mover of `level`, with or without a boat. */
  const reach = (level: number, boat: boolean): Uint8Array => {
    const seen = new Uint8Array(w * h);
    const q = new Int32Array(w * h);
    let qh = 0;
    let qt = 0;
    seen[spawnI] = 1;
    q[qt++] = spawnI;
    const mover = { level, boat };
    while (qh < qt) {
      const i = q[qh++];
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen[j] || tileBlocked(cw, nx, ny, false, mover)) continue;
        seen[j] = 1;
        q[qt++] = j;
      }
    }
    return seen;
  };
  const r100 = reach(100, false);
  const r100b = reach(100, true);
  const r1 = reach(1, false);
  const r1b = reach(1, true);
  const at = (r: Uint8Array, p: { x: number; y: number }) => !!r[Math.floor(p.y) * w + Math.floor(p.x)];
  const locs = (kind: string, z: ZoneId) => atlas.locations.filter((l) => l.kind === kind && Z(l.x, l.y) === z);

  // Level 1 (even with a boat) never leaves the start zone.
  let leak = 0;
  for (let i = 0; i < w * h; i++) if ((r1[i] || r1b[i]) && zi[i] !== 0) leak++;
  check(`${tag} level 1 stays in the start zone`, leak === 0, `${leak} tiles outside`);

  // Start zone: no lava / bog; homes only here.
  let hazard = 0;
  for (let i = 0; i < w * h; i++) if (zi[i] === 0 && (ter[i] === Terrain.Lava || ter[i] === Terrain.Bog)) hazard++;
  check(`${tag} no lava / bog in the start zone`, hazard === 0, `${hazard}`);
  check(`${tag} home sites only in the start zone`, g.sites.every((s) => Z(s.x, s.y) === 'start'));

  // Gate tiles: on the side of the zone they open (its gate >= every neighbour zone's gate).
  let gateBad = 0;
  let gateTiles = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (ter[i] !== Terrain.ZoneGate) continue;
      gateTiles++;
      const lvl = gateLevelAt(x, y, w, h);
      if (lvl !== ZONES[Z(x, y)].gate || lvl <= 0) gateBad++;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (ZONES[Z(x + dx, y + dy)].gate > lvl) gateBad++;
    }
  }
  check(`${tag} gate tiles open the higher zone`, gateBad === 0 && gateTiles > 0, `${gateBad} bad of ${gateTiles}`);

  // Every land border has GATES_PER_BORDER gate locations.
  const pairs = new Map<string, number>();
  for (const l of atlas.locations.filter((l) => l.kind === 'zone_gate')) {
    const zs = new Set<ZoneId>();
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) zs.add(Z(l.x + dx, l.y + dy));
    zs.delete('celestial');
    const key = [...zs].sort().join('|');
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }
  const borders: string[] = [];
  RING_ORDER.forEach((z, k) => {
    borders.push(['start', z].sort().join('|'));
    borders.push([z, RING_ORDER[(k + 1) % RING_ORDER.length]].sort().join('|'));
  });
  const thin = borders.filter((b) => (pairs.get(b) ?? 0) < GATES_PER_BORDER);
  check(`${tag} every land border has ≥ ${GATES_PER_BORDER} gates`, thin.length === 0, thin.map((b) => `${b} ${pairs.get(b) ?? 0}`).join(', '));

  // Per zone content, reachability at level 100 and at the gate level.
  const startWs = locs('waystone', 'start');
  check(`${tag} start waystone`, startWs.length === 1 && at(r1, startWs[0]));
  for (const z of [...RING_ORDER, 'celestial'] as ZoneId[]) {
    const ws = locs('waystone', z);
    const op = locs('outpost', z);
    const bs = locs('zone_boss', z);
    const lairs = atlas.lairs.filter((l) => Z(l.x, l.y) === z);
    const r = z === 'celestial' ? r100b : r100;
    check(`${tag} ${z}: waystone, outpost, boss arena`, ws.length === 1 && op.length === 1 && bs.length === 1, `${ws.length}/${op.length}/${bs.length}`);
    check(`${tag} ${z}: ≥ 2 lairs, danger 1..5`, lairs.length >= 2 && lairs.every((l) => l.danger >= 1 && l.danger <= 5), `${lairs.length}`);
    const must = [...ws, ...op, ...bs, ...lairs];
    const miss = must.filter((p) => !at(r, p));
    check(`${tag} ${z}: reachable at level 100${z === 'celestial' ? ' by boat' : ''}`, miss.length === 0, miss.map((p) => `${p.x},${p.y}`).join(' '));
    if (op[0]) {
      const roles = atlas.npcs.filter((n) => n.loc === op[0].id).map((n) => n.role);
      check(`${tag} ${z}: outpost NPCs`, op[0].friendly === true && ['quest', 'trader', 'medic', 'smith', 'guard'].every((r) => roles.includes(r as never)), roles.join(','));
      check(`${tag} ${z}: outpost NPCs reachable`, atlas.npcs.filter((n) => n.loc === op[0].id).every((n) => at(r, n)));
    }
    if (z !== 'celestial' && op[0]) {
      const gate = ZONES[z].gate;
      check(`${tag} ${z}: outpost reachable at level ${gate}, not at ${gate - 1}`, at(reach(gate, false), op[0]) && !at(reach(gate - 1, false), op[0]));
    }
    if (z === 'celestial' && op[0]) check(`${tag} celestial: no landing below level 85`, !at(reach(84, true), op[0]));
    const node = ZONES[z].node;
    if (node && NODES[node]) {
      const n = g.nodes.filter((nd) => nd.kind === node);
      check(`${tag} ${z}: its node ${node}`, n.length >= 30 && n.every((nd) => Z(nd.x, nd.y) === z), `${n.length}`);
    } else if (node) notes.push(`${tag}: NODES has no ${node} yet (agent S), zone node not placed`);
    const chests = Object.values(atlas.chestSpots).flat().map((c) => (c.site ? atlas.siteById.get(c.site)!.apron : c)).filter((c) => Z(c.x, c.y) === z);
    check(`${tag} ${z}: chests`, chests.length >= 8 && chests.every((c) => at(r, c) && !nidx[c.y * w + c.x]), `${chests.length}`);
  }
  // Docks: ≥ 2 on the coast, one per island, a boat from a coast dock reaches every island dock.
  const coastDocks = locs('dock', 'coast');
  const isleDocks = locs('dock', 'celestial');
  const noCaptain = atlas.locations.filter((l) => l.kind === 'dock' && !(l.friendly && atlas.npcs.some((n) => n.loc === l.id && n.role === 'captain')));
  check(`${tag} a captain at every dock`, noCaptain.length === 0, noCaptain.map((l) => l.name).join(', '));
  check(`${tag} coast docks ≥ 2 (reachable on foot)`, coastDocks.length >= 2 && coastDocks.every((d) => at(r100, d)), `${coastDocks.length}`);
  check(`${tag} island docks ≥ 3, reachable by boat`, isleDocks.length >= 3 && isleDocks.every((d) => at(r100b, d) && ter[d.y * w + d.x] === Terrain.ZoneGate), `${isleDocks.length}`);
  // Every ring zone's main area is reached at level 100 (≥ 60% of its walkable tiles).
  for (const z of RING_ORDER) {
    const k = ZONE_ORDER.indexOf(z);
    let walk = 0;
    let got = 0;
    for (let i = 0; i < w * h; i++) {
      if (zi[i] !== k) continue;
      const t = ter[i];
      if (t === Terrain.Mountain || t === Terrain.Water || t === Terrain.Wall || t === Terrain.Building) continue;
      walk++;
      if (r100[i]) got++;
    }
    check(`${tag} ${z}: most of the zone reachable`, got >= walk * 0.6, `${got}/${walk}`);
  }
}

function testOnce(seed: number): void {
  const a = generateMap(seed, MAP_W, MAP_H);
  const b = generateMap(seed, MAP_W, MAP_H);
  const sameTer = a.terrain.length === b.terrain.length && a.terrain.every((v, i) => v === b.terrain[i]);
  const strip = (g: Gen) => JSON.stringify({ n: g.nodes, s: g.sites, l: g.atlas.lairs, p: g.atlas.npcs, c: g.atlas.chestSpots, r: g.atlas.regionStr, loc: g.atlas.locations, b: g.atlas.sites, nt: g.atlas.notes });
  check('determinism (same seed, same map)', sameTer && strip(a) === strip(b));
  const c = generateMap(seed + 1, MAP_W, MAP_H);
  check('different seed, different map', !c.terrain.every((v, i) => v === a.terrain[i]));

  // World round trip: terrain is rebuilt from the seed, tile changes saved as terrainMods.
  const world = World.fromMap(seed, a);
  const br = a.atlas.bridges.find((x) => x.broken);
  const t = br?.tiles[0] ?? a.atlas.sites[0].apron;
  world.setTerrain(t.x, t.y, br ? Terrain.Bridge : Terrain.Floor);
  const save = JSON.parse(JSON.stringify(world.toSave()));
  check('save has no full terrain', typeof save.terrain !== 'string' && Array.isArray(save.terrainMods) && save.terrainMods.length === 1, JSON.stringify(save.terrainMods));
  const back = World.fromSave(save, generateMap(seed, MAP_W, MAP_H));
  check('terrain mod restored', back.terrainAt(t.x, t.y) === (br ? Terrain.Bridge : Terrain.Floor));
  check('terrainString', back.terrainString.length === a.w * a.h && back.terrainString === world.terrainString);
  check('nodes restored', back.nodes.size === world.nodes.size);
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
