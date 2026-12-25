/**
 * Settlements of the living NPCs (2026-12-21, rules in shared/npcAi.ts): what each friendly place looks like to its
 * people. planSettlements derives everything from the terrain and the atlas (homes, workplaces, patrol loop, entrances,
 * safe spots, fixtures): deterministic, never saved, only walkable tiles reachable from the NPCs' own spots. Homes and
 * most workplaces are inside site buildings (NpcSite.home / work): Spots with `room`, in the tiles of that room's plan.
 * SettlementGrid is the walking map of one settlement: blocked tiles (refreshed), and cached flow fields (steps to a
 * target tile) shared by every NPC and raider going to the same place, so path searches stay few. RoomGrid is the same for
 * the inside of a building.
 */
import { paths } from './perf';
import { CITIES, NPC_PURSUIT_MAX, NPC_ROLE_DEFS, Terrain, inCity, siteRoom, tileBlocked, type CollisionWorld, type FixtureKind, type MapLocation, type PropKind } from '../../shared/index';
import type { NpcSite, Tile } from './atlasTypes';
import { sitePlan } from './roomgen';
import { zoneOfRoom, type PlanSeat, type SiteRoomPlan } from './roomTypes';
import type { World } from './world';

/** A standing spot: float tile centre, outdoors or (with `room`, a room id) inside a building. */
export interface Spot {
  x: number;
  y: number;
  room?: string;
  /** Facing (radians) of a work spot. */
  face?: number;
  /** What stands there to work on. */
  prop?: PropKind;
  /** The bed or chair used from here (x, y stay the free tile next to it); `edge` = sitting on the bed. */
  on?: Pose;
  edge?: Pose;
}

/** A body on a piece of furniture. */
export interface Pose {
  x: number;
  y: number;
  a: number;
  k: 'bed' | 'seat';
}

export interface FixtureSite {
  /** "fx<n>". */
  id: string;
  kind: FixtureKind;
  /** Tile. */
  x: number;
  y: number;
}

export interface NpcPlaces {
  site: NpcSite;
  /** Their outdoor spot (by the door of their building). */
  post: Spot;
  home: Spot;
  /** Where they work: the main spot first, then others they go to now and then. */
  work: Spot[];
  square: Spot;
  /** After work: in the inn, or the square. */
  evening: Spot;
  /** A chair in the inn at noon, for those who spend the evening on the square (missing = the square). */
  lunch?: Spot;
  safe: Spot;
  gate: Spot;
  /** A second place by the entrance, to pace to and fro. */
  gate2: Spot;
  /** First point of the patrol loop, and its direction (+1 / -1). */
  patrolFrom: number;
  patrolDir: 1 | -1;
}

export interface SettlementPlan {
  loc: MapLocation;
  cx: number;
  cy: number;
  r: number;
  /** Has at least one fighter with a gate post (only such places are raided). */
  guarded: boolean;
  gates: Spot[];
  patrol: Spot[];
  safe: Spot[];
  square: Spot[];
  fixtures: FixtureSite[];
  npcs: NpcPlaces[];
}

/** Tiles of the walking map around the settlement edge: pursuit, raid spawns and a bit. */
export const GRID_MARGIN = NPC_PURSUIT_MAX + 6;
const MAX_GATES: Partial<Record<MapLocation['kind'], number>> = { town: 4, village: 3, camp: 2 };
const PATROL_POINTS = 8;
/** What the civilizations pave with, besides roads. */
const CITY_STREETS: Terrain[] = [Terrain.Platform, Terrain.Marble, Terrain.Moss, Terrain.Rail, Terrain.CaveFloor];
/** Side spots of a workplace, and how far outdoor workers wander from their post. */
const WORK_SPOTS = 3;
const WANDER = 5;
const DIRS4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const center = (t: Tile): Spot => ({ x: t.x + 0.5, y: t.y + 0.5 });

/** Walkable by terrain alone (nodes and buildings change; settlement grounds have none). */
function terrainWalk(world: World, x: number, y: number): boolean {
  return !tileBlocked({ w: world.w, h: world.h, terrainAt: (a, b) => world.terrainAt(a, b), nodeAt: () => null, buildingAt: () => null }, x, y, true);
}

