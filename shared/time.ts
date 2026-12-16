/**
 * Day / night helpers.
 * `t` is the position in the current cycle, in [0, 1). The cycle starts at dawn.
 * t in [0, dayFraction) is day, t in [dayFraction, 1) is night.
 * dayFraction = daySeconds / (daySeconds + nightSeconds).
 */

export function isNight(t: number, dayFraction: number): boolean {
  return t >= dayFraction;
}

/** In-game hour in [6, 30): daylight maps to 06:00–20:00, night to 20:00–06:00. */
export function gameHour(t: number, dayFraction: number): number {
  if (t < dayFraction) return 6 + (t / dayFraction) * 14;
  return 20 + ((t - dayFraction) / (1 - dayFraction)) * 10;
}

export function clockLabel(t: number, dayFraction: number): string {
  const h = gameHour(t, dayFraction) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function smooth(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

/**
 * 0 = full daylight, 1 = darkest night. Dusk ramps 18:30–20:00, dawn ramps 05:00–06:00
 * (the last night hour), so a day starts fully bright.
 */
export function darkness(t: number, dayFraction: number): number {
  const h = gameHour(t, dayFraction);
  if (h < 18.5) return 0;
  if (h < 20) return smooth((h - 18.5) / 1.5);
  if (h < 29) return 1;
  return 1 - smooth(h - 29);
}
