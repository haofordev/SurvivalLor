/**
 * Living NPCs (2026-12-21; the rules are the header of shared/npcAi.ts). One NpcAiSystem per game, owned by NpcSystem
 * (npcs.ts: dialogs and services). It keeps the live body of every NPC (position, hp, state), the settlements with
 * their threat lists and fixtures, runs the one state machine (decide), and the monsters' side of the fight against
 * settlements (monsterTick, from monsters.ts updateOne). Night raids: settlementRaids.ts.
 *
 * Inside a building an NPC has `room` (room id) and x, y are tiles of that room; `out(n)` is its place in the open world (the
 * door step). Every goal is a Spot that may lie in a room: walk() goes through the doors. Monsters never see who is inside.
 *
 * Cost control: one threat scan per settlement every NPC_AI.threatInterval; decisions every aiInterval* per NPC, spread;
 * flow fields shared per target tile (SettlementGrid), at most NPC_AI.pathsPerTick new ones per tick; settlements without
 * a player within NPC_FULL_RANGE run `simple` once a second (no monsters, no walking).
 */
import {
  FIXTURES,
  FIXTURE_FAR_REPAIR,
  FIXTURE_REPAIR_COOLDOWN,
  FIXTURE_REPAIR_RANGE,
  ITEMS,
  MONSTERS,
  NODES,
  NPC_AI,
  NPC_CORNERED_RANGE,
  NPC_FULL_LEAVE,
  NPC_FULL_RANGE,
  NPC_HEAL_BELOW,
  NPC_HEAL_COOLDOWN,
  NPC_HEAL_RANGE,
  NPC_HELP_ITEMS,
  NPC_HELP_RANGE,
  NPC_HIT_CAP,
  NPC_KILL_SHARE,
  NPC_MEDIC_DANGER,
  NPC_PURSUIT_MAX,
  NPC_RECOVER_HP,
  NPC_RECOVER_SEC,
  NPC_REGEN,
  NPC_REJOIN_HP,
  NPC_SERVICE_MIN_HP,
  NPC_TALK_RANGE,
  NPC_TRADE_HOLD_SEC,
  PLAYER_RADIUS,
  RAID_BUILDING_HITS,
  RAID_POINTS,
  VIEW_RANGE,
  canAfford,
  countItem,
  gameHour,
  guardShift,
  moveCircle,
  npcPower,
  npcRoleDef,
  parseRoom,
  raceHour,
  raidBuildingDamage,
  removeCost,
  removeItem,
  sameLayer,
  scheduleAt,
  type FixtureKind,
  type FixtureState,
  type GuardShift,
  type ItemId,
  type NpcAct,
  type NpcAiState,
  type NpcLive,
  type NpcRole,
  type NpcRoleDef,
  type PropKind,
  type ScheduleEntry,
  type SettlementAlert,
} from '../../shared/index';
import { damageMonster, damagePlayer, isBossKind, type Attacker } from './combat';
import { openPos } from './explore';
import { isCalm, isHostileTo } from './hostility';
import { GUARD_HIT_CAP, GUARD_MERCY_HP } from './factions';
import { featAdd } from './feats';
import type { Game, Session } from './game';
import { attackRate } from './monsterai';
import { isPassive, monsterRadius, type Monster } from './monsters';
import type { Player } from './players';
import { sitePlan } from './roomgen';
import { SettlementRaids } from './settlementRaids';
import { RoomGrid, SettlementGrid, planSettlements, type NpcPlaces, type Pose, type SettlementPlan, type Spot, type WalkGrid } from './settlements';
import { round2 } from './util';

/** What people do with the thing in front of them at work (missing = they stand by it). */
const PROP_ACT: Partial<Record<PropKind, NpcAct>> = {
  anvil: 'hammer', furnace: 'hammer', workbench: 'hammer', saw_table: 'hammer', machine: 'hammer',
  stove: 'tend', cauldron: 'tend', counter: 'tend', alchemy_table: 'tend', medicine_cabinet: 'tend', medical_bed: 'tend', loom: 'tend', console: 'tend', shelf: 'tend',
  shop_shelf: 'tend', crate: 'tend', barrel: 'tend', sack: 'tend', keg: 'tend', plant: 'tend', armor_stand: 'tend', weapon_rack: 'tend', hay: 'tend', locker: 'tend', wardrobe: 'tend',
  desk: 'read', map_table: 'read', bookshelf: 'read', blackboard: 'read', table: 'read',
  altar: 'cast', enchant_circle: 'cast', training_dummy: 'attack',
};
/** Outdoors, without a workplace of their own. */
const FIELD_ACT: Partial<Record<NpcRole, NpcAct>> = { farmer: 'farm' };
/** Bring goods along from one spot of the workplace to the next. */
const CARRIERS = new Set<NpcRole>(['innkeeper', 'trader', 'cook', 'alchemist', 'captain', 'farmer', 'carpenter']);
/** Seconds to sit or lie down, and to get up. */
const SETTLE_SEC = 0.4;
/** Idle people this close to each other chat. */
const CHAT_RANGE = 2.6;
/** Range checks of help / repair may lag by this much. */
const RANGE_SLACK = 0.6;
/** Seconds the attack / heal animation (NpcAct) shows after the blow. */
const ACT_SEC = 0.45;
/** Wounds close by themselves only this long after the last one. */
const REGEN_DELAY = 5;
/** Fighters leave their post for a threat this close to them, or this near outside the settlement edge. */
const ENGAGE_NEAR = 7;
const ENGAGE_EDGE = 5;
/** Beyond that only this many fighters go out to a loiterer; the others hold the entrances. */
const SORTIE = 2;
/** Archers step back from a monster this close. */
const KITE_DIST = 2.4;
const ARROW_SPEED = 14;
/** Raiders and wild monsters notice an NPC this close (a raider before a standing barricade: RAID_NPC_NEAR). */
const MONSTER_NPC_AGGRO = 7;
const RAID_NPC_NEAR = 3;
/** A raider that has hit nothing for this long gives up and leaves. */
const RAID_PATIENCE = 40;
/** Repair work: this close to the fixture's centre. */
const WORK_REACH = 1.5;
/** Alerts and fixtures are pushed to clients this often. */
const SYNC_SEC = 0.5;
/** Seconds a patrolling guard looks around at each point of the loop. */
const PATROL_PAUSE = 2;
/** Seconds at one spot of the workplace / gate, and the order of the spots (0 = the main one). */
const SPOT_SEC = 20;
const WORK_ROUND = [0, 0, 1, 0, 0, 2];
/** Close enough to a door (exit tile, door step) to go through. */
const DOOR_REACH = 0.4;
/** From this many fighters on one target, the next one prefers another target. */
const CROWD = 2;

export interface Fixture {
  id: string;
  loc: string;
  kind: FixtureKind;
  /** Tile. */
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

/** The live body of one NPC. */
export interface Npc {
  id: string;
  role: NpcRole;
  /** Guards: their rest hours. */
  shift?: GuardShift;
  def: NpcRoleDef;
  places: NpcPlaces;
  set: Settlement;
  /** Inside this room (st_…); x, y are its tiles then. */
  room?: string;
  x: number;
  y: number;
  a: number;
  hp: number;
  maxHp: number;
  state: NpcAiState;
  act?: NpcAct;
  /** simTime when `act` ends (0 = lasts until the state changes). */
  actUntil: number;
  /** DEAD: gets up at this simTime. */
  downUntil: number;
  nextAi: number;
  nextAttack: number;
  nextHeal: number;
  lastHurt: number;
  /** COMBAT of a guard against a hostile player (factions.ts foeOf). */
  foe?: Player;
  /** COMBAT target; HEAL patient; REPAIR fixture. */
  target?: Monster;
  patient?: { npc?: Npc; player?: Player };
  fixture?: Fixture;
  goal?: Spot;
  /** On a bed or chair: x, y slide from the free tile `from` onto it (k 0..1). */
  seat?: { pose: Pose; from: { x: number; y: number }; k: number };
  run: boolean;
  /** Fighter falling back until NPC_REJOIN_HP. */
  retreating: boolean;
  /** After an emergency: RETURN_HOME until back at the scheduled spot. */
  returning: boolean;
  /** TRADE: held for this player until then. */
  talkKey?: string;
  talkUntil: number;
  patrolI: number;
  pauseUntil: number;
  stuck: number;
}

export interface Settlement {
  id: string;
  plan: SettlementPlan;
  grid: SettlementGrid;
  npcs: Npc[];
  fixtures: Fixture[];
  /** Living hostile monsters near (the one shared scan). */
  threats: Monster[];
  alertUntil: number;
  nextScan: number;
  nextSimple: number;
  /** Fully simulated (a player near, or a raid). */
  full: boolean;
  hidden: boolean;
}

interface NpcSave {
  v: 1;
  /** NPC id → [hp fraction, downUntil simTime (0 = up)]; only hurt ones. */
  npcs: Record<string, [number, number]>;
  /** Fixture id → hp fraction; only damaged ones. */
  fx: Record<string, number>;
  raids: unknown;
}

export class NpcAiSystem {
  readonly settlements: Settlement[] = [];
  readonly byId = new Map<string, Npc>();
  readonly fixtures = new Map<string, Fixture>();
  readonly raids: SettlementRaids;
  private day: number;
  private paths = 0;
  private syncAcc = 0;
  private readonly dirty = new Set<Fixture>();
  private readonly rooms = new Map<string, RoomGrid>();
  private readonly sentAlerts = new WeakMap<Session, Map<string, string>>();
  private readonly nextRepair = new WeakMap<Player, number>();
  /** Measurement (tests): AI decisions taken. */
  decisions = 0;

