/*
 * Underwater rules (2026-12-23), for the zones of layer 'underwater' (reef, atlantis). Contract.
 *
 * - Breath: BREATH_SEC seconds (race perk gills, diving gear and ward_tide add to it: breathMax). It drains outdoors in the layer, refills
 *   fast on an air source: Terrain.AirVent tiles, inside any building (rooms have air), next to a link. Empty: DROWN_FRAC of max hp per
 *   second (can kill). SelfState.breath / breathMax only while in the layer. HUD: a breath bar with a warning at BREATH_WARN.
 * - Diving gear is a cloak-slot item (diving_suit, tide_mantle) or the consumable ward_tide (WARD_SEC: breath does not drain).
 * - Movement: SWIM_SPEED outside seabed roads; Terrain.Current tiles push along their arrow; sprint works and drains breath ×SPRINT_BREATH.
 * - No thirst from heat, no wetness, no fire: burn on players and monsters lasts half as long, lightning hits ×1.25, campfires cannot be
 *   built (the layer has no free building). Bows and crossbows reach 60% (UNDERWATER_RANGE).
 */
export const BREATH_SEC = 100;
export const BREATH_REFILL_SEC = 4;
export const BREATH_WARN = 0.3;
export const DROWN_FRAC = 0.05;
export const SPRINT_BREATH = 1.6;
export const SWIM_SPEED = 0.85;
export const CURRENT_PUSH = 1.6;
export const UNDERWATER_RANGE = 0.6;
export const UNDERWATER_BURN = 0.5;
export const UNDERWATER_LIGHTNING = 1.25;
export const DIVE_GEAR: Record<'diving_suit' | 'tide_mantle', { breath: number; swim: number }> = {
  diving_suit: { breath: 140, swim: 0 },
  tide_mantle: { breath: 260, swim: 0.15 },
};
/**
 * Unit vector a Terrain.Current tile pushes along. Neighbouring tiles agree (CURRENT_CELL² patches), so a stream carries a swimmer on
 * instead of shaking them; the push is always slower than swimming, so nobody gets stuck in one.
 */
export const CURRENT_CELL = 6;
export function currentDir(tx: number, ty: number): [number, number] {
  const k = (((Math.floor(tx / CURRENT_CELL) + Math.floor(ty / CURRENT_CELL) * 3) % 8) + 8) % 8;
  const a = (k * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
}
/** Seconds of breath a character holds. */
export function breathMax(gillsPerk: number, cloak: string | null | undefined): number {
  const g = cloak && cloak in DIVE_GEAR ? DIVE_GEAR[cloak as keyof typeof DIVE_GEAR].breath : 0;
  return Math.round((BREATH_SEC + g) * (1 + gillsPerk));
}
