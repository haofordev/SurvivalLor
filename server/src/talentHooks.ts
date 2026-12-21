/**
 * Round B talents (2026-12-18): small helpers that apply the TalentEffects fields of shared/progression.ts at their
 * call sites, so every system reads the same rule and test-talents.ts can check each one. p.eff is the player's
 * TalentEffects (players.ts refreshEffects). The randomness goes through `talentRandom` (tests replace it).
 *
 * Combat-side helpers (combat.ts belongs to the classes agent; call them there):
 * - talentCritBonus(p): ADD to the crit bonus wherever a player's crit chance is computed
 *   (combat.ts playerCritChance and playerHit: `p.power.critBonus + focusBonus(game, p) + talentCritBonus(p)`).
 *   COMBAT.maxCritChance still caps inside critChance().
 * - talentBossMult(p, m): MULTIPLY a player's damage on a monster (combat.ts damageMonster, first line after the
 *   `map.get(m.id) !== m` guard: `if (attacker && 'player' in attacker) amount *= talentBossMult(attacker.player, m);`).
 *   1 on non-bosses.
 * - onTalentKill(game, p): when a player kills a monster (combat.ts damageMonster, right after `map.delete(m.id)`:
 *   `if (attacker && 'player' in attacker) onTalentKill(game, attacker.player);`): bloodlust heal.
 * - talentDropChance(p, chance) / talentCoins(p, qty): monster loot (combat.ts damageMonster drop loop, see
 *   rollMonsterDrops, and tierKillBonus coins / gearChance).
 */
import { rankPassiveMult, CLASS_PASSIVES, MONSTERS, type ItemId, type MonsterKind, type TalentEffects } from '../../shared/index';
import type { Game } from './game';
import type { Player } from './players';

/** One entry of MonsterDef.drops. */
type DropDef = { item: ItemId; qty: number; chance?: number };

/** World boss, nest boss or dungeon boss (same test as combat.ts isBossKind; kept here so this file imports no combat code). */
function isBoss(kind: MonsterKind): boolean {
  const d = MONSTERS[kind];
  return !!(d.boss || d.nestBoss || d.dungeonBoss);
}

/** Random source of every talent roll (double gather, thrifty refund, coin rounding, drop chances). */
const defaultRandom = (): number => Math.random(); // late-bound: tests that swap Math.random still drive it
let rng: () => number = defaultRandom;
export function setTalentRandom(fn: (() => number) | null): void {
  rng = fn ?? defaultRandom;
}
export function talentRandom(): number {
  return rng();
}

/** `x` rounded to a whole number at random (2.3 → 2 or 3, 3 with chance 0.3), so small multipliers still count on average. */
export function randomRound(x: number): number {
  if (!(x > 0)) return 0;
  const f = Math.floor(x);
  return f + (rng() < x - f ? 1 : 0);
}

// ---------------------------------------------------------------- combat (call from combat.ts)

/** crit_eye: added to the crit chance bonus. */
export function talentCritBonus(p: Player): number {
  return p.eff.critBonus;
}

/** boss_slayer: damage × on bosses (world boss, nest boss, dungeon boss); 1 otherwise. */
export function talentBossMult(p: Player, m: { kind: MonsterKind }): number {
  return isBoss(m.kind) ? p.eff.bossDamageMult : 1;
}

/** bloodlust: heal killHeal × max hp on a monster kill (alive players only). Returns the hp healed. */
export function onTalentKill(game: Game, p: Player): number {
  if (p.dead || !(p.eff.killHeal > 0)) return 0;
  const heal = Math.min(p.eff.maxHp - p.hp, p.eff.maxHp * p.eff.killHeal);
  if (heal <= 0) return 0;
  p.hp += heal;
  void game;
  return heal;
}

// ---------------------------------------------------------------- loot

/** scavenger: a monster drop chance after the talent, at most 1. Guaranteed drops (no chance) stay guaranteed. */
export function talentDropChance(p: Player | null | undefined, chance: number): number {
  return Math.min(1, chance * (p?.eff.dropChanceMult ?? 1));
}

/** coin_finder: coins from a monster or a treasure chest, × coinMult rounded at random. */
export function talentCoins(p: Player | null | undefined, qty: number): number {
  const m = p?.eff.coinMult ?? 1;
  return m === 1 ? qty : randomRound(qty * m);
}

/**
 * A monster's item drops for killer `p`: each DropDef rolled with talentDropChance, coin quantities through
 * talentCoins. combat.ts damageMonster can replace its loop with
 * `for (const drop of rollMonsterDrops(player, def.drops)) { const got = drop.qty - addItem(...); ... }`.
 */
export function rollMonsterDrops(p: Player | null | undefined, drops: readonly DropDef[]): { item: ItemId; qty: number }[] {
  const out: { item: ItemId; qty: number }[] = [];
  for (const d of drops) {
    if (d.chance !== undefined && rng() >= talentDropChance(p, d.chance)) continue;
    const qty = d.item === 'coin' ? talentCoins(p, d.qty) : d.qty;
    if (qty > 0) out.push({ item: d.item, qty });
  }
  return out;
}

// ---------------------------------------------------------------- gathering, crafting

/** lucky_gather: how many times a gather hit pays (2 with chance doubleGather, else 1). */
export function gatherYieldMult(p: Player): number {
  return p.eff.doubleGather > 0 && rng() < p.eff.doubleGather ? 2 : 1;
}

/** thrifty: true when this craft takes no ingredients. */
export function craftIsFree(p: Player): boolean {
  return p.eff.craftRefund > 0 && rng() < p.eff.craftRefund;
}

// ---------------------------------------------------------------- XP

/**
 * Every XP gain × this: scholar talent (eff.xpMult) × the wanderer class passive (CLASS_PASSIVES.wanderer.xp,
 * while wanderer is the active class). xp.ts giveXp applies it, so callers pass the base amount.
 */
export function xpGainMult(p: Pick<Player, 'eff' | 'cls' | 'rank'>): number {
  return p.eff.xpMult * (p.cls === 'wanderer' ? 1 + CLASS_PASSIVES.wanderer.xp * rankPassiveMult(p.rank) : 1);
}

// ---------------------------------------------------------------- survival

/** cold_blood: the felt temperature after the talent: + coldResist while below 22 °C, never pushed above 22 °C. */
export function feelsWithColdResist(feels: number, eff: Pick<TalentEffects, 'coldResist'>): number {
  const COMFY = 22;
  if (!(eff.coldResist > 0) || feels >= COMFY) return feels;
  return Math.min(COMFY, feels + eff.coldResist);
}

/** Talents applying to a chance or a time are read through these, so the tests check the same numbers. */
export function illnessChance(p: Pick<Player, 'eff'>, chance: number): number {
  return chance * p.eff.illnessMult;
}

// Market order limit: shared/shop.ts marketOrderLimit(p.eff) (stall_keeper), used by market.ts and the client.
