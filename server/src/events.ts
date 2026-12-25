/**
 * World events (2026-12-18, shared/events.ts; agent W): outbreaks, roaming elites, a traveling boss and infected
 * settlements, scheduled in active world time (simTime), shown as Landmarks of kind 'event' and announced in chat.
 *
 * Hooks (one line each): game.ts (construct, update after mobs, welcome landmarks), monsters.ts updateOne
 * (monsterTick: event monsters' AI, no despawn), combat.ts damageMonster (recordDamage), npcs.ts (npcHidden).
 * Nothing here is saved: after a restart running events are gone (their monsters are not saved either), infected
 * NPCs are back, and the schedule starts over (first delays of WORLD_EVENTS).
 */
import { onSurface } from './monsters';
import { randomInt } from 'node:crypto';
import {
  MAP_H,
  TRAVEL_BOSS_LEVEL,
  rewardMult,
  MASTERY_XP,
  BOSS,
  BOSS_EVERY_DAYS,
  BOSS_FIRST_DAY,
  BOSS_RETURN_HEAL_PER_SEC,
  ELITES,
  EVENT_LEASH,
  EVENT_MIN_SHARE,
  EVENT_RETURN_SEC,
  INFECTED,
  MONSTERS,
  OUTBREAK,
  Terrain,
  WORLD_EVENTS,
  addItem,
  buildableTerrain,
  eventGap,
  isNight,
  tileBlocked,
  type Landmark,
  type MapLocation,
  type MonsterKind,
  type WorldEventKind,
} from '../../shared/index';
import { resetBossSkills, startBossSkill, tickBossSkills } from './bossSkills';
import { pickWildKind } from './ecology';
import { atlasOf, openPos } from './explore';
import type { Game } from './game';
import { log } from './log';
import { applyTier, tauntedBy } from './monsterai';
import type { Monster } from './monsters';
import type { Player } from './players';
import { BOSS_ESSENCE, giveEssence, giveScrollDrop } from './scrollDrops';
import { giveMastery } from './mastery';
import { trialAdd } from './trial';
import { baseLevel, giveSlots, levelEquipment, levelExtras } from './worldLevel';
import { talentCoins } from './talentHooks';
import { giveXp } from './xp';

interface Tile {
  x: number;
  y: number;
}

export interface WorldEvent {
  id: string;
  kind: WorldEventKind;
  name: string;
  /** Landmark position (the spot, or the first living walker). */
  x: number;
  y: number;
  startedAt: number;
  endsAt: number;
  /** Living monster ids of the event. */
  mobs: Set<string>;
  /** Monsters spawned in all, and the sum of their max HP (contributor share). */
  total: number;
  hpTotal: number;
  /** Highest level of its monsters (worldLevel.ts): rewards. */
  level: number;
  damage: Map<string, number>;
  /** Where a player last hit one of its monsters: party members together there share the reward. */
  hitAt?: { x: number; y: number };
  /** Spot the guards keep to (outbreak, infected). */
  center?: Tile;
  /** Road route (elites, boss) and the index of the route point the group walks to. */
  route?: Tile[];
  ri: number;
  /** Infected settlement location id. */
  loc?: string;
  /** Boss monster id. */
  bossId?: string;
  /** Per monster: walking back to the anchor until (simTime). */
  returning: Map<string, number>;
  /** What the last landmark sent said (resend on change). */
  sent: { x: number; y: number; left: number; at: number };
  /** Text pieces for chat. */
  from?: string;
  to?: string;
}

type EndReason = 'cleared' | 'timeout' | 'gone';

