/**
 * Zone hazards (rework phase 5, shared/zones.ts HAZARDS). One per zone; a ward potion (ItemDef.ward) cancels it for
 * WARD_SEC. Called from Game.step (tickHazards) and survival.ts (zoneTempOffset, hazardStaminaMult, weatherOf).
 *
 * - lava (volcano): standing on a Terrain.Lava tile costs LAVA_DAMAGE_FRAC of max hp per second (ward_ember: × LAVA_WARD_MULT).
 * - poison (swamp): on a Terrain.Bog tile, unwarded, poison every BOG_POISON_EVERY_SEC (BOG_POISON_SEC long,
 *   BOG_POISON_DPS of max hp per second). Monsters walk bog freely.
 * - rockfall (stonefall): every ROCKFALL_EVERY_SEC a rock falls near one random player in the zone (not inside an
 *   outpost or by a waystone): a telegraph circle for ROCKFALL_WARN_SEC, then ROCKFALL_DAMAGE_FRAC of max hp to every
 *   player still inside ROCKFALL_RADIUS. No ward: step out of the circle.
 * - cold / heat (frozen / desert): the zone's temperature offset (ZONES[].temp; desert: +16 by day, −6 at night) is added
 *   to the felt temperature; ward_frost cancels the frozen offset, ward_sun the desert one (day and night).
 *   Every other zone's small offset (−1 … +10) always applies.
 * - storm (coast): the coast rolls its own weather with storm and heavy rain × COAST_STORM_BIAS (weather.ts coastKind);
 *   players in the coast zone live in it (survival.ts weatherOf). Not announced in chat; TimeState.coastWeather.
 * - dark (shadowlands): nothing on the server (the client draws it, DARK_SIGHT); the ward is only shown in SelfState.wards.
 * - thin_air (celestial): stamina regen × THIN_AIR_STAMINA, unwarded.
 * - corrupt (fallen realm, shared/gods.ts): Player.corruption 0..100, saved. A Terrain.Corrupt tile adds CORRUPT_PER_SEC (ward 'corrupt'
 *   stops it), a cleansing altar (atlas.spots kind 'altar') within ALTAR_RADIUS takes CORRUPT_CLEANSE_PER_SEC away, outside the zone it
 *   fades by CORRUPT_FADE_PER_SEC. At 100 the player's own shade (SHADE_KIND at the player's level) comes for that player and the value
 *   falls to CORRUPT_AFTER_SHADE. Other systems (blessings, seals) go through addCorruption.
 * - water (underwater layer): breath and swimming are in breath.ts; here only the ward timer.
 * Dungeons and lairs have no hazard.
 */
import {
  BOG_POISON_EVERY_SEC,
  CORRUPT_CLEANSE_PER_SEC,
  CORRUPT_PER_SEC,
  DARK_SIGHT,
  HAZARDS,
  LAVA_DAMAGE_FRAC,
  ROCKFALL_DAMAGE_FRAC,
  ROCKFALL_EVERY_SEC,
  ROCKFALL_RADIUS,
  ROCKFALL_WARN_SEC,
  Terrain,
  THIN_AIR_STAMINA,
  WARD_SEC,
  ZONES,
  darkness,
  zoneAt,
  type HazardKind,
  type ItemId,
  type MonsterKind,
  type ZoneId,
} from '../../shared/index';
import { damagePlayer } from './combat';
import { atlasOf } from './explore';
import type { Game } from './game';
import type { Player } from './players';
import { applyStatus } from './status';
import { round2 } from './util';

/** Ward on lava: damage × this. */
export const LAVA_WARD_MULT = 0.2;
/** Bog poison: seconds and % max hp per second. */
export const BOG_POISON_SEC = 4;
export const BOG_POISON_DPS = 0.015;
/** No rockfall within this many tiles of an outpost / waystone center (on top of its radius). */
export const ROCKFALL_SAFE_MARGIN = 2;
/** Rocks land within this many tiles of the chosen player. */
export const ROCKFALL_SPREAD = 1.5;
/** Desert night offset (zones.ts: "đêm lạnh"). */
export const DESERT_NIGHT_TEMP = -6;

/** Cleansing altars work within this many tiles. */
export const ALTAR_RADIUS = 4;
/** Corruption lost per second outside the fallen realm (dungeons and rooms too). */
export const CORRUPT_FADE_PER_SEC = 1;
/** Left after the shade tore itself out. */
export const CORRUPT_AFTER_SHADE = 40;
export const SHADE_KIND: MonsterKind = 'hollow_echo';
/** The shade hunts its player this long, then behaves like any other. */
export const SHADE_HUNT_SEC = 60;
const CORRUPT_WARN = [50, 80] as const;

void DARK_SIGHT; // client-side rule, listed in the header

const HAZARD_KINDS = Object.keys(HAZARDS) as HazardKind[];