/** The beds of a building as spots. */
function bedsOf(plan: SiteRoomPlan | null): (Tile & Pick<Spot, 'on' | 'edge'>)[] {
  return (plan?.beds ?? []).map((q: PlanSeat) => {
    const sx = q.at.x + 0.5 - q.x;
    const sy = q.at.y + 0.5 - q.y;
    // The long side the spot is at; from the foot end the nearer side does as well.
    const along = Math.abs(Math.cos(q.a)) > 0.5;
    const side = Math.sign(along ? sy : sx) * (Math.abs(along ? sy : sx) > 0.6 ? 1 : 0) || 0;
    const a = side ? (along ? (side * Math.PI) / 2 : side > 0 ? 0 : Math.PI) : q.a;
    const reach = side ? 0.2 : 0.72;
    return { ...q.at, on: { x: q.x, y: q.y, a: q.a, k: 'bed' as const }, edge: { x: q.x + Math.cos(a) * reach, y: q.y + Math.sin(a) * reach, a, k: 'seat' as const } };
  });
}

/** Spare tiles of a workplace: what stands next to them is what gets done there. */
function spare(plan: SiteRoomPlan): (Tile & Pick<Spot, 'face' | 'prop'>)[] {
  const near = (t: Tile) => {
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) {
      const p = plan.props.find((q) => q.solid && t.x + dx >= q.x && t.x + dx < q.x + q.w && t.y + dy >= q.y && t.y + dy < q.y + q.h);
      if (p) return { ...t, face: Math.atan2(dy, dx), prop: p.k };
    }
    return t;
  };
  const beds = new Set(plan.beds.map((b) => b.at.y * plan.w + b.at.x));
  // By a piece of furniture first, never by a bed while anything else is free.
  const all = [...plan.rest].reverse().map(near);
  const rank = (t: Tile & Pick<Spot, 'prop'>) => (beds.has(t.y * plan.w + t.x) ? 2 : t.prop && t.prop !== 'bed' ? 0 : 1);
  return all.sort((a, b) => rank(a) - rank(b));
}

/** The settlements of a world, in atlas order (fixture ids are numbered across all of them). */
export function planSettlements(world: World): SettlementPlan[] {
  const atlas = world.atlas;
  const out: SettlementPlan[] = [];
  let fx = 1;
  for (const loc of atlas?.locations ?? []) {
    const sites = atlas.npcs.filter((n) => n.loc === loc.id);
    if (!loc.friendly || !sites.length) continue;
    const plan = planOne(world, loc, sites, () => `fx${fx++}`);
    out.push(plan);
  }
  return out;
}

