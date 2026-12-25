/**
 * Monster behaviors and traits of the rework phase 6 bestiary (shared/bestiary.ts header, MonsterDef fields in data.ts).
 * Shared by the open-world AI (monsters.ts) and the dungeon / lair AI (dungeons.ts) through the archetype Host
 * (monsterai.ts), like the older archetypes. Numbers chosen by Claude (2026-12-22), not yet approved by the user.
 *
 * - neutral: no target until provoked (hit, its pack hit, or a player within NEUTRAL_NEAR tiles for NEUTRAL_PROVOKE_SEC);
 *   stays angry PROVOKE_SEC after the last hit or provocation.
 * - pack: spawns in a group (monsters.ts spawnPack, shared packId); hitting one alerts every packmate within PACK_ALERT_RANGE;
 *   +PACK_BONUS_PER_MATE damage per other living packmate in that range (≤ PACK_BONUS_MAX).
 * - healer: ranged; every heal.every s a warned heal (fx 'heal_area' for HEAL_WARN s, then 'heal') on the most hurt ally in heal.r.
 * - splitter: on death split.n × split.kind at its spot (never tiered, they do not split again).
 * - burrower: dives (fx 'burrow', MonsterState.hide, untargetable) when its target is farther than BURROW_DIVE_DIST or after
 *   burrow.up s up; moves underground; within burrow.surface tiles (or after BURROW_MAX_SEC) a telegraph circle of its slam r at
 *   the target for slam.warn s, then it erupts there (slam.mult × its hit).
 * - charger (and any `charge`): at 3..charge.range tiles every charge.every s: fx 'line' for CHARGE_WARN s, then a rush at
 *   charge.speed along the line (≤ range + 1 tiles), every player on the way takes charge.mult × its hit once and is pushed
 *   CHARGE_PUSH tiles; a wall stops it and stuns it WALL_STUN_SEC.
 * - regen: monsterai.ts preTick (stopped REGEN_FIRE_STOP_SEC by a fire hit: combat.ts damageMonster sets fireUntil).
 * - shield: shared/combat.ts shieldFacing (in the one damage formula). thief: steals coins on hit, flees below fleeAt (never
 *   attacks again, gone after THIEF_FLEE_SEC), the killer gets the coins back. nightBuff: × NIGHT_BUFF damage at night.
 * - lifesteal, deathBurst (warned circle where it died), despawnSec (treasure goblin) are data.ts traits of this round.
 * Layer zones (2026-12-23, LayerTraits in shared/bestiary.ts):
 * - shock: warned ring around itself (does not stop it); onHurt: also at once when hurt from within r (SHOCK_HURT_GAP apart).
 * - circle: swims around its target until its charge is ready (reef shark); hurt below half hp it bites instead.
 * - lob: throws at the target's spot (fx 'rock' + telegraph), may leave a pool and run away for lob.flee s.
 * - parry: stands on guard for parry.sec s (fx 'shield'): hits from the front × taken; a melee hit is answered with a warned riposte.
 * - beam: warned straight line, then everyone on it is hit (and dragged `pull` tiles toward it).
 * - echo: every hit lands once more where the player stood.
 * Every hit still goes through monsterHitsPlayer (60 % per-hit cap), every big hit is telegraphed, walking speeds stay capped.
 */
import {
  MONSTERS,
  NEUTRAL_PROVOKE_SEC,
  NIGHT_BUFF,
  PACK_ALERT_RANGE,
  PACK_BONUS_MAX,
  PACK_BONUS_PER_MATE,
  PLAYER_RADIUS,
  addItem,
  countItem,
  isNight,
  moveCircle,
  removeItem,
  type Element,
  type MonsterKind,
  type StatusId,
} from '../../shared/index';
import type { SkillFx } from '../../shared/class/types';
import { monsterHitsPlayer } from './combat';
import { isCalm } from './hostility';
import type { Game } from './game';
import type { Host } from './monsterai';
import { WALL_RADIUS_MAX, monsterRadius, type Monster } from './monsters';
import { zoneOf, type Player } from './players';
import { applyStatus } from './status';
import { round2 } from './util';

export const NEUTRAL_NEAR = 2;
export const PROVOKE_SEC = 20;
export const HEAL_WARN = 0.8;
/** Heals only allies below this fraction of their max hp. */
const HEAL_BELOW = 0.95;
export const CHARGE_WARN = 0.8;
/** Half-width of a charge's line (tiles, + the player's radius). */
export const CHARGE_HALF = 0.6;
export const CHARGE_PUSH = 1.4;
export const WALL_STUN_SEC = 1;
export const BURROW_DIVE_DIST = 3.5;
export const BURROW_MAX_SEC = 7;
const BURROW_SPEED = 1.25;
export const THIEF_FLEE_SEC = 15;
/** Warning and radius of a parry's riposte. */
export const RIPOSTE_WARN = 0.45;
export const RIPOSTE_R = 1.2;
/** Seconds between two shocks answered to a hit. */
const SHOCK_HURT_GAP = 2;
/** A circling shark bites when its target is this close. */
const CIRCLE_BITE = 1.9;
/** Children of a splitter appear this far around where it died. */
const SPLIT_SPREAD = 0.9;