export function sanitizeWards(raw: unknown): Partial<Record<HazardKind, number>> {
  const out: Partial<Record<HazardKind, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!HAZARD_KINDS.includes(k as HazardKind) || k === 'none') continue;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k as HazardKind] = Math.min(WARD_SEC, v);
  }
  return out;
}

/** SelfState.wards (whole seconds), or null when none. */
export function wardView(p: Player): Partial<Record<HazardKind, number>> | null {
  let out: Partial<Record<HazardKind, number>> | null = null;
  for (const [k, v] of Object.entries(p.wards) as [HazardKind, number][]) {
    if (v > 0) (out ??= {})[k] = Math.ceil(v);
  }
  return out;
}

export function hasWard(p: Player, h: HazardKind): boolean {
  return (p.wards[h] ?? 0) > 0;
}

/** Zone of a player in the open world; null in a dungeon / lair. */
export function playerZone(game: Game, p: Player): ZoneId | null {
  if (p.dungeon) return null;
  return zoneAt(p.x, p.y, game.world.w, game.world.h);
}

/** Uses a ward potion (players.ts handleUse): sets the timer to WARD_SEC. */
export function useWard(p: Player, item: ItemId, ward: HazardKind): string {
  p.wards[ward] = WARD_SEC;
  void item;
  return `${HAZARDS[ward].icon} ${HAZARDS[ward].name}: được bảo vệ ${Math.round(WARD_SEC / 60)} phút`;
}

/** °C added to the felt temperature in the player's zone (survival.ts). */
export function zoneTempOffset(game: Game, p: Player): number {
  const z = playerZone(game, p);
  if (!z) return 0;
  const def = ZONES[z];
  if (def.hazard === 'cold' && hasWard(p, 'cold')) return 0;
  if (def.hazard === 'heat') {
    if (hasWard(p, 'heat')) return 0;
    return darkness(game.world.t, game.dayFraction) > 0.5 ? DESERT_NIGHT_TEMP : def.temp;
  }
  return def.temp;
}

/** Stamina regen multiplier of the zone (thin air). */
export function hazardStaminaMult(game: Game, p: Player): number {
  const z = playerZone(game, p);
  if (z && ZONES[z].hazard === 'thin_air' && !hasWard(p, 'thin_air')) return THIN_AIR_STAMINA;
  return 1;
}

/** Corruption of a player changes by `delta` (clamped 0..100): warnings on the way up, the shade at 100. */
export function addCorruption(game: Game, p: Player, delta: number): void {
  const old = p.corruption;
  p.corruption = Math.max(0, Math.min(100, old + delta));
  if (delta <= 0) return;
  const s = game.sessionOf(p.key);
  if (s && CORRUPT_WARN.some((w) => old < w && p.corruption >= w)) {
    game.toast(s, `💔 Tha hóa ${Math.round(p.corruption)}%: tìm đàn thanh tẩy hoặc dùng Nước thánh`, 'error');
  }
  if (p.corruption >= 100 && !p.dungeon && !p.dead) shadeOf(game, p);
}

/** The player's shade steps out. No free tile nearby: tried again at the next tick. */
function shadeOf(game: Game, p: Player): void {
  let made = false;
  game.mobs.spawnAround(SHADE_KIND, p.x, p.y, 1, 3, 8, {
    level: p.level,
    noTier: true,
    noBurn: true,
    minPlayerDist: 2,
    onSpawn: (m) => {
      made = true;
      m.provokeKey = p.key;
      m.provokeUntil = game.world.simTime + SHADE_HUNT_SEC;
      game.sendNear(m.x, m.y, { t: 'fx', kind: 'summon', x: round2(m.x), y: round2(m.y) });
    },
  });
  if (!made) return;
  p.corruption = CORRUPT_AFTER_SHADE;
  const s = game.sessionOf(p.key);
  if (s) game.toast(s, '💔 Phần tha hóa trong bạn tách ra thành một cái bóng và quay lại tấn công!', 'error');
}

interface FallingRock {
  x: number;
  y: number;
  at: number;
}

/** Rockfall timer and pending rocks, plus lava / bog / ward ticks. */
export class HazardSystem {
  private rockAcc = 0;
  private readonly rocks: FallingRock[] = [];
  /** Tests replace it. */
  random: () => number = Math.random;

  constructor(private readonly game: Game) {}

