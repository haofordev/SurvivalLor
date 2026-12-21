/**
 * Active skills (kỹ năng): the rules around the skill DATA in shared/class/ (SkillSpec in class/types.ts, tables from class/build.ts).
 *
 * - A skill is OWNED by learning its Skill Scroll (sk_<id>, scrolls.ts) at level 1..SKILL_MAX_LEVEL, or free on reaching a class
 *   (ClassSpec.starts). Fragments + coins raise the level; the cap depends on the class rank (awakening.ts rankSkillMaxLevel).
 * - Usable: common skills and those of EVERY class in the character's path (skillAllowed). Later classes improve earlier skills
 *   (ClassSpec.upgrades, ascension.ultimate): always read a character's skill through skillOf(), never SKILLS directly.
 * - Four bar slots (Q, Z, X, V), at most ultimatesPerBar(level) ultimates.
 * - The server validates everything: owned, on the bar, cooldown (per skill and SKILL_GCD_SEC between any two), stamina, ammo, held
 *   weapon (`needs`), class resource (`spend`), hp cost, range. Damage goes through playerHitDamage (combat.ts).
 */
import { ASCENSION, CLASSES, SKILLS, SKILL_IDS, type ClassId, type ClassPath, type SkillDef, type SkillId } from './class';
import type { SkillStatus } from './class/build';
import { ultimatesPerBar } from './milestones';

export type { SkillStatus } from './class/build';
/** Learned skills: level 1..SKILL_MAX_LEVEL per owned skill (missing = not owned). */
export type SkillRanks = Partial<Record<SkillId, number>>;

export const SKILL_BAR_SIZE = 4;
/** KeyboardEvent.code of each skill bar slot (E interact, R repair, C craft are taken). */
export const SKILL_KEYS = ['KeyQ', 'KeyZ', 'KeyX', 'KeyV'] as const;
export const SKILL_KEY_LABELS = ['Q', 'Z', 'X', 'V'] as const;
/** Global cooldown: seconds between any two skill casts of one player. */
export const SKILL_GCD_SEC = 1;
/** Base damage of a magic skill cast without a magic weapon held (spells work with anything). */
export const MAGIC_BASE_DAMAGE = 7;
/** Seconds the bonus of an `empower` skill waits for the next normal hit. */
export const EMPOWER_SEC = 6;
/** Default seconds between the hits of a flurry (SkillSpec.gap). */
export const HITS_GAP_SEC = 0.15;

/** The damage type of a skill (power.ts typeMult); 'weapon' = the type of the held weapon, given by the caller. */
export function skillDamageType(d: SkillDef, held: 'melee' | 'ranged' | 'magic' = 'melee'): 'melee' | 'ranged' | 'magic' {
  if (d.dmgType === 'weapon') return held;
  if (d.dmgType) return d.dmgType;
  return d.needs === 'melee' ? 'melee' : d.needs === 'bow' ? 'ranged' : 'magic';
}

// ---------------------------------------------------------------- a character's version of a skill

/** A skill as ONE character has it: class upgrades and the ascension's ultimate bonus folded in. */
export type OwnSkill = SkillDef & {
  /** More statuses put on the targets (upgrades). */
  extraStatus?: SkillStatus[];
  /** What later classes changed (UI). */
  upgraded?: string[];
};
const ownCache = new Map<string, OwnSkill>();
const scale = (t: number[] | undefined, k: number): number[] | undefined => t?.map((x) => Math.round(x * k * 1000) / 1000);

/**
 * Skill `id` for a character with this path. `ascensions` matter only for `firstUltimate` = this skill is the first ultimate on the bar
 * (AscensionDef.ultimate). Cached; never change the result.
 */