/** Friendly settlements the elites and the boss travel between. */
const ROUTE_KINDS = new Set(['city', 'town', 'village', 'camp']);
/** Route points every this many road tiles. */
const ROUTE_STEP = 3;
/** Walkers advance to the next route point within this distance. */
const ROUTE_REACH = 1.6;
/** Guards idle within this distance of their spot. */
const GUARD_IDLE = 3;
/** Landmark resend: moved this far, or every LANDMARK_SEC anyway (timer). */
const LANDMARK_MOVE = 2;
const LANDMARK_SEC = 20;
/** Boss: heals to full when nobody is within this range. */
const BOSS_CLEAR_RANGE = 25;
/** A start that found no spot is tried again this much later. */
const RETRY_SEC = 60;

function isRoad(t: number): boolean {
  return t === Terrain.Road || t === Terrain.Pavement || t === Terrain.Bridge;
}

export class EventSystem {
  readonly active = new Map<string, WorldEvent>();
  private readonly byMob = new Map<string, WorldEvent>();
  private readonly nextAt = new Map<WorldEventKind, number>();
  private nextBossDay = BOSS_FIRST_DAY;
  private seq = 1;
  /** Tests: deterministic random numbers. */
  rand: () => number = Math.random;
  /** Tests / admin: false = no automatic scheduling. */
  auto = true;

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Queries

  ofKind(kind: WorldEventKind): WorldEvent | undefined {
    for (const e of this.active.values()) if (e.kind === kind) return e;
    return undefined;
  }

  /** The event a monster belongs to. */
  eventOf(m: Monster): WorldEvent | undefined {
    return this.byMob.get(m.id);
  }

  /** NPCs of this location hide (an infected settlement). */
  npcHidden(loc: string): boolean {
    for (const e of this.active.values()) if (e.kind === 'infected' && e.loc === loc) return true;
    return false;
  }

  landmark(e: WorldEvent): Landmark {
    const now = this.game.world.simTime;
    const def = WORLD_EVENTS[e.kind];
    return {
      id: `ev_${e.id}`,
      kind: 'event',
      ev: e.kind,
      name: `${def.icon} ${e.name}`,
      x: Math.floor(e.x),
      y: Math.floor(e.y),
      active: true,
      sec: Math.max(0, Math.round(e.endsAt - now)),
      left: e.mobs.size,
      total: e.total,
    };
  }

  /** Landmarks of the running events (welcome). */
  landmarks(): Landmark[] {
    return [...this.active.values()].map((e) => this.landmark(e));
  }

  // ---------------------------------------------------------------- Tick

  update(dt: number): void {
    void dt;
    const game = this.game;
    const now = game.world.simTime;
    for (const e of [...this.active.values()]) {
      for (const id of [...e.mobs]) {
        if (!game.monsters.has(id)) {
          e.mobs.delete(id);
          this.byMob.delete(id);
          e.returning.delete(id);
        }
      }
      if (!e.mobs.size) this.end(e, 'cleared');
      else if (now >= e.endsAt) this.end(e, 'timeout');
      else if (e.route && e.ri >= e.route.length) this.end(e, 'gone');
      else this.refreshLandmark(e);
    }
    if (!this.auto) return;
    const players = game.worldPlayers().filter(onSurface);
    const n = players.length;
    for (const kind of ['outbreak', 'elites', 'infected'] as const) {
      if (this.ofKind(kind)) continue;
      let at = this.nextAt.get(kind);
      if (at === undefined) {
        at = now + eventGap(kind, n, this.rand, true);
        this.nextAt.set(kind, at);
      }
      if (n > 0 && now >= at && !this.start(kind)) this.nextAt.set(kind, now + RETRY_SEC);
    }
    if (!this.nextAt.has('boss')) this.nextAt.set('boss', now + 120);
    if (!this.ofKind('boss') && n > 0 && game.world.day >= this.nextBossDay && now >= (this.nextAt.get('boss') ?? 0)) {
      if (!this.start('boss')) this.nextAt.set('boss', now + RETRY_SEC);
    }
  }

