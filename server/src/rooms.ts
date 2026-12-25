/**
 * Rooms: the inside of houses and site buildings (rules in shared/interiors.ts, contract in roomTypes.ts).
 *
 * - A room is made on first use and kept: a map (RoomMapImpl: floor, walls, solid furniture or props) that is registered with
 *   the dungeon system as a floor zone, so monsters, summoned units, projectiles, skills and snapshots work in it unchanged.
 * - A player in a room has Player.dungeon = { id: roomId, floor: 0, back… } with back… on the apron outside. Code that must tell
 *   rooms from dungeon floors asks roomOf(p) or onDungeonFloor(game, p).
 * - Every "is it near me" check goes through buildingsAround / inRangeOf (furniture covers several tiles, a house 5 × 4).
 * - C2S enter, leave, stairs. House levels, repairs, access and raiders inside: playerHouse.ts.
 */
import {
  DOOR_RANGE,
  HOUSE_EXIT,
  HOUSE_FLOOR_NAMES,
  HOUSE_FOOT,
  HOUSE_LEVELS,
  HOUSE_ROOM_H,
  HOUSE_ROOM_W,
  ITEMS,
  Terrain,
  countItem,
  furnitureBlocks,
  furnitureDist,
  furnitureTiles,
  houseApron,
  houseFloors,
  houseLayout,
  houseRoom,
  houseStairs,
  layerAt,
  parseRoom,
  siteRoom,
  type HouseRight,
  type InteriorView,
  type SiteBuilding,
  type WallStyle,
} from '../../shared/index';
import { sharedWith } from './buildings';
import { usableBy } from './share';
import { closeChestFor } from './chests';
import { DungeonFloorMap } from './dungeonmap';
import type { Game, Session } from './game';
import { log, logError } from './log';
import { houseChanged } from './playerHouse';
import { ensureValidPosition, moverOf, type Player } from './players';
import { generateSiteRoom } from './roomgen';
import { zoneOfRoom, type RoomInfo, type RoomMap, type RoomSystemLike, type SiteRoomPlan } from './roomTypes';
import { cancelJob } from './smithing';
import { wake } from './survival';
import { isInt } from './util';
import type { Building, World } from './world';

type Msg = Record<string, unknown>;

/** Collision map of a room. Solid tiles come from `solids` and are rebuilt when `rev` changes. */
class RoomMapImpl extends DungeonFloorMap implements RoomMap {
  private solid: Uint8Array | null = null;
  private seen = -1;

  constructor(w: number, h: number, terrain: Uint8Array, private readonly rev: () => number, private readonly solids: () => Iterable<{ x: number; y: number }>) {
    super(w, h, terrain);
  }

  solidAt(tx: number, ty: number): boolean {
    const rev = this.rev();
    if (!this.solid || this.seen !== rev) {
      this.solid = new Uint8Array(this.w * this.h);
      this.seen = rev;
      for (const t of this.solids()) if (this.inBounds(t.x, t.y)) this.solid[t.y * this.w + t.x] = 1;
    }
    return this.solid[ty * this.w + tx] === 1;
  }

  override isFloor(tx: number, ty: number): boolean {
    return this.inBounds(tx, ty) && this.terrain[ty * this.w + tx] === Terrain.RoomFloor && !this.solidAt(tx, ty);
  }
}


/** Outside look of the inside walls by house level. */
function houseWalls(level: number): WallStyle {
  return level <= 3 ? 'timber' : level <= 5 ? 'brick' : level <= 7 ? 'plaster' : 'stone';
}

/** Distance from (x, y) to a building on its own map: furniture and houses by their nearest tile, others by their centre. */
export function buildingDist(b: Building, x: number, y: number): number {
  if (b.room) return furnitureDist(b, x, y);
  if (b.type !== 'core') return Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y);
  const dx = Math.max(b.x + HOUSE_FOOT.dx0 + 0.5 - x, 0, x - (b.x + HOUSE_FOOT.dx1 + 0.5));
  const dy = Math.max(b.y + HOUSE_FOOT.dy0 + 0.5 - y, 0, y - (b.y + HOUSE_FOOT.dy1 + 0.5));
  return Math.hypot(dx, dy);
}

/** On a dungeon or lair floor (not in a room). */
export function onDungeonFloor(game: Game, p: Player): boolean {
  return !!p.dungeon && !game.rooms.roomOf(p);
}

