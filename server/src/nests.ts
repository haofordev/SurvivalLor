/**
 * Monster nests (ổ quái): landmarks whose guards attack anyone near, day and night.
 * Positions come from mapgen (world generation and `nestSpotsNearHouse` when a house is placed);
 * this module keeps the list, sends the landmarks, spawns guards and runs their AI.
 */
import { MONSTERS, NEST_LEASH, NEST_RADIUS, isNight, type Landmark, type MonsterKind } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { nestSpotsNearHouse } from './mapgen';
import type { Monster } from './monsters';
import type { Player } from './players';
import { isInt } from './util';
import type { Building } from './world';

export interface Nest {
  id: string;
  /** Tile. */
  x: number;
  y: number;
  /** Seconds since the last guard spawn (runtime). */
  acc: number;
}

export interface NestsSave {
  nextId: number;
  list: { id: string; x: number; y: number }[];
}

const NEST_NAME = 'Ổ quái';
/** A nest spawns guards while a living player is within this distance of it. */
const ACTIVE_RANGE = 40;
const SPAWN_EVERY = 6;
const GUARD_AGGRO = 9;
const BRUTE_FROM_DAY = 4;
const BRUTE_CHANCE = 0.2;
/** Guards don't spawn closer than this to a player. */
const SPAWN_PLAYER_GAP = 2;
/** A guard that cannot get back to its nest for this long is removed (a fresh one spawns later). */
const RETURN_GIVE_UP_SEC = 10;

/** Guards a nest keeps on `day`. */
export function maxGuards(day: number): number {
  return Math.min(6, 2 + Math.ceil(day / 2));
}

export class NestSystem {
  private readonly nests = new Map<string, Nest>();
  private nextId = 1;

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Persistence

  load(raw: unknown): void {
    const d = raw as Partial<NestsSave> | undefined;
    if (!d || typeof d !== 'object') return;
    const world = this.game.world;
    for (const n of Array.isArray(d.list) ? d.list : []) {
      if (!n || typeof n.id !== 'string' || !/^nest\d+$/.test(n.id) || this.nests.has(n.id)) continue;
      if (!isInt(n.x) || !isInt(n.y) || !world.inBounds(n.x, n.y)) continue;
      this.nests.set(n.id, { id: n.id, x: n.x, y: n.y, acc: SPAWN_EVERY });
      const num = Number(n.id.slice(4));
      if (num >= this.nextId) this.nextId = num + 1;
    }
    if (isInt(d.nextId) && d.nextId > this.nextId) this.nextId = d.nextId;
  }

  toSave(): NestsSave {
    return { nextId: this.nextId, list: this.list().map(({ id, x, y }) => ({ id, x, y })) };
  }

  /** Fresh world: the nests chosen by world generation. */
  init(spots: readonly { x: number; y: number }[]): void {
    for (const s of spots) this.add(s.x, s.y);
  }

  // ---------------------------------------------------------------- Queries

  list(): Nest[] {
    return [...this.nests.values()];
  }

  get(id: string): Nest | undefined {
    return this.nests.get(id);
  }

  landmark(n: Nest): Landmark {
    return { id: n.id, kind: 'nest', name: NEST_NAME, x: n.x, y: n.y, active: true };
  }

  landmarks(): Landmark[] {
    return this.list().map((n) => this.landmark(n));
  }

  private add(x: number, y: number): Nest {
    const n: Nest = { id: `nest${this.nextId++}`, x, y, acc: SPAWN_EVERY };
    this.nests.set(n.id, n);
    return n;
  }

