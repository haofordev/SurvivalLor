/**
 * Damage to players, monsters, and buildings (shared by player actions, skills, monsters, house turrets, bosses).
 * Every number comes from the one pipeline in shared/combat.ts: playerHitDamage for hits by players (playerHit below),
 * monsterHitOnPlayer for hits on players (damagePlayer with fromMonster). Each modifier is applied exactly once there.
 *
 * Classes act only through data: Player.power (shared/power.ts: multipliers, PassiveMods, conditional damage, procs) and the class resource.
 * - landHit: everything a player's hit does when it arrives (damage, resource events, procs, lifesteal, leech). Normal hits and skills use it.
 * - damagePlayer: defense → minionShare → absorb shield → hp. A hit the shield takes completely is not a hit (no statuses, no `hurt`).
 * - Elite / champion kill rewards are here: more XP, coins, a chance of a rolled weapon / gear piece.
 */
import { SpatialMap } from './spatial';
import { submerged } from './breath';
import {
  UNDERWATER_LIGHTNING,
  BLOCK_TAKEN,
  BOSS_BREAK_TAKEN,
  COMBAT,
  EXHAUSTED_DAMAGE,
  REST_EXHAUSTED,
  FAR_KILL_TILES,
  FORBIDDEN_WEAPON_MULT,
  FREEZE_BREAK_FRAC,
  ITEMS,
  LIFESTEAL_CAP,
  MAGIC_BASE_DAMAGE,
  MASTERY_XP,
  MONSTERS,
  MONSTER_TIERS,
  critChance,
  hasDebuff,
  isNight,
  isTwoHanded,
  monsterHitOnPlayer,
  playerHitDamage,
  qualityMult,
  slotLevel,
  slotRarity,
  statusDealtMult,
  statusPower,
  statusTakenMult,
  statusVulnMult,
  hasStatus,
  typeMult,
  weaponDamageType,
  weaponForbidden,
  type SkillFx,
  weaponStats,
  whenMult,
  wornActive,
  resistMult,
  shieldFacing,
  REGEN_FIRE_STOP_SEC,
  type DamageType,
  type Element,
  type MonsterKind,
  type MonsterTier,
  type StatusId,
  type Slot,
} from '../../shared/index';
import { perkOf } from './factions';
import { outlawOf } from './hostility';
import { defend, isStaggered, reactionOf } from './action';
import { noteRaidHit } from './alerts';
import { onMonsterKilled, onPlayerDeath } from './lifecycle';
import { removeBuilding } from './buildings';
import { houseChanged } from './playerHouse';
import { untouchable } from './protection';
import type { Game, Session } from './game';
import { log } from './log';
import { MAX_RADIUS, monsterRadius, type Monster } from './monsters';
import { usableHeld, zoneOf, type Player } from './players';
import { wearArmor } from './durability';
import { isBackstab, sunderOf, weaponElement } from './weaponTraits';
import { bossTakenMult } from './bossSkills';
import { monsterDealtMult, onMonsterHurt, onTraitDeath, onTraitHit, parryTaken } from './monsterAiTraits';
import { minionsOf, minionTakes } from './minions';
import { resourceEvent, resourceEventOnce, resourceHurt, stillSec } from './resource';
import { trialAdd } from './trial';
import { giveScrollDrop, killSource } from './scrollDrops';
import { KillPay } from './kills';
import { absorb, addHp, applyStatus, dropMonsterStatus, hasStatusOf, selfPower, statusOnMonster } from './status';
import { onTalentKill, rollMonsterDrops, talentBossMult, talentCoins, talentCritBonus, talentDropChance } from './talentHooks';
import { round2 } from './util';
import type { Building } from './world';
import { baseLevel, levelEquipment, levelExtras } from './worldLevel';

/** Who dealt the damage: a player (drops + XP to them) or a house turret (XP to its owner, drops lost). */
export type Attacker = { player: Player; session: Session | null; /** The hit is a skill's (class trial skillKill). */ skill?: boolean } | { towerOwner: string };
/** A settlement NPC (npcAi.ts): its kill is credited to the player who dealt the most (killCredit), else to nobody. */
export type NpcAttacker = { npc: string };

/** Bosses: the boss hit cap (COMBAT.bossHitCapFraction), no knockback. */
export function isBossKind(kind: MonsterKind): boolean {
  const d = MONSTERS[kind];
  return !!(d.boss || d.nestBoss || d.dungeonBoss);
}

/** Random source of crit rolls (tests swap it for a fixed one). */
let critRandom: () => number = () => Math.random();
export function setCritRandom(fn: (() => number) | null): void {
  critRandom = fn ?? (() => Math.random());
}

/** One crit roll at `chance` (0..1). */
export function rollCrit(chance: number): boolean {
  return critRandom() < chance;
}

