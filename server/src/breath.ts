/**
 * Breath in the underwater layer (rules and numbers: shared/underwater.ts). Player.breath: seconds left, saved only while it matters.
 * Outdoors under water it drains (sprinting faster, sprint.ts); air vents, a link and every room fill it up; on any other layer it is
 * full. Empty: DROWN_FRAC of max hp per second. ward_tide stops the drain.
 */
import { BREATH_REFILL_SEC, DROWN_FRAC, LINK_RANGE, Terrain, breathMax, layerAt } from '../../shared/index';
import type { Game } from './game';
import { hasWard } from './hazards';
import { damagePlayer } from './combat';
import type { Player } from './players';
import { perkOf } from './factions';

/** In the open water right now (rooms and lairs have air). */
export function submerged(p: { x: number; y: number; dungeon?: unknown }): boolean {
  return !p.dungeon && layerAt(p.x, p.y) === 'underwater';
}

export const maxBreath = (p: Player): number => breathMax(perkOf(p, 'gills'), p.equip.cloak?.item);

export function addBreath(p: Player, sec: number): void {
  p.breath = Math.max(0, Math.min(maxBreath(p), p.breath + sec));
}

export function tickBreath(game: Game, p: Player, dt: number): void {
  const max = maxBreath(p);
  if (!submerged(p)) {
    // In a room below it fills like at a vent; anywhere else there is nothing to hold.
    p.breath = p.dungeon ? Math.min(max, p.breath + (max / BREATH_REFILL_SEC) * dt) : max;
    return;
  }
  const air = game.world.terrainAt(Math.floor(p.x), Math.floor(p.y)) === Terrain.AirVent || game.layers.airNear(p.x, p.y, LINK_RANGE);
  if (air) addBreath(p, (max / BREATH_REFILL_SEC) * dt);
  else if (!hasWard(p, 'water')) addBreath(p, -dt);
  if (p.breath <= 0) damagePlayer(game, p, p.eff.maxHp * DROWN_FRAC * dt, { fx: false, by: 'drown' });
}

/** SelfState fields. */
export function breathView(p: Player): { breath?: number; breathMax?: number } {
  return submerged(p) ? { breath: Math.ceil(p.breath), breathMax: maxBreath(p) } : {};
}
