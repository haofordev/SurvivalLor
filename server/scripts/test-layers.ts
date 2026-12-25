/**
 * The layered world (mapgenLayers.ts): npm run test-layers -w server [-- seed …]
 * Surface untouched outside the places of the late pass, regions, links both ways, everything reachable, air, homes and Guardian on the
 * surface, same seed = same world.
 */
import { LAYER_REGIONS, LINK_PLANS, LORE, MAP_H, MAP_W, NODES, Terrain, WORLD_H, ZONES, gateLevelAt, layerAt, zoneAt, type NodeKind } from '../../shared/index';
import { NODE_BLOCKS, bfsReach, generateMap, groundTerrain, walkableTerrain, type GeneratedMap } from '../src/mapgen';

const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(1, 7, 20261223);
let bad = 0;
let good = 0;
const ok = (c: unknown, what: string): void => {
  if (c) good++;
  else {
    bad++;
    console.log(`  FAIL ${what}`);
  }
};
const KINDS = Object.keys(NODES) as NodeKind[];
const idx = (x: number, y: number) => y * MAP_W + x;
const nodeGrid = (m: GeneratedMap): Uint8Array => {
  const out = new Uint8Array(m.w * m.h);
  for (const n of m.nodes) out[idx(n.x, n.y)] = KINDS.indexOf(n.kind) + 1;
  return out;
};
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