/** `b` stands on the map p is on, within `range`. */
export function inRangeOf(p: Player, b: Building, range: number): boolean {
  return sameMap(p, b) && buildingDist(b, p.x, p.y) <= range;
}

/** Same map: both outdoors, or both in the same room. */
export function sameMap(p: Player, b: Building): boolean {
  return (p.dungeon?.id ?? undefined) === b.room;
}

export class RoomSystem implements RoomSystemLike {
  private readonly rooms = new Map<string, RoomInfo>();
  private readonly zones = new Map<string, RoomInfo>();
  private readonly siteById = new Map<string, SiteBuilding>();

  constructor(private readonly game: Game) {
    for (const s of game.world.atlas.sites ?? []) this.siteById.set(s.id, s);
  }

  // ---------------------------------------------------------------- Lookups

  site(id: string): SiteBuilding | undefined {
    return this.siteById.get(id);
  }

  get(roomId: string): RoomInfo | null {
    const have = this.rooms.get(roomId);
    if (have) return have;
    const id = parseRoom(roomId);
    if (!id) return null;
    const info = id.kind === 'house' ? this.makeHouse(roomId, id.core, id.floor) : this.makeSite(roomId, id.building);
    if (info) {
      this.rooms.set(roomId, info);
      this.zones.set(info.zone, info);
      this.game.dungeons.addRoom(info);
    }
    return info;
  }

  private makeHouse(roomId: string, coreId: string, floor: number): RoomInfo | null {
    const world: World = this.game.world;
    const core = world.buildings.get(coreId);
    if (!core || core.type !== 'core' || !houseFloors(core.lvl).includes(floor)) return null;
    const out = houseApron(core);
    const map = new RoomMapImpl(HOUSE_ROOM_W, HOUSE_ROOM_H, houseLayout(core.lvl, floor), () => world.roomRev, function* () {
      for (const b of world.inRoom(roomId)) if (furnitureBlocks(b.type)) yield* furnitureTiles(b);
    });
    const exit = floor === 0 ? { ...HOUSE_EXIT } : houseStairs(core.lvl, floor).map((s) => ({ x: s.x, y: s.y }))[0];
    return { id: roomId, zone: zoneOfRoom(roomId), kind: 'house', map, outside: { x: out.x + 0.5, y: out.y + 0.5 }, exit, core, floor };
  }

  private makeSite(roomId: string, buildingId: string): RoomInfo | null {
    const site = this.siteById.get(buildingId);
    if (!site) return null;
    let plan: SiteRoomPlan;
    try {
      plan = generateSiteRoom(site, this.game.world.seed);
    } catch (err) {
      logError(`Room of ${site.id} could not be made:`, err);
      return null;
    }
    const map = new RoomMapImpl(plan.w, plan.h, plan.terrain, () => 0, function* () {
      for (const pr of plan.props) if (pr.solid) for (let y = pr.y; y < pr.y + pr.h; y++) for (let x = pr.x; x < pr.x + pr.w; x++) yield { x, y };
    });
    return { id: roomId, zone: zoneOfRoom(roomId), kind: 'site', map, outside: { x: site.apron.x + 0.5, y: site.apron.y + 0.5 }, exit: { ...plan.exit }, site, plan };
  }

  /** A room that is no building (a trial of the gods, godTrials.ts): made for one occasion, dropped with forget(). */
  register(id: string, outside: { x: number; y: number }, plan: SiteRoomPlan, site: { name: string; x: number; y: number }): RoomInfo {
    const map = new RoomMapImpl(plan.w, plan.h, plan.terrain, () => 0, function* () {
      for (const pr of plan.props) if (pr.solid) for (let y = pr.y; y < pr.y + pr.h; y++) for (let x = pr.x; x < pr.x + pr.w; x++) yield { x, y };
    });
    const b = { id, loc: '', purpose: 'training', name: site.name, x: Math.floor(site.x), y: Math.floor(site.y), w: 1, h: 1, side: 'S', door: { x: 0, y: 0 }, apron: { x: 0, y: 0 }, look: 0, style: 'divine' } as unknown as SiteBuilding;
    const info: RoomInfo = { id, zone: zoneOfRoom(id), kind: 'site', map, outside, exit: { ...plan.exit }, site: b, plan };
    this.rooms.set(id, info);
    this.zones.set(info.zone, info);
    this.game.dungeons.addRoom(info);
    return info;
  }

  forget(id: string): void {
    this.rooms.delete(id);
    this.zones.delete(zoneOfRoom(id));
    this.game.dungeons.dropRoom(zoneOfRoom(id));
  }

