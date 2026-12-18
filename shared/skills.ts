import type { ClassId, StatusId } from './types';
import type { Tier } from './tiers';
/**
 * Active combat skills (kỹ năng, 2026-12-17), separate from the 13 passive talents.
 *
 * RPG overhaul 2026-12-18: skills belong to a class tree (SkillDef.tree = the ClassId) or 'common' (every class):
 * 5 skills per class + 3 common, statuses (status.ts), dash and aura targets, 4 bar slots on Q / Z / X / V.
 * Only skills of the own class and common ones can be learned or used (skillAllowed); on a class change the class
 * skills are dropped (points come back since they are computed). Druid spells are magic (INT) and work with any
 * held item (MAGIC_BASE_DAMAGE when no magic weapon is held). The notes below are from the first version.
 *
 * Tier system 2026-12-18 (round A of "Class, Talent & Skill Progression F → SSS"): skills are no longer bought
 * with skill points. A skill is OWNED by learning its Skill Scroll (sk_<id>, scrolls.ts), at level 1..SKILL_MAX_LEVEL;
 * duplicates turn into Skill Fragments, fragments + coins upgrade a level. Learning a class skill needs that class
 * UNLOCKED (Player.classes); using it needs it as the ACTIVE class (skillAllowed). Every skill has a tier (F..SSS),
 * a kind (active / ultimate / utility; passive reserved for round B) and an `enabled` / `hidden` flag (data-driven).
 * Levels 4–5 extend the 3-row per-rank tables with skillLevelMult / skillLevelCd. At most ULTIMATES_PER_BAR ultimate
 * on the bar. SkillRanks now means learned LEVELS.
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
  // common (every class)
  | 'second_wind'
  | 'emergency_heal'
  | 'battle_focus'
  // warrior
  | 'heavy_strike'
  | 'whirlwind'
  | 'berserker_rage'
  | 'shield_breaker'
  | 'execution'
  | 'earthshatter'
  // ranger
  | 'piercing_arrow'
  | 'evasive_roll'
  | 'multi_shot'
  | 'hunters_mark'
  | 'explosive_arrow'
  | 'arrow_storm'
  // guardian
  | 'shield_bash'
  | 'taunt'
  | 'protective_aura'
  | 'iron_wall'
  | 'counterattack'
  | 'bastion'
  // druid
  | 'nature_burst'
  | 'poison_thorn'
  | 'entangling_roots'
  | 'healing_circle'
  | 'spirit_companion'
  | 'wrath_of_nature';

/** RPG overhaul 2026-12-18: class trees replace the warrior / ranger trees; 'common' is open to every class. */
export type SkillTree = ClassId | 'common';
/** Learned skills: level 1..SKILL_MAX_LEVEL per owned skill (missing = not owned). */
export type SkillRanks = Partial<Record<SkillId, number>>;

/** active: normal skill; ultimate: big cooldown, one per bar; utility: no damage (heals, buffs, dashes); passive: reserved (round B). */
export type SkillKind = 'active' | 'ultimate' | 'utility' | 'passive';

/**
 * enemy: one monster (the C2S target id, else the monster nearest the aim point within range).
 * around: every monster within radius of the caster. direction: a line / fan from the caster toward the aim point.
 * point: an area at the aim point (clamped to range): damage / status on monsters, or (allies: true) heal / buff on
 * players there. self: the caster only (selfStatus, heal, restore). dash: the caster moves up to `dash` tiles toward
 * the aim point (server-side, collision checked, a `correct` is sent), then selfStatus.
 * aura: the caster and every player within radius get selfStatus (protective aura).
 */
export type SkillTarget = 'enemy' | 'around' | 'direction' | 'point' | 'self' | 'dash' | 'aura';

/** A status a skill applies (status.ts). power: per rank; for dot / hot it is × the cast's hit (or heal) amount per second. */
export interface SkillStatus {
  id: StatusId;
  dur: number[];
  power: number[];
}

