/**
 * World state: terrain, resource nodes, buildings, pending regrowth, time.
 * Implements the shared CollisionWorld so shared collision helpers work on it directly.
 */
import {
  BIOMES,
  BUILDINGS,
  ITEMS,
  MAX_CORE_LEVEL,
  NODES,
  NODES_REGROW,
  coreLevelDef,
  houseMaxArmor,
  maxReinforce,
  type BiomeId,
  type BuildingState,
  type BuildingType,
  type CollisionWorld,
  type Cost,
  type NodeKind,
  type NodeState,
  type ProcState,
  type Slot,
  type Terrain,
} from '../../shared/index';
import type { GeneratedMap } from './mapgen';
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
  /** Per building: talents (architect) and core levels change it. */
  maxHp: number;
  /** Owner display name. */
  owner: string;
  /** Owner account key (lower-case). */
  ownerKey: string;
  /** Cost actually paid when placed (after talents); demolish refunds a share of this. */
  paid: Cost;
  /** Cores (houses) only: 1..MAX_CORE_LEVEL. */
  level?: number;
  /** Cores (houses) only: reinforcements made (each +REINFORCE_ARMOR max armor). */
  reinforce?: number;
  /** Cores (houses) only: resource biome of the home site. */
  biome?: BiomeId;
  /** Containers: chest slots, or house storage (CORE_LEVELS[level].storage slots). */
  slots?: (Slot | null)[];
  /** House turret: simTime of the next allowed shot (runtime only). */
  nextShot?: number;
  /** Survival structures (survival.ts ProcState): processing, farm plot, collector state. Saved. */
  proc?: ProcState;
}

export interface PendingRegrow {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  /** simTime at which the node comes back. */
  at: number;
}

export interface BuildingSave {
  id: string;
  type: BuildingType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  owner: string;
  paid: Cost;
  level?: number;
  reinforce?: number;
  biome?: BiomeId;
  slots?: (Slot | null)[];
  proc?: ProcState;
}

/** World part of world.json (players and other systems are added by persist.ts). */
export interface WorldSaveData {
  seed: number;
  w: number;
  h: number;
  /** w*h digits, row-major, Terrain values. */
  terrain: string;
  spawn: { x: number; y: number };
  simTime: number;
  day: number;
  t: number;
  nextNodeId: number;
  nextBuildingId: number;
  nodes: { id: string; kind: NodeKind; x: number; y: number; hp: number }[];
  regrow: PendingRegrow[];
  /** v1 saves lack maxHp / paid (filled with defaults on load). */
  buildings: Partial<BuildingSave>[];
  /** Boss lair tile (v2+; recomputed from the seed when missing). */
  lair?: { x: number; y: number };
  /**
   * Survival 2026-12-18: 1 = the survival nodes (herb, mushroom, clay, sand) exist (generated, or backfilled once into an
   * older world by nodes.ts). Missing = not yet.
   */
  survivalV?: number;
  /** Renewable nodes (NodeDef.regrowSec): the count per kind the world keeps (nodes.ts). */
  nodeTargets?: Partial<Record<NodeKind, number>>;
  /** Regrowth progress per kind (seconds accumulated toward the next node). */
  nodeRegrowAcc?: Partial<Record<NodeKind, number>>;
}

export interface AddBuildingOptions {
  id?: string;
  hp?: number;
  maxHp?: number;
  paid?: Cost;
  level?: number;
  reinforce?: number;
  biome?: BiomeId;
  slots?: (Slot | null)[];
  proc?: ProcState;
}

/** Storage slot count of a house at `level`. */
export function houseStorage(level: number): number {
  return coreLevelDef(level).storage;
}

export class World implements CollisionWorld {
  readonly w: number;
  readonly h: number;
  readonly seed: number;
  readonly terrain: Uint8Array;
  readonly terrainString: string;
  readonly spawn: { x: number; y: number };
  /** Boss lair tile; set by boss.ts right after loading. */
  lair: { x: number; y: number } = { x: 0, y: 0 };
  /** Seconds of open-world time ever simulated (drives respawns, and regrowth when NODES_REGROW). */
  simTime = 0;
  day = 1;
  t = 0;
  readonly nodes = new Map<string, ResourceNode>();
  readonly buildings = new Map<string, Building>();
  regrow: PendingRegrow[] = [];
  /** Survival nodes present (see WorldSaveData.survivalV). */
  survivalV = 0;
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

