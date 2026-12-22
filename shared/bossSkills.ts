/**
 * Boss skills (kỹ năng boss), 2026-12-17: Chúa ổ (nest_lord) and Hộ vệ cổ đại (guardian). The user found the bosses
 * too weak ("máu quá ít", "boss cần có skill") and too easy to beat by hit-and-run. Every skill is telegraphed, so it
 * can be dodged; skill damage is `mult` × the boss's own hit (MonsterDef.damage × its spawn multiplier). The server
 * runs them (server/src/bossSkills.ts); the client only draws the warning circles and texts it is sent.
 * Dungeon bosses (Chúa hầm ngục, dungeon.ts) have their own slam and do not use this table.
 */
import type { MonsterKind, StatusId } from './types';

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
  /** Signature skills of the zone bosses and the world boss (bestiary 2026-12-22), in this order of priority. */
  special?: BossSpecial[];
}

/**
 * A signature boss skill (server/src/bossSkills.ts). Every hit is a warned circle (fx 'telegraph', `delay` s) of `r` tiles; damage is
 * `mult` × the boss's hit, `status` on everyone hit. From phase `from` (default 1), every `every` s, when its target is within `range`.
 * - breath: `n` circles in a line from the boss toward the target (a cone: they grow along it), up to `range` tiles.
 * - heads: `n` quick bites in an arc in front of it toward the target (hydra).
 * - nova: one circle around the boss.
 * - rain: `n` circles at and around the target (spread `spread`), one after another (star fall, tentacles, sand storm).
 * - lava: like rain, but each circle leaves a pool for `dur` s that applies `status` every second.
 * - roots: a circle under every player within `range`.
 * - shield: takes × `taken` damage for `dur` s (fx 'shield').
 * - fly: up in the air for `dur` s (cannot be hit, MonsterState.hide), drifting after the target; then dives on its spot (one circle).
 * - phylactery: once, at phase `from`, raises `kind` (a static monster) near it; while it stands the boss takes × `taken`.
 */
