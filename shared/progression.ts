/**
 * Character progression: XP, levels, talents (thiên phú) and their effects.
 *
 * Tiered talents (2026-12-18, round A of "Class, Talent & Skill Progression F → SSS"): talents are no longer bought
 * with one point per level. Each owned talent has a TIER (F..SSS, tiers.ts); its effect uses talentRank(tier) ranks
 * (F = 1 … S = 7, SS = 8, SSS = 9) in the old per-rank formulas. Sources:
 * - the Talent Wheel: exactly one spin per character, at the Class Awakening (awakening.ts; server-authoritative,
 *   WHEEL_ODDS), one random enabled talent at the rolled tier; that tier is the talent's free BASE tier and the
 *   character's class rank;
 * - Talent Essence (Tinh hoa thiên phú, a per-player counter, SelfState.essence): ESSENCE_PER_LEVEL on every level-up,
 *   boss rewards. Learn a new talent at F for TALENT_LEARN_ESSENCE (needs TalentDef.minLevel), raise one tier for
 *   TALENT_UPGRADE_ESSENCE[current tier], up to TALENT_ESSENCE_CAP (A); S / SS / SSS only from the wheel or admin;
 * - free reset (out of combat): every talent goes back to its base tier (talentBase; missing = removed) and all
 *   essence spent comes back (talentRefund).
 * The server applies effects authoritatively; the client uses the same helpers for UI
 * (cooldowns, build costs, stat display), so both always agree.
 */
import { MONSTER_SCALING, scaleCurve } from './combat';
import { HP_BASE, HP_PER_LEVEL, STAMINA_BASE, STAMINA_FULL_REGEN_SEC, STAMINA_PER_LEVEL, SURVIVAL_MAX } from './constants';
import { buildCostMult, repairCostMult } from './build';
import { ITEMS, weaponCooldown } from './data';
import { slotBroken } from './eqslot';
import { leveledDamage, leveledGatherPower, slotLevel } from './shop';
import { TIER_IDS, tierIndex, type Tier } from './tiers';
import type { Cost, ItemId, MonsterKind, NodeKind, Slot, TalentId, TalentTiers } from './types';

/** Level cap (30 until 2026-12-21). Milestones and perks: milestones.ts. */
export const MAX_LEVEL = 100;
/** The old cap: up to here xp, hp, stamina, attribute points and class growth per level are exactly as before; above, softer. */
export const SOFT_LEVEL = 30;

/**
 * XP needed to go from `level` to `level + 1` (0 at MAX_LEVEL): 40 + 25 · level, and from SOFT_LEVEL on also
 * 1.5 · (level − 29)². Level 30 takes 12 035 XP in total (as before), level 60 about 73 000, level 100 about 303 000.
 */
export function xpToNext(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  return 40 + level * 25 + Math.round(1.5 * Math.max(0, level - SOFT_LEVEL + 1) ** 2);
}

/** `level` with the levels above SOFT_LEVEL counted `rate` each. */
function softLevel(level: number, rate: number): number {
  const l = clampLevel(level);
  return Math.min(l, SOFT_LEVEL) + rate * Math.max(0, l - SOFT_LEVEL);
}

/** XP rewards. Monster kills give MonsterDef.xp. */
export const XP_REWARDS = {
  /** Per resource unit gathered from a node. */
  gatherPerUnit: 1,
  craft: 4,
  /** Per building placed. */
  build: 2,
  /** Alive in the world at dawn: nightSurvived + nightSurvivedPerDay × the day whose night ended. */
  nightSurvived: 20,
  nightSurvivedPerDay: 10,
  /** Core owner / town members online at dawn when a core attacked during a Blood Moon survived. */
  bloodMoonSurvived: 120,
} as const;

function clampLevel(level: number): number {
  return Math.max(1, Math.min(MAX_LEVEL, Math.floor(level) || 1));
}
/** Max hp at `level` before talents and attributes: HP_BASE + HP_PER_LEVEL × level (level 1: 50, 30: 340), half per level above 30 (100: 690). */
export function hpMax(level: number): number {
  return Math.round(HP_BASE + HP_PER_LEVEL * softLevel(level, 0.5));
}
/** Max stamina at `level` before talents and attributes: STAMINA_BASE + STAMINA_PER_LEVEL × level (level 1: 45, 30: 190), 2 per level above 30 (100: 330). */
export function staminaMax(level: number): number {
  return Math.round(STAMINA_BASE + STAMINA_PER_LEVEL * softLevel(level, 0.4));
}

