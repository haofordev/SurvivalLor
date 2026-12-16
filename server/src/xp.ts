/** XP, level-ups and talents (thiên phú). */
import { MAX_LEVEL, TALENTS, XP_REWARDS, canLearnTalent, talentPointsSpent, xpToNext } from '../../shared/index';
import type { Game, Session } from './game';
import { log } from './log';
import { setTalents, talentPoints, type Player } from './players';
import { hasKey, round2 } from './util';

/** Adds XP (online or offline player), leveling up as many times as needed. */
export function giveXp(game: Game, p: Player, amount: number): void {
  if (!(amount > 0) || p.level >= MAX_LEVEL) return;
  p.xp += Math.round(amount);
  let gained = 0;
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level++;
    gained++;
  }
  if (p.level >= MAX_LEVEL) p.xp = 0;
  if (!gained) return;
  log(`${p.name} reached level ${p.level}`);
  const s = game.sessionOf(p.key);
  if (s) game.send(s, { t: 'banner', kind: 'level', text: `Lên cấp ${p.level}!`, sub: `+${gained} điểm thiên phú` });
}

/** XP with a floating "+N XP" over the player (when online). */
export function giveXpWithFx(game: Game, p: Player, amount: number): void {
  const s = game.sessionOf(p.key);
  if (s && s.inWorld && amount > 0) game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `+${amount} XP` });
  giveXp(game, p, amount);
}

export function handleTalent(game: Game, s: Session, p: Player, m: Record<string, unknown>): void {
  const id = m.id;
  if (!hasKey(TALENTS, id)) return;
  const def = TALENTS[id];
  const rank = p.talents[id] ?? 0;
  if (!canLearnTalent(id, p.level, p.talents)) {
    const reason =
      rank >= def.maxRank
        ? `${def.name} đã đạt cấp tối đa`
        : p.level < def.minLevel
          ? `Cần đạt cấp ${def.minLevel} để học ${def.name}`
          : 'Không đủ điểm thiên phú';
    game.toast(s, reason, 'error');
    return;
  }
  const before = p.eff;
  setTalents(p, { ...p.talents, [id]: rank + 1 });
  // Raising a maximum also raises the current value by the same amount.
  if (!p.dead) {
    p.hp = Math.min(p.eff.maxHp, p.hp + Math.max(0, p.eff.maxHp - before.maxHp));
    p.stamina = Math.min(p.eff.maxStamina, p.stamina + Math.max(0, p.eff.maxStamina - before.maxStamina));
  }
  game.toast(s, `Đã học ${def.icon} ${def.name} (cấp ${rank + 1}/${def.maxRank})`);
}

export function handleTalentReset(game: Game, s: Session, p: Player): void {
  if (talentPointsSpent(p.talents) === 0) {
    game.toast(s, 'Bạn chưa học thiên phú nào', 'error');
    return;
  }
  setTalents(p, {});
  game.toast(s, `Đã đặt lại thiên phú (${talentPoints(p)} điểm)`);
}

/** At dawn: XP for players alive now who were in the world for at least half of the night. */
export function rewardNightSurvivors(game: Game, nightSeconds: number): void {
  for (const s of game.sessions.values()) {
    const p = s.player;
    if (!s.inWorld || !p || p.dead || p.nightOnline < nightSeconds / 2) continue;
    game.toast(s, `Bạn đã sống sót qua đêm (+${XP_REWARDS.nightSurvived} XP)`);
    giveXpWithFx(game, p, XP_REWARDS.nightSurvived);
  }
  for (const p of game.players.values()) p.nightOnline = 0;
}
