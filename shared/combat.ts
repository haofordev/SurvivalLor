/**
 * Combat system (2026-12-17 "Isometric & combat balance" update): the ONE place damage is computed.
 *
 * Outgoing (player → monster), every modifier applied exactly once, in this order (playerHitDamage):
 *   base weapon damage (ItemDef.damage, FIST)
 *   × weapon rarity (RARITIES[rar].mult, rarity.ts)
 *   × weapon quality (QUALITIES[q].mult, equipment.ts)
 *   × weapon upgrade (1 + ITEM_LEVEL_DAMAGE · lvl, shop.ts)
 *   × Strength talent (TalentEffects.damageMult)
 *   × class + attributes for the damage type (power.ts typeMult: melee STR, ranged AGI, magic INT, class passives)
 *     × conditional passives (power.ts whenMult)
 *   × gear Attack (gearAtkMult(PowerStats.atk) = 1 + atk / 100, gear.ts; atk affixes included)
 *   × skill multiplier (skills.ts, 1 for a normal hit)
 *   × weapon trait (combo, charge, backstab: weaponTraits.ts on the server; 1 = none)
 *   × statuses (attacker's rage, target's mark + the ranger's mark bonus; status.ts)
 *   × target armor (armorMult(monster armor, PowerStats.pen))
 *   × element resist of the target (bestiary.ts resistMult; 0 = immune: the hit deals 0) × its frontal shield (front / back)
 *   × critical (PowerStats.critMult on a crit, 1 otherwise)
 *   → rounded, at least COMBAT.minDamage.
 *
 * Incoming (monster → player, monsterHitOnPlayer):
 *   monster damage (MonsterDef.damage × spawn and tier multipliers) × Thick Skin talent and guardian passive
 *   (TalentEffects.damageTakenMult after withPower) × Defense: 100 / (100 + PowerStats.def)
 *   × statuses (guard, iron, rage: statusTakenMult)
 *   → capped at COMBAT.hitCapFraction (boss: bossHitCapFraction) of the player's max hp, so no single monster hit
 *     kills a full-health player. Hunger and other non-monster damage are not capped.
 *
 * The server is authoritative: it rolls crits and computes every number here; the client only shows fx.
 */
import { ENEMY_ATTACK, ENEMY_PATTERNS, type EnemyPattern } from './action';
import { FIST, ITEMS, MONSTERS } from './data';
import { EQ_BASES, eqOf, type WeaponCat, type WeaponTrait } from './equipment';
import { gearAtkMult, gearDefMult } from './gear';
import { ITEM_LEVEL_DAMAGE } from './shop';
import { RARITIES } from './rarity';
import type { ItemId, MonsterKind, Rarity } from './types';
import { HIT_RANGE, HIT_STAMINA_COST } from './constants';

export const COMBAT = {
  /** Crit chance of bare hands and of a weapon without ItemDef.crit. */
  baseCritChance: 0.05,
  /** Crit chance never goes above this (Battle Focus included). */
  maxCritChance: 0.6,
  /** Damage × this on a critical hit. */
  critMult: 1.75,
  /** A hit that lands deals at least this much. */
  minDamage: 1,
  /** One normal monster hit takes at most this fraction of the player's max hp (after defense). */
  hitCapFraction: 0.6,
  /** Same for bosses (nest lord, guardian, dungeon lord) and boss skills. */
  bossHitCapFraction: 0.85,
  /** The part of a wind-up that comes on top of the attack cooldown; the rest of a longer one is taken off it (same rate of fire). */
  monsterWindupSec: 0.3,
  /** A winding-up monster still lands the hit if the target is within reach + this when the windup ends. */
  windupReachSlack: 0.35,
  /** Monsters push each other apart when closer than (r1 + r2) × this (collision avoidance). */
  monsterSeparation: 0.9,
  /** Projectile speed (tiles / s) of a bow without ranged.speed. */
  arrowSpeed: 14,
} as const;

/** Everything about a held item as a weapon (bare hands when held is null or not a weapon). */
export interface WeaponStats {
  damage: number;
  /** Seconds between hits (before the Agility talent). */
  cooldown: number;
  /** Melee reach (player center to monster edge); for a bow the shooting range. */
  range: number;
  /** Stamina per hit. */
  stamina: number;
  /** Crit chance 0..1. */
  crit: number;
  /** Client swing / shot animation length, ms. */
  animMs: number;
  /** Tiles a melee hit pushes the monster back (spear). */
  knockback: number;
  /** Bow / staff: ammo item (null = none needed: the druid staff), projectile speed, magic (staff bolt: magic damage). */
  ranged: { range: number; ammo: ItemId | null; speed: number; magic: boolean } | null;
  /** Weapon category and its special behavior (equipment.ts); null for tools and bare hands. */
  cat: WeaponCat | null;
  trait: WeaponTrait | null;
}

