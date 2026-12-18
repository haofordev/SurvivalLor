/** XP, level-ups and talents (thiên phú). */
import { MAX_LEVEL, TALENTS, canLearnTalent, talentPointsSpent, xpToNext } from '../../shared/index';
import type { Game, Session } from './game';
import { log } from './log';
import { refreshEffects, setTalents, talentPoints, type Player } from './players';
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
  // Max hp / hunger / stamina grow by VITAL_PER_LEVEL per level; the current values rise by as much.
  refreshEffects(p);
  log(`${p.name} reached level ${p.level}`);
  const s = game.sessionOf(p.key);
  if (s) game.banner(s, 'level', `Lên cấp ${p.level}!`, `+${gained} điểm thiên phú · ❤ ${p.eff.maxHp} · 🍗 ${p.eff.maxHunger} · ⚡ ${p.eff.maxStamina}`);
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
  // Raising a maximum also raises the current value by the same amount (refreshEffects).
  setTalents(p, { ...p.talents, [id]: rank + 1 });
  game.toast(s, `Đã học ${def.icon} ${def.name} (cấp ${rank + 1}/${def.maxRank})`);
}

export function handleTalentReset(game: Game, s: Session, p: Player): void {
  if (talentPointsSpent(p.talents) === 0) {
    game.toast(s, 'Bạn chưa học thiên phú nào', 'error');
    return;
  }
  setTalents(p, {}); // the innate talent stays
  game.toast(s, `Đã đặt lại thiên phú (${talentPoints(p)} điểm)`);
}
