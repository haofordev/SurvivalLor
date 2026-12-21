/**
 * Level milestones (level cap 100, 2026-12-21). Pure data, no imports from the big tables, so classes.ts, skills.ts and
 * awakening.ts can read it.
 *
 * - `title` is shown on the nameplate and in panel O (milestoneTitle(level): the highest one reached).
 * - `reward` (essence, coins, relics) is paid ONCE per character by the server (player save field `ms` = highest paid level;
 *   xp.ts), also to characters who were already past the level when the round went live.
 * - `attrPoints` are part of attrPointsForLevel (classes.ts); all are above level 30, so totals at ≤ 30 did not change.
 * - Perks: `ultimates` on the skill bar (ultimatesPerBar), `skillLevel` extra max skill level (awakening.ts
 *   rankSkillMaxLevel, never above 8), `aura` (client: a glow around the character).
 */
export interface Milestone {
  level: number;
  title: string;
  icon: string;
  color: string;
  reward: { essence?: number; coins?: number; relics?: number };
  /** Bonus attribute points from this level on. */
  attrPoints?: number;
  /** Ultimates allowed on the skill bar from this level on. */
  ultimates?: number;
  /** + max skill level from this level on. */
  skillLevel?: number;
  aura?: boolean;
  /** What it unlocks, one line for the UI. */
  perk: string;
}

export const MILESTONES: Milestone[] = [
  { level: 1, title: 'Người sống sót', icon: '🧍', color: '#c8c8c8', reward: {}, perk: 'Bắt đầu hành trình' },
  { level: 5, title: 'Người thức tỉnh', icon: '✨', color: '#8fd0a0', reward: { coins: 20 }, perk: 'Thức tỉnh lớp và quay vòng quay' },
  { level: 20, title: 'Kẻ dày dạn', icon: '🎖️', color: '#4fa3ff', reward: { essence: 5, coins: 150, relics: 1 }, perk: 'Tiến hóa lớp giai đoạn 2, đồ Thép' },
  { level: 40, title: 'Cao thủ', icon: '🏅', color: '#6f8cff', reward: { essence: 10, coins: 500, relics: 3 }, attrPoints: 2, perk: 'Tiến hóa lớp giai đoạn 3, đồ Phù phép, +2 điểm chỉ số' },
  { level: 60, title: 'Tinh anh', icon: '🏆', color: '#b45cff', reward: { essence: 20, coins: 1500, relics: 6 }, attrPoints: 3, ultimates: 2, perk: 'Thanh kỹ năng chứa được 2 tuyệt kỹ, +3 điểm chỉ số' },
  { level: 80, title: 'Huyền thoại', icon: '👑', color: '#ff9a2e', reward: { essence: 30, coins: 4000, relics: 10 }, attrPoints: 5, skillLevel: 1, perk: 'Cấp kỹ năng tối đa +1 (không quá 8), lớp huyền thoại, +5 điểm chỉ số' },
  { level: 100, title: 'Bất diệt', icon: '🌟', color: '#ff4d6d', reward: { essence: 50, coins: 10000, relics: 20 }, attrPoints: 10, aura: true, perk: 'Hào quang quanh nhân vật, đồ Thần khí, +10 điểm chỉ số' },
];

/** The highest milestone reached at `level`. */
export function milestoneAt(level: number): Milestone {
  let out = MILESTONES[0];
  for (const m of MILESTONES) if (level >= m.level) out = m;
  return out;
}
/** The next milestone above `level`, or null at the top. */
export function nextMilestone(level: number): Milestone | null {
  return MILESTONES.find((m) => m.level > level) ?? null;
}
export function milestoneTitle(level: number): string {
  return milestoneAt(level).title;
}
export function milestoneAttrPoints(level: number): number {
  return MILESTONES.reduce((n, m) => n + (level >= m.level ? (m.attrPoints ?? 0) : 0), 0);
}
/** Ultimates a character of `level` may have on the skill bar: 1, from level 60 on 2. */
export function ultimatesPerBar(level: number): number {
  return MILESTONES.reduce((n, m) => (level >= m.level ? Math.max(n, m.ultimates ?? 1) : n), 1);
}
/** Extra max skill level of milestones (level 80: 1). */
export function milestoneSkillLevel(level: number): number {
  return MILESTONES.reduce((n, m) => n + (level >= m.level ? (m.skillLevel ?? 0) : 0), 0);
}