/** Battle Focus (status 'focus') crit bonus of `p` right now (0 when none). */
export function focusBonus(game: Game, p: Player): number {
  return statusPower(p.status, 'focus', game.world.simTime);
}

/** Crit chance of the held weapon of `p`: weapon + power (AGI, passives, affixes) + Battle Focus + crit_eye talent, capped. */
export function playerCritChance(game: Game, p: Player): number {
  return critChance(weaponStats(usableHeld(p)?.item ?? null), p.power.critBonus + focusBonus(game, p) + talentCritBonus(p));
}

/** venom_blade (Tẩm độc) poison of a melee hit (normal or skill) of `p` that dealt `amount` to `mon`. */
function onMeleeLanded(game: Game, p: Player, mon: Monster, amount: number): void {
  const v = statusPower(p.status, 'venom_blade', game.world.simTime);
  if (!(v > 0) || !(amount > 0) || mon.hp <= 0) return;
  applyStatus(game, { kind: 'monster', m: mon }, 'poison', VENOM_BLADE_SEC, v * amount, p.key);
}

/** Seconds of the poison each envenomed melee hit puts on (power = status power × the hit). */
export const VENOM_BLADE_SEC = 4;

/** Monster armor: its own (Monster.armor, set at spawn with the 'armored' mod) or the kind's. */
export function monsterArmor(m: Monster): number {
  return m.armor ?? MONSTERS[m.kind].armor ?? 0;
}

/** The monster map of the player's own map (dungeon floor or open world). */
export function monstersOfPlayer(game: Game, p: Player): SpatialMap<Monster> {
  const z = zoneOf(p);
  return (z ? game.dungeons.monstersOf(z) : game.monsters) ?? new SpatialMap();
}

export interface PlayerHitOpts {
  /** Damage type; missing = the held weapon's (weaponDamageType). */
  type?: DamageType;
  /** The monster hit: armor, mark and freeze (statusVulnMult), conditional passives. */
  target?: Monster;
  /** Ignore the target's armor (SkillSpec.ignoreArmor). */
  ignoreArmor?: boolean;
  /** HitInputs.traitMult: weapon trait, stealth and empower of this hit (weaponTraits.ts beginAttack, status.ts takeOpener). */
  traitMult?: number;
  /** Magic without a magic weapon held: MAGIC_BASE_DAMAGE instead of the held item. */
  magicBase?: boolean;
  /** A skill's hit: × skillDmgMult. */
  skill?: boolean;
  /** The weapon used (default: what `p` holds now): a skill keeps the one it was cast with. */
  slot?: Slot | null;
  /** Element of the hit (bestiary; skills: elementOfFx of their fx; minions: of their skin); missing = weaponElement of the weapon. */
  element?: Element;
  /** Where the hit comes from (a frontal shield, MonsterDef.shield); missing = the player. */
  from?: { x: number; y: number };
}

/** A player's hit as playerHit computed it; `elem` = its element (resist and shield already in `amount`). */
export interface PlayerHitResult {
  amount: number;
  crit: boolean;
  elem?: Element;
}

/** Extra facts of a damageMonster call (bestiary 2026-12-22). */
export interface DamageMeta {
  /** Element of the hit (fx, fire stops regeneration, resistances). */
  elem?: Element;
  /** The amount does not include the target's element resistance and shield yet (towers, NPCs, statuses, reflections): damageMonster applies them. */
  raw?: boolean;
  /** Where a raw hit comes from (shield facing); missing = no shield check. */
  from?: { x: number; y: number };
}

export const nightNow = (game: Game): boolean => isNight(game.world.t, game.dayFraction);

/** Conditional passives (PowerStats.when) of `p` on `t` right now. */
function conditionMult(game: Game, p: Player, t: Monster | undefined): number {
  if (!p.power.when.length) return 1;
  const now = game.world.simTime;
  return whenMult(p.power.when, {
    target: t && {
      kind: t.kind,
      hpFrac: t.hp / t.maxHp,
      boss: isBossKind(t.kind),
      dist: Math.hypot(t.x - p.x, t.y - p.y),
      has: (id: StatusId) => hasStatusOf(t, id, now),
      behind: () => isBackstab(p, t),
    },
    ownHpFrac: p.hp / p.eff.maxHp,
    night: nightNow(game),
    stillSec: stillSec(game, p),
    minions: minionsOf(game, p).length,
    near: (r) => {
      let n = 0;
      for (const m of monstersOfPlayer(game, p).within(p.x, p.y, r + MAX_RADIUS)) if (m.hp > 0 && Math.hypot(m.x - p.x, m.y - p.y) <= r + monsterRadius(m.kind)) n++;
      return n;
    },
  });
}