/** Talent Essence gained on every level-up. */
export const ESSENCE_PER_LEVEL = 3;
/** Essence to learn a talent not owned yet (at tier F). */
export const TALENT_LEARN_ESSENCE = 8;
/** Essence to raise a talent from the key tier to the next one; tiers from TALENT_ESSENCE_CAP up cannot be bought. */
export const TALENT_UPGRADE_ESSENCE: Partial<Record<Tier, number>> = { F: 5, E: 10, D: 20, C: 35, B: 60 };
/** Highest tier essence can reach. */
export const TALENT_ESSENCE_CAP: Tier = 'A';

/** Ranks a talent tier counts as in the effect formulas: F 1 … SSS 9. */
export function talentRank(tier: Tier | undefined): number {
  return tier ? tierIndex(tier) + 1 : 0;
}

/** Why `id` cannot be learned / raised one tier with `essence` now, or null (cost: talentNextCost). */
export function talentBlock(id: TalentId, level: number, t: TalentTiers, essence: number): 'unknown' | 'level' | 'cap' | 'essence' | null {
  const def = TALENTS[id];
  if (!def || def.enabled === false) return 'unknown';
  const cur = t[id];
  if (!cur && level < def.minLevel) return 'level';
  const cost = talentNextCost(id, t);
  if (cost === null) return 'cap';
  return essence < cost ? 'essence' : null;
}

/** Essence for the next step of `id` (learn at F, or one tier up); null = cannot be bought (at / above the cap). */
export function talentNextCost(id: TalentId, t: TalentTiers): number | null {
  const cur = t[id];
  if (!cur) return TALENT_LEARN_ESSENCE;
  if (tierIndex(cur) >= tierIndex(TALENT_ESSENCE_CAP)) return null;
  return TALENT_UPGRADE_ESSENCE[cur] ?? null;
}

/** Essence spent above the free base tiers (what a reset gives back). */
export function talentRefund(t: TalentTiers, base: TalentTiers): number {
  let n = 0;
  for (const id of Object.keys(t) as TalentId[]) {
    const cur = t[id];
    if (!cur) continue;
    const b = base[id];
    if (!b) n += TALENT_LEARN_ESSENCE;
    for (let i = b ? tierIndex(b) : 0; i < tierIndex(cur); i++) n += TALENT_UPGRADE_ESSENCE[TIER_IDS[i]] ?? 0;
  }
  return n;
}

/** Cleans saved / received talent tiers: known enabled talents, valid tiers. */
export function sanitizeTalentTiers(v: unknown): TalentTiers {
  const out: TalentTiers = {};
  if (!v || typeof v !== 'object') return out;
  for (const id of TALENT_ORDER) {
    const tier = (v as Record<string, unknown>)[id];
    if (typeof tier === 'string' && (TIER_IDS as string[]).includes(tier)) out[id] = tier as Tier;
  }
  return out;
}

/** Round B (2026-12-18) adds loot, craft, explore, farm, trade. 'build' = house (Nhà cửa). */
export type TalentBranch = 'combat' | 'gather' | 'loot' | 'survival' | 'craft' | 'explore' | 'farm' | 'trade' | 'build';

export const TALENT_BRANCHES: { id: TalentBranch; name: string; icon: string }[] = [
  { id: 'combat', name: 'Chiến đấu', icon: '⚔️' },
  { id: 'gather', name: 'Thu thập', icon: '🪓' },
  { id: 'loot', name: 'Chiến lợi phẩm', icon: '💰' },
  { id: 'survival', name: 'Sinh tồn', icon: '❤️' },
  { id: 'craft', name: 'Chế tạo', icon: '🛠️' },
  { id: 'explore', name: 'Thám hiểm', icon: '🧭' },
  { id: 'farm', name: 'Trồng trọt', icon: '🌾' },
  { id: 'trade', name: 'Buôn bán', icon: '⚖️' },
  { id: 'build', name: 'Nhà cửa', icon: '🏠' },
];