  constructor(private readonly game: Game) {
    const world = game.world;
    this.day = world.day;
    const power = npcPower(world.day);
    for (const plan of world.atlas ? planSettlements(world) : []) {
      // A few trees / rocks stand on the rim of a clearing: gone, so posts, entrances and fixtures stay reachable.
      // (Nodes never grow back inside a settlement's no-build circle.)
      const R = plan.r + 1;
      for (let y = Math.floor(plan.cy - R); y <= plan.cy + R; y++) {
        for (let x = Math.floor(plan.cx - R); x <= plan.cx + R; x++) {
          const node = Math.hypot(x + 0.5 - plan.cx, y + 0.5 - plan.cy) <= R ? world.nodeObjAt(x, y) : undefined;
          if (node && NODES[node.kind].blocks) world.removeNode(node);
        }
      }
      const set: Settlement = {
        id: plan.loc.id,
        plan,
        grid: new SettlementGrid(world, plan.cx, plan.cy, plan.r),
        npcs: [],
        fixtures: plan.fixtures.map((f) => ({ ...f, loc: plan.loc.id, hp: FIXTURES[f.kind].hp * power, maxHp: FIXTURES[f.kind].hp * power })),
        threats: [],
        alertUntil: -Infinity,
        nextScan: 0,
        nextSimple: 0,
        full: false,
        hidden: false,
      };
      const roles = plan.npcs.map((o) => o.site.role);
      let guards = 0;
      plan.npcs.forEach((places, i) => {
        const { site } = places;
        const def = npcRoleDef(site.role, site.race);
        const n: Npc = {
          id: site.id, role: site.role, ...(site.role === 'guard' ? { shift: guardShift(guards++, roles) } : {}), def, places, set, x: site.x, y: site.y, a: site.a,
          hp: def.hp * power, maxHp: def.hp * power, state: 'IDLE', actUntil: 0, downUntil: 0,
          nextAi: world.simTime + (i / plan.npcs.length) * NPC_AI.aiIntervalCalm, // spread over the interval
          nextAttack: 0, nextHeal: 0, lastHurt: -Infinity, run: false, retreating: false, returning: false, talkUntil: 0,
          patrolI: places.patrolFrom, pauseUntil: 0, stuck: 0,
        };
        set.npcs.push(n);
        this.byId.set(n.id, n);
        this.place(n, this.entry(n));
      });
      for (const f of set.fixtures) this.fixtures.set(f.id, f);
      this.settlements.push(set);
    }
    this.raids = new SettlementRaids(game, this);
  }

  // ---------------------------------------------------------------- Save

  load(raw: unknown): void {
    const d = raw as Partial<NpcSave> | undefined;
    if (!d || typeof d !== 'object') return;
    const frac = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null);
    for (const [id, v] of Object.entries(d.npcs ?? {})) {
      const n = this.byId.get(id);
      const f = Array.isArray(v) ? frac(v[0]) : null;
      if (!n || f === null) continue;
      n.hp = n.maxHp * f;
      if (n.hp > 0) continue;
      n.state = 'DEAD';
      n.act = 'down';
      if (n.goal) this.put(n, n.goal); // beside the bed, not in it
      n.goal = undefined;
      const until = typeof v[1] === 'number' && Number.isFinite(v[1]) ? v[1] : 0;
      n.downUntil = Math.min(until, this.now + NPC_RECOVER_SEC);
    }
    for (const [id, v] of Object.entries(d.fx ?? {})) {
      const fx = this.fixtures.get(id);
      const f = frac(v);
      if (fx && f !== null) fx.hp = fx.maxHp * f;
    }
    this.raids.load(d.raids);
  }

  toSave(): NpcSave {
    const f4 = (v: number) => Math.round(v * 1e4) / 1e4;
    const npcs: NpcSave['npcs'] = {};
    for (const n of this.byId.values()) if (n.hp < n.maxHp) npcs[n.id] = n.state === 'DEAD' ? [0, Math.round(n.downUntil)] : [Math.max(1e-4, f4(n.hp / n.maxHp)), 0];
    const fx: NpcSave['fx'] = {};
    for (const f of this.fixtures.values()) if (f.hp < f.maxHp) fx[f.id] = f4(f.hp / f.maxHp);
    return { v: 1, npcs, fx, raids: this.raids.toSave() };
  }

  // ---------------------------------------------------------------- Rooms

  /** The walking map of a room, made on first use. */
  private roomGrid(room: string): RoomGrid {
    let g = this.rooms.get(room);
    if (!g) {
      const { atlas, seed } = this.game.world;
      const id = parseRoom(room);
      const site = id?.kind === 'site' ? atlas.siteById.get(id.building) : undefined;
      const plan = site && sitePlan(atlas, site.id, seed);
      if (!plan) throw new Error(`no site room ${room}`);
      this.rooms.set(room, (g = new RoomGrid(room, site.id, plan, site.apron)));
    }
    return g;
  }

  private gridOf(n: Npc): WalkGrid {
    return n.room ? this.roomGrid(n.room) : n.set.grid;
  }

  /** The open-world place of an NPC or a spot: the door step when it is inside. */
  out(o: Spot): { x: number; y: number } {
    return o.room ? this.roomGrid(o.room).apron : o;
  }

  /** Zone of sendNear for the map an NPC is on. */
  zoneOf(n: Npc): string | undefined {
    return n.room && this.roomGrid(n.room).zone;
  }

  /** Id of the site building an NPC is in. */
  siteOf(n: Npc): string | undefined {
    return n.room && this.roomGrid(n.room).site;
  }

  /** Distance on the same map; Infinity when one of them is behind a door. */
  private gap(n: Npc, o: Spot): number {
    const p = n.seat?.from ?? n; // on furniture: measured from the tile next to it
    return n.room === o.room ? Math.hypot(o.x - p.x, o.y - p.y) : Infinity;
  }

  private put(n: Npc, at: Spot): void {
    n.seat = undefined;
    n.room = at.room;
    n.x = at.x;
    n.y = at.y;
  }

  // ---------------------------------------------------------------- Queries

  private get now(): number {
    return this.game.world.simTime;
  }

  get hour(): number {
    return gameHour(this.game.world.t, this.game.dayFraction) % 24;
  }

  entry(n: Npc): ScheduleEntry {
    return scheduleAt(n.role, this.hour, n.shift, n.places.site.race);
  }

  settlementAt(loc: string): Settlement | undefined {
    return this.settlements.find((s) => s.id === loc);
  }

  /** The settlement is in danger (threats now, or fewer than calmSec ago). */
  alerted(s: Settlement): boolean {
    return this.now < s.alertUntil;
  }

  fixtureOf(s: Settlement, kind: FixtureKind): Fixture | undefined {
    return s.fixtures.find((f) => f.kind === kind);
  }

  /**
   * Why NPC `id` cannot help now (Vietnamese), or null. `service` false = only talking / quest turn-in: refused just
   * while it is down, fighting or running. The medic treats people at night and during an attack.
   */
  block(id: string, service: boolean): string | null {
    const n = this.byId.get(id);
    if (!n) return null;
    const { name } = n.places.site;
    if (n.state === 'DEAD') return `${name} đang gục ngã: lại gần cứu bằng băng gạc hoặc thuốc`;
    if (n.state === 'COMBAT') return `${name} đang chiến đấu, chờ dẹp xong quái`;
    if (n.state === 'FLEE') return `${name} đang chạy trốn quái, chờ yên ổn đã`;
    if (!service) return null;
    const away = this.game.diplomacy?.away(id);
    if (away) return `${name} đang làm khách ở ${n.set.plan.loc.name}, khoảng ${Math.max(1, Math.ceil(away.until - this.game.diplomacy.when))} ngày nữa mới về`;
    if (n.hp < n.maxHp * NPC_SERVICE_MIN_HP) return `${name} bị thương nặng, cần được chữa trước`;
    const kind: FixtureKind | null = n.role === 'smith' ? 'forge' : n.role === 'medic' ? 'infirmary' : n.role === 'trader' ? 'storehouse' : null;
    const fx = kind && this.fixtureOf(n.set, kind);
    if (fx && fx.hp <= 0) return `${FIXTURES[fx.kind].icon} ${FIXTURES[fx.kind].name} đã bị phá: sửa lại thì ${name} mới làm việc được`;
    if (n.role === 'medic') return null;
    if (this.alerted(n.set)) return `Có quái quanh đây, ${name} tạm nghỉ tới khi yên ổn`;
    if ((n.role === 'trader' || n.role === 'smith') && this.entry(n).state === 'REST') {
      const late = raceHour(6, n.places.site.race) !== 6; // nocturnal peoples keep shop at night
      return late ? `${name} nghỉ ban ngày, mở cửa lại lúc 18:00` : `${name} nghỉ đêm, mở cửa lại lúc 06:00`;
    }
    return null;
  }

