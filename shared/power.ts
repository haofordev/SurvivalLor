/**
 * Player power (sức mạnh nhân vật), RPG overhaul 2026-12-18: the ONE place where class, level, attributes, item rarity
 * and affixes turn into combat numbers. combat.ts then applies them per hit, each modifier exactly once.
 *
 * Layers (each counted once):
 * - Talents (progression.ts talentEffects): unchanged; strength talent = HitInputs.strengthMult, agility talent =
 *   TalentEffects.cooldownMult, toughness = damageTakenMult, vitality / endurance = flat max hp / stamina.
 * - Class + attributes (this file, computePower): per damage type multipliers (melee / ranged / magic), crit chance and
 *   crit damage, attack speed, defense, armor penetration, healing, max hp / stamina multipliers, move speed.
 * - Class rank (awakening.ts, 2026-12-18): attribute bonus (rankAttrBonus, inside attrs), the passive's bonus fractions
 *   × rankPassiveMult, and the small S / SS trait modifiers (traitMods). Mastery adds attribute points to spend.
 * - Items: weapon base × rarity × upgrade (combat.ts weaponStats + slot), gear atk / def × rarity × upgrade (gear.ts),
 *   affixes (rarity.ts) feed attributes (here) and crit / critDmg / pen / heal / atk / def (here).
 * - Statuses (status.ts): rage, marked, guard / iron, applied per hit in combat.ts.
 *
 * Diminishing returns: chances and speeds use dr(x, k) = x / (x + k) (never reaching the max); damage and hp are
 * linear per point (their cost is the points spent elsewhere). withPower folds the max hp / stamina / regen /
 * attack-speed / damage-taken parts into TalentEffects, so server code that reads eff keeps working.
 */
import { attrPointsForLevel, totalAttrs } from './classes';
import { masteryBonus, rankAttrBonus, rankPassiveMult, traitMods } from './awakening';
import { COMBAT } from './combat';
import { usableSlot } from './eqslot';
import { wornActive } from './gear';
import { affixAttrs, sumAffixes } from './rarity';
import type { TalentEffects } from './progression';
import type { Tier } from './tiers';
import type { Attrs, ClassId, Equipment, MonsterKind, Slot } from './types';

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

/** Class passives (numbers for CLASSES[c].passive, at rank F; bonus fractions grow × rankPassiveMult, see passiveScale). */
export const CLASS_PASSIVES = {
  warrior: { melee: 0.15, crowdPer: 0.05, crowdMax: 0.2, crowdRadius: 3 },
  ranger: { ranged: 0.15, crit: 0.1, range: 1.5, markBonus: 0.15 },
  guardian: { defMult: 1.25, defFlat: 10, taken: 0.9 },
  druid: { heal: 1.25, magic: 0.15, skillStamina: 0.8 },
  // Round B (2026-12-18). Static parts are folded in computePower; the rest is applied by the server where noted.
  /** beast: × (1 + beast) damage on BEAST_KINDS (server); extra meat / hide on beasts killed (server). */
  hunter: { ranged: 0.1, beast: 0.25, extraMeat: 1, extraHide: 1 },
  /** gather: + gather power on every node kind (server, like the talents); gatherXp: × XP from gathering (server);
   * toolMelee: melee × (1 + toolMelee) while holding an axe or pickaxe (server). */
  gatherer: { gather: 2, gatherXp: 0.25, toolMelee: 0.15 },
  /** turret: own house turret damage × (1 + turret) (server); repair: + armor per wood (server). */
  engineer: { ranged: 0.1, turret: 0.4, repair: 1 },
  /** itemHeal: hp from food / medicine items × (1 + itemHeal) (server); illness: sick / infected duration × (server). */
  healer: { heal: 1.4, itemHeal: 0.5, illness: 0.5 },
  /** opener: × damage on a monster at full hp (server). */
  assassin: { melee: 0.1, crit: 0.15, critDmg: 0.5, opener: 1.5 },
  elementalist: { magic: 0.25, magicCd: 0.9 },
  /** spirit: spirit-type selfStatus (spirit companion, beast call, auto turret, spirit wolf) power and duration × (server). */
  summoner: { magic: 0.1, spirit: 1.5 },
  forest_saint: { melee: 0.2, magic: 0.2, heal: 1.2, defFlat: 10 },
  /** Night only (server): damage × (1 + nightDamage), taken × nightTaken, no night-fog penalties (fogImmune). */
  night_warden: { nightDamage: 0.3, nightTaken: 0.8 },
  /** all: every damage type; move: move speed; xp: every XP gain × (1 + xp) (server). */
  wanderer: { all: 0.15, move: 0.1, xp: 0.1 },
  // Awakening round (2026-12-18).
  mage: { magic: 0.12, skillStamina: 0.9 },
  berserker: { melee: 0.18, critDmg: 0.25 },
  necromancer: { magic: 0.15, heal: 1.1 },
} as const;

