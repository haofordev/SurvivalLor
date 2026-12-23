/**
 * Night raids against home cores (build mode 2026-12-18). Every night each defended core (owner or a town member in
 * the world) gets a few raiders: on a normal night one per wave (nightRaiders: as many as the day number, wave i at
 * nightWaveTime); on a Blood Moon three bigger waves (bloodMoonWave), a dusk warning and a dawn reward for every
 * defender alive at dawn (BLOOD_MOON_XP + BLOOD_MOON_COINS; no house levels any more).
 * Raiders break the buildings in their way and give up after RAID_BUILDING_HITS hits (monsters.ts).
 */
import { RAID_BUILDING_HITS, XP_REWARDS, addItem, bloodMoonWave, gameHour, isNight, nightRaiders, nightWaveTime, type MonsterKind } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { isInt } from './util';
import { giveXp } from './xp';

/** In-game hour of the dusk warning. */
export const BLOOD_WARN_HOUR = 18.5;
/** Dawn reward of each Blood Moon defender alive at dawn. */
export const BLOOD_MOON_COINS = 20;
/** Blood Moon raid waves start at these fractions of the night. */
const BLOOD_WAVES = [0, 0.3, 0.6];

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
        `Quái kéo đến 3 đợt phá nhà, mỗi con đánh tối đa ${RAID_BUILDING_HITS} đòn · giữ công trình bên ngoài, sửa bằng [[repair]]`,
      );
      log(`Blood Moon warning (day ${w.day})`);
    }
    if (!isNight(w.t, df)) return;
    if (!this.night || this.night.day !== w.day) this.night = { day: w.day, blood, waves: 0, raided: new Set() };
    const night = this.night;
    const times = night.blood ? BLOOD_WAVES : nightRaiders(w.day).map((_, i, all) => nightWaveTime(i, all.length));
    const progress = (w.t - df) / (1 - df);
    if (night.waves >= times.length || progress < times[night.waves]) return;
    while (night.waves + 1 < times.length && progress >= times[night.waves + 1]) night.waves++; // skip waves we are late for
    this.spawnWave(night);
    night.waves++;
  }

  /** Raiders of the current wave against every defended core, spawned RAID_MIN_OUT..RAID_MAX_OUT tiles from it. */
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

  /**
   * Called at dawn with the day whose night just ended. Every defender of a raided core (owner, or a town member
   * present) who is alive and in the world gets XP_REWARDS.bloodMoonSurvived XP and BLOOD_MOON_COINS coins, once.
   */
  onDawn(prevDay: number): void {
    const night = this.night;
    this.night = null;
    if (this.forcedDay !== null && this.forcedDay <= prevDay) this.forcedDay = null;
    if (!night || night.day !== prevDay || !night.raided.size) return;
    const game = this.game;
    const rewarded = new Set<string>();
    for (const id of night.raided) {
      const core = game.world.buildings.get(id);
      if (!core || core.type !== 'core') continue;
      const recipients = new Set<string>([core.ownerKey]);
      const town = game.towns.townOf(core.ownerKey);
      for (const k of town?.members ?? []) recipients.add(k);
      for (const k of recipients) {
        if (rewarded.has(k) || !game.present(k)) continue;
        const p = game.players.get(k);
        if (!p || p.dead) continue;
        rewarded.add(k);
        const xp = XP_REWARDS.bloodMoonSurvived;
        const coins = BLOOD_MOON_COINS - addItem(p.inv, 'coin', BLOOD_MOON_COINS);
        giveXp(game, p, xp);
        const s = game.sessionOf(k);
        if (s) game.banner(s, 'victory', 'Đã sống sót qua Đêm trăng máu!', `+${xp} XP${coins > 0 ? ` · +${coins} 🟡` : ''}`);
      }
    }
    log(`Blood Moon over: ${rewarded.size} defender(s) rewarded`);
  }
}
