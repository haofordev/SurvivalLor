/**
 * Movement round (2026-12-18, "13 problems" item 11; agent W): sprint, dungeon / lair monster speed cap and chase
 * leash, elite dashes. Numbers chosen by Claude, not yet approved by the user.
 *
 * SPRINT (hold Shift; touch: the 🏃 toggle button)
 * - While sprinting and moving the player walks SPRINT_MULT × faster (on top of every other speed multiplier) and
 *   spends SPRINT_STAMINA_FRAC of max stamina per second (about 14 s from full to empty). Sprinting also counts as
 *   activity for stamina regeneration (no regen while sprinting, STAMINA_REGEN_DELAY_SEC after).
 * - The client starts a sprint only with at least SPRINT_START_FRAC of max stamina and stops at 0.
 * - The server (C2S pos {sp: 1}) allows sprint speed while the player's stamina is above 0, or ran out less than
 *   SPRINT_GRACE_SEC ago (latency: the client learns the 0 one snapshot later). Without `sp` the walking cap applies.
 *   Pretending to sprint without moving costs stamina but gives nothing.
 *
 * MONSTERS
 * - Dungeon floors and lairs: normal monsters (not the floor / lair boss) never walk faster than
 *   DUNGEON_NORMAL_SPEED_MAX (below the player's walking speed), tiers and the swift mod included. Elites and
 *   champions get a short telegraphed dash instead (ELITE_DASH), bosses keep their charge.
 * - Chase leash (dungeons and lairs): a normal monster that chased one player for CHASE_LEASH_SEC without getting
 *   within its reach gives up, ignores that player for CHASE_IGNORE_SEC and walks back toward its spawn spot.
 * - ELITE_DASH (elite / champion melee monsters, open world, dungeons and lairs): when its target is between minDist
 *   and maxDist tiles away (straight line clear), every `every` s it marks the target's spot (fx telegraph of
 *   `radius`), waits `warn` s, then rushes `speed` tiles/s toward that spot (at most `range` tiles); players within
 *   `radius` of where it stops take `mult` × its hit. Step aside during the warning to dodge it.
 * - Open world: every normal monster (any tier, swift included) walks slower than a sprinting player, so a careful
 *   player can always run away (test-events checks it).
 */
import { PLAYER_SPEED } from './constants';

export const SPRINT_MULT = 1.35;
/** Fraction of max stamina spent per second of sprinting. */
export const SPRINT_STAMINA_FRAC = 0.07;
/** The client starts a sprint only with at least this fraction of max stamina. */
export const SPRINT_START_FRAC = 0.05;
/** The server still allows sprint speed this long after stamina hit 0 (seconds). */
export const SPRINT_GRACE_SEC = 0.75;

/** Sprinting walking speed (before terrain, statuses and the like). */
export const SPRINT_SPEED = PLAYER_SPEED * SPRINT_MULT;

/**
 * Open world: no normal monster walks faster than this (tiles/s), tiers and the swift mod included, so a sprinting
 * player (SPRINT_SPEED 4.725) always gets away. Bosses, dashes, leaps and fleeing animals are not capped.
 */
export const OPEN_WORLD_SPEED_MAX = 4.4;
/** Normal monsters in dungeons and lairs walk at most this fast (tiles/s; players walk 3.5). */
export const DUNGEON_NORMAL_SPEED_MAX = 3.2;
/** Chase leash (dungeons, lairs): seconds of chasing without reaching the target before giving up. */
export const CHASE_LEASH_SEC = 10;
/** ... then the player is ignored this long. */
export const CHASE_IGNORE_SEC = 6;

export const ELITE_DASH = { every: 7, minDist: 3, maxDist: 7, warn: 0.6, speed: 8, range: 5, radius: 1.2, mult: 1 } as const;
