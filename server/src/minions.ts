/**
 * Units summoned by players (MINIONS, shared/class; engine rules in shared/class/TREE.md): limits, life, AI, monsters fighting them, auras.
 *
 * - Limits: slots MINION_BASE_SLOTS + minionMax (at most MINION_HARD_CAP slots and units), cap + minionMax per kind. A new unit replaces
 *   the oldest one (of its kind first); replaced units vanish without exploding.
 * - Stats follow the owner: max hp = spec.hp × owner max hp, damage = spec.dmg × the owner's own hit (combat.ts playerHit, so class,
 *   gear, talents, crits and statuses count once), both × (1 + UNIT_LEVEL · (skill level − 1)) and the minionDmg / minionHp passives.
 *   Hits on units go through the owner's defense and the unit's armor.
 * - AI: attack mode = monsters near the owner, defend mode = only what fights the owner or a unit; a marked monster first. Units walk like
 *   players (doors open), fly over everything when flying, and jump to the owner when far or stuck.
 * - Monsters: divert() inside their engage and monsterTick() when they have no player; never flying units in melee.
 * - Not saved; gone when the owner dies, leaves or loses the class. Mobile units change map with the owner, rooted ones stay behind.
 */
import { COMBAT_PERKS } from '../../shared/index';
import { isGuarding } from './action';
import {
  COMBAT,
  MINIONS,
  MINION_BASE_SLOTS,
  MINION_HARD_CAP,
  MONSTERS,
  SKILLS,
  STATUSES,
  addStatus,
  atRank,
  circleBlocked,
  monsterHitOnPlayer,
  moveCircle,
  pruneStatus,
  skillLevelMult,
  statusCooldownMult,
  statusDealtMult,
  statusIds,
  statusMoveMult,
  statusPower,
  statusTakenMult,
  type MinionKind,
  type MinionSpec,
  type MinionState,
  type OwnSkill,
  type PassiveMods,
  type SelfState,
  type SkillFx,
  type SkillId,
  type StatusId,
  type StatusInst,
  elementOfFx,
} from '../../shared/index';
import { damageMonster, isBossKind, playerHit } from './combat';
import { sightClear } from './dungeons';
import { isCalm } from './hostility';
import type { Game } from './game';
import { DODGE_RADIUS, attackRate, behaviorOf, type Host } from './monsterai';
import { MAX_RADIUS, isPassive, monsterRadius, type Monster } from './monsters';
import { setAuras, zoneOf, type Player } from './players';
import { monsterMapOf } from './projectiles';
import { resourceEvent } from './resource';
import { applyStatus, healPlayer, tauntTarget } from './status';
import { trialAdd } from './trial';
import { round2 } from './util';

/** Hp and damage per skill level above 1. */
export const UNIT_LEVEL = 0.18;
/** Attack mode: monsters within this of the owner; defend mode: within DEFEND_RANGE, or fighting the owner / a unit. */
const ATTACK_RANGE = 7.5;
const DEFEND_RANGE = 4;
/** A target is dropped beyond this distance from the owner. */
const TARGET_LEASH = 11;
const PICK_SEC = 0.4;
/** No way to a target for STUCK_SEC: it is ignored for IGNORE_SEC. */
const STUCK_SEC = 2;
const IGNORE_SEC = 4;
/** Mobile units farther than this jump to the owner; rooted ones farther than ROOTED_LEASH are gone. */
const JUMP_DIST = 14;
const ROOTED_LEASH = 30;
/** Following: at least this fast once farther than CATCH_UP_DIST. */
const CATCH_UP_SPEED = 5.5;
const CATCH_UP_DIST = 4;
const STEER_ANGLE = (75 * Math.PI) / 180;
const BOLT_SPEED = 10;
const MARK_SEC = 8;
/** Units count as at most this wide against walls (doors and corridors are one tile). */
const UNIT_WALL_RADIUS = 0.4;
/** Demons leave below this fraction of the owner's hp. */
const UPKEEP_MIN_HP = 0.15;
/** minionShare: only units this close take part of a hit. */
const SHARE_RANGE = 8;
const AURA_SEC = 0.5;
/** Monsters: a unit within NEAR_UNIT and closer than the player by CLOSER is attacked instead; without a player, units within IDLE_AGGRO. */
const NEAR_UNIT = 3;
const CLOSER = 1;
const IDLE_AGGRO = 5;
const MONSTER_PICK_SEC = 0.5;
const HURT_MEMORY_SEC = 4;

/** One living unit. */
export interface Minion {
  id: string;
  kind: MinionKind;
  /** Player.key of the owner. */
  owner: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** Look of the skill that called it: colour of its arrival and end. */
  fx: OwnSkill['fx'];
}

interface Unit extends Minion {
  spec: MinionSpec;
  zone?: string;
  a: number;
  atk: number;
  /** 1 + UNIT_LEVEL × (skill level − 1). */
  power: number;
  /** simTime it is gone (Infinity = until death). */
  until: number;
  nextAttack: number;
  target?: Monster;
  nextPick: number;
  /** Way to the current goal: shortest distance so far and when it last got shorter. */
  best: number;
  bestAt: number;
  ignored?: Monster;
  ignoreUntil: number;
  /** Last monster that hit it. */
  hurtBy?: string;
  hurtAt: number;
  steerSide: number;
  steerUntil: number;
  nextRefresh: number;
  status: StatusInst[];
}

