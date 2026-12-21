/**
 * Growing up: Survivor (levels 1–4) → Class Awakening at level 5 (C2S awaken, one of BASIC_CLASSES, then the two player-spun wheels
 * wheel.ts give the CLASS RANK F..SSS and a talent) → at 15 / 30 / 50 / 75 / 100 one step further along the class tree (C2S evolve):
 * a new class or an ASCENSION of the line (shared/class/index.ts nextChoices). One path per character, never back or sideways.
 *
 * Five separate things, never mixed in the UI: class path (SelfState.line, asc), stage (pathStage), rank (SelfState.rank; evolving
 * keeps it), character level, class mastery (SelfState.mastery, kept).
 *
 * What a step needs (evolveNeeds): character level, mastery, coins and relics, a scroll of the stage (evo_2 / 3 / 4), the CLASS TRIAL
 * (TrialDef: counted by the server since the last step, SelfState.trial) and for rare classes lifetime feats. Rank shortcuts: B+ no
 * materials except coins at stages 2–3; S+ half of every trial; SSS no materials except coins at any stage.
 *
 * Rank effects (RANK_EFFECTS; potential, not a raw damage multiplier): points on the class's two main attributes (rankAttrBonus), class
 * passives × rankPassiveMult, highest skill level, mastery XP, a trait at S and SS (RANK_TRAITS, by line).
 * Mastery: 1..MASTERY_MAX, +1 attribute point per 2 levels.
 */
import { milestoneSkillLevel } from './milestones';
import { ATTR_IDS, FEAT_NAMES, emptyAttrs, type Feats } from './classes';
import {
  ASCENSION, CLASSES, NEXT_CLASSES, STAGE_LEVEL, STAGE_NEEDS, classNeeds, currentClass, nextChoices, pathLine, pathStage,
  type ClassId, type ClassPath, type ClassStage, type EvoScrollId, type EvolveChoice, type EvolveNeeds, type FeatId, type LineId, type TrialKind,
} from './class';
import { TIER_IDS, tierIndex, type Tier } from './tiers';
import type { Attrs, ItemId } from './types';

export const AWAKEN_LEVEL = STAGE_LEVEL[1];

export const EVO_SCROLL_STAGES = [2, 3, 4] as const;
export type EvoScrollStage = (typeof EVO_SCROLL_STAGES)[number];
export function evoScrollItem(stage: EvoScrollStage): EvoScrollId {
  return `evo_${stage}`;
}

// ---------------------------------------------------------------- requirements

/** What a trial counts, in words (n = the amount). */
export const TRIAL_TEXT: Record<TrialKind, { icon: string; text: (n: number) => string }> = {
  kill: { icon: '⚔️', text: (n) => `Hạ ${n} quái` },
  elite: { icon: '🎖️', text: (n) => `Hạ ${n} tinh anh hoặc vô địch` },
  boss: { icon: '👑', text: (n) => `Góp sức hạ ${n} boss` },
  lair: { icon: '🕳️', text: (n) => `Góp sức dọn ${n} ổ quái` },
  crit: { icon: '💥', text: (n) => `Đánh chí mạng ${n} lần` },
  block: { icon: '🛡️', text: (n) => `Đỡ đòn ${n} lần` },
  healed: { icon: '💚', text: (n) => `Hồi ${n} máu cho mình, đồng đội hoặc dân làng` },
  minionKill: { icon: '👻', text: (n) => `Vật triệu hồi hạ ${n} quái` },
  statusKill: { icon: '☠️', text: (n) => `Hạ ${n} quái đang dính hiệu ứng xấu` },
  farKill: { icon: '🏹', text: (n) => `Hạ ${n} quái từ xa (5 ô trở lên)` },
  skillKill: { icon: '✨', text: (n) => `Hạ ${n} quái bằng kỹ năng` },
  nightKill: { icon: '🌙', text: (n) => `Hạ ${n} quái ban đêm` },
  floor: { icon: '🚪', text: (n) => `Tới tầng ${n} hầm ngục` },
};
export const TRIAL_KINDS = Object.keys(TRIAL_TEXT) as TrialKind[];
/** farKill: at least this many tiles away. */
export const FAR_KILL_TILES = 5;
/** Progress of the class trial since the last evolution; every kind is counted, so any choice can be compared. */
export type TrialCounts = Partial<Record<TrialKind, number>>;

function rankAtLeast(rank: Tier | null, min: Tier): boolean {
  return !!rank && tierIndex(rank) >= tierIndex(min);
}

