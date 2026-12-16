/** Monster spawning and AI (zombies at night, wolves in forests, Blood Moon raiders). The boss AI lives in boss.ts. */
import {
  BUILDINGS,
  MONSTERS,
  MONSTER_RADIUS,
  PLAYER_RADIUS,
  Terrain,
  circleBlocked,
  isNight,
  moveCircle,
  tileBlocked,
  type MonsterKind,
  type MonsterState,
} from '../../shared/index';
import { damageBuilding, damageMonster, damagePlayer } from './combat';
import type { Game } from './game';
import type { Player } from './players';
import { round1, round2 } from './util';
import type { Building } from './world';

export interface Monster {
  id: string;
  kind: MonsterKind;
  x: number;
  y: number;
  a: number;
  hp: number;
  maxHp: number;
  /** simTime when the next attack is allowed. */
  nextAttack: number;
  wanderDir: number;
  wanderUntil: number;
  wandering: boolean;
  /** While simTime < steerUntil, walk at an angle to get around an obstacle. */
  steerSide: number;
  steerUntil: number;
  /** Passive damage (sunlight, spikes) not yet shown as fx. */
  fxAcc: number;
  /** Blood Moon raider: heads for this core. */
  raidCoreId?: string;
  /** Summoned by the boss: does not burn in daylight. */
  noBurn?: boolean;
}

export interface SpawnOptions {
  raidCoreId?: string;
  noBurn?: boolean;
}

const GLOBAL_CAP = 80;
const BLOOD_MOON_CAP = 150;
const ZOMBIE_SPAWN_INTERVAL = 3;
const WOLF_SPAWN_INTERVAL = 4;
const ZOMBIE_LOCAL_RANGE = 25;
const DESPAWN_DIST = 50;
const SUN_DPS = 10;
/** Raiders leave their core to chase a player this close. */
const RAID_AGGRO = 6;
const STEER_ANGLE = (75 * Math.PI) / 180;
const MAX_LIGHT = Math.max(...Object.values(BUILDINGS).map((b) => b.light ?? 0));

export function monsterRadius(kind: MonsterKind): number {
  return MONSTERS[kind].radius ?? MONSTER_RADIUS;
}

export function monsterState(m: Monster): MonsterState {
  return { id: m.id, kind: m.kind, x: round2(m.x), y: round2(m.y), a: round2(m.a), hp: round1(Math.max(0, m.hp)), maxHp: m.maxHp };
}

function rotate(x: number, y: number, ang: number): [number, number] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [x * c - y * s, x * s + y * c];
}

export class MonsterSystem {
  private zombieTimer = 0;
  private wolfTimer = 0;
  private nextId = 1;

  constructor(private readonly game: Game) {}

  get cap(): number {
    return this.game.blood.isBloodNight() ? BLOOD_MOON_CAP : GLOBAL_CAP;
  }

  update(dt: number): void {
    const players = this.game.worldPlayers();
    this.spawn(dt, players);
    for (const m of [...this.game.monsters.values()]) {
      if (!this.game.monsters.has(m.id)) continue;
      if (MONSTERS[m.kind].boss) this.game.boss.ai(m, dt, players);
      else this.updateOne(m, dt, players);
    }
    this.separate();
  }

  // ---------------------------------------------------------------- Spawning

  add(kind: MonsterKind, x: number, y: number, opts: SpawnOptions = {}): Monster {
    const def = MONSTERS[kind];
    const m: Monster = {
      id: `m${this.nextId++}`,
      kind,
      x,
      y,
      a: Math.random() * Math.PI * 2,
      hp: def.maxHp,
      maxHp: def.maxHp,
      nextAttack: 0,
      wanderDir: Math.random() * Math.PI * 2,
      wanderUntil: 0,
      wandering: false,
      steerSide: 1,
      steerUntil: 0,
      fxAcc: 0,
    };
    if (opts.raidCoreId) m.raidCoreId = opts.raidCoreId;
    if (opts.noBurn) m.noBurn = true;
    this.game.monsters.set(m.id, m);
    return m;
  }

