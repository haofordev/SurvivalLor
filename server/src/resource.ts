/**
 * Class resource (ResourceDef, shared/class): points held (Player.res), the events that fill it, decay or regeneration, onFull. The passives
 * per point are in Player.power (computePower counts whole points), so the power is recomputed only when the whole number changes.
 *
 * - `hold` runs from the last gain; `still` and `moving` are gains per second, so they stop the decay too.
 * - A full bar fires onFull once and empties (unless onFull.keep). A burst does its `mult` as a skill hit around the owner.
 * - The mechanic belongs to the path: when another one takes over (evolution), the points start over (full with startFull, else 0).
 */
import type { ResourceDef } from '../../shared/index';
import { resourceBurst } from './combat';
import type { Game } from './game';
import { refreshPower, zoneOf, type Player } from './players';
import { applyStatus, selfPower } from './status';
import { round2 } from './util';

export type ResourceEvent = keyof ResourceDef['gain'];

/** Not moved for this long = standing still. */
export const STILL_AFTER_SEC = 0.25;

/** The mechanic of `p`, with its points initialized. */
function mechanic(p: Player): ResourceDef | null {
  const r = p.power.resource;
  const name = r?.name ?? '';
  if (p.resOf !== name) {
    p.resOf = name;
    p.resAt = -1e9;
    setPoints(p, r?.startFull ? r.max : 0);
  }
  return r;
}

function setPoints(p: Player, v: number): void {
  const max = p.power.resource?.max ?? 0;
  const next = Math.max(0, Math.min(max, v));
  const whole = Math.floor(next) !== Math.floor(p.res);
  p.res = next;
  if (whole) refreshPower(p);
}

/** Seconds `p` has been standing still. */
export function stillSec(game: Game, p: Player): number {
  const s = game.world.simTime - p.movedSim;
  return s > STILL_AFTER_SEC ? s : 0;
}

/** Whole points `p` can spend. */
export function pointsOf(p: Player): number {
  return mechanic(p) ? Math.floor(p.res + 1e-9) : 0;
}

/** Takes points (a skill's `spend`). */
export function takePoints(p: Player, n: number): void {
  if (mechanic(p)) setPoints(p, p.res - n);
}

/** Adds points (skill `gain`, events); negative = loses them. Reaching the maximum fires onFull. */
export function addPoints(game: Game, p: Player, n: number): void {
  const r = mechanic(p);
  if (!r || p.dead || !n) return;
  const before = p.res;
  if (n > 0) p.resAt = game.world.simTime;
  setPoints(p, p.res + n);
  if (n > 0 && before < r.max && p.res >= r.max) full(game, p, r);
}

function full(game: Game, p: Player, r: ResourceDef): void {
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'gain', x: round2(p.x), y: round2(p.y), amount: r.max }, zoneOf(p));
  const f = r.onFull;
  if (!f) return;
  // Emptied first: hits of the burst may fill it again, never fire it twice.
  if (f.burst || !f.keep) setPoints(p, 0);
  if (f.status) applyStatus(game, { kind: 'player', p }, f.status.id, f.status.dur, selfPower(p, f.status.id, f.status.power), p.key);
  if (f.burst) resourceBurst(game, p, f.burst);
}

/** Something the class resource may fill on happened `n` times (hurt: per 10% of max hp). No-op for classes that do not use it. */
export function resourceEvent(game: Game, p: Player, ev: ResourceEvent, n = 1): void {
  const g = p.power.resource?.gain[ev];
  if (g && n > 0) addPoints(game, p, g * n);
}

/** At most one event of a kind per moment: an area hit counts once, however many it reached. */
const lastOnce = new WeakMap<Player, Partial<Record<ResourceEvent, number>>>();
export function resourceEventOnce(game: Game, p: Player, ev: ResourceEvent): void {
  const now = game.world.simTime;
  let at = lastOnce.get(p);
  if (!at) lastOnce.set(p, (at = {}));
  if (at[ev] === now) return;
  at[ev] = now;
  resourceEvent(game, p, ev);
}

/** A monster's hit got through to `p`'s hp: `lost` hp. */
export function resourceHurt(game: Game, p: Player, lost: number): void {
  if (mechanic(p)?.lostWhenHit) setPoints(p, 0);
  resourceEvent(game, p, 'hurt', lost / (0.1 * p.eff.maxHp));
}

/** Per tick (players.ts updateVitals): standing / moving gains, then decay or regeneration. */
export function tickResource(game: Game, p: Player, dt: number): void {
  const r = mechanic(p);
  if (!r || p.dead) return;
  resourceEvent(game, p, stillSec(game, p) > 0 ? 'still' : 'moving', dt);
  if (r.decay < 0) setPoints(p, p.res - r.decay * dt);
  else if (r.decay > 0 && p.res > 0 && game.world.simTime - p.resAt >= (r.hold ?? 0)) setPoints(p, p.res - r.decay * dt);
}