/** `held`: pass the item of usableSlot (eqslot.ts): a broken or too-high-level weapon is bare hands (null). */
export function weaponStats(held: ItemId | null): WeaponStats {
  const eq = eqOf(held);
  const w = eq ? EQ_BASES[eq.base].weapon : undefined;
  const d = held ? ITEMS[held] : null;
  const ranged = d?.ranged ? { range: d.ranged.range, ammo: d.ranged.ammo ?? null, speed: d.ranged.speed ?? COMBAT.arrowSpeed, magic: !!d.ranged.magic } : null;
  const isWeapon = !!d?.damage;
  return {
    damage: (isWeapon && d!.damage) || FIST.damage,
    cooldown: (isWeapon && d!.cooldown) || FIST.cooldown,
    range: ranged ? ranged.range : (isWeapon && d!.reach) || HIT_RANGE,
    stamina: (isWeapon && d!.hitStamina) || HIT_STAMINA_COST,
    crit: (isWeapon && d!.crit) || COMBAT.baseCritChance,
    animMs: (isWeapon && d!.animMs) || 220,
    knockback: (isWeapon && d!.knockback) || 0,
    ranged,
    cat: eq && w ? (eq.base as WeaponCat) : null,
    trait: w?.trait ?? null,
  };
}

/** Inputs of one outgoing hit; each field is one modifier of the pipeline (see the file comment). */
export interface HitInputs {
  /** Base weapon damage (WeaponStats.damage). */
  base: number;
  /** Rarity of the held weapon (0 = common; missing = 0). */
  rarity?: Rarity;
  /** Quality multiplier of the held weapon (qualityMult); missing = 1. */
  quality?: number;
  /** Upgrade level of the held weapon (0..5). */
  upgrade: number;
  /** TalentEffects.damageMult. */
  strengthMult: number;
  /** Class + attributes for this damage type (power.ts typeMult, conditional passives whenMult); missing = 1. */
  classMult?: number;
  /** Total attack points (PowerStats.atk: gear + atk affixes). */
  gearAtk: number;
  /** Skill damage multiplier, 1 for a normal hit. */
  skillMult: number;
  /** Weapon trait multiplier (combo finisher, charge, backstab); missing = 1. */
  traitMult?: number;
  /** Statuses: attacker's rage (1 + power) × target's mark (statusVulnMult, + ranger markBonus); missing = 1. */
  statusMult?: number;
  /** Target monster armor and the attacker's penetration (armorMult); missing = 0. */
  armor?: number;
  pen?: number;
  /** Rework phase 6: element resist of the target for this hit's element (resistMult); 0 = immune (no damage); missing = 1. */
  resist?: number;
  /** Rework phase 6: frontal shield of the target (MonsterDef.shield) by the side the hit comes from; missing = 1. */
  facing?: number;
  crit: boolean;
  /** Crit multiplier (PowerStats.critMult); missing = COMBAT.critMult. */
  critMult?: number;
}


export function playerHitDamage(h: HitInputs): number {
  if (h.resist === 0) return 0; // immune to this element
  const raw =
    h.base *
    (RARITIES[h.rarity ?? 0]?.mult ?? 1) *
    (h.quality ?? 1) *
    (1 + ITEM_LEVEL_DAMAGE * Math.max(0, h.upgrade)) *
    h.strengthMult *
    (h.classMult ?? 1) *
    gearAtkMult(h.gearAtk) *
    h.skillMult *
    (h.traitMult ?? 1) *
    (h.statusMult ?? 1) *
    armorMult(h.armor ?? 0, h.pen ?? 0) *
    (h.resist ?? 1) *
    (h.facing ?? 1) *
    (h.crit ? (h.critMult ?? COMBAT.critMult) : 1);
  return Math.max(COMBAT.minDamage, Math.round(raw));
}

/** Monster armor after penetration: damage × 100 / (100 + max(0, armor − pen)). */
export function armorMult(armor: number, pen: number): number {
  return 100 / (100 + Math.max(0, armor - Math.max(0, pen)));
}

