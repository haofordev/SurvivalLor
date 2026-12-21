/**
 * Damage to players, monsters, and buildings (shared by player actions, skills, monsters, house turrets, bosses).
 * Every number comes from the one pipeline in shared/combat.ts: playerHitDamage for hits by players (playerHit below),
 * monsterHitOnPlayer for hits on players (damagePlayer with fromMonster). Each modifier is applied exactly once there.
 *
 * RPG overhaul 2026-12-18: class power (shared/power.ts, Player.power), statuses (status.ts), item rarity, monster
 * armor and tiers (elite / champion kill rewards here: more XP, coins, a chance of a rolled weapon / gear piece).
 */
import {
  MASTERY_XP,
  passiveScale,
  rankPassiveMult,
  BEAST_KINDS,
  CLASS_PASSIVES,
  COMBAT,
  EXHAUSTED_DAMAGE,
  REST_EXHAUSTED,
  ITEMS,
  MAGIC_BASE_DAMAGE,
  MONSTERS,
  MONSTER_TIERS,
  addItem,
  critChance,
  monsterHitOnPlayer,
  playerHitDamage,
  qualityMult,
  slotLevel,
  slotRarity,
  statusPower,
  statusTakenMult,
  statusVulnMult,
  hasStatus,
  typeMult,
  warriorCrowdBonus,
  weaponDamageType,
  weaponStats,
  type DamageType,
  type MonsterKind,
  type MonsterTier,
  type Slot,
} from '../../shared/index';
import { noteRaidHit } from './alerts';
import { onMonsterKilled, onPlayerDeath } from './lifecycle';
import { removeBuilding } from './buildings';
import { untouchable } from './protection';
import type { Game, Session } from './game';
import { log } from './log';
import { monsterRadius, type Monster } from './monsters';
import { usableHeld, zoneOf, type Player } from './players';
import { wearArmor } from './durability';
import { sunderOf } from './weaponTraits';
import { classBeastMult, classToolMeleeMult, wardenNight } from './classes';
import { giveScrollDrop, killSource } from './scrollDrops';
import { giveMastery } from './mastery';
import { applyStatus } from './status';
import { onTalentKill, rollMonsterDrops, talentBossMult, talentCoins, talentCritBonus, talentDropChance } from './talentHooks';
import { putSlot, round2 } from './util';
import type { Building } from './world';
import { giveXp, giveXpWithFx } from './xp';
import { baseLevel, giveSlots, killXp, levelEquipment, levelExtras } from './worldLevel';

/** Who dealt the damage: a player (drops + XP to them) or a house turret (XP to its owner, drops lost). */
export type Attacker = { player: Player; session: Session | null } | { towerOwner: string };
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

/** Crit chance of the held weapon of `p`: weapon + power (AGI, ranger, affixes) + Battle Focus + crit_eye talent, capped. */
export function playerCritChance(game: Game, p: Player): number {
  return critChance(weaponStats(usableHeld(p)?.item ?? null), p.power.critBonus + focusBonus(game, p) + talentCritBonus(p));
}

/** Assassin opener (×), night warden night damage (+) and hunter beast damage (×) of `p` on `t` (1 = none). */
export function classHitMult(game: Game, p: Player, t: Monster | undefined): number {
  let m = 1;
  if (wardenNight(game, p)) m *= 1 + CLASS_PASSIVES.night_warden.nightDamage * rankPassiveMult(p.rank);
  if (t) {
    m *= classBeastMult(p, t.kind);
    if (p.cls === 'assassin' && t.hp >= t.maxHp) m *= passiveScale(CLASS_PASSIVES.assassin.opener, p.rank);
  }
  return m;
}

