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
import { MONSTERS, type MonsterKind, type RegionId } from '../../shared/index';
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

/** A wild monster kind for tile-space point (x, y), or null for "nothing spawns here now". */
export function pickWildKind(game: Game, x: number, y: number, night: boolean, rand: () => number = Math.random): MonsterKind | null {
  const world = game.world;
  const table = REGION_ECOLOGY[world.tileRegion(Math.floor(x), Math.floor(y))][night ? 'night' : 'day'];
  const day = world.day;
  const kinds = (Object.keys(table) as MonsterKind[]).filter((k) => {
    const d = MONSTERS[k];
    if (!d || (table[k] ?? 0) <= 0) return false;
    if ((d.minDay ?? 1) > day) return false;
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
