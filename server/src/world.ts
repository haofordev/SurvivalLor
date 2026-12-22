/**
 * World state: terrain, resource nodes, buildings, pending regrowth, time, and the atlas (2026-12-18).
 * Implements the shared CollisionWorld so shared collision helpers work on it directly.
 *
 * Atlas: the terrain and the Atlas (locations, lairs, NPCs, notes, bridges, doors, chest spots, no-build circles) are
 * generated from the seed (mapgen.ts) on every load; the save keeps only the tiles changed at runtime
 * (`terrainMods`, e.g. repaired bridges: setTerrain). Nodes are indexed by NODE_CHUNK chunks for streaming
 * (nodesInChunk; chunk index cy * ceil(w / NODE_CHUNK) + cx).
 */
import {
  BIOMES,
  BUILDINGS,
  HOME_STORAGE,
  ITEMS,
  perishable,
  NODES,
  NODE_CHUNK,
  REGION_ORDER,
  ZONE_ORDER,
  charTerrain,
  zoneAt,
  terrainChar,
  type BiomeId,
  type BuildingState,
  type BuildingType,
  type CollisionWorld,
  isCraftStation,
  stationLevel,
  stationMaxHp,
  stationPaid,
  type Cost,
  type ItemId,
  type NodeKind,
  type NodeState,
  type ProcState,
  type RegionId,
  type Slot,
  type Terrain,
} from '../../shared/index';
import type { Atlas } from './atlasTypes';
import { log, warn } from './log';
import { MAPGEN_VERSION, type GeneratedMap } from './mapgen';
import { hasKey, idNumber, isInt, isNum, parseSlot, sanitizeCost, sanitizeSlots } from './util';

export interface ResourceNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  hp: number;
}

export interface Building {
  id: string;
  type: BuildingType;
  x: number;
  y: number;
  hp: number;
  /** Crafting buildings: stationMaxHp(type, lvl). Cores: 1 (never damaged). */
  maxHp: number;
  /** Crafting building level (shared/stations.ts); 1 for everything else. */
  lvl: number;
  /** Owner display name. */
  owner: string;
  /** Owner account key (lower-case). */
  ownerKey: string;
  /** Cost actually paid when placed (after talents) and for every level; demolish refunds a share of this. */
  paid: Cost;
  /** Cores (houses) only: resource biome of the home site. */
  biome?: BiomeId;
  /** Containers: chest slots, or the core's storage (HOME_STORAGE slots). */
  slots?: (Slot | null)[];
  /** House turret: simTime of the next allowed shot (runtime only). */
  nextShot?: number;
  /** Survival structures (survival.ts ProcState): processing, farm plot, collector state. Saved. */
  proc?: ProcState;
}


export interface BuildingSave {
  id: string;
  type: BuildingType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  lvl?: number;
  owner: string;
  paid: Cost;
  biome?: BiomeId;
  slots?: (Slot | null)[];
  proc?: ProcState;
}

/** World part of world.json (players and other systems are added by persist.ts). */
export interface WorldSaveData {
  seed: number;
  w: number;
  h: number;
  /** Tiles changed at runtime, [tile index, terrain char] (terrainChar); the rest of the terrain comes from the seed. */
  terrainMods?: [number, string][];
  /** MAPGEN_VERSION the world was generated with. */
  genV?: number;
  spawn: { x: number; y: number };
  simTime: number;
  day: number;
  t: number;
  nextNodeId: number;
  nextBuildingId: number;
  nodes: { id: string; kind: NodeKind; x: number; y: number; hp: number }[];
  buildings: Partial<BuildingSave>[];
  /** Boss lair tile (v2+; recomputed from the seed when missing). */
  lair?: { x: number; y: number };
  /** Renewable nodes (NodeDef.regrowSec): the count per kind the world keeps (nodes.ts). */
  nodeTargets?: Partial<Record<NodeKind, number>>;
  /** Regrowth progress per kind (seconds accumulated toward the next node). */
  nodeRegrowAcc?: Partial<Record<NodeKind, number>>;
}