/**
 * One hit of player `p` through playerHitDamage: weapon base × rarity × upgrade, Strength talent, class + attributes of the damage type
 * (× conditional passives, × FORBIDDEN_WEAPON_MULT with a weapon the class may not use), gear Attack, `skillMult` (× skillDmgMult for a
 * skill), statuses (rage, weaken, mark, freeze), target armor − penetration, and a crit roll unless `forceCrit` decides it.
 */
export function playerHit(game: Game, p: Player, skillMult = 1, forceCrit?: boolean, opts: PlayerHitOpts = {}): PlayerHitResult {
  const now = game.world.simTime;
  const slot = opts.slot !== undefined ? opts.slot : usableHeld(p); // broken or above the character's level = bare hands
  const held = slot?.item ?? null;
  const w = weaponStats(held);
  const type = opts.type ?? weaponDamageType(w);
  // Spells work with anything held: a magic weapon lends its damage, rarity and level, else MAGIC_BASE_DAMAGE.
  const useMagicBase = type === 'magic' && !!opts.magicBase && !w.ranged?.magic;
  const isWeapon = !!(held && ITEMS[held].damage);
  const base = useMagicBase ? MAGIC_BASE_DAMAGE : w.damage;
  const classMult = typeMult(p.power, type) * conditionMult(game, p, opts.target) * (!useMagicBase && weaponForbidden(p.line, w.cat) ? FORBIDDEN_WEAPON_MULT : 1);
  const t = opts.target;
  let statusMult = (1 + statusPower(p.status, 'rage', now)) * statusDealtMult(p.status, now);
  // Survival 2026-12-18: exhausted (rest < REST_EXHAUSTED) hits weaker; covers melee, ranged and skills.
  if (p.surv.rest < REST_EXHAUSTED) statusMult *= EXHAUSTED_DAMAGE;
  if (t) statusMult *= statusVulnMult(t.status, now);
  const crit = forceCrit ?? rollCrit(critChance(w, p.power.critBonus + focusBonus(game, p) + talentCritBonus(p)));
  const elem = opts.element ?? (useMagicBase ? 'lightning' : weaponElement(p, held));
  const tdef = t ? MONSTERS[t.kind] : undefined;
  const from = opts.from ?? p;
  const amount = playerHitDamage({
    base,
    rarity: useMagicBase || !isWeapon ? 0 : slotRarity(slot),
    quality: useMagicBase || !isWeapon ? 1 : qualityMult(slot),
    // Only items with damage of their own get stronger with their upgrade level (a held gear piece is a fist).
    upgrade: !useMagicBase && isWeapon ? slotLevel(slot) : 0,
    strengthMult: p.eff.damageMult,
    classMult,
    gearAtk: p.power.atk,
    skillMult: opts.skill ? skillMult * p.power.skillDmgMult : skillMult,
    traitMult: opts.traitMult,
    statusMult,
    armor: t && !opts.ignoreArmor ? monsterArmor(t) - sunderOf(t, now) : 0,
    pen: p.power.pen + (w.trait?.kind === 'reload' && type === 'ranged' ? w.trait.pen : 0),
    crit,
    critMult: p.power.critMult,
    resist: tdef ? resistMult(tdef.resist, elem) : 1,
    facing: t && tdef?.shield ? shieldFacing(tdef.shield, t.a, t.x, t.y, from.x, from.y) : 1,
  });
  p.lastCombatSim = now;
  return { amount, crit, elem };
}

export interface LandOpts {
  skill?: boolean;
  /** A normal weapon hit: onHit procs. */
  normal?: boolean;
  /** Melee damage: the venom_blade status. */
  melee?: boolean;
  /** Fraction of the damage dealt healed (SkillSpec.leech). */
  leech?: number;
}

/** Lifesteal healed in the running second (LIFESTEAL_CAP). */
const stolen = new WeakMap<Player, { from: number; hp: number }>();
function lifesteal(game: Game, p: Player, dealt: number): void {
  const frac = p.power.mods.lifesteal ?? 0;
  if (!(frac > 0) || p.hp >= p.eff.maxHp) return;
  const now = game.world.simTime;
  let w = stolen.get(p);
  if (!w || now - w.from >= 1) stolen.set(p, (w = { from: now, hp: 0 }));
  w.hp += addHp(game, p, p, Math.min(frac * dealt, LIFESTEAL_CAP * p.eff.maxHp - w.hp));
}