export interface SkillDef {
  id: SkillId;
  tree: SkillTree;
  name: string;
  icon: string;
  desc: string;
  /** Tier F..SSS (tiers.ts): scroll drop odds, fragment values, upgrade costs, UI color. */
  tier: Tier;
  kind: SkillKind;
  /** Hidden: not shown in lists / not rolled by drops until owned (round B content). */
  hidden?: boolean;
  /** false = switched off (never dropped, cannot be learned or cast). Missing = true. */
  enabled?: boolean;
  /** Character level needed to LEARN the scroll (not to keep it). */
  unlockLevel: number;
  /** Rows in the per-rank tables (3). Levels above it use skillLevelMult / skillLevelCd on the last row. */
  maxRank: number;
  /**
   * Held weapon needed: melee = anything without `ranged`, bow = a non-magic ranged weapon, staff = a magic ranged
   * weapon (wood_staff); null = any (druid spells: cast with anything, magic damage from INT).
   */
  needs: 'melee' | 'bow' | 'staff' | null;
  target: SkillTarget;
  /** Damage type (power.ts typeMult). Missing = from `needs`: melee → melee, bow → ranged, else magic. */
  dmgType?: 'melee' | 'ranged' | 'magic';
  /** Max distance to the target / aim point; 0 = the held weapon's reach. */
  range: number;
  /** Per rank (index rank − 1). */
  cooldown: number[];
  stamina: number[];
  /** Damage multiplier (combat.ts skillMult) per rank; empty for non-damage skills. For magic skills × the staff-less base MAGIC_BASE_DAMAGE when no magic weapon is held. */
  mult: number[];
  /** Arrows used per cast (bow skills). */
  ammo?: number[];
  /** Area radius per rank (whirlwind, explosive arrow, roots, circles, aura, taunt). */
  radius?: number[];
  /** Piercing arrow: max monsters hit per rank; each one after the first takes × pierceFalloff^i. */
  pierce?: number[];
  pierceFalloff?: number;
  /** Multi shot: arrows per rank, spread over spreadDeg degrees in total. */
  arrows?: number[];
  spreadDeg?: number;
  /** Extra damage multiplier against bosses (shield breaker). */
  bossMult?: number;
  /** Execution: below this hp fraction the target takes × executeMult more. */
  executeBelow?: number;
  executeMult?: number;
  /** Fraction of max hp healed per rank (self; healing circle: each player in the area, × healer's healMult). */
  heal?: number[];
  /** Fraction of max stamina restored per rank. */
  restore?: number[];
  /** Dash distance per rank (evasive roll). */
  dash?: number[];
  /** Status put on the monsters hit (stun, root, slow, poison, burn, bleed, marked, taunted). */
  status?: SkillStatus;
  /** Status put on the caster (self / dash), or on every player in the area (aura, point with allies). */
  selfStatus?: SkillStatus;
  /** Point skill that affects players (healing circle) instead of monsters. */
  allies?: boolean;
  /** Cast animation length, ms (client). */
  castMs: number;
}

export const SKILL_BAR_SIZE = 4;
/** KeyboardEvent.code of each skill bar slot (E interact, R repair, C craft are taken). */
export const SKILL_KEYS = ['KeyQ', 'KeyZ', 'KeyX', 'KeyV'] as const;
export const SKILL_KEY_LABELS = ['Q', 'Z', 'X', 'V'] as const;
/** Global cooldown: seconds between any two skill casts of one player. */
export const SKILL_GCD_SEC = 1;
/** Base damage of a magic skill cast without a magic weapon held (druid spells work with anything). */
export const MAGIC_BASE_DAMAGE = 7;

