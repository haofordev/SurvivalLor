/**
 * World file v7 → v8 (races and layers, 2026-12-23): a NEW map from the same seed, with the characters carried over.
 *
 * Kept as saved: every player field not named below (level, class, skills, talents, bag, gear, coins, blueprints, plans, main story, lore,
 * lifetime data, items held for them), towns, market listings, day / time, scheduled blood moon, and every house: level, hp, access,
 * storage and furniture. Fields this file does not know are kept too, so systems added to v7 later survive.
 * Changed:
 * - Houses: a new home site in the start zone, of the same biome when one is free. The core keeps its id, so its rooms
 *   (hs_<core>_<floor>) and everything in them move along untouched. Players stand at their new door.
 * - Buildings outdoors: given back in full (what was really paid, contents, loaded fuel, seeds) to the home storage, then the chests and
 *   shelves of the house, then the held items (PlayerSave.owed). An owner without a character record gets one holding only that.
 * - Radio story chain: finished steps stay finished (same step of the new map); a running step starts again.
 * Dropped, because it names places or people of the old map: explored, known places, waystones, side quests, relationships (the old file
 * has no NPC names, so nobody can be recognised; a promise ring is given back), and the state of lairs, bosses, bridges, chests, traders
 * and settlements. `found` (places ever found) stays: the story counts it.
 *
 * Works on a copy: throws without touching the input, and persist.ts then refuses to start. A later format change must not alter what
 * this step writes; it adds MIGRATIONS[8].
 */
import {
  BUILDINGS, HOME_MIN_DISTANCE, HOME_STORAGE, ITEMS, MAP_W, PROMISE_ITEM, WORLD_H, addSlot, cropOf, houseApron, parseRoom,
  type BiomeId, type BuildingDef, type Cost, type QuestDef, type Slot,
} from '../../shared/index';
import { clearHouseGround, fitHouse } from './houses';
import { log, warn } from './log';
import { MAPGEN_VERSION, generateMap, minTileDist, type GeneratedMap } from './mapgen';
import type { PlayerSave } from './players';
import { generateQuests } from './quests';
import { SiteManager } from './sites';
import { hasKey, isInt, isItemId, isNum, sanitizeSlots } from './util';
import { World, sanitizeProc, type BuildingSave } from './world';

type Raw = Record<string, unknown>;
type RawPlayer = Partial<PlayerSave> & Raw;
type RawBuilding = Partial<BuildingSave>;

/** The map made by the last migration, so that loading the result does not generate it a second time. */
let lastMap: { seed: number; map: GeneratedMap } | null = null;
export function takeMigratedMap(seed: unknown, w: unknown, h: unknown): GeneratedMap | null {
  const m = lastMap;
  lastMap = null;
  return m && m.seed === seed && m.map.w === w && m.map.h === h ? m.map : null;
}

const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const ownerOf = (b: RawBuilding): string => String(b.owner).toLowerCase();

/** World fields describing the old ground, and the systems tied to its places. */
const DROP_WORLD = ['nodes', 'nextNodeId', 'terrainMods', 'nodeTargets', 'nodeRegrowAcc', 'lair', 'spawn', 'lairs', 'boss', 'bridges', 'treasures', 'traders', 'npcs', 'quests'];

/** Furniture that takes any item: used when the home storage is full. */
const GENERAL_STORES = new Set(['chest', 'shelf', 'wardrobe']);

/** Everything a building outdoors is worth: price paid, contents, fuel, seeds. */
export function buildingRefund(b: RawBuilding): Slot[] {
  const out: Slot[] = [];
  const add = (item: unknown, qty: unknown) => {
    if (isItemId(item) && isNum(qty) && qty >= 1) out.push({ item, qty: Math.floor(qty) });
  };
  for (const [item, qty] of Object.entries((b.paid ?? {}) as Cost)) add(item, qty);
  for (const s of sanitizeSlots(b.slots, Array.isArray(b.slots) ? b.slots.length : 0)) if (s) out.push(s);
  const pr = sanitizeProc(b.proc);
  if (!pr) return out;
  if (pr.in) out.push({ ...pr.in });
  if (pr.out) out.push({ ...pr.out });
  if (pr.crop) {
    out.push({ item: pr.crop, qty: 1 });
    const crop = cropOf(pr.crop);
    if (crop && (pr.grow ?? 0) >= 1) out.push({ item: crop.out, qty: crop.max });
    if (pr.fert) out.push({ item: 'fertilizer', qty: 1 });
  }
  // Which fuel was loaded is not saved: whole pieces of the first kind the building burns.
  const def: BuildingDef | undefined = hasKey(BUILDINGS, b.type) ? BUILDINGS[b.type] : undefined;
  const fuel = def?.process?.fuel?.[0];
  const gen = def?.power?.fuel?.[0];
  if (pr.fuel && fuel) add(fuel.item, pr.fuel / fuel.units);
  else if (pr.fuel && gen) add(gen.item, pr.fuel / gen.sec);
  return out;
}

