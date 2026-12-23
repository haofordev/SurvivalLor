/** Test helper: puts a player on the map (outdoors or a room) of a spot, without a welcome. */
import { parseRoom } from '../../shared/index';
import type { Game } from '../src/game';
import type { Player } from '../src/players';

export function standAt(game: Game, p: Player, at: { x: number; y: number; room?: string }, dx = 0, dy = 0): void {
  const id = at.room ? parseRoom(at.room) : null;
  const site = id?.kind === 'site' ? game.world.atlas.siteById.get(id.building) : undefined;
  p.dungeon = site && at.room ? { id: at.room, floor: 0, backX: site.apron.x + 0.5, backY: site.apron.y + 0.5 } : undefined;
  if (at.room) game.rooms.get(at.room);
  p.x = at.x + dx;
  p.y = at.y + dy;
}