  private refreshLandmark(e: WorldEvent): void {
    const now = this.game.world.simTime;
    if (e.route) {
      const lead = this.lead(e);
      if (lead) {
        e.x = lead.x;
        e.y = lead.y;
      }
    }
    const s = e.sent;
    if (s.left === e.mobs.size && Math.hypot(e.x - s.x, e.y - s.y) < LANDMARK_MOVE && now - s.at < LANDMARK_SEC) return;
    this.sendLandmark(e);
  }

  private sendLandmark(e: WorldEvent): void {
    e.sent = { x: e.x, y: e.y, left: e.mobs.size, at: this.game.world.simTime };
    this.game.broadcastWorld({ t: 'landmark', lm: this.landmark(e) });
  }

  private lead(e: WorldEvent): Monster | undefined {
    if (e.bossId) {
      const b = this.game.monsters.get(e.bossId);
      if (b) return b;
    }
    for (const id of e.mobs) {
      const m = this.game.monsters.get(id);
      if (m) return m;
    }
    return undefined;
  }

  // ---------------------------------------------------------------- Start

  /** Starts an event of `kind` now (admin, tests, scheduler). False = no place for it (or one is running). */
  start(kind: WorldEventKind, near?: Player): boolean {
    if (this.ofKind(kind)) return false;
    const players = this.game.worldPlayers().filter((p) => !p.dead && onSurface(p));
    const around = near ?? players[Math.floor(this.rand() * players.length)];
    let e: WorldEvent | null = null;
    if (kind === 'outbreak') e = this.startOutbreak(around, players.length);
    else if (kind === 'elites') e = this.startWalkers('elites', players.length);
    else if (kind === 'boss') e = this.startWalkers('boss', players.length);
    else e = this.startInfected(players);
    if (!e) return false;
    this.active.set(e.id, e);
    this.sendLandmark(e);
    log(`World event ${e.kind} "${e.name}" started at ${Math.floor(e.x)},${Math.floor(e.y)} with ${e.total} monsters`);
    return true;
  }

  /** Level of the traveling boss: a bit above the average player outside, WANDER_BOSS_MIN..WANDER_BOSS_MAX. */
  private bossLevel(): number {
    const ps = this.game.worldPlayers().filter(onSurface);
    const avg = ps.reduce((n, p) => n + p.level, 0) / Math.max(1, ps.length);
    return Math.round(Math.max(TRAVEL_BOSS_LEVEL[0], Math.min(TRAVEL_BOSS_LEVEL[1], avg + 2)));
  }

  private newEvent(kind: WorldEventKind, name: string, x: number, y: number, sec: number): WorldEvent {
    const now = this.game.world.simTime;
    return {
      id: `${kind}${this.seq++}`,
      kind,
      name,
      x,
      y,
      startedAt: now,
      endsAt: now + sec,
      mobs: new Set(),
      total: 0,
      level: 1,
      hpTotal: 0,
      damage: new Map(),
      ri: 0,
      returning: new Map(),
      sent: { x, y, left: -1, at: now },
    };
  }

  private adopt(e: WorldEvent, m: Monster): void {
    m.noBurn = true;
    e.mobs.add(m.id);
    e.total++;
    e.hpTotal += m.maxHp;
    e.level = Math.max(e.level, baseLevel(m));
    this.byMob.set(m.id, e);
  }

  /** Spawns one `kind` monster near (x, y) (within r) for e; `tier` forces elite / champion. */
  private spawn(e: WorldEvent, kind: MonsterKind, x: number, y: number, r: number, tier?: 'elite' | 'champion', power?: number, level?: number): Monster | null {
    let made: Monster | null = null;
    this.game.mobs.spawnAround(kind, x, y, 1, 0.5, Math.max(1, r), {
      noBurn: true,
      noTier: true,
      ...(power ? { power } : {}),
      ...(level ? { level } : {}),
      onSpawn: (m) => {
        made = m;
      },
    });
    const m = made as Monster | null;
    if (!m) return null;
    if (tier) applyTier(m, tier);
    this.adopt(e, m);
    return m;
  }

