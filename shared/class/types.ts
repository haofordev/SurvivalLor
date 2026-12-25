/**
 * Class system contract (rework phase 3, 2026-12-21). Everything about classes is DATA in shared/class/*.ts:
 * one file per line (warrior, archer, mage, healer, summoner) plus rare.ts; index.ts joins and checks them.
 *
 * Journey: Survivor (1–4) → stage 1 basic (level 5, the awakening) → 2 specialization (15) → 3 advanced (30) → 4 master (50)
 * → 5 elite (75) → 6 ultimate (100). Every step offers several choices; nothing is forced; no way back or sideways.
 * - Stages 1–3 are always a new CLASS. Stage 4 is a new class for the summoner line (its endgame classes). Everywhere else the
 *   stages 4–6 keep the class and choose one ASCENSION (ascension.ts): a title and a perk of the line, three choices each.
 * - Rare branches (rare.ts, `rare` / `hidden`) hang on the same tree with special requirements.
 *
 * What a character has = its whole LINE (basic … current):
 * - skills of every class in the line stay usable; a class may UPGRADE earlier skills (ClassDef.upgrades);
 * - passives of every class in the line are all active (PassiveMods add up; × rankPassiveMult);
 * - the RESOURCE (class mechanic) is the one of the latest class in the line that has one: specializations define it, later
 *   classes may only raise it with `resourceMods`.
 * - minions: MINIONS (minions.ts); summon skills name a unit.
 *
 * No code may test a class id. If a class needs behaviour, it is a field here that the engine reads.
 */
import type { VfxSpec } from '../vfx';
import type { Tier } from '../tiers';
import type { AttrId, Attrs, ItemId, StatusId } from '../types';
import type { WeaponCat } from '../equipment';

export type ClassId = string;
export type SkillId = string;
export type MinionKind = string;
export type LineId = 'warrior' | 'archer' | 'mage' | 'healer' | 'summoner';
export type ClassStage = 1 | 2 | 3 | 4 | 5 | 6;
/** 1..4: stages that are classes of their own. */
export type ClassDefStage = 1 | 2 | 3 | 4;

export const STAGE_LEVEL: Record<ClassStage, number> = { 1: 5, 2: 15, 3: 30, 4: 50, 5: 75, 6: 100 };
export const STAGE_NAMES: Record<ClassStage, string> = { 1: 'Cơ bản', 2: 'Chuyên môn', 3: 'Cao cấp', 4: 'Bậc thầy', 5: 'Tinh anh', 6: 'Tối thượng' };

// ---------------------------------------------------------------- passives

/**
 * Numbers of a passive; every key is optional and all sources ADD UP (class passives of the line × rank, ascensions, resource
 * stacks). Fractions unless said otherwise: 0.1 = +10%.
 */
export interface PassiveMods {
  // damage
  melee?: number;
  ranged?: number;
  magic?: number;
  /** Every damage type. */
  all?: number;
  crit?: number;
  critDmg?: number;
  /** Attack cooldown × 1 / (1 + atkSpeed). */
  atkSpeed?: number;
  /** Armor penetration POINTS. */
  pen?: number;
  /** Bow, crossbow and thrown range, TILES. */
  range?: number;
  /** Skill damage only. */
  skillDmg?: number;
  // defense
  /** Defense POINTS. */
  def?: number;
  /** Defense × (1 + defMult). */
  defMult?: number;
  /** Damage taken × (1 − guard); negative = takes more. */
  guard?: number;
  /** Chance to block a hit: it does BLOCK_TAKEN of its damage; needs a shield or a two-handed melee weapon. */
  block?: number;
  /** Fraction of a taken hit thrown back at the attacker. */
  thorns?: number;
  maxHp?: number;
  maxStamina?: number;
  staminaRegen?: number;
  move?: number;
  // skills
  /** Skill stamina × (1 − skillStamina). */
  skillStamina?: number;
  /** Skill cooldowns × (1 − skillCd). */
  skillCd?: number;
  heal?: number;
  /** Status durations this player puts on monsters. */
  statusDur?: number;
  /** Damage-over-time this player puts on monsters. */
  dot?: number;
  // sustain
  /** Fraction of damage dealt (own hits, not minions) healed; at most LIFESTEAL_CAP of max hp per second. */
  lifesteal?: number;
  /** Fraction of max hp healed per kill. */
  killHeal?: number;
  /** SECONDS taken off every running skill cooldown per kill. */
  killCd?: number;
  // minions
  minionDmg?: number;
  minionHp?: number;
  /** Extra minions of every summon cap (whole number). */
  minionMax?: number;
  minionSec?: number;
  /** Fraction of the owner's damage taken moved to a living minion within 8 tiles. */
  minionShare?: number;
  // world
  /** + gather power, POINTS. */
  gather?: number;
  gatherXp?: number;
  /** Food and medicine heal more. */
  itemHeal?: number;
  /** Sick / infected last less. */
  illness?: number;
  /** Own towers' damage. */
  turret?: number;
  /** Building repair cost less. */
  repair?: number;
  xp?: number;
}