export function skillOf(id: SkillId, path: ClassPath, ascensions: readonly string[] = [], firstUltimate = false): OwnSkill {
  const base = SKILLS[id];
  const key = `${id}|${path.join()}|${firstUltimate ? ascensions.join() : ''}`;
  const hit = ownCache.get(key);
  if (hit) return hit;
  let d: OwnSkill = base;
  const change = (patch: Partial<OwnSkill>): void => {
    d = { ...d, ...patch };
  };
  for (const c of path) {
    for (const u of CLASSES[c]?.upgrades ?? []) {
      if (u.skill !== id) continue;
      const m = u.mult ?? 1;
      const n = u.extra ?? 0;
      change({
        mult: scale(d.mult, m)!,
        cooldown: scale(d.cooldown, u.cd ?? 1)!,
        upgraded: [...(d.upgraded ?? []), `${CLASSES[c].icon} ${CLASSES[c].name}: ${u.desc}`],
        ...(d.heal ? { heal: scale(d.heal, m) } : {}),
        ...(d.shield ? { shield: { ...d.shield, frac: scale(d.shield.frac, m)! } } : {}),
        ...(d.radius ? { radius: scale(d.radius, u.radius ?? 1) } : {}),
      });
      if (n) {
        const add = (t: number[]): number[] => t.map((x) => x + n);
        if (d.summon) change({ summon: { ...d.summon, count: add(d.summon.count) } });
        else if (d.chain) change({ chain: { ...d.chain, n: add(d.chain.n) } });
        else if (d.arrows) change({ arrows: add(d.arrows) });
        else if (d.pierce) change({ pierce: add(d.pierce) });
        else if (d.hits) change({ hits: add(d.hits) });
      }
      if (u.status) {
        const tbl = (v: number | number[]): number[] => (typeof v === 'number' ? [v, v, v] : v);
        const st: SkillStatus = { id: u.status.id, dur: tbl(u.status.dur), power: tbl(u.status.power) };
        const best = (a: number[], b: number[]): number[] => [0, 1, 2].map((i) => Math.max(a[Math.min(i, a.length - 1)], b[Math.min(i, b.length - 1)]));
        if (!d.status) change({ status: st });
        else if (d.status.id === st.id) change({ status: { id: st.id, dur: best(d.status.dur, st.dur), power: best(d.status.power, st.power) } });
        else change({ extraStatus: [...(d.extraStatus ?? []), st] });
      }
    }
  }
  if (firstUltimate && base.kind === 'ultimate') {
    for (const a of ascensions) {
      const u = ASCENSION[a]?.ultimate;
      if (!u) continue;
      change({ mult: scale(d.mult, u.mult ?? 1)!, cooldown: scale(d.cooldown, u.cd ?? 1)!, ...(d.heal ? { heal: scale(d.heal, u.mult ?? 1) } : {}) });
    }
  }
  if (ownCache.size > 4000) ownCache.clear();
  ownCache.set(key, d);
  return d;
}
/** skillOf for a skill of this character's bar (finds out whether it is the first ultimate there). */
export function barSkill(id: SkillId, bar: readonly (SkillId | null)[], path: ClassPath, ascensions: readonly string[]): OwnSkill {
  return skillOf(id, path, ascensions, bar.find((x) => x && SKILLS[x].kind === 'ultimate') === id);
}

/** A class line (awakening.ts: basic first … current last), or a single class / null (treated as a line of one). */
export type ClassLine = readonly ClassId[] | ClassId | null;

function lineOf(v: ClassLine): readonly ClassId[] {
  return Array.isArray(v) ? v : v ? [v as ClassId] : [];
}

/**
 * Whether a character with class line `line` may use (cast / put on the bar) skill `id`: common skills, and the
 * skills of EVERY class in the line (awakening round 2026-12-18: evolving keeps the earlier classes' skills usable).
 */
export function skillAllowed(id: SkillId, line: ClassLine): boolean {
  const d = SKILLS[id];
  if (!d || d.enabled === false) return false;
  return d.tree === 'common' || lineOf(line).includes(d.tree);
}

/** Whether skill `id` may be owned / learned by a character with class line `line` (same rule as skillAllowed). */
export function skillOwnable(id: SkillId, line: ClassLine): boolean {
  return skillAllowed(id, line);
}

/** Skills shown for a class line (current class first, then earlier classes, common ones last). */
export function skillsFor(cls: ClassLine, owned: SkillRanks = {}): SkillId[] {
  const line = [...lineOf(cls)].reverse();
  const show = (id: SkillId) => SKILLS[id].enabled !== false && (!SKILLS[id].hidden || line.includes(SKILLS[id].tree) || (owned[id] ?? 0) > 0);
  const out: SkillId[] = [];
  for (const c of line) out.push(...SKILL_IDS.filter((id) => SKILLS[id].tree === c && show(id)));
  return out.concat(SKILL_IDS.filter((id) => SKILLS[id].tree === 'common' && show(id)));
}

