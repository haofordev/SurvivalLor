/** XP, level-ups and talents (thiên phú: tiers bought with Talent Essence since 2026-12-18, progression.ts). */
import {
  CLASS_CHANGE_COMBAT_SEC,
  ESSENCE_PER_LEVEL,
  MAX_LEVEL,
  TALENTS,
  TIERS,
  talentBlock,
  talentNextCost,
  talentRefund,
  tierStep,
  xpToNext,
  type TalentId,
} from '../../shared/index';
import type { Game, Session } from './game';
import { log } from './log';
import { refreshEffects, setTalents, type Player } from './players';
import { randomRound, xpGainMult } from './talentHooks';
import { hasKey, round2 } from './util';

/**
 * XP actually gained from a base `amount`: × xpGainMult (scholar talent, wanderer class; round B 2026-12-18),
 * rounded at random so a +4% still counts on 1-XP gathers. Without a multiplier: Math.round as before.
 */
export function scaledXp(p: Player, amount: number): number {
  if (!(amount > 0)) return 0;
  const m = xpGainMult(p);
  return m === 1 ? Math.round(amount) : randomRound(amount * m);
}

/**
 * Adds XP (online or offline player), leveling up as many times as needed; every level-up gives ESSENCE_PER_LEVEL essence.
 * `amount` is the base XP: scaledXp applies the talent / class multiplier here, so callers never multiply it.
 */
export function giveXp(game: Game, p: Player, amount: number): void {
  addXp(game, p, scaledXp(p, amount));
}

/** Adds already-scaled XP. */
function addXp(game: Game, p: Player, gainedXp: number): void {
  if (!(gainedXp > 0) || p.level >= MAX_LEVEL) return;
  p.xp += gainedXp;
  let gained = 0;
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level++;
    gained++;
  }
  if (p.level >= MAX_LEVEL) p.xp = 0;
  if (!gained) return;
  p.essence += gained * ESSENCE_PER_LEVEL;
  // Max hp / hunger / stamina grow by VITAL_PER_LEVEL per level; the current values rise by as much.
  refreshEffects(p);
  log(`${p.name} reached level ${p.level}`);
  const s = game.sessionOf(p.key);
  if (s) game.banner(s, 'level', `Lên cấp ${p.level}!`, `+${gained * ESSENCE_PER_LEVEL} ✨ tinh hoa thiên phú · ❤ ${p.eff.maxHp} · 🍗 ${p.eff.maxHunger} · ⚡ ${p.eff.maxStamina}`);
}

/** XP with a floating "+N XP" over the player (when online). */
export function giveXpWithFx(game: Game, p: Player, amount: number): void {
  const gained = scaledXp(p, amount);
  const s = game.sessionOf(p.key);
  if (s && s.inWorld && gained > 0) game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `+${gained} XP` });
  addXp(game, p, gained);
}

/** C2S talent { id }: learn at F or raise one tier, paying essence (talentBlock / talentNextCost). */
export function handleTalent(game: Game, s: Session, p: Player, m: Record<string, unknown>): void {
  const id = m.id;
  if (!hasKey(TALENTS, id)) return;
  const tid = id as TalentId;
  const def = TALENTS[tid];
  const cur = p.talents[tid];
  const block = talentBlock(tid, p.level, p.talents, p.essence);
  if (block) {
    const cost = talentNextCost(tid, p.talents);
    const reason =
      block === 'unknown'
        ? `${def.name} đang tạm khóa`
        : block === 'level'
          ? `Cần đạt cấp ${def.minLevel} để học ${def.name}`
          : block === 'cap'
            ? `${def.name} đã ở bậc cao nhất có thể nâng bằng tinh hoa`
            : `Cần ${cost} ✨ tinh hoa (đang có ${p.essence})`;
    game.toast(s, reason, 'error');
    return;
  }
  const cost = talentNextCost(tid, p.talents)!;
  const tier = cur ? tierStep(cur, 1) : 'F';
  p.essence -= cost;
  // Raising a maximum also raises the current value by the same amount (refreshEffects).
  setTalents(p, { ...p.talents, [tid]: tier });
  game.toast(s, `${cur ? 'Đã nâng' : 'Đã học'} ${def.icon} ${def.name} lên ${TIERS[tier].name} (−${cost} ✨)`);
  log(`${p.name} talent ${tid} ${cur ?? '-'} -> ${tier} (${cost} essence)`);
}

/** C2S talentReset: out of combat; every talent back to its base tier, essence spent above it refunded. */
export function handleTalentReset(game: Game, s: Session, p: Player): void {
  const refund = talentRefund(p.talents, p.talentBase);
  if (refund <= 0) {
    game.toast(s, 'Chưa dùng tinh hoa cho thiên phú nào', 'error');
    return;
  }
  const wait = CLASS_CHANGE_COMBAT_SEC - (game.world.simTime - p.lastCombatSim);
  if (wait > 0) {
    game.toast(s, `Đang giao chiến: chờ ${Math.ceil(wait)} giây rồi đặt lại thiên phú`, 'error');
    return;
  }
  p.essence += refund;
  setTalents(p, { ...p.talentBase });
  game.toast(s, `Đã đặt lại thiên phú: hoàn ${refund} ✨ tinh hoa`);
  log(`${p.name} reset talents (+${refund} essence)`);
}