  private constructor(seed: number, w: number, h: number, terrain: Uint8Array, spawn: { x: number; y: number }) {
    this.seed = seed;
    this.w = w;
    this.h = h;
    this.terrain = terrain;
    this.spawn = spawn;
    let s = '';
    for (let i = 0; i < terrain.length; i++) s += String.fromCharCode(48 + terrain[i]);
    this.terrainString = s;
    this.nodeGrid = new Array(w * h);
    this.buildingGrid = new Array(w * h);
  }

  /** A fresh world from a generated map (terrain is final: it cannot change after a client got `welcome`). */
  static fromMap(seed: number, map: GeneratedMap): World {
    const world = new World(seed, map.w, map.h, map.terrain, map.spawn);
    for (const n of map.nodes) if (!world.nodeGrid[n.y * map.w + n.x]) world.addNode(n.kind, n.x, n.y);
    if (map.lair && world.inBounds(map.lair.x, map.lair.y)) world.lair = { x: map.lair.x, y: map.lair.y };
    // A new map already has the survival nodes (mapgen); renewable kinds keep today's counts as their targets.
    world.survivalV = 1;
    world.nodeTargets = world.countRenewable();
    return world;
  }

  /** Rebuilds a world from saved data (v3). Throws on structurally invalid data; skips bad entries. */
  static fromSave(d: WorldSaveData): World {
    const { w, h } = d;
    if (!isInt(w) || !isInt(h) || w < 16 || h < 16 || w > 2048 || h > 2048) throw new Error('invalid map size');
    if (typeof d.terrain !== 'string' || d.terrain.length !== w * h || !/^[0-4]*$/.test(d.terrain)) {
      throw new Error('invalid terrain');
    }
    const terrain = new Uint8Array(w * h);
    for (let i = 0; i < terrain.length; i++) terrain[i] = d.terrain.charCodeAt(i) - 48;
    const spawn =
      d.spawn && isNum(d.spawn.x) && isNum(d.spawn.y) ? { x: d.spawn.x, y: d.spawn.y } : { x: Math.floor(w / 2) + 0.5, y: Math.floor(h / 2) + 0.5 };
    const world = new World(isInt(d.seed) ? d.seed : 0, w, h, terrain, spawn);
    world.simTime = isNum(d.simTime) && d.simTime >= 0 ? d.simTime : 0;
    world.day = isInt(d.day) && d.day >= 1 ? d.day : 1;
    world.t = isNum(d.t) && d.t >= 0 && d.t < 1 ? d.t : 0;
    world.nextNodeId = isInt(d.nextNodeId) && d.nextNodeId > 0 ? d.nextNodeId : 1;
    world.nextBuildingId = isInt(d.nextBuildingId) && d.nextBuildingId > 0 ? d.nextBuildingId : 1;
    if (d.lair && isInt(d.lair.x) && isInt(d.lair.y) && world.inBounds(d.lair.x, d.lair.y)) world.lair = { x: d.lair.x, y: d.lair.y };
    world.survivalV = isInt(d.survivalV) ? d.survivalV : 0;
    for (const [k, v] of Object.entries(d.nodeTargets ?? {})) if (hasKey(NODES, k) && NODES[k].regrowSec && isInt(v) && v >= 0) world.nodeTargets[k] = v;
    for (const [k, v] of Object.entries(d.nodeRegrowAcc ?? {})) if (hasKey(NODES, k) && isNum(v) && v >= 0) world.nodeRegrowAcc[k] = v;

    const validTile = (x: unknown, y: unknown): boolean => isInt(x) && isInt(y) && world.inBounds(x, y);
    for (const n of Array.isArray(d.nodes) ? d.nodes : []) {
      if (!n || !hasKey(NODES, n.kind) || !validTile(n.x, n.y) || world.nodeGrid[n.y * w + n.x]) continue;
      const hp = isNum(n.hp) ? Math.max(1, Math.min(NODES[n.kind].maxHp, n.hp)) : NODES[n.kind].maxHp;
      world.addNode(n.kind, n.x, n.y, hp, typeof n.id === 'string' ? n.id : undefined);
    }
    for (const r of Array.isArray(d.regrow) ? d.regrow : []) {
      if (!r || !hasKey(NODES, r.kind) || !validTile(r.x, r.y) || typeof r.id !== 'string') continue;
      world.bumpNodeId(r.id);
      // Without regrowth, nodes still waiting from an older save are dropped: they never come back.
      if (NODES_REGROW) world.regrow.push({ id: r.id, kind: r.kind, x: r.x, y: r.y, at: isNum(r.at) ? r.at : world.simTime });
    }
    for (const b of Array.isArray(d.buildings) ? d.buildings : []) {
      if (!b || !hasKey(BUILDINGS, b.type) || !validTile(b.x, b.y) || world.buildingGrid[b.y! * w + b.x!]) continue;
      if (typeof b.owner !== 'string' || !b.owner) continue;
      if (b.type === 'core' && world.coreByOwner.has(b.owner.toLowerCase())) continue; // one core per player
      world.addBuilding(b.type, b.x!, b.y!, b.owner, {
        id: typeof b.id === 'string' ? b.id : undefined,
        hp: isNum(b.hp) ? b.hp : undefined,
        maxHp: isNum(b.maxHp) && b.maxHp > 0 ? b.maxHp : undefined,
        paid: sanitizeCost(b.paid) ?? undefined,
        level: isInt(b.level) ? b.level : undefined,
        reinforce: isInt(b.reinforce) ? b.reinforce : undefined,
        biome: hasKey(BIOMES, b.biome) ? b.biome : undefined,
        slots: b.slots,
        proc: sanitizeProc(b.proc),
      });
    }
    return world;
  }