function planOne(world: World, loc: MapLocation, sites: NpcSite[], fxId: () => string): SettlementPlan {
  const atlas = world.atlas;
  const cx = loc.x + 0.5;
  const cy = loc.y + 0.5;
  const r = loc.r;
  // Tiles inside the place reachable on foot (4-neighbour, terrain) from the first NPC's spot.
  const W = 2 * r + 3;
  const x0 = loc.x - r - 1;
  const y0 = loc.y - r - 1;
  const seen = new Uint8Array(W * W);
  const tiles: Tile[] = [];
  const first = sites[0]!;
  const queue: Tile[] = [{ x: Math.floor(first.x), y: Math.floor(first.y) }];
  const mark = (t: Tile): boolean => {
    const ix = t.x - x0;
    const iy = t.y - y0;
    if (ix < 0 || iy < 0 || ix >= W || iy >= W || seen[iy * W + ix]) return false;
    seen[iy * W + ix] = 1;
    return true;
  };
  mark(queue[0]!);
  for (let q = 0; q < queue.length; q++) {
    const t = queue[q]!;
    if (Math.hypot(t.x + 0.5 - cx, t.y + 0.5 - cy) <= r + 0.5) tiles.push(t);
    for (const [dx, dy] of DIRS4) {
      const n = { x: t.x + dx, y: t.y + dy };
      if (world.inBounds(n.x, n.y) && terrainWalk(world, n.x, n.y) && mark(n)) queue.push(n);
    }
  }
  tiles.sort((a, b) => a.y - b.y || a.x - b.x);
  const key = (x: number, y: number) => Math.floor(y) * world.w + Math.floor(x);
  const reach = new Set(tiles.map((t) => key(t.x, t.y)));
  const terrain = (t: Tile) => world.terrainAt(t.x, t.y);
  const tpl = loc.city ? CITIES[loc.city] : undefined;
  const streets: Terrain[] = [Terrain.Road, Terrain.Pavement, Terrain.Bridge, ...(tpl ? CITY_STREETS : [])];
  const isRoad = (t: Tile) => streets.includes(terrain(t));
  const dry = (t: Tile) => terrain(t) !== Terrain.Shallow;
  // Life goes on inside the walls; only the envoy stands outside (own post).
  const outdoor = tiles.filter((t) => dry(t) && (tpl?.kind !== 'capital' || inCity(loc, t.x + 0.5, t.y + 0.5)));
  const dc = (t: Tile) => Math.hypot(t.x + 0.5 - cx, t.y + 0.5 - cy);

  // Spots somebody or something already has: NPCs, chests, notes, doors, lair entrances.
  const kept = new Set<number>(sites.map((n) => key(n.x, n.y)));
  for (const list of Object.values(atlas.chestSpots ?? {})) for (const c of list) if (!c.site) kept.add(key(c.x, c.y));
  for (const n of atlas.notes) if (!n.site) kept.add(key(n.x, n.y));
  for (const b of atlas.sites) if (b.loc === loc.id) kept.add(key(b.apron.x, b.apron.y)); // doors stay free
  for (const l of atlas.lairs) kept.add(key(l.x, l.y));
  const used = new Set<number>();
  /** The free tile of `list` nearest to (x, y) (own use: no two people share a post). */
  const claim = (list: Tile[], x: number, y: number, ok: (t: Tile) => boolean = () => true): Tile | null => {
    let best: Tile | null = null;
    let bd = Infinity;
    for (const t of list) {
      const k = key(t.x, t.y);
      if (used.has(k) || kept.has(k) || !ok(t)) continue;
      const d = Math.hypot(t.x + 0.5 - x, t.y + 0.5 - y);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    if (best) used.add(key(best.x, best.y));
    return best;
  };

  // Entrances: road tiles on the ring, one per direction; then the farthest open ring tiles until there are two.
  const ring = outdoor.filter((t) => dc(t) >= r - 2 && dc(t) <= r);
  const gateTiles: Tile[] = [];
  const angOf = (t: Tile) => Math.atan2(t.y + 0.5 - cy, t.x + 0.5 - cx);
  const angGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const maxGates = MAX_GATES[loc.kind] ?? 1;
  const addGates = (list: Tile[], min: number, limit: number) => {
    while (gateTiles.length < limit) {
      let best: Tile | null = null;
      let bg = min;
      for (const t of list) {
        const gap = gateTiles.length ? Math.min(...gateTiles.map((g) => angGap(angOf(g), angOf(t)))) : Math.PI;
        if (gap > bg + 1e-9) {
          bg = gap;
          best = t;
        }
      }
      if (!best) return;
      gateTiles.push(best);
    }
  };
  if (tpl?.gates.length) {
    // Two steps inside the gate, on open ground.
    for (const g of tpl.gates) {
      const [dx, dy] = { N: [0, 2], S: [0, -2], E: [-2, 0], W: [2, 0] }[g.side] as [number, number];
      const t = claim(outdoor, loc.x + g.x + dx + 0.5, loc.y + g.y + dy + 0.5);
      if (t) gateTiles.push(t);
    }
  } else {
    addGates(ring.filter(isRoad), 0.7, maxGates);
    addGates(ring, 1.2, Math.min(2, maxGates));
  }
  if (!gateTiles.length && outdoor.length) gateTiles.push([...outdoor].sort((a, b) => dc(b) - dc(a))[0]!);
  const gates = gateTiles.map(center);

  // Fixtures: a barricade beside each entrance (guarded places), and next to its keeper the forge / infirmary / storehouse.
  const guarded = sites.some((n) => n.role === 'guard');
  const fixtures: FixtureSite[] = [];
  const fixtureTile = (x: number, y: number) => claim(outdoor, x, y, (t) => !isRoad(t) && Math.hypot(t.x + 0.5 - x, t.y + 0.5 - y) >= 0.9) ?? claim(outdoor, x, y);
  if (guarded) {
    for (const g of gates) {
      const t = fixtureTile(g.x, g.y);
      if (t) fixtures.push({ id: fxId(), kind: 'barricade', ...t });
    }
  }
  const beside: [NpcSite['role'], FixtureKind][] = [['smith', 'forge'], ['medic', 'infirmary'], ['trader', 'storehouse']];
  for (const [role, kind] of beside) {
    const n = sites.find((s) => s.role === role);
    const t = n && fixtureTile(n.x, n.y);
    if (t) fixtures.push({ id: fxId(), kind, ...t });
  }

  // Patrol loop: points around the place at 70% of its radius.
  const patrol: Spot[] = [];
  const core = tpl?.core ?? { r };
  const beat = 'r' in core ? { x: core.r * 0.7, y: core.r * 0.7 } : { x: core.w * 0.38, y: core.h * 0.38 };
  for (let k = 0; k < PATROL_POINTS; k++) {
    const a = (k / PATROL_POINTS) * Math.PI * 2;
    const px = cx + Math.cos(a) * beat.x;
    const py = cy + Math.sin(a) * beat.y;
    let best: Tile | null = null;
    let bd = r * 0.5;
    for (const t of outdoor) {
      const d = Math.hypot(t.x + 0.5 - px, t.y + 0.5 - py);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    if (best && !patrol.some((p) => p.x === best!.x + 0.5 && p.y === best!.y + 0.5)) patrol.push(center(best));
  }
  if (!patrol.length) patrol.push(center({ x: Math.floor(first.x), y: Math.floor(first.y) }));

  // Indoors: every tile of a room plan is given out once.
  const taken = new Map<string, Set<number>>();
  const roomSpot = (site: string, list: readonly (Tile & Pick<Spot, 'face' | 'prop' | 'on' | 'edge'>)[]): Spot | null => {
    const plan = sitePlan(atlas, site, world.seed);
    if (!plan) return null;
    let used = taken.get(site);
    if (!used) taken.set(site, (used = new Set()));
    const t = list.find((q) => !used.has(q.y * plan.w + q.x));
    if (!t) return null;
    used.add(t.y * plan.w + t.x);
    const { x: _x, y: _y, ...rest } = t;
    return { ...rest, ...center(t), room: siteRoom(site) };
  };
  const planOf = (id: string | undefined) => (id ? sitePlan(atlas, id, world.seed) : null);
  const plaza = [...outdoor].filter((t) => dc(t) >= 1.2).sort((a, b) => dc(a) - dc(b));

  // Work spots first (the best places of a room belong to the job), then beds, then the inn's guests.
  const workAt = sites.map((site): Spot[] => {
    const plan = planOf(site.work);
    if (!plan) return [];
    const jobs = plan.work.map((q) => ({ ...q.at, face: q.face, prop: q.prop }));
    const main = roomSpot(site.work!, [...jobs.filter((_, k) => plan.work[k]!.role === site.role), ...jobs, ...spare(plan)]);
    return main ? [main] : [];
  });
  const inn = sites.find((n) => n.role === 'innkeeper' && n.work)?.work;
  // A bed for everybody: the own building's, then a free one elsewhere (the inn first), else a bedroll on a spare tile at home.
  const homeAt = sites.map((site) => (site.home ? roomSpot(site.home, bedsOf(planOf(site.home))) : null));
  const lodgings = [...new Set([inn, ...sites.map((n) => n.home)])].filter((id): id is string => !!id);
  sites.forEach((site, i) => {
    for (const id of lodgings) homeAt[i] ??= roomSpot(id, bedsOf(planOf(id)));
    if (site.home) homeAt[i] ??= roomSpot(site.home, planOf(site.home)?.rest ?? []);
  });
  sites.forEach((site, i) => {
    const plan = planOf(site.work);
    if (!plan || !workAt[i]!.length) return;
    while (workAt[i]!.length < WORK_SPOTS) {
      const s = roomSpot(site.work!, [...plan.work.map((q) => ({ ...q.at, face: q.face, prop: q.prop })), ...spare(plan)]);
      if (!s) break;
      workAt[i]!.push(s);
    }
  });
  const innSeats = [...(planOf(inn)?.seats.map((q) => ({ ...q.at, on: { x: q.x, y: q.y, a: q.a, k: 'seat' as const } })) ?? []), ...[...(planOf(inn)?.rest ?? [])].reverse()];

  const npcs: NpcPlaces[] = sites.map((site, i) => {
    const def = NPC_ROLE_DEFS[site.role];
    const post = center({ x: Math.floor(site.x), y: Math.floor(site.y) });
    const spare = () => claim(plaza, cx, cy) ?? claim(tiles, cx, cy);
    const spot = (t: Tile | null) => (t ? center(t) : post);
    // No building of their own: a free tile near their post (at least 1 tile from everybody else's).
    const home = homeAt[i] ?? spot(claim(outdoor, site.x, site.y) ?? claim(tiles, site.x, site.y));
    const work = workAt[i]!;
    if (!work.length) {
      work.push({ ...post, face: site.a });
      const near = outdoor.filter((t) => Math.hypot(t.x + 0.5 - site.x, t.y + 0.5 - site.y) <= WANDER);
      for (let k = 1; k < WORK_SPOTS; k++) {
        const a = site.a + (k * Math.PI * 2) / WORK_SPOTS;
        const t = claim(near, site.x + Math.cos(a) * 3, site.y + Math.sin(a) * 3);
        if (t) work.push(center(t));
      }
    }
    const safe = def.fighter || home.room ? home : spot(spare());
    // An envoy is for those the guards keep out: never inside the walls.
    const square = site.envoy ? null : spare();
    const g = gates[i % gates.length] ?? { x: site.x, y: site.y };
    const byGate = (): Tile | null => (def.fighter ? claim(outdoor, g.x, g.y) ?? claim(tiles, g.x, g.y) : null);
    const gate = spot(byGate());
    const sq = spot(square);
    return {
      site,
      post,
      home,
      work,
      square: sq,
      evening: (inn && !def.fighter && !site.envoy && i % 2 ? roomSpot(inn, innSeats) : null) ?? sq,
      safe,
      gate,
      gate2: gate,
      patrolFrom: Math.floor((i * patrol.length) / Math.max(1, sites.length)) % patrol.length,
      patrolDir: i % 2 ? -1 : 1,
    };
  });
  // At noon the chairs of the evening guests go to the others, so everybody is seen outside and the inn is never empty.
  const chairs = npcs.map((n) => n.evening).filter((q) => q.on);
  for (const n of npcs) if (!NPC_ROLE_DEFS[n.site.role].fighter && !n.site.envoy && !n.evening.on && n.site.work !== inn && chairs.length) n.lunch = chairs.shift();
  // Guards of one place spread over its entrances in turn (sites order mixes roles).
  let gi = 0;
  for (const n of npcs) {
    if (n.site.role !== 'guard' || !gates.length) continue;
    const g = gates[gi++ % gates.length]!;
    const t = claim(outdoor, g.x, g.y);
    if (t) n.gate = center(t);
  }
  for (const n of npcs) {
    if (!NPC_ROLE_DEFS[n.site.role].fighter) continue;
    const t = claim(outdoor, n.gate.x, n.gate.y, (q) => Math.hypot(q.x + 0.5 - n.gate.x, q.y + 0.5 - n.gate.y) >= 1.9);
    n.gate2 = t ? center(t) : n.gate;
  }
  const safe = npcs.map((n) => n.safe).filter((s, i, all) => all.findIndex((o) => o.x === s.x && o.y === s.y && o.room === s.room) === i);
  return { loc, cx, cy, r, guarded, gates, patrol, safe, square: npcs.map((n) => n.square), fixtures, npcs };
}

/** Where a guest (travellers.ts) lives in a settlement: a free bed (or bedroll) and chair of its inn, the square by day. Null = no room. */
export function guestPlaces(world: World, host: SettlementPlan, people: NpcPlaces[], site: NpcSite): NpcPlaces | null {
  const inn = host.npcs.find((n) => n.site.role === 'innkeeper' && n.site.work)?.site.work;
  const plan = inn ? sitePlan(world.atlas, inn, world.seed) : null;
  if (!inn || !plan) return null;
  const room = siteRoom(inn);
  const used = new Set<number>();
  const note = (s: Spot | undefined): void => {
    if (s?.room === room) used.add(Math.floor(s.y) * plan.w + Math.floor(s.x));
  };
  for (const n of people) for (const s of [n.home, n.evening, n.lunch, n.safe, ...n.work]) note(s);
  const take = (list: readonly (Tile & Pick<Spot, 'on' | 'edge'>)[]): Spot | null => {
    const t = list.find((q) => !used.has(q.y * plan.w + q.x));
    if (!t) return null;
    const { x: _x, y: _y, ...rest } = t;
    const s: Spot = { ...rest, ...center(t), room };
    note(s);
    return s;
  };
  const home = take([...bedsOf(plan), ...plan.rest]);
  const chair = home && take([...plan.seats.map((q) => ({ ...q.at, on: { x: q.x, y: q.y, a: q.a, k: 'seat' as const } })), ...[...plan.rest].reverse()]);
  if (!home || !chair) return null;
  const busy = (s: Spot) => people.some((n) => n.square.x === s.x && n.square.y === s.y && n.site.work === undefined);
  const square = host.square.find((s) => !s.room && !busy(s)) ?? host.square[0] ?? host.gates[0]!;
  return { site, post: square, home, work: [square, chair], square, evening: chair, safe: home, gate: square, gate2: square, patrolFrom: 0, patrolDir: 1 };
}

// ---------------------------------------------------------------- Walking map

/** Seconds a blocked-tile map (and its flow fields) stays valid: trees grow, walls get built around the place. */
const GRID_TTL = 8;
/** Flow fields kept per walking map. */
const MAX_FIELDS = 40;

/** Blocked tiles of a rectangle of a map and flow fields over it. */
export class WalkGrid {
  protected readonly blocked: Uint8Array;
  private readonly fields = new Map<number, Int16Array>();
  /** Flow fields computed since the start (tests, cost measurement). */
  searches = 0;

  constructor(
    readonly world: CollisionWorld,
    readonly x0: number,
    readonly y0: number,
    readonly w: number,
    readonly h: number,
  ) {
    this.blocked = new Uint8Array(w * h);
  }

  protected build(): void {
    let changed = false;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const b = tileBlocked(this.world, this.x0 + x, this.y0 + y, true) ? 1 : 0;
        const i = y * this.w + x;
        if (this.blocked[i] !== b) {
          this.blocked[i] = b;
          changed = true;
        }
      }
    }
    if (changed) this.fields.clear();
  }

  index(x: number, y: number): number {
    const tx = Math.floor(x) - this.x0;
    const ty = Math.floor(y) - this.y0;
    return tx < 0 || ty < 0 || tx >= this.w || ty >= this.h ? -1 : ty * this.w + tx;
  }

  free(x: number, y: number): boolean {
    const i = this.index(x, y);
    return i >= 0 && !this.blocked[i];
  }

  /** Every tile a body of half width `half` touches on the straight way from (x, y) to (gx, gy) is free. */
  clear(x: number, y: number, gx: number, gy: number, half = 0.32): boolean {
    const d = Math.hypot(gx - x, gy - y);
    if (d < 1e-6) return true;
    const px = (-(gy - y) / d) * half;
    const py = ((gx - x) / d) * half;
    const n = Math.ceil(d / 0.4);
    for (let i = 1; i <= n; i++) {
      const sx = x + ((gx - x) * i) / n;
      const sy = y + ((gy - y) * i) / n;
      if (!this.free(sx + px, sy + py) || !this.free(sx - px, sy - py)) return false;
    }
    return true;
  }

  has(gx: number, gy: number): boolean {
    return this.fields.has(this.index(gx, gy));
  }

  /** Steps (4-neighbour) from every tile to the tile of (gx, gy); -1 = no way. Null when the target is off the map. */
  field(gx: number, gy: number): Int16Array | null {
    const goal = this.index(gx, gy);
    if (goal < 0) return null;
    let f = this.fields.get(goal);
    if (f) {
      this.fields.delete(goal); // most recently used last
      this.fields.set(goal, f);
      return f;
    }
    this.searches++;
    paths.n++;
    const { w, h, blocked } = this;
    f = new Int16Array(w * h).fill(-1);
    f[goal] = 0;
    const q = new Int32Array(w * h);
    let tail = 1;
    q[0] = goal;
    for (let head = 0; head < tail; head++) {
      const i = q[head]!;
      const d = f[i]! + 1;
      const x = i % w;
      if (x > 0 && f[i - 1]! < 0 && !blocked[i - 1]) (f[i - 1] = d), (q[tail++] = i - 1);
      if (x < w - 1 && f[i + 1]! < 0 && !blocked[i + 1]) (f[i + 1] = d), (q[tail++] = i + 1);
      if (i >= w && f[i - w]! < 0 && !blocked[i - w]) (f[i - w] = d), (q[tail++] = i - w);
      if (i < w * (h - 1) && f[i + w]! < 0 && !blocked[i + w]) (f[i + w] = d), (q[tail++] = i + w);
    }
    this.fields.set(goal, f);
    if (this.fields.size > MAX_FIELDS) this.fields.delete(this.fields.keys().next().value!);
    return f;
  }

  /** The next tile centre on the way from (x, y) down field `f`; null = arrived or no way from here. */
  next(f: Int16Array, x: number, y: number): Spot | null {
    const i = this.index(x, y);
    if (i < 0) return null;
    let here = f[i]!;
    if (here === 0) return null;
    if (here < 0) here = 32767; // standing on a blocked tile's edge: any free neighbour helps
    const tx = i % this.w;
    const ty = Math.floor(i / this.w);
    let best: Spot | null = null;
    let bd = here;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const d = f[ny * this.w + nx]!;
        if (d < 0 || d >= bd) continue;
        if (dx && dy && (this.blocked[ty * this.w + nx] || this.blocked[ny * this.w + tx])) continue; // no corner cutting
        bd = d;
        best = { x: this.x0 + nx + 0.5, y: this.y0 + ny + 0.5 };
      }
    }
    return best;
  }
}

