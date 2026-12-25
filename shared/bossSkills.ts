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
 * - gaze: one circle around the boss; only players who look toward it when it lands are hit (turn away).
 * - chase: `n` circles, one every CHASE_STEP_SEC, each on the spot where the target stands at that moment (keep moving).
 * - whirl: pulls every player within `range` toward the boss for `dur` s (`spread` tiles/s), then a nova of `r` (delay = dur).
 * - sanctuary: one huge circle of `r` around the boss with `n` safe circles of `spread` tiles inside it (fx 'zone' skin 'holy'); players in
 *   a safe circle are not hit.
 * - phylactery: once, at phase `from`, raises `kind` (a static monster) near it; while it stands the boss takes × `taken`.
 */
export interface BossSpecial {
  id: 'breath' | 'heads' | 'nova' | 'rain' | 'lava' | 'roots' | 'shield' | 'fly' | 'phylactery' | 'gaze' | 'chase' | 'whirl' | 'sanctuary';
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

/** Seconds between two circles of the special 'chase'. */
export const CHASE_STEP_SEC = 0.55;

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
  // ---- Layer zones (bestiaryLayers.ts, 2026-12-23).
  moth_queen: {
    reach: 0.6,
    summon: { at: [0.66, 0.33], kind: 'crystal_bat', count: 3 },
    enrage: { below: 0.3, speed: 1.25, rate: 1.3 },
    special: [
      { id: 'fly', name: '🦋 Vút lên tán lá!', every: 15, from: 2, range: 14, delay: 1.2, mult: 1.6, r: 2.4, dur: 3.2 },
      { id: 'chase', name: '✨ Phấn ru ngủ đuổi theo!', every: 9, range: 12, delay: 1.1, mult: 0.7, r: 1.5, n: 5, status: { id: 'slow', dur: 3, power: 0.5 } },
    ],
  },
  rootgnawer: {
    reach: 0.6,
    slam: { every: 8, radius: 2.6, delay: 1.1, mult: 1.5 },
    summon: { at: [0.66, 0.33], kind: 'cave_crawler', count: 3 },
    enrage: { below: 0.3, speed: 1.25, rate: 1.3 },
    special: [
      { id: 'fly', name: '🕳️ Lặn xuống đất!', every: 11, range: 14, delay: 1.1, mult: 1.7, r: 2.2, dur: 3 },
      { id: 'roots', name: '🌿 Rễ gãy quất lên!', every: 10, from: 2, range: 12, delay: 1.1, mult: 0.9, r: 1.5, status: { id: 'slow', dur: 2.5, power: 0.6 } },
    ],
  },
  blind_drake: {
    reach: 0.8,
    slam: { every: 8, radius: 2.8, delay: 1.1, mult: 1.6 },
    charge: { every: 10, minDist: 4, maxDist: 11, delay: 0.9, speed: 11, radius: 1.7, mult: 1.3 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.35 },
    special: [
      { id: 'breath', name: '💨 Hơi thở bụi đá!', every: 8, range: 8, delay: 1.0, mult: 1.2, r: 1.1, n: 6, status: { id: 'weaken', dur: 5, power: 0.2 } },
      { id: 'rain', name: '🗻 Trần hang sụp!', every: 11, from: 2, range: 14, delay: 1.4, mult: 1.1, r: 1.6, n: 6, spread: 3.2 },
    ],
  },
  slime_emperor: {
    reach: 0.6,
    summon: { at: [0.75, 0.5, 0.25], kind: 'prism_slime', count: 2 },
    enrage: { below: 0.25, speed: 1.3, rate: 1.3 },
    special: [
      { id: 'fly', name: '👑 Hoàng đế nhảy!', every: 10, range: 14, delay: 1.2, mult: 1.8, r: 3, dur: 2.6 },
      { id: 'lava', name: '🌈 Vũng nhớt bảy màu!', every: 9, from: 2, range: 12, delay: 1.2, mult: 0.7, r: 1.7, n: 4, spread: 2.8, dur: 6, status: { id: 'slow', dur: 1.5, power: 0.5 } },
    ],
  },
  medusa_queen: {
    reach: 0.6,
    summon: { at: [0.6, 0.3], kind: 'temple_cobra', count: 2 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [
      { id: 'gaze', name: '👁️ Ánh nhìn hóa đá: quay mặt đi!', every: 11, range: 10, delay: 1.6, mult: 1.6, r: 9, status: { id: 'root', dur: 2, power: 1 } },
      { id: 'lava', name: '🐍 Mưa nọc!', every: 9, range: 12, delay: 1.1, mult: 0.7, r: 1.5, n: 3, spread: 2.2, dur: 6, status: { id: 'poison', dur: 3, power: 0.12 } },
      { id: 'heads', name: '🐍 Tóc rắn cắn!', every: 7, from: 2, range: 5, delay: 0.8, mult: 0.9, r: 1.2, n: 5 },
    ],
  },
  reef_king_crab: {
    reach: 0.8,
    slam: { every: 8, radius: 2.8, delay: 1.1, mult: 1.5 },
    summon: { at: [0.66, 0.33], kind: 'reef_crab', count: 3 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [
      { id: 'whirl', name: '🌀 Dòng xoáy: bơi ra ngoài!', every: 14, range: 11, delay: 2.4, mult: 1.5, r: 3.4, dur: 2.4, spread: 2.2 },
      { id: 'shield', name: '🐚 Rút vào mai!', every: 16, from: 2, range: 14, delay: 0, mult: 0, r: 0, dur: 4, taken: 0.25 },
      { id: 'rain', name: '💦 Đá san hô!', every: 8, range: 12, delay: 1.2, mult: 0.9, r: 1.4, n: 4, spread: 2.4 },
    ],
  },
  leviathan: {
    reach: 0.9,
    charge: { every: 10, minDist: 4, maxDist: 13, delay: 0.9, speed: 12, radius: 1.8, mult: 1.3 },
    summon: { at: [0.6, 0.3], kind: 'abyss_eel', count: 2 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.35 },
    special: [
      { id: 'whirl', name: '🌀 Đại hải xoáy!', every: 16, range: 13, delay: 2.8, mult: 1.7, r: 3.8, dur: 2.8, spread: 2.4 },
      { id: 'breath', name: '🌊 Sóng thần!', every: 8, range: 9, delay: 1.0, mult: 1.2, r: 1.3, n: 6, status: { id: 'slow', dur: 2.5, power: 0.45 } },
      { id: 'chase', name: '💧 Cột nước đuổi theo!', every: 11, from: 2, range: 14, delay: 1.0, mult: 0.8, r: 1.5, n: 6 },
    ],
  },
  storm_matriarch: {
    reach: 0.9,
    summon: { at: [0.66, 0.33], kind: 'storm_harpy', count: 2 },
    enrage: { below: 0.3, speed: 1.25, rate: 1.35 },
    special: [
      { id: 'fly', name: '🌪️ Bay vào mây giông!', every: 15, from: 2, range: 15, delay: 1.2, mult: 1.7, r: 2.8, dur: 3.4 },
      { id: 'breath', name: '⚡ Hơi thở sấm sét!', every: 8, range: 9, delay: 0.9, mult: 1.2, r: 1.1, n: 7, status: { id: 'slow', dur: 1.5, power: 0.5 } },
      { id: 'chase', name: '⚡ Sét đuổi bước chân!', every: 9, range: 14, delay: 0.9, mult: 0.9, r: 1.4, n: 6 },
    ],
  },
  bone_king: {
    reach: 0.6,
    slam: { every: 8, radius: 2.8, delay: 1.1, mult: 1.5 },
    summon: { at: [0.75, 0.45, 0.2], kind: 'grave_hound', count: 3 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [
      { id: 'phylactery', name: '💀 Hộp hồn trỗi dậy!', every: 1, from: 2, range: 99, delay: 0, mult: 0, r: 0, kind: 'lair_totem', taken: 0.1 },
      { id: 'roots', name: '🦴 Gai xương dưới chân!', every: 8, range: 13, delay: 1.0, mult: 1.1, r: 1.5, status: { id: 'bleed', dur: 4, power: 0.12 } },
      { id: 'nova', name: '🌑 Lệnh của nhà vua!', every: 11, range: 4, delay: 1.2, mult: 1.6, r: 3.6, status: { id: 'curse', dur: 5, power: 0.12 } },
    ],
  },
  demon_king: {
    reach: 0.9,
    slam: { every: 8, radius: 3, delay: 1.1, mult: 1.6 },
    summon: { at: [0.7, 0.4], kind: 'imp', count: 3 },
    enrage: { below: 0.3, speed: 1.25, rate: 1.35 },
    special: [
      { id: 'whirl', name: '⛓️ Khế ước gọi về!', every: 16, from: 2, range: 12, delay: 2.4, mult: 1.8, r: 3.6, dur: 2.4, spread: 2.4 },
      { id: 'lava', name: '🔥 Lửa địa ngục!', every: 8, range: 13, delay: 1.1, mult: 0.9, r: 1.7, n: 4, spread: 2.6, dur: 6, status: { id: 'burn', dur: 2, power: 0.14 } },
      { id: 'breath', name: '🔥 Hơi thở luyện ngục!', every: 10, range: 8, delay: 1.0, mult: 1.2, r: 1.2, n: 6, status: { id: 'burn', dur: 3, power: 0.12 } },
    ],
  },
  gate_warden: {
    reach: 0.8,
    charge: { every: 10, minDist: 4, maxDist: 12, delay: 0.9, speed: 12, radius: 1.7, mult: 1.3 },
    summon: { at: [0.5], kind: 'trial_construct', count: 2 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.3 },
    special: [
      { id: 'sanctuary', name: '✨ Phán xét: đứng vào vòng sáng!', every: 18, range: 13, delay: 2.6, mult: 2, r: 12, n: 3, spread: 1.7 },
      { id: 'heads', name: '🔱 Ngọn giáo ánh sáng!', every: 7, range: 8, delay: 0.9, mult: 1.1, r: 1.3, n: 5 },
      { id: 'shield', name: '🛡️ Cổng đóng!', every: 20, from: 2, range: 14, delay: 0, mult: 0, r: 0, dur: 4, taken: 0.25 },
    ],
  },
  fallen_ishkara: {
    reach: 0.7,
    charge: { every: 9, minDist: 3.5, maxDist: 12, delay: 0.8, speed: 13, radius: 1.6, mult: 1.3 },
    enrage: { below: 0.35, speed: 1.3, rate: 1.4 },
    special: [
      { id: 'lava', name: '🔥 Lửa không tắt!', every: 8, range: 13, delay: 1.1, mult: 0.9, r: 1.7, n: 4, spread: 2.6, dur: 11, status: { id: 'burn', dur: 2, power: 0.14 } },
      { id: 'breath', name: '🔥 Hơi bếp cuối cùng!', every: 9, range: 8, delay: 1.0, mult: 1.2, r: 1.2, n: 6, status: { id: 'burn', dur: 3, power: 0.12 } },
      { id: 'nova', name: '☀️ Lò lửa bùng lên!', every: 13, from: 2, range: 5, delay: 1.3, mult: 1.8, r: 4, status: { id: 'burn', dur: 4, power: 0.12 } },
    ],
  },
  fallen_belthas: {
    reach: 0.6,
    summon: { at: [0.7, 0.4, 0.2], kind: 'hollow_echo', count: 2 },
    enrage: { below: 0.3, speed: 1.2, rate: 1.35 },
    special: [
      { id: 'chase', name: '👣 Tiếng bước chân vọng lại!', every: 9, range: 14, delay: 0.9, mult: 0.9, r: 1.5, n: 7 },
      { id: 'gaze', name: '👁️ Đừng nhìn vào sự lãng quên!', every: 13, from: 2, range: 11, delay: 1.6, mult: 1.6, r: 10, status: { id: 'weaken', dur: 6, power: 0.25 } },
      { id: 'nova', name: '🔔 Tiếng chuông rỗng!', every: 10, range: 4, delay: 1.1, mult: 1.5, r: 3.4, status: { id: 'curse', dur: 5, power: 0.12 } },
    ],
  },
  fallen_morvath: {
    reach: 0.9,
    slam: { every: 8, radius: 3.1, delay: 1.1, mult: 1.6 },
    summon: { at: [0.66, 0.33], kind: 'fallen_seraph', count: 2 },
    enrage: { below: 0.3, speed: 1.25, rate: 1.35 },
    special: [
      { id: 'sanctuary', name: '📜 Ấn Lời Thề: đứng vào vòng sáng!', every: 17, from: 2, range: 14, delay: 2.4, mult: 2.1, r: 13, n: 2, spread: 1.6, status: { id: 'curse', dur: 6, power: 0.12 } },
      { id: 'whirl', name: '⛓️ Xiềng lời hứa!', every: 15, range: 12, delay: 2.2, mult: 1.6, r: 3.4, dur: 2.2, spread: 2.4 },
      { id: 'rain', name: '🗡️ Giáo đen rơi!', every: 8, range: 14, delay: 1.2, mult: 1.1, r: 1.5, n: 6, spread: 3 },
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
