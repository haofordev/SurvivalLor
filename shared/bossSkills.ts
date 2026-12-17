/**
 * Boss skills (kỹ năng boss), 2026-12-17: Chúa ổ (nest_lord) and Hộ vệ cổ đại (guardian). The user found the bosses
 * too weak ("máu quá ít", "boss cần có skill") and too easy to beat by hit-and-run. Every skill is telegraphed, so it
 * can be dodged; skill damage is `mult` × the boss's own hit (MonsterDef.damage × its spawn multiplier). The server
 * runs them (server/src/bossSkills.ts); the client only draws the warning circles and texts it is sent.
 * Dungeon bosses (Chúa hầm ngục, dungeon.ts) have their own slam and do not use this table.
 */
import type { MonsterKind } from './types';

export interface BossSkills {
  /** Extra melee reach in tiles beyond touching the player (a long arm or a sweep). */
  reach?: number;
  /** Đập đất: a warning circle of `radius` around the boss for `delay` s (it stands still), then players inside are hit. */
  slam?: { every: number; radius: number; delay: number; mult: number };
  /**
   * Lao tới: when its target is between minDist and maxDist the boss marks the target's spot for `delay` s, then dashes
   * there at `speed` tiles/s; players within `radius` of where it stops are hit. Punishes running away.
   */
  charge?: { every: number; minDist: number; maxDist: number; delay: number; speed: number; radius: number; mult: number };
  /** Ném đá: a target between minDist and maxDist gets a warning circle at its spot; `delay` s later players inside are hit. */
  throw?: { every: number; minDist: number; maxDist: number; delay: number; radius: number; mult: number };
  /** Gọi quân: the first time its HP drops below each fraction in `at`, `count` × `kind` (not burning in daylight) appear. */
  summon?: { at: number[]; kind: MonsterKind; count: number };
  /** Cuồng nộ: below `below` of its max HP it moves `speed` × faster and attacks and casts `rate` × as often. */
  enrage?: { below: number; speed: number; rate: number };
}

export const BOSS_SKILLS: Partial<Record<MonsterKind, BossSkills>> = {
  nest_lord: {
    reach: 0.4,
    slam: { every: 7, radius: 2.4, delay: 1.0, mult: 1.5 },
    charge: { every: 6, minDist: 3, maxDist: 9, delay: 0.7, speed: 11, radius: 1.4, mult: 1.2 },
    summon: { at: [0.5], kind: 'zombie', count: 2 },
    enrage: { below: 0.3, speed: 1.3, rate: 1.3 },
  },
  guardian: {
    reach: 0.6,
    slam: { every: 6, radius: 2.8, delay: 1.2, mult: 1.5 },
    charge: { every: 7, minDist: 3.5, maxDist: 10, delay: 0.8, speed: 10, radius: 1.6, mult: 1.2 },
    throw: { every: 4.5, minDist: 4, maxDist: 12, delay: 1.1, radius: 1.5, mult: 0.8 },
    summon: { at: [0.6, 0.3], kind: 'zombie', count: 4 },
    enrage: { below: 0.3, speed: 1.3, rate: 1.3 },
  },
};

/**
 * A boss walking back to its lair / nest (pulled beyond its leash) heals this fraction of its max HP per second, so
 * luring it away and hitting it while it walks back no longer works.
 */
export const BOSS_RETURN_HEAL_PER_SEC = 0.1;

/** Extra melee reach of a monster kind (0 for monsters without boss skills). */
export function bossReach(kind: MonsterKind): number {
  return BOSS_SKILLS[kind]?.reach ?? 0;
}