  toSave(): WorldSaveData {
    return {
      seed: this.seed,
      w: this.w,
      h: this.h,
      terrain: this.terrainString,
      spawn: this.spawn,
      simTime: this.simTime,
      day: this.day,
      t: this.t,
      nextNodeId: this.nextNodeId,
      nextBuildingId: this.nextBuildingId,
      lair: this.lair,
      survivalV: this.survivalV,
      nodeTargets: { ...this.nodeTargets },
      nodeRegrowAcc: { ...this.nodeRegrowAcc },
      nodes: [...this.nodes.values()].map((n) => ({ id: n.id, kind: n.kind, x: n.x, y: n.y, hp: n.hp })),
      regrow: this.regrow.map((r) => ({ ...r })),
      buildings: [...this.buildings.values()].map((b) => {
        const out: BuildingSave = { id: b.id, type: b.type, x: b.x, y: b.y, hp: b.hp, maxHp: b.maxHp, owner: b.owner, paid: b.paid };
        if (b.level !== undefined) out.level = b.level;
        if (b.reinforce !== undefined) out.reinforce = b.reinforce;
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
    return node;
  }

  removeNode(node: ResourceNode): void {
    this.nodes.delete(node.id);
    if (this.nodeGrid[node.y * this.w + node.x] === node) this.nodeGrid[node.y * this.w + node.x] = undefined;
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
    const level = isCore ? Math.max(1, Math.min(MAX_CORE_LEVEL, opts.level ?? 1)) : undefined;
    const reinforce = isCore ? Math.max(0, Math.min(maxReinforce(level!), opts.reinforce ?? 0)) : undefined;
    // A house's max armor always follows its level and reinforcements; other buildings keep theirs.
    const maxHp = isCore ? houseMaxArmor(level!, reinforce) : opts.maxHp && opts.maxHp > 0 ? opts.maxHp : def.maxHp;
    const ownerKey = owner.toLowerCase();
    const b: Building = {
      id: bid,
      type,
      x,
      y,
      // A house can sit at 0 armor (fence broken); other buildings exist only while hp > 0.
      hp: Math.max(isCore ? 0 : 1, Math.min(maxHp, opts.hp ?? maxHp)),
      maxHp,
      owner,
      ownerKey,
      paid: opts.paid ?? { ...def.cost },
    };
    if (isCore) {
      b.level = level;
      b.reinforce = reinforce;
      if (opts.biome) b.biome = opts.biome;
      b.slots = sanitizeSlots(opts.slots, houseStorage(level!));
    } else if (def.container) b.slots = sanitizeSlots(opts.slots, def.container);
    if (def.place && (def.process || def.rain || def.produce || def.farm)) b.proc = opts.proc ?? {};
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
    return s ? { item: s.item, qty: Math.min(s.qty, ITEMS[s.item].maxStack) } : undefined;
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
  return out;
}

export function nodeState(n: ResourceNode): NodeState {
  return { id: n.id, kind: n.kind, x: n.x, y: n.y, hp: n.hp, maxHp: NODES[n.kind].maxHp };
}

/** Wire form of a building; `town` = owner's town id (cores only). */
export function buildingState(b: Building, town: string | null = null): BuildingState {
  const st: BuildingState = { id: b.id, type: b.type, x: b.x, y: b.y, hp: Math.ceil(b.hp), maxHp: Math.round(b.maxHp), owner: b.owner };
  if (b.type === 'core') {
    st.level = b.level ?? 1;
    st.town = town;
    st.reinforce = b.reinforce ?? 0;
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
  return out;
}