for (const seed of seeds) {
  const t0 = performance.now();
  const m = generateMap(seed);
  const ms = Math.round(performance.now() - t0);
  const a = m.atlas;
  console.log(`seed ${seed}: ${ms} ms, ${a.locations.length} places, ${a.lairs.length} lairs, ${a.links.length} link ends, ${a.spots.length} spots, ${m.nodes.length} nodes`);
  ok(m.w === MAP_W && m.h === WORLD_H && m.terrain.length === MAP_W * WORLD_H, 'size');

  // Surface: only tiles near what the late pass placed may differ from the zone world alone.
  const s = generateMap(seed, MAP_W, MAP_H);
  const old = new Set(s.atlas.locations.map((l) => l.id));
  const kept = new Set(a.locations.map((l) => l.id));
  const zones: { x: number; y: number; r: number }[] = [
    ...a.locations.filter((l) => l.y < MAP_H && !old.has(l.id)).map((l) => ({ x: l.x, y: l.y, r: l.r + 5 })),
    ...s.atlas.locations.filter((l) => !kept.has(l.id)).map((l) => ({ x: l.x, y: l.y, r: l.r + 3 })),
    ...a.links.filter((l) => l.y < MAP_H).map((l) => ({ x: l.x, y: l.y, r: 5 })),
  ];
  let diff = 0;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (m.terrain[idx(x, y)] !== s.terrain[idx(x, y)] && !zones.some((z) => Math.hypot(z.x - x, z.y - y) <= z.r)) diff++;
  ok(diff === 0, `${diff} surface tiles changed outside new places`);
  ok(a.locations.filter((l) => old.has(l.id)).every((l) => { const o = s.atlas.locationById.get(l.id)!; return o.x === l.x && o.y === l.y && o.name === l.name; }), 'old places kept their ids');
  ok(s.atlas.locations.length - a.locations.filter((l) => old.has(l.id)).length <= 3, 'at most three old places given up');
  for (const [what, ids] of [['location', a.locations], ['lair', a.lairs], ['npc', a.npcs], ['note', a.notes], ['site', a.sites], ['link', a.links], ['spot', a.spots]] as const) ok(new Set(ids.map((o) => o.id)).size === ids.length, `${what} ids are unique`);
  ok(m.sites.length >= 12 && m.sites.every((h) => h.y < MAP_H && zoneAt(h.x, h.y, MAP_W, WORLD_H) === 'start'), `homes in the start zone (${m.sites.length})`);
  ok(m.lair.y < MAP_H && m.spawn.y < MAP_H, 'Guardian and spawn on the surface');
  ok(a.locations.every((l) => layerAt(l.x, l.y) !== null), 'no place between the layers');
  const cap = a.locations.filter((l) => l.kind === 'capital');
  ok(cap.length === 12, `12 capitals (${cap.length}: missing near ${cap.map((l) => l.name).join(', ')})`);

  // Links.
  ok(a.links.length === 2 * LINK_PLANS.reduce((n, p) => n + p.count, 0), `link ends (${a.links.length})`);
  const byId = new Map(a.links.map((l) => [l.id, l]));
  for (const l of a.links) {
    const o = byId.get(l.other);
    ok(o && o.other === l.id && o.kind === l.kind && o.level === l.level && layerAt(o.x, o.y) !== layerAt(l.x, l.y), `${l.id} is a pair`);
    ok(o && l.toZone === zoneAt(o.x, o.y, MAP_W, WORLD_H), `${l.id} toZone`);
    ok(walkableTerrain(m.terrain[idx(l.ax, l.ay)] as Terrain) && Math.max(Math.abs(l.ax - l.x), Math.abs(l.ay - l.y)) <= 2, `${l.id} arrival`);
  }

  // Everything can be walked to, links included. The link prop and the spots are solid, as in world.ts.
  const nodes = nodeGrid(m);
  const ter = m.terrain.slice();
  for (const o of [...a.links, ...a.spots]) ter[idx(o.x, o.y)] = Terrain.Wall;
  const walk = (level: number) => {
    const t = ter.slice();
    for (let i = 0; i < t.length; i++) if (t[i] === Terrain.ZoneGate && gateLevelAt(i % MAP_W, Math.floor(i / MAP_W), MAP_W, WORLD_H) > level) t[i] = Terrain.Mountain;
    const starts = [idx(Math.floor(m.spawn.x), Math.floor(m.spawn.y))];
    const used = new Set<string>();
    for (;;) {
      const r = bfsReach(t, nodes, MAP_W, WORLD_H, starts, level >= 85, true);
      let more = false;
      for (const l of a.links) {
        if (used.has(l.id) || l.level > level || !r[idx(l.ax, l.ay)]) continue;
        used.add(l.id);
        const o = byId.get(l.other)!;
        if (!r[idx(o.ax, o.ay)]) {
          starts.push(idx(o.ax, o.ay));
          more = true;
        }
      }
      if (!more) return r;
    }
  };
  const all = walk(100);
  const near = (x: number, y: number) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => all[idx(x + dx!, y + dy!)]);
  const miss: string[] = [];
  const need = (x: number, y: number, what: string) => near(Math.floor(x), Math.floor(y)) || miss.push(`${what} ${Math.floor(x)},${Math.floor(y)}`);
  for (const l of a.links) need(l.ax, l.ay, l.id);
  for (const o of a.spots) need(o.x, o.y + 1, `${o.kind} ${o.zone}`);
  for (const l of a.lairs) need(l.x, l.y, l.name);
  for (const n of a.npcs) need(n.x, n.y, n.name);
  for (const n of a.notes) if (!n.site) need(n.x, n.y, `note ${n.lore}`);
  for (const l of a.locations) if (['waystone', 'zone_boss', 'capital', 'village'].includes(l.kind) || l.y >= MAP_H) need(l.x, l.y + (a.spots.some((o) => o.x === l.x && o.y === l.y) ? 1 : 0), l.name);
  for (const b of a.sites) need(b.apron.x, b.apron.y, b.name);
  for (const [k, list] of Object.entries(a.chestSpots)) for (const c of list) if (!c.site) need(c.x, c.y, `chest ${k}`);
  ok(!miss.length, `${miss.length} unreachable: ${miss.slice(0, 8).join('; ')}`);
  // A level 12 player gets into the canopy, not into the ironroot caves.
  const r12 = walk(12);
  const reaches = (r: Uint8Array, z: string) => LAYER_REGIONS.filter((q) => q.zone === z).some((q) => { for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) if (r[idx(x, y)]) return true; return false; });
  ok(reaches(r12, 'canopy') && !reaches(r12, 'ironroot') && !reaches(r12, 'stonehalls'), 'level 12 opens the canopy only');

  for (const q of LAYER_REGIONS) {
    const here = <T extends { x: number; y: number }>(l: readonly T[]) => l.filter((o) => o.x >= q.x && o.x < q.x + q.w && o.y >= q.y && o.y < q.y + q.h);
    const loc = here(a.locations);
    const count = (k: string) => loc.filter((l) => l.kind === k).length;
    let open = 0;
    let got = 0;
    let vents = 0;
    for (let y = q.y; y < q.y + q.h; y++) {
      for (let x = q.x; x < q.x + q.w; x++) {
        const i = idx(x, y);
        const t = m.terrain[i] as Terrain;
        if (t === Terrain.AirVent) vents++;
        if (!walkableTerrain(t) || t === Terrain.Lava || NODE_BLOCKS[nodes[i]!]) continue;
        open++;
        if (all[i]) got++;
      }
    }
    ok(open > q.w * q.h * 0.18, `${q.zone}: ${open} walkable tiles`);
    ok(got > open * 0.985, `${q.zone}: ${open - got} of ${open} tiles cut off`);
    ok(count('waystone') === 1 && count('zone_boss') === 1, `${q.zone}: waystone ${count('waystone')}, boss ${count('zone_boss')}`);
    ok(here(a.lairs).length >= 2, `${q.zone}: ${here(a.lairs).length} lairs`);
    ok(count('ruin') >= 3, `${q.zone}: ${count('ruin')} landmarks`);
    const own = here(m.nodes).filter((n) => n.kind === ZONES[q.zone].node).length;
    ok(own >= 40, `${q.zone}: ${own} ${ZONES[q.zone].node}`);
    const boss = loc.find((l) => l.kind === 'zone_boss');
    const way = loc.find((l) => l.kind === 'waystone');
    ok(boss && way && boss.x > way.x + q.w * 0.4, `${q.zone}: boss far east of the waystone`);
    if (q.layer === 'underwater') {
      ok(vents >= 60, `${q.zone}: ${vents} air vents`);
      const d = airDist(m, q);
      ok(d.far < 50, `${q.zone}: ${d.far} tiles from air at ${d.x},${d.y}`);
    }
    if (process.env.V) console.log(`  ${q.zone}: open ${((open / (q.w * q.h)) * 100).toFixed(0)}%, lairs ${here(a.lairs).length}, marks ${count('ruin')}, villages ${count('village')}, chests ${Object.values(a.chestSpots).reduce((n, l) => n + here(l.filter((c) => !c.site)).length, 0)}, notes ${here(a.notes).length}, own nodes ${own}, vents ${vents}`);
  }
  const layerNotes = Object.keys(LORE).filter((k) => LORE[k]!.zone);
  ok(layerNotes.length === 24 && layerNotes.every((k) => { const n = a.notes.find((o) => o.lore === k); return n && zoneAt(n.x, n.y, MAP_W, WORLD_H) === LORE[k]!.zone; }), 'every layer note lies in its region');
  ok(Object.keys(LORE).every((k) => LORE[k]!.zone || a.notes.some((n) => n.lore === k)), 'surface notes are all still there');
  const seals = a.spots.filter((o) => o.kind === 'seal');
  ok(seals.length === 3 && new Set(seals.map((o) => o.fallen)).size === 3 && a.spots.filter((o) => o.kind === 'altar').length >= 5, 'seals and altars');
  ok(new Set(a.spots.filter((o) => o.kind === 'trial').map((o) => o.god)).size === 8, 'a trial ground per god');
  ok(new Set(a.spots.filter((o) => o.kind === 'shrine' && o.zone !== 'divine').map((o) => o.god)).size === 8, 'a shrine per god outside the divine realm');
  for (const o of a.spots) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!walkableTerrain(m.terrain[idx(o.x + dx, o.y + dy)] as Terrain) || nodes[idx(o.x + dx, o.y + dy)]) ok(false, `${o.id} ${o.kind} in ${o.zone} has no free ground around`);
  ok(m.nodes.every((n) => groundTerrain(m.terrain[idx(n.x, n.y)] as Terrain)), 'nodes on ground');
  if (seed === seeds[0]) {
    const again = generateMap(seed);
    ok(same(again.terrain, m.terrain) && JSON.stringify([again.nodes, again.atlas.locations, again.atlas.links, again.atlas.spots, again.atlas.npcs]) === JSON.stringify([m.nodes, a.locations, a.links, a.spots, a.npcs]), 'same seed, same world');
  }
}

/** Steps from an air vent to the walkable tile furthest from one. */
function airDist(m: GeneratedMap, q: { x: number; y: number; w: number; h: number }): { far: number; x: number; y: number } {
  const seen = new Map<number, number>();
  const list: number[] = [];
  for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) if (m.terrain[idx(x, y)] === Terrain.AirVent) (list.push(idx(x, y)), seen.set(idx(x, y), 0));
  let last = list[0] ?? 0;
  for (let k = 0; k < list.length; k++) {
    last = list[k]!;
    for (const d of [1, -1, MAP_W, -MAP_W]) {
      const j = last + d;
      if (seen.has(j) || !walkableTerrain(m.terrain[j] as Terrain)) continue;
      const x = j % MAP_W;
      if (x < q.x || x >= q.x + q.w) continue;
      seen.set(j, seen.get(last)! + 1);
      list.push(j);
    }
  }
  return { far: seen.get(last) ?? 999, x: last % MAP_W, y: Math.floor(last / MAP_W) };
}

console.log(bad ? `${bad} FAILED, ${good} passed` : `all ${good} passed`);
process.exit(bad ? 1 : 0);
