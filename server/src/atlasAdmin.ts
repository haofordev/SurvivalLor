/**
 * Atlas admin testing aids (agent N): AdminCommand revealMap (the admin knows every location and lair, whole map
 * explored; a fresh welcome carries it) and teleport (nearest walkable open-world tile, S2C correct).
 * clearLair belongs to the lair system (L).
 */
import type { Game, Session } from './game';
import { log } from './log';
import { findFreeSpot } from './players';

/** Handles the atlas admin commands; false = not one of them. */
export function handleAtlasAdmin(game: Game, s: Session, m: Record<string, unknown>): boolean {
  if (m.cmd !== 'revealMap' && m.cmd !== 'teleport') return false;
  const p = s.player;
  if (!game.open || !s.inWorld || !p) {
    game.toast(s, 'Thế giới chưa mở', 'error');
    return true;
  }
  if (p.dungeon) {
    game.toast(s, 'Hãy ra khỏi hầm ngục trước', 'error');
    return true;
  }
  if (m.cmd === 'revealMap') {
    game.explore.revealAll(p);
    game.sendWelcome(s, p);
    log(`Admin ${s.name} revealed the whole map`);
    game.toast(s, 'Đã mở toàn bộ bản đồ');
    return true;
  }
  const x = typeof m.x === 'number' && Number.isFinite(m.x) ? Math.max(0, Math.min(game.world.w - 1, m.x)) : NaN;
  const y = typeof m.y === 'number' && Number.isFinite(m.y) ? Math.max(0, Math.min(game.world.h - 1, m.y)) : NaN;
  if (Number.isNaN(x) || Number.isNaN(y)) {
    game.toast(s, 'Tọa độ không hợp lệ', 'error');
    return true;
  }
  const spot = findFreeSpot(game.world, x, y, 60);
  if (!spot) {
    game.toast(s, 'Không có chỗ đứng được gần đó', 'error');
    return true;
  }
  p.x = spot.x;
  p.y = spot.y;
  p.lastPosAt = performance.now();
  game.send(s, { t: 'correct', x: p.x, y: p.y });
  log(`Admin ${s.name} teleported to ${spot.x},${spot.y}`);
  game.toast(s, `Đã dịch chuyển tới (${Math.floor(spot.x)}, ${Math.floor(spot.y)})`);
  return true;
}