/** gone = replaced, dismissed, owner away: no explosion, not a death for the class resource. */
type End = 'killed' | 'expired' | 'sacrificed' | 'gone';
type Hit = { status: StatusId; dur: number; power: number; chance?: number };

interface Squad {
  units: Unit[];
  defend: boolean;
  mark?: { m: Monster; until: number };
  /** Summoner perk (action.ts leadMinions): what the owner hit last; the units go for it and hit it harder. */
  led?: { m: Monster; until: number };
}

/** Bolt colours of ranged units by their look; missing = the plain magic bolt. */
const SKIN: Partial<Record<MinionSpec['art']['shape'], SkillFx>> = {
  elemental: 'arcane', spirit: 'spirit', wisp: 'spirit', skeleton: 'bone', demon: 'demon', dragon: 'fire', plant: 'nature', bird: 'wind', golem: 'steel',
};

export class MinionSystem {
  private readonly squads = new Map<string, Squad>();
  /** Living units per map (undefined = the open world). */
  private readonly zones = new Map<string | undefined, Unit[]>();
  private readonly byId = new Map<string, Unit>();
  private seq = 0;
  private auraAt = 0;
  /** Players with an aura on them right now. */
  private readonly blessed = new Set<Player>();

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- views

  unitsOf(p: Player): Unit[] {
    return this.squads.get(p.key)?.units ?? [];
  }

  slotsMax(p: Player): number {
    return Math.min(MINION_HARD_CAP, MINION_BASE_SLOTS + Math.floor(p.power.mods.minionMax ?? 0));
  }

  /** SelfState.minions. */
  view(p: Player): SelfState['minions'] {
    const sq = this.squads.get(p.key);
    if (!sq?.units.length && !(Object.keys(p.skills) as SkillId[]).some((id) => SKILLS[id]?.summon)) return undefined;
    return { used: used(sq?.units ?? []), max: this.slotsMax(p), ...(sq?.defend ? { defend: true } : {}) };
  }

  /** Units within `range` of (x, y) for a snapshot. */
  snapshot(zone: string | undefined, x: number, y: number, range: number): MinionState[] {
    const out: MinionState[] = [];
    const now = this.game.world.simTime;
    for (const u of this.zones.get(zone) ?? []) {
      if (Math.hypot(u.x - x, u.y - y) > range) continue;
      const owner = this.game.players.get(u.owner);
      if (!owner) continue;
      const st = statusIds(u.status, now);
      out.push({ id: u.id, kind: u.kind, owner: owner.id, x: round2(u.x), y: round2(u.y), a: round2(u.a), hp: round2(Math.max(0, u.hp / u.maxHp)), atk: u.atk, ...(st ? { st } : {}) });
    }
    return out;
  }

  // ---------------------------------------------------------------- coming and going

  summon(p: Player, d: OwnSkill, rank: number, x: number, y: number): number {
    const spec = d.summon && MINIONS[d.summon.unit];
    if (!d.summon || !spec || p.dead) return 0;
    const sq: Squad = this.squads.get(p.key) ?? { units: [], defend: false };
    this.squads.set(p.key, sq);
    const mods = p.power.mods;
    const now = this.game.world.simTime;
    const zone = zoneOf(p);
    const kindMax = spec.cap + Math.floor(mods.minionMax ?? 0);
    const sec = atRank(d.summon.sec, rank) * (1 + (mods.minionSec ?? 0));
    const want = Math.round(atRank(d.summon.count, rank));
    const fresh = new Set<Unit>();
    for (let i = 0; i < want; i++) {
      const same = sq.units.filter((u) => u.kind === spec.id);
      if (same.length >= kindMax && !this.replace(same, fresh)) break;
      let room = true;
      while (room && (used(sq.units) + spec.slots > this.slotsMax(p) + 1e-6 || sq.units.length >= MINION_HARD_CAP)) room = this.replace(sq.units, fresh);
      if (!room) break;
      const u: Unit = {
        id: `s${++this.seq}`,
        kind: spec.id,
        owner: p.key,
        fx: d.fx,
        spec,
        zone,
        ...this.spot(p, x, y, spec, i, want),
        a: p.a,
        atk: 0,
        hp: 1,
        maxHp: 1,
        power: 1 + UNIT_LEVEL * (rank - 1),
        until: sec > 0 ? now + sec : Infinity,
        nextAttack: now + 0.4,
        nextPick: now + 0.2,
        best: Infinity,
        bestAt: now,
        ignoreUntil: 0,
        hurtAt: -1e9,
        steerSide: 1,
        steerUntil: 0,
        nextRefresh: 0,
        status: [],
      };
      this.refresh(u, p, now);
      sq.units.push(u);
      this.enter(u);
      this.byId.set(u.id, u);
      fresh.add(u);
      this.game.sendNear(u.x, u.y, { t: 'fx', kind: 'summon', x: round2(u.x), y: round2(u.y), skin: u.fx }, zone);
    }
    if (spec.aura) this.auraAt = 0;
    return fresh.size;
  }

