/**
 * Player power (sức mạnh nhân vật): the ONE place where class path, level, attributes, item rarity and affixes turn into combat numbers.
 * combat.ts applies them per hit, each modifier exactly once. Server and client compute the same from the same inputs.
 *
 * Layers (each counted once):
 * - Talents (progression.ts talentEffects): strength = HitInputs.strengthMult, agility = TalentEffects.cooldownMult, toughness =
 *   damageTakenMult, vitality / endurance = flat max hp / stamina.
 * - PassiveMods (shared/class/types.ts), all ADDED UP: passive of every class in the path × rankPassiveMult, ascensions, the class
 *   resource (per point × points held), auras of friendly minions. PowerStats.mods keeps the sum: whatever has no field of its own
 *   (minions, gathering, sustain, …) is read from there.
 * - Attributes: ATTR_SCALING, on top of the rank bonus and mastery points.
 * - Rank traits (awakening.ts traitMods).
 * - Items: weapon base × rarity × upgrade (combat.ts), gear atk / def × rarity × upgrade (gear.ts), affixes.
 * - Statuses (status.ts), conditional passives (PowerStats.when, whenMult): applied per hit by the server.
 *
 * Diminishing returns: chances and speeds use dr(x, k) = x / (x + k); damage and hp are linear per point. withPower folds the max hp /
 * stamina / regen / attack-speed / damage-taken parts into TalentEffects.
 */
import { attrPointsForLevel, totalAttrs } from './classes';
import { masteryBonus, rankAttrBonus, rankPassiveMult, traitMods } from './awakening';
import { ASCENSION, CLASSES, CLASS_TUNE, currentClass, type ClassId, type ClassPath, type DamageWhen, type PassiveDef, type PassiveMods, type ResourceDef } from './class';
import { COMBAT } from './combat';
import type { WeaponCat } from './equipment';
import { usableSlot } from './eqslot';
import { wornActive } from './gear';
import { affixAttrs, sumAffixes } from './rarity';
import type { TalentEffects } from './progression';
import type { Tier } from './tiers';
import type { Attrs, Equipment, MonsterKind, Slot, StatusId } from './types';

/** What one attribute point does (power.ts reads only this table). */
export const ATTR_SCALING = {
  /** Melee damage + per STR. */
  strMelee: 0.015,
  /** Ranged damage + per AGI. */
  agiRanged: 0.012,
  /** Crit chance + agiCritMax × dr(AGI, agiCritK). */
  agiCritMax: 0.2,
  agiCritK: 120,
  /** Attack cooldown × (1 − agiSpeedMax × dr(AGI, agiSpeedK)). */
  agiSpeedMax: 0.3,
  agiSpeedK: 100,
  /** Move speed × (1 + agiMoveMax × dr(AGI, agiMoveK)). */
  agiMoveMax: 0.1,
  agiMoveK: 80,
  /** Max hp × (1 + vitHp × VIT). */
  vitHp: 0.025,
  /** Magic damage + per INT. */
  intMagic: 0.02,
  /** Healing + per INT. */
  intHeal: 0.015,
  /** Magic skill cooldowns × (1 − intCdMax × dr(INT, intCdK)). */
  intCdMax: 0.25,
  intCdK: 120,
  /** Max stamina × (1 + endStamina × END). */
  endStamina: 0.025,
  /** Stamina regen + per END. */
  endRegen: 0.02,
  /** Defense points per END. */
  endDef: 0.5,
} as const;

/** Monster kinds DamageWhen 'beast' and 'undead' count (and extra meat / hide of beast hunters). */
export const BEAST_KINDS: MonsterKind[] = ['wolf', 'corrupted_wolf', 'poison_crawler', 'deer'];
export const UNDEAD_KINDS: MonsterKind[] = ['zombie', 'brute', 'skeleton', 'necromancer', 'nest_lord', 'dungeon_lord'];

/** Attack cooldown never goes below this fraction of the weapon's (talent, AGI, passives, rage and haste together). */
export const MIN_COOLDOWN_MULT = 0.45;
/** Limits of summed passives. */
export const BLOCK_MAX = 0.5;
export const SKILL_CD_MIN = 0.5;
export const PASSIVE_TAKEN_MIN = 0.45;
/** Damage of a weapon kind the class may not use (ClassSpec.forbidden) × this. */
export const FORBIDDEN_WEAPON_MULT = 0.5;

export function dr(x: number, k: number): number {
  return x <= 0 ? 0 : x / (x + k);
}

