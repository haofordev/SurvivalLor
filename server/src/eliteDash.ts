/**
 * Elite / champion short dash and the dungeon / lair chase leash (2026-12-18, shared/movement.ts; agent W).
 * - tryEliteDash / eliteDashBusy are called from monsterai.ts (archetypeEngage / archetypeBusy), so every host uses
 *   them: open world, dungeon floors, lairs.
 * - leashAllows / leashGiveUp / leashReturning are called from dungeons.ts mobAi (normal monsters of floors and lairs).
 * State lives in WeakMaps (no Monster fields).
 */
import { ELITE_DASH, CHASE_IGNORE_SEC, CHASE_LEASH_SEC, MONSTERS, PLAYER_RADIUS } from '../../shared/index';
import { isBossKind, monsterHitsPlayer } from './combat';
import type { Host } from './monsterai';
import { monsterRadius, type Monster } from './monsters';
import type { Player } from './players';
import { monsterDisabled, monsterMoveMult } from './status';
import { round2 } from './util';

interface Dash {
  x: number;
  y: number;
  sx: number;
  sy: number;
  at: number;
  until: number;
}
const dashes = new WeakMap<Monster, Dash>();
const nextDash = new WeakMap<Monster, number>();

/** Elite / champion melee monsters (not bosses, minions, ranged, casters, flyers, passive animals). */
export function canDash(m: Monster): boolean {
  if (!m.tier || m.minionOf || isBossKind(m.kind)) return false;
  const beh = MONSTERS[m.kind].behavior;
  return beh !== 'ranged' && beh !== 'caster' && beh !== 'flyer' && beh !== 'passive';
}

/** Starts a dash at `target` when in range and ready; true = started (the caller does nothing else this tick). */
export function tryEliteDash(host: Host, m: Monster, target: Player, dist: number): boolean {
  if (!canDash(m) || dashes.has(m)) return false;
  const now = host.game.world.simTime;
  const next = nextDash.get(m);
  if (next === undefined) {
    nextDash.set(m, now + ELITE_DASH.every * 0.5);
    return false;
  }
  if (now < next || dist < ELITE_DASH.minDist || dist > ELITE_DASH.maxDist) return false;
  if (!host.canHit(m, target) || !host.los(m.x, m.y, target.x, target.y)) return false;
  nextDash.set(m, now + ELITE_DASH.every);
  dashes.set(m, { x: target.x, y: target.y, sx: m.x, sy: m.y, at: now + ELITE_DASH.warn, until: now + ELITE_DASH.warn + ELITE_DASH.range / ELITE_DASH.speed + 0.3 });
  m.ai = 'skill';
  m.a = Math.atan2(target.y - m.y, target.x - m.x);
  const g = host.game;
  g.sendNear(target.x, target.y, { t: 'fx', kind: 'telegraph', x: round2(target.x), y: round2(target.y), r: ELITE_DASH.radius, dur: round2(ELITE_DASH.warn + 0.2) }, host.zone);
  g.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 1), text: '⚡' }, host.zone);
  return true;
}

/** A dash in progress takes the tick (wait during the warning, then rush and hit on arrival). */
export function eliteDashBusy(host: Host, m: Monster, players: Iterable<Player>, dt: number): boolean {
  const d = dashes.get(m);
  if (!d) return false;
  const now = host.game.world.simTime;
  if (monsterDisabled(m, now)) {
    dashes.delete(m);
    return false;
  }
  if (now < d.at) return true;
  const left = Math.hypot(d.x - m.x, d.y - m.y);
  const travelled = Math.hypot(m.x - d.sx, m.y - d.sy);
  if (left > 0.3 && travelled < ELITE_DASH.range && now < d.until) {
    const bx = m.x;
    const by = m.y;
    host.moveTo(m, d.x, d.y, Math.min(left, ELITE_DASH.speed * dt * monsterMoveMult(m, now)));
    if (Math.hypot(m.x - bx, m.y - by) > 1e-3) return true;
  }
  dashes.delete(m);
  const hit = MONSTERS[m.kind].damage * m.dmgMult * ELITE_DASH.mult;
  host.game.sendNear(m.x, m.y, { t: 'fx', kind: 'burst', x: round2(m.x), y: round2(m.y), r: ELITE_DASH.radius }, host.zone);
  host.game.minions.areaHit(m, m.x, m.y, ELITE_DASH.radius, hit);
  for (const p of players) {
    if (p.dead || Math.hypot(p.x - m.x, p.y - m.y) > ELITE_DASH.radius + PLAYER_RADIUS * 0.5 || !host.canHit(m, p)) continue;
    monsterHitsPlayer(host.game, m, p, hit, `${m.kind} dash`);
  }
  m.nextAttack = Math.max(m.nextAttack, now + 0.4);
  return true;
}

/** Test helper: the pending dash of m (or undefined). */
export function dashOf(m: Monster): Readonly<Dash> | undefined {
  return dashes.get(m);
}

// ---------------------------------------------------------------- Chase leash (dungeons, lairs)

interface Chase {
  key: string;
  since: number;
  reachedAt: number;
  /** Shortest gap (walking steps, or tiles) seen in this chase: getting closer counts as progress. */
  best: number;
}
/** Getting this much closer than ever before in the chase restarts the leash timer (a long way around walls). */
const LEASH_PROGRESS = 1;
const chases = new WeakMap<Monster, Chase>();
const ignores = new WeakMap<Monster, Map<string, number>>();

/** Reach used by the leash: the ranged range for shooters, melee reach (+ slack) otherwise. */
function leashReach(m: Monster): number {
  const r = MONSTERS[m.kind].ranged;
  return r ? r.range : PLAYER_RADIUS + monsterRadius(m.kind) + 0.9;
}

/** m does not ignore player `key` right now (pickTarget filter). */
export function leashAllows(m: Monster, key: string, now: number): boolean {
  const until = ignores.get(m)?.get(key);
  return until === undefined || now >= until;
}

/**
 * Per tick while m chases `p` at distance `dist` (`gap` = walking steps when known): true = it chased CHASE_LEASH_SEC
 * without getting within reach or closer than ever before (by LEASH_PROGRESS), so it gives up (and ignores p for CHASE_IGNORE_SEC).
 */
export function leashGiveUp(m: Monster, p: Player, dist: number, now: number, gap = dist): boolean {
  let c = chases.get(m);
  if (!c || c.key !== p.key) {
    c = { key: p.key, since: now, reachedAt: now, best: gap };
    chases.set(m, c);
  }
  if (dist <= leashReach(m)) c.reachedAt = now;
  if (gap < c.best - LEASH_PROGRESS) {
    c.best = gap;
    c.reachedAt = now;
  }
  if (now - c.reachedAt < CHASE_LEASH_SEC) return false;
  chases.delete(m);
  let map = ignores.get(m);
  if (!map) ignores.set(m, (map = new Map()));
  map.set(p.key, now + CHASE_IGNORE_SEC);
  m.targetKey = undefined;
  return true;
}

/** m gave up a chase less than CHASE_IGNORE_SEC ago (walks back home meanwhile). */
export function leashReturning(m: Monster, now: number): boolean {
  const map = ignores.get(m);
  if (!map) return false;
  for (const until of map.values()) if (now < until) return true;
  return false;
}