  /** Takes away the oldest of `list` that did not come with this cast; false = none. */
  private replace(list: Unit[], fresh: Set<Unit>): boolean {
    const old = list.find((u) => !fresh.has(u));
    if (old) this.end(old, 'gone');
    return !!old;
  }

  private enter(u: Unit): void {
    const list = this.zones.get(u.zone);
    if (list) list.push(u);
    else this.zones.set(u.zone, [u]);
  }

  private leave(u: Unit): void {
    const list = this.zones.get(u.zone);
    if (!list) return;
    const i = list.indexOf(u);
    if (i >= 0) list.splice(i, 1);
    if (!list.length) this.zones.delete(u.zone);
  }

  /** A unit is over: killed / expired ones explode (MinionSpec.death); every death but 'gone' counts for the class resource. */
  private end(u: Unit, why: End, blast = 0): void {
    if (this.byId.get(u.id) !== u) return;
    this.byId.delete(u.id);
    this.leave(u);
    const units = this.squads.get(u.owner)?.units;
    if (units) units.splice(units.indexOf(u), 1);
    if (u.spec.aura) this.auraAt = 0;
    const p = this.game.players.get(u.owner);
    const boom = (why === 'killed' || why === 'expired') && p && !p.dead ? u.spec.death : undefined;
    const r = boom?.radius ?? blast;
    this.game.sendNear(u.x, u.y, { t: 'fx', kind: 'minion_die', x: round2(u.x), y: round2(u.y), ...(r > 0 ? { r } : {}), skin: u.fx }, u.zone);
    if (!p || why === 'gone') return;
    if (boom) this.explode(p, u, boom.mult * u.power, boom.radius, boom.status && { status: boom.status.id, dur: boom.status.dur, power: boom.status.power });
    resourceEvent(this.game, p, 'minionDeath');
  }

  /** Dismisses every unit of `p`. */
  clear(p: Player): void {
    for (const u of [...this.unitsOf(p)]) this.end(u, 'gone');
    this.squads.delete(p.key);
  }

  /** A free spot around (x, y) in the owner's map for the i-th of n units; the owner's own place when there is none. */
  private spot(p: Player, x: number, y: number, spec: MinionSpec, i: number, n: number): { x: number; y: number } {
    const map = this.game.mapOf(p);
    const zone = zoneOf(p);
    const floor = zone === undefined ? undefined : this.game.dungeons.zoneMap(zone);
    const r = Math.min(spec.radius, UNIT_WALL_RADIUS);
    const start = p.a + (i * Math.PI * 2) / Math.max(1, n);
    for (let k = 0; k < 12; k++) {
      const d = 0.9 + spec.radius + (k >= 6 ? 1 : 0);
      const a = start + (k * Math.PI) / 3;
      const sx = x + Math.cos(a) * d;
      const sy = y + Math.sin(a) * d;
      if (!map.inBounds(Math.floor(sx), Math.floor(sy)) || circleBlocked(map, sx, sy, r, false)) continue;
      if (floor && !sightClear(floor, p.x, p.y, sx, sy)) continue;
      return { x: sx, y: sy };
    }
    return { x: p.x, y: p.y };
  }

  /** Max hp after the owner's current power (the hp fraction stays). */
  private refresh(u: Unit, p: Player, now: number): void {
    const max = Math.max(1, u.spec.hp * p.eff.maxHp * u.power * (1 + (p.power.mods.minionHp ?? 0)));
    u.hp = (u.hp / u.maxHp) * max;
    u.maxHp = max;
    u.nextRefresh = now + 1;
  }

  // ---------------------------------------------------------------- tick

  update(dt: number): void {
    const now = this.game.world.simTime;
    for (const [key, sq] of [...this.squads]) {
      const p = this.game.players.get(key);
      if (!p || p.dead || !this.game.sessionOf(key)?.inWorld) {
        for (const u of [...sq.units]) this.end(u, 'gone');
        this.squads.delete(key);
      } else if (sq.units.length) this.squadTick(p, sq, dt, now);
    }
    if (now >= this.auraAt) {
      this.auraAt = now + AURA_SEC;
      this.updateAuras();
    }
  }