export interface BossSpecial {
  id: 'breath' | 'heads' | 'nova' | 'rain' | 'lava' | 'roots' | 'shield' | 'fly' | 'phylactery';
  /** Callout over its head. */
  name: string;
  every: number;
  from?: number;
  range: number;
  delay: number;
  mult: number;
  r: number;
  n?: number;
  spread?: number;
  dur?: number;
  taken?: number;
  kind?: MonsterKind;
  status?: { id: StatusId; dur: number; power: number };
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
  // ---------------------------------------------------------------- Zone bosses and the world boss (bestiary 2026-12-22)
  // Numbers chosen by Claude, not yet approved by the user. Damage over time powers are a fraction of the boss hit per second.
  ancient_treant: {
    reach: 0.6,
    slam: { every: 8, radius: 2.4, delay: 1.0, mult: 1.4 },
    summon: { at: [0.66, 0.33], kind: 'mushroom_creature', count: 3 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.25 },
    special: [{ id: 'roots', name: '🌱 Rễ trói!', every: 9, range: 10, delay: 1.1, mult: 0.8, r: 1.3, status: { id: 'slow', dur: 3, power: 0.5 } }],
  },
  mountain_ogre: {
    reach: 0.6,
    slam: { every: 6, radius: 2.8, delay: 1.1, mult: 1.6 },
    charge: { every: 6, minDist: 3, maxDist: 10, delay: 0.8, speed: 11, radius: 1.6, mult: 1.4 },
    enrage: { below: 0.3, speed: 1.3, rate: 1.3 },
    special: [{ id: 'rain', name: '⛰️ Lở đá!', every: 10, from: 2, range: 11, delay: 1.2, mult: 0.9, r: 1.4, n: 4, spread: 2.4 }],
  },
  hydra: {
    reach: 0.8,
    summon: { at: [0.5], kind: 'swamp_lizard', count: 2 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [
      { id: 'heads', name: '🐍 Ba đầu cắn!', every: 5, range: 4.5, delay: 0.7, mult: 1.0, r: 1.1, n: 3, status: { id: 'poison', dur: 4, power: 0.15 } },
      { id: 'lava', name: '☠️ Phun độc!', every: 11, from: 2, range: 9, delay: 1.1, mult: 0.6, r: 1.6, n: 2, spread: 2, dur: 5, status: { id: 'poison', dur: 3, power: 0.12 } },
    ],
  },
  frost_wyvern: {
    reach: 0.5,
    charge: { every: 8, minDist: 4, maxDist: 10, delay: 0.8, speed: 12, radius: 1.5, mult: 1.2 },
    enrage: { below: 0.3, speed: 1.25, rate: 1.3 },
    special: [
      { id: 'breath', name: '❄️ Hơi thở băng!', every: 7, range: 7, delay: 1.0, mult: 1.1, r: 1.0, n: 5, status: { id: 'slow', dur: 3, power: 0.5 } },
      { id: 'fly', name: '🦅 Bay lên!', every: 18, from: 2, range: 14, delay: 1.2, mult: 1.6, r: 2.2, dur: 3.5 },
    ],
  },
  desert_guardian: {
    reach: 0.5,
    slam: { every: 7, radius: 2.6, delay: 1.0, mult: 1.5 },
    summon: { at: [0.6, 0.3], kind: 'sand_scorpion', count: 2 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [
      { id: 'shield', name: '🛡️ Khiên cát!', every: 16, from: 2, range: 12, delay: 0, mult: 0, r: 0, dur: 5, taken: 0.25 },
      { id: 'rain', name: '🌪️ Bão cát!', every: 9, range: 10, delay: 1.2, mult: 0.8, r: 1.5, n: 5, spread: 3, status: { id: 'slow', dur: 2, power: 0.4 } },
    ],
  },
  abyss_kraken: {
    reach: 1.0,
    summon: { at: [0.5], kind: 'drowned_sailor', count: 3 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [{ id: 'rain', name: '🦑 Xúc tu quật!', every: 6, range: 11, delay: 1.0, mult: 1.2, r: 1.3, n: 4, spread: 2.2, status: { id: 'slow', dur: 2, power: 0.4 } }],
  },
  volcano_titan: {
    reach: 0.7,
    slam: { every: 7, radius: 3.0, delay: 1.2, mult: 1.6 },
    summon: { at: [0.5], kind: 'lava_slime', count: 3 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [{ id: 'lava', name: '🌋 Mưa dung nham!', every: 9, range: 12, delay: 1.2, mult: 0.9, r: 1.6, n: 3, spread: 2.6, dur: 6, status: { id: 'burn', dur: 3, power: 0.15 } }],
  },
  lich_king: {
    reach: 0.4,
    summon: { at: [0.75, 0.45, 0.2], kind: 'skeleton_warrior', count: 3 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [
      { id: 'phylactery', name: '💀 Hộp hồn trỗi dậy!', every: 1, from: 2, range: 99, delay: 0, mult: 0, r: 0, kind: 'lair_totem', taken: 0.1 },
      { id: 'nova', name: '🌑 Bóng tối bùng nổ!', every: 8, range: 3.5, delay: 1.1, mult: 1.5, r: 3.2, status: { id: 'curse', dur: 5, power: 0.12 } },
      { id: 'rain', name: '☄️ Cầu bóng tối!', every: 7, range: 10, delay: 1.0, mult: 0.9, r: 1.3, n: 3, spread: 1.6 },
    ],
  },
  celestial_titan: {
    reach: 0.8,
    slam: { every: 7, radius: 3.0, delay: 1.1, mult: 1.6 },
    summon: { at: [0.5], kind: 'celestial_guardian', count: 2 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.35 },
    special: [{ id: 'rain', name: '🌠 Sao rơi!', every: 8, range: 14, delay: 1.4, mult: 1.3, r: 1.8, n: 6, spread: 3.2 }],
  },
  crystal_dragon: {
    reach: 0.8,
    charge: { every: 9, minDist: 4, maxDist: 12, delay: 0.9, speed: 12, radius: 1.8, mult: 1.3 },
    summon: { at: [0.66, 0.33], kind: 'crystal_spider', count: 3 },
    enrage: { below: 0.3, speed: 1.25, rate: 1.35 },
    special: [
      { id: 'breath', name: '💎 Hơi thở pha lê!', every: 7, range: 8, delay: 1.0, mult: 1.2, r: 1.1, n: 6, status: { id: 'slow', dur: 3, power: 0.5 } },
      { id: 'rain', name: '💎 Mưa pha lê!', every: 10, from: 2, range: 14, delay: 1.3, mult: 1.0, r: 1.6, n: 6, spread: 3 },
      { id: 'fly', name: '🐉 Bay lên!', every: 20, from: 3, range: 16, delay: 1.2, mult: 1.8, r: 2.6, dur: 4 },
    ],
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