// ---------------------------------------------------------------- helpers

function mapOf(game: Game, m: Monster): Map<string, Monster> {
  return (m.zone ? game.dungeons.monstersOf(m.zone) : game.monsters) ?? new Map();
}
function fx(game: Game, m: Monster, msg: Record<string, unknown>): void {
  game.sendNear(m.x, m.y, { t: 'fx', ...msg } as never, m.zone);
}
function say(game: Game, m: Monster, text: string): void {
  fx(game, m, { kind: 'text', x: round2(m.x), y: round2(m.y - 1), text });
}
function radiusOn(host: Host, m: Monster): number {
  return host.zone ? Math.min(monsterRadius(m.kind), WALL_RADIUS_MAX) : monsterRadius(m.kind);
}
/** Moves m by (dx, dy) with plain collision (no steering, no building hits). Returns the distance moved. */
export function slide(host: Host, m: Monster, dx: number, dy: number, ghost = false): number {
  const bx = m.x;
  const by = m.y;
  if (ghost) {
    // Underground: only the map's edge and walls of a dungeon floor stop it (not trees, water or buildings outside).
    if (host.zone) {
      const res = moveCircle(host.collide, m.x, m.y, dx, dy, radiusOn(host, m), true);
      m.x = res.x;
      m.y = res.y;
    } else {
      m.x = Math.max(0.5, Math.min(host.collide.w - 0.5, m.x + dx));
      m.y = Math.max(0.5, Math.min(host.collide.h - 0.5, m.y + dy));
    }
  } else {
    const res = moveCircle(host.collide, m.x, m.y, dx, dy, radiusOn(host, m), true);
    m.x = res.x;
    m.y = res.y;
  }
  return Math.hypot(m.x - bx, m.y - by);
}

/** Pushes a player `dist` tiles along (ux, uy) on their map (collision rules) and corrects their client. */
export function pushPlayer(game: Game, host: Host, p: Player, ux: number, uy: number, dist: number): void {
  if (p.dead || !(dist > 0)) return;
  const res = moveCircle(host.collide, p.x, p.y, ux * dist, uy * dist, PLAYER_RADIUS, false);
  if (Math.hypot(res.x - p.x, res.y - p.y) < 0.05) return;
  p.x = res.x;
  p.y = res.y;
  const s = game.sessionOf(p.key);
  if (s) game.send(s, { t: 'correct', x: p.x, y: p.y });
}

function hittable(host: Host, m: Monster, players: Iterable<Player>, range: number): { p: Player; d: number } | null {
  let best: { p: Player; d: number } | null = null;
  for (const p of players) {
    if (p.dead || zoneOf(p) !== m.zone || !host.canHit(m, p)) continue;
    const d = Math.hypot(p.x - m.x, p.y - m.y);
    if (d <= range && (!best || d < best.d)) best = { p, d };
  }
  return best;
}

// ---------------------------------------------------------------- neutral, packs

/**
 * Neutral monsters: true while calm (the caller wanders instead of picking a target). A player standing within NEUTRAL_NEAR
 * for NEUTRAL_PROVOKE_SEC provokes it.
 */
export function neutralCalm(host: Host, m: Monster, players: Iterable<Player>): boolean {
  const now = host.game.world.simTime;
  if (m.stance === 'neutral') return isCalm(m, now); // a patrol: only a hit provokes it (hostility.ts)
  if (MONSTERS[m.kind].behavior !== 'neutral') return false;
  if ((m.provokeUntil ?? 0) > now) return false;
  const near = hittable(host, m, players, NEUTRAL_NEAR);
  if (!near) {
    m.nearSince = undefined;
    return true;
  }
  m.nearSince ??= now;
  if (now - m.nearSince < NEUTRAL_PROVOKE_SEC) return true;
  provoke(host.game, m, near.p.key);
  return false;
}

function provoke(game: Game, m: Monster, key: string): void {
  const now = game.world.simTime;
  const fresh = (m.provokeUntil ?? 0) <= now;
  m.provokeUntil = now + PROVOKE_SEC;
  m.provokeKey = key;
  m.nearSince = undefined;
  if (fresh && (MONSTERS[m.kind].behavior === 'neutral' || m.stance === 'neutral')) say(game, m, '💢');
}

