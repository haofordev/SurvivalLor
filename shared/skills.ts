import type { ClassId, StatusId } from './types';
import type { Tier } from './tiers';
import { ultimatesPerBar } from './milestones';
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
  | 'wrath_of_nature'
  // round B classes (2026-12-18)
  | 'snare_trap'
  | 'poison_arrow'
  | 'beast_call'
  | 'volley'
  | 'apex_predator'
  | 'cleave_chop'
  | 'deep_dig'
  | 'rock_toss'
  | 'quake_stomp'
  | 'landslide'
  | 'firebomb'
  | 'auto_turret'
  | 'shock_trap'
  | 'reinforced_plating'
  | 'artillery'
  | 'mend'
  | 'purify'
  | 'toxic_cloud'
  | 'life_link'
  | 'sanctuary'
  | 'backstab'
  | 'shadow_step'
  | 'throwing_knives'
  | 'envenom'
  | 'death_dance'
  | 'fireball'
  | 'frost_nova'
  | 'lightning_bolt'
  | 'elemental_ward'
  | 'meteor'
  | 'spirit_wolf'
  | 'soul_bolt'
  | 'spirit_shield'
  | 'soul_harvest'
  | 'legion'
  | 'leaf_blade'
  | 'forest_embrace'
  | 'thorn_whirl'
  | 'ancient_root'
  | 'verdant_judgment'
  | 'moon_slash'
  | 'night_vigil'
  | 'shadow_hunt'
  | 'warding_lantern'
  | 'eternal_night'
  | 'traveler_strike'
  | 'wind_walk'
  | 'star_shower'
  | 'timeless'
  | 'worlds_end'
  // awakening round (2026-12-18): mage, berserker, necromancer
  | 'arcane_bolt'
  | 'mana_burst'
  | 'arcane_orb'
  | 'mana_shield'
  | 'arcane_storm'
  | 'reckless_swing'
  | 'blood_frenzy'
  | 'leap_slam'
  | 'war_cry'
  | 'rampage'
  | 'bone_spear'
  | 'raise_dead'
  | 'life_drain'
  | 'corpse_blast'
  | 'army_of_dead';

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
  /** Hidden (stage 3 / legendary classes): not shown in lists / not rolled by drops unless its class is in the player's line. */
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
  /** Removes poison, bleed, burn, sick, infected from the players it affects (self / aura / point with allies). Round B. */
  cleanse?: boolean;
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
    unlockLevel: 20, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [10, 9, 8], stamina: [3, 3, 3], mult: [1.3, 1.5, 1.7],
    status: { id: 'stun', dur: [1, 1.2, 1.5], power: [1, 1, 1] }, castMs: 350,
  },
  taunt: {
    id: 'taunt', tree: 'guardian', name: 'Khiêu khích', icon: '😤', tier: 'E', kind: 'utility',
    desc: 'Mọi quái quanh mình chỉ đánh mình trong vài giây; mình được che chở 20%.',
    unlockLevel: 22, maxRank: 3, needs: null, target: 'around', range: 0, dmgType: 'melee',
    cooldown: [14, 12, 10], stamina: [2, 2, 2], mult: [], radius: [5, 6, 7],
    status: { id: 'taunted', dur: [4, 5, 6], power: [1, 1, 1] },
    selfStatus: { id: 'guard', dur: [4, 5, 6], power: [0.2, 0.2, 0.2] }, castMs: 350,
  },
  protective_aura: {
    id: 'protective_aura', tree: 'guardian', name: 'Hào quang hộ thể', icon: '✨', tier: 'D', kind: 'utility',
    desc: 'Mình và đồng đội đứng gần nhận ít sát thương hơn trong vài giây.',
    unlockLevel: 26, maxRank: 3, needs: null, target: 'aura', range: 0, dmgType: 'melee',
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [], radius: [5, 5.5, 6],
    selfStatus: { id: 'guard', dur: [8, 9, 10], power: [0.2, 0.25, 0.3] }, castMs: 450,
  },
  iron_wall: {
    id: 'iron_wall', tree: 'guardian', name: 'Tường sắt', icon: '🧱', tier: 'C', kind: 'utility',
    desc: 'Giảm mạnh sát thương nhận vào trong vài giây, nhưng đi chậm lại.',
    unlockLevel: 30, maxRank: 3, needs: null, target: 'self', range: 0, dmgType: 'melee',
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [],
    selfStatus: { id: 'iron', dur: [4, 5, 6], power: [0.5, 0.55, 0.6] }, castMs: 350,
  },
  counterattack: {
    id: 'counterattack', tree: 'guardian', name: 'Phản đòn', icon: '🔁', tier: 'C', kind: 'utility',
    desc: 'Trong vài giây, mỗi đòn quái đánh trúng mình bị đánh trả lại.',
    unlockLevel: 35, maxRank: 3, needs: null, target: 'self', range: 0, dmgType: 'melee',
    cooldown: [24, 22, 20], stamina: [3, 3, 3], mult: [],
    selfStatus: { id: 'counter', dur: [5, 6, 7], power: [1, 1.3, 1.6] }, castMs: 350,
  },
  // ---------------------------------------------------------------- druid
  nature_burst: {
    id: 'nature_burst', tree: 'druid', name: 'Bùng nổ tự nhiên', icon: '🌸', tier: 'F', kind: 'active',
    desc: 'Một vụ nổ phép ở chỗ ngắm, gây sát thương mọi quái trong vùng.',
    unlockLevel: 20, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [7, 6, 5], stamina: [3, 3, 3], mult: [1.6, 1.9, 2.2], radius: [1.6, 1.8, 2], castMs: 400,
  },
  poison_thorn: {
    id: 'poison_thorn', tree: 'druid', name: 'Gai độc', icon: '🌵', tier: 'E', kind: 'active',
    desc: 'Bắn gai độc vào một con quái: sát thương và trúng độc theo thời gian.',
    unlockLevel: 22, maxRank: 3, needs: null, target: 'enemy', range: 8,
    cooldown: [6, 5, 4], stamina: [2, 2, 2], mult: [0.8, 1, 1.2],
    status: { id: 'poison', dur: [6, 7, 8], power: [0.35, 0.45, 0.55] }, castMs: 300,
  },
  entangling_roots: {
    id: 'entangling_roots', tree: 'druid', name: 'Rễ trói', icon: '🌱', tier: 'D', kind: 'active',
    desc: 'Rễ cây mọc lên ở chỗ ngắm, trói chân mọi quái trong vùng.',
    unlockLevel: 26, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [16, 14, 12], stamina: [3, 3, 3], mult: [0.5, 0.6, 0.7], radius: [1.8, 2.1, 2.4],
    status: { id: 'root', dur: [2.5, 3, 3.5], power: [1, 1, 1] }, castMs: 450,
  },
  healing_circle: {
    id: 'healing_circle', tree: 'druid', name: 'Vòng hồi phục', icon: '💞', tier: 'C', kind: 'utility',
    desc: 'Vòng tròn hồi máu ở chỗ ngắm: hồi ngay rồi hồi dần cho mọi người trong vòng.',
    unlockLevel: 30, maxRank: 3, needs: null, target: 'point', range: 7, allies: true,
    cooldown: [24, 21, 18], stamina: [4, 4, 4], mult: [], radius: [2.5, 2.8, 3.1], heal: [0.12, 0.15, 0.18],
    selfStatus: { id: 'regen', dur: [5, 5, 6], power: [0.04, 0.05, 0.06] }, castMs: 500,
  },
  spirit_companion: {
    id: 'spirit_companion', tree: 'druid', name: 'Linh thú', icon: '🦉', tier: 'C', kind: 'active',
    desc: 'Gọi một linh thú bay quanh mình, cứ mỗi giây tấn công con quái gần nhất trong 5 ô.',
    unlockLevel: 35, maxRank: 3, needs: null, target: 'self', range: 5,
    cooldown: [40, 36, 32], stamina: [4, 4, 4], mult: [0.7, 0.85, 1],
    selfStatus: { id: 'spirit', dur: [12, 14, 16], power: [1, 1, 1] }, castMs: 450,
  },
  // ---------------------------------------------------------------- ultimates (tier A, 2026-12-18; one per bar)
  earthshatter: {
    id: 'earthshatter', tree: 'warrior', name: 'Địa chấn', icon: '🌋', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: dậm đất làm nứt cả vùng quanh mình, gây sát thương rất lớn và làm choáng mọi quái.',
    unlockLevel: 25, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3, 3.4, 3.8], radius: [3, 3.3, 3.6],
    status: { id: 'stun', dur: [1.2, 1.4, 1.6], power: [1, 1, 1] }, castMs: 650,
  },
  arrow_storm: {
    id: 'arrow_storm', tree: 'ranger', name: 'Bão tên', icon: '🌧️', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: trút một cơn mưa tên xuống chỗ ngắm, gây sát thương lớn và làm chậm. Tốn 6 mũi tên.',
    unlockLevel: 25, maxRank: 3, needs: 'bow', target: 'point', range: 9,
    cooldown: [60, 55, 50], stamina: [7, 7, 7], mult: [2.6, 3, 3.4], ammo: [6, 6, 6], radius: [2.6, 2.9, 3.2],
    status: { id: 'slow', dur: [3, 3, 4], power: [0.4, 0.45, 0.5] }, castMs: 600,
  },
  bastion: {
    id: 'bastion', tree: 'guardian', name: 'Thành lũy', icon: '🏰', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: dựng thành lũy vô hình, mình và đồng đội quanh mình nhận ít hơn rất nhiều sát thương.',
    unlockLevel: 40, maxRank: 3, needs: null, target: 'aura', range: 0, dmgType: 'melee',
    cooldown: [75, 70, 65], stamina: [6, 6, 6], mult: [], radius: [6, 6.5, 7],
    selfStatus: { id: 'guard', dur: [6, 7, 8], power: [0.4, 0.45, 0.5] }, castMs: 600,
  },
  wrath_of_nature: {
    id: 'wrath_of_nature', tree: 'druid', name: 'Thịnh nộ thiên nhiên', icon: '🌪️', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: cơn lốc gai và rễ ở chỗ ngắm, gây sát thương phép rất lớn và trói chân mọi quái trong vùng.',
    unlockLevel: 40, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [2.8, 3.2, 3.6], radius: [3, 3.3, 3.6],
    status: { id: 'root', dur: [2, 2.5, 3], power: [1, 1, 1] }, castMs: 650,
  },
  // ---------------------------------------------------------------- hunter (round B, 2026-12-18)
  snare_trap: {
    id: 'snare_trap', tree: 'hunter', name: 'Bẫy thú', icon: '🕸️', tier: 'E', kind: 'utility',
    desc: 'Đặt bẫy ở chỗ ngắm: quái trong vùng bị trói chân và trầy xước.',
    unlockLevel: 20, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [14, 13, 12], stamina: [3, 3, 3], mult: [0.4, 0.5, 0.6],
    radius: [1.4, 1.6, 1.8], dmgType: 'ranged', status: { id: 'root', dur: [2, 2.5, 3], power: [1, 1, 1] }, castMs: 400,
  },
  poison_arrow: {
    id: 'poison_arrow', tree: 'hunter', name: 'Tên tẩm độc', icon: '🏹', tier: 'E', kind: 'active',
    desc: 'Bắn một mũi tên tẩm độc vào một con quái.',
    unlockLevel: 24, maxRank: 3, needs: 'bow', target: 'enemy', range: 9,
    cooldown: [8, 7, 6], stamina: [2, 2, 2], mult: [1.2, 1.4, 1.6],
    ammo: [1, 1, 1], status: { id: 'poison', dur: [5, 6, 7], power: [0.3, 0.4, 0.5] }, castMs: 400,
  },
  beast_call: {
    id: 'beast_call', tree: 'hunter', name: 'Gọi chó săn', icon: '🐕', tier: 'D', kind: 'active',
    desc: 'Gọi một con chó săn chạy theo mình, cứ mỗi giây cắn con quái gần nhất trong 5 ô.',
    unlockLevel: 28, maxRank: 3, needs: null, target: 'self', range: 5,
    cooldown: [40, 36, 32], stamina: [4, 4, 4], mult: [0.6, 0.75, 0.9],
    dmgType: 'ranged', selfStatus: { id: 'spirit', dur: [12, 14, 16], power: [0.8, 1, 1.2] }, castMs: 400,
  },
  volley: {
    id: 'volley', tree: 'hunter', name: 'Loạt tên', icon: '🎯', tier: 'D', kind: 'active',
    desc: 'Bắn một loạt tên tỏa rộng.',
    unlockLevel: 34, maxRank: 3, needs: 'bow', target: 'direction', range: 8,
    cooldown: [14, 13, 12], stamina: [4, 4, 4], mult: [0.9, 1, 1.1],
    ammo: [4, 5, 6], arrows: [4, 5, 6], spreadDeg: 50, castMs: 400,
  },
  apex_predator: {
    id: 'apex_predator', tree: 'hunter', name: 'Kẻ săn mồi đỉnh cao', icon: '🐺', tier: 'B', kind: 'ultimate',
    desc: 'Tuyệt kỹ: phát bắn chí mạng vào một con quái, đánh dấu nó cho cả đội. Tốn 3 mũi tên.',
    unlockLevel: 40, maxRank: 3, needs: 'bow', target: 'enemy', range: 10,
    cooldown: [55, 50, 45], stamina: [6, 6, 6], mult: [4, 4.6, 5.2],
    ammo: [3, 3, 3], bossMult: 1.3, status: { id: 'marked', dur: [10, 10, 12], power: [0.25, 0.3, 0.35] }, castMs: 650,
  },
  // ---------------------------------------------------------------- gatherer (round B, 2026-12-18)
  cleave_chop: {
    id: 'cleave_chop', tree: 'gatherer', name: 'Bổ củi', icon: '🪓', tier: 'E', kind: 'active',
    desc: 'Bổ mạnh vào một con quái như bổ củi, gây chảy máu.',
    unlockLevel: 20, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [7, 6, 5], stamina: [3, 3, 3], mult: [1.8, 2.1, 2.4],
    status: { id: 'bleed', dur: [3, 3, 4], power: [0.15, 0.2, 0.25] }, castMs: 400,
  },
  deep_dig: {
    id: 'deep_dig', tree: 'gatherer', name: 'Đào sâu', icon: '⛏️', tier: 'E', kind: 'utility',
    desc: 'Trong một lúc, sức chặt cây, đập đá, hái lượm tăng mạnh.',
    unlockLevel: 24, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [60, 55, 50], stamina: [3, 3, 3], mult: [],
    dmgType: 'melee', selfStatus: { id: 'gather_boost', dur: [20, 25, 30], power: [0.5, 0.75, 1] }, castMs: 400,
  },
  rock_toss: {
    id: 'rock_toss', tree: 'gatherer', name: 'Ném đá', icon: '🥌', tier: 'D', kind: 'active',
    desc: 'Ném một tảng đá thẳng về phía trước, làm chậm con quái trúng đòn.',
    unlockLevel: 28, maxRank: 3, needs: null, target: 'direction', range: 8,
    cooldown: [9, 8, 7], stamina: [3, 3, 3], mult: [1.4, 1.6, 1.8],
    dmgType: 'melee', pierce: [1, 1, 1], status: { id: 'slow', dur: [2, 2, 3], power: [0.3, 0.35, 0.4] }, castMs: 400,
  },
  quake_stomp: {
    id: 'quake_stomp', tree: 'gatherer', name: 'Dậm đất', icon: '🦶', tier: 'D', kind: 'active',
    desc: 'Dậm mạnh xuống đất, làm choáng quái xung quanh.',
    unlockLevel: 34, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [14, 13, 12], stamina: [5, 5, 5], mult: [1.1, 1.3, 1.5],
    radius: [2, 2.2, 2.4], status: { id: 'stun', dur: [0.6, 0.8, 1], power: [1, 1, 1] }, castMs: 400,
  },
  landslide: {
    id: 'landslide', tree: 'gatherer', name: 'Lở núi', icon: '🏔️', tier: 'B', kind: 'ultimate',
    desc: 'Tuyệt kỹ: gọi đá lở xuống chỗ ngắm, gây sát thương lớn và làm choáng.',
    unlockLevel: 40, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [2.8, 3.2, 3.6],
    dmgType: 'melee', radius: [2.6, 2.9, 3.2], status: { id: 'stun', dur: [1, 1.2, 1.4], power: [1, 1, 1] }, castMs: 650,
  },
  // ---------------------------------------------------------------- engineer (round B, 2026-12-18)
  firebomb: {
    id: 'firebomb', tree: 'engineer', name: 'Bom lửa', icon: '💣', tier: 'D', kind: 'active',
    desc: 'Ném bom lửa vào chỗ ngắm, làm bỏng quái trong vùng.',
    unlockLevel: 20, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [9, 8, 7], stamina: [3, 3, 3], mult: [1.4, 1.6, 1.8],
    dmgType: 'ranged', radius: [1.6, 1.8, 2], status: { id: 'burn', dur: [3, 4, 4], power: [0.2, 0.25, 0.3] }, castMs: 400,
  },
  auto_turret: {
    id: 'auto_turret', tree: 'engineer', name: 'Máy bắn tự động', icon: '🗼', tier: 'D', kind: 'active',
    desc: 'Một máy bắn nhỏ bay theo mình, cứ mỗi giây bắn con quái gần nhất trong 6 ô.',
    unlockLevel: 24, maxRank: 3, needs: null, target: 'self', range: 6,
    cooldown: [40, 36, 32], stamina: [4, 4, 4], mult: [0.8, 1, 1.2],
    dmgType: 'ranged', selfStatus: { id: 'spirit', dur: [15, 18, 20], power: [1, 1, 1] }, castMs: 400,
  },
  shock_trap: {
    id: 'shock_trap', tree: 'engineer', name: 'Bẫy điện', icon: '⚡', tier: 'C', kind: 'active',
    desc: 'Bẫy điện ở chỗ ngắm làm choáng quái trong vùng.',
    unlockLevel: 28, maxRank: 3, needs: null, target: 'point', range: 6,
    cooldown: [16, 14, 12], stamina: [3, 3, 3], mult: [0.6, 0.7, 0.8],
    dmgType: 'ranged', radius: [1.4, 1.6, 1.8], status: { id: 'stun', dur: [1, 1.2, 1.4], power: [1, 1, 1] }, castMs: 400,
  },
  reinforced_plating: {
    id: 'reinforced_plating', tree: 'engineer', name: 'Giáp gia cố', icon: '🔩', tier: 'C', kind: 'utility',
    desc: 'Bọc thép lên người: giảm mạnh sát thương nhận vào nhưng đi chậm lại.',
    unlockLevel: 34, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [28, 25, 22], stamina: [3, 3, 3], mult: [],
    dmgType: 'melee', selfStatus: { id: 'iron', dur: [5, 6, 7], power: [0.35, 0.4, 0.45] }, castMs: 400,
  },
  artillery: {
    id: 'artillery', tree: 'engineer', name: 'Pháo kích', icon: '💥', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: gọi pháo kích xuống chỗ ngắm, sát thương rất lớn và làm bỏng.',
    unlockLevel: 40, maxRank: 3, needs: null, target: 'point', range: 10,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3, 3.4, 3.8],
    dmgType: 'ranged', radius: [3, 3.3, 3.6], status: { id: 'burn', dur: [4, 4, 5], power: [0.25, 0.3, 0.35] }, castMs: 650,
  },
  // ---------------------------------------------------------------- healer (round B, 2026-12-18)
  mend: {
    id: 'mend', tree: 'healer', name: 'Chữa thương', icon: '💗', tier: 'F', kind: 'utility',
    desc: 'Hồi máu cho mọi người trong vùng ở chỗ ngắm.',
    unlockLevel: 1, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [10, 9, 8], stamina: [3, 3, 3], mult: [],
    allies: true, radius: [2, 2.3, 2.6], heal: [0.15, 0.18, 0.21], castMs: 400,
  },
  purify: {
    id: 'purify', tree: 'healer', name: 'Thanh tẩy', icon: '✨', tier: 'E', kind: 'utility',
    desc: 'Mình và đồng đội quanh mình hết độc, chảy máu, bỏng, đau bụng, nhiễm trùng, rồi hồi máu dần.',
    unlockLevel: 3, maxRank: 3, needs: null, target: 'aura', range: 0,
    cooldown: [20, 18, 16], stamina: [3, 3, 3], mult: [],
    dmgType: 'magic', radius: [5, 5.5, 6], cleanse: true, selfStatus: { id: 'regen', dur: [4, 5, 6], power: [0.03, 0.04, 0.05] }, castMs: 400,
  },
  toxic_cloud: {
    id: 'toxic_cloud', tree: 'healer', name: 'Khí độc', icon: '☁️', tier: 'D', kind: 'active',
    desc: 'Đám khí độc ở chỗ ngắm làm quái trúng độc nặng.',
    unlockLevel: 6, maxRank: 3, needs: null, target: 'point', range: 7,
    cooldown: [12, 11, 10], stamina: [3, 3, 3], mult: [0.5, 0.6, 0.7],
    radius: [1.8, 2, 2.2], status: { id: 'poison', dur: [6, 7, 8], power: [0.4, 0.5, 0.6] }, castMs: 400,
  },
  life_link: {
    id: 'life_link', tree: 'healer', name: 'Vòng sinh mệnh', icon: '💞', tier: 'C', kind: 'utility',
    desc: 'Mình và đồng đội quanh mình được che chở trong vài giây.',
    unlockLevel: 9, maxRank: 3, needs: null, target: 'aura', range: 0,
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [],
    dmgType: 'magic', radius: [5, 5.5, 6], selfStatus: { id: 'guard', dur: [6, 7, 8], power: [0.15, 0.2, 0.25] }, castMs: 400,
  },
  sanctuary: {
    id: 'sanctuary', tree: 'healer', name: 'Thánh địa', icon: '🌟', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: vùng thánh ở chỗ ngắm hồi rất nhiều máu, giải mọi độc và bệnh, rồi hồi máu dần.',
    unlockLevel: 25, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [75, 70, 65], stamina: [6, 6, 6], mult: [],
    allies: true, cleanse: true, radius: [3.5, 3.8, 4.1], heal: [0.35, 0.42, 0.5], selfStatus: { id: 'regen', dur: [8, 9, 10], power: [0.05, 0.06, 0.07] }, castMs: 650,
  },
  // ---------------------------------------------------------------- assassin (round B, 2026-12-18)
  backstab: {
    id: 'backstab', tree: 'assassin', name: 'Đâm lén', icon: '🗡️', tier: 'C', kind: 'active',
    desc: 'Đâm hiểm vào một con quái, gây chảy máu nặng.',
    unlockLevel: 20, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [8, 7, 6], stamina: [3, 3, 3], mult: [2.4, 2.8, 3.2],
    status: { id: 'bleed', dur: [4, 5, 5], power: [0.2, 0.25, 0.3] }, castMs: 400,
  },
  shadow_step: {
    id: 'shadow_step', tree: 'assassin', name: 'Bước bóng', icon: '👤', tier: 'C', kind: 'utility',
    desc: 'Lướt qua bóng tối về phía con trỏ; trong lúc lướt mọi đòn quái đều trượt.',
    unlockLevel: 24, maxRank: 3, needs: null, target: 'dash', range: 0,
    cooldown: [9, 8, 7], stamina: [3, 3, 3], mult: [],
    dmgType: 'melee', dash: [4, 4.5, 5], selfStatus: { id: 'evade', dur: [0.8, 0.9, 1], power: [1, 1, 1] }, castMs: 400,
  },
  throwing_knives: {
    id: 'throwing_knives', tree: 'assassin', name: 'Phi dao', icon: '🔪', tier: 'B', kind: 'active',
    desc: 'Phóng một loạt dao tỏa hình quạt.',
    unlockLevel: 28, maxRank: 3, needs: null, target: 'direction', range: 7,
    cooldown: [10, 9, 8], stamina: [3, 3, 3], mult: [0.9, 1, 1.1],
    dmgType: 'melee', arrows: [3, 3, 4], spreadDeg: 30, castMs: 400,
  },
  envenom: {
    id: 'envenom', tree: 'assassin', name: 'Tẩm độc', icon: '🧪', tier: 'B', kind: 'utility',
    desc: 'Tẩm độc lưỡi dao: mỗi đòn cận chiến làm quái trúng độc.',
    unlockLevel: 34, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [],
    dmgType: 'melee', selfStatus: { id: 'venom_blade', dur: [10, 12, 14], power: [0.3, 0.4, 0.5] }, castMs: 400,
  },
  death_dance: {
    id: 'death_dance', tree: 'assassin', name: 'Vũ điệu tử thần', icon: '💀', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: lướt chém mọi quái quanh mình, gây sát thương rất lớn và chảy máu.',
    unlockLevel: 40, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [55, 50, 45], stamina: [7, 7, 7], mult: [3.2, 3.6, 4],
    radius: [2.6, 2.9, 3.2], status: { id: 'bleed', dur: [5, 5, 6], power: [0.3, 0.35, 0.4] }, castMs: 650,
  },
  // ---------------------------------------------------------------- elementalist (round B, 2026-12-18)
  fireball: {
    id: 'fireball', tree: 'elementalist', name: 'Cầu lửa', icon: '🔥', tier: 'C', kind: 'active',
    desc: 'Quả cầu lửa nổ ở chỗ ngắm, làm bỏng quái trong vùng.',
    unlockLevel: 20, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [6, 5, 5], stamina: [3, 3, 3], mult: [1.8, 2.1, 2.4],
    radius: [1.4, 1.6, 1.8], status: { id: 'burn', dur: [3, 3, 4], power: [0.25, 0.3, 0.35] }, castMs: 400,
  },
  frost_nova: {
    id: 'frost_nova', tree: 'elementalist', name: 'Băng giá', icon: '❄️', tier: 'C', kind: 'active',
    desc: 'Luồng băng tỏa ra quanh mình, làm chậm mọi quái.',
    unlockLevel: 24, maxRank: 3, needs: null, target: 'around', range: 0,
    cooldown: [14, 13, 12], stamina: [4, 4, 4], mult: [0.9, 1.1, 1.3],
    dmgType: 'magic', radius: [2.4, 2.7, 3], status: { id: 'slow', dur: [3, 3.5, 4], power: [0.45, 0.5, 0.55] }, castMs: 400,
  },
  lightning_bolt: {
    id: 'lightning_bolt', tree: 'elementalist', name: 'Sét đánh', icon: '⚡', tier: 'B', kind: 'active',
    desc: 'Tia sét đánh thẳng vào một con quái, làm nó choáng.',
    unlockLevel: 28, maxRank: 3, needs: null, target: 'enemy', range: 9,
    cooldown: [10, 9, 8], stamina: [3, 3, 3], mult: [2.2, 2.6, 3],
    status: { id: 'stun', dur: [0.6, 0.8, 1], power: [1, 1, 1] }, castMs: 400,
  },
  elemental_ward: {
    id: 'elemental_ward', tree: 'elementalist', name: 'Lá chắn nguyên tố', icon: '🔰', tier: 'B', kind: 'utility',
    desc: 'Lá chắn nguyên tố giảm sát thương nhận vào trong vài giây.',
    unlockLevel: 34, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [],
    dmgType: 'magic', selfStatus: { id: 'guard', dur: [8, 9, 10], power: [0.25, 0.3, 0.35] }, castMs: 400,
  },
  meteor: {
    id: 'meteor', tree: 'elementalist', name: 'Mưa thiên thạch', icon: '☄️', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: thiên thạch rơi xuống chỗ ngắm, sát thương phép cực lớn và làm bỏng.',
    unlockLevel: 40, maxRank: 3, needs: null, target: 'point', range: 10,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3.4, 3.9, 4.4],
    radius: [3, 3.4, 3.8], status: { id: 'burn', dur: [4, 5, 5], power: [0.3, 0.35, 0.4] }, castMs: 650,
  },
  // ---------------------------------------------------------------- summoner (round B, 2026-12-18)
  spirit_wolf: {
    id: 'spirit_wolf', tree: 'summoner', name: 'Sói linh hồn', icon: '🐺', tier: 'E', kind: 'active',
    desc: 'Gọi một con sói linh hồn chạy theo mình, cứ mỗi giây cắn con quái gần nhất trong 6 ô.',
    unlockLevel: 1, maxRank: 3, needs: null, target: 'self', range: 6,
    cooldown: [35, 32, 29], stamina: [4, 4, 4], mult: [1, 1.15, 1.3],
    selfStatus: { id: 'spirit', dur: [16, 18, 20], power: [1, 1, 1] }, castMs: 400,
  },
  soul_bolt: {
    id: 'soul_bolt', tree: 'summoner', name: 'Hồn tiễn', icon: '👻', tier: 'F', kind: 'active',
    desc: 'Bắn một tia hồn vào một con quái, làm nó chậm lại.',
    unlockLevel: 1, maxRank: 3, needs: null, target: 'enemy', range: 9,
    cooldown: [6, 5, 5], stamina: [2, 2, 2], mult: [1.6, 1.9, 2.2],
    status: { id: 'slow', dur: [2, 2, 3], power: [0.3, 0.35, 0.4] }, castMs: 400,
  },
  spirit_shield: {
    id: 'spirit_shield', tree: 'summoner', name: 'Khiên linh hồn', icon: '🛡️', tier: 'D', kind: 'utility',
    desc: 'Linh hồn che chở mình và đồng đội quanh mình.',
    unlockLevel: 5, maxRank: 3, needs: null, target: 'aura', range: 0,
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [],
    dmgType: 'magic', radius: [5, 5.5, 6], selfStatus: { id: 'guard', dur: [6, 7, 8], power: [0.25, 0.3, 0.35] }, castMs: 400,
  },
  soul_harvest: {
    id: 'soul_harvest', tree: 'summoner', name: 'Gặt hồn', icon: '💀', tier: 'C', kind: 'active',
    desc: 'Rút hồn mọi quái quanh mình, rồi hồi máu dần.',
    unlockLevel: 8, maxRank: 3, needs: null, target: 'around', range: 0,
    cooldown: [18, 16, 14], stamina: [4, 4, 4], mult: [1.6, 1.9, 2.2],
    dmgType: 'magic', radius: [3, 3.3, 3.6], selfStatus: { id: 'regen', dur: [5, 6, 7], power: [0.03, 0.04, 0.05] }, castMs: 400,
  },
  legion: {
    id: 'legion', tree: 'summoner', name: 'Đạo quân linh hồn', icon: '👥', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: đạo quân linh hồn tràn qua chỗ ngắm, sát thương phép rất lớn và trói chân quái.',
    unlockLevel: 25, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3.2, 3.6, 4],
    radius: [3, 3.3, 3.6], status: { id: 'root', dur: [2, 2.5, 3], power: [1, 1, 1] }, castMs: 650,
  },
  // ---------------------------------------------------------------- forest_saint (round B, 2026-12-18)
  leaf_blade: {
    id: 'leaf_blade', tree: 'forest_saint', name: 'Kiếm lá', icon: '🍃', tier: 'A', kind: 'active', hidden: true,
    desc: 'Chém ra một luồng lá sắc bay thẳng, xuyên qua nhiều quái.',
    unlockLevel: 36, maxRank: 3, needs: 'melee', target: 'direction', range: 6,
    cooldown: [8, 7, 6], stamina: [3, 3, 3], mult: [1.8, 2.1, 2.4],
    pierce: [3, 4, 5], pierceFalloff: 0.8, status: { id: 'bleed', dur: [3, 3, 4], power: [0.2, 0.25, 0.3] }, castMs: 400,
  },
  forest_embrace: {
    id: 'forest_embrace', tree: 'forest_saint', name: 'Rừng ôm ấp', icon: '🌳', tier: 'A', kind: 'utility', hidden: true,
    desc: 'Hồi một phần máu ngay rồi hồi dần.',
    unlockLevel: 42, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [40, 36, 32], stamina: [3, 3, 3], mult: [],
    dmgType: 'magic', heal: [0.2, 0.25, 0.3], selfStatus: { id: 'regen', dur: [6, 7, 8], power: [0.04, 0.05, 0.06] }, castMs: 400,
  },
  thorn_whirl: {
    id: 'thorn_whirl', tree: 'forest_saint', name: 'Lốc gai', icon: '🌿', tier: 'A', kind: 'active', hidden: true,
    desc: 'Xoay kiếm thành lốc gai quanh mình, làm quái trúng độc.',
    unlockLevel: 48, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [12, 11, 10], stamina: [5, 5, 5], mult: [1.6, 1.9, 2.2],
    radius: [2.4, 2.6, 2.8], status: { id: 'poison', dur: [4, 5, 6], power: [0.3, 0.35, 0.4] }, castMs: 400,
  },
  ancient_root: {
    id: 'ancient_root', tree: 'forest_saint', name: 'Rễ cổ thụ', icon: '🌲', tier: 'S', kind: 'active', hidden: true,
    desc: 'Rễ cổ thụ trồi lên ở chỗ ngắm, trói chặt quái trong vùng.',
    unlockLevel: 54, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [18, 16, 14], stamina: [4, 4, 4], mult: [1.4, 1.6, 1.8],
    dmgType: 'magic', radius: [2.4, 2.7, 3], status: { id: 'root', dur: [3, 3.5, 4], power: [1, 1, 1] }, castMs: 400,
  },
  verdant_judgment: {
    id: 'verdant_judgment', tree: 'forest_saint', name: 'Phán quyết đại ngàn', icon: '⚔️', tier: 'S', kind: 'ultimate', hidden: true,
    desc: 'Tuyệt kỹ: một nhát chém mang sức mạnh cả khu rừng vào một con quái, làm nó choáng; mạnh hơn nữa lên boss.',
    unlockLevel: 60, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [55, 50, 45], stamina: [7, 7, 7], mult: [5, 5.8, 6.6],
    bossMult: 1.5, status: { id: 'stun', dur: [1.2, 1.4, 1.6], power: [1, 1, 1] }, castMs: 650,
  },
  // ---------------------------------------------------------------- night_warden (round B, 2026-12-18)
  moon_slash: {
    id: 'moon_slash', tree: 'night_warden', name: 'Trảm nguyệt', icon: '🌙', tier: 'A', kind: 'active', hidden: true,
    desc: 'Chém một vòng trăng khuyết quanh mình.',
    unlockLevel: 36, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [8, 7, 6], stamina: [4, 4, 4], mult: [1.6, 1.9, 2.2],
    radius: [2.2, 2.4, 2.6], castMs: 400,
  },
  night_vigil: {
    id: 'night_vigil', tree: 'night_warden', name: 'Canh đêm', icon: '🕯️', tier: 'A', kind: 'utility', hidden: true,
    desc: 'Tăng sát thương và tốc độ đánh trong vài giây.',
    unlockLevel: 42, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [40, 36, 32], stamina: [4, 4, 4], mult: [],
    dmgType: 'melee', selfStatus: { id: 'rage', dur: [10, 12, 14], power: [0.25, 0.3, 0.35] }, castMs: 400,
  },
  shadow_hunt: {
    id: 'shadow_hunt', tree: 'night_warden', name: 'Săn trong bóng tối', icon: '🌑', tier: 'S', kind: 'active', hidden: true,
    desc: 'Chém một con quái; nếu nó còn dưới 35% máu thì sát thương gấp đôi.',
    unlockLevel: 48, maxRank: 3, needs: 'melee', target: 'enemy', range: 0,
    cooldown: [12, 11, 10], stamina: [4, 4, 4], mult: [3, 3.4, 3.8],
    executeBelow: 0.35, executeMult: 2, castMs: 400,
  },
  warding_lantern: {
    id: 'warding_lantern', tree: 'night_warden', name: 'Đèn trấn yểm', icon: '🏮', tier: 'S', kind: 'utility', hidden: true,
    desc: 'Thắp đèn trấn yểm: mình và đồng đội quanh mình được che chở.',
    unlockLevel: 54, maxRank: 3, needs: null, target: 'aura', range: 0,
    cooldown: [40, 36, 32], stamina: [4, 4, 4], mult: [],
    dmgType: 'melee', radius: [6, 6.5, 7], selfStatus: { id: 'guard', dur: [8, 9, 10], power: [0.3, 0.35, 0.4] }, castMs: 400,
  },
  eternal_night: {
    id: 'eternal_night', tree: 'night_warden', name: 'Đêm vĩnh hằng', icon: '🌌', tier: 'SS', kind: 'ultimate', hidden: true,
    desc: 'Tuyệt kỹ: bóng đêm nuốt chửng mọi quái quanh mình, sát thương cực lớn và làm choáng.',
    unlockLevel: 60, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [70, 65, 60], stamina: [9, 9, 9], mult: [4, 4.6, 5.2],
    radius: [4, 4.4, 4.8], status: { id: 'stun', dur: [1.5, 1.7, 2], power: [1, 1, 1] }, castMs: 650,
  },
  // ---------------------------------------------------------------- wanderer (round B, 2026-12-18)
  traveler_strike: {
    id: 'traveler_strike', tree: 'wanderer', name: 'Đòn lữ khách', icon: '👣', tier: 'S', kind: 'active', hidden: true,
    desc: 'Một đòn mạnh vào một con quái, dùng với món gì cũng được.',
    unlockLevel: 60, maxRank: 3, needs: null, target: 'enemy', range: 0,
    cooldown: [6, 5, 5], stamina: [3, 3, 3], mult: [2.6, 3, 3.4],
    dmgType: 'melee', castMs: 400,
  },
  wind_walk: {
    id: 'wind_walk', tree: 'wanderer', name: 'Bộ pháp gió', icon: '🌬️', tier: 'S', kind: 'utility', hidden: true,
    desc: 'Lướt như gió về phía con trỏ; trong lúc lướt mọi đòn quái đều trượt.',
    unlockLevel: 60, maxRank: 3, needs: null, target: 'dash', range: 0,
    cooldown: [8, 7, 6], stamina: [2, 2, 2], mult: [],
    dmgType: 'melee', dash: [5, 5.5, 6], selfStatus: { id: 'evade', dur: [1, 1.1, 1.2], power: [1, 1, 1] }, castMs: 400,
  },
  star_shower: {
    id: 'star_shower', tree: 'wanderer', name: 'Mưa sao', icon: '🌠', tier: 'S', kind: 'active', hidden: true,
    desc: 'Sao rơi xuống chỗ ngắm, làm bỏng quái trong vùng.',
    unlockLevel: 60, maxRank: 3, needs: null, target: 'point', range: 9,
    cooldown: [12, 11, 10], stamina: [4, 4, 4], mult: [2.2, 2.5, 2.8],
    dmgType: 'magic', radius: [2.4, 2.7, 3], status: { id: 'burn', dur: [3, 3, 4], power: [0.25, 0.3, 0.35] }, castMs: 400,
  },
  timeless: {
    id: 'timeless', tree: 'wanderer', name: 'Vô thời hạn', icon: '⏳', tier: 'SSS', kind: 'utility', hidden: true,
    desc: 'Hồi lại phần lớn thể lực và một phần máu ngay lập tức.',
    unlockLevel: 60, maxRank: 3, needs: null, target: 'self', range: 0,
    cooldown: [90, 80, 70], stamina: [0, 0, 0], mult: [],
    restore: [0.6, 0.8, 1], heal: [0.3, 0.35, 0.4], castMs: 400,
  },
  worlds_end: {
    id: 'worlds_end', tree: 'wanderer', name: 'Tận cùng thế giới', icon: '🌍', tier: 'SSS', kind: 'ultimate', hidden: true,
    desc: 'Tuyệt kỹ: sức mạnh của mọi vùng đất đã đi qua dồn vào một đòn quanh mình, sát thương cực lớn và làm chậm.',
    unlockLevel: 60, maxRank: 3, needs: null, target: 'around', range: 0,
    cooldown: [80, 75, 70], stamina: [10, 10, 10], mult: [5, 5.8, 6.6],
    dmgType: 'melee', radius: [5, 5.5, 6], status: { id: 'slow', dur: [4, 4, 5], power: [0.5, 0.55, 0.6] }, castMs: 650,
  },
  // ---------------------------------------------------------------- mage (basic, awakening round 2026-12-18)
  arcane_bolt: {
    id: 'arcane_bolt', tree: 'mage', name: 'Tia ma pháp', icon: '✴️', tier: 'F', kind: 'active',
    desc: 'Bắn một tia ma pháp vào một con quái.',
    unlockLevel: 1, maxRank: 3, needs: null, target: 'enemy', range: 8,
    cooldown: [4, 3.5, 3], stamina: [2, 2, 2], mult: [1.5, 1.8, 2.1], castMs: 350,
  },
  mana_burst: {
    id: 'mana_burst', tree: 'mage', name: 'Bùng nổ ma lực', icon: '💫', tier: 'E', kind: 'active',
    desc: 'Năng lượng nổ tung quanh mình, làm chậm mọi quái gần.',
    unlockLevel: 3, maxRank: 3, needs: null, target: 'around', range: 0,
    cooldown: [10, 9, 8], stamina: [4, 4, 4], mult: [1.2, 1.4, 1.6],
    dmgType: 'magic', radius: [2, 2.2, 2.4], status: { id: 'slow', dur: [2, 2.5, 3], power: [0.3, 0.35, 0.4] }, castMs: 400,
  },
  arcane_orb: {
    id: 'arcane_orb', tree: 'mage', name: 'Cầu ma pháp', icon: '🔵', tier: 'D', kind: 'active',
    desc: 'Quả cầu ma pháp nổ ở chỗ ngắm, gây sát thương mọi quái trong vùng.',
    unlockLevel: 6, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [9, 8, 7], stamina: [3, 3, 3], mult: [1.8, 2.1, 2.4], radius: [1.5, 1.7, 1.9], castMs: 400,
  },
  mana_shield: {
    id: 'mana_shield', tree: 'mage', name: 'Lá chắn ma pháp', icon: '🔰', tier: 'C', kind: 'utility',
    desc: 'Lá chắn ma pháp giảm sát thương nhận vào trong vài giây.',
    unlockLevel: 9, maxRank: 3, needs: null, target: 'self', range: 0, dmgType: 'magic',
    cooldown: [24, 22, 20], stamina: [3, 3, 3], mult: [],
    selfStatus: { id: 'guard', dur: [6, 7, 8], power: [0.25, 0.3, 0.35] }, castMs: 350,
  },
  arcane_storm: {
    id: 'arcane_storm', tree: 'mage', name: 'Bão ma pháp', icon: '🌌', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: cơn bão ma pháp đổ xuống chỗ ngắm, sát thương phép rất lớn và làm chậm.',
    unlockLevel: 25, maxRank: 3, needs: null, target: 'point', range: 9,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3, 3.4, 3.8],
    radius: [2.8, 3.1, 3.4], status: { id: 'slow', dur: [3, 3, 4], power: [0.4, 0.45, 0.5] }, castMs: 650,
  },
  // ---------------------------------------------------------------- berserker (stage 2, awakening round 2026-12-18)
  reckless_swing: {
    id: 'reckless_swing', tree: 'berserker', name: 'Chém liều', icon: '🌪️', tier: 'E', kind: 'active',
    desc: 'Vung vũ khí chém mọi quái xung quanh.',
    unlockLevel: 20, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [8, 7, 6], stamina: [4, 4, 4], mult: [1.4, 1.6, 1.8], radius: [1.8, 2, 2.2], castMs: 400,
  },
  blood_frenzy: {
    id: 'blood_frenzy', tree: 'berserker', name: 'Cuồng huyết', icon: '🩸', tier: 'E', kind: 'utility',
    desc: 'Máu sôi lên: tăng sát thương và tốc độ đánh trong vài giây, nhưng nhận thêm 10% sát thương.',
    unlockLevel: 24, maxRank: 3, needs: null, target: 'self', range: 0, dmgType: 'melee',
    cooldown: [30, 27, 24], stamina: [3, 3, 3], mult: [],
    selfStatus: { id: 'rage', dur: [6, 7, 8], power: [0.25, 0.3, 0.35] }, castMs: 350,
  },
  leap_slam: {
    id: 'leap_slam', tree: 'berserker', name: 'Nện đất', icon: '💥', tier: 'D', kind: 'active',
    desc: 'Nện mạnh xuống chỗ ngắm (tối đa 5 ô), làm choáng quái trong vùng.',
    unlockLevel: 28, maxRank: 3, needs: 'melee', target: 'point', range: 5,
    cooldown: [12, 11, 10], stamina: [4, 4, 4], mult: [1.8, 2.1, 2.4],
    radius: [1.6, 1.8, 2], status: { id: 'stun', dur: [0.6, 0.8, 1], power: [1, 1, 1] }, castMs: 450,
  },
  war_cry: {
    id: 'war_cry', tree: 'berserker', name: 'Tiếng gầm', icon: '📣', tier: 'D', kind: 'utility',
    desc: 'Gầm lên: quái quanh mình bị chậm, mình hăng máu hơn trong vài giây.',
    unlockLevel: 34, maxRank: 3, needs: null, target: 'around', range: 0, dmgType: 'melee',
    cooldown: [25, 23, 21], stamina: [3, 3, 3], mult: [], radius: [5, 5.5, 6],
    status: { id: 'slow', dur: [3, 3.5, 4], power: [0.3, 0.35, 0.4] },
    selfStatus: { id: 'rage', dur: [5, 6, 7], power: [0.1, 0.12, 0.15] }, castMs: 400,
  },
  rampage: {
    id: 'rampage', tree: 'berserker', name: 'Cuồng sát', icon: '😈', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: chém xoáy dữ dội quanh mình, sát thương rất lớn và gây chảy máu.',
    unlockLevel: 40, maxRank: 3, needs: 'melee', target: 'around', range: 0,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3.2, 3.6, 4],
    radius: [3, 3.3, 3.6], status: { id: 'bleed', dur: [5, 5, 6], power: [0.3, 0.35, 0.4] }, castMs: 600,
  },
  // ---------------------------------------------------------------- necromancer (stage 2, awakening round 2026-12-18)
  bone_spear: {
    id: 'bone_spear', tree: 'necromancer', name: 'Giáo xương', icon: '🦴', tier: 'E', kind: 'active',
    desc: 'Phóng giáo xương bay thẳng xuyên qua nhiều quái, mỗi con sau nhận ít sát thương hơn.',
    unlockLevel: 20, maxRank: 3, needs: null, target: 'direction', range: 9, dmgType: 'magic',
    cooldown: [7, 6, 5], stamina: [3, 3, 3], mult: [1.5, 1.8, 2.1], pierce: [3, 4, 5], pierceFalloff: 0.75, castMs: 400,
  },
  raise_dead: {
    id: 'raise_dead', tree: 'necromancer', name: 'Gọi xác', icon: '🧟', tier: 'E', kind: 'active',
    desc: 'Gọi một xác sống phục vụ đi theo mình, cứ mỗi giây cào con quái gần nhất trong 6 ô.',
    unlockLevel: 24, maxRank: 3, needs: null, target: 'self', range: 6,
    cooldown: [35, 32, 29], stamina: [4, 4, 4], mult: [0.9, 1.05, 1.2],
    selfStatus: { id: 'spirit', dur: [16, 18, 20], power: [1, 1, 1] }, castMs: 400,
  },
  life_drain: {
    id: 'life_drain', tree: 'necromancer', name: 'Hút sinh lực', icon: '🖤', tier: 'D', kind: 'active',
    desc: 'Hút sinh lực mọi quái sát quanh mình, rồi hồi máu dần.',
    unlockLevel: 28, maxRank: 3, needs: null, target: 'around', range: 0,
    cooldown: [12, 11, 10], stamina: [3, 3, 3], mult: [1.3, 1.5, 1.7],
    dmgType: 'magic', radius: [2.2, 2.4, 2.6], selfStatus: { id: 'regen', dur: [4, 5, 6], power: [0.03, 0.04, 0.05] }, castMs: 400,
  },
  corpse_blast: {
    id: 'corpse_blast', tree: 'necromancer', name: 'Nổ xác', icon: '☠️', tier: 'C', kind: 'active',
    desc: 'Khí tử thi nổ ở chỗ ngắm, làm quái trúng độc nặng.',
    unlockLevel: 34, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [14, 13, 12], stamina: [4, 4, 4], mult: [1.3, 1.5, 1.7],
    radius: [2, 2.2, 2.4], status: { id: 'poison', dur: [5, 6, 7], power: [0.3, 0.35, 0.4] }, castMs: 450,
  },
  army_of_dead: {
    id: 'army_of_dead', tree: 'necromancer', name: 'Đạo quân tử thi', icon: '⚰️', tier: 'A', kind: 'ultimate',
    desc: 'Tuyệt kỹ: xác chết trồi lên ở chỗ ngắm, sát thương phép rất lớn và giữ chân quái.',
    unlockLevel: 40, maxRank: 3, needs: null, target: 'point', range: 8,
    cooldown: [60, 55, 50], stamina: [8, 8, 8], mult: [3, 3.4, 3.8],
    radius: [3, 3.3, 3.6], status: { id: 'root', dur: [1.5, 2, 2.5], power: [1, 1, 1] }, castMs: 650,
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
  return d.tree === 'common' || lineOf(line).includes(d.tree as ClassId);
}

/** Whether skill `id` may be owned / learned by a character with class line `line` (same rule as skillAllowed). */
export function skillOwnable(id: SkillId, line: ClassLine): boolean {
  return skillAllowed(id, line);
}

/** Skills shown for a class line (current class first, then earlier classes, common ones last). */
export function skillsFor(cls: ClassLine, owned: SkillRanks = {}): SkillId[] {
  const line = [...lineOf(cls)].reverse();
  const show = (id: SkillId) => SKILLS[id].enabled !== false && (!SKILLS[id].hidden || line.includes(SKILLS[id].tree as ClassId) || (owned[id] ?? 0) > 0);
  const out: SkillId[] = [];
  for (const c of line) out.push(...SKILL_IDS.filter((id) => SKILLS[id].tree === c && show(id)));
  return out.concat(SKILL_IDS.filter((id) => SKILLS[id].tree === 'common' && show(id)));
}

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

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
 * or null, no duplicates, at most ULTIMATES_PER_BAR ultimates (later ones dropped).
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
