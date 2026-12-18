/**
 * Character progression: XP, levels, talents (thiên phú) and their effects.
 * The server applies effects authoritatively; the client uses the same helpers for UI
 * (cooldowns, build costs, stat display), so both always agree.
 */
import { MONSTER_SCALING, scaleCurve } from './combat';
import { INNATE_BONUS, REPAIR_ARMOR_PER_WOOD, STAMINA_FULL_REGEN_SEC, VITAL_PER_LEVEL } from './constants';
import { MONSTERS, weaponCooldown } from './data';
import { leveledDamage, leveledGatherPower } from './shop';
import type { Cost, ItemId, MonsterKind, NodeKind, TalentId, TalentRanks } from './types';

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
  /** Per building placed (v2 only: players no longer build). */
  build: 2,
  /** House upgrade. */
  coreUpgrade: 50,
  /** Alive in the world at dawn: nightSurvived + nightSurvivedPerDay × the day whose night ended. */
  nightSurvived: 20,
  nightSurvivedPerDay: 10,
  /** Core owner / town members online at dawn when a core attacked during a Blood Moon survived. */
  bloodMoonSurvived: 120,
} as const;

/** Max hp, hunger and stamina at `level` before talents: 10 at level 1, +10 per level (VITAL_PER_LEVEL). */
export function vitalMax(level: number): number {
  return VITAL_PER_LEVEL * Math.max(1, Math.min(MAX_LEVEL, Math.floor(level) || 1));
}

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
  { id: 'build', name: 'Nhà cửa', icon: '🏠' },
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
  carpenter: { id: 'carpenter', name: 'Thợ mộc', icon: '🔨', branch: 'build', maxRank: 3, minLevel: 1, desc: '-10% nguyên liệu nâng cấp và gia cố nhà' },
  architect: { id: 'architect', name: 'Thợ sửa', icon: '🧰', branch: 'build', maxRank: 2, minLevel: 3, desc: 'Sửa nhà: mỗi gỗ hồi thêm 0.5 giáp' },
  engineer: { id: 'engineer', name: 'Kỹ sư', icon: '🗼', branch: 'build', maxRank: 2, minLevel: 5, desc: 'Tháp của nhà +25% sát thương' },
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
  /** vitalMax(level) + vitality talent. */
  maxHp: number;
  /** vitalMax(level). */
  maxHunger: number;
  /** vitalMax(level) + endurance talent. */
  maxStamina: number;
  staminaRegenMult: number;
  hungerMult: number;
  regenMult: number;
  /** House upgrade and reinforce costs (carpenter). */
  houseCostMult: number;
  /** Armor restored per wood when repairing a house (architect). */
  repairPerWood: number;
  /** House turret damage (engineer). */
  turretDamageMult: number;
}

/**
 * Effects of learned ranks plus the innate talent (thiên phú bẩm sinh, +INNATE_BONUS ranks on top of
 * maxRank), and the max hp / hunger / stamina of a character at `level`. Multipliers are clamped so no
 * combination breaks the game.
 */
export function talentEffects(t: TalentRanks, innate: TalentId | null | undefined, level: number): TalentEffects {
  const r = (id: TalentId) => Math.max(0, Math.min(t[id] ?? 0, TALENTS[id].maxRank)) + (innate === id ? INNATE_BONUS : 0);
  const base = vitalMax(level);
  return {
    gatherBonus: { tree: r('lumberjack'), rock: r('miner'), bush: r('forager'), herb: r('forager'), mushroom: r('forager'), clay: 0, sand: 0 },
    damageMult: 1 + 0.15 * r('strength'),
    cooldownMult: Math.max(0.55, 1 - 0.08 * r('agility')),
    damageTakenMult: Math.max(0.4, 1 - 0.1 * r('toughness')),
    maxHp: base + 15 * r('vitality'),
    maxHunger: base,
    maxStamina: base + 25 * r('endurance'),
    staminaRegenMult: 1 + 0.2 * r('endurance'),
    hungerMult: Math.max(0.3, 1 - 0.2 * r('iron_stomach')),
    regenMult: 1 + 0.5 * r('regeneration'),
    houseCostMult: Math.max(0.4, 1 - 0.1 * r('carpenter')),
    repairPerWood: REPAIR_ARMOR_PER_WOOD + 0.5 * r('architect'),
    turretDamageMult: 1 + 0.25 * r('engineer'),
  };
}

/** Text for an innate talent, e.g. "💪 Sức mạnh +5 (+75% sát thương)". */
export function innateLabel(id: TalentId): string {
  const d = TALENTS[id];
  return `${d.icon} ${d.name} +${INNATE_BONUS}`;
}