export const SKILLS: Record<SkillId, SkillDef> = {
  // ---------------------------------------------------------------- common
  second_wind: {
    id: 'second_wind', tree: 'common', name: 'Lấy hơi', icon: '🌬️', tier: 'F', kind: 'utility',
    desc: 'Hồi ngay một phần thể lực.',
    unlockLevel: 2, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [40, 35, 30], stamina: [0, 0, 0], mult: [], restore: [0.4, 0.5, 0.6], castMs: 300,
  },
  emergency_heal: {
    id: 'emergency_heal', tree: 'common', name: 'Cấp cứu', icon: '💚', tier: 'D', kind: 'utility',
    desc: 'Hồi một phần máu. Hồi chiêu lâu.',
    unlockLevel: 10, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [90, 80, 70], stamina: [2, 2, 2], mult: [], heal: [0.25, 0.3, 0.35], castMs: 400,
  },
  battle_focus: {
    id: 'battle_focus', tree: 'common', name: 'Tập trung', icon: '👁️', tier: 'E', kind: 'utility',
    desc: 'Tăng tỉ lệ chí mạng trong vài giây.',
    unlockLevel: 6, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [45, 40, 35], stamina: [3, 3, 3], mult: [],
    selfStatus: { id: 'focus', dur: [8, 10, 12], power: [0.2, 0.25, 0.3] }, castMs: 300,
  },
  // ---------------------------------------------------------------- warrior
  heavy_strike: {
    id: 'heavy_strike', tree: 'warrior', name: 'Trọng kích', icon: '💥', tier: 'F', kind: 'active',
    desc: 'Một nhát chém mạnh vào một con quái, gây chảy máu.',
    unlockLevel: 1, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [8, 7, 6], stamina: [3, 3, 3], mult: [2, 2.4, 2.8],
    status: { id: 'bleed', dur: [4, 4, 5], power: [0.15, 0.2, 0.25] }, castMs: 350,
  },
  whirlwind: {
    id: 'whirlwind', tree: 'warrior', name: 'Lốc xoáy', icon: '🌀', tier: 'E', kind: 'active',
    desc: 'Xoay người chém mọi quái xung quanh, đẩy lùi chúng.',
    unlockLevel: 4, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [12, 11, 10], stamina: [5, 5, 5], mult: [1.2, 1.4, 1.6], radius: [2, 2.2, 2.4], castMs: 450,
  },
  berserker_rage: {
    id: 'berserker_rage', tree: 'warrior', name: 'Cuồng chiến', icon: '😡', tier: 'D', kind: 'utility',
    desc: 'Tăng sát thương và tốc độ đánh trong vài giây, nhưng nhận thêm 10% sát thương.',
    unlockLevel: 6, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [40, 36, 32], stamina: [4, 4, 4], mult: [],
    selfStatus: { id: 'rage', dur: [8, 9, 10], power: [0.2, 0.25, 0.3] }, castMs: 400,
  },
  shield_breaker: {
    id: 'shield_breaker', tree: 'warrior', name: 'Phá giáp', icon: '🔨', tier: 'C', kind: 'active',
    desc: 'Đòn đơn cực mạnh, bỏ qua giáp, làm choáng; thêm ×1,5 sát thương lên boss.',
    unlockLevel: 8, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [20, 18, 16], stamina: [4, 4, 4], mult: [2.5, 3, 3.5], bossMult: 1.5,
    status: { id: 'stun', dur: [0.8, 1, 1.2], power: [1, 1, 1] }, castMs: 500,
  },
  execution: {
    id: 'execution', tree: 'warrior', name: 'Kết liễu', icon: '🪓', tier: 'C', kind: 'active',
    desc: 'Chém một con quái; nếu nó còn dưới 30% máu thì sát thương gấp đôi.',
    unlockLevel: 12, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [14, 12, 10], stamina: [4, 4, 4], mult: [2.2, 2.6, 3], executeBelow: 0.3, executeMult: 2, castMs: 450,
  },
  // ---------------------------------------------------------------- ranger
  piercing_arrow: {
    id: 'piercing_arrow', tree: 'ranger', name: 'Tên xuyên', icon: '➶', tier: 'F', kind: 'active',
    desc: 'Mũi tên bay thẳng xuyên qua nhiều quái, mỗi con sau nhận ít sát thương hơn.',
    unlockLevel: 1, maxRank: 3, needs: 'bow', target: 'direction', range: 10,
    cooldown: [9, 8, 7], stamina: [2, 2, 2], mult: [1.6, 1.9, 2.2], ammo: [1, 1, 1], pierce: [3, 4, 5], pierceFalloff: 0.75,
    castMs: 350,
  },
  evasive_roll: {
    id: 'evasive_roll', tree: 'ranger', name: 'Lộn tránh', icon: '💨', tier: 'E', kind: 'utility',
    desc: 'Lộn nhanh về phía con trỏ; trong lúc lộn mọi đòn quái đều trượt.',
    unlockLevel: 2, maxRank: 3, needs: null, target: 'dash', range: 0, dmgType: 'ranged',
    cooldown: [10, 9, 8], stamina: [3, 3, 3], mult: [], dash: [3, 3.5, 4],
    selfStatus: { id: 'evade', dur: [0.5, 0.6, 0.7], power: [1, 1, 1] }, castMs: 300,
  },
  multi_shot: {
    id: 'multi_shot', tree: 'ranger', name: 'Mưa tên', icon: '🎯', tier: 'D', kind: 'active',
    desc: 'Bắn nhiều mũi tên tỏa hình quạt.',
    unlockLevel: 5, maxRank: 3, needs: 'bow', target: 'direction', range: 8,
    cooldown: [12, 11, 10], stamina: [3, 3, 3], mult: [1, 1.1, 1.2], ammo: [3, 4, 5], arrows: [3, 4, 5], spreadDeg: 40,
    castMs: 350,
  },
  hunters_mark: {
    id: 'hunters_mark', tree: 'ranger', name: 'Dấu thợ săn', icon: '🎯', tier: 'D', kind: 'utility',
    desc: 'Đánh dấu một con quái: cả đội gây thêm sát thương lên nó; Xạ thủ gây thêm nữa.',
    unlockLevel: 7, maxRank: 3, needs: null, target: 'enemy', range: 10, dmgType: 'ranged',
    cooldown: [16, 14, 12], stamina: [2, 2, 2], mult: [],
    status: { id: 'marked', dur: [8, 10, 12], power: [0.15, 0.2, 0.25] }, castMs: 250,
  },
  explosive_arrow: {
    id: 'explosive_arrow', tree: 'ranger', name: 'Tên nổ', icon: '🧨', tier: 'C', kind: 'active',
    desc: 'Mũi tên nổ tung ở chỗ ngắm, gây sát thương vùng và làm bỏng. Tốn 3 mũi tên.',
    unlockLevel: 12, maxRank: 3, needs: 'bow', target: 'point', range: 8,
    cooldown: [16, 14, 12], stamina: [4, 4, 4], mult: [1.8, 2.1, 2.4], ammo: [3, 3, 3], radius: [1.6, 1.9, 2.2],
    status: { id: 'burn', dur: [3, 3, 4], power: [0.2, 0.25, 0.3] }, castMs: 400,
  },
  // ---------------------------------------------------------------- guardian
  shield_bash: {
    id: 'shield_bash', tree: 'guardian', name: 'Húc khiên', icon: '🛡️', tier: 'F', kind: 'active',
    desc: 'Đập mạnh vào một con quái, làm nó choáng.',
    unlockLevel: 1, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [10, 9, 8], stamina: [3, 3, 3], mult: [1.3, 1.5, 1.7],
    status: { id: 'stun', dur: [1, 1.2, 1.5], power: [1, 1, 1] }, castMs: 350,
  },
  taunt: {
    id: 'taunt', tree: 'guardian', name: 'Khiêu khích', icon: '😤', tier: 'E', kind: 'utility',
    desc: 'Mọi quái quanh mình chỉ đánh mình trong vài giây; mình được che chở 20%.',
    unlockLevel: 3, maxRank: 3, needs: null, target: 'around', range: 0, dmgType: 'melee',
    cooldown: [14, 12, 10], stamina: [2, 2, 2], mult: [], radius: [5, 6, 7],
    status: { id: 'taunted', dur: [4, 5, 6], power: [1, 1, 1] },
    selfStatus: { id: 'guard', dur: [4, 5, 6], power: [0.2, 0.2, 0.2] }, castMs: 350,
  },
  protective_aura: {
    id: 'protective_aura', tree: 'guardian', name: 'Hào quang hộ thể', icon: '✨', tier: 'D', kind: 'utility',
    desc: 'Mình và đồng đội đứng gần nhận ít sát thương hơn trong vài giây.',
    unlockLevel: 5, maxRank: 3, needs: null, target: 'aura', range: 0, dmgType: 'melee',
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [], radius: [5, 5.5, 6],
    selfStatus: { id: 'guard', dur: [8, 9, 10], power: [0.2, 0.25, 0.3] }, castMs: 450,
  },
  iron_wall: {
    id: 'iron_wall', tree: 'guardian', name: 'Tường sắt', icon: '🧱', tier: 'C', kind: 'utility',
    desc: 'Giảm mạnh sát thương nhận vào trong vài giây, nhưng đi chậm lại.',
    unlockLevel: 8, maxRank: 3, needs: null, target: 'self', range: 0, dmgType: 'melee',
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [],
    selfStatus: { id: 'iron', dur: [4, 5, 6], power: [0.5, 0.55, 0.6] }, castMs: 350,
  },
  counterattack: {
    id: 'counterattack', tree: 'guardian', name: 'Phản đòn', icon: '🔁', tier: 'C', kind: 'utility',
    desc: 'Trong vài giây, mỗi đòn quái đánh trúng mình bị đánh trả lại.',
    unlockLevel: 10, maxRank: 3, needs: null, target: 'self', range: 0, dmgType: 'melee',
    cooldown: [24, 22, 20], stamina: [3, 3, 3], mult: [],
    selfStatus: { id: 'counter', dur: [5, 6, 7], power: [1, 1.3, 1.6] }, castMs: 350,
  },
  // ---------------------------------------------------------------- druid
  nature_burst: {
    id: 'nature_burst', tree: 'druid', name: 'Bùng nổ tự nhiên', icon: '🌸', tier: 'F', kind: 'active',
    desc: 'Một vụ nổ phép ở chỗ ngắm, gây sát thương mọi quái trong vùng.',
    unlockLevel: 1, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [7, 6, 5], stamina: [3, 3, 3], mult: [1.6, 1.9, 2.2], radius: [1.6, 1.8, 2], castMs: 400,
  },
  poison_thorn: {
    id: 'poison_thorn', tree: 'druid', name: 'Gai độc', icon: '🌵', tier: 'E', kind: 'active',
    desc: 'Bắn gai độc vào một con quái: sát thương và trúng độc theo thời gian.',
    unlockLevel: 3, maxRank: 3, needs: null, target: 'enemy', range: 8,
    cooldown: [6, 5, 4], stamina: [2, 2, 2], mult: [0.8, 1, 1.2],
    status: { id: 'poison', dur: [6, 7, 8], power: [0.35, 0.45, 0.55] }, castMs: 300,
  },
  entangling_roots: {
    id: 'entangling_roots', tree: 'druid', name: 'Rễ trói', icon: '🌱', tier: 'D', kind: 'active',
    desc: 'Rễ cây mọc lên ở chỗ ngắm, trói chân mọi quái trong vùng.',
    unlockLevel: 5, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [16, 14, 12], stamina: [3, 3, 3], mult: [0.5, 0.6, 0.7], radius: [1.8, 2.1, 2.4],
    status: { id: 'root', dur: [2.5, 3, 3.5], power: [1, 1, 1] }, castMs: 450,
  },
  healing_circle: {
    id: 'healing_circle', tree: 'druid', name: 'Vòng hồi phục', icon: '💞', tier: 'C', kind: 'utility',
    desc: 'Vòng tròn hồi máu ở chỗ ngắm: hồi ngay rồi hồi dần cho mọi người trong vòng.',
    unlockLevel: 8, maxRank: 3, needs: null, target: 'point', range: 7, allies: true,
    cooldown: [24, 21, 18], stamina: [4, 4, 4], mult: [], radius: [2.5, 2.8, 3.1], heal: [0.12, 0.15, 0.18],
    selfStatus: { id: 'regen', dur: [5, 5, 6], power: [0.04, 0.05, 0.06] }, castMs: 500,
  },
  spirit_companion: {
    id: 'spirit_companion', tree: 'druid', name: 'Linh thú', icon: '🦉', tier: 'C', kind: 'active',
    desc: 'Gọi một linh thú bay quanh mình, cứ mỗi giây tấn công con quái gần nhất trong 5 ô.',
    unlockLevel: 12, maxRank: 3, needs: null, target: 'self', range: 5,
    cooldown: [40, 36, 32], stamina: [4, 4, 4], mult: [0.7, 0.85, 1],
    selfStatus: { id: 'spirit', dur: [12, 14, 16], power: [1, 1, 1] }, castMs: 450,
  },
  // ---------------------------------------------------------------- ultimates (tier A, 2026-12-18; one per bar)
  earthshatter: {
    id: 'earthshatter', tree: 'warrior', name: 'Địa chấn', icon: '🌋', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: dậm đất làm nứt cả vùng quanh mình, gây sát thương rất lớn và làm choáng mọi quái.',
    unlockLevel: 15, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3, 3.4, 3.8], radius: [3, 3.3, 3.6],
    status: { id: 'stun', dur: [1.2, 1.4, 1.6], power: [1, 1, 1] }, castMs: 650,
  },
  arrow_storm: {
    id: 'arrow_storm', tree: 'ranger', name: 'Bão tên', icon: '🌧️', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: trút một cơn mưa tên xuống chỗ ngắm, gây sát thương lớn và làm chậm. Tốn 6 mũi tên.',
    unlockLevel: 15, maxRank: 3, needs: 'bow', target: 'point', range: 9,
    cooldown: [60, 55, 50], stamina: [7, 7, 7], mult: [2.6, 3, 3.4], ammo: [6, 6, 6], radius: [2.6, 2.9, 3.2],
    status: { id: 'slow', dur: [3, 3, 4], power: [0.4, 0.45, 0.5] }, castMs: 600,
  },
  bastion: {
    id: 'bastion', tree: 'guardian', name: 'Thành lũy', icon: '🏰', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: dựng thành lũy vô hình, mình và đồng đội quanh mình nhận ít hơn rất nhiều sát thương.',
    unlockLevel: 15, maxRank: 3, needs: null, target: 'aura', range: 0, dmgType: 'melee',
    cooldown: [75, 70, 65], stamina: [6, 6, 6], mult: [], radius: [6, 6.5, 7],
    selfStatus: { id: 'guard', dur: [6, 7, 8], power: [0.4, 0.45, 0.5] }, castMs: 600,
  },
  wrath_of_nature: {
    id: 'wrath_of_nature', tree: 'druid', name: 'Thịnh nộ thiên nhiên', icon: '🌪️', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: cơn lốc gai và rễ ở chỗ ngắm, gây sát thương phép rất lớn và trói chân mọi quái trong vùng.',
    unlockLevel: 15, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [2.8, 3.2, 3.6], radius: [3, 3.3, 3.6],
    status: { id: 'root', dur: [2, 2.5, 3], power: [1, 1, 1] }, castMs: 650,
  },
};