  private spawn(dt: number, players: Player[]): void {
    const world = this.game.world;
    const alive = players.filter((p) => !p.dead);
    const monsters = this.game.monsters;

    this.zombieTimer += dt;
    if (this.zombieTimer >= ZOMBIE_SPAWN_INTERVAL) {
      this.zombieTimer = 0;
      if (isNight(world.t, this.game.dayFraction)) {
        const blood = this.game.blood.isBloodNight();
        const limit = Math.min(10, 4 + Math.floor(world.day / 2)) * (blood ? 2 : 1);
        for (const p of alive) {
          for (let k = 0; k < (blood ? 2 : 1); k++) {
            if (monsters.size >= this.cap) break;
            let near = 0;
            for (const m of monsters.values()) if (Math.hypot(m.x - p.x, m.y - p.y) <= ZOMBIE_LOCAL_RANGE) near++;
            if (near < limit) this.trySpawnZombie(p, players);
          }
        }
      }
    }

    this.wolfTimer += dt;
    if (this.wolfTimer >= WOLF_SPAWN_INTERVAL) {
      this.wolfTimer = 0;
      let wolves = 0;
      for (const m of monsters.values()) if (m.kind === 'wolf') wolves++;
      if (alive.length && wolves < players.length && monsters.size < this.cap) this.trySpawnWolf(alive, players);
    }
  }

