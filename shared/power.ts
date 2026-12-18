/**
 * Player power (sức mạnh nhân vật), RPG overhaul 2026-12-18: the ONE place where class, level, attributes, item rarity
 * and affixes turn into combat numbers. combat.ts then applies them per hit, each modifier exactly once.
 *
 * Layers (each counted once):
 * - Talents (progression.ts talentEffects): unchanged; strength talent = HitInputs.strengthMult, agility talent =
 *   TalentEffects.cooldownMult, toughness = damageTakenMult, vitality / endurance = flat max hp / stamina.
 * - Class + attributes (this file, computePower): per damage type multipliers (melee / ranged / magic), crit chance and
 *   crit damage, attack speed, defense, armor penetration, healing, max hp / stamina multipliers, move speed.
 * - Items: weapon base × rarity × upgrade (combat.ts weaponStats + slot), gear atk / def × rarity × upgrade (gear.ts),
 *   affixes (rarity.ts) feed attributes (here) and crit / critDmg / pen / heal / atk / def (here).
 * - Statuses (status.ts): rage, marked, guard / iron, applied per hit in combat.ts.
 *
 * Diminishing returns: chances and speeds use dr(x, k) = x / (x + k) (never reaching the max); damage and hp are
 * linear per point (their cost is the points spent elsewhere). withPower folds the max hp / stamina / regen /
 * attack-speed / damage-taken parts into TalentEffects, so server code that reads eff keeps working.
 */
import { attrPointsForLevel, totalAttrs } from './classes';
import { COMBAT } from './combat';
import { affixAttrs, sumAffixes } from './rarity';
import type { TalentEffects } from './progression';
import type { Attrs, ClassId, Equipment, Slot } from './types';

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

/** Class passives (numbers for CLASSES[c].passive). */
export const CLASS_PASSIVES = {
  warrior: { melee: 0.15, crowdPer: 0.05, crowdMax: 0.2, crowdRadius: 3 },
  ranger: { ranged: 0.15, crit: 0.1, range: 1.5, markBonus: 0.15 },
  guardian: { defMult: 1.25, defFlat: 10, taken: 0.9 },
  druid: { heal: 1.25, magic: 0.15, skillStamina: 0.8 },
} as const;

/** Attack cooldown never goes below this fraction of the weapon's (talent and AGI and rage together). */
export const MIN_COOLDOWN_MULT = 0.45;

export function dr(x: number, k: number): number {
  return x <= 0 ? 0 : x / (x + k);
}

export type DamageType = 'melee' | 'ranged' | 'magic';

export interface PowerStats {
  cls: ClassId | null;
  attrs: Attrs;
  /** Unspent attribute points. */
  attrPoints: number;
  /** Damage multiplier per type (class passive × attributes). */
  meleeMult: number;
  rangedMult: number;
  magicMult: number;
  /** Added to the weapon's crit chance (AGI, ranger passive, crit affixes); COMBAT.maxCritChance still caps the total. */
  critBonus: number;
  /** Damage × this on a crit (COMBAT.critMult + critDmg affixes). */
  critMult: number;
  /** Weapon cooldown × this (AGI); combined with the agility talent in withPower, floored at MIN_COOLDOWN_MULT. */
  attackSpeedMult: number;
  /** Cooldown × this for magic (druid) skills (INT). */
  magicCdMult: number;
  /** Total defense points: (gear def + def affixes + END) × guardian, + guardian flat. Used as 100 / (100 + def). */
  def: number;
  /** Gear attack points (gear atk + atk affixes): damage × (1 + atk / 100). */
  atk: number;
  /** Armor penetration points: ignores that much monster armor. */
  pen: number;
  /** Healing done × this (skills, regen statuses cast by this player). */
  healMult: number;
  /** Move speed × this (AGI). The server's movement check uses it too. */
  moveMult: number;
  maxHpMult: number;
  maxStaminaMult: number;
  staminaRegenMult: number;
  /** Damage taken × this (guardian passive). */
  takenMult: number;
  /** Skill stamina × this (druid passive). */
  skillStaminaMult: number;
  /** Extra bow range (ranger passive). */
  rangeBonus: number;
  /** One number for the UI ("Lực chiến"); not used by any rule. */
  rating: number;
}

