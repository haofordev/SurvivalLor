/** Placing, demolishing and upgrading buildings; cores (nhà chính) and land claims. */
import {
  BUILD_RANGE,
  BUILDINGS,
  DEMOLISH_REFUND,
  INTERACT_RANGE,
  MAX_CORE_LEVEL,
  XP_REWARDS,
  addItem,
  adjustedBuildCost,
  blockingClaim,
  canAfford,
  canPlaceOnTile,
  claimRadius,
  coreLevelDef,
  coreSpotBlocked,
  removeCost,
  type ClaimCore,
  type Cost,
  type ItemId,
} from '../../shared/index';
import { closeChestViewers } from './chests';
import type { Game, Session } from './game';
import { log } from './log';
import { tileHasEntity, type Player } from './players';
import { hasKey, isInt } from './util';
import type { Building } from './world';
import { giveXp, giveXpWithFx } from './xp';

export const MAX_BUILDINGS_PER_PLAYER = 500;

type Msg = Record<string, unknown>;

/** Every core as a claim, with the owner's current town id. */
export function claimCores(game: Game): ClaimCore[] {
  const out: ClaimCore[] = [];
  for (const b of game.world.byType('core')) {
    out.push({ x: b.x, y: b.y, owner: b.owner, level: b.level ?? 1, town: game.towns.townIdOf(b.ownerKey) });
  }
  return out;
}

/** max(own core level, town hall level); 0 without either. */
export function effectiveCoreLevel(game: Game, key: string): number {
  const own = game.world.coreOf(key)?.level ?? 0;
  const town = game.towns.townOf(key);
  const hall = town ? (game.world.coreOf(town.mayorKey)?.level ?? 0) : 0;
  return Math.max(own, hall);
}

export function handleBuild(game: Game, s: Session, p: Player, m: Msg): void {
  const { type, x, y } = m;
  if (!hasKey(BUILDINGS, type) || !isInt(x) || !isInt(y) || p.dead) return;
  const world = game.world;
  const def = BUILDINGS[type];
  if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > BUILD_RANGE) {
    game.toast(s, 'Quá xa để xây', 'error');
    return;
  }
  if (!canPlaceOnTile(world, x, y)) {
    game.toast(s, 'Không thể xây ở đây', 'error');
    return;
  }
  // Only solid buildings care about who is standing on the tile.
  if (tileHasEntity(game, x, y, def.blocksPlayer, def.blocksMonster)) {
    game.toast(s, 'Có người hoặc quái vật đang đứng ở đó', 'error');
    return;
  }
  const townId = game.towns.townIdOf(p.key);
  if (!s.isAdmin) {
    const claim = blockingClaim(claimCores(game), x, y, p.name, townId);
    if (claim) {
      game.toast(s, `Đất này thuộc lãnh địa của ${claim.owner}`, 'error');
      return;
    }
    const need = def.coreLevel ?? 0;
    if (need > effectiveCoreLevel(game, p.key)) {
      game.toast(s, `Cần nhà chính cấp ${need}`, 'error');
      return;
    }
  }
  if (def.unique && type === 'core') {
    if (world.coreOf(p.key)) {
      game.toast(s, 'Bạn đã có nhà chính rồi', 'error');
      return;
    }
    if (coreSpotBlocked(claimCores(game), x, y, p.name, townId)) {
      game.toast(s, 'Quá gần nhà chính hoặc lãnh địa của người khác', 'error');
      return;
    }
  }
  if (world.buildingCount(p.key) >= MAX_BUILDINGS_PER_PLAYER) {
    game.toast(s, `Bạn đã xây tối đa ${MAX_BUILDINGS_PER_PLAYER} công trình`, 'error');
    return;
  }
  const cost = adjustedBuildCost(def.cost, p.eff);
  if (!canAfford(p.inv, cost)) {
    game.toast(s, 'Thiếu nguyên liệu', 'error');
    return;
  }
  removeCost(p.inv, cost);
  const isCore = type === 'core';
  const baseMax = isCore ? coreLevelDef(1).maxHp : def.maxHp;
  const b = world.addBuilding(type, x, y, p.name, {
    paid: cost,
    maxHp: Math.round(baseMax * p.eff.buildingHpMult),
    level: isCore ? 1 : undefined,
  });
  game.broadcastBuilding(b);
  game.send(s, { t: 'fx', kind: 'text', x: x + 0.5, y: y + 0.5, text: `+${XP_REWARDS.build} XP` });
  giveXp(game, p, XP_REWARDS.build);
  if (isCore) {
    log(`${p.name} placed a core at ${x},${y}`);
    game.toast(s, `Đã đặt nhà chính! Lãnh địa bán kính ${claimRadius(1)} ô`);
    game.towns.onCoreChanged(p.key);
  }
}

