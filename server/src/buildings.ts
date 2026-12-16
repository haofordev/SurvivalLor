/**
 * Buildings since v3: players no longer build or demolish (the house replaces building). The admin may
 * still remove a non-house building (leftovers, testing). Also the effective core level for the UI.
 */
import { BUILDINGS } from '../../shared/index';
import { closeChestViewers } from './chests';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';
import type { Building } from './world';

type Msg = Record<string, unknown>;

/** max(own house level, town hall level); 0 without either. */
export function effectiveCoreLevel(game: Game, key: string): number {
  const own = game.world.coreOf(key)?.level ?? 0;
  const town = game.towns.townOf(key);
  const hall = town ? (game.world.coreOf(town.mayorKey)?.level ?? 0) : 0;
  return Math.max(own, hall);
}

export function handleBuild(game: Game, s: Session): void {
  game.toast(s, 'Không cần xây nữa: hãy nâng cấp, gia cố và sửa nhà (bấm E gần nhà)', 'error');
}

export function handleDemolish(game: Game, s: Session, _p: Player, m: Msg): void {
  if (!s.isAdmin) {
    game.toast(s, 'Không thể phá dỡ công trình', 'error');
    return;
  }
  if (typeof m.id !== 'string') return;
  const b = game.world.buildings.get(m.id);
  if (!b) return;
  if (b.type === 'core') {
    game.toast(s, 'Không thể phá nhà của người chơi', 'error');
    return;
  }
  removeBuilding(game, b);
  log(`Admin ${s.name} removed ${b.type} ${b.id} at ${b.x},${b.y}`);
  game.toast(s, `Đã phá ${BUILDINGS[b.type].name}`);
}

/** Removes a non-house building with all side effects (broadcast, chest viewers). */
export function removeBuilding(game: Game, b: Building): void {
  if (b.type === 'core' || !game.world.removeBuilding(b)) return;
  game.broadcastWorld({ t: 'buildingGone', id: b.id });
  if (b.slots) closeChestViewers(game, b.id);
}