/** A hit of `p` (playerHit) arrives on `m`: damage, resource events, procs, lifesteal and leech. Returns the hp it took. */
export function landHit(game: Game, p: Player, m: Monster, hit: PlayerHitResult, o: LandOpts = {}): number {
  const reaction = reactionOf(game, p, m, hit.elem); // mage (action.ts): read before the damage
  const dealt = damageMonster(game, m, hit.amount, { player: p, session: game.sessionOf(p.key) ?? null, skill: o.skill }, true, hit.crit, { elem: hit.elem });
  if (!(dealt > 0)) return 0;
  reaction?.(hit);
  if (p.line[0] === 'summoner') game.minions.lead(p, m);
  if (o.melee) onMeleeLanded(game, p, m, hit.amount);
  for (const pr of p.power.procs) {
    if (o.normal && pr.onHit && critRandom() < pr.onHit.chance) statusOnMonster(game, p, { ...pr.onHit, id: pr.onHit.status }, 1, m, hit.amount);
    if (hit.crit && pr.onCrit) statusOnMonster(game, p, { ...pr.onCrit, id: pr.onCrit.status }, 1, m, hit.amount);
  }
  resourceEventOnce(game, p, 'hit');
  if (hit.crit) {
    resourceEventOnce(game, p, 'crit');
    trialAdd(game, p, 'crit');
  }
  lifesteal(game, p, dealt);
  if (o.leech) addHp(game, p, p, o.leech * dealt);
  return dealt;
}

/**
 * Pushes `m` away from (x, y) by `dist` tiles (negative = pulls it there, never past the point). Not bosses, not things that cannot move.
 * `a` = direction when it stands exactly on the point.
 */
export function knockbackHit(game: Game, m: Monster, x: number, y: number, dist: number, a = 0): void {
  if (!dist || m.hp <= 0 || isBossKind(m.kind) || MONSTERS[m.kind].speed <= 0) return;
  const d = Math.hypot(m.x - x, m.y - y);
  const ux = d > 1e-6 ? (m.x - x) / d : Math.cos(a);
  const uy = d > 1e-6 ? (m.y - y) / d : Math.sin(a);
  if (dist > 0) game.mobs.knockback(m, ux, uy, dist);
  else if (d > 0.3) game.mobs.knockback(m, -ux, -uy, Math.min(-dist, d - 0.3));
}

/** ResourceDef.onFull.burst: a skill-like hit of the player's best damage type on every monster around. */
export function resourceBurst(game: Game, p: Player, b: { mult: number; radius: number; fx?: SkillFx; status?: { id: StatusId; dur: number; power: number } }): void {
  const type = (['melee', 'ranged', 'magic'] as const).reduce((x, y) => (typeMult(p.power, y) > typeMult(p.power, x) ? y : x));
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'burst', x: round2(p.x), y: round2(p.y), r: b.radius, ...(b.fx ? { skin: b.fx } : {}) }, zoneOf(p));
  for (const m of monstersOfPlayer(game, p).within(p.x, p.y, b.radius + MAX_RADIUS)) {
    if (m.hp <= 0 || Math.hypot(m.x - p.x, m.y - p.y) > b.radius + monsterRadius(m.kind)) continue;
    const hit = playerHit(game, p, b.mult, undefined, { type, target: m, magicBase: type === 'magic', skill: true });
    landHit(game, p, m, hit, { skill: true });
    if (b.status) statusOnMonster(game, p, b.status, 1, m, hit.amount);
  }
}

/** The most of a hit friendly minions take over (minionShare). */
const MINION_SHARE_MAX = 0.6;

/** onLow of the passives: when it may fire again (simTime), per proc. */
const lowReady = new WeakMap<Player, Map<object, number>>();
function onLow(game: Game, p: Player): void {
  const now = game.world.simTime;
  for (const { onLow: o } of p.power.procs) {
    if (!o || p.hp >= o.below * p.eff.maxHp) continue;
    let ready = lowReady.get(p);
    if (!ready) lowReady.set(p, (ready = new Map()));
    if ((ready.get(o) ?? -1e9) > now) continue;
    ready.set(o, now + o.cd);
    applyStatus(game, { kind: 'player', p }, o.status, o.dur, selfPower(p, o.status, o.power), p.key);
  }
}

/**
 * Damages a player. `fromMonster` = a monster or boss hit: monsterHitOnPlayer (toughness talent and class passive,
 * defense from power, statuses, per-hit cap; `boss` = the boss cap), shared with a minion, and it cancels a treasure opening.
 * The absorb shield takes monster hits and damage over time (`dot`); starvation, admin and the like go straight to hp. Returns the hp lost.
 */