  /** A house was placed: make sure at least two nests lie near it (mapgen picks the spots). */
  ensureNear(house: Building): void {
    const game = this.game;
    const homes = [...game.sites.list().map((s) => ({ x: s.x, y: s.y })), ...game.houses.all().map((b) => ({ x: b.x, y: b.y }))];
    let spots: { x: number; y: number }[] = [];
    try {
      spots = nestSpotsNearHouse(game.world, { x: house.x, y: house.y }, { nests: this.list(), homes });
    } catch (err) {
      log(`No new nests near ${house.owner}'s house: ${(err as Error).message}`);
      return;
    }
    for (const s of spots) {
      const n = this.add(s.x, s.y);
      game.broadcastWorld({ t: 'landmark', lm: this.landmark(n) });
      log(`Nest ${n.id} added at ${n.x},${n.y} near ${house.owner}'s house`);
    }
  }

  // ---------------------------------------------------------------- Guards

  /** Per tick: active nests (a living player within ACTIVE_RANGE) spawn guards up to maxGuards(day). */
  update(dt: number, players: Player[]): void {
    if (!this.nests.size) return;
    const game = this.game;
    const world = game.world;
    const alive = players.filter((p) => !p.dead);
    let counts: Map<string, number> | null = null;
    for (const n of this.nests.values()) {
      const cx = n.x + 0.5;
      const cy = n.y + 0.5;
      if (!alive.some((p) => Math.hypot(p.x - cx, p.y - cy) <= ACTIVE_RANGE)) {
        n.acc = SPAWN_EVERY; // spawn at once when someone comes near again
        continue;
      }
      n.acc += dt;
      if (n.acc < SPAWN_EVERY) continue;
      n.acc = 0;
      if (!counts) {
        counts = new Map();
        for (const m of game.monsters.values()) if (m.nestId) counts.set(m.nestId, (counts.get(m.nestId) ?? 0) + 1);
      }
      if ((counts.get(n.id) ?? 0) >= maxGuards(world.day)) continue;
      const night = isNight(world.t, game.dayFraction);
      const kind: MonsterKind = night ? (world.day >= BRUTE_FROM_DAY && Math.random() < BRUTE_CHANCE ? 'brute' : 'zombie') : 'wolf';
      const got = game.mobs.spawnAround(kind, cx, cy, 1, 0.5, NEST_RADIUS, { nestId: n.id, noBurn: night, minPlayerDist: SPAWN_PLAYER_GAP });
      if (got) counts.set(n.id, (counts.get(n.id) ?? 0) + got);
    }
  }

  /**
   * Guard AI: attack players within GUARD_AGGRO, never stray beyond NEST_LEASH (walk back first).
   * Returns false if the guard's nest is gone (the caller runs the normal AI).
   */
  ai(m: Monster, dt: number, players: Player[]): boolean {
    const n = m.nestId ? this.nests.get(m.nestId) : undefined;
    if (!n) {
      m.nestId = undefined;
      return false;
    }
    const game = this.game;
    const mobs = game.mobs;
    const now = game.world.simTime;
    const speed = MONSTERS[m.kind].speed;
    const cx = n.x + 0.5;
    const cy = n.y + 0.5;
    const dHome = Math.hypot(m.x - cx, m.y - cy);

    if (m.returning) {
      if (dHome > NEST_RADIUS - 1) {
        if (now - (m.returnSince ?? now) > RETURN_GIVE_UP_SEC) {
          game.monsters.delete(m.id);
          return true;
        }
        mobs.moveTo(m, cx, cy, speed * dt);
        return true;
      }
      m.returning = false;
    }
    if (dHome > NEST_LEASH) {
      m.returning = true;
      m.returnSince = now;
      mobs.moveTo(m, cx, cy, speed * dt);
      return true;
    }

    let target: Player | null = null;
    let targetDist = Infinity;
    for (const p of players) {
      if (p.dead) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d <= GUARD_AGGRO && d < targetDist) {
        target = p;
        targetDist = d;
      }
    }
    if (target) {
      mobs.engage(m, target, targetDist, dt);
      return true;
    }
    if (dHome > NEST_RADIUS) mobs.moveTo(m, cx, cy, speed * 0.5 * dt);
    else mobs.wander(m, dt);
    return true;
  }
}
