/**
 * Night raids against houses. Every night each defended house (owner or a town member in the world) gets
 * a few raiders: on a normal night one per wave (nightRaiders: 1 on night 1, then 2); on a Blood Moon
 * three bigger waves (bloodMoonWave), a dusk warning and dawn rewards (half if the fence fell).
 * Raiders give up after RAID_HITS_BEFORE_LEAVE fence hits (houses.ts), so nights stay short.
 */
import { RAID_HITS_BEFORE_LEAVE, XP_REWARDS, addItem, bloodMoonWave, gameHour, isNight, nightRaiders, type MonsterKind } from '../../shared/index';
import { fogWarning } from './beats';
import type { Game } from './game';
import { log } from './log';
import { isInt } from './util';
import { giveXp } from './xp';

/** In-game hour of the dusk warning. */
export const BLOOD_WARN_HOUR = 18.5;
/** Blood Moon raid waves start at these fractions of the night. */
const BLOOD_WAVES = [0, 0.3, 0.6];
/** Normal nights: wave i (one raider per house, nightRaiders(day)[i]) starts at NIGHT_WAVES[i] of the night. */
const NIGHT_WAVES = [0.05, 0.3];

interface RaidNight {
  day: number;
  blood: boolean;
  waves: number;
  /** Blood Moon: houses that received at least one raid wave tonight. */
  raided: Set<string>;
}

export class BloodMoon {
  /** Day forced to be a Blood Moon by the admin. */
  forcedDay: number | null = null;
  private warnedDay: number | null = null;
  private night: RaidNight | null = null;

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
    const blood = this.isBloodDay(w.day);
    if (blood && gameHour(w.t, df) >= BLOOD_WARN_HOUR && this.warnedDay !== w.day) {
      this.warnedDay = w.day;
      game.bannerAll(
        'blood',
        '🩸 ĐÊM TRĂNG MÁU',
        `Quái kéo đến 3 đợt phá nhà, mỗi con đánh tối đa ${RAID_HITS_BEFORE_LEAVE} đòn. Ở trong rào bắn cung 🏹, sửa nhà (R): ${fogWarning()}!`,
      );
      log(`Blood Moon warning (day ${w.day})`);
    }
    if (!isNight(w.t, df)) return;
    if (!this.night || this.night.day !== w.day) this.night = { day: w.day, blood, waves: 0, raided: new Set() };
    const night = this.night;
    const times = night.blood ? BLOOD_WAVES : NIGHT_WAVES.slice(0, nightRaiders(w.day).length);
    const progress = (w.t - df) / (1 - df);
    if (night.waves >= times.length || progress < times[night.waves]) return;
    while (night.waves + 1 < times.length && progress >= times[night.waves + 1]) night.waves++; // skip waves we are late for
    this.spawnWave(night);
    night.waves++;
  }

  /** Raiders of the current wave against every defended house, spawned outside the fence. */
  private spawnWave(night: RaidNight): void {
    let kinds: MonsterKind[];
    if (night.blood) {
      const wave = bloodMoonWave(night.day);
      kinds = [...Array<MonsterKind>(wave.zombie).fill('zombie'), ...Array<MonsterKind>(wave.brute).fill('brute')];
    } else {
      kinds = [nightRaiders(night.day)[night.waves]];
    }
    let total = 0;
    let houses = 0;
    for (const core of [...this.game.world.byType('core')]) {
      if (!this.game.houses.defended(core)) continue;
      if (night.blood) night.raided.add(core.id);
      total += this.game.mobs.spawnRaid(core, kinds);
      houses++;
    }
    log(`${night.blood ? 'Blood Moon' : 'Night raid'} wave ${night.waves + 1}: ${total} raider(s) against ${houses} house(s)`);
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