export class SettlementGrid extends WalkGrid {
  private builtAt = -Infinity;

  constructor(world: World, cx: number, cy: number, r: number) {
    const m = Math.ceil(r) + GRID_MARGIN;
    const x0 = Math.max(0, Math.floor(cx) - m);
    const y0 = Math.max(0, Math.floor(cy) - m);
    super(world, x0, y0, Math.min(world.w, Math.floor(cx) + m + 1) - x0, Math.min(world.h, Math.floor(cy) + m + 1) - y0);
  }

  refresh(now: number): void {
    if (now >= this.builtAt && now - this.builtAt < GRID_TTL) return;
    this.builtAt = now;
    this.build();
  }
}

/** The inside of a site building: never changes. */
export class RoomGrid extends WalkGrid {
  readonly zone: string;
  /** Tile centres: just inside the door, and the door step outside. */
  readonly exit: Spot;
  readonly apron: Spot;

  constructor(readonly room: string, readonly site: string, plan: SiteRoomPlan, apron: Tile) {
    const solid = new Uint8Array(plan.w * plan.h);
    for (const p of plan.props) if (p.solid) for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) solid[y * plan.w + x] = 1;
    super(
      {
        w: plan.w, h: plan.h,
        terrainAt: (x, y) => plan.terrain[y * plan.w + x] as Terrain,
        nodeAt: () => null,
        buildingAt: () => null,
        solidAt: (x, y) => solid[y * plan.w + x] === 1,
      },
      0, 0, plan.w, plan.h,
    );
    this.zone = zoneOfRoom(room);
    this.exit = { ...center(plan.exit), room };
    this.apron = center(apron);
    this.build();
  }
}
