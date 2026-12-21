/**
 * Test helpers for NPC traders (economy round 2026-12-18, agent E): put a player next to a trader that deals in an
 * item, with full stock. Used by the unit tests (test-traders, test-structures, test-talents).
 */
import type { ItemId } from '../../shared/index';
import { atlasOf } from '../src/explore';
import type { Game } from '../src/game';
import type { Player } from '../src/players';

/** Moves p onto a trader that trades `item` (any trader when null), fills that item's stock; returns the npc id. */
export function atTrader(game: Game, p: Player, item: ItemId | null = null): string {
  const a = atlasOf(game);
  if (!a) throw new Error('no atlas');
  for (const n of a.npcs) {
    if (n.role !== 'trader') continue;
    const info = game.traders.info(n.id);
    if (!info) continue;
    const g = item ? info.goods.find((x) => x.item === item) : info.goods[0];
    if (!g) continue;
    game.traders.setStock(n.id, g.item, g.max);
    const at = game.npcs.at(n); // living NPCs walk (npcAi.ts)
    p.x = at.x + 1;
    p.y = at.y;
    delete p.dungeon;
    return n.id;
  }
  throw new Error(`no trader deals in ${item}`);
}
