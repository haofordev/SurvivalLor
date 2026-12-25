/**
 * The places shared/buildRules.ts keeps free of buildings, from the server's atlas (agent W 2026-12-18): NPCs, lair
 * entrances and dungeon gates, lore notes and every chest spot outdoors, door steps, mountain passes, settlement no-build circles.
 * The static part is computed once per atlas.
 */
import { NO_BUILD_KINDS, NO_BUILD_MARGIN, type BuildCircle, type BuildPoint, type BuildSpots } from '../../shared/index';
import type { Atlas } from './atlasTypes';
import type { Game } from './game';

interface StaticSpots {
  npcs: BuildPoint[];
  lairs: BuildPoint[];
  spots: BuildPoint[];
  doors: BuildPoint[];
  passes: BuildCircle[];
  zones: BuildCircle[];
}
const cache = new WeakMap<Atlas, StaticSpots>();

function atlasOf(game: Game): Atlas | undefined {
  return (game.world as unknown as { atlas?: Atlas }).atlas;
}

function staticSpots(atlas: Atlas): StaticSpots {
  let s = cache.get(atlas);
  if (s) return s;
  s = {
    npcs: atlas.npcs.map((n) => ({ x: n.x, y: n.y })),
    lairs: atlas.lairs.map((l) => ({ x: l.x + 0.5, y: l.y + 0.5 })),
    // Outdoors only: the ones with `site` stand in rooms.
    spots: [...atlas.notes, ...Object.values(atlas.chestSpots ?? {}).flat()].filter((n) => !n.site).map((n) => ({ x: n.x, y: n.y })),
    doors: [...atlas.sites.map((b) => b.apron), ...(atlas.links ?? []).flatMap((l) => [{ x: l.x, y: l.y }, { x: l.ax, y: l.ay }])],
    passes: atlas.locations.filter((l) => l.kind === 'pass').map((l) => ({ x: l.x, y: l.y, r: l.r })),
    zones: atlas.locations.filter((l) => NO_BUILD_KINDS.includes(l.kind)).map((l) => ({ x: l.x, y: l.y, r: l.r + NO_BUILD_MARGIN })),
  };
  cache.set(atlas, s);
  return s;
}

/** Everything buildRestriction needs on the server (dungeon gates and visible chests are live). */
export function buildSpotsOf(game: Game): BuildSpots {
  const atlas = atlasOf(game);
  const st = atlas ? staticSpots(atlas) : null;
  const gates = game.dungeons.landmarks().map((lm) => ({ x: lm.x + 0.5, y: lm.y + 0.5 }));
  return {
    npcs: st?.npcs ?? [],
    entrances: [...(st?.lairs ?? []), ...gates], // a cleared lair's gate stands by its entrance
    spots: st?.spots ?? [],
    doors: st?.doors ?? [],
    passes: st?.passes ?? [],
    zones: st?.zones ?? [],
    fixtures: [...game.npcs.ai.fixtures.values()],
  };
}