export interface TalentDef {
  id: TalentId;
  name: string;
  icon: string;
  branch: TalentBranch;
  maxRank: number;
  /** Character level needed to learn it with essence (the wheel ignores it). Old field name kept; maxRank is unused since tiers. */
  minLevel: number;
  /** Effect of one rank, shown in the UI. */
  desc: string;
  /** false = switched off (never rolled, cannot be learned). Missing = true. */
  enabled?: boolean;
}

export const TALENTS: Record<TalentId, TalentDef> = {
  lumberjack: { id: 'lumberjack', name: 'Tiều phu', icon: '🪓', branch: 'gather', maxRank: 3, minLevel: 1, desc: '+1 sức chặt cây' },
  miner: { id: 'miner', name: 'Thợ mỏ', icon: '⛏️', branch: 'gather', maxRank: 3, minLevel: 1, desc: '+1 sức đập đá' },
  forager: { id: 'forager', name: 'Hái lượm', icon: '🍇', branch: 'gather', maxRank: 2, minLevel: 3, desc: '+1 sức hái bụi cây' },
  strength: { id: 'strength', name: 'Sức mạnh', icon: '💪', branch: 'combat', maxRank: 3, minLevel: 1, desc: '+15% sát thương' },
  agility: { id: 'agility', name: 'Nhanh nhẹn', icon: '💨', branch: 'combat', maxRank: 3, minLevel: 3, desc: '-8% thời gian hồi đòn' },
  toughness: { id: 'toughness', name: 'Da dày', icon: '🛡️', branch: 'combat', maxRank: 3, minLevel: 5, desc: '-10% sát thương nhận vào' },
  vitality: { id: 'vitality', name: 'Sinh lực', icon: '❤️', branch: 'survival', maxRank: 3, minLevel: 1, desc: '+15 máu tối đa' },
  iron_stomach: { id: 'iron_stomach', name: 'Bụng khỏe', icon: '🍗', branch: 'survival', maxRank: 2, minLevel: 1, desc: '-20% tốc độ đói' },
  endurance: { id: 'endurance', name: 'Bền bỉ', icon: '⚡', branch: 'survival', maxRank: 2, minLevel: 3, desc: '+25 thể lực tối đa, hồi thể lực +20%' },
  regeneration: { id: 'regeneration', name: 'Hồi phục', icon: '✨', branch: 'survival', maxRank: 2, minLevel: 5, desc: '+50% tốc độ hồi máu' },
  carpenter: { id: 'carpenter', name: 'Thợ mộc', icon: '🔨', branch: 'build', maxRank: 3, minLevel: 1, desc: '-8% nguyên liệu xây dựng' },
  architect: { id: 'architect', name: 'Thợ sửa', icon: '🧰', branch: 'build', maxRank: 2, minLevel: 3, desc: '-12% nguyên liệu sửa công trình' },
  engineer: { id: 'engineer', name: 'Kỹ sư', icon: '🗼', branch: 'build', maxRank: 2, minLevel: 5, desc: 'Tháp canh +25% sát thương' },
  // ---- round B (2026-12-18); maxRank unused since tiers. desc = effect of ONE rank (F = 1 rank … SSS = 9).
  crit_eye: { id: 'crit_eye', name: 'Mắt tinh', icon: '🎯', branch: 'combat', maxRank: 3, minLevel: 3, desc: '+2% chí mạng' },
  bloodlust: { id: 'bloodlust', name: 'Khát máu', icon: '🩸', branch: 'combat', maxRank: 3, minLevel: 6, desc: 'Hạ một con quái hồi 1% máu tối đa' },
  boss_slayer: { id: 'boss_slayer', name: 'Diệt boss', icon: '👑', branch: 'combat', maxRank: 3, minLevel: 10, desc: '+5% sát thương lên boss' },
  fisher: { id: 'fisher', name: 'Ngư phủ', icon: '🎣', branch: 'gather', maxRank: 3, minLevel: 1, desc: 'Câu cá nhanh hơn 8%' },
  digger: { id: 'digger', name: 'Thợ đào', icon: '🏖️', branch: 'gather', maxRank: 3, minLevel: 1, desc: '+1 sức đào cát, đất sét' },
  lucky_gather: { id: 'lucky_gather', name: 'Nhặt nhạnh', icon: '🍀', branch: 'gather', maxRank: 3, minLevel: 4, desc: '3% cơ hội thu gấp đôi mỗi đòn' },
  treasure_sense: { id: 'treasure_sense', name: 'Thính báu', icon: '🧰', branch: 'loot', maxRank: 3, minLevel: 2, desc: 'Thấy rương báu xa hơn 0,5 ô' },
  scavenger: { id: 'scavenger', name: 'Lục lọi', icon: '🦴', branch: 'loot', maxRank: 3, minLevel: 3, desc: 'Quái rơi đồ nhiều hơn 8%' },
  coin_finder: { id: 'coin_finder', name: 'Nhặt xu', icon: '🟡', branch: 'loot', maxRank: 3, minLevel: 1, desc: '+10% xu từ quái và rương' },
  scroll_seeker: { id: 'scroll_seeker', name: 'Duyên cuộn', icon: '📃', branch: 'loot', maxRank: 3, minLevel: 8, desc: 'Cơ hội rơi cuộn kỹ năng ×1,1' },
  camel: { id: 'camel', name: 'Lạc đà', icon: '🐪', branch: 'survival', maxRank: 3, minLevel: 1, desc: '−10% tốc độ khát' },
  night_owl: { id: 'night_owl', name: 'Cú đêm', icon: '🦉', branch: 'survival', maxRank: 3, minLevel: 3, desc: '−10% tốc độ mệt' },
  cold_blood: { id: 'cold_blood', name: 'Chịu rét', icon: '🧊', branch: 'survival', maxRank: 3, minLevel: 3, desc: 'Lúc lạnh thấy ấm hơn 1,5 °C' },
  immune: { id: 'immune', name: 'Miễn dịch', icon: '🛡', branch: 'survival', maxRank: 3, minLevel: 5, desc: '−10% cơ hội mắc bệnh' },
  thrifty: { id: 'thrifty', name: 'Tiết kiệm', icon: '♻️', branch: 'craft', maxRank: 3, minLevel: 3, desc: '5% cơ hội chế tạo không mất nguyên liệu' },
  smith: { id: 'smith', name: 'Thợ rèn', icon: '⚒️', branch: 'craft', maxRank: 3, minLevel: 5, desc: '−8% giá nâng cấp đồ' },
  artisan: { id: 'artisan', name: 'Nghệ nhân', icon: '💎', branch: 'craft', maxRank: 3, minLevel: 8, desc: 'Đồ chế tạo dễ ra độ hiếm cao hơn' },
  cook: { id: 'cook', name: 'Đầu bếp', icon: '🍳', branch: 'craft', maxRank: 3, minLevel: 1, desc: 'Công trình nấu, lọc, phơi nhanh hơn 8%' },
  swift: { id: 'swift', name: 'Lanh lẹ', icon: '👟', branch: 'explore', maxRank: 3, minLevel: 4, desc: '+2% tốc độ chạy' },
  quick_hands: { id: 'quick_hands', name: 'Mở khóa nhanh', icon: '🗝️', branch: 'explore', maxRank: 3, minLevel: 2, desc: 'Mở rương báu nhanh hơn 10%' },
  waterproof: { id: 'waterproof', name: 'Chống ướt', icon: '☂️', branch: 'explore', maxRank: 3, minLevel: 2, desc: '−10% độ ướt khi mưa' },
  scholar: { id: 'scholar', name: 'Ham học', icon: '📚', branch: 'explore', maxRank: 3, minLevel: 6, desc: '+4% XP' },
  green_thumb: { id: 'green_thumb', name: 'Tay xanh', icon: '🌱', branch: 'farm', maxRank: 3, minLevel: 1, desc: 'Cây lớn nhanh hơn 8%' },
  harvester: { id: 'harvester', name: 'Bội thu', icon: '🧺', branch: 'farm', maxRank: 3, minLevel: 3, desc: '+10% sản lượng thu hoạch' },
  seed_saver: { id: 'seed_saver', name: 'Giữ giống', icon: '🌰', branch: 'farm', maxRank: 3, minLevel: 2, desc: '+5% cơ hội trả lại hạt giống' },
  irrigator: { id: 'irrigator', name: 'Tưới tiêu', icon: '💦', branch: 'farm', maxRank: 3, minLevel: 4, desc: 'Mỗi lần tưới đủ lâu hơn 15%' },
  bargainer: { id: 'bargainer', name: 'Trả giá', icon: '🏷️', branch: 'trade', maxRank: 3, minLevel: 2, desc: 'Mua của thương nhân rẻ hơn 3%' },
  merchant: { id: 'merchant', name: 'Thương nhân', icon: '💹', branch: 'trade', maxRank: 3, minLevel: 4, desc: 'Bán cho thương nhân đắt hơn 4%' },
  stall_keeper: { id: 'stall_keeper', name: 'Sạp hàng', icon: '🏪', branch: 'trade', maxRank: 3, minLevel: 3, desc: '+1 đơn được mở ở Chợ' },
};