/** Healing after the healer's power (PowerStats.healMult), rounded, at least 1 when base > 0. */
export function healAmount(base: number, healMult: number): number {
  return base > 0 ? Math.max(1, Math.round(base * healMult)) : 0;
}

/** Crit chance of a hit: the weapon's own plus bonuses (Battle Focus), clamped to COMBAT.maxCritChance. */
export function critChance(weapon: WeaponStats, bonus = 0): number {
  return Math.max(0, Math.min(COMBAT.maxCritChance, weapon.crit + bonus));
}

/** Damage type of a normal hit with this weapon: staff bolts are magic, bows ranged, everything else melee. */
export function weaponDamageType(w: WeaponStats): 'melee' | 'ranged' | 'magic' {
  return w.ranged ? (w.ranged.magic ? 'magic' : 'ranged') : 'melee';
}

/** Inputs of one hit a player takes from a monster or boss. */
export interface TakenInputs {
  amount: number;
  /** TalentEffects.damageTakenMult. */
  toughnessMult: number;
  /** Total defense points (PowerStats.def). */
  def: number;
  /** statusTakenMult of the player (guard, iron, rage); missing = 1. */
  statusMult?: number;
  maxHp: number;
  boss: boolean;
}

/** Damage = incoming × talent × 100 / (100 + def) × statuses, capped per hit (COMBAT.hitCapFraction). Not rounded. */
export function monsterHitOnPlayer(t: TakenInputs): number {
  const dmg = t.amount * t.toughnessMult * gearDefMult(t.def) * (t.statusMult ?? 1);
  const cap = t.maxHp * (t.boss ? COMBAT.bossHitCapFraction : COMBAT.hitCapFraction);
  return Math.max(0, Math.min(dmg, cap));
}

/** How a monster kind swings (action.ts ENEMY_ATTACK): its own entry, else boss / heavy (big or building-breaking) / swift / normal. */
export function enemyPattern(kind: MonsterKind): EnemyPattern {
  const d = MONSTERS[kind];
  if (d.boss || d.nestBoss || d.dungeonBoss) return 'boss';
  return ENEMY_PATTERNS[kind] ?? ((d.radius ?? 0) >= 0.5 || (d.buildingMult ?? 1) > 1 ? 'heavy' : d.speed >= 3.2 ? 'swift' : 'normal');
}

/** Seconds a monster of `kind` winds up before a melee hit lands. */
export function monsterWindup(kind: MonsterKind): number {
  return Math.max(MONSTERS[kind].windup ?? 0, ENEMY_ATTACK[enemyPattern(kind)].windup);
}

/** Frontal shield factor of a monster facing `a` hit from (fx, fy) while it stands at (mx, my): front (within 60°) / back (beyond 120°) / 1. */
export function shieldFacing(shield: { front: number; back?: number } | undefined, a: number, mx: number, my: number, fx: number, fy: number): number {
  if (!shield) return 1;
  const dx = fx - mx;
  const dy = fy - my;
  if (dx * dx + dy * dy < 1e-6) return 1;
  let d = Math.atan2(dy, dx) - a;
  d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  if (d <= Math.PI / 3) return shield.front;
  if (d >= (2 * Math.PI) / 3) return shield.back ?? 1;
  return 1;
}

// ---------------------------------------------------------------- monster scaling

/**
 * One scaling curve: start + early · min(d, knee) + late · max(0, d − knee), at most cap, where d = day − 1.
 * Replaces the uncapped linear growth (before: night hp 1 + 0.25d, damage 1.4 + 0.25d; day hp 1 + 0.08d, damage 1 + 0.1d).
 */
export interface ScaleCurve {
  start: number;
  early: number;
  knee: number;
  late: number;
  cap: number;
}

export const MONSTER_SCALING: { night: { hp: ScaleCurve; damage: ScaleCurve }; day: { hp: ScaleCurve; damage: ScaleCurve } } = {
  night: {
    hp: { start: 1, early: 0.25, knee: 6, late: 0.12, cap: 5 },
    damage: { start: 1.15, early: 0.2, knee: 6, late: 0.08, cap: 3.5 },
  },
  day: {
    hp: { start: 1, early: 0.08, knee: 8, late: 0.05, cap: 3 },
    damage: { start: 1, early: 0.08, knee: 8, late: 0.04, cap: 2.2 },
  },
};

export function scaleCurve(c: ScaleCurve, day: number): number {
  const d = Math.max(0, day - 1);
  return Math.min(c.cap, c.start + c.early * Math.min(d, c.knee) + c.late * Math.max(0, d - c.knee));
}
