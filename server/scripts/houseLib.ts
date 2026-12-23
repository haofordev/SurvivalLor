/** Test helpers for the player house (interiors 2026-12-23): go to a building, place things where they belong. No network. */
import { HOUSE_ROOM_H, HOUSE_ROOM_W, furnitureDist, houseApron, houseRoom, placeWhere, roomPlacementError, type BuildingType } from '../../shared/index';
import type { Game } from '../src/game';
import type { Player } from '../src/players';
import type { Building } from '../src/world';

/** Outdoors in front of the door of `core`. */
export function toApron(game: Game, p: Player, core: Building): void {
  game.rooms.takeOut(p);
  const a = houseApron(core);
  p.dead = false;
  p.x = a.x + 0.5;
  p.y = a.y + 0.5;
}

/** Into the room, on the free floor tile nearest to (x, y). */
export function intoRoom(game: Game, p: Player, room: string, x: number, y: number): void {
  if (p.dungeon?.id !== room) game.rooms.put(p, room);
  const map = game.rooms.get(room)!.map;
  let best = { d: Infinity, x: 0, y: 0 };
  for (let ty = 0; ty < map.h; ty++) {
    for (let tx = 0; tx < map.w; tx++) {
      const d = Math.hypot(tx - x, ty - y);
      if (map.isFloor(tx, ty) && d < best.d) best = { d, x: tx, y: ty };
    }
  }
  p.x = best.x + 0.5;
  p.y = best.y + 0.5;
}

/** Next to a building: in its room, or at the owner's door when it stands outdoors (tests place those near the door). */
export function goTo(game: Game, p: Player, b: Building): void {
  if (b.room) intoRoom(game, p, b.room, b.x, b.y);
  else {
    const core = game.world.coreOf(b.ownerKey);
    if (core) toApron(game, p, core);
    if (!core || Math.hypot(p.x - b.x - 0.5, p.y - b.y - 0.5) > 2.9) {
      p.x = b.x + 0.5;
      p.y = b.y + 1.5;
    }
  }
}

/** First place on the ground floor of `core` where `type` fits, or null. */
export function indoorSpot(game: Game, core: Building, type: BuildingType): { room: string; x: number; y: number } | null {
  const room = houseRoom(core.id, 0);
  for (let y = 0; y < HOUSE_ROOM_H; y++) for (let x = 0; x < HOUSE_ROOM_W; x++) if (!roomPlacementError(core.lvl, 0, game.rooms.furniture(room), type, x, y, 0)) return { room, x, y };
  return null;
}

/** Puts a building straight into the world where it belongs, without paying: furniture inside the owner's house, others at (x, y). */
export function putBuilding(game: Game, core: Building, type: BuildingType, x: number, y: number, lvl = 1): Building {
  if (placeWhere(type) !== 'indoor') return game.world.addBuilding(type, x, y, core.owner, { lvl });
  const at = indoorSpot(game, core, type);
  if (!at) throw new Error(`no room for ${type} in the house of ${core.owner} (level ${core.lvl})`);
  return game.world.addBuilding(type, at.x, at.y, core.owner, { lvl, room: at.room });
}

/** Sends a build / place message for `type` from where it can stand; indoors (x, y) is ignored. Returns the new building. */
export function placeAt(game: Game, p: Player, core: Building, type: BuildingType, x: number, y: number, send: (m: Record<string, unknown>) => void, t: 'build' | 'place' = 'place'): Building | undefined {
  const before = new Set(game.world.buildings.keys());
  if (placeWhere(type) === 'indoor') {
    const at = indoorSpot(game, core, type) ?? { room: houseRoom(core.id, 0), x: 11, y: 13 };
    intoRoom(game, p, at.room, at.x, at.y);
    // Not in its own way: the nearest free tile the piece does not cover.
    const map = game.rooms.get(at.room)!.map;
    for (let r = 0; r < 200 && furnitureDist({ type, x: at.x, y: at.y, rot: 0 }, p.x, p.y) < 0.9; r++) {
      const tx = Math.max(0, at.x - 3) + (r % 7);
      const ty = Math.max(0, at.y - 2) + Math.floor(r / 7);
      if (map.isFloor(tx, ty)) Object.assign(p, { x: tx + 0.5, y: ty + 0.5 });
    }
    send({ t, type, x: at.x, y: at.y, rot: 0 });
  } else send({ t, type, x, y });
  return [...game.world.buildings.values()].find((b) => !before.has(b.id) && b.type === type);
}
