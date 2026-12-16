/**
 * Character progression: XP, levels, talents (thiên phú) and their effects.
 * The server applies effects authoritatively; the client uses the same helpers for UI
 * (cooldowns, build costs, stat display), so both always agree.
 */
import { MAX_HP, MAX_STAMINA } from './constants';
import { gatherPower, weaponCooldown, weaponDamage } from './data';
import type { Cost, ItemId, NodeKind, TalentId, TalentRanks } from './types';

export const MAX_LEVEL = 30;

/** XP needed to go from `level` to `level + 1` (0 at MAX_LEVEL). */
export function xpToNext(level: number): number {
  return level >= MAX_LEVEL ? 0 : 40 + level * 25;
}

/** XP rewards. Monster kills give MonsterDef.xp. */
export const XP_REWARDS = {
  /** Per resource unit gathered from a node. */
  gatherPerUnit: 1,
  craft: 4,
  /** Per building placed. */
  build: 2,
  coreUpgrade: 50,
  /** Alive at dawn after being online for at least half of the night. */
  nightSurvived: 40,
  /** Core owner / town members online at dawn when a core attacked during a Blood Moon survived. */
  bloodMoonSurvived: 120,
} as const;

/** One talent point per level after the first. */
export function talentPointsForLevel(level: number): number {
  return Math.max(0, level - 1);
}

export function talentPointsSpent(t: TalentRanks): number {
  let n = 0;
  for (const v of Object.values(t)) n += v ?? 0;
  return n;
}

export type TalentBranch = 'gather' | 'combat' | 'survival' | 'build';

export const TALENT_BRANCHES: { id: TalentBranch; name: string; icon: string }[] = [
  { id: 'gather', name: 'Thu thập', icon: '🪓' },
  { id: 'combat', name: 'Chiến đấu', icon: '⚔️' },
  { id: 'survival', name: 'Sinh tồn', icon: '❤️' },
  { id: 'build', name: 'Xây dựng', icon: '🏗️' },
];

export interface TalentDef {
  id: TalentId;
  name: string;
  icon: string;
  branch: TalentBranch;
  maxRank: number;
  /** Character level needed to learn the first rank. */
  minLevel: number;
  /** Effect of one rank, shown in the UI. */
  desc: string;
}

export const TALENTS: Record<TalentId, TalentDef> = {
  lumberjack: { id: 'lumberjack', name: 'Tiều phu', icon: '🪓', branch: 'gather', maxRank: 3, minLevel: 1, desc: '+1 sức chặt cây' },
  miner: { id: 'miner', name: 'Thợ mỏ', icon: '⛏️', branch: 'gather', maxRank: 3, minLevel: 1, desc: '+1 sức đập đá' },
  forager: { id: 'forager', name: 'Hái lượm', icon: '🫐', branch: 'gather', maxRank: 2, minLevel: 3, desc: '+1 sức hái bụi cây' },
  strength: { id: 'strength', name: 'Sức mạnh', icon: '💪', branch: 'combat', maxRank: 3, minLevel: 1, desc: '+15% sát thương' },
  agility: { id: 'agility', name: 'Nhanh nhẹn', icon: '💨', branch: 'combat', maxRank: 3, minLevel: 3, desc: '-8% thời gian hồi đòn' },
  toughness: { id: 'toughness', name: 'Da dày', icon: '🛡️', branch: 'combat', maxRank: 3, minLevel: 5, desc: '-10% sát thương nhận vào' },
  vitality: { id: 'vitality', name: 'Sinh lực', icon: '❤️', branch: 'survival', maxRank: 3, minLevel: 1, desc: '+15 máu tối đa' },
  iron_stomach: { id: 'iron_stomach', name: 'Bụng khỏe', icon: '🍗', branch: 'survival', maxRank: 2, minLevel: 1, desc: '-20% tốc độ đói' },
  endurance: { id: 'endurance', name: 'Bền bỉ', icon: '⚡', branch: 'survival', maxRank: 2, minLevel: 3, desc: '+25 thể lực tối đa, hồi thể lực +20%' },
  regeneration: { id: 'regeneration', name: 'Hồi phục', icon: '✨', branch: 'survival', maxRank: 2, minLevel: 5, desc: '+50% tốc độ hồi máu' },
  carpenter: { id: 'carpenter', name: 'Thợ mộc', icon: '🔨', branch: 'build', maxRank: 3, minLevel: 1, desc: '-10% nguyên liệu xây' },
  architect: { id: 'architect', name: 'Kiến trúc sư', icon: '📐', branch: 'build', maxRank: 2, minLevel: 3, desc: 'Công trình mới +25% máu' },
  engineer: { id: 'engineer', name: 'Kỹ sư', icon: '🗼', branch: 'build', maxRank: 2, minLevel: 5, desc: 'Tháp canh +25% sát thương' },
};