/** combat.ts damageMonster: a player hit `m`: provokes it (neutral) and alerts its pack. */
export function onMonsterHurt(game: Game, m: Monster, key: string): void {
  const now = game.world.simTime;
  provoke(game, m, key);
  const sh = MONSTERS[m.kind].shock;
  if (sh?.onHurt && m.shockAt === undefined && now >= (m.shockHurtAt ?? 0)) {
    const p = game.players.get(key);
    if (p && zoneOf(p) === m.zone && Math.hypot(p.x - m.x, p.y - m.y) <= sh.r + 0.5) {
      m.shockHurtAt = now + SHOCK_HURT_GAP;
      startShock(game, m);
    }
  }
  if (!m.packId) return;
  for (const o of mapOf(game, m).values()) {
    if (o === m || o.packId !== m.packId || o.hp <= 0 || Math.hypot(o.x - m.x, o.y - m.y) > PACK_ALERT_RANGE) continue;
    provoke(game, o, key);
    o.packKey = key;
    o.packUntil = now + PROVOKE_SEC;
  }
}

/** The pack of `m` goes for `p` (it just picked them as a target). */
export function alertPackmates(host: Host, m: Monster, p: Player): void {
  if (!m.packId) return;
  const now = host.game.world.simTime;
  for (const o of host.monsters()) {
    if (o === m || o.packId !== m.packId || o.hp <= 0 || (o.packKey && (o.packUntil ?? 0) > now)) continue;
    if (Math.hypot(o.x - m.x, o.y - m.y) > PACK_ALERT_RANGE) continue;
    o.packKey = p.key;
    o.packUntil = now + PROVOKE_SEC / 2;
    if (MONSTERS[o.kind].behavior === 'neutral') provoke(host.game, o, p.key);
  }
}

/** Damage multiplier of m's own hits: pack bonus and night buff. */
export function monsterDealtMult(game: Game, m: Monster): number {
  const def = MONSTERS[m.kind];
  let k = 1;
  if (m.packId) {
    let n = 0;
    for (const o of mapOf(game, m).values()) {
      if (o !== m && o.packId === m.packId && o.hp > 0 && Math.hypot(o.x - m.x, o.y - m.y) <= PACK_ALERT_RANGE) n++;
    }
    k *= 1 + Math.min(PACK_BONUS_MAX, n * PACK_BONUS_PER_MATE);
  }
  if (def.nightBuff && isNight(game.world.t, game.dayFraction)) k *= NIGHT_BUFF;
  return k;
}

// ---------------------------------------------------------------- per tick: busy states

/**
 * A trait action in progress takes the tick (true): a rush, an eruption, moving underground, a fleeing thief. Also lands a
 * pending heal (which does not take the tick). Called from monsterai.ts archetypeBusy.
 */
export function traitBusy(host: Host, m: Monster, players: Iterable<Player>, dt: number): boolean {
  const game = host.game;
  const now = game.world.simTime;
  if (m.healAt !== undefined && now >= m.healAt) landHeal(host, m);
  if (m.shockAt !== undefined && now >= m.shockAt) landShock(host, m, players);
  if (m.rush) return tickRush(host, m, players, dt);
  if (m.erupt) {
    if (now < m.erupt.at) return true;
    erupt(host, m, players);
    return true;
  }
  if (m.burrowed) return tickUnderground(host, m, players, dt);
  if (m.beam) {
    if (now >= m.beam.at) landBeam(host, m, players);
    return true;
  }
  if (m.riposte) {
    if (now >= m.riposte.at) landRiposte(host, m, players);
    return true;
  }
  if ((m.parryUntil ?? 0) > now) {
    // On guard: turns toward the nearest player, does nothing else.
    const near = hittable(host, m, players, 8);
    if (near) m.a = Math.atan2(near.p.y - m.y, near.p.x - m.x);
    m.ai = 'skill';
    return true;
  }
  if ((m.dartUntil ?? 0) > now) {
    const near = hittable(host, m, players, 14);
    m.ai = 'retreat';
    if (near) host.moveAway(m, near.p.x, near.p.y, host.speed(m) * dt);
    return true;
  }
  if (m.fleeing) {
    const near = hittable(host, m, players, 30);
    if (now >= (m.fleeUntil ?? Infinity)) {
      say(game, m, '💨');
      mapOf(game, m).delete(m.id);
      return true;
    }
    m.ai = 'retreat';
    if (near) host.moveAway(m, near.p.x, near.p.y, host.speed(m) * dt);
    return true;
  }
  return false;
}

/**
 * Trait actions that start against a target (archetypeEngage calls this first): burrow, charge, heal, thief flight.
 * True = it took the tick.
 */
