/**
 * World events (2026-12-18, "13 problems" item 7; agent W). Lairs stay cleared for good, so the open world gets
 * repeatable content instead. Server: server/src/events.ts. Numbers chosen by Claude, not yet approved by the user.
 *
 * - Scheduled in active world time (simTime: only runs while someone plays). Each kind has its own timer; a new event
 *   of a kind starts only when the previous one of that kind ended (never two of the same kind at once) and at least
 *   one player is in the open world. The gap between two events of a kind is a random value in `gap` seconds divided
 *   by eventRate(players online) (more players = more often). The traveling boss counts in-game days instead.
 * - Shown on the map (M) and the minimap as a Landmark of kind 'event' (icon, name, timer `sec`, monsters left), and
 *   announced in the system chat. The landmark of a moving event (roaming elites, traveling boss) follows them.
 * - Monsters of an event never despawn when players are far, do not burn in daylight, never join hunts, stay near
 *   their spot or route (leash EVENT_LEASH tiles; pulled farther they walk back and ignore players for a moment).
 * - Contributors: every player who dealt at least EVENT_MIN_SHARE of the total HP of the event's monsters (the boss
 *   alone for the traveling boss). Rewards go straight into the bag ("📦 Rương thưởng"), once per player per event;
 *   what does not fit is lost (toast).
 *
 * Kinds:
 * - outbreak (🧟 Ổ dịch bùng phát): a group of OUTBREAK.count(players) monsters of the region + one elite at a wild
 *   spot or a ruin, for OUTBREAK.sec. Kill them all → reward. Time out → they vanish.
 * - elites (💀 Tinh anh lang thang): ELITES.count(players) elite / champion monsters walk the road between two
 *   settlements. They vanish at the end of the road or after ELITES.sec. All killed → reward.
 * - boss (👑 Boss du hành): a Chúa ổ (nest_lord with its boss skills and 3 phases) travels a long road route, every
 *   BOSS_EVERY_DAYS in-game days, at most BOSS.sec. Killed → boss reward (≥ 5 % of its HP).
 * - infected (🏚️ Làng bị nhiễm): a friendly village or camp is overrun: its NPCs hide (cannot be talked to) and
 *   INFECTED.count(players) monsters guard it. Clear it → reward, the NPCs come back. Not cleared within INFECTED.sec
 *   → the monsters leave and the NPCs come back anyway.
 */
export type WorldEventKind = 'outbreak' | 'elites' | 'boss' | 'infected';
export const WORLD_EVENT_KINDS: WorldEventKind[] = ['outbreak', 'elites', 'boss', 'infected'];

export interface WorldEventDef {
  name: string;
  icon: string;
  /** Seconds of active world time between the end of one event of this kind and the start of the next (min, max), before eventRate. */
  gap: [number, number];
  /** Delay before the first one after the server starts (min, max) seconds. */
  first: [number, number];
}

export const WORLD_EVENTS: Record<WorldEventKind, WorldEventDef> = {
  outbreak: { name: 'Ổ dịch bùng phát', icon: '🧟', gap: [900, 1500], first: [240, 480] },
  elites: { name: 'Tinh anh lang thang', icon: '💀', gap: [720, 1200], first: [360, 720] },
  boss: { name: 'Boss du hành', icon: '👑', gap: [0, 0], first: [0, 0] },
  infected: { name: 'Làng bị nhiễm', icon: '🏚️', gap: [1500, 2400], first: [600, 1200] },
};

/** Players dealing at least this share of the event monsters' total HP are contributors. */
export const EVENT_MIN_SHARE = 0.05;
/** Event monsters stay within this many tiles of their spot / route point. */
export const EVENT_LEASH = 14;
/** Pulled past the leash: they walk back and ignore players this long (s). */
export const EVENT_RETURN_SEC = 5;

export const OUTBREAK = {
  sec: 600,
  count: (players: number) => Math.min(10, 5 + players),
  /** Spot: this far from every home core and friendly settlement (tiles). */
  homeGap: 40,
  /** Spot: this far from the player it is picked around (min, max). */
  dist: [40, 90] as [number, number],
  reward: { coins: [20, 35] as [number, number], xp: 120 },
} as const;

export const ELITES = {
  sec: 900,
  count: (players: number) => Math.min(3, 1 + Math.floor(players / 2)),
  /** Champion instead of elite with this chance from day 4. */
  championChance: 0.35,
  /** Shortest road route (tiles of road) worth walking. */
  minRoute: 40,
  reward: { coins: [25, 40] as [number, number], xp: 150 },
} as const;

/** The traveling boss comes every this many in-game days (first on day BOSS_FIRST_DAY). */
export const BOSS_EVERY_DAYS = 3;
export const BOSS_FIRST_DAY = 2;
export const BOSS = {
  sec: 900,
  /** HP / damage on top of the day scaling of a nest_lord. */
  power: 1.5,
  minRoute: 80,
  /** Contributor reward: coins (min, max), relics, XP. */
  reward: { coins: [40, 70] as [number, number], relic: 1, xp: 300 },
} as const;

export const INFECTED = {
  sec: 1800,
  count: (players: number) => Math.min(12, 6 + players),
  /** Elites among the guards. */
  elites: 2,
  reward: { coins: [30, 50] as [number, number], xp: 200 },
} as const;

/** Events come this many times more often with `players` in the open world (1 player = 1, capped at 2.5). */
export function eventRate(players: number): number {
  return Math.min(2.5, 1 + 0.25 * Math.max(0, players - 1));
}

/** Seconds until the next event of `kind` (non-boss kinds). */
export function eventGap(kind: WorldEventKind, players: number, rand: () => number = Math.random, first = false): number {
  const [a, b] = first ? WORLD_EVENTS[kind].first : WORLD_EVENTS[kind].gap;
  return (a + (b - a) * rand()) / (first ? 1 : eventRate(players));
}
