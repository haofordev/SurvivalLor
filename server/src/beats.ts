/**
 * Story beats of the day / night cycle: the dusk banner ("🌙 Đêm thứ N"), the dawn banner with the
 * night-survival XP ("☀️ NGÀY N"), and days 1..EARLY_DAYS, when walking far from home is
 * monster territory (warning banner + hunters that chase the player).
 */
import {
  EARLY_DAYS,
  XP_REWARDS,
  gameHour,
  houseHitDamage,
  inDangerZone,
  isNight,
  nightRaiders,
} from '../../shared/index';
import type { Game } from './game';
import { houseLike } from './houses';
import { giveXp } from './xp';

/** Dusk banner window (in-game hours): from 18:30, but not when the world opens late at night. */
const DUSK_HOUR = 18.5;
const DUSK_LATEST_HOUR = 21;
/** Seconds between two "⚠ VÙNG Ổ QUÁI" banners for one player. */
const DANGER_WARN_SEC = 20;
/** Hunters: one try every HUNTER_EVERY s while outside, up to 3 + day monsters within HUNTER_COUNT_RANGE. */
const HUNTER_EVERY = 4;
const HUNTER_COUNT_RANGE = 16;
const HUNTER_MIN_DIST = 10;
const HUNTER_MAX_DIST = 14;

export class DayBeats {
  /** Day whose dusk banner was sent. */
  private duskDay: number | null = null;

  constructor(private readonly game: Game) {}

  /** Admin setDay: the new day's banners may play again. */
  resetDay(): void {
    this.duskDay = null;
  }

  update(dt: number): void {
    this.updateDusk();
    this.updateEarlyDays(dt);
  }

  private updateDusk(): void {
    const game = this.game;
    const w = game.world;
    if (this.duskDay === w.day) return;
    const hour = gameHour(w.t, game.dayFraction);
    if (hour < DUSK_HOUR || hour >= DUSK_LATEST_HOUR) return;
    this.duskDay = w.day;
    if (game.blood.isBloodDay(w.day)) return; // the Blood Moon has its own warning
    const hit = houseHitDamage('zombie', w.day);
    const n = nightRaiders(w.day).length;
    game.bannerAll(
      'info',
      `🌙 Đêm thứ ${w.day}`,
      `${n} con quái sẽ đến phá nhà · mỗi đòn vào rào −${hit} giáp · ra khỏi rào hạ chúng hoặc bắn cung 🏹, sửa nhà (R)`,
    );
  }

  /** A new day began; `prevDay` is the day whose night just ended. */
  onDawn(prevDay: number): void {
    const game = this.game;
    const day = game.world.day;
    const xp = XP_REWARDS.nightSurvived + XP_REWARDS.nightSurvivedPerDay * prevDay;
    for (const s of game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p) continue;
      if (p.dead) {
        game.banner(s, 'victory', `☀️ NGÀY ${day}`);
        continue;
      }
      game.banner(s, 'victory', `☀️ NGÀY ${day}`, `Bạn đã sống sót qua đêm ${prevDay} · +${xp} XP`);
      giveXp(game, p, xp);
    }
    if (day === EARLY_DAYS + 1) game.bannerAll('info', '🌲 Rừng đã mở', 'Bạn có thể đi xa hơn, nhưng ổ quái vẫn còn đó');
  }

  /** Days 1..EARLY_DAYS: warn players who leave home and send hunters after them. */
  private updateEarlyDays(dt: number): void {
    const game = this.game;
    const w = game.world;
    const now = w.simTime;
    for (const s of game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p) continue;
      const home = game.world.coreOf(p.key);
      const outside = !p.dead && w.day <= EARLY_DAYS && !!home && inDangerZone(w.day, houseLike(home), p.x, p.y);
      if (!outside) {
        p.danger = false;
        p.hunterAcc = 0;
        continue;
      }
      if (!p.danger) {
        p.danger = true;
        if (now - p.dangerWarnAt >= DANGER_WARN_SEC) {
          p.dangerWarnAt = now;
          game.banner(s, 'blood', '⚠ VÙNG Ổ QUÁI', 'Ngày 1–2 không nên đi xa nhà, quái sẽ săn bạn. Quay về!');
        }
      }
      p.hunterAcc += dt;
      if (p.hunterAcc < HUNTER_EVERY) continue;
      p.hunterAcc = 0;
      let near = 0;
      for (const m of game.monsters.values()) if (Math.hypot(m.x - p.x, m.y - p.y) <= HUNTER_COUNT_RANGE) near++;
      if (near >= 3 + w.day) continue;
      const night = isNight(w.t, game.dayFraction);
      game.mobs.spawnAround(night ? 'zombie' : 'wolf', p.x, p.y, 1, HUNTER_MIN_DIST, HUNTER_MAX_DIST, { huntKey: p.key, noBurn: night });
    }
  }
}
