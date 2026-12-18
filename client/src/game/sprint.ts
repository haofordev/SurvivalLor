/**
 * Client side of the sprint (2026-12-18, shared/movement.ts; agent W). Shift held (or the touch 🏃 toggle) while
 * moving: SPRINT_MULT × speed, stamina drains locally (the server's snapshot corrects it), C2S pos carries sp: 1.
 */
import { SPRINT_START_FRAC, SPRINT_STAMINA_FRAC } from '../../../shared/index';

export class Sprint {
  /** Sprinting this frame. */
  active = false;

  /**
   * Every frame. held = Shift / toggle, moving = movement input. Starts only with SPRINT_START_FRAC of max stamina,
   * stops at 0. Spends the predicted stamina on `me` (optimistic until the next snapshot).
   */
  update(held: boolean, moving: boolean, me: { stamina: number; maxStamina: number }, dt: number): boolean {
    if (!held || !moving || me.maxStamina <= 0) {
      this.active = false;
      return false;
    }
    if (!this.active) this.active = me.stamina > 0 && me.stamina >= SPRINT_START_FRAC * me.maxStamina;
    else if (me.stamina <= 0) this.active = false;
    if (this.active) me.stamina = Math.max(0, me.stamina - SPRINT_STAMINA_FRAC * me.maxStamina * dt);
    return this.active;
  }
}