export type DamageType = 'melee' | 'ranged' | 'magic';

export function addMods(into: PassiveMods, m: PassiveMods | undefined, k = 1): PassiveMods {
  if (m) for (const key of Object.keys(m) as (keyof PassiveMods)[]) into[key] = (into[key] ?? 0) + m[key]! * k;
  return into;
}

/** The class mechanic of a path: the one of the latest class that defines it, raised by resourceMods of the classes after it. */
export function resourceOf(path: ClassPath): ResourceDef | null {
  let r: ResourceDef | null = null;
  for (const id of path) {
    const c = CLASSES[id];
    if (!c) continue;
    if (c.resource) r = { ...c.resource, gain: { ...c.resource.gain }, per: { ...c.resource.per } };
    if (r && c.resourceMods) {
      r.max += c.resourceMods.max ?? 0;
      addMods(r.per!, c.resourceMods.per);
      for (const [k, v] of Object.entries(c.resourceMods.gain ?? {}) as [keyof ResourceDef['gain'], number][]) r.gain[k] = (r.gain[k] ?? 0) + v;
    }
  }
  return r;
}

export interface PowerStats {
  cls: ClassId | null;
  attrs: Attrs;
  /** Unspent attribute points. */
  attrPoints: number;
  /** Damage multiplier per type (passives × attributes). */
  meleeMult: number;
  rangedMult: number;
  magicMult: number;
  /** Added to the weapon's crit chance; COMBAT.maxCritChance still caps the total. */
  critBonus: number;
  /** Damage × this on a crit. */
  critMult: number;
  /** Weapon cooldown × this; combined with the agility talent in withPower, floored at MIN_COOLDOWN_MULT. */
  attackSpeedMult: number;
  /** Cooldown × this for every skill, and further × magicCdMult for magic ones. */
  skillCdMult: number;
  magicCdMult: number;
  /** Skill damage × this (not normal hits). */
  skillDmgMult: number;
  /** Total defense points: damage taken × 100 / (100 + def). */
  def: number;
  /** Gear attack points: damage × (1 + atk / 100). */
  atk: number;
  /** Armor penetration points. */
  pen: number;
  /** Healing done × this (skills, regen statuses cast by this player). */
  healMult: number;
  /** Move speed × this. The server's movement check uses it too. */
  moveMult: number;
  maxHpMult: number;
  /** Flat max hp from worn gear, added after maxHpMult. */
  maxHpFlat: number;
  maxStaminaMult: number;
  staminaRegenMult: number;
  /** Damage taken × this. */
  takenMult: number;
  /** Skill stamina × this. */
  skillStaminaMult: number;
  /** Extra range of bows, crossbows and thrown skills. */
  rangeBonus: number;
  /** Chance to block (needs a shield or a two-handed melee weapon: the server checks). */
  block: number;
  /** Every passive added up (see the header). */
  mods: PassiveMods;
  /** Conditional damage of all passives, rank applied. */
  when: DamageWhen[];
  /** onHit / onCrit / onLow of all passives. */
  procs: Pick<PassiveDef, 'onHit' | 'onCrit' | 'onLow'>[];
  resource: ResourceDef | null;
  /** One number for the UI ("Lực chiến"); not used by any rule. */
  rating: number;
}

export interface PowerInputs {
  /** Class path (basic first … current last), [] = Survivor. */
  line: ClassPath;
  /** Ascensions taken. */
  asc?: readonly string[];
  level: number;
  rank?: Tier | null;
  /** Mastery LEVEL (masteryBonus attribute points); missing = 0. */
  mastery?: number;
  /** Points of the class resource held right now (whole points count). */
  res?: number;
  /** Extra passives: auras of minions near (MinionSpec.aura.mods). */
  extra?: readonly PassiveMods[];
  /** Allocated attribute points. */
  alloc: Partial<Attrs>;
  equip: Equipment | null | undefined;
  /** The held inventory slot (its affixes count while held). */
  held: Slot | null | undefined;
  /** Gear atk / def from gearStats (rarity and upgrades included). */
  gearAtk: number;
  gearDef: number;
  /** Gear hp points (gearStats hp); missing = 0. */
  gearHp?: number;
}

const scaleWhen = (w: DamageWhen, k: number): DamageWhen => (w.when === 'crowd' ? { ...w, per: w.per * k, max: w.max * k } : { ...w, bonus: w.bonus * k });