  /** The player deals with this NPC (dialog, shop, service, quest): it stands still, facing them (TRADE). */
  hold(id: string, p: Player): void {
    const n = this.byId.get(id);
    if (!n || n.state === 'DEAD') return;
    n.talkKey = p.key;
    n.talkUntil = this.now + NPC_TRADE_HOLD_SEC;
    n.nextAi = Math.min(n.nextAi, this.now);
  }

  /** NpcLive of every NPC p can see: in a room those inside it, outdoors those within VIEW_RANGE at places p knows. */
  liveFor(p: Player): NpcLive[] {
    const out: NpcLive[] = [];
    if (p.dungeon) return this.inRoom(p.dungeon.id).map((n) => this.live(n));
    for (const s of this.settlements) {
      if (s.hidden || Math.hypot(s.plan.cx - p.x, s.plan.cy - p.y) > s.plan.r + NPC_PURSUIT_MAX + VIEW_RANGE || !this.game.layers.sees(p, { x: s.plan.cx, y: s.plan.cy })) continue;
      if (!this.game.explore.knows(p, s.id)) continue;
      for (const n of s.npcs) if (!n.room && Math.hypot(n.x - p.x, n.y - p.y) <= VIEW_RANGE) out.push(this.live(n));
    }
    if (this.game.diplomacy) out.push(...this.game.diplomacy.liveFor(p));
    return out;
  }

  /** The NPCs in a room. */
  inRoom(room: string): Npc[] {
    const id = parseRoom(room);
    const site = id?.kind === 'site' ? this.game.world.atlas.siteById.get(id.building) : undefined;
    const s = site && this.settlementAt(site.loc);
    return s && !s.hidden ? s.npcs.filter((n) => n.room === room) : [];
  }

  live(n: Npc): NpcLive {
    const held = this.held(n);
    return {
      id: n.id, x: round2(n.x), y: round2(n.y), a: round2(n.a), st: n.state, ...(n.act ? { act: n.act } : {}), ...(n.seat && n.seat.k >= 0.5 ? { on: n.seat.pose.k } : {}),
      hp: Math.ceil(n.hp), maxHp: Math.round(n.maxHp), ...(held ? { held } : {}),
    };
  }

  private held(n: Npc): ItemId | null {
    if (n.state === 'COMBAT' || (n.def.fighter && (n.state === 'PATROL' || n.state === 'ALERT'))) return n.def.weapon.item;
    if (n.state === 'REPAIR' || (n.state === 'WORK' && (n.role === 'smith' || n.role === 'engineer' || n.role === 'carpenter'))) return 'stone_axe';
    return null;
  }

  fixtureState(f: Fixture): FixtureState {
    return { id: f.id, loc: f.loc, kind: f.kind, x: f.x, y: f.y, hp: Math.max(0, Math.ceil(f.hp)), maxHp: Math.round(f.maxHp) };
  }

  // ---------------------------------------------------------------- Clients

  /** The fixtures `p` knows on their layer (one location, or all): right after a welcome / locationFound. */
  sendFixtures(s: Session, p: Player, loc?: string): void {
    const list = [...this.fixtures.values()].filter((f) => (!loc || f.loc === loc) && this.game.layers.sees(p, f) && this.game.explore.knows(p, f.loc)).map((f) => this.fixtureState(f));
    if (list.length) this.game.send(s, { t: 'fixtures', list });
    if (!loc) this.sentAlerts.delete(s); // a new welcome: the client starts without alerts
  }

  private alertOf(s: Settlement): SettlementAlert | null {
    if (s.hidden) return null;
    const base = { loc: s.id, name: s.plan.loc.name, x: round2(s.plan.cx), y: round2(s.plan.cy) };
    const raid = this.raids.at(s.id);
    if (raid) return { ...base, kind: 'raid', left: this.raids.left(raid), total: raid.total };
    if (!s.threats.length || !this.alerted(s)) return null;
    return { ...base, kind: 'threat', left: s.threats.length, total: s.threats.length };
  }

  /** Changed fixtures to those who know the place; alerts to the players near (null when over or left behind). */
  private sync(): void {
    const game = this.game;
    const alerts = this.settlements.map((s) => ({ s, a: this.alertOf(s) }));
    for (const ses of game.sessions.values()) {
      const p = ses.player;
      if (!ses.inWorld || !p || p.dungeon) continue;
      if (this.dirty.size) {
        const list = [...this.dirty].filter((f) => game.layers.sees(p, f) && game.explore.knows(p, f.loc)).map((f) => this.fixtureState(f));
        if (list.length) game.send(ses, { t: 'fixtures', list });
      }
      let sent = this.sentAlerts.get(ses);
      if (!sent) this.sentAlerts.set(ses, (sent = new Map()));
      for (const { s, a } of alerts) {
        const alert = a && Math.hypot(p.x - s.plan.cx, p.y - s.plan.cy) <= s.plan.r + NPC_FULL_RANGE && game.layers.sees(p, { x: s.plan.cx, y: s.plan.cy }) ? a : null;
        const sig = alert ? `${alert.kind}${alert.left}/${alert.total}` : '';
        if ((sent.get(s.id) ?? '') === sig) continue;
        sent.set(s.id, sig);
        game.send(ses, { t: 'settlementAlert', loc: s.id, alert });
      }
    }
    this.dirty.clear();
  }

  // ---------------------------------------------------------------- Tick

  /** For the developer overlay. */
  stats(): { all: number; full: number } {
    let all = 0;
    let full = 0;
    for (const s of this.settlements) {
      all += s.npcs.length;
      if (s.full) full += s.npcs.length;
    }
    return { all, full };
  }

  update(dt: number): void {
    if (!this.settlements.length) return;
    const game = this.game;
    const now = this.now;
    this.paths = 0;
    if (game.world.day !== this.day) this.rescale();
    const players = game.allPlayers().map(openPos).filter((p) => p !== null);
    for (const s of this.settlements) {
      const hidden = !!game.events?.npcHidden(s.id);
      if (hidden !== s.hidden) {
        s.hidden = hidden;
        s.threats = [];
        s.alertUntil = -Infinity;
        for (const n of s.npcs) if (n.state !== 'DEAD') this.place(n, this.entry(n));
      }
      if (hidden) continue;
      if (now >= s.nextScan) {
        s.nextScan = now + NPC_AI.threatInterval;
        s.full = !!this.raids.at(s.id) || players.some((p) => Math.hypot(p.x - s.plan.cx, p.y - s.plan.cy) <= s.plan.r + NPC_FULL_RANGE + (s.full ? NPC_FULL_LEAVE : 0) && sameLayer(p.x, p.y, s.plan.cx, s.plan.cy));
        if (s.full) {
          s.grid.refresh(now);
          this.scan(s);
        }
      }
      if (!s.full) {
        if (now >= s.nextSimple) {
          const sec = s.nextSimple > 0 ? Math.min(5, now - s.nextSimple + 1) : 1;
          s.nextSimple = now + 1;
          this.simple(s, sec);
        }
        continue;
      }
      s.grid.refresh(now);
      for (const n of s.npcs) this.tickNpc(n, dt);
      this.separate(s);
    }
    this.raids.update(dt);
    this.syncAcc += dt;
    if (this.syncAcc >= SYNC_SEC) {
      this.syncAcc = 0;
      this.sync();
    }
  }

  /** A new day: NPCs and fixtures grow with npcPower, keeping their hp fraction. */
  private rescale(): void {
    this.day = this.game.world.day;
    const k = npcPower(this.day);
    for (const n of this.byId.values()) {
      const f = n.hp / n.maxHp;
      n.maxHp = n.def.hp * k;
      n.hp = n.maxHp * f;
    }
    for (const f of this.fixtures.values()) {
      const q = f.hp / f.maxHp;
      f.maxHp = FIXTURES[f.kind].hp * k;
      f.hp = f.maxHp * q;
      this.dirty.add(f);
    }
  }

  /** The one threat scan of a settlement: hostile open-world monsters within NPC_AI.threatRange of its edge. */
  private scan(s: Settlement): void {
    const { cx, cy, r } = s.plan;
    const list: Monster[] = [];
    const { post } = s.plan.npcs[0]!;
    for (const m of this.game.monsters.within(cx, cy, r + NPC_AI.threatRange)) {
      if (m.leaving || m.hidden || isPassive(m) || isCalm(m, this.now)) continue;
      if (!sameLayer(m.x, m.y, cx, cy)) continue;
      // A melee monster shut off by water or rock is no danger (it would keep the place alarmed for ever).
      if (!MONSTERS[m.kind].ranged && s.grid.free(m.x, m.y) && (s.grid.field(post.x, post.y)?.[s.grid.index(m.x, m.y)] ?? 0) < 0) continue;
      list.push(m);
    }
    s.threats = list;
    if (!list.length && !this.raids.at(s.id)) return;
    const was = this.alerted(s);
    s.alertUntil = this.now + NPC_AI.calmSec;
    if (was) return;
    // The bell: everyone decides at once (spread over a few ticks).
    this.game.sendNear(cx, cy, { t: 'fx', kind: 'text', x: round2(cx), y: round2(cy - 1), text: '🔔 Có quái!' });
    s.npcs.forEach((n, i) => (n.nextAi = Math.min(n.nextAi, this.now + (i % 5) * 0.05)));
  }

