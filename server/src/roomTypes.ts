/**
 * Server contract of the room system (2026-12-23; rules in shared/interiors.ts). Written by the lead before the agents split:
 * - H owns rooms.ts (class RoomSystem, `game.rooms`), playerHouse.ts, persistence v7, raids and access.
 * - N owns the site buildings: mapgen (Atlas.sites), roomgen.ts (generateSiteRoom), NPCs in rooms, chests and notes in rooms.
 *
 * A player in a room has Player.dungeon = { id: roomId, floor: 0, backX, backY } (so every "not in the open world" check that
 * reads p.dungeon already holds) and zoneOf(p) = `${roomId}:0` = zoneOfRoom(roomId). p.x, p.y are room coordinates; backX, backY
 * the apron tile outside, kept right by RoomSystem. roomOf(p) tells rooms from dungeon floors.
 */
import type { FloorStyle, NpcRole, PropKind, RoomProp, SiteBuilding, WallStyle } from '../../shared/index';
import type { Tile } from './atlasTypes';
import type { DungeonFloorMap } from './dungeonmap';
import type { Player } from './players';
import type { Building } from './world';

export const zoneOfRoom = (roomId: string): string => `${roomId}:0`;

export interface PlanSeat {
  at: Tile;
  x: number;
  y: number;
  a: number;
}

/** What generateSiteRoom(site, seed) returns: deterministic, all coordinates are room tiles. */
export interface SiteRoomPlan {
  w: number;
  h: number;
  /** Terrain.RoomFloor / RoomWall / RoomVoid, row-major. */
  terrain: Uint8Array;
  floorStyle: FloorStyle;
  wallStyle: WallStyle;
  light: number;
  /** Tile inside the door (the door is in the wall south of it). */
  exit: Tile;
  props: RoomProp[];
  /** Free, reachable tiles where an NPC of that role works, and bed / rest tiles, in order of use. */
  work: { role: NpcRole; at: Tile; face: number; prop?: PropKind }[];
  rest: Tile[];
  /** Beds people sleep in, and chairs / benches: `at` = the free tile next to it (a chair: its own tile), x, y, a = the middle and the way a body on it looks (bed: from the head to the feet). */
  beds: PlanSeat[];
  seats: PlanSeat[];
  /** Free, reachable tiles for loot chests (city buildings) and notes. */
  chests: Tile[];
}

/** Map of a room: a DungeonFloorMap (so floor AI, projectiles and walking work) whose solidAt covers furniture and props. */
export interface RoomMap extends DungeonFloorMap {
  solidAt(tx: number, ty: number): boolean;
}

export interface RoomInfo {
  id: string;
  zone: string;
  kind: 'house' | 'site';
  map: RoomMap;
  /** The way out: the apron tile centre outdoors. */
  outside: { x: number; y: number };
  exit: Tile;
  site?: SiteBuilding;
  plan?: SiteRoomPlan;
  core?: Building;
  floor?: number;
}

export interface RoomSystemLike {
  /** The room (made on first use), or null when there is no such house, floor or building. */
  get(roomId: string): RoomInfo | null;
  /** The room the player is in; null outdoors and on dungeon floors. */
  roomOf(p: Player): RoomInfo | null;
  /** By zone (Monster.zone, sendNear): null when it is not a room. */
  byZone(zone: string | undefined): RoomInfo | null;
  /** Living online players in the room. */
  playersIn(roomId: string): Player[];
  /** Puts p into a room (exit tile, or `at`) and sends the welcome. Checks nothing. */
  put(p: Player, roomId: string, at?: { x: number; y: number }): void;
  /** Puts p back outside on the apron and sends the welcome. */
  takeOut(p: Player): void;
  /** Furniture of a room (Buildings with `room`), and those around a point; tile rectangle distance. */
  furniture(roomId: string): Building[];
  /**
   * Buildings within `range` of the player on the map they are on: outdoors world.buildingsNear, in a room its furniture.
   * Every "station / chest / bed / fire near me" check goes through this.
   */
  buildingsAround(p: Player, range: number): Building[];
  /** Open-world position of the player: their own, or the apron of the room they are in. */
  worldPos(p: Player): { x: number; y: number };
}
