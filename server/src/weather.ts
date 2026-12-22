/**
 * Weather (thời tiết, survival 2026-12-18; rules in shared/survival.ts): one weather for the whole open world, rolled
 * with weatherWeights(day) every WEATHER_MIN_SEC..WEATHER_MAX_SEC of open-world time. Day 1 is always clear. Not saved:
 * a server start rolls a fresh one. Dungeons have no weather (survival.ts treats them as clear).
 */
import { COAST_STORM_BIAS, WEATHERS, WEATHER_MAX_SEC, WEATHER_MIN_SEC, weatherWeights, type WeatherKind } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';

/** Random source of the weather rolls (tests replace it). */
let weatherRandom: () => number = Math.random;
export function setWeatherRandom(fn: (() => number) | null): void {
  weatherRandom = fn ?? Math.random;
}

/** Picks a weather from relative weights with `r` in [0, 1). */
export function pickWeather(weights: Record<WeatherKind, number>, r: number): WeatherKind {
  const entries = Object.entries(weights) as [WeatherKind, number][];
  const total = entries.reduce((a, [, w]) => a + Math.max(0, w), 0);
  if (!(total > 0)) return 'clear';
  let x = r * total;
  for (const [k, w] of entries) {
    if (w <= 0) continue;
    x -= w;
    if (x < 0) return k;
  }
  return 'clear';
}

/** Coast weights (rework phase 5, zones.ts COAST_STORM_BIAS): storm and heavy rain more often. */
export function coastWeights(day: number): Record<WeatherKind, number> {
  const w = { ...weatherWeights(day) };
  w.storm = Math.max(w.storm, 0.5) * COAST_STORM_BIAS;
  w.heavy_rain = Math.max(w.heavy_rain, 0.5) * COAST_STORM_BIAS;
  return w;
}

export class WeatherSystem {
  kind: WeatherKind = 'clear';
  /** Weather of the coast zone (rework phase 5): rolled with the world weather from coastWeights. Not announced. */
  coastKind: WeatherKind = 'clear';
  /** Seconds of open-world time until the next roll. */
  left: number;

  constructor(private readonly game: Game) {
    this.left = this.duration();
    // A server start on a later day starts with a rolled weather (it is not saved).
    if (game.world.day > 1) this.kind = pickWeather(weatherWeights(game.world.day), weatherRandom());
    this.coastKind = pickWeather(coastWeights(game.world.day), weatherRandom());
  }

  private duration(): number {
    return WEATHER_MIN_SEC + weatherRandom() * (WEATHER_MAX_SEC - WEATHER_MIN_SEC);
  }

  isRaining(): boolean {
    return WEATHERS[this.kind].rain;
  }

  isHeavyRain(): boolean {
    return this.kind === 'heavy_rain' || this.kind === 'storm';
  }

  /** Called every tick while the world is open. */
  update(dt: number): void {
    this.left -= dt;
    if (this.left > 0) return;
    this.left = this.duration();
    this.set(pickWeather(weatherWeights(this.game.world.day), weatherRandom()));
    this.coastKind = pickWeather(coastWeights(this.game.world.day), weatherRandom());
  }

  /** Changes the weather now (announced in chat when it is a different one). */
  set(kind: WeatherKind, announce = true): void {
    if (kind === this.kind) return;
    this.kind = kind;
    log(`Weather: ${kind} (day ${this.game.world.day})`);
    if (!announce) return;
    const w = WEATHERS[kind];
    this.game.systemChat(`${w.icon} Thời tiết: ${w.name}. ${w.desc}`);
  }
}