  tick(dt: number): void {
    const game = this.game;
    const now = game.world.simTime;
    const stonefall: Player[] = [];
    for (const s of game.sessions.values()) {
      const p = s.player;
      if (!p || !s.inWorld) continue;
      for (const k of Object.keys(p.wards) as HazardKind[]) {
        const left = (p.wards[k] ?? 0) - dt;
        if (left > 0) p.wards[k] = left;
        else delete p.wards[k];
      }
      if (p.dead) continue;
      this.corruption(p, dt);
      if (p.dungeon) continue;
      const ter = game.world.terrainAt(Math.floor(p.x), Math.floor(p.y));
      if (ter === Terrain.Lava) {
        const mult = hasWard(p, 'lava') ? LAVA_WARD_MULT : 1;
        damagePlayer(game, p, p.eff.maxHp * LAVA_DAMAGE_FRAC * mult * dt, { fx: false, by: 'lava' });
        if (p.dead) continue;
      }
      if (ter === Terrain.Bog && !hasWard(p, 'poison')) {
        if ((p.bogNextSim ?? 0) <= now) {
          p.bogNextSim = now + BOG_POISON_EVERY_SEC;
          applyStatus(game, { kind: 'player', p }, 'poison', BOG_POISON_SEC, BOG_POISON_DPS * p.eff.maxHp, 'bog');
        }
      } else p.bogNextSim = Math.max(p.bogNextSim ?? 0, now); // stepping back on bog poisons at once
      if (ZONES[zoneAt(p.x, p.y, game.world.w, game.world.h)].hazard === 'rockfall' && !this.sheltered(p.x, p.y)) stonefall.push(p);
    }
    // Rockfall: one rock every ROCKFALL_EVERY_SEC near a random player of the zone.
    if (stonefall.length) {
      this.rockAcc += dt;
      if (this.rockAcc >= ROCKFALL_EVERY_SEC) {
        this.rockAcc = 0;
        const p = stonefall[Math.floor(this.random() * stonefall.length)];
        this.drop(p.x + (this.random() * 2 - 1) * ROCKFALL_SPREAD, p.y + (this.random() * 2 - 1) * ROCKFALL_SPREAD);
      }
    } else this.rockAcc = Math.min(this.rockAcc, ROCKFALL_EVERY_SEC * 0.5);
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i];
      if (r.at > now) continue;
      this.rocks.splice(i, 1);
      this.land(r);
    }
  }

  private corruption(p: Player, dt: number): void {
    const game = this.game;
    if (playerZone(game, p) !== 'fallen') {
      if (p.corruption > 0) addCorruption(game, p, -CORRUPT_FADE_PER_SEC * dt);
      return;
    }
    if (p.corruption > 0) {
      const spots = atlasOf(game)?.spots ?? [];
      if (spots.some((a) => a.kind === 'altar' && Math.hypot(a.x + 0.5 - p.x, a.y + 0.5 - p.y) <= ALTAR_RADIUS)) {
        addCorruption(game, p, -CORRUPT_CLEANSE_PER_SEC * dt);
        return;
      }
    }
    // Protected time (choosing a look, the wheel) stops it like every other need.
    if (p.guard || hasWard(p, 'corrupt')) return;
    if (game.world.terrainAt(Math.floor(p.x), Math.floor(p.y)) === Terrain.Corrupt) addCorruption(game, p, CORRUPT_PER_SEC * dt);
  }

  /** Starts a falling rock at (x, y): telegraph now, hit after ROCKFALL_WARN_SEC. */
  drop(x: number, y: number): void {
    this.rocks.push({ x, y, at: this.game.world.simTime + ROCKFALL_WARN_SEC });
    this.game.sendNear(x, y, { t: 'fx', kind: 'telegraph', x: round2(x), y: round2(y), r: ROCKFALL_RADIUS, dur: ROCKFALL_WARN_SEC });
  }

  pending(): readonly FallingRock[] {
    return this.rocks;
  }

  private land(r: FallingRock): void {
    const game = this.game;
    // Client (agent C): 'rock' at impact draws the falling rock, 'burst' the dust.
    game.sendNear(r.x, r.y, { t: 'fx', kind: 'rock', x: round2(r.x), y: round2(r.y), x2: round2(r.x), y2: round2(r.y), dur: 0.2 });
    game.sendNear(r.x, r.y, { t: 'fx', kind: 'burst', x: round2(r.x), y: round2(r.y), r: ROCKFALL_RADIUS, text: '☄️' });
    for (const p of game.worldPlayers()) {
      if (p.dead || Math.hypot(p.x - r.x, p.y - r.y) > ROCKFALL_RADIUS) continue;
      damagePlayer(game, p, p.eff.maxHp * ROCKFALL_DAMAGE_FRAC, { by: 'rockfall' });
    }
  }

  /** Near an outpost or a waystone: no rocks fall there. */
  private sheltered(x: number, y: number): boolean {
    const a = atlasOf(this.game);
    if (!a) return false;
    for (const l of a.locations) {
      if (l.kind !== 'outpost' && l.kind !== 'waystone') continue;
      if (Math.hypot(l.x - x, l.y - y) <= l.r + ROCKFALL_SAFE_MARGIN) return true;
    }
    return false;
  }
}