export function damagePlayer(
  game: Game,
  p: Player,
  amount: number,
  opts: { fx?: boolean; fromMonster?: boolean; dot?: boolean; boss?: boolean; by?: string } = {},
): number {
  if (p.dead || !(amount > 0)) return 0;
  if (p.guard && opts.by !== 'admin') return 0; // protected time (protection.ts)
  const now = game.world.simTime;
  let dmg = opts.fromMonster
    ? monsterHitOnPlayer({
        amount,
        toughnessMult: p.eff.damageTakenMult,
        def: p.power.def,
        statusMult: statusTakenMult(p.status, now),
        maxHp: p.eff.maxHp,
        boss: !!opts.boss,
      })
    : amount;
  // Race perks: fire and lava on ember_soul, poison on venom_blood.
  if (opts.by === 'lava' || opts.by === 'burn') dmg *= 1 - perkOf(p, 'ember_soul');
  else if (opts.by === 'poison') dmg *= 1 - perkOf(p, 'venom_blood');
  if (!(dmg > 0)) return 0;
  if (opts.fromMonster) {
    p.lastCombatSim = now;
    game.party.noteSupport(p.key);
    game.treasures.onPlayerDamaged(p);
    const share = Math.min(MINION_SHARE_MAX, p.power.mods.minionShare ?? 0);
    if (share > 0) dmg -= minionTakes(game, p, dmg * share);
  }
  if (opts.fromMonster || opts.dot) dmg = absorb(game, p, dmg);
  if (!(dmg > 0)) return 0;
  p.hp -= dmg;
  p.lastDamageSim = now;
  if (opts.fx !== false) game.sendNear(p.x, p.y, { t: 'fx', kind: 'dmg', x: round2(p.x), y: round2(p.y), amount: Math.round(dmg) }, zoneOf(p));
  if (p.hp <= 0 && game.gods?.saves(p)) return dmg; // a trial of the gods is lost, or Second Dawn
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
    p.status = []; // every status ends with death (Battle Focus too; skill cooldowns keep running)
    p.shield = p.empower = null;
    game.gods?.onDeath(p, [...monstersOfPlayer(game, p).values()].some((m) => isBossKind(m.kind) && Math.hypot(m.x - p.x, m.y - p.y) <= 25));
    // Permadeath (lifecycle.ts, agent T): the character ends here (its own chat line); otherwise the old line.
    if (!onPlayerDeath(game, p, opts.by)) game.systemChat(`${p.display} đã gục ngã`);
    // `by` (the monster kind, or what else killed them) only goes to the server log.
    log(`${p.name} died${opts.by ? ` (${opts.by})` : ''}`);
  } else if (opts.fromMonster || opts.dot) {
    resourceHurt(game, p, dmg);
    onLow(game, p);
  }
  return dmg;
}

/** 'venomous' mod: chance, seconds and dps (fraction of the hit) of the poison it puts on. */
export const VENOMOUS = { chance: 0.4, dur: 4, power: 0.3 } as const;
/** 'vampiric' mod: the monster heals this fraction of the damage it deals. */
export const VAMPIRIC_HEAL = 0.3;

/** Can block: a working shield, or a two-handed melee weapon in the hand. */
export function canBlock(p: Player): boolean {
  const slot = usableHeld(p);
  return !!wornActive(p.equip, { level: p.level, held: slot }).offhand || (isTwoHanded(slot) && weaponDamageType(weaponStats(slot!.item)) === 'melee');
}

/**
 * A monster's own hit (or a multiple of it, boss skills; melee or ranged) on a player: the boss cap for bosses.
 * `heavy` breaks part of a block (missing = everything but plain hits and shots). First defend() (dodge, parry, block, ward);
 * evade makes it miss; a class's block chance lets BLOCK_TAKEN of it through; the monster's weaken, the player's statuses and defense reduce it; counter
 * and thorns hit back; the monster's onHit status, 'venomous' and 'vampiric' mods apply. Returns the hp lost (0 on a miss).
 */