export interface AddBuildingOptions {
  id?: string;
  hp?: number;
  maxHp?: number;
  lvl?: number;
  paid?: Cost;
  biome?: BiomeId;
  slots?: (Slot | null)[];
  proc?: ProcState;
}

export class World implements CollisionWorld {
  readonly w: number;
  readonly h: number;
  readonly seed: number;
  readonly terrain: Uint8Array;
  readonly spawn: { x: number; y: number };
  /** The atlas of this world (regenerated from the seed on load; never saved). */
  readonly atlas: Atlas;
  /** Region index (REGION_ORDER) of every tile, as generated. */
  readonly tileRegions: Uint8Array;
  /** Terrain as generated (runtime changes are the difference, saved as terrainMods). */
  private readonly baseTerrain: Uint8Array;
  private terrainCache: string | null = null;
  private readonly doorKeys = new Map<number, ItemId>();
  /** Chunks per row (NODE_CHUNK). */
  readonly chunksW: number;
  readonly chunksH: number;
  private readonly chunkNodes: Set<ResourceNode>[];
  /** Boss lair tile; set by boss.ts right after loading. */
  lair: { x: number; y: number } = { x: 0, y: 0 };
  /** Seconds of open-world time ever simulated (drives respawns and node regrowth). */
  simTime = 0;
  day = 1;
  t = 0;
  readonly nodes = new Map<string, ResourceNode>();
  readonly buildings = new Map<string, Building>();
  /**
   * Zones (rework phase 5): generated node count per kind per zone (ZONE_ORDER index), so regrowth refills the zone
   * that lost them (nodes.ts); and each zone's bounding box [x0, y0, x1, y1] (inclusive) for sampling tiles in it.
   */
  readonly nodeZoneGen: Partial<Record<NodeKind, number[]>> = {};
  readonly zoneBoxes: [number, number, number, number][];
  /** Renewable node targets and regrowth progress per kind (nodes.ts). */
  nodeTargets: Partial<Record<NodeKind, number>> = {};
  nodeRegrowAcc: Partial<Record<NodeKind, number>> = {};
  private readonly nodeGrid: (ResourceNode | undefined)[];
  private readonly buildingGrid: (Building | undefined)[];
  private readonly typeIndex = new Map<BuildingType, Set<Building>>();
  private readonly coreByOwner = new Map<string, Building>();
  private readonly ownerCounts = new Map<string, number>();
  private nextNodeId = 1;
  private nextBuildingId = 1;