/** Conditional damage: the owner's hits × (1 + bonus) while the condition holds. Several add up. */
export type DamageWhen =
  | { when: 'targetStatus'; status: StatusId; bonus: number }
  | { when: 'targetFull'; bonus: number }
  /** Target below `below` of its max hp. */
  | { when: 'targetLow'; below: number; bonus: number }
  | { when: 'boss'; bonus: number }
  | { when: 'beast'; bonus: number }
  | { when: 'undead'; bonus: number }
  /** Rises in a line from 0 at full own hp to `bonus` at 0. */
  | { when: 'ownMissingHp'; bonus: number }
  | { when: 'ownFull'; bonus: number }
  /** + per monster within `radius` after the first, at most `max`. */
  | { when: 'crowd'; per: number; max: number; radius: number }
  /** Exactly one monster within 5 tiles. */
  | { when: 'alone'; bonus: number }
  | { when: 'night'; bonus: number }
  /** Target at least `tiles` away. */
  | { when: 'far'; tiles: number; bonus: number }
  /** The owner has not moved for `sec`. */
  | { when: 'still'; sec: number; bonus: number }
  | { when: 'behind'; bonus: number }
  /** Per living minion. */
  | { when: 'perMinion'; bonus: number };

export interface PassiveDef {
  name: string;
  icon: string;
  /** Vietnamese, says the numbers at rank F. */
  desc: string;
  mods?: PassiveMods;
  damage?: DamageWhen[];
  /** Status put on a monster by the owner's NORMAL weapon hits. power like SkillStatus (dot: × the hit per second). */
  onHit?: { chance: number; status: StatusId; dur: number; power: number };
  /** Same, on crits only (normal hits and skills). */
  onCrit?: { status: StatusId; dur: number; power: number };
  /** When hp would fall below `below`: a status on the owner, at most once per cd seconds. */
  onLow?: { below: number; status: StatusId; dur: number; power: number; cd: number };
}

// ---------------------------------------------------------------- resource (class mechanic)

/**
 * The mechanic of a branch: one number (0..max) shown on the HUD, filled by what the class does well and either giving a bonus
 * per point or spent by its skills. Same engine for all; the numbers and events make them play differently.
 */
export interface ResourceDef {
  name: string;
  icon: string;
  color: string;
  desc: string;
  max: number;
  /** Points lost per second after `hold` seconds without gaining any; negative = regenerates (mana). */
  decay: number;
  hold?: number;
  /** Starts (and refills after resting out of combat) full: mana, a magazine. */
  startFull?: boolean;
  /** Points per event. hurt: per 10% of max hp lost. still / moving: per second. */
  gain: Partial<Record<'hit' | 'crit' | 'kill' | 'hurt' | 'block' | 'skill' | 'heal' | 'still' | 'moving' | 'minionHit' | 'minionDeath' | 'dodge' | 'statusTick', number>>;
  /** Bonuses per point held right now. */
  per?: PassiveMods;
  /** At max: a status on the owner and / or every point is spent for a burst around the owner (× weapon hit). */
  onFull?: { status?: { id: StatusId; dur: number; power: number }; burst?: { mult: number; radius: number; fx?: SkillFx; status?: { id: StatusId; dur: number; power: number } }; keep?: boolean };
  /** Loses every point when hit (combo). */
  lostWhenHit?: boolean;
}