export function computePower(i: PowerInputs): PowerStats {
  const S = ATTR_SCALING;
  // Broken or too-high-level pieces give no affixes either (2026-12-21).
  const slots: (Slot | null | undefined)[] = [usableSlot(i.held, i.level), ...Object.values(wornActive(i.equip, { level: i.level, held: i.held }))];
  const aff = sumAffixes(slots);
  const cls = currentClass(i.line)?.id ?? null;
  const asc = i.asc ?? [];
  const rank = cls ? (i.rank ?? null) : null;
  const pm = rankPassiveMult(rank);
  const tr = traitMods(i.line, rank);

  const M: PassiveMods = {};
  const when: DamageWhen[] = [];
  const procs: PowerStats['procs'] = [];
  const take = (p: PassiveDef | undefined, k: number): void => {
    if (!p) return;
    addMods(M, p.mods, k);
    for (const w of p.damage ?? []) when.push(scaleWhen(w, k));
    if (p.onHit || p.onCrit || p.onLow) procs.push({ onHit: p.onHit, onCrit: p.onCrit, onLow: p.onLow });
  };
  for (const c of i.line) take(CLASSES[c]?.passive, pm);
  for (const x of asc) take(ASCENSION[x]?.passive, 1);
  const tune = cls ? (CLASS_TUNE[cls] ?? 0) : 0;
  if (tune) addMods(M, { skillDmg: tune, minionDmg: tune });
  const resource = resourceOf(i.line);
  if (resource) addMods(M, resource.per, Math.min(resource.max, Math.floor(i.res ?? 0)));
  for (const e of i.extra ?? []) addMods(M, e);
  const m = (k: keyof PassiveMods): number => M[k] ?? 0;

  const a = totalAttrs(i.line, i.level, i.alloc, affixAttrs(aff), asc);
  const rb = rankAttrBonus(cls, rank);
  for (const id of Object.keys(a) as (keyof Attrs)[]) a[id] += rb[id];
  const spent = Object.values(i.alloc).reduce((n, v) => n + Math.max(0, Math.floor(v ?? 0)), 0);
  const dmg = (k: 'melee' | 'ranged' | 'magic'): number => Math.max(0.2, 1 + m('all') + m(k));

  const out: PowerStats = {
    cls,
    attrs: a,
    attrPoints: Math.max(0, attrPointsForLevel(i.level) + masteryBonus(i.mastery ?? 0).attrPoints - spent),
    meleeMult: (1 + S.strMelee * a.str) * dmg('melee'),
    rangedMult: (1 + S.agiRanged * a.agi) * dmg('ranged'),
    magicMult: (1 + S.intMagic * a.int) * dmg('magic'),
    critBonus: S.agiCritMax * dr(a.agi, S.agiCritK) + m('crit') + tr.crit + (aff.crit ?? 0) / 100,
    critMult: COMBAT.critMult + (aff.critDmg ?? 0) / 100 + m('critDmg') + tr.critDmg,
    attackSpeedMult: (1 - S.agiSpeedMax * dr(a.agi, S.agiSpeedK)) / Math.max(0.5, 1 + m('atkSpeed')),
    skillCdMult: Math.max(SKILL_CD_MIN, 1 - m('skillCd')),
    magicCdMult: (1 - S.intCdMax * dr(a.int, S.intCdK)) * tr.magicCd,
    skillDmgMult: Math.max(0.2, 1 + m('skillDmg')),
    def: Math.max(0, (i.gearDef + (aff.def ?? 0) + S.endDef * a.end + m('def')) * (1 + m('defMult')) + tr.def),
    atk: i.gearAtk + (aff.atk ?? 0),
    pen: (aff.pen ?? 0) + m('pen'),
    healMult: (1 + S.intHeal * a.int + (aff.heal ?? 0) / 100) * Math.max(0.2, 1 + m('heal')) * (1 + tr.heal),
    moveMult: (1 + S.agiMoveMax * dr(a.agi, S.agiMoveK)) * Math.max(0.6, 1 + m('move')) * (1 + tr.move),
    maxHpMult: (1 + S.vitHp * a.vit) * Math.max(0.4, 1 + m('maxHp')),
    maxHpFlat: Math.max(0, i.gearHp ?? 0),
    maxStaminaMult: (1 + S.endStamina * a.end) * Math.max(0.4, 1 + m('maxStamina')),
    staminaRegenMult: (1 + S.endRegen * a.end) * Math.max(0.3, 1 + m('staminaRegen')),
    takenMult: Math.max(PASSIVE_TAKEN_MIN, 1 - m('guard')) * tr.taken,
    skillStaminaMult: Math.max(0.3, 1 - m('skillStamina')) * tr.skillStamina,
    rangeBonus: m('range') + tr.range,
    block: Math.max(0, Math.min(BLOCK_MAX, m('block'))),
    mods: M,
    when,
    procs,
    resource,
    rating: 0,
  };
  out.rating = powerRating(out, i.level);
  return out;
}

