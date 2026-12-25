/**
 * Sprint (2026-12-18, shared/movement.ts; agent W): C2S pos {sp: 1} while the player holds Shift (or the touch 🏃
 * toggle). players.ts handlePos multiplies its speed cap by sprintCapMult and calls sprintDrain after an accepted move.
 */
import { SPRINT_BREATH, SPRINT_GRACE_SEC, SPRINT_MULT, SPRINT_STAMINA_FRAC } from '../../shared/index';
import { addBreath, submerged } from './breath';
import type { Game } from './game';
import type { Player } from './players';

/** simTime when the player's stamina last ran out while sprinting (runtime only). */
const emptyAt = new WeakMap<Player, number>();

/** Speed cap multiplier for this `pos`: SPRINT_MULT when it asks to sprint and still may (stamina, grace). */
export function sprintCapMult(game: Game, p: Player, m: Record<string, unknown>): number {
  if (m.sp !== 1) return 1;
  if (p.stamina > 0) return SPRINT_MULT;
  const at = emptyAt.get(p);
  return at !== undefined && game.world.simTime - at <= SPRINT_GRACE_SEC ? SPRINT_MULT : 1;
}

/** After an accepted sprinting move of `elapsed` real seconds: spend stamina, hold the stamina regen back. */
export function sprintDrain(game: Game, p: Player, m: Record<string, unknown>, elapsed: number, moved: number): void {
  if (m.sp !== 1 || !(moved > 0.01) || !(elapsed > 0)) return;
  const now = game.world.simTime;
  if (submerged(p)) addBreath(p, -(SPRINT_BREATH - 1) * elapsed); // the plain second drains in breath.ts
  p.lastHitSim = now; // no stamina regen while sprinting (STAMINA_REGEN_DELAY_SEC after)
  if (p.stamina <= 0) return;
  p.stamina = Math.max(0, p.stamina - SPRINT_STAMINA_FRAC * p.eff.maxStamina * elapsed);
  if (p.stamina <= 0) emptyAt.set(p, now);
}