export function handleDemolish(game: Game, s: Session, p: Player, m: Msg): void {
  if (typeof m.id !== 'string') return;
  const b = game.world.buildings.get(m.id);
  if (!b) return;
  if (!s.isAdmin) {
    if (p.dead) return;
    if (b.ownerKey !== p.key) {
      game.toast(s, 'Đây không phải công trình của bạn', 'error');
      return;
    }
    if (Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) > BUILD_RANGE) {
      game.toast(s, 'Quá xa để phá dỡ', 'error');
      return;
    }
  }
  if (b.slots?.some(Boolean)) {
    game.toast(s, 'Rương phải trống trước khi phá', 'error');
    return;
  }
  let lost = false;
  for (const [item, qty] of Object.entries(b.paid as Cost) as [ItemId, number][]) {
    const refund = Math.floor(qty * DEMOLISH_REFUND);
    if (refund > 0 && addItem(p.inv, item, refund) > 0) lost = true;
  }
  removeBuilding(game, b, 'demolish');
  if (lost) game.toast(s, 'Túi đồ đã đầy, một phần vật liệu bị mất', 'error');
}

export function handleCoreUpgrade(game: Game, s: Session, p: Player): void {
  if (p.dead) return;
  const core = game.world.coreOf(p.key);
  if (!core) {
    game.toast(s, 'Bạn chưa có nhà chính', 'error');
    return;
  }
  if (Math.hypot(core.x + 0.5 - p.x, core.y + 0.5 - p.y) > INTERACT_RANGE) {
    game.toast(s, 'Hãy đứng gần nhà chính để nâng cấp', 'error');
    return;
  }
  const level = core.level ?? 1;
  if (level >= MAX_CORE_LEVEL) {
    game.toast(s, 'Nhà chính đã đạt cấp tối đa', 'error');
    return;
  }
  const next = coreLevelDef(level + 1);
  if (!canAfford(p.inv, next.upgradeCost)) {
    game.toast(s, 'Thiếu nguyên liệu', 'error');
    return;
  }
  removeCost(p.inv, next.upgradeCost);
  core.level = level + 1;
  const newMax = Math.round(next.maxHp * p.eff.buildingHpMult);
  core.hp = Math.min(newMax, core.hp + Math.max(0, newMax - core.maxHp));
  core.maxHp = newMax;
  game.broadcastBuilding(core);
  game.systemChat(`${p.display} đã nâng nhà chính lên cấp ${core.level} — ${next.name}`);
  log(`${p.name} upgraded their core to level ${core.level}`);
  giveXpWithFx(game, p, XP_REWARDS.coreUpgrade);
  game.towns.onCoreChanged(p.key);
}

/** Removes a building with all side effects (broadcast, chest viewers, claims, owner notices). */
export function removeBuilding(game: Game, b: Building, cause: 'demolish' | 'destroyed'): void {
  if (!game.world.removeBuilding(b)) return;
  game.broadcastWorld({ t: 'buildingGone', id: b.id });
  if (b.slots) closeChestViewers(game, b.id);
  const owner = game.sessionOf(b.ownerKey);
  if (b.type === 'core') {
    game.towns.onCoreChanged(b.ownerKey);
    if (cause === 'destroyed') {
      log(`${b.owner}'s core was destroyed`);
      const handled = game.blood.onCoreDestroyed(b);
      if (owner && !handled) game.send(owner, { t: 'banner', kind: 'info', text: '🏚️ Nhà chính của bạn đã bị phá hủy!', sub: 'Lãnh địa đã mất, hãy xây lại nhà chính' });
    }
    return;
  }
  if (cause === 'destroyed' && owner) {
    game.toast(owner, b.slots ? 'Rương của bạn đã bị phá, đồ bên trong đã mất' : `Công trình của bạn bị phá: ${BUILDINGS[b.type].name}`, 'error');
  }
}