  roomOf(p: Player): RoomInfo | null {
    return p.dungeon ? this.get(p.dungeon.id) : null;
  }

  byZone(zone: string | undefined): RoomInfo | null {
    return zone === undefined ? null : (this.zones.get(zone) ?? null);
  }

  playersIn(roomId: string): Player[] {
    return this.game.allPlayers().filter((p) => p.dungeon?.id === roomId && !p.dead);
  }

  /** Every room of a house that exists already. */
  houseRooms(core: Building): RoomInfo[] {
    return houseFloors(8).map((f) => this.rooms.get(houseRoom(core.id, f))).filter((r): r is RoomInfo => !!r);
  }

  /** Online players on any floor of a house (`dead` ones too when asked). */
  peopleIn(core: Building, dead = false): Player[] {
    return this.game.allPlayers().filter((p) => {
      if (!p.dungeon || (p.dead && !dead)) return false;
      const r = parseRoom(p.dungeon.id);
      return r?.kind === 'house' && r.core === core.id;
    });
  }

  furniture(roomId: string): Building[] {
    return [...this.game.world.inRoom(roomId)];
  }

  buildingsAround(p: Player, range: number): Building[] {
    if (p.dungeon) return this.furniture(p.dungeon.id).filter((b) => furnitureDist(b, p.x, p.y) <= range);
    return [...this.game.world.buildingsNear(p.x, p.y, range + 1)].filter((b) => buildingDist(b, p.x, p.y) <= range);
  }

  worldPos(p: Player): { x: number; y: number } {
    return p.dungeon ? { x: p.dungeon.backX, y: p.dungeon.backY } : { x: p.x, y: p.y };
  }

  // ---------------------------------------------------------------- Welcome

  view(info: RoomInfo, p: Player): InteriorView {
    const { core, site, plan } = info;
    if (core) {
      const floor = info.floor ?? 0;
      const rights: HouseRight[] = ['visit', 'use', 'build'];
      const name = this.game.players.get(core.ownerKey)?.display ?? core.owner;
      return {
        room: info.id,
        kind: 'house',
        name: `${HOUSE_LEVELS[core.lvl].name} của ${name}${houseFloors(core.lvl).length > 1 ? ` · ${HOUSE_FLOOR_NAMES[floor]}` : ''}`,
        floorStyle: floor === 2 ? 'stone' : 'wood',
        wallStyle: floor === 2 ? 'stone' : houseWalls(core.lvl),
        exit: info.exit,
        props: [],
        light: floor === 2 ? 0.45 : 0.7,
        core: core.id,
        owner: core.owner,
        level: core.lvl,
        floor,
        stairs: houseStairs(core.lvl, floor),
        can: rights.filter((r) => p.isAdmin || sharedWith(this.game, core, p.key, r)),
        ...(core.fund && usableBy(this.game, core, p) ? { fund: core.fund } : {}),
      };
    }
    return {
      room: info.id,
      kind: 'site',
      name: site!.name,
      floorStyle: plan!.floorStyle,
      wallStyle: plan!.wallStyle,
      exit: info.exit,
      props: plan!.props,
      light: plan!.light,
      site: site!.id,
      purpose: site!.purpose,
      style: site!.style,
      layer: layerAt(site!.x, site!.y) ?? undefined,
    };
  }

  /** S2C interior to everyone in a house (level or access changed). */
  pushViews(core: Building, terrain: boolean): void {
    for (const p of this.peopleIn(core, true)) {
      const s = this.game.sessionOf(p.key);
      const info = this.roomOf(p);
      if (s && info) this.game.send(s, { t: 'interior', v: this.view(info, p), ...(terrain ? { terrain: info.map.terrainString } : {}) });
    }
  }

  // ---------------------------------------------------------------- Moving between maps

  /** Everything that ends when a player changes maps (layers.ts too). */
  leaveMap(p: Player): void {
    const game = this.game;
    game.trades.cancelForMove(p.key);
    const s = game.sessionOf(p.key);
    if (s) closeChestFor(game, s);
    cancelJob(game, p);
    if (p.surv.sleeping) wake(game, p);
  }

