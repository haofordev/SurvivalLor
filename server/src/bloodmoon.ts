/** Blood Moon: dusk warning, raid waves against cores, dawn rewards. */
import { XP_REWARDS, addItem, gameHour, isNight } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { isInt } from './util';
import type { Building } from './world';
import { giveXp } from './xp';

/** In-game hour of the dusk warning. */
export const BLOOD_WARN_HOUR = 18.5;
/** Raid waves start at these fractions of the night. */
const WAVES = [0, 0.3, 0.6];

interface BloodNight {
  day: number;
  waves: number;
  /** Cores that received at least one raid wave tonight. */
  raided: Set<string>;
}

export class BloodMoon {
  /** Day forced to be a Blood Moon by the admin. */
  forcedDay: number | null = null;
  private warnedDay: number | null = null;
  private night: BloodNight | null = null;

  constructor(private readonly game: Game) {}

  load(raw: unknown): void {
    const d = raw as { forcedDay?: unknown } | undefined;
    if (d && isInt(d.forcedDay)) this.forcedDay = d.forcedDay;
  }

  toSave(): { forcedDay: number | null } {
    return { forcedDay: this.forcedDay };
  }

  isBloodDay(day: number): boolean {
    const every = this.game.cfg.bloodMoonEvery;
    return (every > 0 && day % every === 0) || this.forcedDay === day;
  }

  isBloodNight(): boolean {
    const w = this.game.world;
    return this.isBloodDay(w.day) && isNight(w.t, this.game.dayFraction);
  }

  /** Admin: make tonight a Blood Moon and jump to the dusk warning. */
  forceTonight(): void {
    const w = this.game.world;
    this.forcedDay = w.day;
    w.t = ((BLOOD_WARN_HOUR - 6) / 14) * this.game.dayFraction;
    this.warnedDay = null;
    this.night = null;
  }

  update(): void {
    const game = this.game;
    const w = game.world;
    const df = game.dayFraction;
    if (!this.isBloodDay(w.day)) return;
    if (gameHour(w.t, df) >= BLOOD_WARN_HOUR && this.warnedDay !== w.day) {
      this.warnedDay = w.day;
      game.bannerAll('blood', '🩸 ĐÊM TRĂNG MÁU', 'Quái vật sẽ tấn công các nhà chính đêm nay!');
      log(`Blood Moon warning (day ${w.day})`);
    }
    if (!isNight(w.t, df)) return;
    if (!this.night || this.night.day !== w.day) this.night = { day: w.day, waves: 0, raided: new Set() };
    const night = this.night;
    const progress = (w.t - df) / (1 - df);
    if (night.waves >= WAVES.length || progress < WAVES[night.waves]) return;
    while (night.waves + 1 < WAVES.length && progress >= WAVES[night.waves + 1]) night.waves++; // skip waves we are late for
    this.spawnWave(night);
    night.waves++;
  }

  /** A core is defended if its owner or one of the owner's town members is in the world. */
  private defended(core: Building): boolean {
    const town = this.game.towns.townOf(core.ownerKey);
    for (const s of this.game.sessions.values()) {
      if (!s.inWorld) continue;
      if (s.key === core.ownerKey || (town && town.members.includes(s.key))) return true;
    }
    return false;
  }

  private spawnWave(night: BloodNight): void {
    let total = 0;
    let cores = 0;
    for (const core of [...this.game.world.byType('core')]) {
      if (!this.defended(core)) continue;
      const level = core.level ?? 1;
      night.raided.add(core.id);
      total += this.game.mobs.spawnRaid(core, 3 + 2 * level, Math.floor(level / 2) + 1);
      cores++;
    }
    log(`Blood Moon wave ${night.waves + 1}: ${total} raiders against ${cores} core(s)`);
  }

  /** A core was destroyed. Returns true if it was a raid loss (banner sent here). */
  onCoreDestroyed(core: Building): boolean {
    if (!this.night || !this.night.raided.has(core.id) || !this.isBloodNight()) return false;
    this.night.raided.delete(core.id);
    const owner = this.game.sessionOf(core.ownerKey);
    if (owner) this.game.send(owner, { t: 'banner', kind: 'blood', text: '🏚️ Nhà chính đã thất thủ!', sub: 'Quái vật đã phá hủy nhà chính của bạn trong Đêm trăng máu' });
    return true;
  }

  /** Called at dawn with the day whose night just ended. */
  onDawn(prevDay: number): void {
    const night = this.night;
    this.night = null;
    if (this.forcedDay !== null && this.forcedDay <= prevDay) this.forcedDay = null;
    if (!night || night.day !== prevDay || !night.raided.size) return;
    const game = this.game;
    // One reward per player: the best surviving core they defended (own core or their town's).
    const best = new Map<string, number>();
    for (const id of night.raided) {
      const core = game.world.buildings.get(id);
      if (!core || core.type !== 'core') continue;
      const level = core.level ?? 1;
      const recipients = new Set<string>([core.ownerKey]);
      const town = game.towns.townOf(core.ownerKey);
      for (const k of town?.members ?? []) if (game.sessionOf(k)?.inWorld) recipients.add(k);
      for (const k of recipients) best.set(k, Math.max(best.get(k) ?? 0, level));
    }
    for (const [key, level] of best) {
      const p = game.players.get(key);
      if (!p) continue;
      const coins = 10 * level;
      addItem(p.inv, 'coin', coins);
      giveXp(game, p, XP_REWARDS.bloodMoonSurvived);
      const s = game.sessionOf(key);
      if (s) game.send(s, { t: 'banner', kind: 'victory', text: 'Đã sống sót qua Đêm trăng máu!', sub: `+${XP_REWARDS.bloodMoonSurvived} XP · +${coins} 🪙` });
    }
    log(`Blood Moon over: ${best.size} defender(s) rewarded`);
  }
}