/** Spirit companion: seconds between its attacks, and its range. */
export const SPIRIT_HIT_SEC = 1;
export const SPIRIT_RANGE = 5;

/** The damage type of a skill (power.ts typeMult). */
export function skillDamageType(d: SkillDef): 'melee' | 'ranged' | 'magic' {
  if (d.dmgType) return d.dmgType;
  return d.needs === 'melee' ? 'melee' : d.needs === 'bow' ? 'ranged' : 'magic';
}

/** Whether a character whose ACTIVE class is `cls` may use (cast / put on the bar) skill `id` (common: everyone). */
export function skillAllowed(id: SkillId, cls: ClassId | null): boolean {
  const d = SKILLS[id];
  if (!d || d.enabled === false) return false;
  return d.tree === 'common' || d.tree === cls;
}

/** Whether skill `id` belongs to a common tree or to one of the UNLOCKED classes (it may be owned / learned). */
export function skillOwnable(id: SkillId, classes: readonly ClassId[]): boolean {
  const d = SKILLS[id];
  if (!d || d.enabled === false) return false;
  return d.tree === 'common' || classes.includes(d.tree as ClassId);
}

/** Skills shown for a class, common ones last (hidden skills only when owned). */
export function skillsFor(cls: ClassId | null, owned: SkillRanks = {}): SkillId[] {
  const show = (id: SkillId) => SKILLS[id].enabled !== false && (!SKILLS[id].hidden || (owned[id] ?? 0) > 0);
  return SKILL_IDS.filter((id) => SKILLS[id].tree === cls && show(id)).concat(SKILL_IDS.filter((id) => SKILLS[id].tree === 'common' && show(id)));
}

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