  /** A monster kind of the region at (x, y) for this time of day (zombies half the time for an outbreak). */
  private regionKind(x: number, y: number, zombies: number): MonsterKind {
    const game = this.game;
    if (this.rand() < zombies) return 'zombie';
    const night = isNight(game.world.t, game.dayFraction);
    return pickWildKind(game, x, y, night, this.rand, true) ?? 'zombie';
  }

  /** Melee kinds good for elites. */
  private eliteKind(x: number, y: number): MonsterKind {
    for (let i = 0; i < 6; i++) {
      const k = this.regionKind(x, y, 0);
      const beh = MONSTERS[k].behavior;
      if (beh !== 'ranged' && beh !== 'caster' && beh !== 'passive' && beh !== 'flyer') return k;
    }
    return this.game.world.day >= 3 ? 'corrupted_wolf' : 'wolf';
  }

  /** Far enough from every core and friendly settlement, walkable ground. */
  private wildSpotOk(x: number, y: number): boolean {
    const world = this.game.world;
    if (!world.inBounds(x, y) || !onSurface({ x, y }) || !buildableTerrain(world.terrainAt(x, y)) || tileBlocked(world, x, y, true)) return false;
    for (const c of world.byType('core')) if (Math.hypot(c.x - x, c.y - y) < OUTBREAK.homeGap) return false;
    for (const l of atlasOf(this.game)?.locations ?? []) if (l.friendly && Math.hypot(l.x - x, l.y - y) < l.r + 20) return false;
    return true;
  }

  private startOutbreak(around: Player | undefined, n: number): WorldEvent | null {
    const game = this.game;
    const world = game.world;
    if (!around) return null;
    let spot: Tile | null = null;
    let place = 'vùng hoang dã';
    // A ruin within reach first (half the time), else a wild spot OUTBREAK.dist away from the player.
    const ruins = (atlasOf(game)?.locations ?? []).filter((l) => l.kind === 'ruin' && onSurface(l) && Math.hypot(l.x - around.x, l.y - around.y) <= OUTBREAK.dist[1] * 1.5);
    if (ruins.length && this.rand() < 0.5) {
      const L = ruins[Math.floor(this.rand() * ruins.length)];
      for (let i = 0; i < 40 && !spot; i++) {
        const x = Math.floor(L.x + (this.rand() - 0.5) * L.r * 2);
        const y = Math.floor(L.y + (this.rand() - 0.5) * L.r * 2);
        if (this.wildSpotOk(x, y)) spot = { x, y };
      }
      if (spot) place = L.name;
    }
    for (let i = 0; i < 200 && !spot; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = OUTBREAK.dist[0] + this.rand() * (OUTBREAK.dist[1] - OUTBREAK.dist[0]);
      const x = Math.floor(around.x + Math.cos(a) * d);
      const y = Math.floor(around.y + Math.sin(a) * d);
      if (this.wildSpotOk(x, y)) spot = { x, y };
    }
    if (!spot) return null;
    const cx = spot.x + 0.5;
    const cy = spot.y + 0.5;
    const e = this.newEvent('outbreak', WORLD_EVENTS.outbreak.name, cx, cy, OUTBREAK.sec);
    e.center = { x: cx, y: cy };
    const count = OUTBREAK.count(Math.max(1, n));
    this.spawn(e, this.eliteKind(cx, cy), cx, cy, 2, 'elite');
    for (let i = 1; i < count; i++) this.spawn(e, this.regionKind(cx, cy, 0.5), cx, cy, 4);
    if (e.mobs.size < 2) return this.abort(e);
    e.from = place;
    game.systemChat(`🧟 Ổ dịch bùng phát ở ${place} (${spot.x}, ${spot.y})! Diệt hết ${e.total} con trong ${Math.round(OUTBREAK.sec / 60)} phút để nhận rương thưởng.`);
    void world;
    return e;
  }

