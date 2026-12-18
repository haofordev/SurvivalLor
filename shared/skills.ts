/**
 * Active combat skills (kỹ năng, 2026-12-17), separate from the 13 passive talents.
 *
 * - Nine skills in three trees (warrior / ranger / survivalist). A skill unlocks at `unlockLevel`; learning a rank
 *   costs one skill point; skill points = skillPointsForLevel(level) (1 + ⌊level / 2⌋: 16 at level 30, against 27
 *   ranks in total, so players choose). Respec is free (C2S skillReset), like talents.
 * - Three skill bar slots (SKILL_BAR_SIZE) on keys Q, Z, X (E = interact and R = repair are taken). C2S skillBar sets
 *   them; C2S skill casts the skill in a slot at an aim point (world tiles).
 * - The server validates everything: learned, unlocked, on the bar, cooldown (per skill, and SKILL_GCD_SEC between any
 *   two casts), stamina, ammo, the held weapon (`needs`), range, fences (melee skills never cross an intact fence,
 *   like normal hits; bow skills shoot over them). Damage goes through playerHitDamage (combat.ts) with
 *   skillMult = mult[rank − 1]; skills can crit; the night fog applies.
 * - A cast also starts the weapon's normal hit cooldown, so skills cannot be chained with normal hits for free.
 */
export type SkillId =
  | 'heavy_strike'
  | 'whirlwind'
  | 'shield_breaker'
  | 'piercing_arrow'
  | 'multi_shot'
  | 'explosive_arrow'
  | 'second_wind'
  | 'emergency_heal'
  | 'battle_focus';

export type SkillTree = 'warrior' | 'ranger' | 'survivalist';
export type SkillRanks = Partial<Record<SkillId, number>>;

/**
 * enemy: one monster (the C2S target id, else the monster nearest the aim point within range).
 * around: every monster within radius of the caster. direction: a line / fan from the caster toward the aim point.
 * point: an area at the aim point (clamped to range). self: the caster only.
 */
export type SkillTarget = 'enemy' | 'around' | 'direction' | 'point' | 'self';

export interface SkillDef {
  id: SkillId;
  tree: SkillTree;
  name: string;
  icon: string;
  desc: string;
  unlockLevel: number;
  maxRank: number;
  /** Held weapon needed: melee = anything without `ranged`, bow = a ranged weapon; null = any. */
  needs: 'melee' | 'bow' | null;
  target: SkillTarget;
  /** Max distance to the target / aim point; 0 = the held weapon's reach. */
  range: number;
  /** Per rank (index rank − 1). */
  cooldown: number[];
  stamina: number[];
  /** Damage multiplier (combat.ts skillMult) per rank; empty for non-damage skills. */
  mult: number[];
  /** Arrows used per cast (bow skills). */
  ammo?: number[];
  /** Area radius per rank (whirlwind, explosive arrow). */
  radius?: number[];
  /** Piercing arrow: max monsters hit per rank; each one after the first takes × pierceFalloff^i. */
  pierce?: number[];
  pierceFalloff?: number;
  /** Multi shot: arrows per rank, spread over spreadDeg degrees in total. */
  arrows?: number[];
  spreadDeg?: number;
  /** Extra damage multiplier against bosses (shield breaker). */
  bossMult?: number;
  /** Fraction of max hp healed per rank. */
  heal?: number[];
  /** Fraction of max stamina restored per rank. */
  restore?: number[];
  /** Battle focus: crit chance added for duration seconds, per rank. */
  critBonus?: number[];
  duration?: number[];
  /** Cast animation length, ms (client). */
  castMs: number;
}

export const SKILL_BAR_SIZE = 3;
/** KeyboardEvent.code of each skill bar slot. */
export const SKILL_KEYS = ['KeyQ', 'KeyZ', 'KeyX'] as const;
export const SKILL_KEY_LABELS = ['Q', 'Z', 'X'] as const;
/** Global cooldown: seconds between any two skill casts of one player. */
export const SKILL_GCD_SEC = 1;

