/**
 * Class mastery (thông thạo lớp) on the server, awakening round 2026-12-18; rules and numbers in shared/awakening.ts
 * (MASTERY_XP, masteryNext, masteryBonus, rankMasteryMult). Sources: monster kills (combat.ts), boss and lair
 * contributions (boss.ts, dungeons.ts, events.ts, lairs.ts), skill casts in a fight (skills.ts).
 */
import { MASTERY_MAX, masteryAdd, masteryBonus, rankMasteryMult } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { refreshPower, type Player } from './players';

/** Adds base mastery XP × the rank multiplier to an awakened player (a Survivor gets none). Toast on a level-up. */
export function giveMastery(game: Game, p: Player, base: number): void {
  const m = p.mastery;
  if (!p.cls || m.level < 1 || m.level >= MASTERY_MAX || !(base > 0)) return;
  const before = masteryBonus(m.level).attrPoints;
  if (masteryAdd(m, base * rankMasteryMult(p.rank)) <= 0) return;
  refreshPower(p); // new attribute points to spend
  const points = masteryBonus(m.level).attrPoints - before;
  const s = game.sessionOf(p.key);
  if (s) game.toast(s, `🎖️ Thông thạo lớp cấp ${m.level}${points > 0 ? `: +${points} điểm chỉ số` : ''}`);
  log(`${p.name} class mastery ${m.level}`);
}
