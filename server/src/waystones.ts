/**
 * Waystones (Cột dịch chuyển, rework phase 5, shared/zones.ts). One per zone, an atlas location of kind 'waystone'
 * (mapgen, agent W); its zone is zoneAt(location center).
 *
 * - C2S waystoneAttune: within WAYSTONE_RANGE of a waystone, level >= ZONES[zone].gate → the zone joins p.waystones
 *   (saved; a new life after permadeath starts with none). The start zone's waystone (gate 0) is free to attune.
 * - C2S waystoneTravel { to }: standing within WAYSTONE_RANGE of an attuned waystone, `to` attuned and different, out of
 *   combat WAYSTONE_COMBAT_SEC, not in a dungeon / lair, alive → pay waystoneCost(to) coins, appear next to the target
 *   waystone (findFreeSpot without a mover: never on water, a gate or a door; layers.ts moveTo) + toast. Attuning also shows the open layer links of the zone.
 * - Interacting (E) near a waystone does not travel by itself: the client opens a picker; attune and travel are two messages.
 */
import { ITEMS, WAYSTONE_COMBAT_SEC, WAYSTONE_RANGE, ZONES, ZONE_ORDER, countItem, removeItem, waystoneCost, zoneAt, type MapLocation, type ZoneId } from '../../shared/index';
import { sinceCombat } from './classes';
import { atlasOf } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';

export function sanitizeWaystones(raw: unknown): ZoneId[] {
  if (!Array.isArray(raw)) return [];
  const out: ZoneId[] = [];
  for (const z of raw) if (typeof z === 'string' && (ZONE_ORDER as string[]).includes(z) && !out.includes(z as ZoneId)) out.push(z as ZoneId);
  return out;
}

/** Every waystone of the atlas with its zone. */
export function waystones(game: Game): { loc: MapLocation; zone: ZoneId }[] {
  const a = atlasOf(game);
  if (!a) return [];
  return a.locations.filter((l) => l.kind === 'waystone').map((loc) => ({ loc, zone: zoneAt(loc.x, loc.y, game.world.w, game.world.h) }));
}

/** The waystone within WAYSTONE_RANGE (+ its radius) of the player, or null. */
export function waystoneNear(game: Game, p: Player): { loc: MapLocation; zone: ZoneId } | null {
  if (p.dungeon) return null;
  let best: { loc: MapLocation; zone: ZoneId } | null = null;
  let bestD = Infinity;
  for (const w of waystones(game)) {
    const d = Math.hypot(w.loc.x - p.x, w.loc.y - p.y);
    if (d <= WAYSTONE_RANGE + Math.min(1, w.loc.r) && d < bestD) {
      best = w;
      bestD = d;
    }
  }
  return best;
}

export function handleWaystoneAttune(game: Game, s: Session, p: Player): void {
  if (p.dead) return;
  const w = waystoneNear(game, p);
  if (!w) {
    game.toast(s, 'Không có cột dịch chuyển ở gần', 'error');
    return;
  }
  const z = ZONES[w.zone];
  if (p.waystones.includes(w.zone)) {
    game.toast(s, `🗿 Đã kết nối cột ${z.name} từ trước`);
    return;
  }
  if (p.level < z.gate) {
    game.toast(s, `🗿 Cần cấp ${z.gate} để kết nối cột ${z.name}`, 'error');
    return;
  }
  p.waystones.push(w.zone);
  game.layers.reveal(p, game.layers.linksOfZone(w.zone).filter((l) => !l.hidden).map((l) => l.id));
  game.toast(s, `🗿 Đã kết nối cột dịch chuyển: ${z.icon} ${z.name}`);
  log(`${p.name} attuned the ${w.zone} waystone`);
}

export function handleWaystoneTravel(game: Game, s: Session, p: Player, m: Record<string, unknown>): void {
  if (p.dead) return;
  const to = m.to;
  if (typeof to !== 'string' || !(ZONE_ORDER as string[]).includes(to)) return;
  const dest = to as ZoneId;
  if (p.dungeon) {
    game.toast(s, 'Không dịch chuyển được trong hầm ngục hay ổ quái', 'error');
    return;
  }
  const here = waystoneNear(game, p);
  if (!here || !p.waystones.includes(here.zone)) {
    game.toast(s, 'Đứng cạnh một cột dịch chuyển đã kết nối để đi', 'error');
    return;
  }
  if (dest === here.zone) {
    game.toast(s, 'Bạn đang ở cột này rồi', 'error');
    return;
  }
  if (!p.waystones.includes(dest)) {
    game.toast(s, `Chưa kết nối cột ${ZONES[dest].name}`, 'error');
    return;
  }
  const wait = WAYSTONE_COMBAT_SEC - sinceCombat(game, p);
  if (wait > 0) {
    game.toast(s, `⚔ Vừa đánh nhau: chờ ${Math.ceil(wait)} giây nữa`, 'error');
    return;
  }
  const target = waystones(game).find((w) => w.zone === dest);
  if (!target) {
    game.toast(s, 'Không tìm thấy cột đích', 'error');
    return;
  }
  const cost = waystoneCost(dest);
  if (countItem(p.inv, 'coin') < cost) {
    game.toast(s, `Cần ${cost} ${ITEMS.coin.icon} xu để dịch chuyển`, 'error');
    return;
  }
  const spot = game.layers.spotNear(target.loc.x + 0.5, target.loc.y + 1.5, 8);
  if (!spot) {
    game.toast(s, 'Cột đích bị chắn, thử lại sau', 'error');
    return;
  }
  removeItem(p.inv, 'coin', cost);
  game.layers.moveTo(p, spot.x, spot.y); // a fresh welcome when it stands on another layer
  game.send(s, { t: 'fx', kind: 'summon', x: p.x, y: p.y, r: 1 });
  game.toast(s, `🗿 Đã dịch chuyển tới ${ZONES[dest].icon} ${ZONES[dest].name} (−${cost} xu)`);
  log(`${p.name} travelled ${here.zone} → ${dest} (${cost} coins)`);
}
