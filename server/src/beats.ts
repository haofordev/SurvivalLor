/**
 * Story beats of the day / night cycle: the dusk banner ("🌙 Đêm thứ N"), the dawn banner with the
 * night-survival XP ("☀️ NGÀY N"), and days 1..EARLY_DAYS, when walking far from home is
 * monster territory (HUD alert 'hunted', a limited number of hunters, and every monster near joins the chase
 * until the player is back inside the safe zone: see MonsterSystem.recruitHunters / isSheltered).
 * Build mode 2026-12-18: the "⚠ VÙNG Ổ QUÁI" and "🧟 Xác sống đánh hơi thấy bạn" banners became HUD alerts
 * (alerts.ts reads p.danger / p.stalkOut); no fog, no fence wording.
 */
import { onSurface } from './monsters';
import {
  EARLY_DAYS,
  HUNTERS_PER_TRIP_BASE,
  HUNTER_REFILL_SEC,
  NIGHT_STALK_EVERY,
  NIGHT_STALK_MAX,
  NIGHT_STALK_MIN,
  NIGHT_STALK_REFILL_SEC,
  XP_REWARDS,
  gameHour,
  inDangerZone,
  insideAnyClaim,
  isNight,
  nightRaiders,
  nightStalkers,
} from '../../shared/index';
import type { Game } from './game';
import { untouchable } from './protection';
import { giveXp } from './xp';

/** Dusk banner window (in-game hours): from 18:30, but not when the world opens late at night. */
const DUSK_HOUR = 18.5;
const DUSK_LATEST_HOUR = 21;
/**
 * Hunters: one try every HUNTER_EVERY s while outside, at most HUNTERS_PER_TRIP_BASE + day per trip (the budget
 * refills after HUNTER_REFILL_SEC back home), and none while 3 + day monsters are within HUNTER_COUNT_RANGE.
 */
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
    this.updateNightStalkers(dt);
  }

  private updateDusk(): void {
    const game = this.game;
    const w = game.world;
    if (this.duskDay === w.day) return;
    const hour = gameHour(w.t, game.dayFraction);
    if (hour < DUSK_HOUR || hour >= DUSK_LATEST_HOUR) return;
    this.duskDay = w.day;
    if (game.blood.isBloodDay(w.day)) return; // the Blood Moon has its own warning
    const n = nightRaiders(w.day).length;
    game.bannerAll('info', `🌙 Đêm thứ ${w.day}`, `${n} con quái sẽ đến phá nhà · giữ công trình bên ngoài, sửa bằng [[repair]]`);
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

  /**
   * Days 1..EARLY_DAYS: warn players who leave home, make every monster near join the hunt, and send a
   * limited number of hunters after them (the safe zone itself is enforced by MonsterSystem.isSheltered).
   */
  private updateEarlyDays(dt: number): void {
    const game = this.game;
    const w = game.world;
    const now = w.simTime;
    for (const s of game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p) continue;
      const home = game.world.coreOf(p.key);
      // A player on a dungeon floor is not in the open world: no danger zone, no hunters.
      const outside = !untouchable(p) && !p.dungeon && onSurface(p) && w.day <= EARLY_DAYS && !!home && inDangerZone(w.day, home, p.x, p.y);
      if (!outside) {
        if (p.danger) p.safeSince = now;
        p.danger = false;
        p.hunterAcc = 0;
        if (p.huntersSent && now - p.safeSince >= HUNTER_REFILL_SEC) p.huntersSent = 0;
        continue;
      }
      p.danger = true; // HUD alert 'hunted' (alerts.ts)
      game.mobs.recruitHunters(p);
      p.hunterAcc += dt;
      if (p.hunterAcc < HUNTER_EVERY) continue;
      p.hunterAcc = 0;
      if (p.huntersSent >= HUNTERS_PER_TRIP_BASE + w.day) continue;
      let near = 0;
      for (const m of game.monsters.values()) if (Math.hypot(m.x - p.x, m.y - p.y) <= HUNTER_COUNT_RANGE) near++;
      if (near >= 3 + w.day) continue;
      const night = isNight(w.t, game.dayFraction);
      p.huntersSent += game.mobs.spawnAround(night ? 'zombie' : 'wolf', p.x, p.y, 1, HUNTER_MIN_DIST, HUNTER_MAX_DIST, {
        huntKey: p.key,
        noBurn: night,
      });
    }
  }

  /**
   * Night stalkers (NIGHT_STALK_* in constants.ts): at night a player outside every claim is hunted by zombies
   * that follow them home and raid it (MonsterSystem.updateOne). Days 1–2 beyond the safe zone the early
   * hunters (updateEarlyDays) do this job, so no stalkers are added there.
   */
  private updateNightStalkers(dt: number): void {
    const game = this.game;
    const w = game.world;
    const now = w.simTime;
    const night = isNight(w.t, game.dayFraction);
    const houses = w.byType('core');
    for (const s of game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p) continue;
      const outside = night && !untouchable(p) && !p.dungeon && onSurface(p) && !p.danger && !insideAnyClaim(houses, p.x, p.y);
      if (!outside) {
        if (p.stalkOut) p.stalkSafeSince = now;
        p.stalkOut = false;
        p.stalkAcc = 0;
        if (p.stalkSent && (!night || now - p.stalkSafeSince >= NIGHT_STALK_REFILL_SEC)) p.stalkSent = 0;
        continue;
      }
      p.stalkOut = true; // HUD alert 'stalked' (alerts.ts)
      game.mobs.recruitStalkers(p);
      p.stalkAcc += dt;
      if (p.stalkAcc < NIGHT_STALK_EVERY) continue;
      p.stalkAcc = 0;
      if (p.stalkSent >= nightStalkers(w.day)) continue;
      let near = 0;
      for (const m of game.monsters.values()) if (Math.hypot(m.x - p.x, m.y - p.y) <= HUNTER_COUNT_RANGE) near++;
      if (near >= 3 + w.day) continue;
      p.stalkSent += game.mobs.spawnAround('zombie', p.x, p.y, 1, NIGHT_STALK_MIN, NIGHT_STALK_MAX, { huntKey: p.key, stalker: true });
    }
  }
}