/** Display order (grouped by branch, then by minLevel). */
export const TALENT_ORDER: TalentId[] = [
  'lumberjack', 'miner', 'forager',
  'strength', 'agility', 'toughness',
  'vitality', 'iron_stomach', 'endurance', 'regeneration',
  'carpenter', 'architect', 'engineer',
  'crit_eye', 'bloodlust', 'boss_slayer',
  'fisher', 'digger', 'lucky_gather',
  'treasure_sense', 'scavenger', 'coin_finder', 'scroll_seeker',
  'camel', 'night_owl', 'cold_blood', 'immune',
  'thrifty', 'smith', 'artisan', 'cook',
  'swift', 'quick_hands', 'waterproof', 'scholar',
  'green_thumb', 'harvester', 'seed_saver', 'irrigator',
  'bargainer', 'merchant', 'stall_keeper',
];

export interface TalentEffects {
  /** Added to gatherPower per node kind. */
  gatherBonus: Record<NodeKind, number>;
  damageMult: number;
  cooldownMult: number;
  damageTakenMult: number;
  /** hpMax(level) + vitality talent. */
  maxHp: number;
  /** SURVIVAL_MAX (fixed 100 at every level). */
  maxHunger: number;
  /** staminaMax(level) + endurance talent. */
  maxStamina: number;
  staminaRegenMult: number;
  hungerMult: number;
  regenMult: number;
  /** Build costs (carpenter; build mode 2026-12-18, build.ts buildCostMult). */
  buildCostMult: number;
  /** Repair costs (architect = Thợ sửa; build.ts repairCostMult). */
  repairCostMult: number;
  /** House turret damage (engineer). */
  turretDamageMult: number;
  // ---- round B (2026-12-18). Every field is applied by the server in the system named; the client shows them.
  /** Added to crit chance (combat; COMBAT.maxCritChance still caps). crit_eye. */
  critBonus: number;
  /** Fraction of max hp healed on each monster kill (combat). bloodlust. */
  killHeal: number;
  /** Damage on bosses × (combat). boss_slayer. */
  bossDamageMult: number;
  /** Fishing wait × (survival fishing). fisher. */
  fishTimeMult: number;
  /** Chance a gather hit yields double (nodes). lucky_gather. (digger adds to gatherBonus sand / clay.) */
  doubleGather: number;
  /** Extra tiles to see hidden treasure chests (treasures). treasure_sense. */
  treasureRange: number;
  /** Monster item drop chances × (monster loot; capped at 1 per entry). scavenger. */
  dropChanceMult: number;
  /** Coins from monsters and treasure chests × (rounded randomly). coin_finder. */
  coinMult: number;
  /** SCROLL_DROPS scroll chance × (scrollDrops). scroll_seeker. */
  scrollChanceMult: number;
  /** Thirst drain × (survival). camel. */
  thirstMult: number;
  /** Fatigue drain × (survival). night_owl. */
  fatigueMult: number;
  /** °C added to the felt temperature while it is below 22 °C (survival). cold_blood. */
  coldResist: number;
  /** Illness chances (dirty water, raw food, spoiled food, infection) × (survival). immune. */
  illnessMult: number;
  /** Chance a craft takes no ingredients (craft). thrifty. */
  craftRefund: number;
  /** Item upgrade costs (not houses) × (shop.ts upgrade, gear upgrade). smith. */
  upgradeCostMult: number;
  /** Ranks shifting CRAFT_RARITY_WEIGHTS toward rarer results (craftRarityWeights). artisan. */
  craftRarity: number;
  /** Structure processing times × (cooking, filtering, drying, composting). cook. */
  processTimeMult: number;
  /** Move speed × (server movement check AND client prediction multiply it with PowerStats.moveMult). swift. */
  moveMult: number;
  /** Treasure chest opening time × (treasures). quick_hands. */
  treasureOpenMult: number;
  /** Wetness gain × (survival). waterproof. */
  wetMult: number;
  /** Every XP gain × (xp.ts). scholar. */
  xpMult: number;
  /** Crop growth speed × (farming). green_thumb. */
  cropGrowMult: number;
  /** Harvest quantity × (rounded randomly). harvester. */
  harvestMult: number;
  /** Added to the seed return chance. seed_saver. */
  seedReturn: number;
  /** How long one watering lasts × (farming). irrigator. */
  waterDurMult: number;
  /** Shop buy prices × (rounded up, at least 1). bargainer. */
  shopBuyMult: number;
  /** Shop buy-back (sell) prices × (rounded down). merchant. Floors / caps keep sell < buy. */
  shopSellMult: number;
  /** Extra open market orders. stall_keeper. */
  marketSlots: number;
}

