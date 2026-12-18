/**
 * Combat system (2026-12-17 "Isometric & combat balance" update): the ONE place damage is computed.
 *
 * Outgoing (player → monster), every modifier applied exactly once, in this order (playerHitDamage):
 *   base weapon damage (ItemDef.damage, FIST)
 *   × weapon upgrade (1 + ITEM_LEVEL_DAMAGE · lvl, shop.ts)
 *   × Strength talent (TalentEffects.damageMult)
 *   × gear Attack (gearAtkMult(atk) = 1 + atk / 100, gear.ts)
 *   × skill multiplier (skills.ts, 1 for a normal hit)
 *   × environment (night fog FOG_DAMAGE_MULT outside every fence, 1 otherwise)
 *   × critical (COMBAT.critMult on a crit, 1 otherwise)
 *   → rounded, at least COMBAT.minDamage.
 *
 * Incoming (monster → player, monsterHitOnPlayer):
 *   monster damage (MonsterDef.damage × spawn multiplier) × Thick Skin talent (damageTakenMult)
 *   × Defense: 100 / (100 + total def) × environment (fog FOG_DAMAGE_TAKEN_MULT)
 *   → capped at COMBAT.hitCapFraction (boss: bossHitCapFraction) of the player's max hp, so no single monster hit
 *     kills a full-health player. Hunger and other non-monster damage are not capped.
 *
 * The server is authoritative: it rolls crits and computes every number here; the client only shows fx.
 */
import { FIST, ITEMS, MONSTERS } from './data';
import { gearAtkMult, gearDefMult } from './gear';
import { ITEM_LEVEL_DAMAGE } from './shop';
import type { ItemId, MonsterKind } from './types';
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
  /** One normal monster hit takes at most this fraction of the player's max hp (after defense and fog). */
  hitCapFraction: 0.6,
  /** Same for bosses (nest lord, guardian, dungeon lord) and boss skills. */
  bossHitCapFraction: 0.85,
  /** Seconds a monster winds up (visible on clients via MonsterState.wind) before its melee hit lands. */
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
  /** Bow: ammo item and projectile speed. */
  ranged: { range: number; ammo: ItemId; speed: number } | null;
}

export function weaponStats(held: ItemId | null): WeaponStats {
  const d = held ? ITEMS[held] : null;
  const ranged = d?.ranged ? { range: d.ranged.range, ammo: d.ranged.ammo, speed: d.ranged.speed ?? COMBAT.arrowSpeed } : null;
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
  };
}

/** Inputs of one outgoing hit; each field is one modifier of the pipeline (see the file comment). */
export interface HitInputs {
  /** Base weapon damage (WeaponStats.damage). */
  base: number;
  /** Upgrade level of the held weapon (0..5). */
  upgrade: number;
  /** TalentEffects.damageMult. */
  strengthMult: number;
  /** Total gear attack points (PlayerGear.atk). */
  gearAtk: number;
  /** Skill damage multiplier, 1 for a normal hit. */
  skillMult: number;
  /** Environment: FOG_DAMAGE_MULT in the night fog, else 1. */
  envMult: number;
  crit: boolean;
}

export function playerHitDamage(h: HitInputs): number {
  const raw =
    h.base *
    (1 + ITEM_LEVEL_DAMAGE * Math.max(0, h.upgrade)) *
    h.strengthMult *
    gearAtkMult(h.gearAtk) *
    h.skillMult *
    h.envMult *
    (h.crit ? COMBAT.critMult : 1);
  return Math.max(COMBAT.minDamage, Math.round(raw));
}

/** Crit chance of a hit: the weapon's own plus bonuses (Battle Focus), clamped to COMBAT.maxCritChance. */
export function critChance(weapon: WeaponStats, bonus = 0): number {
  return Math.max(0, Math.min(COMBAT.maxCritChance, weapon.crit + bonus));
}

/** Inputs of one hit a player takes from a monster or boss. */
export interface TakenInputs {
  amount: number;
  /** TalentEffects.damageTakenMult. */
  toughnessMult: number;
  /** Total gear defense points. */
  def: number;
  /** FOG_DAMAGE_TAKEN_MULT in the night fog, else 1. */
  envMult: number;
  maxHp: number;
  boss: boolean;
}

/** Damage = incoming × talent × 100 / (100 + def) × fog, capped per hit (COMBAT.hitCapFraction). Not rounded. */
export function monsterHitOnPlayer(t: TakenInputs): number {
  const dmg = t.amount * t.toughnessMult * gearDefMult(t.def) * t.envMult;
  const cap = t.maxHp * (t.boss ? COMBAT.bossHitCapFraction : COMBAT.hitCapFraction);
  return Math.max(0, Math.min(dmg, cap));
}

/** Seconds a monster of `kind` winds up before a melee hit lands. */
export function monsterWindup(kind: MonsterKind): number {
  return MONSTERS[kind].windup ?? COMBAT.monsterWindupSec;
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