  private squadTick(p: Player, sq: Squad, dt: number, now: number): void {
    const zone = zoneOf(p);
    if (sq.mark && (now >= sq.mark.until || !this.alive(sq.mark.m, zone))) sq.mark = undefined;
    if (sq.led && (now >= sq.led.until || !this.alive(sq.led.m, zone))) sq.led = undefined;
    const list = [...sq.units];
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (this.byId.get(u.id) !== u) continue;
      if (now >= u.until) {
        this.end(u, 'expired');
        continue;
      }
      if (u.zone !== zone) {
        if (u.spec.speed <= 0) {
          this.end(u, 'gone');
          continue;
        }
        this.leave(u);
        u.zone = zone;
        this.enter(u);
        this.jump(p, u, i, list.length, now);
      }
      if (now >= u.nextRefresh) this.refresh(u, p, now);
      if (u.spec.upkeep && !p.guard) {
        if (p.hp <= p.eff.maxHp * UPKEEP_MIN_HP) {
          this.end(u, 'gone');
          continue;
        }
        p.hp -= u.spec.upkeep * p.eff.maxHp * dt;
      }
      if (u.status.length) pruneStatus(u.status, now);
      this.unitTick(p, sq, u, i, list.length, dt, now);
    }
    spread(sq.units, (u, dx, dy) => this.slide(u, dx, dy));
  }

  private alive(m: Monster, zone: string | undefined): boolean {
    return m.zone === zone && m.hp > 0 && monsterMapOf(this.game, m)?.get(m.id) === m;
  }

  /** Nothing but floor between (x0, y0) and (x1, y1); always true in the open world. */
  private sight(zone: string | undefined, x0: number, y0: number, x1: number, y1: number): boolean {
    const map = zone === undefined ? undefined : this.game.dungeons.zoneMap(zone);
    return !map || sightClear(map, x0, y0, x1, y1);
  }

  private unitTick(p: Player, sq: Squad, u: Unit, i: number, n: number, dt: number, now: number): void {
    const s = u.spec;
    const away = Math.hypot(p.x - u.x, p.y - u.y);
    const rooted = s.speed <= 0;
    if (rooted && away > ROOTED_LEASH) return this.end(u, 'gone');
    if (!rooted && away > JUMP_DIST) this.jump(p, u, i, n, now);

    if (s.role === 'support') {
      if (now >= u.nextAttack) this.mend(p, u, now);
    } else {
      if (now >= u.nextPick || (u.target && !this.alive(u.target, u.zone))) {
        u.nextPick = now + PICK_SEC;
        const t = this.pick(p, sq, u, now);
        if (t !== u.target) {
          u.target = t;
          u.best = Infinity;
          u.bestAt = now;
        }
      }
      const t = u.target;
      if (t) {
        const gap = Math.hypot(t.x - u.x, t.y - u.y) - monsterRadius(t.kind);
        u.a = Math.atan2(t.y - u.y, t.x - u.x);
        if (gap <= s.range && this.sight(u.zone, u.x, u.y, t.x, t.y)) {
          u.bestAt = now;
          if (s.role === 'bomber') return this.end(u, 'killed');
          if (now >= u.nextAttack) this.attack(p, u, t, now);
          return;
        }
        if (rooted) return;
        if (gap < u.best - 0.3) {
          u.best = gap;
          u.bestAt = now;
        }
        if (now - u.bestAt < STUCK_SEC) return this.walk(u, t.x, t.y, s.speed * statusMoveMult(u.status, now) * dt, now);
        u.ignored = t;
        u.ignoreUntil = now + IGNORE_SEC;
        u.target = undefined;
        u.best = Infinity;
        u.bestAt = now;
      }
    }
    if (rooted) return;

    // Follow: a place in a half circle behind the owner.
    const row = Math.floor(i / 5);
    const a = p.a + Math.PI + ((i % 5) - Math.min(4, n - 1 - row * 5) / 2) * 0.6;
    const back = 1.5 + row * 0.8;
    const gx = p.x + Math.cos(a) * back;
    const gy = p.y + Math.sin(a) * back;
    const gap = Math.hypot(gx - u.x, gy - u.y);
    if (away <= CATCH_UP_DIST || gap < u.best - 0.3) {
      u.best = away <= CATCH_UP_DIST ? Infinity : gap;
      u.bestAt = now;
      if (gap < 0.5) return;
    } else if (now - u.bestAt > STUCK_SEC) return this.jump(p, u, i, n, now);
    const speed = away > CATCH_UP_DIST ? Math.max(CATCH_UP_SPEED, s.speed) : s.speed;
    this.walk(u, gx, gy, speed * statusMoveMult(u.status, now) * dt, now);
  }

  private jump(p: Player, u: Unit, i: number, n: number, now: number): void {
    Object.assign(u, this.spot(p, p.x, p.y, u.spec, i, n));
    u.target = undefined;
    u.best = Infinity;
    u.bestAt = now;
  }

  /** The monster `u` goes for: the marked one, else the closest its mode allows. */
  private pick(p: Player, sq: Squad, u: Unit, now: number): Monster | undefined {
    if (p.guard) return undefined; // protected time: its units keep the peace too
    const free = (m: Monster): boolean => m !== u.ignored || now >= u.ignoreUntil;
    const close = isGuarding(p); // the guard button of a summoner: everybody to me
    if (sq.mark && free(sq.mark.m)) return sq.mark.m;
    if (sq.led && !close && free(sq.led.m)) return sq.led.m;
    const rooted = u.spec.speed <= 0;
    let best: Monster | undefined;
    let bestD = Infinity;
    for (const m of rooted ? this.monsters(u.zone, u.x, u.y, u.spec.range) : this.monsters(u.zone, p.x, p.y, Math.max(TARGET_LEASH, ATTACK_RANGE))) {
      if (m.hp <= 0 || m.hidden || isPassive(m) || !free(m) || (isCalm(m, now) && m !== u.target)) continue;
      const own = Math.hypot(m.x - p.x, m.y - p.y);
      const gap = Math.hypot(m.x - u.x, m.y - u.y) - monsterRadius(m.kind);
      if (rooted ? gap > u.spec.range : own > (m === u.target ? TARGET_LEASH : ATTACK_RANGE)) continue;
      if ((sq.defend || close) && own > DEFEND_RANGE && m.windKey !== p.key && !this.fights(m, sq, now)) continue;
      const d = gap + own * 0.3 - (m === u.target ? 1 : 0);
      if (d >= bestD) continue;
      if (m !== u.target && !this.sight(u.zone, u.x, u.y, m.x, m.y) && (rooted || !this.sight(u.zone, p.x, p.y, m.x, m.y))) continue;
      best = m;
      bestD = d;
    }
    return best;
  }

  private monsters(zone: string | undefined, x: number, y: number, r: number): Monster[] {
    return (zone === undefined ? this.game.monsters : this.game.dungeons.monstersOf(zone))?.within(x, y, r + MAX_RADIUS) ?? [];
  }

  /** `m` hit one of the squad's units a moment ago. */
  private fights(m: Monster, sq: Squad, now: number): boolean {
    return sq.units.some((u) => u.hurtBy === m.id && now - u.hurtAt <= HURT_MEMORY_SEC);
  }

  // ---------------------------------------------------------------- what units do

  private attack(p: Player, u: Unit, t: Monster, now: number): void {
    const s = u.spec;
    u.nextAttack = now + s.cooldown * statusCooldownMult(u.status, now);
    u.atk++;
    if (s.role !== 'ranged') return this.strike(p, u, t);
    const dur = Math.hypot(t.x - u.x, t.y - u.y) / BOLT_SPEED;
    this.game.sendNear(u.x, u.y, { t: 'fx', kind: 'bolt', x: round2(u.x), y: round2(u.y), x2: round2(t.x), y2: round2(t.y), dur: round2(dur), ...(SKIN[s.art.shape] ? { skin: SKIN[s.art.shape] } : {}) }, u.zone);
    this.game.projectiles.add(dur, () => {
      if (!p.dead && this.alive(t, u.zone)) this.strike(p, u, t);
    });
  }

  private strike(p: Player, u: Unit, t: Monster): void {
    const s = u.spec;
    const k = s.dmg * u.power * (1 + statusPower(u.status, 'rage', this.game.world.simTime));
    const near = s.splash ? this.monstersNear(u.zone, t.x, t.y, s.splash) : [];
    this.hit(p, u, t, k, s.onHit);
    for (const m of near) if (m !== t) this.hit(p, u, m, k, s.onHit);
    resourceEvent(this.game, p, 'minionHit');
  }

  /** `k` × the owner's hit on `m` (minionDmg on top), plus a status (dots: power × the owner's hit per second). */
  private hit(p: Player, u: Unit, m: Monster, k: number, st?: Hit): void {
    if (!(k > 0) || !this.alive(m, u.zone)) return;
    const mods = p.power.mods;
    k *= 1 + (mods.minionDmg ?? 0);
    if (this.squads.get(p.key)?.led?.m === m) k *= 1 + (COMBAT_PERKS.summoner.leadMinions?.bonus ?? 0);
    // Element of the unit's look (bestiary); a frontal shield faces the unit, not its owner.
    const element = u.fx ? elementOfFx(u.fx) : 'physical';
    const h = playerHit(this.game, p, k, undefined, { target: m, element, from: u, ...(u.spec.scale === 'weapon' ? {} : { type: 'magic' as const, magicBase: true }) });
    damageMonster(this.game, m, h.amount, { player: p, session: this.game.sessionOf(p.key) ?? null }, true, h.crit, { elem: h.elem });
    if (!this.alive(m, u.zone)) {
      trialAdd(this.game, p, 'minionKill');
      return;
    }
    if (!st || (st.chance !== undefined && Math.random() >= st.chance)) return;
    const hit = h.amount / k / (h.crit ? p.power.critMult : 1);
    const power = STATUSES[st.status].kind === 'dot' ? st.power * hit * u.power * (1 + (mods.dot ?? 0)) : st.power;
    applyStatus(this.game, { kind: 'monster', m }, st.status, st.dur * (1 + (mods.statusDur ?? 0)), power, p.key);
  }

  private monstersNear(zone: string | undefined, x: number, y: number, r: number): Monster[] {
    return this.monsters(zone, x, y, r).filter((m) => m.hp > 0 && !isPassive(m) && Math.hypot(m.x - x, m.y - y) <= r + monsterRadius(m.kind) && this.sight(zone, x, y, m.x, m.y));
  }

  private explode(p: Player, u: Unit, k: number, r: number, st?: Hit): void {
    for (const m of this.monstersNear(u.zone, u.x, u.y, r)) this.hit(p, u, m, k, st);
  }

  /** Support: heals the most hurt player, or unit of its owner, within range by `dmg` × their max hp. */
  private mend(p: Player, u: Unit, now: number): void {
    const s = u.spec;
    const heal = s.dmg * u.power;
    let low = 0.98;
    let who: Player | undefined;
    let unit: Unit | undefined;
    for (const q of this.game.allPlayers()) {
      if (q.dead || zoneOf(q) !== u.zone || Math.hypot(q.x - u.x, q.y - u.y) > s.range || q.hp / q.eff.maxHp >= low) continue;
      who = q;
      low = q.hp / q.eff.maxHp;
    }
    for (const o of this.unitsOf(p)) {
      if (Math.hypot(o.x - u.x, o.y - u.y) > s.range || o.hp / o.maxHp >= low) continue;
      unit = o;
      low = o.hp / o.maxHp;
    }
    const to = unit ?? who;
    if (!to) return;
    u.nextAttack = now + s.cooldown * statusCooldownMult(u.status, now);
    u.atk++;
    u.a = Math.atan2(to.y - u.y, to.x - u.x);
    if (unit) unit.hp = Math.min(unit.maxHp, unit.hp + heal * unit.maxHp * p.power.healMult);
    else if (who) healPlayer(this.game, p, who, heal * who.eff.maxHp);
  }

  // ---------------------------------------------------------------- moving

  private slide(u: Unit, dx: number, dy: number): void {
    if (u.spec.flying) {
      u.x += dx;
      u.y += dy;
      return;
    }
    const map = u.zone === undefined ? this.game.world : this.game.dungeons.zoneMap(u.zone);
    if (map) Object.assign(u, moveCircle(map, u.x, u.y, dx, dy, Math.min(u.spec.radius, UNIT_WALL_RADIUS), false));
  }

  private walk(u: Unit, gx: number, gy: number, step: number, now: number): void {
    const d = Math.hypot(gx - u.x, gy - u.y);
    if (d < 1e-3 || !(step > 0)) return;
    if (u.zone !== undefined && !u.spec.flying) {
      this.game.dungeons.walkUnit(u.zone, u, Math.min(u.spec.radius, UNIT_WALL_RADIUS), gx, gy, step);
      return;
    }
    const s = Math.min(step, d);
    const ux = (gx - u.x) / d;
    const uy = (gy - u.y) / d;
    if (!u.target) u.a = Math.atan2(uy, ux);
    const steering = now < u.steerUntil;
    const turn = steering ? u.steerSide * STEER_ANGLE : 0;
    const bx = u.x;
    const by = u.y;
    this.slide(u, (ux * Math.cos(turn) - uy * Math.sin(turn)) * s, (ux * Math.sin(turn) + uy * Math.cos(turn)) * s);
    if (steering ? Math.hypot(u.x - bx, u.y - by) < s * 0.2 : (u.x - bx) * ux + (u.y - by) * uy < s * 0.35) {
      // Around the obstacle; the other side once this one is blocked too.
      if (steering || Math.random() < 0.5) u.steerSide = -u.steerSide;
      u.steerUntil = now + 0.7;
    }
  }

  // ---------------------------------------------------------------- skills on units

  command(p: Player, d: OwnSkill, rank: number, mult: number, target?: Monster): boolean {
    const sq = this.squads.get(p.key);
    if (!d.minion || !sq?.units.length) return false;
    const now = this.game.world.simTime;
    const heal = d.heal ? atRank(d.heal, rank) * skillLevelMult(d, rank) : 0;
    switch (d.minion) {
      case 'recall':
        sq.units.forEach((u, i) => {
          if (u.spec.speed > 0) this.jump(p, u, i, sq.units.length, now);
          u.hp = Math.min(u.maxHp, u.hp + heal * u.maxHp);
        });
        return true;
      case 'command': {
        sq.defend = !sq.defend;
        for (const u of sq.units) u.nextPick = 0;
        const s = this.game.sessionOf(p.key);
        if (s) this.game.toast(s, sq.defend ? '🛡️ Quân triệu hồi: chỉ phòng thủ quanh bạn' : '⚔️ Quân triệu hồi: tấn công quái gần bạn');
        return true;
      }
      case 'empower':
        if (d.selfStatus) for (const u of sq.units) addStatus(u.status, { id: d.selfStatus.id, until: now + atRank(d.selfStatus.dur, rank), power: atRank(d.selfStatus.power, rank), src: p.key });
        return true;
      case 'mark':
        if (!target) return false;
        sq.mark = { m: target, until: now + MARK_SEC };
        for (const u of sq.units) u.nextPick = u.ignoreUntil = 0;
        return true;
      case 'sacrifice': {
        const r = atRank(d.radius, rank);
        const near = [...sq.units].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
        // The nearest one with something to blow up, else simply the nearest. Its own death explosion is replaced by the skill's.
        const u = (mult > 0 && near.find((o) => this.monstersNear(o.zone, o.x, o.y, r).length)) || near[0];
        this.end(u, 'sacrificed', mult > 0 ? r : 0);
        if (mult > 0) this.explode(p, u, mult, r);
        if (heal > 0) healPlayer(this.game, p, p, heal * p.eff.maxHp);
        return true;
      }
    }
  }

  /** A hit of a summoner: the units go for `m` for a while. */
  lead(p: Player, m: Monster): void {
    const sq = this.squads.get(p.key);
    if (!sq?.units.length || m.hp <= 0) return;
    if (sq.led?.m !== m) for (const u of sq.units) u.nextPick = 0;
    sq.led = { m, until: this.game.world.simTime + COMBAT_PERKS.summoner.leadMinions!.sec };
  }

  /** minionShare: the healthiest unit within SHARE_RANGE takes `amount` (its armor counts); returns what it took over. */
  take(p: Player, amount: number): number {
    let u: Unit | undefined;
    for (const o of this.unitsOf(p)) if (o.zone === zoneOf(p) && Math.hypot(o.x - p.x, o.y - p.y) <= SHARE_RANGE && o.hp > (u?.hp ?? 0)) u = o;
    if (!u || !(amount > 0)) return 0;
    const left = 1 - (u.spec.armor ?? 0);
    const took = Math.min(amount, u.hp / left);
    this.lose(u, took * left);
    return took;
  }

  // ---------------------------------------------------------------- monsters against units

  private lose(u: Unit, hp: number): void {
    u.hp -= hp;
    if (u.hp <= 1e-6) this.end(u, 'killed');
  }

  private hurt(u: Unit, m: Monster, amount: number): void {
    const p = this.game.players.get(u.owner);
    if (!p || p.guard || this.byId.get(u.id) !== u) return;
    const now = this.game.world.simTime;
    u.hurtBy = m.id;
    u.hurtAt = now;
    this.lose(u, monsterHitOnPlayer({
      amount: amount * statusDealtMult(m.status, now) * (1 - (u.spec.armor ?? 0)),
      toughnessMult: 1,
      def: p.power.def,
      statusMult: statusTakenMult(u.status, now),
      maxHp: u.maxHp,
      boss: isBossKind(m.kind),
    }));
  }

  /** Ground hits of monsters (slams, charges, elite dashes) also hurt the walking units there. */
  areaHit(m: Monster, x: number, y: number, r: number, amount: number): void {
    for (const u of [...(this.zones.get(m.zone) ?? [])]) if (!u.spec.flying && Math.hypot(u.x - x, u.y - y) <= r) this.hurt(u, m, amount);
  }

  /** A melee wind-up against "min:<id>" ran out (monsters.ts tickWindup); false = not a unit's key. */
  windupLands(m: Monster, key: string, reach: number, dmg: number): boolean {
    if (!key.startsWith('min:')) return false;
    const u = this.byId.get(key.slice(4));
    if (u && u.zone === m.zone && Math.hypot(u.x - m.x, u.y - m.y) <= reach) this.hurt(u, m, dmg);
    return true;
  }

  /**
   * Inside a monster's engage with a player `playerDist` tiles away: true = it goes for a unit this tick instead (a taunting one, or one
   * clearly closer than the player). A player's own taunt wins.
   */
  divert(host: Host, m: Monster, playerDist: number, dt: number, extraReach = 0, rate = 1): boolean {
    if (!this.zones.has(m.zone) || tauntTarget(m, this.game.world.simTime)) return false;
    const u = this.unitFor(host, m, playerDist);
    if (u) this.fight(host, m, u, dt, extraReach, rate);
    return !!u;
  }

  /** A monster without a player to fight: true = it fights a unit near it. */
  monsterTick(host: Host, m: Monster, dt: number): boolean {
    if (!this.zones.has(m.zone) || isPassive(m) || isBossKind(m.kind)) return false;
    const u = this.unitFor(host, m, Infinity);
    if (u) this.fight(host, m, u, dt, 0, 1);
    return !!u;
  }

  private unitFor(host: Host, m: Monster, playerDist: number): Unit | undefined {
    const now = this.game.world.simTime;
    if (now < (m.unitPickAt ?? 0)) {
      const old = m.unitTarget ? this.byId.get(m.unitTarget) : undefined;
      return old?.zone === m.zone ? old : undefined;
    }
    m.unitPickAt = now + MONSTER_PICK_SEC;
    const shoots = !!MONSTERS[m.kind].ranged;
    const hurt = now - (m.lastHurt ?? -1e9) <= HURT_MEMORY_SEC;
    let best: Unit | undefined;
    let bestD = Infinity;
    for (const u of this.zones.get(m.zone)!) {
      if (u.spec.flying && !shoots) continue;
      const d = Math.hypot(u.x - m.x, u.y - m.y);
      const taunts = !!u.spec.taunt && d <= u.spec.taunt + monsterRadius(m.kind);
      const near = playerDist === Infinity ? d <= (hurt ? Math.max(IDLE_AGGRO, MONSTERS[m.kind].aggroRange) : IDLE_AGGRO) : d <= NEAR_UNIT && d < playerDist - CLOSER;
      const score = taunts ? d - 100 : d;
      if ((!taunts && !near) || score >= bestD || !host.los(m.x, m.y, u.x, u.y)) continue;
      best = u;
      bestD = score;
    }
    m.unitTarget = best?.id;
    return best;
  }

  private fight(host: Host, m: Monster, u: Unit, dt: number, extraReach: number, rate: number): void {
    const now = this.game.world.simTime;
    const def = MONSTERS[m.kind];
    const d = Math.hypot(u.x - m.x, u.y - m.y);
    const dmg = def.damage * m.dmgMult;
    m.a = Math.atan2(u.y - m.y, u.x - m.x);
    if (def.ranged && d <= def.ranged.range && host.los(m.x, m.y, u.x, u.y)) {
      m.ai = 'attack';
      if (now < m.nextAttack) return;
      m.nextAttack = now + def.attackCooldown / (rate * attackRate(m));
      const { x, y } = u;
      const dur = d / def.ranged.speed;
      this.game.sendNear(m.x, m.y, { t: 'fx', kind: 'bone', x: round2(m.x), y: round2(m.y), x2: round2(x), y2: round2(y), dur: round2(dur), ...(behaviorOf(m.kind) === 'caster' ? { text: 'dark' } : {}) }, m.zone);
      this.game.projectiles.add(dur, () => {
        if (u.zone === m.zone && Math.hypot(u.x - x, u.y - y) <= DODGE_RADIUS + u.spec.radius) this.hurt(u, m, dmg);
      });
      return;
    }
    const reach = u.spec.radius + monsterRadius(m.kind) + 0.4 + extraReach;
    if (!def.ranged && d <= reach) {
      m.ai = 'attack';
      if (now >= m.nextAttack) this.game.mobs.startWindup(m, { key: `min:${u.id}`, x: u.x, y: u.y }, reach, dmg, def.attackCooldown, rate * attackRate(m));
      return;
    }
    m.ai = 'chase';
    host.moveTo(m, u.x, u.y, host.speed(m) * dt);
  }

  // ---------------------------------------------------------------- auras

  /** Units of the same kind add up for one owner; the same kind from several owners does not (the best owner counts). */
  private updateAuras(): void {
    const units = [...this.byId.values()].filter((u) => u.spec.aura);
    if (!units.length && !this.blessed.size) return;
    for (const p of new Set([...this.game.allPlayers(), ...this.blessed])) {
      const near = new Map<MinionKind, Map<string, number>>();
      const zone = zoneOf(p);
      if (!p.dead) {
        for (const u of units) {
          if (u.zone !== zone || Math.hypot(u.x - p.x, u.y - p.y) > u.spec.aura!.r) continue;
          const by = near.get(u.kind) ?? new Map<string, number>();
          near.set(u.kind, by.set(u.owner, (by.get(u.owner) ?? 0) + 1));
        }
      }
      const list = [...near.keys()].sort().flatMap((kind) => Array<PassiveMods>(Math.max(...near.get(kind)!.values())).fill(MINIONS[kind].aura!.mods));
      if (list.length) this.blessed.add(p);
      else this.blessed.delete(p);
      setAuras(p, list);
    }
  }
}

