/**
 * Wild monster kinds by atlas region (atlas 2026-12-18). Replaces the home-biome lookup (MONSTER_ECOLOGY by
 * biomeAt) for ambient spawns: the tile's region (World.tileRegion) picks a weighted table, then the MONSTER_ECOLOGY
 * rules still apply per kind (MonsterDef.minDay, nightOnly kinds only at night).
 * - city: zombies and necromancers (by day necromancers only: zombies burn in the sun)
 * - mountain: rock golems and brutes
 * - forest: wolves, corrupted wolves, poison crawlers (+ zombies at night)
 * - grassland / riverlands: wolves, poison crawlers, shadow stalkers at night (+ zombies at night)
 * - wild: a mix of everything
 * Returns null when no kind of the table is allowed yet (e.g. city by day before necromancers appear): no spawn.
 */
import { LAYERS, layerOfZone, MONSTERS, START_FAUNA, ZONE_FAUNA, zoneAt, zonedMap, type MonsterKind, type RegionId, type ZoneId } from '../../shared/index';
import type { Game } from './game';

type Table = Partial<Record<MonsterKind, number>>;

export const REGION_ECOLOGY: Record<RegionId, { day: Table; night: Table }> = {
  city: { day: { necromancer: 2 }, night: { zombie: 7, necromancer: 2, brute: 1 } },
  mountain: { day: { rock_golem: 3, wolf: 1 }, night: { zombie: 3, rock_golem: 3, brute: 2 } },
  forest: { day: { wolf: 5, corrupted_wolf: 2, poison_crawler: 2 }, night: { zombie: 5, corrupted_wolf: 2, poison_crawler: 2, wolf: 1 } },
  grassland: { day: { wolf: 4, poison_crawler: 2 }, night: { zombie: 5, shadow_stalker: 3, wolf: 1, poison_crawler: 1 } },
  riverlands: { day: { wolf: 3, poison_crawler: 3 }, night: { zombie: 5, shadow_stalker: 2, poison_crawler: 2 } },
  wild: {
    day: { wolf: 4, corrupted_wolf: 2, poison_crawler: 1, rock_golem: 1, necromancer: 1 },
    night: { zombie: 6, shadow_stalker: 2, corrupted_wolf: 1, necromancer: 1, brute: 1 },
  },
};

/**
 * Rework phase 6 (shared/bestiary.ts): ring / island zones pick from ZONE_FAUNA (their own monsters; an entry with `time` only then).
 * Their level already makes them strong, so MonsterDef.minDay does not apply there. The start zone keeps the region tables above,
 * plus START_FAUNA in the day tables of its green regions (minDay applies).
 */
const START_ADD: RegionId[] = ['forest', 'grassland', 'riverlands', 'wild'];
for (const r of START_ADD) for (const e of START_FAUNA) REGION_ECOLOGY[r].day[e.kind] = (REGION_ECOLOGY[r].day[e.kind] ?? 0) + e.w;

/** The fauna table of a ring / island zone at day or night. */
export function zoneTable(zone: Exclude<ZoneId, 'start'>, night: boolean): Table {
  const t: Table = {};
  for (const e of ZONE_FAUNA[zone]) {
    if (e.time && (e.time === 'night') !== night) continue;
    t[e.kind] = (t[e.kind] ?? 0) + e.w;
  }
  return t;
}

/**
 * A wild monster kind for tile-space point (x, y), or null for "nothing spawns here now". `noRare`: never a rare kind (the
 * treasure goblin), for spawns that must fight (events, lairs).
 */
export function pickWildKind(game: Game, x: number, y: number, night: boolean, rand: () => number = Math.random, noRare = false): MonsterKind | null {
  const world = game.world;
  const zone = zonedMap(world.w, world.h) ? zoneAt(x, y, world.w, world.h) : 'start';
  const zoned = zone !== 'start';
  // A layer without a sky knows no day: night kinds are always about.
  if (zoned && !LAYERS[layerOfZone(zone)].sky) night = true;
  const table = zone !== 'start' ? zoneTable(zone, night) : REGION_ECOLOGY[world.tileRegion(Math.floor(x), Math.floor(y))][night ? 'night' : 'day'];
  const day = world.day;
  const kinds = (Object.keys(table) as MonsterKind[]).filter((k) => {
    const d = MONSTERS[k];
    if (!d || (table[k] ?? 0) <= 0) return false;
    if (!zoned && (d.minDay ?? 1) > day) return false;
    if (!night && d.nightOnly) return false;
    if (noRare && d.rare) return false;
    return true;
  });
  if (!kinds.length) return null;
  let total = 0;
  for (const k of kinds) total += table[k]!;
  let r = rand() * total;
  for (const k of kinds) {
    r -= table[k]!;
    if (r < 0) return k;
  }
  return kinds[kinds.length - 1];
}