  private constructor(seed: number, map: GeneratedMap, spawn: { x: number; y: number }) {
    this.seed = seed;
    this.w = map.w;
    this.h = map.h;
    this.baseTerrain = map.terrain;
    this.terrain = map.terrain.slice();
    this.spawn = spawn;
    this.atlas = map.atlas;
    this.tileRegions = map.tileRegions;
    for (const d of map.atlas.doors) this.doorKeys.set(d.y * this.w + d.x, d.key);
    this.nodeGrid = new Array(this.w * this.h);
    this.buildingGrid = new Array(this.w * this.h);
    this.chunksW = Math.ceil(this.w / NODE_CHUNK);
    this.chunksH = Math.ceil(this.h / NODE_CHUNK);
    this.chunkNodes = Array.from({ length: this.chunksW * this.chunksH }, () => new Set<ResourceNode>());
    for (const n of map.nodes) {
      const per = (this.nodeZoneGen[n.kind] ??= ZONE_ORDER.map(() => 0));
      per[this.zoneIndex(n.x, n.y)]++;
    }
    this.zoneBoxes = ZONE_ORDER.map(() => [this.w, this.h, -1, -1] as [number, number, number, number]);
    for (let y = 0; y < this.h; y += 2) {
      for (let x = 0; x < this.w; x += 2) {
        const b = this.zoneBoxes[this.zoneIndex(x, y)];
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], Math.min(this.w - 1, x + 1));
        b[3] = Math.max(b[3], Math.min(this.h - 1, y + 1));
      }
    }
  }

  /** Zone of a tile as an index in ZONE_ORDER (shared zones.ts zoneAt). */
  zoneIndex(tx: number, ty: number): number {
    return ZONE_ORDER.indexOf(zoneAt(tx + 0.5, ty + 0.5, this.w, this.h));
  }

  /** A fresh world from a generated map. */
  static fromMap(seed: number, map: GeneratedMap): World {
    const world = new World(seed, map, map.spawn);
    for (const n of map.nodes) if (!world.nodeGrid[n.y * map.w + n.x]) world.addNode(n.kind, n.x, n.y);
    if (map.lair && world.inBounds(map.lair.x, map.lair.y)) world.lair = { x: map.lair.x, y: map.lair.y };
    // A new map already has the survival nodes (mapgen); renewable kinds keep today's counts as their targets.
    world.nodeTargets = world.countRenewable();
    return world;
  }

  /**
   * Rebuilds a world from saved data and the map generated from its seed (`map` = generateMap(d.seed, d.w, d.h)).
   * Throws on structurally invalid data; skips bad entries.
   */
  static fromSave(d: WorldSaveData, map: GeneratedMap): World {
    const { w, h } = d;
    if (!isInt(w) || !isInt(h) || w < 16 || h < 16 || w > 2048 || h > 2048) throw new Error('invalid map size');
    if (map.w !== w || map.h !== h) throw new Error(`map size ${map.w}x${map.h} does not match the save (${w}x${h})`);
    if (d.genV !== undefined && d.genV !== MAPGEN_VERSION) {
      warn(`world.json was generated by map generator v${d.genV}, this server has v${MAPGEN_VERSION}: places may have moved`);
    }
    const spawn = d.spawn && isNum(d.spawn.x) && isNum(d.spawn.y) ? { x: d.spawn.x, y: d.spawn.y } : map.spawn;
    const world = new World(isInt(d.seed) ? d.seed : 0, map, spawn);
    let mods = 0;
    for (const m of Array.isArray(d.terrainMods) ? d.terrainMods : []) {
      if (!Array.isArray(m) || !isInt(m[0]) || m[0] < 0 || m[0] >= w * h || typeof m[1] !== 'string' || m[1].length !== 1) continue;
      world.terrain[m[0]] = charTerrain(m[1]);
      mods++;
    }
    if (mods) log(`World: ${mods} changed terrain tiles restored`);
    world.simTime = isNum(d.simTime) && d.simTime >= 0 ? d.simTime : 0;
    world.day = isInt(d.day) && d.day >= 1 ? d.day : 1;
    world.t = isNum(d.t) && d.t >= 0 && d.t < 1 ? d.t : 0;
    world.nextNodeId = isInt(d.nextNodeId) && d.nextNodeId > 0 ? d.nextNodeId : 1;
    world.nextBuildingId = isInt(d.nextBuildingId) && d.nextBuildingId > 0 ? d.nextBuildingId : 1;
    if (d.lair && isInt(d.lair.x) && isInt(d.lair.y) && world.inBounds(d.lair.x, d.lair.y)) world.lair = { x: d.lair.x, y: d.lair.y };
    for (const [k, v] of Object.entries(d.nodeTargets ?? {})) if (hasKey(NODES, k) && NODES[k].regrowSec && isInt(v) && v >= 0) world.nodeTargets[k] = v;
    for (const [k, v] of Object.entries(d.nodeRegrowAcc ?? {})) if (hasKey(NODES, k) && isNum(v) && v >= 0) world.nodeRegrowAcc[k] = v;

    const validTile = (x: unknown, y: unknown): boolean => isInt(x) && isInt(y) && world.inBounds(x, y);
    for (const n of Array.isArray(d.nodes) ? d.nodes : []) {
      if (!n || !hasKey(NODES, n.kind) || !validTile(n.x, n.y) || world.nodeGrid[n.y * w + n.x]) continue;
      if (!world.nodeTerrainOk(n.x, n.y)) continue; // the generator moved something under it
      const hp = isNum(n.hp) ? Math.max(1, Math.min(NODES[n.kind].maxHp, n.hp)) : NODES[n.kind].maxHp;
      world.addNode(n.kind, n.x, n.y, hp, typeof n.id === 'string' ? n.id : undefined);
    }
    for (const b of Array.isArray(d.buildings) ? d.buildings : []) {
      if (!b || !hasKey(BUILDINGS, b.type) || !validTile(b.x, b.y) || world.buildingGrid[b.y! * w + b.x!]) continue;
      if (typeof b.owner !== 'string' || !b.owner) continue;
      if (b.type === 'core' && world.coreByOwner.has(b.owner.toLowerCase())) continue; // one core per player
      world.addBuilding(b.type, b.x!, b.y!, b.owner, {
        id: typeof b.id === 'string' ? b.id : undefined,
        hp: isNum(b.hp) ? b.hp : undefined,
        maxHp: isNum(b.maxHp) && b.maxHp > 0 ? b.maxHp : undefined,
        lvl: isInt(b.lvl) ? b.lvl : undefined,
        paid: sanitizeCost(b.paid) ?? undefined,
        biome: hasKey(BIOMES, b.biome) ? b.biome : undefined,
        slots: b.slots,
        proc: sanitizeProc(b.proc),
      });
    }
    return world;
  }

  toSave(): WorldSaveData {
    const terrainMods: [number, string][] = [];
    for (let i = 0; i < this.terrain.length; i++) if (this.terrain[i] !== this.baseTerrain[i]) terrainMods.push([i, terrainChar(this.terrain[i] as Terrain)]);
    return {
      seed: this.seed,
      w: this.w,
      h: this.h,
      genV: MAPGEN_VERSION,
      terrainMods,
      spawn: this.spawn,
      simTime: this.simTime,
      day: this.day,
      t: this.t,
      nextNodeId: this.nextNodeId,
      nextBuildingId: this.nextBuildingId,
      lair: this.lair,
      nodeTargets: { ...this.nodeTargets },
      nodeRegrowAcc: { ...this.nodeRegrowAcc },
      nodes: [...this.nodes.values()].map((n) => ({ id: n.id, kind: n.kind, x: n.x, y: n.y, hp: n.hp })),
      buildings: [...this.buildings.values()].map((b) => {
        const out: BuildingSave = { id: b.id, type: b.type, x: b.x, y: b.y, hp: b.hp, maxHp: b.maxHp, owner: b.owner, paid: b.paid };
        if (b.lvl > 1) out.lvl = b.lvl;
        if (b.biome) out.biome = b.biome;
        if (b.slots) out.slots = b.slots;
        if (b.proc) out.proc = b.proc;
        return out;
      }),
    };
  }

  // ---------------------------------------------------------------- CollisionWorld

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }

  terrainAt(tx: number, ty: number): Terrain {
    return this.terrain[ty * this.w + tx] as Terrain;
  }

  /** Key item of a LockedDoor tile (atlas.doors), null if none. */
  doorKey(tx: number, ty: number): ItemId | null {
    return this.doorKeys.get(ty * this.w + tx) ?? null;
  }

  /** welcome.terrain: one char per tile (terrainChar), cached until the next setTerrain. */
  get terrainString(): string {
    if (this.terrainCache === null) {
      const parts: string[] = [];
      for (let y = 0; y < this.h; y++) {
        let row = '';
        for (let x = 0; x < this.w; x++) row += terrainChar(this.terrain[y * this.w + x] as Terrain);
        parts.push(row);
      }
      this.terrainCache = parts.join('');
    }
    return this.terrainCache;
  }

  /**
   * Changes one tile at runtime (bridge repair…). Saved (terrainMods). The caller tells clients (S2C terrainPatch).
   * Returns false when out of bounds or unchanged.
   */
  setTerrain(tx: number, ty: number, t: Terrain): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const i = ty * this.w + tx;
    if (this.terrain[i] === t) return false;
    this.terrain[i] = t;
    this.terrainCache = null;
    return true;
  }

  /** Region of a tile (atlas cell grid; the map UI uses the same). */
  regionAt(tx: number, ty: number): RegionId {
    return this.atlas.regionAt(tx, ty);
  }

  /** Region of a tile at tile resolution (as generated; ecology / regrowth). */
  tileRegion(tx: number, ty: number): RegionId {
    if (!this.inBounds(tx, ty)) return 'wild';
    return REGION_ORDER[this.tileRegions[ty * this.w + tx]] ?? 'wild';
  }

  /** A node may stand on this tile's terrain at all (not water, walls, roads, floors…). */
  nodeTerrainOk(tx: number, ty: number): boolean {
    const t = this.terrainAt(tx, ty);
    return t === 0 || t === 2 || t === 3 || t === 4; // Grass, Sand, Forest, Rocky
  }

  // ---------------------------------------------------------------- Node chunks (streaming)

  /** Chunk index of a tile (cy * chunksW + cx). */
  chunkOf(tx: number, ty: number): number {
    return Math.floor(ty / NODE_CHUNK) * this.chunksW + Math.floor(tx / NODE_CHUNK);
  }

  /** Nodes of one chunk (empty for an invalid index). */
  nodesInChunk(c: number): ResourceNode[] {
    const set = this.chunkNodes[c];
    return set ? [...set] : [];
  }

  /** Chunk indices within `radius` chunks (Chebyshev) of the tile's chunk, in bounds. */
  chunksAround(tx: number, ty: number, radius: number): number[] {
    const cx = Math.floor(tx / NODE_CHUNK);
    const cy = Math.floor(ty / NODE_CHUNK);
    const out: number[] = [];
    for (let y = Math.max(0, cy - radius); y <= Math.min(this.chunksH - 1, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(this.chunksW - 1, cx + radius); x++) out.push(y * this.chunksW + x);
    }
    return out;
  }

  nodeAt(tx: number, ty: number): NodeKind | null {
    return this.nodeGrid[ty * this.w + tx]?.kind ?? null;
  }

  buildingAt(tx: number, ty: number): BuildingType | null {
    return this.buildingGrid[ty * this.w + tx]?.type ?? null;
  }

  // ---------------------------------------------------------------- Lookup (bounds-safe)

  nodeObjAt(tx: number, ty: number): ResourceNode | undefined {
    return this.inBounds(tx, ty) ? this.nodeGrid[ty * this.w + tx] : undefined;
  }

  buildingObjAt(tx: number, ty: number): Building | undefined {
    return this.inBounds(tx, ty) ? this.buildingGrid[ty * this.w + tx] : undefined;
  }

  /** Buildings whose tiles lie within a square of `radius` tiles around (x, y). */
  *buildingsNear(x: number, y: number, radius: number): Generator<Building> {
    const x0 = Math.max(0, Math.floor(x - radius));
    const x1 = Math.min(this.w - 1, Math.floor(x + radius));
    const y0 = Math.max(0, Math.floor(y - radius));
    const y1 = Math.min(this.h - 1, Math.floor(y + radius));
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const b = this.buildingGrid[ty * this.w + tx];
        if (b) yield b;
      }
    }
  }

  /** All buildings of a type (live set: do not mutate while iterating if you add/remove). */
  byType(type: BuildingType): ReadonlySet<Building> {
    let set = this.typeIndex.get(type);
    if (!set) {
      set = new Set();
      this.typeIndex.set(type, set);
    }
    return set;
  }

  coreOf(ownerKey: string): Building | undefined {
    return this.coreByOwner.get(ownerKey);
  }

  // ---------------------------------------------------------------- Mutation

  private bumpNodeId(id: string): void {
    const n = idNumber(id);
    if (Number.isFinite(n) && n >= this.nextNodeId) this.nextNodeId = n + 1;
  }

  addNode(kind: NodeKind, x: number, y: number, hp = NODES[kind].maxHp, id?: string): ResourceNode {
    let nodeId = id;
    if (!nodeId || !/^n\d+$/.test(nodeId) || this.nodes.has(nodeId)) nodeId = `n${this.nextNodeId++}`;
    else this.bumpNodeId(nodeId);
    const node: ResourceNode = { id: nodeId, kind, x, y, hp };
    this.nodes.set(nodeId, node);
    this.nodeGrid[y * this.w + x] = node;
    this.chunkNodes[this.chunkOf(x, y)]?.add(node);
    return node;
  }

  removeNode(node: ResourceNode): void {
    this.nodes.delete(node.id);
    if (this.nodeGrid[node.y * this.w + node.x] === node) this.nodeGrid[node.y * this.w + node.x] = undefined;
    this.chunkNodes[this.chunkOf(node.x, node.y)]?.delete(node);
  }

  addBuilding(type: BuildingType, x: number, y: number, owner: string, opts: AddBuildingOptions = {}): Building {
    const def = BUILDINGS[type];
    let bid = opts.id;
    if (!bid || !/^b\d+$/.test(bid) || this.buildings.has(bid)) bid = `b${this.nextBuildingId++}`;
    else {
      const n = idNumber(bid);
      if (n >= this.nextBuildingId) this.nextBuildingId = n + 1;
    }
    const isCore = type === 'core';
    const lvl = isCraftStation(type) ? stationLevel(type, opts.lvl) : 1;
    // A core is never damaged (hp = maxHp = BUILDINGS.core.maxHp), a crafting building's maximum follows its level; others keep theirs.
    const maxHp = isCore ? def.maxHp : isCraftStation(type) ? stationMaxHp(type, lvl) : opts.maxHp && opts.maxHp > 0 ? opts.maxHp : def.maxHp;
    const ownerKey = owner.toLowerCase();
    const b: Building = {
      id: bid,
      type,
      x,
      y,
      hp: isCore ? maxHp : Math.max(1, Math.min(maxHp, opts.hp ?? maxHp)),
      maxHp,
      lvl,
      owner,
      ownerKey,
      paid: opts.paid ?? (isCraftStation(type) ? (stationPaid(type, lvl) as Cost) : { ...def.cost }),
    };
    if (isCore) {
      if (opts.biome) b.biome = opts.biome;
      b.slots = sanitizeSlots(opts.slots, HOME_STORAGE);
    } else if (def.container) b.slots = sanitizeSlots(opts.slots, def.container);
    if (def.place && (def.process || def.rain || def.produce || def.farm || def.power)) b.proc = opts.proc ?? {}; // power: agent S
    this.buildings.set(bid, b);
    this.buildingGrid[y * this.w + x] = b;
    (this.byType(type) as Set<Building>).add(b);
    if (type === 'core') this.coreByOwner.set(ownerKey, b);
    this.ownerCounts.set(ownerKey, (this.ownerCounts.get(ownerKey) ?? 0) + 1);
    return b;
  }

  removeBuilding(b: Building): boolean {
    if (!this.buildings.delete(b.id)) return false;
    if (this.buildingGrid[b.y * this.w + b.x] === b) this.buildingGrid[b.y * this.w + b.x] = undefined;
    (this.byType(b.type) as Set<Building>).delete(b);
    if (this.coreByOwner.get(b.ownerKey) === b) this.coreByOwner.delete(b.ownerKey);
    this.ownerCounts.set(b.ownerKey, Math.max(0, (this.ownerCounts.get(b.ownerKey) ?? 1) - 1));
    return true;
  }

  buildingCount(ownerKey: string): number {
    return this.ownerCounts.get(ownerKey) ?? 0;
  }

  /** Node count per renewable kind (NodeDef.regrowSec). */
  countRenewable(): Partial<Record<NodeKind, number>> {
    const out: Partial<Record<NodeKind, number>> = {};
    for (const k of Object.keys(NODES) as NodeKind[]) if (NODES[k].regrowSec) out[k] = 0;
    for (const n of this.nodes.values()) if (out[n.kind] !== undefined) out[n.kind]!++;
    return out;
  }
}

