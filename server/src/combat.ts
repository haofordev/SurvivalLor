/** Damage to players, monsters, and buildings (shared by player actions, monsters, house turrets, the boss). */
import { FOG_DAMAGE_TAKEN_MULT, ITEMS, MONSTERS, addItem } from '../../shared/index';
import { removeBuilding } from './buildings';
import type { Game, Session } from './game';
import { log } from './log';
import type { Monster } from './monsters';
import type { Player } from './players';
import { round2 } from './util';
import type { Building } from './world';
import { giveXp, giveXpWithFx } from './xp';

/** Who dealt the damage: a player (drops + XP to them) or a house turret (XP to its owner, drops lost). */
export type Attacker = { player: Player; session: Session | null } | { towerOwner: string };

/**
 * Damages a player. `fromMonster` applies the toughness talent and the night fog (all monster / boss
 * sources) and cancels a treasure opening; starvation does none of that.
 */
export function damagePlayer(game: Game, p: Player, amount: number, opts: { fx?: boolean; fromMonster?: boolean } = {}): void {
  if (p.dead || !(amount > 0)) return;
  const dmg = opts.fromMonster ? amount * p.eff.damageTakenMult * (game.fogged(p) ? FOG_DAMAGE_TAKEN_MULT : 1) : amount;
  p.hp -= dmg;
  p.lastDamageSim = game.world.simTime;
  if (opts.fromMonster) game.treasures.onPlayerDamaged(p);
  if (opts.fx !== false) game.sendNear(p.x, p.y, { t: 'fx', kind: 'dmg', x: round2(p.x), y: round2(p.y), amount: Math.round(dmg) });
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
    game.systemChat(`${p.display} đã gục ngã`);
    log(`${p.name} died`);
  }
}

/** Damages a monster; on death removes it and rewards the attacker. */
export function damageMonster(game: Game, m: Monster, amount: number, attacker?: Attacker, showFx = true): void {
  if (!(amount > 0) || !game.monsters.has(m.id)) return;
  const def = MONSTERS[m.kind];
  const dealt = Math.min(amount, Math.max(0, m.hp));
  m.hp -= amount;
  if (def.boss && attacker && 'player' in attacker) game.boss.recordDamage(attacker.player.key, dealt);
  if (def.nestBoss && attacker && 'player' in attacker) game.nests.recordDamage(m, attacker.player.key, dealt);
  // Fog hits do tiny damage: show one decimal instead of a rounded 0.
  if (showFx) game.sendNear(m.x, m.y, { t: 'fx', kind: 'dmg', x: round2(m.x), y: round2(m.y), amount: amount < 1 ? Math.round(amount * 10) / 10 : Math.round(amount) });
  if (m.hp > 0) return;
  game.monsters.delete(m.id);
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
