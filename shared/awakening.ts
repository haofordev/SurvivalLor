/**
 * Survivor → Class Awakening → class rank F..SSS → evolutions (awakening round, 2026-12-18; user's request
 * "Update Class System: Survivor Awakening + F–SSS Class Ranking").
 *
 * CHANGES FOR U (client agent): any change of this contract is listed here first.
 * - ItemDef.classScroll is now ItemDef.evoScroll (the class it unlocks); computePower inputs `line`, `rank`, `mastery`
 *   (level) must be passed from SelfState (missing = Survivor values); SelfState.mastery.level is 0 before the awakening.
 *
 * Journey: Survivor (levels 1–4, SelfState.cls null) → level AWAKEN_LEVEL → Class Awakening (C2S awaken { cls }, one
 * of BASIC_CLASSES) → the ONE Talent Wheel spin (progression.ts rollWheel, odds tiers.ts WHEEL_ODDS) → its tier is
 * the CLASS RANK (SelfState.rank) and its talent is learned at that tier as before → evolution scrolls → advanced
 * classes (stage 2, 3) → the legendary class (stage 4).
 *
 * Separate properties (never mix them in the UI):
 * - class (SelfState.cls, the current class) and the class LINE (SelfState.line: basic first … current last);
 * - class STAGE (CLASS_STAGE, 1 basic … 4 legendary; ClassDef.tier is the stage's rarity color, label "Giai đoạn");
 * - class RANK (SelfState.rank, F..SSS from the wheel; tiers.ts TIERS colors). Evolving never rerolls or resets it;
 *   only the admin (setRank / resetWheel) changes it;
 * - character level (SelfState.level) and class MASTERY (SelfState.mastery, 1..MASTERY_MAX, kept across evolutions).
 *
 * Rank effects (RANK_EFFECTS; potential, not a raw damage multiplier):
 * - attribute bonus: rankAttrBonus(cls, rank) = tierIndex(rank) points on the current class's two main attributes
 *   (2/3 rounded up on the first, the rest on the second; F 0 … SSS 8);
 * - class passive strength: the passive's bonus fractions × rankPassiveMult (F 1 … SSS 1.32, +4% per rank);
 * - skill potential: rankSkillMaxLevel (F–C 5, B–A 6, S–SS 7, SSS 8; Survivor 5);
 * - mastery growth: mastery XP × rankMasteryMult (F 1 … SSS 1.4, +5% per rank);
 * - rank traits (rankTrait): S one small trait of the class line, SS a second one, SSS a third that opens the
 *   legendary shortcut (no feats needed for the legendary evolution).
 * - B and up: evolution shortcuts (EvolutionDef.rankShortcut): stage 2 without materials, stage 3 at level 22.
 *
 * Evolutions (EVOLUTIONS, C2S evolve { to }): every requirement is data (previous class, character level, mastery,
 * optional minimum rank, scroll, materials, feats); the server checks evolutionStatus, then consumes scroll +
 * materials atomically, out of combat CLASS_CHANGE_COMBAT_SEC. The new class's first skill is learned free; starter
 * items given (each unless owned). Every rank can reach every class: no requirement needs a rank, rank only opens
 * shortcuts.
 *
 * Mastery: XP from monster kills (MonsterDef xp × MASTERY_XP.kill), boss / lair contributions (MASTERY_XP.boss),
 * skill casts in a fight (MASTERY_XP.skill), all × rankMasteryMult. Next level: masteryNext(level) = 50 + 30 × level. Bonus:
 * masteryBonus(level).attrPoints = ⌊level / 2⌋ extra attribute points.
 */
import { milestoneSkillLevel } from './milestones';
import { ATTR_IDS, CLASSES, CLASS_IDS, emptyAttrs, type Feats, type FeatId } from './classes';
import { TIER_IDS, rollTier, tierIndex, type Tier, type TierWeights } from './tiers';
import type { Attrs, ClassId, EvoScrollClass, ItemId } from './types';

export const AWAKEN_LEVEL = 5;

/** Basic classes offered at the awakening (stage 1). */
export const BASIC_CLASSES: ClassId[] = ['warrior', 'ranger', 'mage', 'healer', 'summoner'];

