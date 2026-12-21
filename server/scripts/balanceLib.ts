/**
 * Reference players for the balance simulation (balance-sim.ts prints, test-balance.ts asserts). Everything comes from
 * the real shared tables (computePower, gearStats, playerHitDamage, eqStats); only the assumptions below are made up:
 * - equipment: the best tier a character of that level may use, rarity 1 (Tốt, no affixes counted), quality 1, +2
 *   (level 1–4: plain common +0; levels 1–2 have the starter stone axe and no armor), jewels and armor of the same tier;
 * - attribute points: two thirds main attribute, one third VIT; no class rank, mastery, talents, skills or milestones;
 * - UPTIME: share of the time a player really hits (dodging the red circles, walking to the next monster).
 * The "strong" build adds rank A, mastery 20, Strength talent C, rarity 3 +5 gear, and skills for + 40% damage.
 */
import {
  COMBAT, EQ_BASES, EQ_SET_PARTS, EQ_TIERS, EQ_TIER_IDS, ITEMS, MONSTERS, MONSTER_TIERS, STAGE_LEVEL, armorMult, attrPointsForLevel, computePower, critChance, eqId,
  gearStats, hpMax, masteryBonus, monsterHitOnPlayer, playerHitDamage, qualityMult, talentEffects, typeMult, weaponDamageType, weaponStats, withPower,
  type Attrs, type ClassId, type EqBase, type EqTier, type Equipment, type Rarity, type Slot, type TalentTiers,
} from '../../shared/index';

export type Archetype = 'warrior' | 'archer' | 'mage' | 'healer' | 'summoner';
export const ARCHETYPES: Archetype[] = ['warrior', 'archer', 'mage', 'healer', 'summoner'];

const LINES: Record<Archetype, { line: ClassId[]; weapon: EqBase; main: keyof Attrs; shield: boolean }> = {
  warrior: { line: ['warrior', 'berserker', 'war_destroyer', 'wanderer'], weapon: 'sword', main: 'str', shield: true },
  archer: { line: ['archer', 'marksman', 'sharpshooter', 'wanderer'], weapon: 'bow', main: 'agi', shield: false },
  mage: { line: ['mage', 'fire_mage', 'pyromancer', 'wanderer'], weapon: 'staff', main: 'int', shield: false },
  healer: { line: ['healer', 'cleric', 'divine_cleric', 'wanderer'], weapon: 'staff', main: 'int', shield: false },
  summoner: { line: ['summoner', 'elemental_summoner', 'flame_summoner', 'inferno_caller'], weapon: 'staff', main: 'int', shield: false },
};

/** Share of the fight a player spends hitting: normal monsters, and elites / bosses (more dodging). */
export const UPTIME: Record<Archetype, { normal: number; long: number }> = {
  warrior: { normal: 0.8, long: 0.6 },
  archer: { normal: 0.95, long: 0.75 },
  mage: { normal: 0.95, long: 0.75 },
  healer: { normal: 0.95, long: 0.75 },
  summoner: { normal: 0.95, long: 0.75 },
};

export function eqTierFor(level: number): EqTier {
  let t: EqTier = 1;
  for (const id of EQ_TIER_IDS) if (EQ_TIERS[id].level <= level) t = id;
  return t;
}

export interface RefPlayer {
  arch: Archetype;
  level: number;
  tier: EqTier;
  /** Average damage per second while hitting, against 0 armor. */
  dps: number;
  pen: number;
  maxHp: number;
  def: number;
  takenMult: number;
}

export function refPlayer(arch: Archetype, level: number, strong = false): RefPlayer {
  const L = LINES[arch];
  // Reference: stops at the first evolution (the passives of later stages differ little). Strong: the full line.
  const reached = ([1, 2, 3, 4] as const).filter((x) => level >= STAGE_LEVEL[x]).length;
  const stage = strong ? reached : Math.min(2, reached);
  const line = L.line.slice(0, stage);
  const cls = line[line.length - 1] ?? null;
  const tier = eqTierFor(level);
  const rar: Rarity = strong ? 3 : level < 5 ? 0 : 1;
  const lvl = strong ? 5 : level < 5 ? 0 : 2;
  const slot = (b: EqBase): Slot => ({ item: eqId(b, tier), qty: 1, ...(rar ? { rar } : {}), ...(lvl ? { lvl } : {}) }) as Slot;
  // Levels 1–2: the free stone axe, the first crafted weapon comes after it.
  const held: Slot = level < 3 && !strong ? { item: 'stone_axe', qty: 1 } : slot(L.weapon);
  const equip: Equipment = {};
  if (level >= 3 || strong) {
    for (const p of EQ_SET_PARTS) equip[p] = slot(p as EqBase);
    if (level >= 5) { equip.ring = slot('ring'); equip.amulet = slot('amulet'); }
    if (L.shield) equip.offhand = slot('shield');
  }
  const mastery = strong ? 20 : 0;
  const pts = attrPointsForLevel(level) + masteryBonus(mastery).attrPoints;
  const main = Math.ceil((pts * 2) / 3);
  const g = gearStats(equip, { level, held });
  const p = computePower({
    level, line, rank: strong && cls ? 'A' : null, mastery, alloc: { [L.main]: main, vit: pts - main }, equip, held,
    gearAtk: g.atk, gearDef: g.def, gearHp: g.hp,
  });
  const base = talentEffects(strong ? { strength: 'C' as const } : ({} as TalentTiers), level);
  const eff = withPower(base, p);
  const w = weaponStats(held.item);
  // Average trait value on one target: sword combo ×1.4 every third hit; quick bow shots ×0.8
  // (holding 0.8 s for ×1.7 gives the same damage per second), a little more for piercing; staff elements: burn, about +10%.
  const trait = level < 3 && !strong ? 1 : arch === 'warrior' ? 1 + 0.4 / 3 : arch === 'archer' ? 0.85 : 1.1;
  const hit = playerHitDamage({
    base: w.damage * 100, rarity: rar, quality: qualityMult(held), upgrade: lvl, strengthMult: base.damageMult, classMult: typeMult(p, weaponDamageType(w)),
    gearAtk: p.atk, skillMult: strong ? 1.4 : 1, traitMult: trait, crit: false,
  }) / 100;
  const c = critChance(w, p.critBonus);
  return {
    arch, level, tier, pen: p.pen, maxHp: eff.maxHp, def: p.def, takenMult: eff.damageTakenMult,
    dps: (hit * (1 + c * (p.critMult - 1))) / Math.max(0.05, w.cooldown * eff.cooldownMult),
  };
}

/** Seconds to kill `hp` with `armor` at `uptime`. */
export function ttk(p: RefPlayer, hp: number, armor: number, uptime: number): number {
  return hp / (p.dps * armorMult(armor, p.pen) * uptime);
}
/** Hits of `damage` a full-health player survives until dead. */
export function hitsToDie(p: RefPlayer, damage: number, boss = false): number {
  return Math.ceil(p.maxHp / monsterHitOnPlayer({ amount: damage, toughnessMult: p.takenMult, def: p.def, maxHp: p.maxHp, boss }));
}
export { COMBAT, ITEMS, MONSTERS, MONSTER_TIERS, hpMax };