/** CRAFT_RARITY_WEIGHTS (rarity.ts) shifted by the artisan talent's ranks: each rank moves weight from Thường up. */
export function craftRarityWeights(base: number[], ranks: number): number[] {
  const r = Math.max(0, ranks);
  const w = [...base];
  w[0] = Math.max(10, w[0] - 4 * r);
  w[1] = (w[1] ?? 0) + 2 * r;
  w[2] = (w[2] ?? 0) + 1.5 * r;
  w[3] = (w[3] ?? 0) + 0.5 * r;
  return w;
}

/**
 * Effects of owned talent tiers (rank = talentRank(tier), F 1 … SSS 9) and the max hp / hunger / stamina of a
 * character at `level`. Multipliers are clamped so no combination breaks the game.
 */
export function talentEffects(t: TalentTiers, level: number): TalentEffects {
  const r = (id: TalentId) => (TALENTS[id].enabled === false ? 0 : talentRank(t[id]));
  return {
    gatherBonus: { tree: r('lumberjack'), rock: r('miner'), bush: r('forager'), herb: r('forager'), mushroom: r('forager'), clay: r('digger'), sand: r('digger'), iron_vein: r('miner'), copper_vein: r('miner'), elder_tree: r('lumberjack'), silver_vein: r('miner'), bog_lotus: r('forager'), frost_crystal: r('miner'), sun_cactus: r('lumberjack'), coral: r('miner'), obsidian_vein: r('miner'), shadow_bloom: r('forager'), star_crystal: r('miner'),
      moonleaf_vine: r('forager'), glowcap_cluster: r('forager'), mithril_vein: r('miner'), prism_cluster: r('miner'), venom_orchid: r('forager'), kelp_forest: r('forager'), orichalcum_vein: r('miner'), sky_ore_vein: r('miner'), soul_bloom: r('forager'), brimstone_vein: r('miner'), ambrosia_tree: r('lumberjack'), ruin_crystal: r('miner') },
    damageMult: 1 + 0.15 * r('strength'),
    cooldownMult: Math.max(0.55, 1 - 0.08 * r('agility')),
    damageTakenMult: Math.max(0.4, 1 - 0.1 * r('toughness')),
    maxHp: hpMax(level) + 15 * r('vitality'),
    maxHunger: SURVIVAL_MAX,
    maxStamina: staminaMax(level) + 25 * r('endurance'),
    staminaRegenMult: 1 + 0.2 * r('endurance'),
    hungerMult: Math.max(0.3, 1 - 0.2 * r('iron_stomach')),
    regenMult: 1 + 0.5 * r('regeneration'),
    buildCostMult: buildCostMult(r('carpenter')),
    repairCostMult: repairCostMult(r('architect')),
    turretDamageMult: 1 + 0.25 * r('engineer'),
    critBonus: 0.02 * r('crit_eye'),
    killHeal: 0.01 * r('bloodlust'),
    bossDamageMult: 1 + 0.05 * r('boss_slayer'),
    fishTimeMult: Math.max(0.4, 1 - 0.08 * r('fisher')),
    doubleGather: Math.min(0.3, 0.03 * r('lucky_gather')),
    treasureRange: 0.5 * r('treasure_sense'),
    dropChanceMult: 1 + 0.08 * r('scavenger'),
    coinMult: 1 + 0.1 * r('coin_finder'),
    scrollChanceMult: 1 + 0.1 * r('scroll_seeker'),
    thirstMult: Math.max(0.3, 1 - 0.1 * r('camel')),
    fatigueMult: Math.max(0.3, 1 - 0.1 * r('night_owl')),
    coldResist: 1.5 * r('cold_blood'),
    illnessMult: Math.max(0.2, 1 - 0.1 * r('immune')),
    craftRefund: Math.min(0.4, 0.05 * r('thrifty')),
    upgradeCostMult: Math.max(0.4, 1 - 0.08 * r('smith')),
    craftRarity: r('artisan'),
    processTimeMult: Math.max(0.4, 1 - 0.08 * r('cook')),
    moveMult: Math.min(1.16, 1 + 0.02 * r('swift')),
    treasureOpenMult: Math.max(0.3, 1 - 0.1 * r('quick_hands')),
    wetMult: Math.max(0.2, 1 - 0.1 * r('waterproof')),
    xpMult: 1 + 0.04 * r('scholar'),
    cropGrowMult: 1 + 0.08 * r('green_thumb'),
    harvestMult: 1 + 0.1 * r('harvester'),
    seedReturn: 0.05 * r('seed_saver'),
    waterDurMult: 1 + 0.15 * r('irrigator'),
    shopBuyMult: Math.max(0.7, 1 - 0.03 * r('bargainer')),
    shopSellMult: Math.min(1.3, 1 + 0.04 * r('merchant')),
    marketSlots: r('stall_keeper'),
  };
}