export function isSkillId(v: unknown): v is SkillId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(SKILLS, v);
}

/** Highest skill level (upgrades with fragments, scrolls.ts SKILL_UPGRADE). */
export const SKILL_MAX_LEVEL = 5;
/** Ultimates allowed on the skill bar at once. */
export const ULTIMATES_PER_BAR = 1;

/**
 * Why skill `id` cannot be learned from its scroll now, or null if it can: unknown / disabled, not of a common tree
 * or an unlocked class, level too low, already owned (a duplicate scroll converts to fragments instead).
 */
export function skillLearnBlock(id: SkillId, level: number, classes: readonly ClassId[], owned: SkillRanks): 'disabled' | 'class' | 'level' | 'owned' | null {
  const d = SKILLS[id];
  if (!d || d.enabled === false) return 'disabled';
  if (!skillOwnable(id, classes)) return 'class';
  if (level < d.unlockLevel) return 'level';
  if ((owned[id] ?? 0) > 0) return 'owned';
  return null;
}

/** Value of a per-rank table at skill level `rank` (1-based, clamped to the table: levels 4–5 use the last row). */
export function atRank(table: number[] | undefined, rank: number): number {
  if (!table || !table.length) return 0;
  return table[Math.max(0, Math.min(table.length - 1, rank - 1))];
}