// ---------------------------------------------------------------- skills

/** Per-rank table (3 rows) or one number: skill() (build.ts) spreads it with the usual growth. */
export type Ranks = number | number[];

/**
 * Where a skill lands. enemy: one monster (0 range = weapon reach). around: every monster within radius of the caster.
 * direction: line / fan. point: area at the aim point. self. dash: move up to `dash`, then selfStatus (and, with mult, hits
 * everything crossed). aura: caster and players within radius. minions: only acts on the caster's minions (`minion`).
 */
export type SkillTarget = 'enemy' | 'around' | 'direction' | 'point' | 'self' | 'dash' | 'aura' | 'minions';
export type SkillKind = 'active' | 'ultimate' | 'utility';

export interface SkillStatusIn {
  id: StatusId;
  dur: Ranks;
  /** dot / hot: × the hit (or × max hp for regen) per second; else the strength. */
  power: Ranks;
}

export interface SkillSpec {
  id: SkillId;
  /** Owning class id, or 'common'. */
  tree: ClassId | 'common';
  name: string;
  icon: string;
  desc: string;
  tier: Tier;
  kind: SkillKind;
  hidden?: boolean;
  enabled?: boolean;
  /** Character level to learn it. */
  unlockLevel: number;
  needs?: 'melee' | 'bow' | 'staff' | null;
  target: SkillTarget;
  /** weapon: whatever type the held weapon is (skills that work with anything). */
  dmgType?: 'melee' | 'ranged' | 'magic' | 'weapon';
  range?: number;
  cooldown: Ranks;
  stamina: Ranks;
  /** Damage × weapon hit (magic without a magic weapon: MAGIC_BASE_DAMAGE). Missing = no damage. */
  mult?: Ranks;
  ammo?: Ranks;
  radius?: Ranks;
  pierce?: Ranks;
  pierceFalloff?: number;
  arrows?: Ranks;
  spreadDeg?: number;
  bossMult?: number;
  executeBelow?: number;
  executeMult?: number;
  heal?: Ranks;
  restore?: Ranks;
  dash?: Ranks;
  status?: SkillStatusIn;
  selfStatus?: SkillStatusIn;
  cleanse?: boolean;
  allies?: boolean;
  castMs?: number;
  // ---- new in phase 3
  /** Ignores monster armor. */
  ignoreArmor?: boolean;
  /** Tiles pushed away; negative = pulled toward the caster (point skills: toward the point). */
  push?: number;
  /** Several hits in a row, `gap` seconds apart (default 0.15): flurries, channelled blasts. */
  hits?: Ranks;
  gap?: number;
  /** After the first target the damage jumps to `n` more monsters within `range` tiles, each × falloff. */
  chain?: { n: Ranks; range: number; falloff: number };
  /** Lasting ground area at the point (or on the caster when target is 'around' / 'aura'): the effect repeats every `every` s for `dur` s. mult, heal and status apply per pulse. */
  zone?: { dur: Ranks; every: number; follow?: boolean };
  /** Hidden trap at the point: triggers once when a monster steps within radius, waits at most `sec`. */
  trap?: { sec: number; max?: number };
  /** Absorb shield, fraction of the target's max hp (caster, or players of an aura / allies area), for `sec`. */
  shield?: { frac: Ranks; sec: number };
  /** Fraction of the damage dealt healed (not capped by LIFESTEAL_CAP). */
  leech?: Ranks;
  /** Extra against monsters with a status; consume removes it (detonate). */
  versus?: { status: StatusId; mult: number; consume?: boolean };
  /** Resource points gained by casting. */
  gain?: number;
  /** Resource points needed and taken; 'all' takes everything (at least 1). perPoint: damage / heal × (1 + perPoint × points taken). */
  spend?: { points: number | 'all'; perPoint?: number };
  /** Hp cost, fraction of max hp (never kills: refused below cost + 5%). */
  hpCost?: Ranks;
  /** Next normal hit within 6 s: × mult, and status. */
  empower?: { mult: Ranks; status?: SkillStatusIn };
  summon?: { unit: MinionKind; count: Ranks; /** Seconds it stays; 0 = until it dies or is replaced. */ sec: Ranks };
  /**
   * recall: minions jump to the caster and heal `heal`; command: toggles attack / defend; empower: minions get selfStatus;
   * sacrifice: the nearest minion explodes (mult, radius) or heals the caster (heal); mark: they all attack the target.
   */
  minion?: 'recall' | 'command' | 'empower' | 'sacrifice' | 'mark';
  /** How the effect travels and looks, where it differs from what vfxOf (shared/vfx.ts) works out. */
  vfx?: Partial<VfxSpec>;
  /** Visual effect family (client): colour and shape of the cast. Missing = from dmgType. */
  fx?: SkillFx;
}
export type SkillFx =
  | 'slash' | 'blood' | 'steel' | 'holy' | 'arrow' | 'shadow' | 'fire' | 'ice' | 'lightning' | 'earth' | 'arcane' | 'nature' | 'poison' | 'spirit' | 'bone' | 'demon' | 'wind' | 'star' | 'potion';