export const SKILLS: Record<SkillId, SkillDef> = {
  heavy_strike: {
    id: 'heavy_strike', tree: 'warrior', name: 'Trọng kích', icon: '💥',
    desc: 'Một nhát chém mạnh vào một con quái trong tầm cận chiến.',
    unlockLevel: 1, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [8, 7, 6], stamina: [3, 3, 3], mult: [2, 2.4, 2.8], castMs: 350,
  },
  whirlwind: {
    id: 'whirlwind', tree: 'warrior', name: 'Lốc xoáy', icon: '🌀',
    desc: 'Xoay người chém mọi quái xung quanh.',
    unlockLevel: 4, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [12, 11, 10], stamina: [5, 5, 5], mult: [1.2, 1.4, 1.6], radius: [2, 2.2, 2.4], castMs: 450,
  },
  shield_breaker: {
    id: 'shield_breaker', tree: 'warrior', name: 'Phá giáp', icon: '🔨',
    desc: 'Đòn đơn cực mạnh, thêm ×1,5 sát thương lên boss.',
    unlockLevel: 8, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [20, 18, 16], stamina: [4, 4, 4], mult: [2.5, 3, 3.5], bossMult: 1.5, castMs: 500,
  },
  piercing_arrow: {
    id: 'piercing_arrow', tree: 'ranger', name: 'Tên xuyên', icon: '➶',
    desc: 'Mũi tên bay thẳng xuyên qua nhiều quái, mỗi con sau nhận ít sát thương hơn.',
    unlockLevel: 3, maxRank: 3, needs: 'bow', target: 'direction', range: 10,
    cooldown: [9, 8, 7], stamina: [2, 2, 2], mult: [1.6, 1.9, 2.2], ammo: [1, 1, 1], pierce: [3, 4, 5], pierceFalloff: 0.75,
    castMs: 350,
  },
  multi_shot: {
    id: 'multi_shot', tree: 'ranger', name: 'Mưa tên', icon: '🎯',
    desc: 'Bắn nhiều mũi tên tỏa hình quạt.',
    unlockLevel: 5, maxRank: 3, needs: 'bow', target: 'direction', range: 8,
    cooldown: [12, 11, 10], stamina: [3, 3, 3], mult: [1, 1.1, 1.2], ammo: [3, 4, 5], arrows: [3, 4, 5], spreadDeg: 40,
    castMs: 350,
  },
  explosive_arrow: {
    id: 'explosive_arrow', tree: 'ranger', name: 'Tên nổ', icon: '🧨',
    desc: 'Mũi tên nổ tung ở chỗ ngắm, gây sát thương vùng. Tốn 3 mũi tên.',
    unlockLevel: 12, maxRank: 3, needs: 'bow', target: 'point', range: 8,
    cooldown: [16, 14, 12], stamina: [4, 4, 4], mult: [1.8, 2.1, 2.4], ammo: [3, 3, 3], radius: [1.6, 1.9, 2.2], castMs: 400,
  },
  second_wind: {
    id: 'second_wind', tree: 'survivalist', name: 'Lấy hơi', icon: '🌬️',
    desc: 'Hồi ngay một phần thể lực.',
    unlockLevel: 2, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [40, 35, 30], stamina: [0, 0, 0], mult: [], restore: [0.4, 0.5, 0.6], castMs: 300,
  },
  emergency_heal: {
    id: 'emergency_heal', tree: 'survivalist', name: 'Cấp cứu', icon: '💚',
    desc: 'Hồi một phần máu. Hồi chiêu lâu.',
    unlockLevel: 10, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [90, 80, 70], stamina: [2, 2, 2], mult: [], heal: [0.25, 0.3, 0.35], castMs: 400,
  },
  battle_focus: {
    id: 'battle_focus', tree: 'survivalist', name: 'Tập trung', icon: '👁️',
    desc: 'Tăng tỉ lệ chí mạng trong vài giây.',
    unlockLevel: 6, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [45, 40, 35], stamina: [3, 3, 3], mult: [], critBonus: [0.2, 0.25, 0.3], duration: [8, 10, 12], castMs: 300,
  },
};

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

export function isSkillId(v: unknown): v is SkillId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(SKILLS, v);
}

/** Skill points a character of `level` has in total: 1 + ⌊level / 2⌋. */
export function skillPointsForLevel(level: number): number {
  return 1 + Math.floor(Math.max(1, level) / 2);
}

export function skillPointsSpent(r: SkillRanks): number {
  let n = 0;
  for (const id of SKILL_IDS) n += Math.max(0, Math.min(r[id] ?? 0, SKILLS[id].maxRank));
  return n;
}

export function canLearnSkill(id: SkillId, level: number, r: SkillRanks): boolean {
  const d = SKILLS[id];
  if (!d) return false;
  if ((r[id] ?? 0) >= d.maxRank) return false;
  if (level < d.unlockLevel) return false;
  return skillPointsSpent(r) < skillPointsForLevel(level);
}

/** Value of a per-rank table at `rank` (1-based, clamped). */
export function atRank(table: number[] | undefined, rank: number): number {
  if (!table || !table.length) return 0;
  return table[Math.max(0, Math.min(table.length - 1, rank - 1))];
}

/** Cleans a saved / received ranks object: known ids, integer ranks within maxRank. */
export function sanitizeSkillRanks(v: unknown): SkillRanks {
  const out: SkillRanks = {};
  if (!v || typeof v !== 'object') return out;
  for (const id of SKILL_IDS) {
    const n = Math.floor(Number((v as Record<string, unknown>)[id]) || 0);
    if (n > 0) out[id] = Math.min(n, SKILLS[id].maxRank);
  }
  return out;
}

/** Cleans a saved / received skill bar: SKILL_BAR_SIZE entries of a learned skill id or null, no duplicates. */
export function sanitizeSkillBar(v: unknown, ranks: SkillRanks): (SkillId | null)[] {
  const out: (SkillId | null)[] = Array(SKILL_BAR_SIZE).fill(null);
  if (!Array.isArray(v)) return out;
  const seen = new Set<SkillId>();
  for (let i = 0; i < SKILL_BAR_SIZE; i++) {
    const id = v[i];
    if (isSkillId(id) && (ranks[id] ?? 0) > 0 && !seen.has(id)) {
      out[i] = id;
      seen.add(id);
    }
  }
  return out;
}
