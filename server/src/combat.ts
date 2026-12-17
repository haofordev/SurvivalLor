/**
 * Damage to players, monsters, and buildings (shared by player actions, skills, monsters, house turrets, bosses).
 * Every number comes from the one pipeline in shared/combat.ts: playerHitDamage for hits by players (playerHit below),
 * monsterHitOnPlayer for hits on players (damagePlayer with fromMonster). Each modifier is applied exactly once there.
 */
import {
  COMBAT,
  FOG_DAMAGE_MULT,
  FOG_DAMAGE_TAKEN_MULT,
  ITEMS,
  MONSTERS,
  addItem,
  critChance,
  monsterHitOnPlayer,
  playerHitDamage,
  slotLevel,
  weaponStats,
  type MonsterKind,
} from '../../shared/index';
import { removeBuilding } from './buildings';
import type { Game, Session } from './game';
import { log } from './log';
import type { Monster } from './monsters';
import { zoneOf, type Player } from './players';
import { round2 } from './util';
import type { Building } from './world';
import { giveXp, giveXpWithFx } from './xp';

/** Who dealt the damage: a player (drops + XP to them) or a house turret (XP to its owner, drops lost). */
export type Attacker = { player: Player; session: Session | null } | { towerOwner: string };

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

/** Crit chance of the held weapon of `p`, Battle Focus included. */
export function playerCritChance(game: Game, p: Player): number {
  return critChance(weaponStats(p.inv[p.sel]?.item ?? null), focusBonus(game, p));
}

/** Crit chance bonus of an active Battle Focus (0 when none). */
export function focusBonus(game: Game, p: Player): number {
  return p.focusUntil > game.world.simTime ? p.focusBonus : 0;
}

/**
 * One hit of player `p` with the item it holds, through playerHitDamage: weapon + its upgrade level, Strength, gear
 * Attack, `skillMult`, night fog (env), and a crit roll (weapon crit + Battle Focus) unless `forceCrit` decides it.
 */
export function playerHit(game: Game, p: Player, skillMult = 1, forceCrit?: boolean): { amount: number; crit: boolean } {
  const slot = p.inv[p.sel];
  const held = slot?.item ?? null;
  const w = weaponStats(held);
  const crit = forceCrit ?? rollCrit(critChance(w, focusBonus(game, p)));
  const amount = playerHitDamage({
    base: w.damage,
    // Only items with damage of their own get stronger with their upgrade level (a held gear piece is a fist).
    upgrade: held && ITEMS[held].damage ? slotLevel(slot) : 0,
    strengthMult: p.eff.damageMult,
    gearAtk: p.gear.atk,
    skillMult,
    envMult: game.fogged(p) ? FOG_DAMAGE_MULT : 1,
    crit,
  });
  return { amount, crit };
}

/**
 * Damages a player. `fromMonster` = a monster or boss hit: monsterHitOnPlayer (toughness talent, gear thủ, night fog,
 * per-hit cap; `boss` = the boss cap) and it cancels a treasure opening. Starvation and the like do none of that.
 */
export function damagePlayer(
  game: Game,
  p: Player,
  amount: number,
  opts: { fx?: boolean; fromMonster?: boolean; boss?: boolean; by?: string } = {},
): void {
  if (p.dead || !(amount > 0)) return;
  const dmg = opts.fromMonster
    ? monsterHitOnPlayer({
        amount,
        toughnessMult: p.eff.damageTakenMult,
        def: p.gear.def,
        envMult: game.fogged(p) ? FOG_DAMAGE_TAKEN_MULT : 1,
        maxHp: p.eff.maxHp,
        boss: !!opts.boss,
      })
    : amount;
  if (!(dmg > 0)) return;
  p.hp -= dmg;
  p.lastDamageSim = game.world.simTime;
  if (opts.fromMonster) game.treasures.onPlayerDamaged(p);
  if (opts.fx !== false) game.sendNear(p.x, p.y, { t: 'fx', kind: 'dmg', x: round2(p.x), y: round2(p.y), amount: Math.round(dmg) }, zoneOf(p));
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
    p.focusUntil = 0; // Battle Focus ends with death (skill cooldowns keep running)
    game.systemChat(`${p.display} đã gục ngã`);
    // `by` (the monster kind, or what else killed them) only goes to the server log.
    log(`${p.name} died${opts.by ? ` (${opts.by}${game.fogged(p) ? ', in the fog' : ''})` : ''}`);
  }
}

