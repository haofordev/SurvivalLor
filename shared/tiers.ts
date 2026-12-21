/**
 * Tiers F → SSS (bậc), for classes, skills and talents ("Class, Talent & Skill Progression — F to SSS", round A,
 * 2026-12-18). Separate from item rarity (rarity.ts, 0..5): a tier says how rare / strong a class, a skill or a
 * talent is, and drives drop odds, wheel odds, upgrade costs and UI colors.
 */
export type Tier = 'F' | 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

/** Low to high. tierIndex('F') = 0 … tierIndex('SS') = 7, tierIndex('SSS') = 8 (SS added 2026-12-18, awakening round). */
export const TIER_IDS: Tier[] = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

export interface TierDef {
  id: Tier;
  /** Vietnamese label, e.g. "Bậc B". */
  name: string;
  /** UI color (badge, scroll border, wheel slice). */
  color: string;
  /** Soft glow for high tiers (A+), '' = none. */
  glow: string;
}

export const TIERS: Record<Tier, TierDef> = {
  F: { id: 'F', name: 'Bậc F', color: '#9a9a9a', glow: '' },
  E: { id: 'E', name: 'Bậc E', color: '#7cc46a', glow: '' },
  D: { id: 'D', name: 'Bậc D', color: '#4fa3e0', glow: '' },
  C: { id: 'C', name: 'Bậc C', color: '#9b6be0', glow: '' },
  B: { id: 'B', name: 'Bậc B', color: '#e0a23a', glow: '' },
  A: { id: 'A', name: 'Bậc A', color: '#e0563a', glow: 'rgba(224,86,58,0.55)' },
  S: { id: 'S', name: 'Bậc S', color: '#ffd84a', glow: 'rgba(255,216,74,0.6)' },
  SS: { id: 'SS', name: 'Bậc SS', color: '#3ee0d0', glow: 'rgba(62,224,208,0.65)' },
  SSS: { id: 'SSS', name: 'Bậc SSS', color: '#ff5ce1', glow: 'rgba(255,92,225,0.7)' },
};

export function isTier(v: unknown): v is Tier {
  return typeof v === 'string' && (TIER_IDS as string[]).includes(v);
}

export function tierIndex(t: Tier): number {
  return TIER_IDS.indexOf(t);
}

/** The tier `n` steps above / below `t`, clamped to F..SSS. */
export function tierStep(t: Tier, n: number): Tier {
  return TIER_IDS[Math.max(0, Math.min(TIER_IDS.length - 1, tierIndex(t) + n))];
}

export function maxTier(a: Tier, b: Tier): Tier {
  return tierIndex(a) >= tierIndex(b) ? a : b;
}

/** Weights per tier (any scale; missing = 0). */
export type TierWeights = Partial<Record<Tier, number>>;

/** Picks a tier by weights (missing / all-zero weights → 'F'). */
export function rollTier(w: TierWeights, rand: () => number = Math.random): Tier {
  let total = 0;
  for (const t of TIER_IDS) total += Math.max(0, w[t] ?? 0);
  if (total <= 0) return 'F';
  let r = rand() * total;
  for (const t of TIER_IDS) {
    r -= Math.max(0, w[t] ?? 0);
    if (r < 0) return t;
  }
  return 'F';
}

/**
 * Talent Wheel odds, in percent (sum 100). Shown in the wheel panel. Awakening round 2026-12-18: the one wheel spin
 * happens at the Class Awakening (awakening.ts) and its tier is also the character's CLASS RANK.
 */
export const WHEEL_ODDS: Record<Tier, number> = { F: 40, E: 25, D: 15, C: 10, B: 6, A: 2.9, S: 0.8, SS: 0.25, SSS: 0.05 };