/** A later class makes an earlier skill of its line better. */
export interface SkillUpgrade {
  skill: SkillId;
  /** Damage and heal ×. */
  mult?: number;
  /** Cooldown ×. */
  cd?: number;
  radius?: number;
  /** Extra summoned units / arrows / pierced targets / chain jumps. */
  extra?: number;
  /** Status it now also puts on the targets. */
  status?: SkillStatusIn;
  /** Short Vietnamese: what changes. */
  desc: string;
}

// ---------------------------------------------------------------- requirements

/** What a class quest (thử thách lớp) counts since the current class was reached. */
export type TrialKind = 'kill' | 'elite' | 'boss' | 'lair' | 'crit' | 'block' | 'healed' | 'minionKill' | 'statusKill' | 'farKill' | 'skillKill' | 'nightKill' | 'floor';
export interface TrialDef {
  kind: TrialKind;
  /** healed: hit points; floor: dungeon floor reached; else a count. */
  n: number;
}
export type FeatId = 'deepestFloor' | 'trees' | 'fogBloodMoon' | 'walked' | 'biomes' | 'ores' | 'repairs' | 'elites';

export interface EvolveNeeds {
  level: number;
  mastery: number;
  /** Consumed. */
  scroll?: ItemId;
  materials?: Partial<Record<ItemId, number>>;
  /** Class quest. */
  trial?: TrialDef;
  /** Lifetime feats (rare branches). */
  feat?: Partial<Record<FeatId, number>>;
}

// ---------------------------------------------------------------- classes

export interface ClassSpec {
  id: ClassId;
  line: LineId;
  stage: ClassDefStage;
  /** Classes it evolves from (empty = basic). */
  from: ClassId[];
  /** Vietnamese name; en = the English name of the request. */
  name: string;
  en: string;
  icon: string;
  color: string;
  role: string;
  /** What it does, one or two sentences. */
  desc: string;
  /** Lore, one or two sentences. */
  lore: string;
  strengths: string[];
  weaknesses: string[];
  /** Weapons and gear it is made for (advice; nothing is forbidden except `forbidden`). */
  weapons: WeaponCat[];
  gear: string;
  /** Weapon kinds whose damage is halved for this class (equipment restriction). */
  forbidden?: WeaponCat[];
  /** Attributes added on reaching the class (stage 1: the base, sum 25). Stages 2–4: sum 4 / 5 / 6. */
  attrs: Partial<Attrs>;
  /** Growth per level while this is the current class (sum 2 / 2.2 / 2.4 / 2.6 by stage). */
  growth: Attrs;
  passive: PassiveDef;
  /** The branch's mechanic (stage 2 always; stage 1 optional). */
  resource?: ResourceDef;
  /** Raises the inherited mechanic (stage 3–4). */
  resourceMods?: { max?: number; per?: PassiveMods; gain?: ResourceDef['gain'] };
  /** Learned free on reaching the class (level 1). Stage 1: all four basic skills. */
  starts: SkillId[];
  /** Every skill of the class (starts included), in order; the last of a stage-2 class is its ultimate. */
  skills: SkillId[];
  upgrades?: SkillUpgrade[];
  /** Given on reaching the class, each unless owned. */
  starter?: ItemId[];
  starterArrows?: number;
  /** Overrides of the stage's default requirements (STAGE_NEEDS). */
  needs?: Partial<EvolveNeeds>;
  /** Shown in the tree with a hint only, until its needs are nearly met. */
  hidden?: boolean;
  rare?: boolean;
  hint?: string;
  enabled?: boolean;
  /** Character art: silhouette family + colours + parts (client). */
  art: ClassArt;
}