/** A saved structure state, cleaned (bad stacks, numbers, crops dropped). */
export function sanitizeProc(raw: unknown): ProcState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: ProcState = {};
  const stack = (v: unknown) => {
    const s = parseSlot(v);
    if (!s) return undefined;
    const out: { item: ItemId; qty: number; fresh?: number } = { item: s.item, qty: Math.min(s.qty, ITEMS[s.item].maxStack) };
    const f = (v as { fresh?: unknown }).fresh; // freshness (agent S)
    if (perishable(s.item) && isNum(f) && f > 0) out.fresh = f;
    return out;
  };
  const inS = stack(r.in);
  if (inS) out.in = inS;
  const outS = stack(r.out);
  if (outS) out.out = outS;
  if (isNum(r.fuel) && r.fuel > 0) out.fuel = Math.min(1e6, r.fuel);
  if (isNum(r.prog) && r.prog > 0) out.prog = Math.min(1, r.prog);
  if (hasKey(ITEMS, r.crop) && ITEMS[r.crop].seed) out.crop = r.crop;
  if (isNum(r.grow) && r.grow > 0) out.grow = Math.min(1, r.grow);
  if (isNum(r.water) && r.water > 0) out.water = r.water;
  if (r.fert === true) out.fert = true;
  // Electricity (agent S): battery charge; pw / net are recomputed every second.
  if (isNum(r.chg) && r.chg > 0) out.chg = Math.min(1e6, r.chg);
  return out;
}