/** Monster kinds the hunter's passive counts as beasts. */
export const BEAST_KINDS: MonsterKind[] = ['wolf', 'corrupted_wolf', 'poison_crawler', 'deer'];

/** A passive multiplier m (0.9, 1.25, …) at class rank `rank`: its distance from 1 × rankPassiveMult. */
export function passiveScale(m: number, rank: Tier | null | undefined): number {
  return 1 + (m - 1) * rankPassiveMult(rank ?? null);
}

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
  /** Cooldown × this for magic skills (skillDamageType 'magic'; INT, elementalist passive). Before round B: druid-tree skills only. */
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
  /** Flat max hp from worn gear (gearStats hp), added after maxHpMult. */
  maxHpFlat: number;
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
  /** Class line (basic first … cls last) and class rank (awakening.ts); missing = no rank effects. */
  line?: readonly ClassId[];
  rank?: Tier | null;
  /** Mastery LEVEL (masteryBonus attribute points); missing = 0. */
  mastery?: number;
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

export function computePower(i: PowerInputs): PowerStats {
  const S = ATTR_SCALING;
  // Broken or too-high-level pieces give no affixes either (2026-12-21).
  const slots: (Slot | null | undefined)[] = [usableSlot(i.held, i.level), ...Object.values(wornActive(i.equip, { level: i.level, held: i.held }))];
  const aff = sumAffixes(slots);
  const rank = i.cls ? (i.rank ?? null) : null;
  const pm = rankPassiveMult(rank);
  const tr = traitMods(i.line ?? (i.cls ? [i.cls] : []), rank);
  const a = totalAttrs(i.cls, i.level, i.alloc, affixAttrs(aff));
  const rb = rankAttrBonus(i.cls, rank);
  for (const id of Object.keys(a) as (keyof Attrs)[]) a[id] += rb[id];
  const spent = Object.values(i.alloc).reduce((n, v) => n + Math.max(0, Math.floor(v ?? 0)), 0);
  const W = CLASS_PASSIVES.warrior;
  const R = CLASS_PASSIVES.ranger;
  const G = CLASS_PASSIVES.guardian;
  const D = CLASS_PASSIVES.druid;
  const P = CLASS_PASSIVES;
  const c = i.cls;
  // Round B static passives: + fraction per damage type.
  const allB = c === 'wanderer' ? P.wanderer.all : 0;
  const meleeB = allB + (c === 'warrior' ? W.melee : c === 'assassin' ? P.assassin.melee : c === 'forest_saint' ? P.forest_saint.melee : c === 'berserker' ? P.berserker.melee : 0);
  const rangedB = allB + (c === 'ranger' ? R.ranged : c === 'hunter' ? P.hunter.ranged : c === 'engineer' ? P.engineer.ranged : 0);
  const magicB = allB + (c === 'druid' ? D.magic : c === 'elementalist' ? P.elementalist.magic : c === 'summoner' ? P.summoner.magic : c === 'forest_saint' ? P.forest_saint.magic : c === 'mage' ? P.mage.magic : c === 'necromancer' ? P.necromancer.magic : 0);

  const meleeMult = (1 + S.strMelee * a.str) * (1 + meleeB * pm);
  const rangedMult = (1 + S.agiRanged * a.agi) * (1 + rangedB * pm);
  const magicMult = (1 + S.intMagic * a.int) * (1 + magicB * pm);
  const critBonus = S.agiCritMax * dr(a.agi, S.agiCritK) + (c === 'ranger' ? R.crit : c === 'assassin' ? P.assassin.crit : 0) * pm + tr.crit + (aff.crit ?? 0) / 100;
  const critMult = COMBAT.critMult + (aff.critDmg ?? 0) / 100 + (c === 'assassin' ? P.assassin.critDmg : c === 'berserker' ? P.berserker.critDmg : 0) * pm + tr.critDmg;
  const attackSpeedMult = 1 - S.agiSpeedMax * dr(a.agi, S.agiSpeedK);
  const magicCdMult = (1 - S.intCdMax * dr(a.int, S.intCdK)) * (c === 'elementalist' ? passiveScale(P.elementalist.magicCd, rank) : 1) * tr.magicCd;
  let def = i.gearDef + (aff.def ?? 0) + S.endDef * a.end;
  if (c === 'guardian') def = def * passiveScale(G.defMult, rank) + G.defFlat * pm;
  if (c === 'forest_saint') def += P.forest_saint.defFlat * pm;
  def += tr.def;
  const atk = i.gearAtk + (aff.atk ?? 0);
  const pen = aff.pen ?? 0;
  const healClass = c === 'druid' ? D.heal : c === 'healer' ? P.healer.heal : c === 'forest_saint' ? P.forest_saint.heal : c === 'necromancer' ? P.necromancer.heal : 1;
  const healMult = (1 + S.intHeal * a.int + (aff.heal ?? 0) / 100) * passiveScale(healClass, rank) * (1 + tr.heal);
  const moveMult = (1 + S.agiMoveMax * dr(a.agi, S.agiMoveK)) * (c === 'wanderer' ? 1 + P.wanderer.move * pm : 1) * (1 + tr.move);
  const maxHpMult = 1 + S.vitHp * a.vit;
  const maxStaminaMult = 1 + S.endStamina * a.end;
  const staminaRegenMult = 1 + S.endRegen * a.end;
  const takenMult = (c === 'guardian' ? passiveScale(G.taken, rank) : 1) * tr.taken;
  const out: PowerStats = {
    cls: c,
    attrs: a,
    attrPoints: Math.max(0, attrPointsForLevel(i.level) + masteryBonus(i.mastery ?? 0).attrPoints - spent),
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
    maxHpFlat: Math.max(0, i.gearHp ?? 0),
    maxStaminaMult,
    staminaRegenMult,
    takenMult,
    skillStaminaMult: (c === 'druid' ? passiveScale(D.skillStamina, rank) : c === 'mage' ? passiveScale(P.mage.skillStamina, rank) : 1) * tr.skillStamina,
    rangeBonus: (c === 'ranger' ? R.range * pm : 0) + tr.range,
    rating: 0,
  };
  out.rating = powerRating(out, i.level);
  return out;
}

/** Damage multiplier of type `t`. */
export function typeMult(p: PowerStats, t: DamageType): number {
  return t === 'melee' ? p.meleeMult : t === 'ranged' ? p.rangedMult : p.magicMult;
}

/** Warrior passive: + crowdPer per monster within crowdRadius beyond the first, at most crowdMax (0 for others), × rankPassiveMult. */
export function warriorCrowdBonus(cls: ClassId | null, monstersNear: number, rank: Tier | null = null): number {
  if (cls !== 'warrior') return 0;
  const W = CLASS_PASSIVES.warrior;
  return Math.min(W.crowdMax, W.crowdPer * Math.max(0, monstersNear - 1)) * rankPassiveMult(rank);
}

/**
 * Talent effects with the power folded in: max hp / stamina × attribute multipliers, stamina regen, attack speed
 * (floored at MIN_COOLDOWN_MULT together with the agility talent), damage taken × guardian passive (floored at 0.3).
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