  put(p: Player, roomId: string, at?: { x: number; y: number }): void {
    const info = this.get(roomId);
    if (!info) return;
    this.leaveMap(p);
    if (!p.dungeon) p.dungeon = { id: roomId, floor: 0, backX: info.outside.x, backY: info.outside.y };
    p.dungeon.id = roomId;
    p.dungeon.floor = 0;
    p.dungeon.backX = info.outside.x;
    p.dungeon.backY = info.outside.y;
    p.x = at?.x ?? info.exit.x + 0.5;
    p.y = at?.y ?? info.exit.y + 0.5;
    ensureValidPosition(info.map, p);
    const s = this.game.sessionOf(p.key);
    if (s?.inWorld) this.game.sendWelcome(s, p);
    if (info.core) houseChanged(this.game, info.core);
  }

  takeOut(p: Player): void {
    const info = this.roomOf(p);
    if (!info) return;
    this.leaveMap(p);
    this.setOutside(p);
    const s = this.game.sessionOf(p.key);
    if (s?.inWorld) this.game.sendWelcome(s, p);
    if (info.core) houseChanged(this.game, info.core);
  }

  /** Back on the apron without a welcome (log out, world closing, death). */
  setOutside(p: Player): void {
    if (!p.dungeon) return;
    p.x = p.dungeon.backX;
    p.y = p.dungeon.backY;
    p.dungeon = undefined;
    ensureValidPosition(this.game.world, p, moverOf(p));
  }

  /** A house was upgraded: its rooms take the new layout in place (nothing moves, layouts only grow). */
  relayout(core: Building): void {
    for (const r of this.houseRooms(core)) (r.map as RoomMapImpl).setTerrain(houseLayout(core.lvl, r.floor ?? 0));
    this.game.world.roomRev++;
  }

  /** A house is gone: everybody out, its rooms forgotten. */
  closeHouse(core: Building): void {
    for (const p of this.peopleIn(core, true)) this.takeOut(p);
    for (const r of this.houseRooms(core)) {
      this.rooms.delete(r.id);
      this.zones.delete(r.zone);
      this.game.dungeons.dropRoom(r.zone);
    }
  }

  /** The world closes: the players were put outside already (dungeons.closeAll). */
  clear(): void {
    this.rooms.clear();
    this.zones.clear();
  }

  // ---------------------------------------------------------------- C2S

  handleEnter(s: Session, p: Player, m: Msg): void {
    const err = (text: string) => this.game.toast(s, text, 'error');
    if (p.dead || typeof m.id !== 'string') return;
    if (p.dungeon) return err('Bạn đang ở trong rồi');
    const core = this.game.world.buildings.get(m.id);
    const site = this.siteById.get(m.id);
    if (!site && core?.type !== 'core') return err('Không vào được chỗ này');
    const apron = site ? site.apron : houseApron(core!);
    if (Math.hypot(p.x - (apron.x + 0.5), p.y - (apron.y + 0.5)) > DOOR_RANGE) return err('Hãy lại gần cửa hơn');
    if (site?.locked && !s.isAdmin && countItem(p.inv, site.locked) <= 0) return err(`Cửa khóa: cần ${ITEMS[site.locked].icon} ${ITEMS[site.locked].name}`);
    if (!site && !s.isAdmin && !sharedWith(this.game, core!, p.key, 'visit')) return err('Chủ nhà chưa cho bạn vào');
    const roomId = site ? siteRoom(site.id) : houseRoom(core!.id, 0);
    if (!this.get(roomId)) return err('Cửa kẹt cứng, không mở được');
    this.put(p, roomId);
    log(`${p.name} entered ${site ? site.name : `the house of ${core!.owner}`}`);
    this.game.story.check(p);
  }

  handleLeave(s: Session, p: Player): void {
    const info = this.roomOf(p);
    if (!info || p.dead) return;
    if (info.floor) return this.game.toast(s, 'Cửa ra ở tầng trệt', 'error');
    if (Math.hypot(p.x - (info.exit.x + 0.5), p.y - (info.exit.y + 0.5)) > DOOR_RANGE) return this.game.toast(s, 'Hãy lại gần cửa hơn', 'error');
    this.takeOut(p);
  }

  handleStairs(s: Session, p: Player, m: Msg): void {
    const info = this.roomOf(p);
    if (!info?.core || p.dead || !isInt(m.to)) return;
    const near = houseStairs(info.core.lvl, info.floor ?? 0).find((st) => st.to === m.to && Math.hypot(p.x - (st.x + 0.5), p.y - (st.y + 0.5)) <= DOOR_RANGE);
    if (!near) return this.game.toast(s, 'Hãy lại gần cầu thang hơn', 'error');
    this.put(p, houseRoom(info.core.id, near.to), { x: near.x + 0.5, y: near.y + 0.5 });
  }
}