/** Puts `s` into a list of slots without a size limit, on top of stacks it may join. */
function hold(list: Slot[], s: Slot): void {
  const left = addSlot(list, s);
  for (let n = left; n > 0; n -= ITEMS[s.item].maxStack) list.push({ ...s, qty: Math.min(n, ITEMS[s.item].maxStack) });
}

interface Tally {
  house: string;
  given: number;
  stacks: number;
  held: number;
  notes: string[];
}

export function migrate7(input: Raw): Raw {
  const d = structuredClone(input);
  if (!isInt(d.seed)) throw new Error('v7 file without a seed');
  if (!d.players || typeof d.players !== 'object' || !Array.isArray(d.buildings)) throw new Error('v7 file without players or buildings');
  const seed = d.seed;
  const map = generateMap(seed, MAP_W, WORLD_H);
  const world = World.fromMap(seed, map); // scratch copy: shows where houses fit
  const sites = new SiteManager();
  sites.init(map.sites);

  const players: Record<string, RawPlayer> = {};
  for (const [k, p] of Object.entries(d.players as Raw)) if (p && typeof p === 'object') players[k.toLowerCase()] = p as RawPlayer;
  const tally = new Map<string, Tally>();
  const tallyOf = (key: string): Tally => {
    let t = tally.get(key);
    if (!t) tally.set(key, (t = { house: 'no house (gets one on entering)', given: 0, stacks: 0, held: 0, notes: [] }));
    return t;
  };

  // ---- Buildings: houses, what stands in them, and the rest
  const all = (d.buildings as RawBuilding[]).filter((b) => b && typeof b === 'object');
  const nameless = all.filter((b) => typeof b.owner !== 'string' || !b.owner);
  if (nameless.length) warn(`Migration v7: ${nameless.length} building(s) without an owner dropped: ${nameless.map((b) => `${b.type} ${b.id}`).join(', ')}`);
  const cores = new Map<string, RawBuilding>();
  const rest: RawBuilding[] = [];
  for (const b of all) {
    if (nameless.includes(b)) continue;
    if (b.type === 'core' && !cores.has(ownerOf(b))) cores.set(ownerOf(b), b);
    else rest.push(b);
  }
  const coreById = new Map([...cores.values()].map((c) => [c.id, c]));
  const furniture: RawBuilding[] = [];
  const outside: RawBuilding[] = [];
  for (const b of rest) {
    const room = typeof b.room === 'string' ? parseRoom(b.room) : null;
    (b.type !== 'core' && hasKey(BUILDINGS, b.type) && room?.kind === 'house' && coreById.has(room.core) ? furniture : outside).push(b);
  }

  const nodesGone: number[] = [];
  const placed: { x: number; y: number }[] = [];
  for (const [key, core] of cores) {
    const same = sites
      .list()
      .filter((s) => !s.owner && s.biome === core.biome && !world.buildingObjAt(s.x, s.y) && minTileDist(s.x, s.y, placed) >= HOME_MIN_DISTANCE)
      .sort((a, b) => minTileDist(b.x, b.y, placed) - minTileDist(a.x, a.y, placed))[0];
    if (same) same.owner = key;
    const before = new Map([...world.nodes].map(([id, n]) => [id, n.y * world.w + n.x]));
    const site = sites.claim(world, key, { houses: placed });
    const at = fitHouse(world, site);
    if (!at) throw new Error(`no room for the house of ${core.owner} near ${site.x},${site.y}`);
    const own = sites.siteOf(key);
    if (own) Object.assign(own, at);
    for (const id of [...site.removedNodes, ...clearHouseGround(world, at)]) nodesGone.push(before.get(id)!);
    tallyOf(key).house = `house level ${core.lvl ?? 1} ${core.x},${core.y} -> ${at.x},${at.y}`;
    core.x = at.x;
    core.y = at.y;
    core.biome = site.biome as BiomeId;
    core.slots = sanitizeSlots(core.slots, Math.max(HOME_STORAGE, Array.isArray(core.slots) ? core.slots.length : 0));
    world.addBuilding('core', at.x, at.y, String(core.owner));
    placed.push(at);
  }

  // ---- Buildings outdoors: given back
  const stores = new Map<string, (Slot | null)[][]>();
  for (const [key, core] of cores) stores.set(key, [core.slots!.slice(0, HOME_STORAGE)]);
  for (const [key, core] of cores) {
    const lists = stores.get(key)!;
    core.slots = lists[0];
    for (const f of furniture) {
      if (!f.type || !GENERAL_STORES.has(f.type) || (parseRoom(f.room!) as { core: string }).core !== core.id) continue;
      f.slots = sanitizeSlots(f.slots, BUILDINGS[f.type].container ?? 0);
      lists.push(f.slots);
    }
  }
  const owedOf = (key: string, name: string): Slot[] => {
    let p = players[key];
    if (!p) {
      warn(`Migration v7: ${name} owns buildings but has no character: a new one will hold what they are worth`);
      p = players[key] = { name } as RawPlayer;
    }
    if (!Array.isArray(p.owed)) p.owed = [];
    return p.owed as Slot[];
  };
  for (const b of outside) {
    const key = ownerOf(b);
    const t = tallyOf(key);
    t.given++;
    for (const s of buildingRefund(b)) {
      t.stacks++;
      let left = s.qty;
      for (const list of stores.get(key) ?? []) if (left > 0) left = addSlot(list, { ...s, qty: left });
      if (left <= 0) continue;
      hold(owedOf(key, String(b.owner)), { ...s, qty: left });
      t.held++;
    }
  }

  // ---- Players
  const oldStory = ((obj(d.quests).defs ?? []) as QuestDef[]).filter((q) => q?.story);
  const newStory = generateQuests(map.atlas, seed, map.w, map.h).filter((q) => q.story);
  const sameStory = oldStory.length === newStory.length && oldStory.every((q, i) => q.kind === newStory[i].kind);
  if (oldStory.length && !sameStory) warn('Migration v7: the radio story chain changed: it starts again for everybody');
  for (const [key, p] of Object.entries(players)) {
    const t = tallyOf(key);
    const at = cores.get(key);
    if (at) {
      const a = houseApron(at as { x: number; y: number });
      p.x = a.x + 0.5;
      p.y = a.y + 0.5;
    } else {
      p.x = map.spawn.x;
      p.y = map.spawn.y;
    }
    const known = Array.isArray(p.known) ? p.known.length : 0;
    const stones = Array.isArray(p.waystones) ? p.waystones.length : 0;
    if (known || stones) t.notes.push(`forgot the old map (${known} places, ${stones} waystones)`);
    p.lookSet = false; // races are new in v8: the picker opens once more, with the old look filled in (classes.ts handleLook)
    delete p.explored;
    delete p.known;
    delete p.waystones;

    const active = obj(p.quests);
    const done = new Set(Array.isArray(p.questsDone) ? p.questsDone : []);
    const quests: Record<string, number> = {};
    const questsDone: string[] = [];
    let chain = 0;
    oldStory.forEach((q, i) => {
      if (!sameStory) return;
      if (done.has(q.id)) questsDone.push(newStory[i].id);
      else if (q.id in active) quests[newStory[i].id] = 0;
      else return;
      chain++;
    });
    const story = new Set(oldStory.map((q) => q.id));
    const side = Object.keys(active).filter((id) => !story.has(id)).length;
    if (side) t.notes.push(`${side} running side quest(s) dropped`);
    if (chain) t.notes.push(`radio story: ${questsDone.length}/${newStory.length} steps done`);
    p.quests = quests;
    p.questsDone = questsDone;

    const recs = Object.values(obj(obj(p.social).npcs)) as { points?: number; romance?: string }[];
    if (recs.length) {
      t.notes.push(`${recs.length} relationship(s) dropped (${recs.reduce((n, r) => n + (isNum(r?.points) ? r.points : 0), 0)} points)`);
      if (recs.some((r) => r?.romance === 'promised')) {
        hold(owedOf(key, key), { item: PROMISE_ITEM, qty: 1 });
        t.notes.push('promise ring given back');
      }
    }
    delete p.social;
  }

  // ---- Unclaimed lair rewards end with the old lairs
  for (const l of Object.values(obj(obj(d.lairs).lairs)) as { eligible?: string[]; claimed?: string[] }[]) {
    for (const key of l?.eligible ?? []) if (!(l.claimed ?? []).includes(key)) tallyOf(key).notes.push('an unclaimed lair reward dropped');
  }

  for (const k of DROP_WORLD) delete d[k];
  d.w = map.w;
  d.h = map.h;
  d.genV = MAPGEN_VERSION;
  d.nodesGone = [...new Set(nodesGone)];
  d.sites = sites.toSave();
  d.buildings = [...cores.values(), ...furniture];
  d.players = players;

  log(`Migration v7 -> v8: new map (seed ${seed}), ${Object.keys(players).length} characters, ${cores.size} houses, ${furniture.length} pieces of furniture moved, ${outside.length} buildings outdoors given back`);
  for (const [key, t] of tally) {
    const p = players[key];
    const extra = [
      t.given ? `${t.given} building(s) outdoors given back as ${t.stacks} stack(s)${t.held ? `, ${t.held} held until the bag has room` : ''}` : '',
      ...t.notes,
    ].filter(Boolean);
    log(`Migration v7 -> v8: ${key}: level ${p?.level ?? '-'}, ${t.house}${extra.length ? `; ${extra.join('; ')}` : ''}`);
  }
  lastMap = { seed, map };
  return d;
}