export function monsterHitsPlayer(game: Game, m: Monster, p: Player, amount: number, by: string = m.kind, opts: { noOnHit?: boolean; heavy?: boolean } = {}): number {
  if (untouchable(p) || !(amount > 0)) return 0;
  const now = game.world.simTime;
  const zone = zoneOf(p);
  // The player's own defense: dodge, parry, block, ward (action.ts).
  amount = defend(game, m, p, amount, opts.heavy ?? (by !== m.kind && !by.endsWith(' shot')), zone);
  if (!(amount > 0)) return 0;
  if (hasStatus(p.status, 'evade', now)) {
    game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.8), text: 'trượt' }, zone);
    p.lastCombatSim = now;
    resourceEvent(game, p, 'dodge');
    return 0;
  }
  amount *= statusDealtMult(m.status, now) * monsterDealtMult(game, m); // pack bonus, night buff (bestiary)
  const blocked = p.power.block > 0 && canBlock(p) && critRandom() < p.power.block;
  if (blocked) {
    amount *= BLOCK_TAKEN;
    game.sendNear(p.x, p.y, { t: 'fx', kind: 'block', x: round2(p.x), y: round2(p.y) }, zone);
    trialAdd(game, p, 'block');
  }
  const dealt = damagePlayer(game, p, amount, { fromMonster: true, boss: isBossKind(m.kind), by });
  if (blocked) resourceEvent(game, p, 'block');
  if (!(dealt > 0)) return 0;
  wearArmor(game, p); // durability.ts: once per monster hit taken
  const counter = statusPower(p.status, 'counter', now);
  if (counter > 0 && m.hp > 0) {
    const reflect = Math.max(1, Math.round(counter * amount));
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'slash', x: round2(p.x), y: round2(p.y), a: round2(Math.atan2(m.y - p.y, m.x - p.x)), r: 1.2 }, zone);
    damageMonster(game, m, reflect, { player: p, session: game.sessionOf(p.key) ?? null }, true, false, { elem: 'physical', raw: true });
  }
  const thorns = (p.power.mods.thorns ?? 0) * dealt;
  if (thorns > 0 && m.hp > 0) damageMonster(game, m, thorns, { player: p, session: game.sessionOf(p.key) ?? null }, true, false, { elem: 'physical', raw: true });
  if (!p.dead && !opts.noOnHit) {
    const oh = MONSTERS[m.kind].onHit;
    // Damage over time scales with the hit; slow / weaken powers are fractions.
    if (oh && Math.random() < oh.chance) applyStatus(game, { kind: 'player', p }, oh.id, oh.dur, DOT_IDS.has(oh.id) ? oh.power * dealt : oh.power, m.id);
    if (m.mods?.includes('venomous') && Math.random() < VENOMOUS.chance) applyStatus(game, { kind: 'player', p }, 'poison', VENOMOUS.dur, VENOMOUS.power * dealt, m.id);
  }
  if (m.mods?.includes('vampiric') && m.hp > 0) m.hp = Math.min(m.maxHp, m.hp + VAMPIRIC_HEAL * dealt);
  onTraitHit(game, m, p, dealt); // lifesteal, thief (monsterAiTraits.ts)
  return dealt;
}

const DOT_IDS = new Set<StatusId>(['poison', 'bleed', 'burn', 'curse']);

/** COMBAT re-exported for server modules that only need the config. */
export { COMBAT };

// ---------------------------------------------------------------- tier drops

/**
 * A rolled equipment piece dropped by an elite / champion of level `place`: tier by worldLevel.ts lootLevel (place and
 * player level), rarity from DROP_RARITY_WEIGHTS[tier], affixes biased to the player's class.
 */
export function rollTierDrop(tier: MonsterTier, place: number, p: Pick<Player, 'level' | 'cls'>, rand: () => number = Math.random): Slot {
  return levelEquipment(p, place, tier, false, rand);
}

/**
 * Extra rewards of an elite / champion killed by a player: XP × (MONSTER_TIERS.xp − 1) of the kind's XP (the base is
 * paid by the normal kill path), coins, and a gearChance roll for a rolled item. Minions give nothing here.
 */
function tierKillBonus(m: Monster, pay: KillPay): void {
  if (!m.tier || m.minionOf) return;
  const T = MONSTER_TIERS[m.tier];
  const def = MONSTERS[m.kind];
  pay.xp(def.xp * (T.xp - 1), ` ${T.name}`)();
  const p = pay.looter;
  const coins = talentCoins(p, T.coins);
  if (coins > 0) pay.drop([{ slot: { item: 'coin', qty: coins } }]);
  if (Math.random() < talentDropChance(p, T.gearChance)) pay.drop([{ slot: rollTierDrop(m.tier, baseLevel(m), p), named: true }]);
  // Smithing: mana crystals (dungeon floors: dungeons.ts adds its own) and tier-3 plans.
  const extra = levelExtras(p, { from: 'kill', kind: m.kind, tier: m.tier, level: Math.max(8, baseLevel(m)) }, { source: m.tier, level: baseLevel(m) });
  pay.drop(extra.map((slot) => ({ slot, named: true })));
}

/**
 * Damages a monster; on death removes it and rewards the attacker. Works for open-world monsters (game.monsters)
 * and dungeon monsters (Monster.zone: their floor's own map; dungeons.ts pays their rewards, the tier bonus is here).
 * Returns the hp it took.
 */