/** venom_blade (Tẩm độc) poison of a melee hit (normal or skill) of `p` that dealt `amount` to `mon`. */
export function onMeleeLanded(game: Game, p: Player, mon: Monster, amount: number): void {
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
export function monstersOfPlayer(game: Game, p: Player): Map<string, Monster> {
  const z = zoneOf(p);
  return (z ? game.dungeons.monstersOf(z) : game.monsters) ?? new Map();
}

export interface PlayerHitOpts {
  /** Damage type; missing = the held weapon's (weaponDamageType). */
  type?: DamageType;
  /** The monster hit: armor, mark (statusVulnMult) and the ranger's mark bonus. */
  target?: Monster;
  /** Ignore the target's armor (shield breaker). */
  ignoreArmor?: boolean;
  /** HitInputs.traitMult: the held weapon's trait on this hit (weaponTraits.ts beginAttack). */
  traitMult?: number;
  /** Magic without a magic weapon held: MAGIC_BASE_DAMAGE instead of the held item (druid spells, spirit). */
  magicBase?: boolean;
}

/**
 * One hit of player `p` with the item it holds, through playerHitDamage: weapon base × rarity × upgrade, Strength
 * talent, class + attributes of the damage type (× warrior crowd bonus for melee), gear Attack, `skillMult`, statuses
 * (rage, mark), target armor − penetration, and a crit roll unless `forceCrit` decides it.
 */
export function playerHit(game: Game, p: Player, skillMult = 1, forceCrit?: boolean, opts: PlayerHitOpts = {}): { amount: number; crit: boolean } {
  const now = game.world.simTime;
  const slot = usableHeld(p); // broken or above the character's level = bare hands
  const held = slot?.item ?? null;
  const w = weaponStats(held);
  const type = opts.type ?? weaponDamageType(w);
  // Druid spells work with anything held: a magic weapon lends its damage, rarity and level, else MAGIC_BASE_DAMAGE.
  const useMagicBase = type === 'magic' && !!opts.magicBase && !w.ranged?.magic;
  const isWeapon = !!(held && ITEMS[held].damage);
  const base = useMagicBase ? MAGIC_BASE_DAMAGE : w.damage;
  let classMult = typeMult(p.power, type);
  if (type === 'melee') classMult *= classToolMeleeMult(p, held);
  if (type === 'melee' && p.cls === 'warrior') {
    let near = 0;
    const R = CLASS_PASSIVES.warrior.crowdRadius;
    for (const m of monstersOfPlayer(game, p).values()) if (m.hp > 0 && Math.hypot(m.x - p.x, m.y - p.y) <= R + monsterRadius(m.kind)) near++;
    classMult *= 1 + warriorCrowdBonus(p.cls, near, p.rank);
  }
  const t = opts.target;
  let statusMult = (1 + statusPower(p.status, 'rage', now)) * classHitMult(game, p, opts.target);
  // Survival 2026-12-18: exhausted (rest < REST_EXHAUSTED) hits weaker; covers melee, ranged and skills.
  if (p.surv.rest < REST_EXHAUSTED) statusMult *= EXHAUSTED_DAMAGE;
  if (t) {
    statusMult *= statusVulnMult(t.status, now);
    if (p.cls === 'ranger' && hasStatus(t.status, 'marked', now)) statusMult *= 1 + CLASS_PASSIVES.ranger.markBonus * rankPassiveMult(p.rank);
  }
  const crit = forceCrit ?? rollCrit(critChance(w, p.power.critBonus + focusBonus(game, p) + talentCritBonus(p)));
  const amount = playerHitDamage({
    base,
    rarity: useMagicBase || !isWeapon ? 0 : slotRarity(slot),
    quality: useMagicBase || !isWeapon ? 1 : qualityMult(slot),
    // Only items with damage of their own get stronger with their upgrade level (a held gear piece is a fist).
    upgrade: !useMagicBase && isWeapon ? slotLevel(slot) : 0,
    strengthMult: p.eff.damageMult,
    classMult,
    gearAtk: p.power.atk,
    skillMult,
    traitMult: opts.traitMult,
    statusMult,
    armor: t && !opts.ignoreArmor ? monsterArmor(t) - sunderOf(t, now) : 0,
    pen: p.power.pen + (w.trait?.kind === 'reload' && type === 'ranged' ? w.trait.pen : 0),
    crit,
    critMult: p.power.critMult,
  });
  p.lastCombatSim = now;
  return { amount, crit };
}

/**
 * Damages a player. `fromMonster` = a monster or boss hit: monsterHitOnPlayer (toughness talent and class passive,
 * defense from power, statuses, per-hit cap; `boss` = the boss cap) and it cancels a treasure opening.
 * Starvation, damage over time and the like do none of that. Returns the damage dealt.
 */
export function damagePlayer(
  game: Game,
  p: Player,
  amount: number,
  opts: { fx?: boolean; fromMonster?: boolean; boss?: boolean; by?: string } = {},
): number {
  if (p.dead || !(amount > 0)) return 0;
  if (p.guard && opts.by !== 'admin') return 0; // protected time (protection.ts)
  const now = game.world.simTime;
  const dmg = opts.fromMonster
    ? monsterHitOnPlayer({
        amount,
        toughnessMult: p.eff.damageTakenMult,
        def: p.power.def,
        // Round B: night warden takes × nightTaken at night.
        statusMult: statusTakenMult(p.status, now) * (wardenNight(game, p) ? passiveScale(CLASS_PASSIVES.night_warden.nightTaken, p.rank) : 1),
        maxHp: p.eff.maxHp,
        boss: !!opts.boss,
      })
    : amount;
  if (!(dmg > 0)) return 0;
  p.hp -= dmg;
  p.lastDamageSim = now;
  if (opts.fromMonster) {
    p.lastCombatSim = now;
    game.treasures.onPlayerDamaged(p);
  }
  if (opts.fx !== false) game.sendNear(p.x, p.y, { t: 'fx', kind: 'dmg', x: round2(p.x), y: round2(p.y), amount: Math.round(dmg) }, zoneOf(p));
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
    p.status = []; // every status ends with death (Battle Focus too; skill cooldowns keep running)
    // Permadeath (lifecycle.ts, agent T): the character ends here (its own chat line); otherwise the old line.
    if (!onPlayerDeath(game, p, opts.by)) game.systemChat(`${p.display} đã gục ngã`);
    // `by` (the monster kind, or what else killed them) only goes to the server log.
    log(`${p.name} died${opts.by ? ` (${opts.by})` : ''}`);
  }
  return dmg;
}

