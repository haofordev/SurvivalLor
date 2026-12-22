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
import { MONSTERS, zoneAt, zonedMap, type MonsterKind, type RegionId, type ZoneId } from '../../shared/index';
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
 * Rework phase 5 (zones.ts): ring / island zones pick from their own table (existing kinds that fit; phase 6 adds unique
 * monsters). Their level already makes them strong, so MonsterDef.minDay does not apply there. The start zone keeps the
 * region tables above.
 */
export const ZONE_ECOLOGY: Record<Exclude<ZoneId, 'start'>, { day: Table; night: Table }> = {
  greenwood: { day: { wolf: 4, corrupted_wolf: 3, poison_crawler: 2 }, night: { corrupted_wolf: 3, shadow_stalker: 2, zombie: 3, wolf: 1 } },
  stonefall: { day: { rock_golem: 4, brute: 1, wolf: 1 }, night: { rock_golem: 3, brute: 2, zombie: 2 } },
  swamp: { day: { poison_crawler: 5, necromancer: 1, zombie: 1 }, night: { poison_crawler: 3, zombie: 4, necromancer: 2 } },
  frozen: { day: { corrupted_wolf: 4, wolf: 2, rock_golem: 1 }, night: { corrupted_wolf: 3, shadow_stalker: 2, brute: 1 } },
  desert: { day: { poison_crawler: 3, skeleton: 3, rock_golem: 1 }, night: { skeleton: 4, necromancer: 2, shadow_stalker: 1 } },
  coast: { day: { poison_crawler: 2, skeleton: 2, brute: 2, wolf: 1 }, night: { zombie: 4, brute: 2, skeleton: 2 } },
  volcano: { day: { rock_golem: 4, brute: 2, necromancer: 1 }, night: { rock_golem: 3, brute: 3, necromancer: 1 } },
  shadow: { day: { shadow_stalker: 4, necromancer: 2, bat: 2 }, night: { shadow_stalker: 4, necromancer: 2, zombie: 2, bat: 1 } },
  celestial: { day: { bat: 3, skeleton: 2, rock_golem: 2 }, night: { bat: 3, necromancer: 2, shadow_stalker: 2 } },
};

/** A wild monster kind for tile-space point (x, y), or null for "nothing spawns here now". */
export function pickWildKind(game: Game, x: number, y: number, night: boolean, rand: () => number = Math.random): MonsterKind | null {
  const world = game.world;
  const zone = zonedMap(world.w, world.h) ? zoneAt(x, y, world.w, world.h) : 'start';
  const zoned = zone !== 'start';
  const table = zoned ? ZONE_ECOLOGY[zone][night ? 'night' : 'day'] : REGION_ECOLOGY[world.tileRegion(Math.floor(x), Math.floor(y))][night ? 'night' : 'day'];
  const day = world.day;
  const kinds = (Object.keys(table) as MonsterKind[]).filter((k) => {
    const d = MONSTERS[k];
    if (!d || (table[k] ?? 0) <= 0) return false;
    if (!zoned && (d.minDay ?? 1) > day) return false;
    if (!night && d.nightOnly) return false;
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