/** A monster's own hit (or a multiple of it, boss skills) on a player: the boss cap for bosses. */
export function monsterHitsPlayer(game: Game, m: Monster, p: Player, amount: number, by: string = m.kind): void {
  damagePlayer(game, p, amount, { fromMonster: true, boss: isBossKind(m.kind), by });
}

/** COMBAT re-exported for server modules that only need the config. */
export { COMBAT };

/**
 * Damages a monster; on death removes it and rewards the attacker. Works for open-world monsters (game.monsters)
 * and dungeon monsters (Monster.zone: their floor's own map; dungeons.ts pays their rewards).
 */
export function damageMonster(game: Game, m: Monster, amount: number, attacker?: Attacker, showFx = true, crit = false): void {
  const map = m.zone ? game.dungeons.monstersOf(m.zone) : game.monsters;
  if (!(amount > 0) || !map || map.get(m.id) !== m) return;
  const def = MONSTERS[m.kind];
  const dealt = Math.min(amount, Math.max(0, m.hp));
  m.hp -= amount;
  if (def.boss && attacker && 'player' in attacker) game.boss.recordDamage(attacker.player.key, dealt);
  if (def.nestBoss && attacker && 'player' in attacker) game.nests.recordDamage(m, attacker.player.key, dealt);
  if (def.dungeonBoss && attacker && 'player' in attacker) game.dungeons.recordDamage(m, attacker.player.key, dealt);
  // Fog hits do tiny damage: show one decimal instead of a rounded 0.
  if (showFx) {
    const shown = amount < 1 ? Math.round(amount * 10) / 10 : Math.round(amount);
    game.sendNear(m.x, m.y, { t: 'fx', kind: crit ? 'crit' : 'dmg', x: round2(m.x), y: round2(m.y), amount: shown }, m.zone);
  }
  if (m.hp > 0) return;
  map.delete(m.id);
  if (m.zone) {
    game.dungeons.onMonsterDeath(m, attacker);
    return;
  }
  if (def.boss) {
    game.boss.onDeath(m);
    return;
  }
  if (m.nestId) game.nests.onMonsterDeath(m);
  if (def.nestBoss) {
    // Nest boss: the nest rewards every helper (NEST_REWARD); the killer still counts a kill.
    if (attacker && 'player' in attacker) game.story.onKill(attacker.player);
    return;
  }
  if (!attacker) return;
  if ('towerOwner' in attacker) {
    const owner = game.players.get(attacker.towerOwner);
    if (owner) {
      giveXpWithFx(game, owner, def.xp);
      game.story.onKill(owner);
    }
    return;
  }
  const { player, session } = attacker;
  const parts: string[] = [];
  let overflow = false;
  for (const drop of def.drops) {
    if (drop.chance !== undefined && Math.random() >= drop.chance) continue;
    const got = drop.qty - addItem(player.inv, drop.item, drop.qty);
    if (got > 0) parts.push(`+${got} ${ITEMS[drop.item].icon}`);
    if (got < drop.qty) overflow = true;
  }
  if (def.xp > 0) parts.push(`· +${def.xp} XP`);
  if (session && parts.length) game.send(session, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y), text: parts.join(' ') });
  if (session && overflow) game.toast(session, 'Túi đồ đã đầy', 'error');
  giveXp(game, player, def.xp);
  game.story.onKill(player);
}

/** Damages a building. A house only loses armor (clamped at 0, never destroyed); other buildings break at 0. */
export function damageBuilding(game: Game, b: Building, amount: number): void {
  if (!game.world.buildings.has(b.id) || !(amount > 0)) return;
  if (b.type === 'core') {
    game.houses.damage(b, amount);
    return;
  }
  b.hp -= amount;
  game.sendNear(b.x + 0.5, b.y + 0.5, { t: 'fx', kind: 'dmg', x: b.x + 0.5, y: b.y + 0.5, amount: Math.round(amount) });
  if (b.hp > 0) game.broadcastBuilding(b);
  else removeBuilding(game, b);
}