export function traitEngage(host: Host, m: Monster, target: Player, dist: number, dt: number): boolean {
  const game = host.game;
  const now = game.world.simTime;
  const def = MONSTERS[m.kind];
  if (def.thief && !m.fleeing && m.hp < m.maxHp * def.thief.fleeAt) {
    m.fleeing = true;
    m.fleeUntil = now + THIEF_FLEE_SEC;
    say(game, m, (m.stolen ?? 0) > 0 ? `💰 Chạy trốn với ${m.stolen} xu!` : '💨 Chạy trốn!');
    return true;
  }
  if (def.burrow) {
    m.upUntil ??= now + def.burrow.up;
    if (dist > BURROW_DIVE_DIST || now >= m.upUntil) {
      dive(host, m);
      return true;
    }
  }
  if (def.charge && now >= (m.nextCharge ?? now + def.charge.every * 0.4) && dist >= 3 && dist <= def.charge.range && host.los(m.x, m.y, target.x, target.y)) {
    startRush(host, m, target, dist);
    return true;
  }
  m.nextCharge ??= now + (def.charge?.every ?? 0) * 0.4;
  if (def.heal) tryHeal(host, m, now);
  if (def.shock && m.shockAt === undefined && dist <= def.shock.r) {
    m.nextShock ??= now + def.shock.every * 0.3;
    if (now >= m.nextShock) startShock(game, m);
  }
  if (def.parry && dist <= def.parry.reach + 1.5) {
    m.nextParry ??= now + def.parry.every * 0.4;
    if (now >= m.nextParry) {
      m.nextParry = now + def.parry.every;
      m.parryUntil = now + def.parry.sec;
      m.a = Math.atan2(target.y - m.y, target.x - m.x);
      game.mobs.cancelWindup(m);
      fx(game, m, { kind: 'shield', x: round2(m.x), y: round2(m.y), r: monsterRadius(m.kind) + 0.4, dur: def.parry.sec });
      return true;
    }
  }
  if (def.beam && dist <= def.beam.range) {
    m.nextBeam ??= now + def.beam.every * 0.4;
    if (now >= m.nextBeam && host.los(m.x, m.y, target.x, target.y)) {
      startBeam(host, m, target, dist);
      return true;
    }
  }
  if (def.lob && dist <= def.lob.range) {
    m.nextLob ??= now + 0.6;
    if (now >= m.nextLob && host.los(m.x, m.y, target.x, target.y)) {
      throwLob(host, m, target);
      return !!def.lob.flee;
    }
  }
  if (def.circle && dist > CIRCLE_BITE && m.hp > m.maxHp * 0.5 && now < (m.nextCharge ?? 0)) {
    const a = Math.atan2(m.y - target.y, m.x - target.x) + 0.6 * m.steerSide;
    m.ai = 'chase';
    host.moveTo(m, target.x + Math.cos(a) * def.circle.r, target.y + Math.sin(a) * def.circle.r, host.speed(m) * dt);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- layer traits

/** Power of a status a trait puts on a player: damage over time from the hit, the others a fraction. */
function traitStatus(game: Game, m: Monster, p: Player, id: StatusId | undefined, dur: number | undefined, dmg: number): void {
  if (!id || p.dead) return;
  const power = id === 'slow' ? 0.4 : id === 'weaken' ? 0.2 : id === 'stun' || id === 'root' ? 1 : dmg * 0.2;
  applyStatus(game, { kind: 'player', p }, id, dur ?? 3, power, m.id);
}

/** Everyone within r of (x, y): one trait hit (plus status). */
function hitCircle(host: Host, m: Monster, players: Iterable<Player>, x: number, y: number, r: number, dmg: number, by: string, status?: StatusId, statusDur?: number): number {
  const game = host.game;
  let n = 0;
  game.minions.areaHit(m, x, y, r, dmg);
  for (const p of players) {
    if (p.dead || zoneOf(p) !== m.zone || Math.hypot(p.x - x, p.y - y) > r + PLAYER_RADIUS * 0.5 || !host.canHit(m, p)) continue;
    if (monsterHitsPlayer(game, m, p, dmg, by, { noOnHit: true }) > 0) {
      n++;
      traitStatus(game, m, p, status, statusDur, dmg);
    }
  }
  return n;
}

const SKIN: Partial<Record<Element, SkillFx>> = { fire: 'fire', ice: 'ice', lightning: 'lightning', poison: 'poison', shadow: 'shadow', holy: 'holy', nature: 'nature' };
function skinOf(m: Monster): { skin?: SkillFx } {
  const skin = SKIN[MONSTERS[m.kind].element ?? 'physical'];
  return skin ? { skin } : {};
}

function startShock(game: Game, m: Monster): void {
  const sh = MONSTERS[m.kind].shock!;
  const now = game.world.simTime;
  m.shockAt = now + sh.warn;
  m.nextShock = now + sh.every;
  fx(game, m, { kind: 'telegraph', x: round2(m.x), y: round2(m.y), r: sh.r, dur: sh.warn });
  m.shockX = m.x;
  m.shockY = m.y;
}

function landShock(host: Host, m: Monster, players: Iterable<Player>): void {
  const sh = MONSTERS[m.kind].shock!;
  const x = m.shockX ?? m.x;
  const y = m.shockY ?? m.y;
  m.shockAt = undefined;
  fx(host.game, m, { kind: 'burst', x: round2(x), y: round2(y), r: sh.r, ...skinOf(m) });
  hitCircle(host, m, players, x, y, sh.r, MONSTERS[m.kind].damage * m.dmgMult * sh.mult, `${m.kind} shock`, sh.status, sh.statusDur);
}

function startBeam(host: Host, m: Monster, target: Player, dist: number): void {
  const game = host.game;
  const b = MONSTERS[m.kind].beam!;
  const now = game.world.simTime;
  const ux = (target.x - m.x) / (dist || 1);
  const uy = (target.y - m.y) / (dist || 1);
  m.beam = { x: m.x, y: m.y, ux, uy, at: now + b.warn };
  m.nextBeam = now + b.every;
  m.a = Math.atan2(uy, ux);
  m.ai = 'skill';
  game.mobs.cancelWindup(m);
  fx(game, m, { kind: 'line', x: round2(m.x), y: round2(m.y), x2: round2(m.x + ux * b.range), y2: round2(m.y + uy * b.range), r: b.half, dur: b.warn });
}

function landBeam(host: Host, m: Monster, players: Iterable<Player>): void {
  const game = host.game;
  const b = MONSTERS[m.kind].beam!;
  const l = m.beam!;
  m.beam = undefined;
  const dmg = MONSTERS[m.kind].damage * m.dmgMult * b.mult;
  fx(game, m, { kind: b.pull ? 'pull' : 'bolt', x: round2(l.x), y: round2(l.y), x2: round2(l.x + l.ux * b.range), y2: round2(l.y + l.uy * b.range), dur: 0.2, ...skinOf(m) });
  for (const p of players) {
    if (p.dead || zoneOf(p) !== m.zone || !host.canHit(m, p)) continue;
    const along = (p.x - l.x) * l.ux + (p.y - l.y) * l.uy;
    const off = Math.abs((p.x - l.x) * l.uy - (p.y - l.y) * l.ux);
    if (along < 0 || along > b.range + PLAYER_RADIUS || off > b.half + PLAYER_RADIUS || !host.los(l.x, l.y, p.x, p.y)) continue;
    if (!(monsterHitsPlayer(game, m, p, dmg, `${m.kind} beam`, { noOnHit: true }) > 0)) continue;
    traitStatus(game, m, p, b.status, b.statusDur, dmg);
    if (b.pull) pushPlayer(game, host, p, -l.ux, -l.uy, Math.min(b.pull, Math.max(0, along - 1.2)));
  }
  for (let d = b.half; d <= b.range; d += b.half * 2 + 0.6) game.minions.areaHit(m, l.x + l.ux * d, l.y + l.uy * d, b.half, dmg);
  m.nextAttack = Math.max(m.nextAttack, game.world.simTime + 0.3);
}

function throwLob(host: Host, m: Monster, target: Player): void {
  const game = host.game;
  const b = MONSTERS[m.kind].lob!;
  const now = game.world.simTime;
  const x = target.x;
  const y = target.y;
  const zone = m.zone;
  const dmg = MONSTERS[m.kind].damage * m.dmgMult * b.mult;
  m.nextLob = now + b.every;
  m.a = Math.atan2(y - m.y, x - m.x);
  if (b.flee) m.dartUntil = now + b.flee;
  game.mobs.cancelWindup(m);
  game.sendNear(x, y, { t: 'fx', kind: 'telegraph', x: round2(x), y: round2(y), r: b.r, dur: b.warn }, zone);
  fx(game, m, { kind: 'rock', x: round2(m.x), y: round2(m.y), x2: round2(x), y2: round2(y), dur: b.warn, ...skinOf(m) });
  const inside = (): Player[] => [...game.allPlayers()].filter((p) => !p.dead && zoneOf(p) === zone && Math.hypot(p.x - x, p.y - y) <= b.r + PLAYER_RADIUS * 0.5);
  // It flies even if the thrower dies meanwhile.
  game.projectiles.add(b.warn, () => {
    game.sendNear(x, y, { t: 'fx', kind: 'burst', x: round2(x), y: round2(y), r: b.r, ...skinOf(m) }, zone);
    hitCircle(host, m, inside(), x, y, b.r, dmg, `${m.kind} throw`, b.status, b.statusDur);
    if (!b.pool) return;
    game.sendNear(x, y, { t: 'fx', kind: 'zone', x: round2(x), y: round2(y), r: b.r, dur: b.pool, ...skinOf(m) }, zone);
    for (let k = 1; k <= b.pool; k++) {
      game.projectiles.add(k, () => {
        for (const p of inside()) if (host.canHit(m, p)) traitStatus(game, m, p, b.status, 1.5, dmg);
      });
    }
  });
}

/**
 * combat.ts damageMonster: a player's hit on a monster on guard. From the front × parry.taken; from melee reach it also answers with
 * a riposte at the attacker's spot. 1 for everything else.
 */
export function parryTaken(game: Game, m: Monster, p: Player): number {
  const pr = MONSTERS[m.kind].parry;
  const now = game.world.simTime;
  if (!pr || (m.parryUntil ?? 0) <= now) return 1;
  const d = Math.hypot(p.x - m.x, p.y - m.y);
  if (Math.cos(Math.atan2(p.y - m.y, p.x - m.x) - m.a) < 0) return 1; // from behind
  fx(game, m, { kind: 'block', x: round2(m.x), y: round2(m.y) });
  if (d <= pr.reach && !m.riposte) {
    m.riposte = { x: p.x, y: p.y, at: now + RIPOSTE_WARN };
    m.parryUntil = undefined;
    fx(game, m, { kind: 'telegraph', x: round2(p.x), y: round2(p.y), r: RIPOSTE_R, dur: RIPOSTE_WARN });
    say(game, m, '🗡️ Phản đòn!');
  }
  return pr.taken;
}

function landRiposte(host: Host, m: Monster, players: Iterable<Player>): void {
  const r = m.riposte!;
  const def = MONSTERS[m.kind];
  m.riposte = undefined;
  const d = Math.hypot(r.x - m.x, r.y - m.y);
  if (d > 1) slide(host, m, ((r.x - m.x) / d) * (d - 0.9), ((r.y - m.y) / d) * (d - 0.9));
  m.a = Math.atan2(r.y - m.y, r.x - m.x);
  fx(host.game, m, { kind: 'slash', x: round2(r.x), y: round2(r.y), a: round2(m.a), r: RIPOSTE_R });
  hitCircle(host, m, players, r.x, r.y, RIPOSTE_R, def.damage * m.dmgMult * def.parry!.counter, `${m.kind} riposte`);
  m.nextAttack = Math.max(m.nextAttack, host.game.world.simTime + 0.6);
}

/** Echo: the hit that just landed on p comes again at that spot (an echo has no echo). */
function echoHit(game: Game, m: Monster, p: Player): void {
  const e = MONSTERS[m.kind].echo!;
  const now = game.world.simTime;
  if ((m.echoUntil ?? 0) > now) return;
  m.echoUntil = now + e.after + 0.1;
  const x = p.x;
  const y = p.y;
  fx(game, m, { kind: 'telegraph', x: round2(x), y: round2(y), r: e.r, dur: e.after });
  game.projectiles.add(e.after, () => {
    const host = hostOf(game, m);
    if (!host) return;
    game.sendNear(x, y, { t: 'fx', kind: 'burst', x: round2(x), y: round2(y), r: e.r, ...skinOf(m) }, m.zone);
    hitCircle(host, m, game.allPlayers(), x, y, e.r, MONSTERS[m.kind].damage * m.dmgMult * e.mult, `${m.kind} echo`);
  });
}

function hostOf(game: Game, m: Monster): Host | undefined {
  return m.zone ? game.dungeons.hostOf(m.zone) : game.mobs.host;
}

// ---------------------------------------------------------------- charge

function startRush(host: Host, m: Monster, target: Player, dist: number): void {
  const game = host.game;
  const now = game.world.simTime;
  const c = MONSTERS[m.kind].charge!;
  const ux = (target.x - m.x) / dist;
  const uy = (target.y - m.y) / dist;
  const len = Math.min(c.range + 1, dist + 1.5);
  m.rush = { ux, uy, start: now + CHARGE_WARN, left: len, hit: [] };
  m.nextCharge = now + c.every;
  m.a = Math.atan2(uy, ux);
  m.ai = 'skill';
  game.mobs.cancelWindup(m);
  fx(game, m, { kind: 'line', x: round2(m.x), y: round2(m.y), x2: round2(m.x + ux * len), y2: round2(m.y + uy * len), r: CHARGE_HALF, dur: CHARGE_WARN });
}

function tickRush(host: Host, m: Monster, players: Iterable<Player>, dt: number): boolean {
  const game = host.game;
  const now = game.world.simTime;
  const r = m.rush!;
  const c = MONSTERS[m.kind].charge!;
  m.a = Math.atan2(r.uy, r.ux);
  if (now < r.start) return true;
  const step = Math.min(r.left, c.speed * dt);
  const moved = slide(host, m, r.ux * step, r.uy * step);
  r.left -= moved;
  const hitR = PLAYER_RADIUS + monsterRadius(m.kind) + CHARGE_HALF * 0.5;
  const dmg = MONSTERS[m.kind].damage * m.dmgMult * c.mult;
  for (const p of players) {
    if (p.dead || zoneOf(p) !== m.zone || r.hit.includes(p.key) || Math.hypot(p.x - m.x, p.y - m.y) > hitR || !host.canHit(m, p)) continue;
    r.hit.push(p.key);
    monsterHitsPlayer(game, m, p, dmg, `${m.kind} charge`);
    pushPlayer(game, host, p, r.ux, r.uy, CHARGE_PUSH);
  }
  game.minions.areaHit(m, m.x, m.y, hitR, dmg);
  if (moved < step * 0.4 && step > 1e-3) {
    // Hit a wall (a tree, a rock, a building): stunned for a moment.
    m.rush = undefined;
    applyStatus(game, { kind: 'monster', m }, 'stun', WALL_STUN_SEC, 1, m.id);
    say(game, m, '💫');
    return true;
  }
  if (r.left <= 0.05) {
    m.rush = undefined;
    m.nextAttack = Math.max(m.nextAttack, now + 0.5);
  }
  return true;
}

// ---------------------------------------------------------------- burrow

function dive(host: Host, m: Monster): void {
  const game = host.game;
  m.burrowed = true;
  m.hidden = true;
  m.burrowUntil = game.world.simTime + BURROW_MAX_SEC;
  m.upUntil = undefined;
  game.mobs.cancelWindup(m);
  fx(game, m, { kind: 'burrow', x: round2(m.x), y: round2(m.y), r: monsterRadius(m.kind) + 0.4 });
}

function tickUnderground(host: Host, m: Monster, players: Iterable<Player>, dt: number): boolean {
  const game = host.game;
  const now = game.world.simTime;
  const def = MONSTERS[m.kind];
  const t = hittable(host, m, players, def.aggroRange * 1.6);
  if (!t) {
    // Nobody to hunt: comes up where it is (no eruption) and wanders.
    surface(host, m);
    return false;
  }
  m.ai = 'chase';
  if (t.d <= (def.burrow?.surface ?? 1.5) || now >= (m.burrowUntil ?? 0)) {
    const sl = def.slam;
    const warn = sl?.warn ?? 0.9;
    const r = sl?.r ?? 1.6;
    m.erupt = { x: t.p.x, y: t.p.y, at: now + warn };
    fx(game, m, { kind: 'telegraph', x: round2(t.p.x), y: round2(t.p.y), r, dur: round2(warn) });
    return true;
  }
  const step = host.speed(m) * BURROW_SPEED * dt;
  slide(host, m, ((t.p.x - m.x) / t.d) * step, ((t.p.y - m.y) / t.d) * step, true);
  m.a = Math.atan2(t.p.y - m.y, t.p.x - m.x);
  return true;
}

function erupt(host: Host, m: Monster, players: Iterable<Player>): void {
  const game = host.game;
  const e = m.erupt!;
  const def = MONSTERS[m.kind];
  m.erupt = undefined;
  // Comes up at the marked spot if it can stand there, else where it is.
  const bx = m.x;
  const by = m.y;
  m.x = e.x;
  m.y = e.y;
  if (slide(host, m, 0.01, 0) === 0 && slide(host, m, -0.01, 0) === 0) {
    m.x = bx;
    m.y = by;
  }
  surface(host, m);
  const r = def.slam?.r ?? 1.6;
  const dmg = def.damage * m.dmgMult * (def.slam?.mult ?? 1.4);
  fx(game, m, { kind: 'burst', x: round2(e.x), y: round2(e.y), r });
  game.minions.areaHit(m, e.x, e.y, r, dmg);
  for (const p of players) {
    if (p.dead || zoneOf(p) !== m.zone || Math.hypot(p.x - e.x, p.y - e.y) > r + PLAYER_RADIUS * 0.5 || !host.canHit(m, p)) continue;
    monsterHitsPlayer(game, m, p, dmg, `${m.kind} eruption`);
  }
  m.nextAttack = Math.max(m.nextAttack, game.world.simTime + 0.4);
}

function surface(host: Host, m: Monster): void {
  const def = MONSTERS[m.kind];
  m.burrowed = false;
  m.hidden = false;
  m.burrowUntil = undefined;
  m.upUntil = host.game.world.simTime + (def.burrow?.up ?? 4);
  fx(host.game, m, { kind: 'burrow', x: round2(m.x), y: round2(m.y), r: monsterRadius(m.kind) + 0.4 });
}

// ---------------------------------------------------------------- heal

function tryHeal(host: Host, m: Monster, now: number): void {
  const h = MONSTERS[m.kind].heal!;
  if (m.healAt !== undefined) return;
  m.nextHeal ??= now + h.every * 0.5;
  if (now < m.nextHeal) return;
  let best: Monster | null = null;
  for (const o of host.monsters()) {
    if (o.hp <= 0 || o.hp >= o.maxHp * HEAL_BELOW || MONSTERS[o.kind].behavior === 'static') continue;
    if (Math.hypot(o.x - m.x, o.y - m.y) > h.r) continue;
    if (!best || o.hp / o.maxHp < best.hp / best.maxHp) best = o;
  }
  m.nextHeal = now + (best ? h.every : 1);
  if (!best) return;
  m.healAt = now + HEAL_WARN;
  m.healId = best.id;
  fx(host.game, m, { kind: 'heal_area', x: round2(best.x), y: round2(best.y), r: monsterRadius(best.kind) + 0.5, dur: HEAL_WARN });
  host.game.sendNear(m.x, m.y, { t: 'fx', kind: 'bolt', x: round2(m.x), y: round2(m.y), x2: round2(best.x), y2: round2(best.y), dur: HEAL_WARN, skin: 'nature' }, m.zone);
}

function landHeal(host: Host, m: Monster): void {
  const h = MONSTERS[m.kind].heal;
  const id = m.healId;
  m.healAt = m.healId = undefined;
  if (!h || !id) return;
  const o = mapOf(host.game, m).get(id);
  if (!o || o.hp <= 0 || Math.hypot(o.x - m.x, o.y - m.y) > h.r + 2) return;
  const add = Math.min(o.maxHp - o.hp, o.maxHp * h.frac);
  if (!(add > 0)) return;
  o.hp += add;
  o.prevHp = o.hp;
  host.game.sendNear(o.x, o.y, { t: 'fx', kind: 'heal', x: round2(o.x), y: round2(o.y), amount: Math.round(add) }, o.zone);
}

/** Cancels every trait action in progress (stunned, frozen). */
export function cancelTraits(m: Monster): void {
  m.rush = undefined;
  m.healAt = m.healId = undefined;
  m.beam = m.riposte = m.shockAt = m.parryUntil = m.dartUntil = undefined;
  // An eruption already marked still comes (it is underground); a stun does not unearth it.
}

// ---------------------------------------------------------------- hits and death

/** After m's hit dealt `dealt` to p: lifesteal, coin theft. */
export function onTraitHit(game: Game, m: Monster, p: Player, dealt: number): void {
  const def = MONSTERS[m.kind];
  if (def.lifesteal && m.hp > 0) m.hp = Math.min(m.maxHp, m.hp + def.lifesteal * dealt);
  if (def.echo && dealt > 0) echoHit(game, m, p);
  if (def.thief && !m.fleeing && Math.random() < def.thief.chance) {
    const n = Math.min(def.thief.coins, countItem(p.inv, 'coin'));
    if (n > 0) {
      removeItem(p.inv, 'coin', n);
      m.stolen = (m.stolen ?? 0) + n;
      game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.9), text: `-${n} 🟡` }, zoneOf(p));
      const s = game.sessionOf(p.key);
      if (s) game.toast(s, `💰 ${def.name} cướp ${n} xu! Hạ nó để lấy lại.`, 'error');
    }
  }
}

