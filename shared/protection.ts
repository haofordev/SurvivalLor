/**
 * Protected time (2026-12-21, user request "there should be protected time when create characters and rolling talents").
 *
 * While a player is choosing on a full-screen overlay they cannot act, so the server protects them (server/src/protection.ts):
 * no damage, no harmful status from monsters, no monster targets or hunts them; hunger, thirst and fatigue stand still
 * (not during 'grace', when they play already).
 *
 * - look:   the first-login look picker, until C2S look (no time limit, the character cannot do anything yet).
 * - awaken: the Class Awakening choice, C2S awakenOpen { open: true }, at most AWAKEN_SEC. Only for a Survivor who may awaken,
 *           AWAKEN_CALM_SEC out of combat, and once per AWAKEN_AGAIN_SEC (so it is no free invulnerability).
 * - wheel:  from C2S awaken until C2S wheelSeen (or closing the wheel), at most WHEEL_SEC; also on login while a spin is pending or
 *           its result was not seen; opening the wheel later follows the same limits as 'awaken'.
 * - grace:  a few seconds after each of them, to look around.
 *
 * It ends early when the player acts (attack, skill, build, chest, lair…), and outside 'grace' when they walk.
 */
export type ProtectKind = 'look' | 'awaken' | 'wheel' | 'grace';

export const PROTECT = {
  AWAKEN_SEC: 60,
  AWAKEN_CALM_SEC: 3,
  AWAKEN_AGAIN_SEC: 120,
  /** Two spins the player makes. */
  WHEEL_SEC: 60,
  /** After the first look: a new character looks around. */
  GRACE_NEW_SEC: 10,
  /** After the wheel, or after closing the awakening without choosing. */
  GRACE_SEC: 5,
} as const;

/** SelfState.protect: left = seconds (null = until the choice is made). */
export interface ProtectView {
  kind: ProtectKind;
  left: number | null;
}