/** Requirements of a step for a character of rank `rank`, shortcuts applied. */
export function evolveNeeds(choice: EvolveChoice, rank: Tier | null): EvolveNeeds {
  const stage: ClassStage = choice.kind === 'class' ? CLASSES[choice.id].stage : ASCENSION[choice.id].stage;
  // Ascensions of stage 4 also ask for the evo_4 scroll: every path pays the same.
  const need = choice.kind === 'class' ? classNeeds(choice.id) : STAGE_NEEDS[stage];
  const out: EvolveNeeds = { ...need, materials: { ...need.materials } };
  if (rankAtLeast(rank, 'SSS') || (rankAtLeast(rank, 'B') && stage <= 3)) out.materials = { coin: need.materials?.coin ?? 0 };
  if (out.trial && rankAtLeast(rank, 'S') && out.trial.kind !== 'floor') out.trial = { ...out.trial, n: Math.ceil(out.trial.n / 2) };
  return out;
}

/** What evolveStatus needs to know about a character (server: the player; client: SelfState). */
export interface EvolutionView {
  line: ClassPath;
  asc: readonly string[];
  level: number;
  rank: Tier | null;
  /** Mastery LEVEL. */
  mastery: number;
  feats: Feats;
  trial: TrialCounts;
  /** How many of an item the bag holds (coin is an item). */
  count(item: ItemId): number;
}

/** One requirement line of the UI. */
export interface NeedLine {
  kind: 'level' | 'mastery' | 'scroll' | 'item' | 'trial' | 'feat';
  icon: string;
  text: string;
  have: number;
  want: number;
  ok: boolean;
}
export interface EvolutionStatus {
  choice: EvolveChoice;
  ok: boolean;
  needs: NeedLine[];
  /** What the step takes from the bag (scroll and materials). */
  cost: Partial<Record<ItemId, number>>;
  /** A hidden class whose lifetime feats are not half done yet: the UI shows "???" and the hint only. */
  secret: boolean;
}

/** Item names and icons for the lines; set by data.ts (no import cycle). */
let itemLabel: (item: ItemId) => { name: string; icon: string } = (item) => ({ name: item, icon: '📦' });
export function setEvolutionItemNames(f: typeof itemLabel): void {
  itemLabel = f;
}

/** Requirement lines of one step (also for a class further up the tree the player only looks at). */
export function evolutionStatusOf(choice: EvolveChoice, v: EvolutionView): EvolutionStatus {
  const n = evolveNeeds(choice, v.rank);
  const needs: NeedLine[] = [];
  const add = (kind: NeedLine['kind'], icon: string, text: string, have: number, want: number): void => {
    needs.push({ kind, icon, text, have: Math.floor(have), want, ok: have >= want });
  };
  add('level', '⭐', `Cấp nhân vật ${n.level}`, v.level, n.level);
  if (n.mastery > 0) add('mastery', '📈', `Thông thạo lớp ${n.mastery}`, v.mastery, n.mastery);
  if (n.trial) add('trial', TRIAL_TEXT[n.trial.kind].icon, TRIAL_TEXT[n.trial.kind].text(n.trial.n), v.trial[n.trial.kind] ?? 0, n.trial.n);
  for (const [id, want] of Object.entries(n.feat ?? {}) as [FeatId, number][]) add('feat', '🏅', FEAT_NAMES[id], v.feats[id] ?? 0, want);
  const cost: Partial<Record<ItemId, number>> = {};
  if (n.scroll) {
    cost[n.scroll] = 1;
    add('scroll', itemLabel(n.scroll).icon, itemLabel(n.scroll).name, v.count(n.scroll), 1);
  }
  for (const [item, want] of Object.entries(n.materials ?? {}) as [ItemId, number][]) {
    if (!(want > 0)) continue;
    cost[item] = (cost[item] ?? 0) + want;
    add('item', itemLabel(item).icon, itemLabel(item).name, v.count(item), want);
  }
  const feats = needs.filter((x) => x.kind === 'feat');
  const secret = choice.kind === 'class' && !!CLASSES[choice.id].hidden && !feats.some((x) => x.have >= x.want / 2);
  return { choice, ok: needs.every((x) => x.ok), needs, cost, secret };
}

/** Status of every step offered now (empty for a Survivor, who awakens instead, and at the end). */
export function evolutionStatus(v: EvolutionView): EvolutionStatus[] {
  return v.line.length ? nextChoices(v.line, v.asc).map((c) => evolutionStatusOf(c, v)) : [];
}

// ---------------------------------------------------------------- paths

/** A path ending at `cls` (the first parent at every step), for admin grants. */
export function pathTo(cls: ClassId): ClassId[] {
  const out: ClassId[] = [cls];
  while (CLASSES[out[0]]?.from.length) out.unshift(CLASSES[out[0]].from[0]);
  return out;
}