export function nodeState(n: ResourceNode): NodeState {
  return { id: n.id, kind: n.kind, x: n.x, y: n.y, hp: n.hp, maxHp: NODES[n.kind].maxHp };
}

/** Wire form of a building; `town` = owner's town id (cores only). */
export function buildingState(b: Building, town: string | null = null): BuildingState {
  const st: BuildingState = { id: b.id, type: b.type, x: b.x, y: b.y, hp: Math.ceil(b.hp), maxHp: Math.round(b.maxHp), owner: b.owner };
  if (b.lvl > 1) st.lvl = b.lvl;
  if (b.type === 'core') {
    st.town = town;
    if (b.biome) st.biome = b.biome;
  }
  if (b.proc) st.proc = procWire(b.proc);
  return st;
}

/** ProcState as sent to clients (progress rounded). */
export function procWire(p: ProcState): ProcState {
  const out: ProcState = { ...p };
  if (p.in) out.in = { ...p.in };
  if (p.out) out.out = { ...p.out };
  if (p.prog !== undefined) out.prog = Math.round(p.prog * 100) / 100;
  if (p.grow !== undefined) out.grow = Math.round(p.grow * 100) / 100;
  if (p.water !== undefined) out.water = Math.round(p.water);
  if (p.fuel !== undefined) out.fuel = Math.round(p.fuel * 10) / 10;
  // Agent S: freshness to whole seconds, battery charge to 5 ⚡·s (fewer re-sends while charging).
  if (p.in?.fresh !== undefined) out.in!.fresh = Math.round(p.in.fresh);
  if (p.out?.fresh !== undefined) out.out!.fresh = Math.round(p.out.fresh);
  if (p.chg !== undefined) out.chg = Math.round(p.chg / 5) * 5;
  if (p.net) out.net = [p.net[0], p.net[1], Math.round(p.net[2] / 5) * 5, p.net[3]];
  return out;
}