/** Outfit recipe the client draws: no per-class drawing code. */
export interface ClassArt {
  body: 'plate' | 'mail' | 'leather' | 'robe' | 'fur' | 'cloth' | 'bone';
  main: string;
  trim: string;
  /** Head piece. */
  head: 'none' | 'helm' | 'fullhelm' | 'hood' | 'hat' | 'crown' | 'horns' | 'circlet' | 'mask' | 'antlers' | 'feather' | 'skull' | 'halo';
  back?: 'none' | 'cape' | 'quiver' | 'wings' | 'bones' | 'crystals' | 'scroll';
  shoulders?: 'none' | 'small' | 'big' | 'spikes';
  /** Glow / particles around the character. */
  aura?: SkillFx;
}

// ---------------------------------------------------------------- minions

export interface MinionSpec {
  id: MinionKind;
  name: string;
  icon: string;
  desc: string;
  role: 'melee' | 'ranged' | 'tank' | 'support' | 'bomber';
  /** Fraction of the owner's max hp. */
  hp: number;
  /** What `dmg` and `death.mult` scale with: the owner's magic hit (default) or normal weapon hit. */
  scale?: 'magic' | 'weapon';
  /** × the owner's hit (`scale`) per attack (support: × heal amount, fraction of max hp, on the most hurt ally). */
  dmg: number;
  cooldown: number;
  range: number;
  speed: number;
  radius: number;
  /** Not hit by melee monsters, crosses water and walls. */
  flying?: boolean;
  /** Monsters within this many tiles attack it first. */
  taunt?: number;
  /** Fraction less damage taken. */
  armor?: number;
  onHit?: { status: StatusId; dur: number; power: number; chance?: number };
  /** Hits every monster within this radius of the target. */
  splash?: number;
  /** Explodes on death: × owner's magic hit, radius. */
  death?: { mult: number; radius: number; status?: { id: StatusId; dur: number; power: number } };
  /** Players within r of it get this (PassiveMods). */
  aura?: { r: number; mods: PassiveMods };
  /** Upkeep: fraction of the owner's max hp per second (demons); below 15% hp it stops and the demon leaves. */
  upkeep?: number;
  /** Counts as this many in the owner's cap. */
  slots: number;
  /** Highest number of this kind alive at once (before minionMax). */
  cap: number;
  art: { shape: 'wisp' | 'wolf' | 'bear' | 'bird' | 'dragon' | 'skeleton' | 'golem' | 'demon' | 'elemental' | 'spirit' | 'plant' | 'boar'; color: string; glow?: string; scale: number };
}

/** Slots of minions a player can have at once: 3 for the summoner line's basic class … (PassiveMods.minionMax adds). */
export const MINION_BASE_SLOTS = 3;
export const MINION_HARD_CAP = 12;
export const BLOCK_TAKEN = 0.4;
export const LIFESTEAL_CAP = 0.04;

// ---------------------------------------------------------------- ascensions (stages 4–6)

export interface AscensionDef {
  id: string;
  line: LineId;
  stage: 4 | 5 | 6;
  /** Title put before the class name: "Kiếm vương". */
  title: string;
  name: string;
  icon: string;
  desc: string;
  passive: PassiveDef;
  attrs: Partial<Record<AttrId, number>>;
  /** The skill bar's first ultimate gets this too. */
  ultimate?: { mult?: number; cd?: number };
}