  /** Far from every player: people are where the schedule says, wounds and fixtures mend slowly. */
  private simple(s: Settlement, sec: number): void {
    s.threats = [];
    s.alertUntil = -Infinity;
    for (const n of s.npcs) {
      if (n.state === 'DEAD') {
        if (this.now >= n.downUntil) this.recover(n, NPC_RECOVER_HP);
        continue;
      }
      n.hp = Math.min(n.maxHp, n.hp + n.maxHp * NPC_REGEN * sec);
      this.place(n, this.entry(n));
    }
    if (!s.npcs.some((n) => n.def.repair && n.state !== 'DEAD')) return;
    const f = worst(s.fixtures);
    if (f) this.mend(f, FIXTURE_FAR_REPAIR * npcPower(this.day) * sec);
  }

  /** Puts an NPC at its scheduled spot at once (nobody watches). */
  private place(n: Npc, e: ScheduleEntry): void {
    n.target = n.patient = n.fixture = n.foe = undefined;
    n.retreating = n.returning = n.run = false;
    n.talkUntil = 0;
    const at = this.spotOf(n, e);
    this.put(n, at);
    n.goal = at;
    n.state = e.state;
    const pose = this.poseAt(n, e);
    if (pose) {
      n.seat = { pose, from: { x: at.x, y: at.y }, k: 1 };
      [n.x, n.y, n.a] = [pose.x, pose.y, pose.a];
    } else if (at.face !== undefined) n.a = at.face;
    this.idleAct(n, e);
  }

  /** The furniture used at the spot of entry e now: sitting on the bed in the evening, in it at night, the chair in the inn. */
  private poseAt(n: Npc, e: ScheduleEntry): Pose | undefined {
    const at = n.goal;
    if (!at?.on || (at.on.k === 'bed' && e.state !== 'REST')) return undefined;
    return e.state === 'REST' && this.sitsUp(n) && at.edge ? at.edge : at.on;
  }

  /** The hour before sleep. */
  private sitsUp(n: Npc): boolean {
    const hour = raceHour(this.hour, n.places.site.race);
    return hour >= 19 && hour < 21;
  }

  /** Slides onto / off the furniture; true = busy with it, or staying there. */
  private settle(n: Npc, dt: number): boolean {
    const o = n.seat;
    if (!o) return false;
    let stay = false;
    if (n.state === 'TRADE') stay = o.pose.k === 'seat';
    else if (n.state === 'REST' || n.state === 'IDLE' || n.state === 'WORK') stay = this.poseAt(n, this.entry(n)) === o.pose;
    o.k = Math.max(0, Math.min(1, o.k + ((stay ? 1 : -1) * dt) / SETTLE_SEC));
    n.x = o.from.x + (o.pose.x - o.from.x) * o.k;
    n.y = o.from.y + (o.pose.y - o.from.y) * o.k;
    if (o.k >= 0.5) n.a = o.pose.a;
    if (stay) return true;
    n.act = undefined;
    n.actUntil = 0;
    if (o.k > 0) return true;
    n.seat = undefined;
    return false;
  }

  /** The NPC belongs to settlement `set` from now on, at its scheduled spot there (travellers.ts; nobody watches). */
  resettle(n: Npc, set: Settlement, places: NpcPlaces): void {
    n.set.npcs = n.set.npcs.filter((o) => o !== n);
    set.npcs.push(n);
    n.set = set;
    n.places = places;
    n.nextAi = this.now;
    if (n.state === 'DEAD') this.put(n, places.home);
    else this.place(n, this.entry(n));
  }

  /** The spot of a schedule entry. */
  spotOf(n: Npc, e: ScheduleEntry): Spot {
    if (e.at === 'square' && n.places.lunch) return n.places.lunch;
    if (e.at === 'patrol') {
      const loop = n.set.plan.patrol;
      return loop[n.patrolI % loop.length] ?? n.places.post;
    }
    const round = Math.floor(this.now / SPOT_SEC + n.places.patrolFrom * 1.3);
    if (e.at === 'gate') return round % 2 ? n.places.gate2 : n.places.gate;
    if (e.at !== 'work') return n.places[e.at];
    const { work } = n.places;
    return work[WORK_ROUND[round % WORK_ROUND.length]!] ?? work[0]!;
  }

  // ---------------------------------------------------------------- One NPC

  private tickNpc(n: Npc, dt: number): void {
    const now = this.now;
    if (n.state === 'DEAD') {
      if (now >= n.downUntil) {
        // Left lying the whole time by whoever was there (gods.ts taboo).
        for (const p of this.game.worldPlayers()) if (!p.dead && Math.hypot(p.x - n.x, p.y - n.y) <= 20) this.game.gods.taboo(p, 'leave_npc_down');
        this.recover(n, NPC_RECOVER_HP);
      }
      return;
    }
    const danger = this.alerted(n.set);
    if (!danger && now - n.lastHurt >= REGEN_DELAY) n.hp = Math.min(n.maxHp, n.hp + n.maxHp * NPC_REGEN * dt);
    if (n.target && !this.alive(n.target)) {
      n.target = undefined;
      n.nextAi = Math.min(n.nextAi, now);
    }
    if (now >= n.nextAi) {
      n.nextAi = now + (danger ? NPC_AI.aiIntervalAlert : NPC_AI.aiIntervalCalm);
      this.decisions++;
      this.decide(n, danger);
    }
    if (n.actUntil && now >= n.actUntil) {
      n.act = undefined;
      n.actUntil = 0;
    }
    if (this.settle(n, dt)) {
      if (n.state === 'TRADE') n.act = 'sit';
      else if (n.seat!.k >= 1) this.idleAct(n, this.entry(n));
      return;
    }
    switch (n.state) {
      case 'COMBAT':
        return n.foe ? this.arrest(n, n.foe, dt) : this.fight(n, dt);
      case 'HEAL':
        return this.heal(n, dt);
      case 'REPAIR':
        return this.repair(n, dt);
      case 'TRADE': {
        const p = n.talkKey ? this.game.players.get(n.talkKey) : undefined;
        if (p) n.a = Math.atan2(p.y - n.y, p.x - n.x);
        return;
      }
      default:
        this.follow(n, dt);
    }
  }

  private alive(m: Monster): boolean {
    return m.hp > 0 && this.game.monsters.get(m.id) === m;
  }