export type ClassStage = 1 | 2 | 3 | 4;

export const CLASS_STAGE: Record<ClassId, ClassStage> = {
  warrior: 1, ranger: 1, mage: 1, healer: 1, summoner: 1,
  guardian: 2, berserker: 2, gatherer: 2, hunter: 2, assassin: 2, elementalist: 2, engineer: 2, druid: 2, necromancer: 2,
  forest_saint: 3, night_warden: 3,
  wanderer: 4,
};

/** UI labels of the stages ("Giai đoạn N: …"). */
export const STAGE_NAMES: Record<ClassStage, string> = { 1: 'Cơ bản', 2: 'Tiến hóa', 3: 'Cao cấp', 4: 'Huyền thoại' };

// ---------------------------------------------------------------- evolution scrolls

/** Evolution scroll item of each class that needs one (Cuộn tiến hóa). */
export const EVO_SCROLLS: Record<EvoScrollClass, ItemId> = {
  guardian: 'evo_guardian',
  berserker: 'evo_berserker',
  gatherer: 'evo_gatherer',
  hunter: 'evo_hunter',
  assassin: 'evo_assassin',
  elementalist: 'evo_elementalist',
  engineer: 'evo_engineer',
  druid: 'evo_druid',
  necromancer: 'evo_necromancer',
  forest_saint: 'evo_forest_saint',
};
export const EVO_SCROLL_CLASSES = Object.keys(EVO_SCROLLS) as EvoScrollClass[];

/** The class an evolution scroll item unlocks, or null. */
export function evoScrollClass(item: string): ClassId | null {
  for (const c of EVO_SCROLL_CLASSES) if (EVO_SCROLLS[c] === item) return c;
  return null;
}

// ---------------------------------------------------------------- evolutions

export type ShortcutSkip = 'materials' | 'feat' | 'level';

export interface EvolutionDef {
  to: ClassId;
  /** Current class must be one of these. */
  from: ClassId[];
  /** Character level. */
  level: number;
  /** Class mastery level. */
  mastery: number;
  /** Minimum class rank (none of the defaults uses it: every rank can evolve). */
  minRank?: Tier;
  /** Evolution scroll item, consumed. */
  scroll?: ItemId;
  /** Items consumed (coin included). */
  materials?: Partial<Record<ItemId, number>>;
  /** Feats needed (special quest), feats.ts counters. */
  feat?: Partial<Feats>;
  /** Rank shortcut: from minRank, skip these requirements (level: needs `level` instead of the normal one). */
  rankShortcut?: { minRank: Tier; skip: ShortcutSkip[]; level?: number };
  /** Short Vietnamese description of the path (UI). */
  desc: string;
}

const STAGE2_SHORTCUT = { minRank: 'B' as Tier, skip: ['materials'] as ShortcutSkip[] };
const STAGE3_SHORTCUT = { minRank: 'B' as Tier, skip: ['level'] as ShortcutSkip[], level: 36 };