  /** Is (x, y) inside the light radius of a campfire / torch / core / tower? Zombies don't spawn there. */
  private isLit(x: number, y: number): boolean {
    for (const b of this.game.world.buildingsNear(x, y, MAX_LIGHT)) {
      const light = BUILDINGS[b.type].light;
      if (light && Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y) <= light) return true;
    }
    return false;
  }

  private spawnTileOk(tx: number, ty: number, kind: MonsterKind): boolean {
    const world = this.game.world;
    if (!world.inBounds(tx, ty) || tileBlocked(world, tx, ty, true) || world.buildingObjAt(tx, ty)) return false;
    return !circleBlocked(world, tx + 0.5, ty + 0.5, monsterRadius(kind), true);
  }

  private trySpawnZombie(p: Player, players: Player[]): void {
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const d = 14 + Math.random() * 6;
      const tx = Math.floor(p.x + Math.cos(ang) * d);
      const ty = Math.floor(p.y + Math.sin(ang) * d);
      if (!this.spawnTileOk(tx, ty, 'zombie')) continue;
      const x = tx + 0.5;
      const y = ty + 0.5;
      if (players.some((q) => Math.hypot(q.x - x, q.y - y) < 12)) continue;
      if (this.isLit(x, y)) continue;
      this.add('zombie', x, y);
      return;
    }
  }

  private trySpawnWolf(alive: Player[], players: Player[]): void {
    const world = this.game.world;
    for (let i = 0; i < 25; i++) {
      const p = alive[Math.floor(Math.random() * alive.length)];
      const ang = Math.random() * Math.PI * 2;
      const d = 16 + Math.random() * 24;
      const tx = Math.floor(p.x + Math.cos(ang) * d);
      const ty = Math.floor(p.y + Math.sin(ang) * d);
      if (!world.inBounds(tx, ty) || world.terrainAt(tx, ty) !== Terrain.Forest || !this.spawnTileOk(tx, ty, 'wolf')) continue;
      const x = tx + 0.5;
      const y = ty + 0.5;
      if (players.some((q) => Math.hypot(q.x - x, q.y - y) < 15)) continue;
      this.add('wolf', x, y);
      return;
    }
  }

  /** Spawns `count` monsters of `kind` on valid tiles between minD and maxD from (cx, cy). Returns how many spawned. */
  spawnAround(kind: MonsterKind, cx: number, cy: number, count: number, minD: number, maxD: number, opts: SpawnOptions = {}): number {
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      if (this.game.monsters.size >= this.cap) break;
      for (let attempt = 0; attempt < 20; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const d = minD + Math.random() * (maxD - minD);
        const tx = Math.floor(cx + Math.cos(ang) * d);
        const ty = Math.floor(cy + Math.sin(ang) * d);
        if (!this.spawnTileOk(tx, ty, kind)) continue;
        this.add(kind, tx + 0.5, ty + 0.5, opts);
        spawned++;
        break;
      }
    }
    return spawned;
  }

  /** One Blood Moon raid wave against a core. */
  spawnRaid(core: Building, zombies: number, brutes: number): number {
    const cx = core.x + 0.5;
    const cy = core.y + 0.5;
    return (
      this.spawnAround('zombie', cx, cy, zombies, 16, 22, { raidCoreId: core.id }) +
      this.spawnAround('brute', cx, cy, brutes, 16, 22, { raidCoreId: core.id })
    );
  }

  // ---------------------------------------------------------------- AI

  private updateOne(m: Monster, dt: number, players: Player[]): void {
    const game = this.game;
    const world = game.world;
    const def = MONSTERS[m.kind];

    // Passive damage: sunlight for night-only monsters, spikes underfoot.
    let passive = 0;
    if (def.nightOnly && !m.noBurn && !isNight(world.t, game.dayFraction)) passive += SUN_DPS * dt;
    const under = world.buildingObjAt(Math.floor(m.x), Math.floor(m.y));
    const spikeDps = under ? BUILDINGS[under.type].damage : undefined;
    if (spikeDps) passive += spikeDps * dt;
    if (passive > 0) {
      m.fxAcc += passive;
      const show = m.fxAcc >= 5 || m.hp - passive <= 0;
      damageMonster(game, m, passive, undefined, false);
      if (show) {
        game.sendNear(m.x, m.y, { t: 'fx', kind: 'dmg', x: round2(m.x), y: round2(m.y), amount: Math.round(m.fxAcc) });
        m.fxAcc = 0;
      }
      if (!game.monsters.has(m.id)) return;
    }

    let core: Building | undefined;
    if (m.raidCoreId) {
      core = world.buildings.get(m.raidCoreId);
      if (!core) m.raidCoreId = undefined; // core gone: behave like a normal monster
    }
    const aggro = core ? RAID_AGGRO : def.aggroRange;

    // Target the nearest living player in aggro range; despawn when far from everyone (raiders stay until dawn).
    let nearest = Infinity;
    let target: Player | null = null;
    let targetDist = Infinity;
    for (const p of players) {
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d < nearest) nearest = d;
      if (!p.dead && d <= aggro && d < targetDist) {
        target = p;
        targetDist = d;
      }
    }
    if (!core && nearest > DESPAWN_DIST) {
      game.monsters.delete(m.id);
      return;
    }

    if (target) {
      this.engage(m, target, targetDist, dt);
      return;
    }
    if (core) {
      this.moveTo(m, core.x + 0.5, core.y + 0.5, def.speed * dt);
      return;
    }
    this.wander(m, dt);
  }

  /** Melee the target if in reach, otherwise chase it. */
  engage(m: Monster, target: Player, dist: number, dt: number): void {
    const def = MONSTERS[m.kind];
    const dx = target.x - m.x;
    const dy = target.y - m.y;
    m.a = Math.atan2(dy, dx);
    if (dist <= PLAYER_RADIUS + monsterRadius(m.kind) + 0.4) {
      if (this.game.world.simTime >= m.nextAttack) {
        m.nextAttack = this.game.world.simTime + def.attackCooldown;
        damagePlayer(this.game, target, def.damage, { fromMonster: true });
      }
      return;
    }
    if (dist > 1e-6) this.chase(m, dx / dist, dy / dist, def.speed * dt);
  }

  /** Walks toward a point (attacking blocking buildings on the way). */
  moveTo(m: Monster, x: number, y: number, step: number): void {
    const dx = x - m.x;
    const dy = y - m.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-3) return;
    m.a = Math.atan2(dy, dx);
    this.chase(m, dx / d, dy / d, Math.min(step, d));
  }

  private wander(m: Monster, dt: number): void {
    const world = this.game.world;
    const now = world.simTime;
    if (now >= m.wanderUntil) {
      m.wanderDir = Math.random() * Math.PI * 2;
      m.wandering = Math.random() < 0.6;
      m.wanderUntil = now + 2 + Math.random() * 3;
    }
    if (!m.wandering) return;
    const step = MONSTERS[m.kind].speed * 0.3 * dt;
    const dx = Math.cos(m.wanderDir) * step;
    const dy = Math.sin(m.wanderDir) * step;
    const res = moveCircle(world, m.x, m.y, dx, dy, monsterRadius(m.kind), true);
    if (Math.hypot(res.x - m.x, res.y - m.y) < step * 0.5) m.wanderUntil = now; // bumped into something: pick a new direction
    m.x = res.x;
    m.y = res.y;
    m.a = m.wanderDir;
  }

  /** Moves toward (ux, uy); attacks a blocking building ahead, or steers around trees / water. */
  chase(m: Monster, ux: number, uy: number, step: number): void {
    const world = this.game.world;
    const now = world.simTime;
    const r = monsterRadius(m.kind);
    const steering = now < m.steerUntil;
    const [dx, dy] = steering ? rotate(ux, uy, m.steerSide * STEER_ANGLE) : [ux, uy];
    const res = moveCircle(world, m.x, m.y, dx * step, dy * step, r, true);
    const moved = Math.hypot(res.x - m.x, res.y - m.y);
    const progress = (res.x - m.x) * ux + (res.y - m.y) * uy;
    m.x = res.x;
    m.y = res.y;

    if (steering) {
      if (moved < step * 0.2) {
        // This side is blocked too: try the other one.
        m.steerSide = -m.steerSide;
        m.steerUntil = now + 0.8;
      }
      return;
    }
    if (progress >= step * 0.35) return;

    const b = this.blockingBuildingAhead(m, ux, uy);
    if (b) {
      if (now >= m.nextAttack) {
        const def = MONSTERS[m.kind];
        m.nextAttack = now + def.attackCooldown;
        damageBuilding(this.game, b, def.damage * (def.buildingMult ?? 1));
      }
      return;
    }
    m.steerSide = this.pickSide(m, ux, uy);
    m.steerUntil = now + 0.5 + Math.random() * 0.7;
  }

  private blockingBuildingAhead(m: Monster, ux: number, uy: number): Building | undefined {
    const world = this.game.world;
    const probe = monsterRadius(m.kind) + 0.45;
    const candidates: [number, number][] = [[m.x + ux * probe, m.y + uy * probe]];
    if (Math.abs(ux) > 0.2) candidates.push([m.x + Math.sign(ux) * probe, m.y]);
    if (Math.abs(uy) > 0.2) candidates.push([m.x, m.y + Math.sign(uy) * probe]);
    for (const [px, py] of candidates) {
      const b = world.buildingObjAt(Math.floor(px), Math.floor(py));
      if (b && BUILDINGS[b.type].blocksMonster) return b;
    }
    return undefined;
  }

  /** Which way to turn (+1 / -1) to get around an obstacle: the side that lets us move further. */
  private pickSide(m: Monster, ux: number, uy: number): number {
    const world = this.game.world;
    const probe = 0.6;
    const r = monsterRadius(m.kind);
    const reach = (side: number) => {
      const [dx, dy] = rotate(ux, uy, side * STEER_ANGLE);
      const res = moveCircle(world, m.x, m.y, dx * probe, dy * probe, r, true);
      return Math.hypot(res.x - m.x, res.y - m.y);
    };
    const left = reach(1);
    const right = reach(-1);
    if (Math.abs(left - right) < 0.05) return Math.random() < 0.5 ? 1 : -1;
    return left > right ? 1 : -1;
  }

  /** Pushes overlapping monsters apart so they don't stack on one spot. */
  private separate(): void {
    const world = this.game.world;
    const list = [...this.game.monsters.values()];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const ra = monsterRadius(a.kind);
        const rb = monsterRadius(b.kind);
        const minDist = ra + rb;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minDist * minDist) continue;
        const d = Math.sqrt(d2);
        const push = (minDist - d) / 2;
        // Coincident monsters: separate in a random direction.
        const ang = d < 1e-4 ? Math.random() * Math.PI * 2 : Math.atan2(dy, dx);
        const nx = Math.cos(ang) * push;
        const ny = Math.sin(ang) * push;
        const resA = moveCircle(world, a.x, a.y, -nx, -ny, ra, true);
        const resB = moveCircle(world, b.x, b.y, nx, ny, rb, true);
        a.x = resA.x;
        a.y = resA.y;
        b.x = resB.x;
        b.y = resB.y;
      }
    }
  }
}
