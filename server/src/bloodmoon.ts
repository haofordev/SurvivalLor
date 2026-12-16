/** Blood Moon: dusk warning, raid waves against defended houses, dawn rewards (half if the fence fell). */
import { XP_REWARDS, addItem, gameHour, isNight } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { isInt } from './util';
import { giveXp } from './xp';

/** In-game hour of the dusk warning. */
export const BLOOD_WARN_HOUR = 18.5;
/** Raid waves start at these fractions of the night. */
const WAVES = [0, 0.3, 0.6];

interface BloodNight {
  day: number;
  waves: number;
  /** Houses that received at least one raid wave tonight. */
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

  /** Admin setDay: forget tonight's warning / waves so the new day plays normally. */
  resetDay(): void {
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
      game.bannerAll('blood', '🩸 ĐÊM TRĂNG MÁU', 'Quái kéo đến từng đợt tấn công nhà của bạn. Ở trong hàng rào và sửa nhà (R)!');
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

  /** One wave per defended house: 2 + level zombies and floor(level / 3) brutes, outside the fence. */
  private spawnWave(night: BloodNight): void {
    let total = 0;
    let houses = 0;
    for (const core of [...this.game.world.byType('core')]) {
      if (!this.game.houses.defended(core)) continue;
      const level = core.level ?? 1;
      night.raided.add(core.id);
      total += this.game.mobs.spawnRaid(core, 2 + level, Math.floor(level / 3));
      houses++;
    }
    log(`Blood Moon wave ${night.waves + 1}: ${total} raiders against ${houses} house(s)`);
  }

  /** Called at dawn with the day whose night just ended. Full reward if the fence held, half if it was broken. */
  onDawn(prevDay: number): void {
    const night = this.night;
    this.night = null;
    if (this.forcedDay !== null && this.forcedDay <= prevDay) this.forcedDay = null;
    if (!night || night.day !== prevDay || !night.raided.size) return;
    const game = this.game;
    // One reward per player: the best raided house they defended (own house or a town member's).
    const best = new Map<string, { level: number; held: boolean }>();
    for (const id of night.raided) {
      const core = game.world.buildings.get(id);
      if (!core || core.type !== 'core') continue;
      const level = core.level ?? 1;
      const held = core.hp > 0;
      const recipients = new Set<string>([core.ownerKey]);
      const town = game.towns.townOf(core.ownerKey);
      for (const k of town?.members ?? []) if (game.sessionOf(k)?.inWorld) recipients.add(k);
      for (const k of recipients) {
        const cur = best.get(k);
        if (!cur || Number(held) * 100 + level > Number(cur.held) * 100 + cur.level) best.set(k, { level, held });
      }
    }
    for (const [key, { level, held }] of best) {
      const p = game.players.get(key);
      if (!p) continue;
      const xp = held ? XP_REWARDS.bloodMoonSurvived : Math.floor(XP_REWARDS.bloodMoonSurvived / 2);
      const coins = held ? 10 * level : 5 * level;
      addItem(p.inv, 'coin', coins);
      giveXp(game, p, xp);
      const s = game.sessionOf(key);
      if (s) {
        game.banner(
          s,
          'victory',
          held ? 'Đã sống sót qua Đêm trăng máu!' : 'Đã sống sót qua Đêm trăng máu',
          `${held ? '' : 'Hàng rào đã bị phá: nửa phần thưởng · '}+${xp} XP · +${coins} 🪙`,
        );
      }
    }
    log(`Blood Moon over: ${best.size} defender(s) rewarded`);
  }
}