/**
 * The monster died (it is already off its map): splits, its death burst, stolen coins back to the killer. `killer` = the
 * player credited with the kill, if any. Called from combat.ts onMonsterDead.
 */
export function onTraitDeath(game: Game, host: Host | undefined, m: Monster, killer: Player | undefined): void {
  const def = MONSTERS[m.kind];
  if (def.split && host && !m.minionOf) split(game, host, m, def.split.kind, def.split.n);
  if (def.deathBurst) deathBurst(game, host, m);
  if ((m.stolen ?? 0) > 0 && killer) {
    const n = m.stolen!;
    const got = n - addItem(killer.inv, 'coin', n);
    const s = game.sessionOf(killer.key);
    if (s && got > 0) game.toast(s, `💰 Lấy lại ${got} xu từ ${def.name}`);
  }
}

function split(game: Game, host: Host, m: Monster, kind: MonsterKind, n: number): void {
  const packId = `sp${m.id}`;
  let made = 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const z = host.summon(kind, m.x + Math.cos(a) * SPLIT_SPREAD * 0.3, m.y + Math.sin(a) * SPLIT_SPREAD * 0.3, m);
    if (!z) continue;
    // Real monsters (drops, XP), not minions: they do not crumble with their parent.
    z.minionOf = undefined;
    z.minionVanish = undefined;
    z.packId = packId;
    if (m.provokeKey) {
      z.packKey = m.provokeKey;
      z.packUntil = game.world.simTime + PROVOKE_SEC / 2;
    }
    made++;
  }
  if (made) game.sendNear(m.x, m.y, { t: 'fx', kind: 'split', x: round2(m.x), y: round2(m.y), amount: made, r: SPLIT_SPREAD }, m.zone);
}