/** 'venomous' mod: chance, seconds and dps (fraction of the hit) of the poison it puts on. */
export const VENOMOUS = { chance: 0.4, dur: 4, power: 0.3 } as const;
/** 'vampiric' mod: the monster heals this fraction of the damage it deals. */
export const VAMPIRIC_HEAL = 0.3;

/**
 * A monster's own hit (or a multiple of it, boss skills; melee or ranged) on a player: the boss cap for bosses.
 * Evade makes it miss; the player's statuses and defense reduce it; counter reflects; the monster's onHit status,
 * 'venomous' and 'vampiric' mods apply. Returns the damage dealt (0 on a miss).
 */
export function monsterHitsPlayer(game: Game, m: Monster, p: Player, amount: number, by: string = m.kind, opts: { noOnHit?: boolean } = {}): number {
  if (untouchable(p) || !(amount > 0)) return 0;
  const now = game.world.simTime;
  const zone = zoneOf(p);
  if (hasStatus(p.status, 'evade', now)) {
    game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.8), text: 'trượt' }, zone);
    p.lastCombatSim = now;
    return 0;
  }
  const dealt = damagePlayer(game, p, amount, { fromMonster: true, boss: isBossKind(m.kind), by });
  if (!(dealt > 0)) return 0;
  wearArmor(game, p); // durability.ts: once per monster hit taken
  const counter = statusPower(p.status, 'counter', now);
  if (counter > 0 && m.hp > 0) {
    const reflect = Math.max(1, Math.round(counter * amount));
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'slash', x: round2(p.x), y: round2(p.y), a: round2(Math.atan2(m.y - p.y, m.x - p.x)), r: 1.2 }, zone);
    damageMonster(game, m, reflect, { player: p, session: game.sessionOf(p.key) ?? null }, true, false);
  }
  if (!p.dead && !opts.noOnHit) {
    const oh = MONSTERS[m.kind].onHit;
    if (oh && Math.random() < oh.chance) applyStatus(game, { kind: 'player', p }, oh.id, oh.dur, oh.power * dealt, m.id);
    if (m.mods?.includes('venomous') && Math.random() < VENOMOUS.chance) applyStatus(game, { kind: 'player', p }, 'poison', VENOMOUS.dur, VENOMOUS.power * dealt, m.id);
  }
  if (m.mods?.includes('vampiric') && m.hp > 0) m.hp = Math.min(m.maxHp, m.hp + VAMPIRIC_HEAL * dealt);
  return dealt;
}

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
 * `parts` collects the "+N 🟡" texts. Returns whether the bag overflowed.
 */