export function hitCooldown(held: ItemId | null, eff: TalentEffects): number {
  return weaponCooldown(held) * eff.cooldownMult;
}

/** Stamina regained per second while resting: empty to full in STAMINA_FULL_REGEN_SEC, endurance talent included. */
export function staminaRegenPerSec(eff: TalentEffects): number {
  return (eff.maxStamina / STAMINA_FULL_REGEN_SEC) * eff.staminaRegenMult;
}

/** Damage of a hit with `held` at upgrade level `lvl` (slotLevel of the held slot; see shop.ts), talents included. */
export function hitDamage(held: ItemId | null, eff: TalentEffects, lvl = 0): number {
  return Math.round(leveledDamage(held, lvl) * eff.damageMult);
}

/** Gather power of `held` at upgrade level `lvl` on `kind`, talents included. 0 = cannot gather it (no tool, see gatherPower). */
export function gatherPowerWith(held: ItemId | null, kind: NodeKind, eff: TalentEffects, lvl = 0): number {
  const base = leveledGatherPower(held, kind, lvl);
  return base > 0 ? base + eff.gatherBonus[kind] : 0;
}

/** House upgrade / reinforce cost after the carpenter talent: each item rounded up, at least 1. */
export function adjustedHouseCost(cost: Cost, eff: TalentEffects): Cost {
  const out: Cost = {};
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) out[item] = Math.max(1, Math.ceil(qty * eff.houseCostMult));
  return out;
}

/** Wood needed to restore `missing` armor (rounded up). */
export function repairWoodFor(missing: number, eff: TalentEffects): number {
  return Math.max(0, Math.ceil(missing / eff.repairPerWood - 1e-9));
}

// ---------------------------------------------------------------- Monster strength (v3)

/**
 * Multipliers for a non-boss monster, fixed when it spawns. Night spawns are much stronger,
 * and every day is worse than the one before. `day` is the 1-based day counter.
 */
export function monsterScale(day: number, night: boolean): { hp: number; damage: number } {
  // 2026-12-17 combat rebalance: a capped curve (MONSTER_SCALING in combat.ts) instead of uncapped linear growth
  // (was night hp 1 + 0.25d, damage 1.4 + 0.25d; day hp 1 + 0.08d, damage 1 + 0.1d).
  const c = night ? MONSTER_SCALING.night : MONSTER_SCALING.day;
  return { hp: scaleCurve(c.hp, day), damage: scaleCurve(c.damage, day) };
}

/**
 * Raiders sent against each defended house on a normal night, one per wave (see the server's raid waves):
 * as many zombies as the day number (night 1: 1, night 2: 2, night 3: 3…, at most MAX_NIGHT_RAIDERS; user request
 * 2026-12-17, before: 1 then 2). Each gives up after RAID_HITS_BEFORE_LEAVE fence hits.
 */
export const MAX_NIGHT_RAIDERS = 10;
export function nightRaiders(day: number): MonsterKind[] {
  const n = Math.min(MAX_NIGHT_RAIDERS, Math.max(1, Math.floor(day)));
  return Array<MonsterKind>(n).fill('zombie');
}

/** Normal night: when wave i of n starts, as a fraction of the night (spread over 5%..55%: n = 2 gives 5%, 30%). */
export function nightWaveTime(i: number, n: number): number {
  return 0.05 + (0.5 * i) / Math.max(1, n);
}

/**
 * One Blood Moon wave against each defended house (three waves a night): max(2, ⌈day / 3⌉) zombies (so the three
 * waves bring at least as many as a normal night), plus a brute from day 6.
 */
export function bloodMoonWave(day: number): { zombie: number; brute: number } {
  return { zombie: Math.max(2, Math.ceil(day / 3)), brute: day >= 6 ? 1 : 0 };
}

/** Armor a house loses from one fence hit: the day number (day 1 = 1, day 2 = 2, …) × MonsterDef.buildingMult. */
export function houseHitDamage(kind: MonsterKind, day: number): number {
  return Math.max(1, Math.floor(day)) * (MONSTERS[kind].buildingMult ?? 1);
}

/** Whether one more rank of `id` can be learned at `level` with ranks `t`. */
export function canLearnTalent(id: TalentId, level: number, t: TalentRanks): boolean {
  const def = TALENTS[id];
  if (!def) return false;
  if ((t[id] ?? 0) >= def.maxRank) return false;
  if (level < def.minLevel) return false;
  return talentPointsSpent(t) < talentPointsForLevel(level);
}