export const EVOLUTIONS: EvolutionDef[] = [
  // stage 2: level 20 (15 before the level cap 100 round, 2026-12-21; evolved characters keep their class), mastery 5, scroll + materials; ranks B+ skip the materials
  { to: 'guardian', from: ['warrior'], level: 20, mastery: 5, scroll: EVO_SCROLLS.guardian, materials: { iron_ore: 10, relic: 1, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Chiến binh khoác giáp nặng, đứng chắn cho đồng đội.' },
  { to: 'berserker', from: ['warrior'], level: 20, mastery: 5, scroll: EVO_SCROLLS.berserker, materials: { wolf_pelt: 3, relic: 1, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Chiến binh bỏ khiên, lao vào giữa bầy quái.' },
  { to: 'gatherer', from: ['warrior'], level: 20, mastery: 5, scroll: EVO_SCROLLS.gatherer, materials: { iron_ore: 10, copper_ore: 5, coin: 200 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Chiến binh cầm rìu cuốc: khai thác giỏi, đánh bằng dụng cụ.' },
  { to: 'hunter', from: ['ranger'], level: 20, mastery: 5, scroll: EVO_SCROLLS.hunter, materials: { hide: 6, relic: 1, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Xạ thủ của rừng: bẫy, chó săn, săn thú.' },
  { to: 'assassin', from: ['ranger'], level: 20, mastery: 5, scroll: EVO_SCROLLS.assassin, materials: { venom_sac: 3, relic: 1, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Xạ thủ đổi cung lấy dao: chí mạng, đánh lén.' },
  { to: 'elementalist', from: ['mage'], level: 20, mastery: 5, scroll: EVO_SCROLLS.elementalist, materials: { charcoal: 10, relic: 1, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Pháp sư làm chủ lửa, băng, sét.' },
  { to: 'engineer', from: ['mage'], level: 20, mastery: 5, scroll: EVO_SCROLLS.engineer, materials: { copper_wire: 4, electronic_parts: 2, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Pháp sư của máy móc: bom, bẫy điện, máy bắn.' },
  { to: 'druid', from: ['healer'], level: 20, mastery: 5, scroll: EVO_SCROLLS.druid, materials: { herb: 10, relic: 1, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Thầy thuốc nghe tiếng rừng: phép tự nhiên, trói và hồi máu.' },
  { to: 'necromancer', from: ['summoner'], level: 20, mastery: 5, scroll: EVO_SCROLLS.necromancer, materials: { bone_dust: 4, relic: 1, coin: 300 }, rankShortcut: STAGE2_SHORTCUT, desc: 'Triệu hồi sư gọi người chết: xác sống, xương, hút máu.' },
  // stage 3: level 40, mastery 12; ranks B+ at level 36
  {
    to: 'forest_saint', from: ['guardian', 'berserker'], level: 40, mastery: 12, scroll: EVO_SCROLLS.forest_saint,
    materials: { relic: 3, wolf_pelt: 4, coin: 1500 }, rankShortcut: STAGE3_SHORTCUT,
    desc: 'Bậc thầy kiếm được rừng già chọn.',
  },
  {
    to: 'night_warden', from: ['guardian', 'berserker', 'gatherer', 'hunter', 'assassin', 'elementalist', 'engineer', 'druid', 'necromancer'],
    level: 40, mastery: 12, materials: { shadow_essence: 3, coin: 1000 }, feat: { fogBloodMoon: 1 }, rankShortcut: STAGE3_SHORTCUT,
    desc: 'Nhiệm vụ đặc biệt: đứng ngoài nhà ít nhất 90 giây trong một đêm trăng máu và sống tới bình minh.',
  },
  // legendary: level 80, mastery 18; either rank SSS or the old feats (walked 50 000 tiles, 3 home regions)
  {
    to: 'wanderer', from: ['forest_saint', 'night_warden'], level: 80, mastery: 18, materials: { relic: 10, coin: 5000 },
    feat: { walked: 50000, biomes: 3 }, rankShortcut: { minRank: 'SSS', skip: ['feat'] },
    desc: 'Người đã đi khắp thế gian (đi bộ 50.000 ô, tới cả 3 vùng). Bậc SSS không cần thành tích này.',
  },
];

/** Evolutions whose `from` includes `cls`. */
export function evolutionsFrom(cls: ClassId | null): EvolutionDef[] {
  return cls ? EVOLUTIONS.filter((e) => e.from.includes(cls)) : [];
}

export function evolutionTo(to: ClassId): EvolutionDef | undefined {
  return EVOLUTIONS.find((e) => e.to === to);
}

/** A canonical line ending at `cls` (basic first; the first `from` at every step). For admin grants and old saves. */
export function lineTo(cls: ClassId): ClassId[] {
  const out: ClassId[] = [cls];
  for (let guard = 0; guard < 6; guard++) {
    const e = evolutionTo(out[0]);
    if (!e || !e.from.length) break;
    out.unshift(e.from[0]);
  }
  return out;
}

/** Cleans a saved class line ending at `cls`: a valid chain basic → … → cls, else lineTo(cls). null cls → []. */
export function sanitizeLine(v: unknown, cls: ClassId | null): ClassId[] {
  if (!cls) return [];
  if (Array.isArray(v) && v.length && v[v.length - 1] === cls && BASIC_CLASSES.includes(v[0])) {
    let ok = true;
    for (let i = 1; i < v.length; i++) {
      const e = evolutionTo(v[i]);
      if (!e || !e.from.includes(v[i - 1])) ok = false;
    }
    if (ok) return v.slice() as ClassId[];
  }
  return lineTo(cls);
}

export const FEAT_NAMES: Record<FeatId, string> = {
  deepestFloor: 'Tầng hầm ngục sâu nhất',
  trees: 'Cây đã đốn',
  fogBloodMoon: 'Đêm trăng máu đứng ngoài nhà',
  walked: 'Ô đã đi bộ',
  biomes: 'Vùng đã tới (rừng, núi đá, đồng cỏ)',
};

/** What evolutionStatus needs to know about a character (server: the player; client: SelfState). */
export interface EvolutionView {
  cls: ClassId | null;
  line: readonly ClassId[];
  level: number;
  rank: Tier | null;
  /** Mastery LEVEL. */
  mastery: number;
  feats: Feats;
  /** Owns at least n of item (bag; coin is an item). */
  has(item: ItemId, n: number): boolean;
}

export interface EvolutionStatus {
  to: ClassId;
  ok: boolean;
  /** Vietnamese reasons, one per missing requirement. */
  missing: string[];
  /** The rank shortcut applies (rank ≥ rankShortcut.minRank). */
  shortcut: boolean;
  /** Character level actually required (after the shortcut). */
  level: number;
  /** Requirements that still apply after the shortcut (materials / feat may be skipped). */
  materials: Partial<Record<ItemId, number>>;
  feat: Partial<Feats>;
}

function rankAtLeast(rank: Tier | null, min: Tier): boolean {
  return !!rank && tierIndex(rank) >= tierIndex(min);
}

/** Requirements of `e` for a character of rank `rank`, after its shortcut. */
export function evolutionNeeds(e: EvolutionDef, rank: Tier | null): { shortcut: boolean; level: number; materials: Partial<Record<ItemId, number>>; feat: Partial<Feats> } {
  const sc = e.rankShortcut && rankAtLeast(rank, e.rankShortcut.minRank) ? e.rankShortcut : null;
  return {
    shortcut: !!sc,
    level: sc?.skip.includes('level') ? (sc.level ?? e.level) : e.level,
    materials: sc?.skip.includes('materials') ? {} : { ...(e.materials ?? {}) },
    feat: sc?.skip.includes('feat') ? {} : { ...(e.feat ?? {}) },
  };
}

/** Status of every evolution available from the current class (empty for a Survivor or the end of the line). */
export function evolutionStatus(view: EvolutionView): EvolutionStatus[] {
  if (!view.cls) return [];
  return evolutionsFrom(view.cls)
    .filter((e) => CLASSES[e.to].enabled !== false && !view.line.includes(e.to))
    .map((e) => {
      const need = evolutionNeeds(e, view.rank);
      const missing: string[] = [];
      if (view.level < need.level) missing.push(`Cần cấp nhân vật ${need.level} (đang ${view.level})`);
      if (view.mastery < e.mastery) missing.push(`Cần thông thạo lớp ${e.mastery} (đang ${view.mastery})`);
      if (e.minRank && !rankAtLeast(view.rank, e.minRank)) missing.push(`Cần bậc lớp ${e.minRank} trở lên`);
      if (e.scroll && !view.has(e.scroll, 1)) missing.push(`Cần Cuộn tiến hóa: ${CLASSES[e.to].name}`);
      for (const [item, n] of Object.entries(need.materials) as [ItemId, number][]) {
        if (n > 0 && !view.has(item, n)) missing.push(`Cần ${n} ${itemLabel(item)}`);
      }
      for (const [id, n] of Object.entries(need.feat) as [FeatId, number][]) {
        const cur = view.feats[id] ?? 0;
        if (cur < n) missing.push(`${FEAT_NAMES[id]}: ${cur}/${n}`);
      }
      return { to: e.to, ok: missing.length === 0, missing, shortcut: need.shortcut, level: need.level, materials: need.materials, feat: need.feat };
    });
}

/** Item names for the reasons; set by data.ts (no import cycle). */
let itemNameOf: (item: ItemId) => string = (item) => item;
export function setEvolutionItemNames(f: (item: ItemId) => string): void {
  itemNameOf = f;
}
function itemLabel(item: ItemId): string {
  return itemNameOf(item);
}

// ---------------------------------------------------------------- rank effects

export interface RankEffect {
  /** Attribute points on the class's main attributes (rankAttrBonus). */
  attr: number;
  /** Class passive bonus fractions × this. */
  passive: number;
  /** Highest skill level. */
  skillMax: number;
  /** Mastery XP × this. */
  mastery: number;
}

export const RANK_EFFECTS: Record<Tier, RankEffect> = {
  F: { attr: 0, passive: 1, skillMax: 5, mastery: 1 },
  E: { attr: 1, passive: 1.04, skillMax: 5, mastery: 1.05 },
  D: { attr: 2, passive: 1.08, skillMax: 5, mastery: 1.1 },
  C: { attr: 3, passive: 1.12, skillMax: 5, mastery: 1.15 },
  B: { attr: 4, passive: 1.16, skillMax: 6, mastery: 1.2 },
  A: { attr: 5, passive: 1.2, skillMax: 6, mastery: 1.25 },
  S: { attr: 6, passive: 1.24, skillMax: 7, mastery: 1.3 },
  SS: { attr: 7, passive: 1.28, skillMax: 7, mastery: 1.35 },
  SSS: { attr: 8, passive: 1.32, skillMax: 8, mastery: 1.4 },
};

/** The two main attributes of a class (highest growth, then base; ATTR_IDS order on ties). */
export function classMainAttrs(cls: ClassId): [keyof Attrs, keyof Attrs] {
  const d = CLASSES[cls];
  const sorted = [...ATTR_IDS].sort((a, b) => d.growth[b] - d.growth[a] || d.base[b] - d.base[a] || ATTR_IDS.indexOf(a) - ATTR_IDS.indexOf(b));
  return [sorted[0], sorted[1]];
}

/** Rank attribute bonus for the current class (zero for a Survivor or no rank). */
export function rankAttrBonus(cls: ClassId | null, rank: Tier | null): Attrs {
  const out = emptyAttrs();
  if (!cls || !rank) return out;
  const n = RANK_EFFECTS[rank].attr;
  const [a, b] = classMainAttrs(cls);
  const first = Math.ceil((n * 2) / 3);
  out[a] += first;
  out[b] += n - first;
  return out;
}

export function rankPassiveMult(rank: Tier | null): number {
  return rank ? RANK_EFFECTS[rank].passive : 1;
}

/** Highest skill level for a character of this rank (Survivor: 5), + 1 from the level-80 milestone on (at most 8). `level` = character level. */
export function rankSkillMaxLevel(rank: Tier | null, level = 1): number {
  return Math.min(8, (rank ? RANK_EFFECTS[rank].skillMax : 5) + milestoneSkillLevel(level));
}

export function rankMasteryMult(rank: Tier | null): number {
  return rank ? RANK_EFFECTS[rank].mastery : 1;
}

/** Small numeric modifiers of rank traits (folded into power.ts computePower). */
export interface TraitMods {
  /** + crit chance (fraction). */
  crit?: number;
  /** + crit damage (fraction, added to the crit multiplier). */
  critDmg?: number;
  /** + defense points. */
  def?: number;
  /** Healing × (1 + heal). */
  heal?: number;
  /** Magic cooldowns × this. */
  magicCd?: number;
  /** + bow range (tiles). */
  range?: number;
  /** Move speed × (1 + move). */
  move?: number;
  /** Damage taken × this. */
  taken?: number;
  /** Skill stamina × this. */
  skillStamina?: number;
}

export interface RankTrait {
  id: string;
  /** Lowest rank that has it. */
  minRank: Tier;
  name: string;
  icon: string;
  desc: string;
  mods: TraitMods;
}

const LEGEND_TRAIT: RankTrait = {
  id: 'legend', minRank: 'SSS', name: 'Định mệnh huyền thoại', icon: '🌠', mods: {},
  desc: 'Tiến hóa thành Người lữ hành vĩnh cửu không cần thành tích đi bộ và vùng đất.',
};

/** Traits per class line (key: the BASIC class of the line). */
export const RANK_TRAITS: Record<string, RankTrait[]> = {
  warrior: [
    { id: 'steel_will', minRank: 'S', name: 'Ý chí thép', icon: '🛡️', desc: '+8 thủ.', mods: { def: 8 } },
    { id: 'battle_blood', minRank: 'SS', name: 'Huyết chiến', icon: '🩸', desc: '+5% chí mạng, +15% sát thương chí mạng.', mods: { crit: 0.05, critDmg: 0.15 } },
    LEGEND_TRAIT,
  ],
  ranger: [
    { id: 'hawk_eye', minRank: 'S', name: 'Mắt diều hâu', icon: '🦅', desc: 'Bắn cung xa thêm 1 ô.', mods: { range: 1 } },
    { id: 'wind_step', minRank: 'SS', name: 'Bước gió', icon: '💨', desc: 'Chạy nhanh +4%, +5% chí mạng.', mods: { move: 0.04, crit: 0.05 } },
    LEGEND_TRAIT,
  ],
  mage: [
    { id: 'mana_flow', minRank: 'S', name: 'Dòng ma lực', icon: '🔷', desc: 'Hồi chiêu kỹ năng phép −5%.', mods: { magicCd: 0.95 } },
    { id: 'arcane_mind', minRank: 'SS', name: 'Tâm pháp', icon: '✨', desc: 'Kỹ năng tốn ít hơn 10% thể lực, +15% sát thương chí mạng.', mods: { skillStamina: 0.9, critDmg: 0.15 } },
    LEGEND_TRAIT,
  ],
  healer: [
    { id: 'warm_hands', minRank: 'S', name: 'Bàn tay ấm', icon: '🤲', desc: 'Sức hồi máu +10%.', mods: { heal: 0.1 } },
    { id: 'blessing', minRank: 'SS', name: 'Phúc lành', icon: '🌟', desc: 'Nhận ít hơn 5% sát thương, +8 thủ.', mods: { taken: 0.95, def: 8 } },
    LEGEND_TRAIT,
  ],
  summoner: [
    { id: 'soul_pact', minRank: 'S', name: 'Khế ước linh hồn', icon: '📜', desc: 'Nhận ít hơn 5% sát thương.', mods: { taken: 0.95 } },
    { id: 'spirit_power', minRank: 'SS', name: 'Linh lực', icon: '👻', desc: 'Hồi chiêu kỹ năng phép −5%, +5% chí mạng.', mods: { magicCd: 0.95, crit: 0.05 } },
    LEGEND_TRAIT,
  ],
};

/** Traits a character with class line `line` and rank `rank` has (by the line's basic class). */
export function rankTrait(line: readonly ClassId[], rank: Tier | null): RankTrait[] {
  if (!rank || !line.length) return [];
  return (RANK_TRAITS[line[0]] ?? []).filter((t) => rankAtLeast(rank, t.minRank));
}

/** Sum of the trait modifiers (crit, critDmg, def, range, move added; heal added; magicCd, taken, skillStamina multiplied). */
export function traitMods(line: readonly ClassId[], rank: Tier | null): Required<TraitMods> {
  const out: Required<TraitMods> = { crit: 0, critDmg: 0, def: 0, heal: 0, magicCd: 1, range: 0, move: 0, taken: 1, skillStamina: 1 };
  for (const t of rankTrait(line, rank)) {
    const m = t.mods;
    out.crit += m.crit ?? 0;
    out.critDmg += m.critDmg ?? 0;
    out.def += m.def ?? 0;
    out.heal += m.heal ?? 0;
    out.range += m.range ?? 0;
    out.move += m.move ?? 0;
    out.magicCd *= m.magicCd ?? 1;
    out.taken *= m.taken ?? 1;
    out.skillStamina *= m.skillStamina ?? 1;
  }
  return out;
}

// ---------------------------------------------------------------- mastery

export const MASTERY_MAX = 20;

/** Mastery XP sources (before × rankMasteryMult). */
export const MASTERY_XP = {
  /** × MonsterDef xp of a monster the player killed (last hit; summoned minions half; bosses pay `boss` instead). */
  kill: 1,
  /** Each boss / lair boss / dungeon boss / world boss contribution reward. */
  boss: 100,
  /** Each skill cast within CLASS_CHANGE_COMBAT_SEC of dealing or taking damage (nothing for casting at nothing). */
  skill: 2,
} as const;

/** Mastery XP from level `level` to level + 1 (0 at MASTERY_MAX; 0 before the awakening, level 0). */
export function masteryNext(level: number): number {
  if (level < 1 || level >= MASTERY_MAX) return 0;
  return 50 + 30 * level;
}

/** Bonus of a mastery level: extra attribute points (⌊level / 2⌋, level 20: 10). */
export function masteryBonus(level: number): { attrPoints: number } {
  return { attrPoints: Math.floor(Math.max(0, Math.min(MASTERY_MAX, level)) / 2) };
}

/** Adds mastery XP (already × rank) to {level, xp}; returns levels gained. Level 0 (not awakened) gains nothing. */
export function masteryAdd(m: { level: number; xp: number }, amount: number): number {
  if (m.level < 1 || !(amount > 0)) return 0;
  let gained = 0;
  m.xp += amount;
  while (m.level < MASTERY_MAX && m.xp >= masteryNext(m.level)) {
    m.xp -= masteryNext(m.level);
    m.level++;
    gained++;
  }
  if (m.level >= MASTERY_MAX) m.xp = 0;
  return gained;
}

// ---------------------------------------------------------------- evolution scroll drops (replace the class scroll drops)

/**
 * Evolution scroll drops: the tier picks a class among EVO_SCROLL_CLASSES by its ClassDef.tier (stage 2 = D,
 * stage 3 = A). Iron / relic chests ('treasure', tiers capped by the chest), lair claims ('nest_boss', chance from
 * atlas.ts lairReward evoScrollChance), dungeon boss contributors (+EVO_SCROLL_FLOOR_BONUS × floor), the world boss.
 */
export const EVO_SCROLL_DROPS: Record<'treasure' | 'nest_boss' | 'dungeon_boss' | 'world_boss', { chance: number; tiers: TierWeights }> = {
  treasure: { chance: 0.03, tiers: { D: 100 } },
  nest_boss: { chance: 0.06, tiers: { D: 85, A: 15 } },
  dungeon_boss: { chance: 0.06, tiers: { D: 70, A: 30 } },
  world_boss: { chance: 0.2, tiers: { D: 40, A: 60 } },
};
export const EVO_SCROLL_FLOOR_BONUS = 0.01;
/** Chance that a dropped evolution scroll is one the receiver's current class can use (if any). */
export const EVO_PREFER_OWN = 0.6;

/** Evolution scroll shop (base coins each; trader stock). */
export const EVO_SCROLL_SHOP: Partial<Record<EvoScrollClass, number>> = { hunter: 800, gatherer: 800 };

/**
 * An evolution scroll class of `tier` (the next lower tier that has one), leaning EVO_PREFER_OWN of the time to
 * evolutions from `cls`; null if none.
 */
export function pickEvoScrollClass(tier: Tier, cls: ClassId | null, rand: () => number = Math.random): ClassId | null {
  for (let i = tierIndex(tier); i >= 0; i--) {
    const pool = EVO_SCROLL_CLASSES.filter((c) => CLASSES[c].tier === TIER_IDS[i] && CLASSES[c].enabled !== false);
    if (!pool.length) continue;
    const own = pool.filter((c) => evolutionTo(c)?.from.includes(cls as ClassId));
    const list = own.length && rand() < EVO_PREFER_OWN ? own : pool;
    return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  }
  return null;
}

/** Rolls `rule` (no chance check): the scroll item or null. */
export function rollEvoScroll(tiers: TierWeights, cls: ClassId | null, rand: () => number = Math.random): ItemId | null {
  const c = pickEvoScrollClass(rollTier(tiers, rand), cls, rand);
  return c ? EVO_SCROLLS[c as EvoScrollClass] : null;
}

/** All class ids (re-export convenience for the UI tree). */
export const EVOLUTION_TREE_ORDER: ClassId[] = CLASS_IDS;