function deathBurst(game: Game, host: Host | undefined, m: Monster): void {
  const b = MONSTERS[m.kind].deathBurst!;
  const x = m.x;
  const y = m.y;
  const zone = m.zone;
  const dmg = MONSTERS[m.kind].damage * m.dmgMult * b.mult;
  game.sendNear(x, y, { t: 'fx', kind: 'telegraph', x: round2(x), y: round2(y), r: b.r, dur: round2(b.warn) }, zone);
  game.projectiles.add(b.warn, () => {
    game.sendNear(x, y, { t: 'fx', kind: b.status === 'burn' ? 'burst' : 'burst', x: round2(x), y: round2(y), r: b.r, ...(b.status === 'burn' ? { skin: 'fire' as const } : b.status === 'slow' ? { skin: 'ice' as const } : {}) }, zone);
    for (const p of game.allPlayers()) {
      if (p.dead || zoneOf(p) !== zone || Math.hypot(p.x - x, p.y - y) > b.r + PLAYER_RADIUS * 0.5) continue;
      if (host && !host.canHit(m, p)) continue;
      const dealt = monsterHitsPlayer(game, m, p, dmg, `${m.kind} burst`, { noOnHit: true });
      if (dealt > 0 && b.status && !p.dead) applyStatus(game, { kind: 'player', p }, b.status, b.statusDur ?? 3, b.status === 'slow' ? 0.4 : dmg * 0.2, m.id);
    }
  });
}