export interface PowerInputs {
  cls: ClassId | null;
  level: number;
  /** Allocated attribute points. */
  alloc: Partial<Attrs>;
  equip: Equipment | null | undefined;
  /** The held inventory slot (its affixes count while held). */
  held: Slot | null | undefined;
  /** Gear atk / def from gearStats (rarity and upgrades included). */
  gearAtk: number;
  gearDef: number;
}

export function computePower(i: PowerInputs): PowerStats {
  const S = ATTR_SCALING;
  const slots: (Slot | null | undefined)[] = [i.held];
  if (i.equip) for (const s of Object.values(i.equip)) slots.push(s);
  const aff = sumAffixes(slots);
  const a = totalAttrs(i.cls, i.level, i.alloc, affixAttrs(aff));
  const spent = Object.values(i.alloc).reduce((n, v) => n + Math.max(0, Math.floor(v ?? 0)), 0);
  const W = CLASS_PASSIVES.warrior;
  const R = CLASS_PASSIVES.ranger;
  const G = CLASS_PASSIVES.guardian;
  const D = CLASS_PASSIVES.druid;
  const c = i.cls;

  const meleeMult = (1 + S.strMelee * a.str) * (c === 'warrior' ? 1 + W.melee : 1);
  const rangedMult = (1 + S.agiRanged * a.agi) * (c === 'ranger' ? 1 + R.ranged : 1);
  const magicMult = (1 + S.intMagic * a.int) * (c === 'druid' ? 1 + D.magic : 1);
  const critBonus = S.agiCritMax * dr(a.agi, S.agiCritK) + (c === 'ranger' ? R.crit : 0) + (aff.crit ?? 0) / 100;
  const critMult = COMBAT.critMult + (aff.critDmg ?? 0) / 100;
  const attackSpeedMult = 1 - S.agiSpeedMax * dr(a.agi, S.agiSpeedK);
  const magicCdMult = 1 - S.intCdMax * dr(a.int, S.intCdK);
  let def = i.gearDef + (aff.def ?? 0) + S.endDef * a.end;
  if (c === 'guardian') def = def * G.defMult + G.defFlat;
  const atk = i.gearAtk + (aff.atk ?? 0);
  const pen = aff.pen ?? 0;
  const healMult = (1 + S.intHeal * a.int + (aff.heal ?? 0) / 100) * (c === 'druid' ? D.heal : 1);
  const moveMult = 1 + S.agiMoveMax * dr(a.agi, S.agiMoveK);
  const maxHpMult = 1 + S.vitHp * a.vit;
  const maxStaminaMult = 1 + S.endStamina * a.end;
  const staminaRegenMult = 1 + S.endRegen * a.end;
  const takenMult = c === 'guardian' ? G.taken : 1;
  const out: PowerStats = {
    cls: c,
    attrs: a,
    attrPoints: Math.max(0, attrPointsForLevel(i.level) - spent),
    meleeMult,
    rangedMult,
    magicMult,
    critBonus,
    critMult,
    attackSpeedMult,
    magicCdMult,
    def,
    atk,
    pen,
    healMult,
    moveMult,
    maxHpMult,
    maxStaminaMult,
    staminaRegenMult,
    takenMult,
    skillStaminaMult: c === 'druid' ? D.skillStamina : 1,
    rangeBonus: c === 'ranger' ? R.range : 0,
    rating: 0,
  };
  out.rating = powerRating(out, i.level);
  return out;
}

/** Damage multiplier of type `t`. */
export function typeMult(p: PowerStats, t: DamageType): number {
  return t === 'melee' ? p.meleeMult : t === 'ranged' ? p.rangedMult : p.magicMult;
}

/** Warrior passive: + crowdPer per monster within crowdRadius beyond the first, at most crowdMax (0 for others). */
export function warriorCrowdBonus(cls: ClassId | null, monstersNear: number): number {
  if (cls !== 'warrior') return 0;
  const W = CLASS_PASSIVES.warrior;
  return Math.min(W.crowdMax, W.crowdPer * Math.max(0, monstersNear - 1));
}

/**
 * Talent effects with the power folded in: max hp / stamina × attribute multipliers, stamina regen, attack speed
 * (floored at MIN_COOLDOWN_MULT together with the agility talent), damage taken × guardian passive (floored at 0.3).
 * Damage multipliers stay separate (combat.ts applies them per hit).
 */
export function withPower(eff: TalentEffects, p: PowerStats): TalentEffects {
  return {
    ...eff,
    maxHp: Math.round(eff.maxHp * p.maxHpMult),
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