export function tierKillBonus(game: Game, m: Monster, player: Player, parts: string[]): boolean {
  if (!m.tier || m.minionOf) return false;
  const T = MONSTER_TIERS[m.tier];
  const def = MONSTERS[m.kind];
  let overflow = false;
  const extraXp = killXp(m, player.level, def.xp * (T.xp - 1));
  if (extraXp > 0) {
    giveXp(game, player, extraXp);
    parts.push(`· +${extraXp} XP ${T.name}`);
  }
  const coins = talentCoins(player, T.coins);
  if (coins > 0) {
    const got = coins - addItem(player.inv, 'coin', coins);
    if (got > 0) parts.push(`+${got} ${ITEMS.coin.icon}`);
    if (got < coins) overflow = true;
  }
  if (Math.random() < talentDropChance(player, T.gearChance)) {
    const slot = rollTierDrop(m.tier, baseLevel(m), player);
    if (putSlot(player.inv, slot)) parts.push(`+ ${ITEMS[slot.item].icon} ${ITEMS[slot.item].name}`);
    else overflow = true;
  }
  // Smithing: mana crystals (dungeon floors: dungeons.ts adds its own) and tier-3 plans.
  if (giveSlots(player, levelExtras(player, { from: 'kill', kind: m.kind, tier: m.tier, level: Math.max(8, baseLevel(m)) }, { source: m.tier, level: baseLevel(m) }), parts)) overflow = true;
  return overflow;
}

/**
 * Damages a monster; on death removes it and rewards the attacker. Works for open-world monsters (game.monsters)
 * and dungeon monsters (Monster.zone: their floor's own map; dungeons.ts pays their rewards, the tier bonus is here).
 */