/** Extra damage / heal multiplier of levels above the table (maxRank): +12 % per level (level 5: × 1.24). */
export function skillLevelMult(d: SkillDef, level: number): number {
  return 1 + 0.12 * Math.max(0, level - d.maxRank);
}

/** Cooldown multiplier of levels above the table: −8 % per level (level 5: × 0.84). */
export function skillLevelCd(d: SkillDef, level: number): number {
  return Math.max(0.5, 1 - 0.08 * Math.max(0, level - d.maxRank));
}

/** Cleans a saved / received learned-levels object: known enabled ids ownable with `classes`, levels 1..SKILL_MAX_LEVEL. */
export function sanitizeSkillRanks(v: unknown, classes: readonly ClassId[]): SkillRanks {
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
 * Cleans a saved / received skill bar: SKILL_BAR_SIZE entries of an owned skill usable by the active class `cls`
 * or null, no duplicates, at most ULTIMATES_PER_BAR ultimates (later ones dropped).
 */
export function sanitizeSkillBar(v: unknown, ranks: SkillRanks, cls: ClassId | null): (SkillId | null)[] {
  const out: (SkillId | null)[] = Array(SKILL_BAR_SIZE).fill(null);
  if (!Array.isArray(v)) return out;
  const seen = new Set<SkillId>();
  let ult = 0;
  for (let i = 0; i < SKILL_BAR_SIZE; i++) {
    const id = v[i];
    if (!isSkillId(id) || (ranks[id] ?? 0) <= 0 || seen.has(id) || !skillAllowed(id, cls)) continue;
    if (SKILLS[id].kind === 'ultimate') {
      if (ult >= ULTIMATES_PER_BAR) continue;
      ult++;
    }
    out[i] = id;
    seen.add(id);
  }
  return out;
}
