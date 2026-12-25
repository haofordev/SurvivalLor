/**
 * Flying projectiles (2026-12-17 combat update): a bow arrow takes dist / speed seconds to arrive (fx 'arrow' shows
 * it), and its damage only lands then. Each projectile is a closure run once when its time comes (game tick), so a
 * hit can never land twice. Homing arrows follow their monster: they hit it wherever it is, unless it died, was
 * removed, or ran far out of range meanwhile. House turret shots stay instant (towers.ts).
 */
import type { SkillFx, VfxSpec } from '../../shared/index';
import type { Game } from './game';
import type { Monster } from './monsters';
import { zoneOf, type Player } from './players';
import { round2 } from './util';

/** A homing arrow misses a monster that got farther than its range + this from where it was shot. */
const ARROW_LEAVE_SLACK = 3;

interface Projectile {
  /** simTime of arrival. */
  at: number;
  land: () => void;
}

export class ProjectileSystem {
  private list: Projectile[] = [];

  constructor(private readonly game: Game) {}

  get size(): number {
    return this.list.length;
  }

  /** Runs `land` once, `delay` seconds of world time from now. */
  add(delay: number, land: () => void): void {
    this.list.push({ at: this.game.world.simTime + Math.max(0, delay), land });
  }

  clear(): void {
    this.list = [];
  }

  /** Per tick: lands every projectile whose time has come (removed first, so it never lands twice). */
  update(): void {
    if (!this.list.length) return;
    const now = this.game.world.simTime;
    const due: Projectile[] = [];
    const keep: Projectile[] = [];
    for (const pr of this.list) (pr.at <= now ? due : keep).push(pr);
    if (!due.length) return;
    this.list = keep;
    for (const pr of due) pr.land();
  }
}

/** The monster map a monster lives in (its dungeon floor, or the open world). */
export function monsterMapOf(game: Game, m: Monster): Map<string, Monster> | undefined {
  return m.zone ? game.dungeons.monstersOf(m.zone) : game.monsters;
}

export interface ShotLook {
  skin?: SkillFx;
  /** How a spell looks and flies (shared/vfx.ts). */
  vfx?: VfxSpec;
  /** The monster it follows. */
  to?: string;
  /** Number of a straight shot that endShot may stop on its way. */
  id?: number;
}

/** fx 'arrow' (or 'bolt': any spell) from (x, y) to (x2, y2) to the players near the shooter; returns the flight time. */
export function arrowFx(game: Game, p: Player, x2: number, y2: number, speed: number, kind: 'arrow' | 'bolt' = 'arrow', o: ShotLook = {}): number {
  const dur = Math.hypot(x2 - p.x, y2 - p.y) / speed;
  game.sendNear(p.x, p.y, { t: 'fx', kind, x: round2(p.x), y: round2(p.y), x2: round2(x2), y2: round2(y2), dur: round2(dur), ...look(o) }, zoneOf(p));
  return dur;
}

function look(o: ShotLook): object {
  const v = o.vfx;
  return {
    ...(o.skin ? { skin: o.skin } : {}),
    ...(v ? { v: v.shape } : {}),
    ...(v && v.size !== 1 ? { k: v.size } : {}),
    ...(v?.motion === 'lob' ? { arc: 1 as const } : {}),
    ...(o.to ? { to: o.to } : {}),
    ...(o.id !== undefined ? { id: o.id } : {}),
  };
}

let shotIds = 0;
export const nextShotId = (): number => (shotIds = (shotIds + 1) % 1e6);

/** The straight shot `id` met its last monster at (x, y): every client ends it there. */
export function endShot(game: Game, p: Player, id: number, x: number, y: number): void {
  game.sendNear(x, y, { t: 'fx', kind: 'shotEnd', x: round2(x), y: round2(y), id }, zoneOf(p));
}

export interface Shot {
  speed: number;
  range: number;
  /** false = the caller already sent the arrow fx (one fx for a piercing shot). */
  fx?: boolean;
  kind?: 'arrow' | 'bolt';
  skin?: SkillFx;
  vfx?: VfxSpec;
}

/** Shoots a homing arrow from `p` at `target`: the fx now, `land` on arrival if the target still lives within reach. */
export function fireArrow(game: Game, p: Player, target: Monster, shot: Shot, land: () => void): void {
  const ox = p.x;
  const oy = p.y;
  const dur = shot.fx === false ? Math.hypot(target.x - ox, target.y - oy) / shot.speed : arrowFx(game, p, target.x, target.y, shot.speed, shot.kind, { skin: shot.skin, vfx: shot.vfx, to: target.id });
  game.projectiles.add(dur, () => {
    const map = monsterMapOf(game, target);
    if (!map || map.get(target.id) !== target || target.hp <= 0) return; // died or gone meanwhile
    if (Math.hypot(target.x - ox, target.y - oy) > shot.range + ARROW_LEAVE_SLACK) return; // ran out of range
    land();
  });
}