function used(units: readonly Unit[]): number {
  return units.reduce((n, u) => n + u.spec.slots, 0);
}

/** Units of one squad do not stand inside each other. */
function spread(units: Unit[], move: (u: Unit, dx: number, dy: number) => void): void {
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j];
      const min = (a.spec.radius + b.spec.radius) * COMBAT.monsterSeparation;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2);
      const push = Math.min(0.1, (min - d) / 2);
      const ang = d < 1e-4 ? i + j : Math.atan2(dy, dx);
      if (a.spec.speed > 0) move(a, -Math.cos(ang) * push, -Math.sin(ang) * push);
      if (b.spec.speed > 0) move(b, Math.cos(ang) * push, Math.sin(ang) * push);
    }
  }
}

// ---------------------------------------------------------------- entry points of the skill engine

/** Living units of `p`. */
export function minionsOf(game: Game, p: Player): Minion[] {
  return game.minions.unitsOf(p);
}
/** Skill `summon`: calls `count` units near (x, y); `rank` = skill level. Returns how many came. */
export function summonMinions(game: Game, p: Player, d: OwnSkill, rank: number, x: number, y: number): number {
  return game.minions.summon(p, d, rank, x, y);
}
/**
 * Skill `minion`: recall / command / empower / sacrifice / mark (SkillSpec.minion). False = there is nothing to command (the caller
 * refuses the cast when that was all it does). `mult` is already scaled by level; sacrifice explodes with it and / or heals the owner.
 */
export function commandMinions(game: Game, p: Player, d: OwnSkill, rank: number, mult: number, target?: Monster): boolean {
  return game.minions.command(p, d, rank, mult, target);
}
/** minionShare: a living unit within 8 tiles takes this much damage instead of `p`; returns how much was really taken over. */
export function minionTakes(game: Game, p: Player, amount: number): number {
  return game.minions.take(p, amount);
}