  private abort(e: WorldEvent): null {
    for (const id of e.mobs) {
      this.game.monsters.delete(id);
      this.byMob.delete(id);
    }
    return null;
  }

  /** Settlements with a road tile near them. */
  private routeEnds(): { L: MapLocation; road: Tile }[] {
    const atlas = atlasOf(this.game);
    if (!atlas) return [];
    const world = this.game.world;
    const out: { L: MapLocation; road: Tile }[] = [];
    for (const L of atlas.locations) {
      if (!ROUTE_KINDS.has(L.kind) || L.hidden || L.city || !onSurface(L)) continue;
      let best: Tile | null = null;
      let bestD = Infinity;
      const R = Math.ceil(L.r + 8);
      for (let y = Math.floor(L.y) - R; y <= L.y + R; y++) {
        for (let x = Math.floor(L.x) - R; x <= L.x + R; x++) {
          if (!world.inBounds(x, y) || !isRoad(world.terrainAt(x, y))) continue;
          const d = Math.hypot(x - L.x, y - L.y);
          if (d < bestD) {
            bestD = d;
            best = { x, y };
          }
        }
      }
      if (best) out.push({ L, road: best });
    }
    return out;
  }

  /** BFS over road tiles from `from`: previous-tile array (-1 = unreached) and distances. */
  private roadBfs(from: Tile): { prev: Int32Array; dist: Int32Array } {
    const world = this.game.world;
    const w = world.w;
    const h = Math.min(world.h, MAP_H); // roads of the surface
    const n = w * h;
    const prev = new Int32Array(n).fill(-1);
    const dist = new Int32Array(n).fill(-1);
    const start = from.y * w + from.x;
    dist[start] = 0;
    const q = new Int32Array(n);
    let head = 0;
    let tail = 0;
    q[tail++] = start;
    while (head < tail) {
      const i = q[head++];
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (!world.inBounds(nx, ny) || ny >= h) continue;
        const j = ny * w + nx;
        if (dist[j] >= 0 || !isRoad(world.terrainAt(nx, ny))) continue;
        dist[j] = dist[i] + 1;
        prev[j] = i;
        q[tail++] = j;
      }
    }
    return { prev, dist };
  }

  /** A road route between two settlements at least `minLen` road tiles long (random pair, longest-ish for the boss). */
  route(minLen: number): { route: Tile[]; from: MapLocation; to: MapLocation } | null {
    const ends = this.routeEnds();
    if (ends.length < 2) return null;
    const w = this.game.world.w;
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = ends[Math.floor(this.rand() * ends.length)];
      const { prev, dist } = this.roadBfs(a.road);
      const far = ends.filter((b) => b !== a && dist[b.road.y * w + b.road.x] >= minLen);
      if (!far.length) continue;
      const b = far[Math.floor(this.rand() * far.length)];
      const path: Tile[] = [];
      for (let i = b.road.y * w + b.road.x; i >= 0; i = prev[i]) path.push({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 });
      path.reverse();
      const route = path.filter((_, k) => k % ROUTE_STEP === 0 || k === path.length - 1);
      return { route, from: a.L, to: b.L };
    }
    return null;
  }

  private startWalkers(kind: 'elites' | 'boss', n: number): WorldEvent | null {
    const game = this.game;
    const boss = kind === 'boss';
    const r = this.route(boss ? BOSS.minRoute : ELITES.minRoute);
    if (!r) return null;
    const s = r.route[0];
    const e = this.newEvent(kind, boss ? 'Chúa ổ du hành' : WORLD_EVENTS.elites.name, s.x, s.y, boss ? BOSS.sec : ELITES.sec);
    e.route = r.route;
    e.from = r.from.name;
    e.to = r.to.name;
    if (boss) {
      const m = this.spawn(e, 'nest_lord', s.x, s.y, 2, undefined, BOSS.power, this.bossLevel());
      if (!m) return this.abort(e);
      e.bossId = m.id;
      game.bannerAll('boss', '👑 Boss du hành xuất hiện!', `Chúa ổ đi từ ${r.from.name} tới ${r.to.name}`);
      game.systemChat(`👑 Một Chúa ổ đang đi trên đường từ ${r.from.name} tới ${r.to.name}. Ai góp từ 5% sát thương sẽ được thưởng.`);
      return e;
    }
    const count = ELITES.count(Math.max(1, n));
    for (let i = 0; i < count; i++) {
      const tier = game.world.day >= 4 && this.rand() < ELITES.championChance ? 'champion' : 'elite';
      this.spawn(e, this.eliteKind(s.x, s.y), s.x, s.y, 2.5, tier);
    }
    if (!e.mobs.size) return this.abort(e);
    game.systemChat(`💀 ${e.mobs.size} quái tinh anh đang đi trên đường từ ${r.from.name} tới ${r.to.name}.`);
    return e;
  }

  private startInfected(players: Player[]): WorldEvent | null {
    const game = this.game;
    const near = game.allPlayers().map(openPos).filter((p) => p !== null); // people inside its houses count too
    const atlas = atlasOf(game);
    if (!atlas) return null;
    const npcLocs = new Set(atlas.npcs.map((n) => n.loc));
    const cands = atlas.locations.filter(
      (L) =>
        (L.kind === 'village' || L.kind === 'camp') &&
        !L.city && // the peoples keep their walls
        onSurface(L) &&
        L.friendly &&
        npcLocs.has(L.id) &&
        !game.npcs.ai.raids.at(L.id) &&
        !near.some((p) => Math.hypot(p.x - L.x, p.y - L.y) < L.r + 12),
    );
    if (!cands.length) return null;
    const L = cands[Math.floor(this.rand() * cands.length)];
    const e = this.newEvent('infected', `${L.name} bị nhiễm`, L.x, L.y, INFECTED.sec);
    e.center = { x: L.x, y: L.y };
    e.loc = L.id;
    const count = INFECTED.count(Math.max(1, players.length));
    for (let i = 0; i < count; i++) {
      const tier = i < INFECTED.elites ? 'elite' : undefined;
      this.spawn(e, tier ? this.eliteKind(L.x, L.y) : this.regionKind(L.x, L.y, 0.6), L.x, L.y, Math.max(3, L.r), tier);
    }
    if (e.mobs.size < 2) return this.abort(e);
    game.systemChat(`🏚️ ${L.name} bị quái chiếm! Người dân đã trốn đi. Giải cứu (${L.x | 0}, ${L.y | 0}) để nhận thưởng.`);
    return e;
  }

  // ---------------------------------------------------------------- End, rewards

  /** Ends an event: rewards when cleared; otherwise its monsters vanish. NPCs of an infected place come back. */
  end(e: WorldEvent, reason: EndReason): void {
    const game = this.game;
    if (!this.active.delete(e.id)) return;
    for (const id of e.mobs) {
      const m = game.monsters.get(id);
      if (m) {
        game.monsters.delete(id);
        game.sendNear(m.x, m.y, { t: 'fx', kind: 'summon', x: Math.round(m.x * 100) / 100, y: Math.round(m.y * 100) / 100 });
      }
      this.byMob.delete(id);
    }
    e.mobs.clear();
    game.broadcastWorld({ t: 'landmarkGone', id: `ev_${e.id}` });
    const now = game.world.simTime;
    if (e.kind === 'boss') {
      this.nextBossDay = game.world.day + BOSS_EVERY_DAYS;
      this.nextAt.set('boss', now + 60);
    } else {
      this.nextAt.set(e.kind, now + eventGap(e.kind, game.worldPlayers().length, this.rand));
    }
    const def = WORLD_EVENTS[e.kind];
    if (reason === 'cleared') {
      const names = this.reward(e);
      game.systemChat(`✅ ${def.icon} ${e.name} đã bị dẹp${names.length ? ` bởi ${names.join(', ')}` : ''}!${e.kind === 'infected' ? ' Người dân đã quay về.' : ''}`);
    } else if (e.kind === 'infected') {
      game.systemChat(`${def.icon} Quái đã rời ${e.name.replace(' bị nhiễm', '')}. Người dân đã quay về.`);
    } else if (e.kind === 'boss') {
      game.systemChat(`👑 Chúa ổ du hành đã rời đi.`);
    } else {
      game.systemChat(`${def.icon} ${e.name} đã tan.`);
    }
    log(`World event ${e.kind} "${e.name}" ended (${reason})`);
  }

  /** Damage by a player to one of the event's monsters (combat.ts damageMonster). */
  recordDamage(m: Monster, key: string, dealt: number): void {
    const e = this.byMob.get(m.id);
    if (!e || !(dealt > 0)) return;
    e.damage.set(key, (e.damage.get(key) ?? 0) + dealt);
    e.hitAt = { x: m.x, y: m.y };
    if (e.bossId === m.id) e.hpTotal = Math.max(e.hpTotal, m.maxHp); // boss HP scales with the players around it
  }

  /** Contributors of e (≥ EVENT_MIN_SHARE of its monsters' HP), best first. */
  contributors(e: WorldEvent): string[] {
    const need = EVENT_MIN_SHARE * e.hpTotal;
    const at = e.hitAt ?? e;
    return this.game.party.shares(e.damage, need, undefined, at.x, at.y);
  }

  /** Gives every contributor its reward once; returns their display names. */
  private reward(e: WorldEvent): string[] {
    const game = this.game;
    const names: string[] = [];
    const day = game.world.day;
    const rw = e.kind === 'outbreak' ? OUTBREAK.reward : e.kind === 'elites' ? ELITES.reward : e.kind === 'boss' ? BOSS.reward : INFECTED.reward;
    for (const key of this.contributors(e)) {
      const p = game.players.get(key);
      if (!p) continue;
      names.push(p.display);
      const k = rewardMult(p.level, e.level); // level bands (worldLevel.ts)
      const xp = Math.round(rw.xp * k);
      const coins = talentCoins(p, Math.round((rw.coins[0] + randomInt(0, rw.coins[1] - rw.coins[0] + 1) + 2 * day) * k));
      let lost = addItem(p.inv, 'coin', coins) > 0;
      const parts = [`+${coins} 🟡`];
      if (e.kind === 'boss') {
        lost = addItem(p.inv, 'relic', BOSS.reward.relic) > 0 || lost;
        parts.push(`+${BOSS.reward.relic} 💎`);
        giveScrollDrop(game, p, 'nest_boss');
        giveEssence(game, p, BOSS_ESSENCE.nest);
        giveMastery(game, p, MASTERY_XP.boss);
        trialAdd(game, p, 'boss');
        game.gods.onBoss(p);
        const loot = levelExtras(p, { from: 'travel_boss' }, { source: 'travel_boss', level: e.level });
        if (Math.random() < 0.35) loot.push(levelEquipment(p, e.level, 'boss'));
        lost = giveSlots(p, loot, parts) || lost;
      } else {
        giveScrollDrop(game, p, 'treasure');
        lost = giveSlots(p, levelExtras(p, null, { source: 'champion', level: e.level }), parts) || lost;
      }
      giveXp(game, p, xp);
      parts.push(`+${xp} XP`);
      const s = game.sessionOf(key);
      if (s) {
        game.toast(s, `📦 Rương thưởng ${e.name}: ${parts.join(' ')}`);
        if (lost) game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
      }
    }
    return names;
  }

  // ---------------------------------------------------------------- Monster AI hook

  /**
   * monsters.ts updateOne: true = this tick is handled here. Event monsters never despawn, never hunt, raid or
   * leave; they keep to their spot / route (EVENT_LEASH) and fight players within their aggro range (the normal AI
   * does that when this returns false). The traveling boss runs entirely here.
   */
  monsterTick(m: Monster, dt: number, players: Player[]): boolean {
    const e = this.byMob.get(m.id);
    if (!e) return false;
    const game = this.game;
    const mobs = game.mobs;
    const now = game.world.simTime;
    m.huntKey = undefined;
    m.stalker = false;
    m.raidCoreId = undefined;
    m.leaving = undefined;
    m.packKey = undefined;
    const anchor = e.route ? e.route[Math.min(e.ri, e.route.length - 1)] : e.center ?? { x: m.x, y: m.y };
    const dA = Math.hypot(m.x - anchor.x, m.y - anchor.y);
    const isBoss = e.bossId === m.id;
    if (isBoss) {
      if (tickBossSkills(game, m, players, dt)) return true;
      if (mobs.tickWindup(m)) return true;
    }
    // Pulled too far: walk back, ignoring players for a moment (the boss heals on the way).
    const back = e.returning.get(m.id);
    if (dA > EVENT_LEASH || (back !== undefined && now < back && dA > GUARD_IDLE)) {
      if (back === undefined || now >= back) e.returning.set(m.id, now + EVENT_RETURN_SEC);
      if (isBoss) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * BOSS_RETURN_HEAL_PER_SEC * dt);
      m.ai = 'return';
      m.targetKey = undefined;
      mobs.moveTo(m, anchor.x, anchor.y, mobs.speedOf(m) * dt);
      return true;
    }
    e.returning.delete(m.id);
    const def = MONSTERS[m.kind];
    let target: Player | null = null;
    let td = Infinity;
    let anyNear = false;
    for (const p of players) {
      if (p.dead) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d <= BOSS_CLEAR_RANGE) anyNear = true;
      if (d <= def.aggroRange && d < td && !mobs.isSheltered(p)) {
        target = p;
        td = d;
      }
    }
    if (isBoss) {
      const taunt = tauntedBy(game, m, now);
      if (taunt && Math.hypot(taunt.x - m.x, taunt.y - m.y) <= def.aggroRange + 8) {
        target = taunt;
        td = Math.hypot(taunt.x - m.x, taunt.y - m.y);
      }
      if (!target) {
        if (!anyNear && m.hp < m.maxHp) {
          m.hp = m.maxHp;
          e.damage.clear();
          resetBossSkills(m);
        }
        this.walk(e, m, anchor, dA, dt);
        return true;
      }
      if (startBossSkill(game, m, target, td)) return true;
      mobs.engage(m, target, td, dt);
      return true;
    }
    if (target) return false; // the normal AI fights (archetypes, wind-ups, dashes)
    if (game.npcs.ai.monsterTick(m, dt)) return true; // an NPC of a settlement near (npcAi.ts)
    this.walk(e, m, anchor, dA, dt);
    return true;
  }

  /** Idle: walkers follow the route, guards drift back to their spot. */
  private walk(e: WorldEvent, m: Monster, anchor: Tile, dA: number, dt: number): void {
    const mobs = this.game.mobs;
    if (e.route) {
      if (dA <= ROUTE_REACH && e.ri < e.route.length) {
        e.ri++;
        if (e.ri >= e.route.length) return;
        anchor = e.route[e.ri];
      }
      m.ai = 'patrol';
      mobs.moveTo(m, anchor.x, anchor.y, mobs.speedOf(m) * 0.75 * dt);
      return;
    }
    if (dA > GUARD_IDLE) {
      m.ai = 'patrol';
      mobs.moveTo(m, anchor.x, anchor.y, mobs.speedOf(m) * 0.6 * dt);
      return;
    }
    m.ai = 'idle';
  }
}
