/**
 * The awakening wheels (2026-12-21, user request: "the visual chart should be distributed the same as its percent figure and
 * user should be the one to rolls themselves by interact with the spin … visual based instead of random rng").
 *
 * Two wheels per character, one spin each: first the class RANK (slices as wide as WHEEL_ODDS), then the TALENT (equal
 * slices). There is no random number: the result is the slice under the pointer when the wheel stops.
 *
 * - The disc turns slowly from the moment the wheel opens (WHEEL.IDLE_DPS, from angle 0).
 * - Press and hold: the power bar runs up and down (WHEEL.RAMP_MS each way). Release: the disc gets spinSpeed(hold) and
 *   slows down evenly (WHEEL.FRICTION) until it stands still.
 * - The SERVER measures the open / press / release times with its own clock and works out start and speed (server/src/spin.ts);
 *   the client draws the same motion and settles on the server's numbers. One millisecond moves the landing by about 2–4°,
 *   so nobody can aim for a slice: the chance of a slice is its width.
 *
 * Angles are degrees clockwise; the pointer is at the top; slices start at the top of the disc at rotation 0.
 */
import { TALENTS, TALENT_ORDER } from './progression';
import { WHEEL_ODDS, type Tier } from './tiers';
import type { TalentId } from './types';

export const WHEEL = {
  IDLE_DPS: 90,
  RAMP_MS: 900,
  SPEED_MIN: 800,
  SPEED_MAX: 1600,
  FRICTION: 400,
} as const;

export type SpinStage = 'rank' | 'talent';

export interface Slice<T> {
  id: T;
  from: number;
  to: number;
}

function slicesOf<T>(parts: readonly (readonly [T, number])[]): Slice<T>[] {
  const sum = parts.reduce((n, [, w]) => n + w, 0);
  let at = 0;
  return parts.map(([id, w], i) => {
    const from = at;
    at = i === parts.length - 1 ? 360 : at + (w / sum) * 360;
    return { id, from, to: at };
  });
}

/** Thin slices sit between wide ones, so each can be seen and labelled. */
const RANK_RING: Tier[] = ['F', 'SS', 'E', 'A', 'D', 'S', 'C', 'SSS', 'B'];
export const RANK_SLICES: Slice<Tier>[] = slicesOf(RANK_RING.map((t) => [t, WHEEL_ODDS[t]] as const));
export const TALENT_SLICES: Slice<TalentId>[] = slicesOf(TALENT_ORDER.filter((id) => TALENTS[id].enabled !== false).map((id) => [id, 1] as const));

/** Slice under the pointer when the disc is turned by `rot` degrees. */
export function sliceAt<T>(slices: readonly Slice<T>[], rot: number): Slice<T> {
  const a = ((-rot % 360) + 360) % 360;
  return slices.find((s) => a >= s.from && a < s.to) ?? slices[slices.length - 1];
}

/** Power bar 0..1 after holding `ms`: up, down, up… */
export function spinPower(ms: number): number {
  const x = (Math.max(0, ms) / WHEEL.RAMP_MS) % 2;
  return x <= 1 ? x : 2 - x;
}

/** Speed (degrees per second) given by a release after holding `ms`. */
export function spinSpeed(ms: number): number {
  return WHEEL.SPEED_MIN + (WHEEL.SPEED_MAX - WHEEL.SPEED_MIN) * spinPower(ms);
}

/** Seconds until a disc released at `speed` stands still. */
export function spinTime(speed: number): number {
  return speed / WHEEL.FRICTION;
}

/** Rotation `t` seconds after a release at rotation `start` with `speed`. */
export function spinAngle(start: number, speed: number, t: number): number {
  const u = Math.min(Math.max(0, t), spinTime(speed));
  return start + speed * u - (WHEEL.FRICTION * u * u) / 2;
}

/** Rotation of the disc before the release, `ms` after the wheel opened. */
export function idleAngle(ms: number): number {
  return ((Math.max(0, ms) / 1000) * WHEEL.IDLE_DPS) % 360;
}

/** Where a spin comes to rest. */
export function restAngle(start: number, speed: number): number {
  return spinAngle(start, speed, spinTime(speed));
}