export function damageMonster(game: Game, m: Monster, amount: number, attacker?: Attacker | NpcAttacker, showFx = true, crit = false, meta: DamageMeta = {}): number {
  const map = m.zone ? game.dungeons.monstersOf(m.zone) : game.monsters;
  if (!map || map.get(m.id) !== m || m.burrowed || m.untargetable) return 0; // underground / in the air: cannot be hit
  if (attacker && 'player' in attacker && game.gods?.trialHit(m, amount)) return 0;
  const def = MONSTERS[m.kind];
  // Elements (bestiary): player hits carry the resistance already (playerHitDamage); raw hits get it here, once.
  const r = meta.elem ? resistMult(def.resist, meta.elem) : 1;
  if (meta.raw && meta.elem) amount *= r * (meta.from && def.shield ? shieldFacing(def.shield, m.a, m.x, m.y, meta.from.x, meta.from.y) : 1);
  if (r === 0 && meta.elem) {
    if (showFx && attacker && 'player' in attacker) game.sendNear(m.x, m.y, { t: 'fx', kind: 'dmg', x: round2(m.x), y: round2(m.y), amount: 0, elem: meta.elem, eff: 'immune' }, m.zone);
    return 0;
  }
  if (!(amount > 0)) return 0;
  if (meta.elem === 'lightning' && !m.zone && submerged(m)) amount *= UNDERWATER_LIGHTNING;
  if (attacker && 'player' in attacker) amount *= talentBossMult(attacker.player, m); // boss_slayer talent
  if (m.zone) amount *= game.lairs.damageTakenMult(m); // lair totems shield (lairs.ts)
  amount *= bossTakenMult(game, m); // boss shields, phylactery (bossSkills.ts)
  if (attacker && 'player' in attacker && !meta.raw) amount *= parryTaken(game, m, attacker.player); // duelists on guard (monsterAiTraits.ts)
  if (isStaggered(m, game.world.simTime) && isBossKind(m.kind)) amount *= BOSS_BREAK_TAKEN;
  if (meta.elem === 'fire') m.fireUntil = game.world.simTime + REGEN_FIRE_STOP_SEC;
  if (attacker && 'player' in attacker) onMonsterHurt(game, m, attacker.player.key); // neutral provoked, pack alerted
  const dealt = Math.min(amount, Math.max(0, m.hp));
  m.hp -= amount;
  m.lastHurt = game.world.simTime;
  if (m.hidden) m.hidden = false; // a hit ambusher is revealed
  if (amount >= FREEZE_BREAK_FRAC * m.maxHp && hasStatus(m.status, 'freeze', m.lastHurt)) dropMonsterStatus(m, 'freeze');
  if (attacker && 'player' in attacker) {
    attacker.player.lastCombatSim = game.world.simTime;
    game.party.noteSupport(attacker.player.key);
  }
  if (def.boss && attacker && 'player' in attacker) game.boss.recordDamage(attacker.player.key, dealt);
  if (m.zone && attacker && 'player' in attacker) game.lairs.recordDamage(m, attacker.player.key, dealt); // lair eligibility (lairs.ts)
  if (def.dungeonBoss && attacker && 'player' in attacker) game.dungeons.recordDamage(m, attacker.player.key, dealt);
  if (!m.zone && attacker && 'player' in attacker) game.events?.recordDamage(m, attacker.player.key, dealt); // world events (agent W)
  if (!m.zone && attacker && 'player' in attacker) game.zoneBosses?.recordDamage(m, attacker.player.key, dealt); // zone bosses (rework phase 5)
  if (!m.zone && attacker && 'player' in attacker) game.npcs.ai.recordDamage(m, attacker.player.key, dealt); // settlement raids, NPC kills
  // Tiny hits (passive damage): show one decimal instead of a rounded 0.
  if (showFx) {
    const shown = amount < 1 ? Math.round(amount * 10) / 10 : Math.round(amount);
    const eff = !meta.elem || meta.elem === 'physical' && r === 1 ? undefined : r > 1 ? ('weak' as const) : r < 1 ? ('resist' as const) : undefined;
    game.sendNear(m.x, m.y, { t: 'fx', kind: crit ? 'crit' : 'dmg', x: round2(m.x), y: round2(m.y), amount: shown, ...(meta.elem ? { elem: meta.elem } : {}), ...(eff ? { eff } : {}) }, m.zone);
  }
  if (m.hp > 0) return dealt;
  map.delete(m.id);
  onMonsterDead(game, m, attacker);
  return dealt;
}