/** Text for an owned talent, e.g. "💪 Sức mạnh (B)". */
export function talentLabel(id: TalentId, tier: Tier): string {
  const d = TALENTS[id];
  return `${d.icon} ${d.name} (${tier})`;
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

/**
 * The bag slot of the best working tool for `kind` (C2S gather: nothing has to be held). -1 = bare hands do (bushes, herbs…);
 * null = the node needs a tool and there is no working one.
 */
export function gatherTool(inv: readonly (Slot | null)[], kind: NodeKind): number | null {
  let best = -1;
  let power = leveledGatherPower(null, kind, 0);
  inv.forEach((s, i) => {
    if (!s || !ITEMS[s.item].gather?.[kind] || slotBroken(s)) return;
    const p = leveledGatherPower(s.item, kind, slotLevel(s));
    if (p > power) {
      power = p;
      best = i;
    }
  });
  return power > 0 ? best : null;
}

/** Build cost after the carpenter talent (build mode 2026-12-18): each item rounded up, at least 1. */
export function adjustedBuildCost(cost: Cost, eff: TalentEffects): Cost {
  const out: Cost = {};
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) out[item] = Math.max(1, Math.ceil(qty * eff.buildCostMult));
  return out;
}

/**
 * Cost to repair `missing` of `maxHp` of a building of cost `cost` (build.ts REPAIR_COST_FRACTION × proportional ×
 * repairCostMult); each item rounded up, at least 1 of the building's first material when anything is missing.
 */
export function repairCost(cost: Cost, missing: number, maxHp: number, eff: TalentEffects, fraction: number): Cost {
  const out: Cost = {};
  if (missing <= 0 || maxHp <= 0) return out;
  const f = (Math.min(missing, maxHp) / maxHp) * fraction * eff.repairCostMult;
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) {
    const n = Math.ceil(qty * f - 1e-9);
    if (n > 0) out[item] = n;
  }
  const first = Object.keys(cost)[0] as ItemId | undefined;
  if (first && !Object.keys(out).length) out[first] = 1;
  return out;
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
 * 2026-12-17, before: 1 then 2). Each gives up after RAID_BUILDING_HITS building hits (build.ts).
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