export function damageMonster(game: Game, m: Monster, amount: number, attacker?: Attacker | NpcAttacker, showFx = true, crit = false): void {
  const map = m.zone ? game.dungeons.monstersOf(m.zone) : game.monsters;
  if (!(amount > 0) || !map || map.get(m.id) !== m) return;
  if (attacker && 'player' in attacker) amount *= talentBossMult(attacker.player, m); // boss_slayer talent
  if (m.zone) amount *= game.lairs.damageTakenMult(m); // lair totems shield (lairs.ts)
  const def = MONSTERS[m.kind];
  const dealt = Math.min(amount, Math.max(0, m.hp));
  m.hp -= amount;
  m.lastHurt = game.world.simTime;
  if (m.hidden) m.hidden = false; // a hit ambusher is revealed
  if (attacker && 'player' in attacker) attacker.player.lastCombatSim = game.world.simTime;
  if (def.boss && attacker && 'player' in attacker) game.boss.recordDamage(attacker.player.key, dealt);
  if (m.zone && attacker && 'player' in attacker) game.lairs.recordDamage(m, attacker.player.key, dealt); // lair eligibility (lairs.ts)
  if (def.dungeonBoss && attacker && 'player' in attacker) game.dungeons.recordDamage(m, attacker.player.key, dealt);
  if (!m.zone && attacker && 'player' in attacker) game.events?.recordDamage(m, attacker.player.key, dealt); // world events (agent W)
  if (!m.zone && attacker && 'player' in attacker) game.npcs.ai.recordDamage(m, attacker.player.key, dealt); // settlement raids, NPC kills
  // Tiny hits (passive damage): show one decimal instead of a rounded 0.
  if (showFx) {
    const shown = amount < 1 ? Math.round(amount * 10) / 10 : Math.round(amount);
    game.sendNear(m.x, m.y, { t: 'fx', kind: crit ? 'crit' : 'dmg', x: round2(m.x), y: round2(m.y), amount: shown }, m.zone);
  }
  if (m.hp > 0) return;
  map.delete(m.id);
  if (attacker && 'npc' in attacker) attacker = game.npcs.ai.killCredit(m);
  if (!m.zone && attacker && 'player' in attacker) game.npcs.ai.onMonsterKilled(m, attacker.player.key);
  onMonsterKilled(game, m, attacker); // lifecycle.ts (agent T): raid log, kills of this life
  if (attacker && 'player' in attacker) onTalentKill(game, attacker.player); // bloodlust talent
  // Skill scrolls / fragments (scrollDrops.ts): the killer of a normal / elite / champion monster (not minions, not bosses).
  if (attacker && 'player' in attacker && !m.minionOf && !def.boss && !def.nestBoss && !def.dungeonBoss) {
    giveScrollDrop(game, attacker.player, killSource(m.tier));
  }
  // Class mastery (awakening.ts MASTERY_XP): kills; minions count half; bosses pay their contributors instead.
  if (attacker && 'player' in attacker && !def.boss && !def.nestBoss && !def.dungeonBoss) {
    giveMastery(game, attacker.player, MASTERY_XP.kill * (m.minionOf ? def.xp / 2 : def.xp));
  }
  if (m.zone) {
    if (attacker && 'player' in attacker && m.tier && !m.minionOf) {
      const parts: string[] = [];
      const overflow = tierKillBonus(game, m, attacker.player, parts);
      if (attacker.session && parts.length) game.send(attacker.session, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 0.6), text: parts.join(' ') });
      if (attacker.session && overflow) game.toast(attacker.session, 'Túi đồ đã đầy', 'error');
    }
    game.dungeons.onMonsterDeath(m, attacker);
    return;
  }
  if (def.boss) {
    game.boss.onDeath(m);
    return;
  }
  if (def.nestBoss) {
    // Nest boss: the nest rewards every helper (NEST_REWARD); the killer still counts a kill.
    if (attacker && 'player' in attacker) game.story.onKill(attacker.player);
    return;
  }
  if (!attacker) return;
  // Side quests (quests.ts, N): a kill credited to a player or a tower owner.
  const killer = 'towerOwner' in attacker ? game.players.get(attacker.towerOwner) : attacker.player;
  if (killer) (game as unknown as { quests?: { onKill?(p: Player, kind: MonsterKind, x: number, y: number): void } }).quests?.onKill?.(killer, m.kind, m.x, m.y);
  // Summoned minions (necromancer, bosses): half XP, no drops.
  const xp = killer ? killXp(m, killer.level, m.minionOf ? Math.floor(def.xp / 2) : def.xp) : 0;
  if ('towerOwner' in attacker) {
    const owner = game.players.get(attacker.towerOwner);
    if (owner) {
      giveXpWithFx(game, owner, xp);
      game.story.onKill(owner);
    }
    return;
  }
  const { player, session } = attacker;
  const parts: string[] = [];
  let overflow = false;
  if (!m.minionOf) {
    // Talents (scavenger, coin_finder) through rollMonsterDrops; round B hunter: +meat, +hide from beasts.
    const drops = rollMonsterDrops(player, def.drops);
    if (player.cls === 'hunter' && BEAST_KINDS.includes(m.kind)) {
      const H = CLASS_PASSIVES.hunter;
      drops.push({ item: 'raw_meat', qty: H.extraMeat }, { item: 'hide', qty: H.extraHide });
    }
    for (const drop of drops) {
      const got = drop.qty - addItem(player.inv, drop.item, drop.qty);
      if (got > 0) parts.push(`+${got} ${ITEMS[drop.item].icon}`);
      if (got < drop.qty) overflow = true;
    }
  }
  if (xp > 0) parts.push(`· +${xp} XP`);
  if (tierKillBonus(game, m, player, parts)) overflow = true;
  if (session && parts.length) game.send(session, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y), text: parts.join(' ') });
  if (session && overflow) game.toast(session, 'Túi đồ đã đầy', 'error');
  giveXp(game, player, xp);
  game.story.onKill(player);
}

/**
 * Damages a building (raiders, build mode 2026-12-18). The home core is never damaged; any other building is
 * destroyed at 0 HP (gone, nothing refunded, contents lost; the owner gets the wall_down alert). `byRaider`: the
 * owner gets the raid alert (alerts.ts).
 */
export function damageBuilding(game: Game, b: Building, amount: number, byRaider = false): void {
  if (b.type === 'core' || !game.world.buildings.has(b.id) || !(amount > 0)) return;
  b.hp -= amount;
  if (byRaider) noteRaidHit(game, b.ownerKey);
  game.sendNear(b.x + 0.5, b.y + 0.5, { t: 'fx', kind: 'dmg', x: b.x + 0.5, y: b.y + 0.5, amount: Math.round(amount) });
  if (b.hp > 0) game.broadcastBuilding(b);
  else removeBuilding(game, b, 'destroyed');
}