  private nearestThreat(s: Settlement, x: number, y: number): { m: Monster | null; d: number } {
    let best: Monster | null = null;
    let bd = Infinity;
    for (const m of s.threats) {
      if (!this.alive(m)) continue;
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return { m: best, d: bd };
  }

  private threatDist(s: Settlement, x: number, y: number): number {
    return this.nearestThreat(s, x, y).d;
  }

  /**
   * The state machine. Priority: DEAD > FLEE (retreat) > COMBAT / HEAL > FLEE (civilian) > ALERT > REPAIR > TRADE >
   * schedule. Only causes change a state: threats, hp, allies, fixtures, a customer, the clock.
   */
  private decide(n: Npc, danger: boolean): void {
    const { def } = n;
    const frac = n.hp / n.maxHp;
    n.patient = n.fixture = n.foe = undefined;
    if (danger) {
      const at = this.out(n);
      const near = this.nearestThreat(n.set, at.x, at.y);
      n.returning = n.run = true;
      if (def.fighter) return this.decideFighter(n, near.m, frac);
      n.target = undefined;
      if (def.heal) {
        n.patient = this.pickPatient(n, true, near.d <= NPC_MEDIC_DANGER);
        if (n.patient) return this.set(n, 'HEAL');
      }
      if (n.room) {
        // Behind a door: safe. Further in (not in the doorway), and wait there.
        const goal = this.shelter(n);
        this.set(n, 'ALERT', goal);
        if (this.gap(n, goal) < 0.6) n.act = 'sit';
        return;
      }
      // Cornered: a monster in arm's reach while already hiding, wedged, or fighting back.
      const goal = this.safeSpot(n);
      const there = this.gap(n, goal) < 0.6;
      if (near.m && near.d <= NPC_CORNERED_RANGE && !isBossKind(near.m.kind) && (there || n.stuck > 0.5 || n.state === 'COMBAT')) {
        n.target = near.m;
        return this.set(n, 'COMBAT');
      }
      this.set(n, there ? 'ALERT' : 'FLEE', goal);
      if (there) n.act = 'sit';
      return;
    }

    // Calm.
    n.target = undefined;
    n.run = n.retreating = false;
    n.foe = this.game.factions?.foeOf(n);
    if (n.foe) {
      n.returning = true;
      return this.set(n, 'COMBAT');
    }
    if (def.heal) {
      n.patient = this.pickPatient(n, false, false);
      if (n.patient) {
        n.returning = true;
        return this.set(n, 'HEAL');
      }
    }
    if (def.repair) {
      n.fixture = this.pickRepair(n);
      if (n.fixture) {
        n.returning = true;
        return this.set(n, 'REPAIR');
      }
    }
    if (n.talkUntil > this.now) {
      const p = n.talkKey ? this.game.players.get(n.talkKey) : undefined;
      if (p && !p.dead && p.dungeon?.id === n.room && this.game.sessionOf(p.key)?.inWorld && Math.hypot(p.x - n.x, p.y - n.y) <= NPC_TALK_RANGE + 1) {
        n.act = undefined;
        return this.set(n, 'TRADE');
      }
      n.talkUntil = 0;
    }
    const e = this.entry(n);
    const at = this.spotOf(n, e);
    const d = this.gap(n, at);
    if (d < 1.5) n.returning = false;
    this.set(n, d >= 1.5 && (n.returning || e.at === 'home' || e.at === 'safe') ? 'RETURN_HOME' : e.state, at);
  }

  private decideFighter(n: Npc, near: Monster | null, frac: number): void {
    if (n.retreating && frac >= NPC_REJOIN_HP) n.retreating = false;
    if (frac < n.def.retreatHp) n.retreating = true;
    n.target = n.retreating ? undefined : (this.pickTarget(n) ?? undefined);
    if (n.retreating) this.set(n, 'FLEE', this.refuge(n));
    else if (n.target) this.set(n, 'COMBAT');
    // Nobody worth leaving the post for: hold the entrance nearest to the danger.
    else this.set(n, 'ALERT', near ? this.gateFor(n, near) : n.places.gate);
  }

  private set(n: Npc, st: NpcAiState, goal?: Spot): void {
    if (n.state !== st) {
      n.act = undefined;
      n.actUntil = 0;
      n.stuck = 0;
    }
    n.state = st;
    n.goal = goal;
  }

  /** What an NPC at its scheduled spot is seen doing. */
  private idleAct(n: Npc, e: ScheduleEntry): void {
    let act: NpcAct | undefined;
    if (e.state === 'REST') act = !this.sitsUp(n) ? 'sleep' : n.seat ? 'sit' : undefined;
    else if (n.seat) act = Math.floor(this.now / 9 + n.places.patrolFrom) % 3 ? 'eat' : 'sit';
    else if (e.state === 'WORK') act = n.goal?.prop ? PROP_ACT[n.goal.prop] : n.room ? undefined : FIELD_ACT[n.role];
    else if (e.state === 'IDLE') act = this.chat(n);
    n.act = act;
    n.actUntil = 0;
  }

  /** Turns to the nearest other idle person: they talk. */
  private chat(n: Npc): NpcAct | undefined {
    let best: Npc | undefined;
    let bd = CHAT_RANGE;
    for (const o of n.set.npcs) {
      if (o === n || o.room !== n.room || o.state !== 'IDLE' || !o.goal || this.gap(o, o.goal) > 0.6) continue;
      const d = Math.hypot(o.x - n.x, o.y - n.y);
      if (d < bd) [bd, best] = [d, o];
    }
    if (!best) return undefined;
    n.a = Math.atan2(best.y - n.y, best.x - n.x);
    return 'talk';
  }

  /** Schedule / ALERT / FLEE walking: to the goal, then act out the entry; patrols go from point to point. */
  private follow(n: Npc, dt: number): void {
    if (!n.goal) return;
    const emergency = n.state === 'FLEE' || n.state === 'ALERT';
    if (!this.walk(n, n.goal, (emergency && n.run ? n.def.run : n.def.walk) * dt)) {
      n.act = n.state === 'WORK' && n.goal.room && n.goal.room === n.room && CARRIERS.has(n.role) ? 'carry' : undefined;
      return;
    }
    if (n.act === 'carry') n.act = undefined;
    if (emergency || n.state === 'RETURN_HOME') return;
    const e = this.entry(n);
    if (e.at === 'patrol') {
      if (!n.pauseUntil) n.pauseUntil = this.now + PATROL_PAUSE;
      else if (this.now >= n.pauseUntil) {
        const len = n.set.plan.patrol.length;
        n.pauseUntil = 0;
        n.patrolI = (n.patrolI + n.places.patrolDir + len) % len;
        n.goal = this.spotOf(n, e);
      }
      return;
    }
    const pose = this.poseAt(n, e);
    if (pose) {
      n.seat = { pose, from: { x: n.x, y: n.y }, k: 0 };
      return;
    }
    if (n.act !== undefined && e.state === 'WORK') return;
    this.idleAct(n, e);
    if (e.at === 'gate') n.a = Math.atan2(n.y - n.set.plan.cy, n.x - n.set.plan.cx); // look outward
    else if (n.act !== 'talk' && n.goal.face !== undefined) n.a = n.goal.face;
  }

  // ---------------------------------------------------------------- Choices

  private distCentre(o: { x: number; y: number }, s: Settlement): number {
    return Math.hypot(o.x - s.plan.cx, o.y - s.plan.cy);
  }

  /**
   * A fighter's target: near the settlement (never beyond the pursuit limit), close to it, to a civilian or an entrance,
   * not already crowded; the current one is kept a little longer. Bosses are left to the players.
   */
  private pickTarget(n: Npc): Monster | null {
    const s = n.set;
    const { r, gates } = s.plan;
    const at = this.out(n);
    let best: Monster | null = null;
    let bs = Infinity;
    const list = n.target && !s.threats.includes(n.target) ? [...s.threats, n.target] : s.threats;
    for (const m of list) {
      if (!this.alive(m) || m.leaving || isBossKind(m.kind)) continue;
      const out = this.distCentre(m, s);
      if (out > r + NPC_PURSUIT_MAX) continue;
      const d = Math.hypot(m.x - at.x, m.y - at.y);
      let protect = Infinity;
      for (const c of s.npcs) if (!c.def.fighter && !c.room && c.state !== 'DEAD') protect = Math.min(protect, Math.hypot(c.x - m.x, c.y - m.y));
      for (const g of gates) protect = Math.min(protect, Math.hypot(g.x - m.x, g.y - m.y));
      let others = 0;
      for (const o of s.npcs) if (o !== n && o.target === m && o.state === 'COMBAT') others++;
      if (out > r + ENGAGE_EDGE && d > ENGAGE_NEAR && m.windKey === undefined && !m.npcTarget && m !== n.target && others >= SORTIE) continue;
      const score = d + 0.6 * Math.min(protect, 20) + 4 * Math.max(0, others - CROWD + 1) - (m === n.target ? 2 : 0);
      if (score < bs) {
        bs = score;
        best = m;
      }
    }
    return best;
  }

  /** The post to hold: the fighters' gate post nearest to the danger that nobody else holds yet. */
  private gateFor(n: Npc, m: Monster): Spot {
    const { npcs } = n.set;
    let best = n.places.gate;
    let bd = Math.hypot(best.x - m.x, best.y - m.y);
    for (const { def, places } of npcs) {
      const g = places.gate;
      if (!def.fighter || g === n.places.gate) continue;
      const d = Math.hypot(g.x - m.x, g.y - m.y);
      if (d < bd - 0.5 && !npcs.some((o) => o !== n && o.goal === g && o.state === 'ALERT')) {
        bd = d;
        best = g;
      }
    }
    return best;
  }

  /** Where a wounded fighter goes: to the medic if conscious and not in danger itself, else to a safe spot. */
  private refuge(n: Npc): Spot {
    const medic = n.set.npcs.find((o) => o.def.heal && o.state !== 'DEAD');
    const at = medic && this.out(medic);
    if (medic && at && this.threatDist(n.set, at.x, at.y) > NPC_MEDIC_DANGER) {
      const { x, y, room } = this.gap(n, medic) <= NPC_HEAL_RANGE - 1 ? n : medic;
      return { x, y, room };
    }
    return this.safeSpot(n);
  }

  /** Where to sit out an alarm inside the building n is in: its own place, the one it is going to, or a free one. */
  private shelter(n: Npc): Spot {
    const { npcs } = n.set;
    const free = (p: Spot) => p.room === n.room && !npcs.some((o) => o !== n && o.goal === p && o.state === 'ALERT');
    const own = [n.goal, n.places.safe].find((p) => p && free(p));
    return own ?? npcs.flatMap((o) => [o.places.home, ...o.places.work]).find(free) ?? { x: n.x, y: n.y, room: n.room };
  }

  /** The best safe spot now: near, far from every threat, nobody else hiding there; the current one is kept while it is safe. */
  private safeSpot(n: Npc): Spot {
    const s = n.set;
    const cur = n.goal && s.plan.safe.includes(n.goal) ? n.goal : null;
    const hiding = (o: Npc) => o.state === 'FLEE' || o.state === 'ALERT';
    const door = cur && this.out(cur);
    if (cur && hiding(n) && this.threatDist(s, door!.x, door!.y) > 3) return cur;
    const from = this.out(n);
    let best = n.places.safe;
    let bs = Infinity;
    for (const p of s.plan.safe) {
      // One person per spot.
      const at = this.out(p);
      const td = this.threatDist(s, at.x, at.y);
      const taken = s.npcs.some((o) => o !== n && o.goal === p && hiding(o));
      const score = Math.hypot(at.x - from.x, at.y - from.y) - 1.5 * Math.min(8, td) + (td < 3 ? 12 : 0) + (taken ? 1000 : 0) - (p === cur ? 2 : 0);
      if (score < bs) {
        bs = score;
        best = p;
      }
    }
    return best;
  }

  /**
   * The medic's patient: the most hurt first (lowest hp fraction). Fallen allies count when no hostile is near them.
   * Players only while the settlement is in danger (its defenders). A threatened medic only treats who is in reach.
   */
  private pickPatient(medic: Npc, danger: boolean, threatened: boolean): Npc['patient'] {
    const s = medic.set;
    let best: Npc['patient'];
    let bf = NPC_HEAL_BELOW;
    const ok = (o: Spot, down: boolean) => {
      const at = this.out(o);
      if (this.distCentre(at, s) > s.plan.r + NPC_AI.threatRange) return false;
      if (!down && this.gap(medic, o) <= NPC_HEAL_RANGE) return true;
      return !threatened && (!danger || this.threatDist(s, at.x, at.y) > NPC_MEDIC_DANGER);
    };
    for (const o of s.npcs) {
      const f = o.hp / o.maxHp;
      if (f >= bf || !ok(o, o.state === 'DEAD')) continue;
      bf = f;
      best = { npc: o };
    }
    if (danger) {
      for (const p of this.game.worldPlayers()) {
        const f = p.hp / p.eff.maxHp;
        if (p.dead || f >= bf || !ok({ x: p.x, y: p.y }, false)) continue;
        bf = f;
        best = { player: p };
      }
    }
    return best;
  }

  /** Repairs wait until the danger is over: engineers and carpenters mend the worst fixture first, the smith only the forge. */
  private pickRepair(n: Npc): Fixture | undefined {
    if (n.hp < n.maxHp * NPC_SERVICE_MIN_HP) return undefined;
    return worst(n.role === 'smith' ? n.set.fixtures.filter((f) => f.kind === 'forge') : n.set.fixtures);
  }

  // ---------------------------------------------------------------- Actions

  private fight(n: Npc, dt: number): void {
    const m = n.target;
    if (!m) return;
    const s = n.set;
    const now = this.now;
    const w = n.def.weapon;
    const limit = s.plan.r + NPC_PURSUIT_MAX;
    if (m.leaving || this.distCentre(m, s) > limit) {
      n.target = undefined;
      n.nextAi = now;
      return;
    }
    if (n.room) {
      this.walk(n, { x: m.x, y: m.y }, n.def.run * dt); // out through the door first
      return;
    }
    const d = Math.hypot(m.x - n.x, m.y - n.y);
    const reach = w.range + monsterRadius(m.kind);
    const ranged = w.range > 3;
    n.a = Math.atan2(m.y - n.y, m.x - n.x);
    if (d <= reach && (!ranged || s.grid.clear(n.x, n.y, m.x, m.y))) {
      if (now >= n.nextAttack) this.strike(n, m, d, reach, ranged);
      else if (ranged && d < KITE_DIST && d > 0.01) {
        const k = (n.def.walk * dt) / d;
        const res = moveCircle(this.game.world, n.x, n.y, (n.x - m.x) * k, (n.y - m.y) * k, PLAYER_RADIUS, true);
        if (this.distCentre(res, s) <= limit) [n.x, n.y] = [res.x, res.y];
      }
      return;
    }
    if (!n.def.fighter) {
      if (d > NPC_CORNERED_RANGE + 1) n.nextAi = now; // self-defence only: never runs after a monster
      return;
    }
    const [bx, by] = [n.x, n.y];
    this.walk(n, { x: m.x, y: m.y }, n.def.run * dt);
    if (this.distCentre(n, s) > limit) [n.x, n.y] = [bx, by];
  }

  /** A guard against an enemy of its people: runs them down and strikes, never past GUARD_MERCY_HP (factions.ts then leads them out). */
  private arrest(n: Npc, p: Player, dt: number): void {
    const game = this.game;
    const floor = p.eff.maxHp * GUARD_MERCY_HP;
    if (p.dead || p.dungeon || p.hp <= floor || !game.sessionOf(p.key)?.inWorld) {
      n.foe = undefined;
      n.nextAi = this.now;
      return;
    }
    const w = n.def.weapon;
    const d = Math.hypot(p.x - n.x, p.y - n.y);
    if (d > w.range + PLAYER_RADIUS) {
      const [bx, by] = [n.x, n.y];
      this.walk(n, { x: p.x, y: p.y }, n.def.run * dt);
      if (this.distCentre(n, n.set) > n.set.plan.r + NPC_PURSUIT_MAX) [n.x, n.y] = [bx, by];
      return;
    }
    n.a = Math.atan2(p.y - n.y, p.x - n.x);
    if (this.now < n.nextAttack) return;
    n.nextAttack = this.now + w.cooldown;
    n.act = 'attack';
    n.actUntil = this.now + ACT_SEC;
    game.sendNear(n.x, n.y, { t: 'fx', kind: 'slash', x: round2(n.x), y: round2(n.y), a: round2(n.a), r: round2(w.range) });
    p.lastCombatSim = this.now;
    damagePlayer(game, p, Math.min(w.damage * npcPower(this.day), p.eff.maxHp * GUARD_HIT_CAP, p.hp - floor + 0.01), { by: 'guard' });
  }

  private strike(n: Npc, m: Monster, d: number, reach: number, ranged: boolean): void {
    const game = this.game;
    const w = n.def.weapon;
    n.nextAttack = this.now + w.cooldown;
    n.act = ranged ? 'shoot' : 'attack';
    n.actUntil = this.now + ACT_SEC;
    const dmg = Math.max(1, Math.round(w.damage * npcPower(this.day)));
    if (!ranged) {
      game.sendNear(n.x, n.y, { t: 'fx', kind: 'slash', x: round2(n.x), y: round2(n.y), a: round2(n.a), r: round2(w.range) });
      damageMonster(game, m, dmg, { npc: n.id }, true, false, { elem: 'physical', raw: true, from: n });
      return;
    }
    const dur = d / ARROW_SPEED;
    game.sendNear(n.x, n.y, { t: 'fx', kind: 'arrow', x: round2(n.x), y: round2(n.y), x2: round2(m.x), y2: round2(m.y), dur: round2(dur) });
    game.projectiles.add(dur, () => {
      if (this.alive(m) && Math.hypot(m.x - n.x, m.y - n.y) <= reach + 3) damageMonster(game, m, dmg, { npc: n.id }, true, false, { elem: 'physical', raw: true, from: n });
    });
  }

  private heal(n: Npc, dt: number): void {
    const now = this.now;
    const player = n.patient?.player;
    const ally = n.patient?.npc;
    const t = player ?? ally;
    if (!t || (player && (player.dead || player.dungeon))) {
      n.nextAi = now;
      return;
    }
    const at: Spot = { x: t.x, y: t.y, room: ally?.room };
    const d = this.gap(n, at);
    if (d > NPC_HEAL_RANGE * 0.9) {
      this.walk(n, at, n.def.run * dt);
      return;
    }
    if (d > 0.2) n.a = Math.atan2(t.y - n.y, t.x - n.x);
    if (now < n.nextHeal) return;
    n.nextHeal = now + NPC_HEAL_COOLDOWN;
    n.nextAi = now + 0.2;
    n.act = 'cast';
    n.actUntil = now + ACT_SEC;
    const amount = (n.def.heal ?? 0) * npcPower(this.day);
    const before = t.hp;
    if (ally?.state === 'DEAD') this.recover(ally, NPC_RECOVER_HP);
    else t.hp = Math.min(player ? player.eff.maxHp : ally!.maxHp, t.hp + amount);
    if (t.hp - before >= 1) this.game.sendNear(t.x, t.y, { t: 'fx', kind: 'heal', x: round2(t.x), y: round2(t.y), amount: Math.round(t.hp - before) }, this.zoneOf(n));
  }

  private repair(n: Npc, dt: number): void {
    const f = n.fixture;
    if (!f || f.hp >= f.maxHp) {
      n.nextAi = this.now;
      return;
    }
    const x = f.x + 0.5;
    const y = f.y + 0.5;
    if (this.gap(n, { x, y }) > WORK_REACH) {
      n.act = undefined;
      this.walk(n, { x, y }, n.def.walk * dt);
      return;
    }
    n.a = Math.atan2(y - n.y, x - n.x);
    n.act = 'hammer';
    this.mend(f, (n.def.repair ?? 0) * npcPower(this.day) * dt);
  }

  private mend(f: Fixture, hp: number): number {
    const before = f.hp;
    f.hp = Math.min(f.maxHp, f.hp + hp);
    if (Math.ceil(before) !== Math.ceil(f.hp)) this.dirty.add(f);
    return f.hp - before;
  }

  /** Back on their feet with at least `frac` of max hp, resting until the next decision. */
  private recover(n: Npc, frac: number): void {
    n.hp = Math.max(n.hp, n.maxHp * frac);
    n.state = 'REST';
    n.act = 'sit';
    n.actUntil = n.downUntil = 0;
    n.returning = true;
    n.goal = undefined;
    n.nextAi = this.now + 1;
  }

  /** Damage to an NPC (only monsters deal it). At 0 it falls (DEAD) for a while, never lost. */
  hurt(n: Npc, amount: number): number {
    if (n.state === 'DEAD' || n.room || !(amount > 0)) return 0; // nobody is hit behind a door
    const dealt = Math.min(n.hp, n.maxHp * NPC_HIT_CAP, (amount * 100) / (100 + n.def.armor));
    n.hp -= dealt;
    n.lastHurt = this.now;
    n.nextAi = Math.min(n.nextAi, this.now);
    this.game.sendNear(n.x, n.y, { t: 'fx', kind: 'dmg', x: round2(n.x), y: round2(n.y), amount: Math.max(1, Math.round(dealt)) });
    if (n.hp <= 0.01) {
      n.hp = 0;
      n.state = 'DEAD';
      n.act = 'down';
      n.actUntil = 0;
      n.downUntil = this.now + NPC_RECOVER_SEC;
      n.target = n.patient = n.fixture = n.goal = undefined;
      n.retreating = false;
      n.talkUntil = 0;
      this.game.sendNear(n.x, n.y, { t: 'fx', kind: 'text', x: round2(n.x), y: round2(n.y - 1), text: `🆘 ${n.places.site.name} gục ngã!` });
      this.raids.noteLoss(n.set.id);
    }
    return dealt;
  }

  hitFixture(f: Fixture, amount: number): void {
    if (f.hp <= 0 || !(amount > 0)) return;
    f.hp = Math.max(0, f.hp - amount);
    this.dirty.add(f);
    const x = f.x + 0.5;
    this.game.sendNear(x, f.y + 0.5, { t: 'fx', kind: 'dmg', x, y: f.y + 0.5, amount: Math.round(amount) });
    if (f.hp > 0) return;
    this.game.sendNear(x, f.y + 0.5, { t: 'fx', kind: 'text', x, y: f.y, text: `💥 ${FIXTURES[f.kind].name} bị phá!` });
    this.raids.noteLoss(f.loc);
  }

  // ---------------------------------------------------------------- Walking

  /** The point to head for from (x, y) on the way to (gx, gy): straight when the way is clear, else down a flow field. */
  private step(g: WalkGrid, x: number, y: number, gx: number, gy: number, half?: number): Spot | null {
    if (Math.hypot(gx - x, gy - y) <= 10 && g.clear(x, y, gx, gy, half)) return { x: gx, y: gy };
    if (!(g instanceof RoomGrid) && !g.has(gx, gy)) {
      if (this.paths >= NPC_AI.pathsPerTick) return null;
      this.paths++;
    }
    const f = g.field(gx, gy);
    return f && g.next(f, x, y);
  }

  /** Walks `step` tiles toward a spot, through the doors on the way; true = there. */
  private walk(n: Npc, to: Spot, step: number): boolean {
    if (n.room === to.room) return this.stride(n, to.x, to.y, step);
    const g = this.roomGrid(n.room ?? to.room!);
    const door = n.room ? g.exit : g.apron;
    this.stride(n, door.x, door.y, step);
    if (Math.hypot(door.x - n.x, door.y - n.y) < DOOR_REACH) this.put(n, n.room ? g.apron : g.exit);
    return false;
  }

  /** Walks `step` tiles toward (gx, gy) of the map n is on; true = there. */
  private stride(n: Npc, gx: number, gy: number, step: number): boolean {
    const d0 = Math.hypot(gx - n.x, gy - n.y);
    if (d0 < 0.12) return true;
    const grid = this.gridOf(n);
    const to = this.step(grid, n.x, n.y, gx, gy) ?? (d0 < 1.5 ? { x: gx, y: gy } : null);
    if (!to || !(step > 0)) return false;
    const dx = to.x - n.x;
    const dy = to.y - n.y;
    const d = Math.hypot(dx, dy) || 1;
    const len = Math.min(step, d);
    n.a = Math.atan2(dy, dx);
    const res = moveCircle(grid.world, n.x, n.y, (dx / d) * len, (dy / d) * len, PLAYER_RADIUS, true);
    const moved = Math.hypot(res.x - n.x, res.y - n.y);
    n.x = res.x;
    n.y = res.y;
    if (moved >= len * 0.3) n.stuck = Math.max(0, n.stuck - step);
    else if ((n.stuck += step) > 1.5) {
      // Wedged on a corner: slip toward the centre of the tile it stands on (free), else of the next one.
      n.stuck = 0;
      const cx = Math.floor(n.x) + 0.5;
      const cy = Math.floor(n.y) + 0.5;
      const c = grid.free(cx, cy) ? { x: cx, y: cy } : to;
      n.x += Math.max(-0.4, Math.min(0.4, c.x - n.x));
      n.y += Math.max(-0.4, Math.min(0.4, c.y - n.y));
    }
    return Math.hypot(gx - n.x, gy - n.y) < 0.12;
  }

  /** People do not stand inside each other; who serves a customer stays put and the other one gives way. */
  private separate(s: Settlement): void {
    const MIN = 0.7;
    for (let i = 0; i < s.npcs.length; i++) {
      const a = s.npcs[i]!;
      if (a.state === 'DEAD') continue;
      for (let j = i + 1; j < s.npcs.length; j++) {
        const b = s.npcs[j]!;
        if (a.room !== b.room || a.seat || b.seat) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (b.state === 'DEAD' || Math.abs(dx) > MIN || Math.abs(dy) > MIN) continue;
        const d = Math.hypot(dx, dy);
        if (d >= MIN) continue;
        const k = Math.min(0.05, (MIN - d) / 2);
        const ka = a.state === 'TRADE' ? 0 : k;
        const kb = b.state === 'TRADE' ? 0 : k;
        const ux = d > 1e-3 ? dx / d : 1;
        const uy = d > 1e-3 ? dy / d : 0;
        const { world } = this.gridOf(a);
        const pa = moveCircle(world, a.x, a.y, -ux * ka, -uy * ka, PLAYER_RADIUS, true);
        const pb = moveCircle(world, b.x, b.y, ux * kb, uy * kb, PLAYER_RADIUS, true);
        [a.x, a.y, b.x, b.y] = [pa.x, pa.y, pb.x, pb.y];
      }
    }
  }

  // ---------------------------------------------------------------- Monsters against settlements

  /**
   * For a monster without a player or home to attack (monsters.ts updateOne, events.ts): true = handled this tick.
   * Settlement raiders (m.settleId) smash the barricade of their entrance, then go for people and fixtures inside;
   * every other hostile monster goes for an NPC it notices. Bosses and passive animals never.
   */
  monsterTick(m: Monster, dt: number): boolean {
    m.npcTarget = undefined;
    if (isBossKind(m.kind) || isPassive(m)) return false;
    const s = m.settleId ? this.settlementAt(m.settleId) : this.settlements.find((x) => x.full && !x.hidden && this.distCentre(m, x) <= x.plan.r + NPC_PURSUIT_MAX);
    if (!s || s.hidden) return false;
    if (m.settleId && this.now - (m.settleAt ??= this.now) > RAID_PATIENCE) {
      this.game.mobs.startLeaving(m, s.plan.loc); // lost, wedged, or running after somebody it never catches
      return true;
    }
    const gate = m.settleId ? this.gateBarricade(s, m) : undefined;
    const prey = this.nearestNpc(s, m, m.settleId ? (gate ? RAID_NPC_NEAR : MONSTER_NPC_AGGRO) : Math.min(MONSTER_NPC_AGGRO, MONSTERS[m.kind].aggroRange));
    if (prey) this.engage(s, m, prey, dt);
    if (prey || !m.settleId) return !!prey;
    const f = gate ?? this.nearestFixture(s, m);
    if (f) {
      this.smash(s, m, f, dt);
      return true;
    }
    // Everything wrecked: whoever still stands anywhere in the place, else leave.
    const far = this.nearestNpc(s, m, Infinity);
    if (far) this.engage(s, m, far, dt);
    else this.game.mobs.startLeaving(m, s.plan.loc);
    return true;
  }

  private nearestNpc(s: Settlement, m: Monster, range: number): Npc | null {
    let best: Npc | null = null;
    let bd = range;
    for (const n of s.npcs) {
      if (n.state === 'DEAD' || n.room || !isHostileTo(m, { npc: true, faction: n.places.site.faction }, this.now)) continue;
      const d = Math.hypot(n.x - m.x, n.y - m.y);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /** The standing barricade a raider must break first: the one nearest to where it came from. */
  private gateBarricade(s: Settlement, m: Monster): Fixture | undefined {
    if (m.settleIn) return undefined;
    if (m.settleGate === undefined) {
      const bars = s.fixtures.filter((f) => f.kind === 'barricade');
      m.settleGate = bars.sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0]?.id ?? '';
    }
    const f = this.fixtures.get(m.settleGate);
    if (f && f.hp > 0) return f;
    m.settleIn = true; // broken through: inside from now on, even if it gets repaired
    return undefined;
  }

  private nearestFixture(s: Settlement, m: Monster): Fixture | undefined {
    let best: Fixture | undefined;
    let bd = Infinity;
    for (const f of s.fixtures) {
      if (f.hp <= 0) continue;
      const d = Math.hypot(f.x + 0.5 - m.x, f.y + 0.5 - m.y) + (f.kind === 'barricade' ? 10 : 0);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    return best;
  }

  private monsterWalk(s: Settlement, m: Monster, gx: number, gy: number, dt: number): void {
    const { mobs } = this.game;
    const r = monsterRadius(m.kind);
    let to = s.grid.free(m.x, m.y) ? this.step(s.grid, m.x, m.y, gx, gy, r) : null;
    // Wide bodies (brutes) line up with the middle of the tile row before a straight step, or they catch on door posts.
    if (to && r > 0.45 && (to.x !== gx || to.y !== gy)) {
      const cx = Math.floor(m.x) + 0.5;
      const cy = Math.floor(m.y) + 0.5;
      if (to.y === cy && Math.abs(m.y - cy) > 0.03) to = { x: m.x, y: cy };
      else if (to.x === cx && Math.abs(m.x - cx) > 0.03) to = { x: cx, y: m.y };
    }
    m.ai = 'chase';
    mobs.moveTo(m, to?.x ?? gx, to?.y ?? gy, mobs.speedOf(m) * dt);
  }

  private engage(s: Settlement, m: Monster, n: Npc, dt: number): void {
    const def = MONSTERS[m.kind];
    const game = this.game;
    const d = Math.hypot(n.x - m.x, n.y - m.y);
    const hit = def.damage * m.dmgMult;
    m.npcTarget = n.id;
    m.a = Math.atan2(n.y - m.y, n.x - m.x);
    if (def.ranged && d <= def.ranged.range && s.grid.clear(m.x, m.y, n.x, n.y)) {
      m.ai = 'attack';
      if (this.now < m.nextAttack) return;
      m.nextAttack = this.now + def.attackCooldown / attackRate(m);
      const dur = d / def.ranged.speed;
      game.sendNear(m.x, m.y, { t: 'fx', kind: 'bone', x: round2(m.x), y: round2(m.y), x2: round2(n.x), y2: round2(n.y), dur: round2(dur) });
      game.projectiles.add(dur, () => this.hurt(n, hit));
      return;
    }
    const reach = PLAYER_RADIUS + monsterRadius(m.kind) + 0.4;
    if (d > reach) {
      this.monsterWalk(s, m, n.x, n.y, dt);
      return;
    }
    m.ai = 'attack';
    if (this.now >= m.nextAttack) game.mobs.startWindup(m, { key: `npc:${n.id}`, x: n.x, y: n.y }, reach, hit, def.attackCooldown, attackRate(m));
  }

  private smash(s: Settlement, m: Monster, f: Fixture, dt: number): void {
    const def = MONSTERS[m.kind];
    const x = f.x + 0.5;
    const y = f.y + 0.5;
    const reach = monsterRadius(m.kind) + 0.9;
    if (Math.hypot(x - m.x, y - m.y) > reach) {
      this.monsterWalk(s, m, x, y, dt);
      return;
    }
    m.ai = 'attack';
    m.a = Math.atan2(y - m.y, x - m.x);
    if (this.now < m.nextAttack) return;
    this.game.mobs.startWindup(m, { key: `fx:${f.id}`, x, y }, reach, raidBuildingDamage(def.damage * m.dmgMult, def.buildingMult), def.attackCooldown, attackRate(m));
  }

  /** monsters.ts tickWindup: a wind-up against an NPC or a fixture ends. False = `key` is a player's. */
  windupLands(m: Monster, key: string, reach: number, dmg: number): boolean {
    if (key.startsWith('npc:')) {
      const n = this.byId.get(key.slice(4));
      if (!n) this.game.diplomacy?.windupLands(m, key.slice(4), reach, dmg);
      if (n && !n.set.hidden && !n.room && Math.hypot(n.x - m.x, n.y - m.y) <= reach && this.hurt(n, dmg) > 0) m.settleAt = this.now;
      return true;
    }
    if (!key.startsWith('fx:')) return false;
    const f = this.fixtures.get(key.slice(3));
    if (f && Math.hypot(f.x + 0.5 - m.x, f.y + 0.5 - m.y) <= reach) {
      this.hitFixture(f, dmg);
      m.settleAt = this.now;
      if (++m.raidHits >= RAID_BUILDING_HITS) this.game.mobs.startLeaving(m, f);
    }
    return true;
  }

  // ---------------------------------------------------------------- Contributions (combat.ts)

  /** A player's damage to an open-world monster: kill credit when an NPC finishes it, raid points. */
  recordDamage(m: Monster, key: string, dealt: number): void {
    if (!(dealt > 0) || !this.settlements.length) return;
    m.hurtBy ??= new Map();
    m.hurtBy.set(key, (m.hurtBy.get(key) ?? 0) + dealt);
    this.raids.addPoints(m.settleId, key, dealt * RAID_POINTS.perDamage);
  }

  /** An NPC landed the killing blow: the player who dealt the most (≥ NPC_KILL_SHARE, alive, near) gets the kill. */
  killCredit(m: Monster): Attacker | undefined {
    let best: Player | undefined;
    let most = NPC_KILL_SHARE * m.maxHp;
    for (const [key, d] of m.hurtBy ?? []) {
      const p = this.game.players.get(key);
      if (!p || d < most || p.dead || p.dungeon || !this.game.sessionOf(key)?.inWorld || Math.hypot(p.x - m.x, p.y - m.y) > VIEW_RANGE) continue;
      most = d;
      best = p;
    }
    return best && { player: best, session: this.game.sessionOf(best.key) ?? null };
  }

  onMonsterKilled(m: Monster, key: string | undefined): void {
    if (key) this.raids.addPoints(m.settleId, key, RAID_POINTS.perKill);
  }

  // ---------------------------------------------------------------- C2S npcHelp, fixtureRepair

  handleHelp(s: Session, p: Player, m: Record<string, unknown>): void {
    const n = typeof m.id === 'string' ? this.byId.get(m.id) : undefined;
    if (!n || p.dead) return;
    const { name } = n.places.site;
    if (n.set.hidden || p.dungeon?.id !== n.room || Math.hypot(n.x - p.x, n.y - p.y) > NPC_HELP_RANGE + RANGE_SLACK) {
      this.game.toast(s, `Lại gần ${name} để giúp`, 'error');
      return;
    }
    const down = n.state === 'DEAD';
    if (!down && n.hp >= n.maxHp * 0.95) {
      this.game.toast(s, `${name} đang khỏe`);
      return;
    }
    const use = NPC_HELP_ITEMS.find((h) => countItem(p.inv, h.item) > 0);
    if (!use) {
      this.game.toast(s, `Cần ${NPC_HELP_ITEMS.map((h) => ITEMS[h.item].icon).join(' ')} để cứu ${name}`, 'error');
      return;
    }
    removeItem(p.inv, use.item, 1);
    const before = n.hp;
    if (down) this.recover(n, Math.max(NPC_RECOVER_HP, use.heal));
    else n.hp = Math.min(n.maxHp, n.hp + n.maxHp * use.heal);
    const got = n.hp - before;
    this.raids.addPoints(n.set.id, p.key, got * RAID_POINTS.perHealHp + (down ? RAID_POINTS.revive : 0));
    if (down) this.game.gods.deed(p, 'revive_npc');
    this.game.sendNear(n.x, n.y, { t: 'fx', kind: 'heal', x: round2(n.x), y: round2(n.y), amount: Math.round(got) }, this.zoneOf(n));
    this.game.toast(s, `💚 ${down ? 'Đã cứu' : 'Đã băng bó cho'} ${name} (−1 ${ITEMS[use.item].icon})`);
  }

  handleRepair(s: Session, p: Player, m: Record<string, unknown>): void {
    const f = typeof m.id === 'string' ? this.fixtures.get(m.id) : undefined;
    if (!f || p.dead || p.dungeon) return;
    const def = FIXTURES[f.kind];
    if (Math.hypot(f.x + 0.5 - p.x, f.y + 0.5 - p.y) > FIXTURE_REPAIR_RANGE + RANGE_SLACK) {
      this.game.toast(s, `Lại gần ${def.icon} ${def.name} để sửa`, 'error');
      return;
    }
    if (this.settlementAt(f.loc)?.hidden) {
      this.game.toast(s, 'Dẹp quái ở đây trước đã', 'error');
      return;
    }
    if (f.hp >= f.maxHp) {
      this.game.toast(s, `${def.icon} ${def.name} còn nguyên`);
      return;
    }
    if (this.now < (this.nextRepair.get(p) ?? 0)) return;
    if (!canAfford(p.inv, def.repair)) {
      const cost = (Object.entries(def.repair) as [ItemId, number][]).map(([it, q]) => `${q} ${ITEMS[it].icon}`).join(' ');
      this.game.toast(s, `Thiếu nguyên liệu: cần ${cost}`, 'error');
      return;
    }
    this.nextRepair.set(p, this.now + FIXTURE_REPAIR_COOLDOWN);
    removeCost(p.inv, def.repair);
    const full = def.repairHp * npcPower(this.day);
    const got = this.mend(f, full);
    featAdd(p, 'repairs', 1);
    this.raids.addPoints(f.loc, p.key, (RAID_POINTS.perRepair * got) / full);
    this.game.factions.repAdd(p, this.game.factions.at(f.x, f.y, f.loc), undefined, 'repair');
    this.game.sendNear(f.x + 0.5, f.y + 0.5, { t: 'fx', kind: 'text', x: f.x + 0.5, y: f.y, text: `🔨 +${Math.round(got)}` });
  }
}

/** The damaged fixture with the lowest hp fraction. */
function worst(list: readonly Fixture[]): Fixture | undefined {
  let best: Fixture | undefined;
  for (const f of list) if (f.hp < f.maxHp - 0.5 && (!best || f.hp / f.maxHp < best.hp / best.maxHp)) best = f;
  return best;
}