/** Display order (grouped by branch, then by minLevel). */
export const TALENT_ORDER: TalentId[] = [
  'lumberjack', 'miner', 'forager',
  'strength', 'agility', 'toughness',
  'vitality', 'iron_stomach', 'endurance', 'regeneration',
  'carpenter', 'architect', 'engineer',
];

export interface TalentEffects {
  /** Added to gatherPower per node kind. */
  gatherBonus: Record<NodeKind, number>;
  damageMult: number;
  cooldownMult: number;
  damageTakenMult: number;
  maxHp: number;
  maxStamina: number;
  staminaRegenMult: number;
  hungerMult: number;
  regenMult: number;
  buildCostMult: number;
  /** Applied to maxHp of buildings placed by this player. */
  buildingHpMult: number;
  /** Applied to towers owned by this player. */
  towerDamageMult: number;
}

export function talentEffects(t: TalentRanks): TalentEffects {
  const r = (id: TalentId) => Math.max(0, Math.min(t[id] ?? 0, TALENTS[id].maxRank));
  return {
    gatherBonus: { tree: r('lumberjack'), rock: r('miner'), bush: r('forager') },
    damageMult: 1 + 0.15 * r('strength'),
    cooldownMult: 1 - 0.08 * r('agility'),
    damageTakenMult: 1 - 0.1 * r('toughness'),
    maxHp: MAX_HP + 15 * r('vitality'),
    maxStamina: MAX_STAMINA + 25 * r('endurance'),
    staminaRegenMult: 1 + 0.2 * r('endurance'),
    hungerMult: 1 - 0.2 * r('iron_stomach'),
    regenMult: 1 + 0.5 * r('regeneration'),
    buildCostMult: 1 - 0.1 * r('carpenter'),
    buildingHpMult: 1 + 0.25 * r('architect'),
    towerDamageMult: 1 + 0.25 * r('engineer'),
  };
}

export function hitCooldown(held: ItemId | null, eff: TalentEffects): number {
  return weaponCooldown(held) * eff.cooldownMult;
}

export function hitDamage(held: ItemId | null, eff: TalentEffects): number {
  return Math.round(weaponDamage(held) * eff.damageMult);
}

export function gatherPowerWith(held: ItemId | null, kind: NodeKind, eff: TalentEffects): number {
  return gatherPower(held, kind) + eff.gatherBonus[kind];
}

/** Build cost after the carpenter talent: each item rounded up, at least 1. Core upgrades are not reduced. */
export function adjustedBuildCost(cost: Cost, eff: TalentEffects): Cost {
  const out: Cost = {};
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) out[item] = Math.max(1, Math.ceil(qty * eff.buildCostMult));
  return out;
}

/** Whether one more rank of `id` can be learned at `level` with ranks `t`. */
export function canLearnTalent(id: TalentId, level: number, t: TalentRanks): boolean {
  const def = TALENTS[id];
  if (!def) return false;
  if ((t[id] ?? 0) >= def.maxRank) return false;
  if (level < def.minLevel) return false;
  return talentPointsSpent(t) < talentPointsForLevel(level);
}
