/**
 * HUD alerts (build mode 2026-12-18, shared/build.ts ALERTS): conditions shown as icons on the HUD instead of the
 * old warning toasts / banners ("⚠ VÙNG Ổ QUÁI", "🧟 Xác sống đánh hơi thấy bạn", fog, "🚨 Hàng rào đã bị phá"…).
 * SelfState.alerts = alertsFor(game, p), assembled with every snapshot.
 */
import { RAID_MARK_SEC, type AlertId } from '../../shared/index';
import { isBossKind, monstersOfPlayer } from './combat';
import type { Game } from './game';
import { raidTarget } from './monsters';
import type { Player } from './players';

/** wall_down shows this long after a building of the player was destroyed. */
export const WALL_DOWN_ALERT_SEC = 10;
/** no_station shows this long after a craft refused for want of a station. */
export const NO_STATION_ALERT_SEC = 3;
/** boss: a boss this close that is fighting (hurt, or chasing / attacking someone). */
export const BOSS_ALERT_RANGE = 20;

interface AlertTimes {
  /** Account key → simTime of the last raider hit on one of their buildings. */
  raidHit: Map<string, number>;
  /** Account key → simTime a building of theirs was destroyed. */
  wallDown: Map<string, number>;
  /** Account key → simTime of the last craft refused for want of a station. */
  noStation: Map<string, number>;
}
const perGame = new WeakMap<Game, AlertTimes>();
function times(game: Game): AlertTimes {
  let t = perGame.get(game);
  if (!t) {
    t = { raidHit: new Map(), wallDown: new Map(), noStation: new Map() };
    perGame.set(game, t);
  }
  return t;
}

/** A raider hit a building of `ownerKey` (raid alert for RAID_MARK_SEC). */
export function noteRaidHit(game: Game, ownerKey: string): void {
  times(game).raidHit.set(ownerKey, game.world.simTime);
}
/** A building of `ownerKey` was destroyed (wall_down alert for WALL_DOWN_ALERT_SEC). */
export function noteWallDown(game: Game, ownerKey: string): void {
  times(game).wallDown.set(ownerKey, game.world.simTime);
}
/** A craft of `p` was refused: no station in range (no_station alert for NO_STATION_ALERT_SEC). */
export function noteNoStation(game: Game, p: Player): void {
  times(game).noStation.set(p.key, game.world.simTime);
}

function recent(map: Map<string, number>, key: string, now: number, sec: number): boolean {
  const at = map.get(key);
  return at !== undefined && now - at >= 0 && now - at <= sec;
}

const raided = new WeakMap<Game, { at: number; n: number; ids: Set<string | undefined> }>();
/** Houses a monster is after right now (one pass per moment, for everybody). */
function raidedCores(game: Game, now: number): Set<string | undefined> {
  let r = raided.get(game);
  if (!r || r.at !== now || r.n !== game.monsters.size) raided.set(game, (r = { at: now, n: game.monsters.size, ids: new Set([...game.monsters.values()].map((m) => raidTarget(m, now))) }));
  return r.ids;
}

/** Current HUD alerts of `p` (SelfState.alerts), in ALERTS order. */
export function alertsFor(game: Game, p: Player): AlertId[] {
  const out: AlertId[] = [];
  if (p.dead) return out;
  const now = game.world.simTime;
  const t = times(game);
  if (!p.dungeon && p.danger) out.push('hunted');
  if (!p.dungeon && p.stalkOut) out.push('stalked');
  let raid = recent(t.raidHit, p.key, now, RAID_MARK_SEC);
  if (!raid) {
    const core = game.world.coreOf(p.key);
    if (core) {
      raid = raidedCores(game, now).has(core.id);
    }
  }
  if (raid) out.push('raid');
  if (recent(t.wallDown, p.key, now, WALL_DOWN_ALERT_SEC)) out.push('wall_down');
  for (const m of monstersOfPlayer(game, p).within(p.x, p.y, BOSS_ALERT_RANGE)) {
    if (!isBossKind(m.kind) || m.hp <= 0) continue;
    if (m.hp < m.maxHp || m.ai === 'chase' || m.ai === 'attack' || m.ai === 'skill' || m.windUntil !== undefined) {
      out.push('boss');
      break;
    }
  }
  if (recent(t.noStation, p.key, now, NO_STATION_ALERT_SEC)) out.push('no_station');
  return out;
}