/** The rewards of a kill (the monster is already off its map). */
function onMonsterDead(game: Game, m: Monster, attacker?: Attacker | NpcAttacker): void {
  if (game.gods?.trials.owns(m)) {
    game.gods.trials.onDead(m);
    return;
  }
  const def = MONSTERS[m.kind];
  if (attacker && 'npc' in attacker) attacker = game.npcs.ai.killCredit(m);
  // Bestiary traits: splits, death bursts, stolen coins; treasure goblin loot, trial wraiths.
  const killerP = attacker && 'player' in attacker ? attacker.player : attacker && 'towerOwner' in attacker ? game.players.get(attacker.towerOwner) : undefined;
  onTraitDeath(game, m.zone ? game.dungeons.hostOf(m.zone) : game.mobs.host, m, killerP);
  game.mobs.onBestiaryDeath(m, killerP);
  if (!m.zone && attacker && 'player' in attacker) game.npcs.ai.onMonsterKilled(m, attacker.player.key);
  onMonsterKilled(game, m, attacker); // lifecycle.ts (agent T): raid log, kills of this life
  if (attacker && 'player' in attacker) {
    const p = attacker.player;
    onTalentKill(game, p);
    resourceEvent(game, p, 'kill');
    // Class trials: summoned minions never count.
    if (!m.minionOf) {
      trialAdd(game, p, 'kill');
      if (m.tier) trialAdd(game, p, 'elite');
      if (hasDebuff(m.status, game.world.simTime)) trialAdd(game, p, 'statusKill');
      if (Math.hypot(m.x - p.x, m.y - p.y) >= FAR_KILL_TILES) trialAdd(game, p, 'farKill');
      if (attacker.skill) trialAdd(game, p, 'skillKill');
      if (nightNow(game)) trialAdd(game, p, 'nightKill');
    }
  }
  // Skill scrolls / fragments (scrollDrops.ts): the killer of a normal / elite / champion monster (not minions, not bosses).
  if (attacker && 'player' in attacker && !m.minionOf && !def.boss && !def.nestBoss && !def.dungeonBoss) {
    giveScrollDrop(game, attacker.player, killSource(m.tier));
  }
  // The killer (or tower owner) and the party members together with them (kills.ts).
  const pay = killerP ? new KillPay(game, m, killerP) : null;
  if (pay && attacker) game.party.quests.onKill(pay.team, m);
  if (pay && killerP) game.gods?.onKill(m, killerP, pay.team, def.family, def.behavior === 'neutral' || def.behavior === 'passive');
  // Outlaws: reputation with the people they plague (factions.ts, REP_SOURCES 'outlaw').
  if (pay && !m.minionOf && !m.faction && outlawOf(m.kind)) for (const p of pay.team) game.factions.onKill(p, m.kind);
  // Class mastery (awakening.ts MASTERY_XP): kills; minions count half; bosses pay their contributors instead.
  if (pay && attacker && 'player' in attacker && !def.boss && !def.nestBoss && !def.dungeonBoss) {
    pay.mastery(MASTERY_XP.kill * (m.minionOf ? def.xp / 2 : def.xp));
  }
  // A raider killed inside a house pays like one outside; floors of dungeons and lairs have their own rules.
  if (m.zone && !game.rooms.byZone(m.zone)) {
    if (pay && attacker && 'player' in attacker && m.tier && !m.minionOf) {
      tierKillBonus(m, pay);
      pay.show(0.6);
    }
    game.dungeons.onMonsterDeath(m, attacker);
    return;
  }
  if (def.boss) {
    game.boss.onDeath(m);
    return;
  }
  // Zone bosses (rework phase 5, zoneBosses.ts) reward every contributor.
  if (game.zoneBosses?.onDeath(m)) {
    if (attacker && 'player' in attacker) pay?.story();
    return;
  }
  if (def.nestBoss) {
    // Nest boss: the nest rewards every helper (NEST_REWARD); the killer still counts a kill.
    if (attacker && 'player' in attacker) pay?.story();
    return;
  }
  if (!attacker || !pay) return;
  // Side quests (quests.ts, N): a kill credited to a player or a tower owner.
  for (const p of pay.team) game.quests.onKill(p, m.kind, m.x, m.y);
  // Summoned minions (necromancer, bosses): half XP, no drops.
  const base = m.minionOf ? Math.floor(def.xp / 2) : def.xp;
  if ('towerOwner' in attacker) {
    pay.xpAtPlayers(base);
    pay.story();
    return;
  }
  // Talents (scavenger, coin_finder) through rollMonsterDrops.
  if (!m.minionOf) pay.drop(rollMonsterDrops(pay.looter, def.drops).map((slot) => ({ slot })));
  const give = pay.xp(base);
  tierKillBonus(m, pay);
  pay.show();
  give();
  pay.story();
}

/**
 * Damages an outdoor building (raiders). A house keeps at least 1 hp (playerHouse.ts: raiders come in instead); any other building
 * is destroyed at 0 HP (gone, nothing refunded, contents lost; the owner gets the wall_down alert). Furniture is never damaged.
 * `byRaider`: the owner gets the raid alert (alerts.ts).
 */
export function damageBuilding(game: Game, b: Building, amount: number, byRaider = false): void {
  if (b.room || !game.world.buildings.has(b.id) || !(amount > 0)) return;
  b.hp = b.type === 'core' ? Math.max(1, b.hp - amount) : b.hp - amount;
  if (byRaider) noteRaidHit(game, b.ownerKey);
  game.sendNear(b.x + 0.5, b.y + 0.5, { t: 'fx', kind: 'dmg', x: b.x + 0.5, y: b.y + 0.5, amount: Math.round(amount) });
  if (b.type === 'core') houseChanged(game, b);
  else if (b.hp > 0) game.broadcastBuilding(b);
  else removeBuilding(game, b, 'destroyed');
}