/** Damage multiplier of type `t`. */
export function typeMult(p: PowerStats, t: DamageType): number {
  return t === 'melee' ? p.meleeMult : t === 'ranged' ? p.rangedMult : p.magicMult;
}

/** The current class may not use this weapon kind (its damage × FORBIDDEN_WEAPON_MULT). */
export function weaponForbidden(path: ClassPath, cat: WeaponCat | null): boolean {
  return !!cat && !!currentClass(path)?.forbidden?.includes(cat);
}

/** What the conditions of DamageWhen look at, for one hit. Functions are only called when a passive asks. */
export interface WhenCtx {
  target?: { kind: MonsterKind; hpFrac: number; boss: boolean; dist: number; has(s: StatusId): boolean; behind(): boolean };
  ownHpFrac: number;
  night: boolean;
  stillSec: number;
  minions: number;
  /** Living monsters within r tiles of the player. */
  near(r: number): number;
}
/** Damage multiplier of the conditional passives (1 + sum of the bonuses whose condition holds). */
export function whenMult(list: readonly DamageWhen[], c: WhenCtx): number {
  let b = 0;
  const t = c.target;
  for (const w of list) {
    switch (w.when) {
      case 'targetStatus': if (t?.has(w.status)) b += w.bonus; break;
      case 'targetFull': if (t && t.hpFrac >= 0.999) b += w.bonus; break;
      case 'targetLow': if (t && t.hpFrac < w.below) b += w.bonus; break;
      case 'boss': if (t?.boss) b += w.bonus; break;
      case 'beast': if (t && BEAST_KINDS.includes(t.kind)) b += w.bonus; break;
      case 'undead': if (t && UNDEAD_KINDS.includes(t.kind)) b += w.bonus; break;
      case 'ownMissingHp': b += w.bonus * Math.max(0, Math.min(1, 1 - c.ownHpFrac)); break;
      case 'ownFull': if (c.ownHpFrac >= 0.999) b += w.bonus; break;
      case 'crowd': b += Math.min(w.max, w.per * Math.max(0, c.near(w.radius) - 1)); break;
      case 'alone': if (c.near(5) === 1) b += w.bonus; break;
      case 'night': if (c.night) b += w.bonus; break;
      case 'far': if (t && t.dist >= w.tiles) b += w.bonus; break;
      case 'still': if (c.stillSec >= w.sec) b += w.bonus; break;
      case 'behind': if (t?.behind()) b += w.bonus; break;
      case 'perMinion': b += w.bonus * c.minions; break;
    }
  }
  return Math.max(0.2, 1 + b);
}

/**
 * Talent effects with the power folded in: max hp / stamina × attribute multipliers, stamina regen, attack speed
 * (floored at MIN_COOLDOWN_MULT together with the agility talent), damage taken × passives (floored at 0.3).
 * Damage multipliers stay separate (combat.ts applies them per hit).
 */
export function withPower(eff: TalentEffects, p: PowerStats): TalentEffects {
  return {
    ...eff,
    maxHp: Math.round(eff.maxHp * p.maxHpMult) + p.maxHpFlat,
    maxStamina: Math.round(eff.maxStamina * p.maxStaminaMult),
    staminaRegenMult: eff.staminaRegenMult * p.staminaRegenMult,
    cooldownMult: Math.max(MIN_COOLDOWN_MULT, eff.cooldownMult * p.attackSpeedMult),
    damageTakenMult: Math.max(0.3, eff.damageTakenMult * p.takenMult),
  };
}

/** Rough combat rating for the UI: offense × defense, scaled to read like "1 234". */
export function powerRating(p: PowerStats, level: number): number {
  const off = Math.max(p.meleeMult, p.rangedMult, p.magicMult) * (1 + p.atk / 100) * (1 + Math.min(COMBAT.maxCritChance, 0.05 + p.critBonus) * (p.critMult - 1)) / p.attackSpeedMult;
  const defense = p.maxHpMult * (1 + p.def / 100) / p.takenMult;
  return Math.round(100 * Math.sqrt(off * defense) * (1 + 0.1 * Math.max(0, level - 1)));
}