/** Cleans a saved path: its longest valid part from the start. */
export function sanitizePath(v: unknown): ClassId[] {
  const out: ClassId[] = [];
  for (const id of Array.isArray(v) ? v : []) {
    const c = typeof id === 'string' ? CLASSES[id] : undefined;
    if (!c || (out.length ? !c.from.includes(out[out.length - 1]) : c.stage !== 1)) break;
    out.push(id);
  }
  return out;
}
/** Cleans saved ascensions: of the path's line, one per stage in order, right after the path's own stage. */
export function sanitizeAscensions(v: unknown, path: ClassPath): string[] {
  const out: string[] = [];
  for (const id of Array.isArray(v) ? v : []) {
    if (typeof id === 'string' && nextChoices(path, out).some((c) => c.kind === 'ascension' && c.id === id)) out.push(id);
  }
  return out;
}
/** Class name with the latest ascension title: "Kiếm vương Kiếm khách". */
export function classTitle(path: ClassPath, asc: readonly string[]): string {
  const cur = currentClass(path);
  const a = ASCENSION[asc[asc.length - 1]];
  return cur ? (a ? `${a.title} ${cur.name}` : cur.name) : '';
}
/** Whether anything further is reachable at all (a next step exists, whatever it needs). */
export function hasNextStep(path: ClassPath, asc: readonly string[]): boolean {
  return pathStage(path, asc) < 6 || NEXT_CLASSES[path[path.length - 1]]?.length > 0;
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

/** The two main attributes of a class (highest growth, then attrs; ATTR_IDS order on ties). */
export function classMainAttrs(cls: ClassId): [keyof Attrs, keyof Attrs] {
  const d = CLASSES[cls];
  const sorted = [...ATTR_IDS].sort((a, b) => d.growth[b] - d.growth[a] || (d.attrs[b] ?? 0) - (d.attrs[a] ?? 0) || ATTR_IDS.indexOf(a) - ATTR_IDS.indexOf(b));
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
  desc: 'Mọi lần tiến hóa chỉ cần xu, không cần di vật và nguyên liệu.',
};

/** Traits per class line. */
export const RANK_TRAITS: Record<LineId, RankTrait[]> = {
  warrior: [
    { id: 'steel_will', minRank: 'S', name: 'Ý chí thép', icon: '🛡️', desc: '+8 thủ.', mods: { def: 8 } },
    { id: 'battle_blood', minRank: 'SS', name: 'Huyết chiến', icon: '🩸', desc: '+5% chí mạng, +15% sát thương chí mạng.', mods: { crit: 0.05, critDmg: 0.15 } },
    LEGEND_TRAIT,
  ],
  archer: [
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

/** Traits of a character with this path and rank (by the line of its first class). */
export function rankTrait(path: ClassPath, rank: Tier | null): RankTrait[] {
  const line = pathLine(path);
  return !rank || !line ? [] : RANK_TRAITS[line].filter((t) => rankAtLeast(rank, t.minRank));
}

/** Sum of the trait modifiers (crit, critDmg, def, range, move added; heal added; magicCd, taken, skillStamina multiplied). */
export function traitMods(line: ClassPath, rank: Tier | null): Required<TraitMods> {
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

// ---------------------------------------------------------------- evolution scroll drops

/**
 * Where evolution scrolls come from (also: town traders sell evo_2, the summoning altar writes all of them, crafting.ts): chance of one,
 * and which stage by weight. Lair claims use atlas.ts lairReward evoScrollChance with nest_boss's stages. The stage the receiver needs
 * next is taken EVO_PREFER_OWN of the time when the source has it.
 */
export type EvoSource = 'treasure' | 'nest_boss' | 'dungeon_boss' | 'world_boss';
export const EVO_SCROLL_DROPS: Record<EvoSource, { chance: number; stages: Partial<Record<EvoScrollStage, number>> }> = {
  treasure: { chance: 0.03, stages: { 2: 100 } },
  nest_boss: { chance: 0.06, stages: { 2: 70, 3: 30 } },
  dungeon_boss: { chance: 0.06, stages: { 2: 45, 3: 40, 4: 15 } },
  world_boss: { chance: 0.2, stages: { 3: 40, 4: 60 } },
};
export const EVO_SCROLL_FLOOR_BONUS = 0.01;
export const EVO_PREFER_OWN = 0.6;
/** Base price of evo_2 at town traders. */
export const EVO_SCROLL_PRICE = 800;

/** The evolution scroll of a source (no chance check). `stage` = the receiver's pathStage. */
export function rollEvoScroll(source: EvoSource, stage: number, rand: () => number = Math.random): EvoScrollId {
  const w = EVO_SCROLL_DROPS[source].stages;
  const next = (stage + 1) as EvoScrollStage;
  if (w[next] && rand() < EVO_PREFER_OWN) return evoScrollItem(next);
  let x = rand() * EVO_SCROLL_STAGES.reduce<number>((n, s) => n + (w[s] ?? 0), 0);
  for (const s of EVO_SCROLL_STAGES) if ((x -= w[s] ?? 0) < 0) return evoScrollItem(s);
  return evoScrollItem(2);
}