export function isSkillId(v: unknown): v is SkillId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(SKILLS, v);
}

/**
 * Highest skill level any character can reach (upgrades with fragments, scrolls.ts). Awakening round 2026-12-18: the
 * player's own cap depends on the CLASS RANK (awakening.ts rankSkillMaxLevel: F–C 5, B–A 6, S–SS 7, SSS 8; before
 * the awakening 5).
 */
export const SKILL_MAX_LEVEL = 8;
/** Ultimates allowed on the skill bar at once. */
/** Ultimates on the bar below the level-60 milestone; the real limit is milestones.ts ultimatesPerBar(level). */
export const ULTIMATES_PER_BAR = 1;

/**
 * Why skill `id` cannot be learned from its scroll now, or null if it can: unknown / disabled, not of a common tree
 * or a class of the line, level too low, already owned (a duplicate scroll converts to fragments instead).
 */
export function skillLearnBlock(id: SkillId, level: number, classes: ClassLine, owned: SkillRanks): 'disabled' | 'class' | 'level' | 'owned' | null {
  const d = SKILLS[id];
  if (!d || d.enabled === false) return 'disabled';
  if (!skillOwnable(id, classes)) return 'class';
  if (level < d.unlockLevel) return 'level';
  if ((owned[id] ?? 0) > 0) return 'owned';
  return null;
}

/** Value of a per-rank table at skill level `rank` (1-based, clamped to the table: levels above it use the last row). */
export function atRank(table: number[] | undefined, rank: number): number {
  if (!table || !table.length) return 0;
  return table[Math.max(0, Math.min(table.length - 1, rank - 1))];
}

/** Extra damage / heal multiplier of levels above the table (maxRank): +12 % per level (level 5: × 1.24, level 8: × 1.6). */
export function skillLevelMult(d: SkillDef, level: number): number {
  return 1 + 0.12 * Math.max(0, level - d.maxRank);
}

/** Cooldown multiplier of levels above the table: −8 % per level (level 5: × 0.84, level 8: × 0.6). */
export function skillLevelCd(d: SkillDef, level: number): number {
  return Math.max(0.5, 1 - 0.08 * Math.max(0, level - d.maxRank));
}

/** Cleans a saved / received learned-levels object: known enabled ids ownable with `classes`, levels 1..SKILL_MAX_LEVEL. */
export function sanitizeSkillRanks(v: unknown, classes: ClassLine): SkillRanks {
  const out: SkillRanks = {};
  if (!v || typeof v !== 'object') return out;
  for (const id of SKILL_IDS) {
    if (!skillOwnable(id, classes)) continue;
    const n = Math.floor(Number((v as Record<string, unknown>)[id]) || 0);
    if (n > 0) out[id] = Math.min(n, SKILL_MAX_LEVEL);
  }
  return out;
}

/**
 * Cleans a saved / received skill bar: SKILL_BAR_SIZE entries of an owned skill usable by the class line `cls`
 * or null, no duplicates, at most ultimatesPerBar(level) ultimates (later ones dropped).
 */
export function sanitizeSkillBar(v: unknown, ranks: SkillRanks, cls: ClassLine, level = 1): (SkillId | null)[] {
  const out: (SkillId | null)[] = Array(SKILL_BAR_SIZE).fill(null);
  if (!Array.isArray(v)) return out;
  const seen = new Set<SkillId>();
  let ult = 0;
  for (let i = 0; i < SKILL_BAR_SIZE; i++) {
    const id = v[i];
    if (!isSkillId(id) || (ranks[id] ?? 0) <= 0 || seen.has(id) || !skillAllowed(id, cls)) continue;
    if (SKILLS[id].kind === 'ultimate') {
      if (ult >= ultimatesPerBar(level)) continue;
      ult++;
    }
    out[i] = id;
    seen.add(id);
  }
  return out;
}
