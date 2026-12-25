/**
 * World layers on the server (shared/layers.ts has the rules; the grid holds every layer, see world.ts).
 *
 * - layerOfPlayer: the layer someone is on (inside a room, lair or dungeon: the layer of its door). null on maps without layers
 *   (h <= MAP_H: old worlds, most tests): then nothing here changes how the open world is sent.
 * - Every open-world message about a place goes only to the people of its layer (Game.broadcastWorld → placeOf). The welcome of a layer
 *   holds its rows, buildings, landmarks, places, NPCs, sites, decor and known links (Game.sendWelcome, explore.ts welcomeFields).
 * - Links (Atlas.links, pairs): C2S layerUse. Needs: alive, outdoors, LINK_RANGE, the level of the link, LINK_COMBAT_SEC without
 *   combat. Moving to another layer ends what ends when entering a room (rooms.ts leaveMap: trade, chest, smithing, sleep; fishing;
 *   dates and hunts end by distance), gives ARRIVE_GRACE_SEC of protection and sends a fresh welcome. Summoned units come along.
 * - moveTo is the one way to put somebody elsewhere in the open world (links, waystones, ferries, admin, quests, respawn).
 * - Known links live in Player.known by id (shared with the town like places). Learned: walking within EXPLORE_RADIUS (hidden ones
 *   DISCOVER_MARGIN), using the other end, attuning the waystone of the zone (its open links), or reveal() (scouts, quests, items).
 * - C2S mapLayer: the map of another layer, only what the player knows there.
 */
import {
  DISCOVER_MARGIN,
  EXPLORE_RADIUS,
  LAYERS,
  LINK_COMBAT_SEC,
  LINK_KINDS,
  LINK_RANGE,
  MAP_H,
  layerAt,
  zoneAt,
  type LayerId,
  type LayerLink,
  type S2C,
  type ZoneId,
} from '../../shared/index';
import { sinceCombat } from './classes';
import type { Game, Session } from './game';
import { log } from './log';
import { ensureValidPosition, findFreeSpot, moverOf, type Player } from './players';
import { protect } from './protection';
import { stopFishing } from './survival';

/** Nobody hurts someone who just came through a link while their screen loads. */
export const ARRIVE_GRACE_SEC = 3;
/** The server allows this much more than LINK_RANGE (movement still on the way). */
const RANGE_SLACK = 0.5;
/** mapLayer answers per session: one every this many ms. */
const MAP_LAYER_MS = 400;

type Pos = { x: number; y: number };

/** Where in the open world a message happens; null = everywhere. */
function placeOf(msg: S2C): Pos | null {
  switch (msg.t) {
    case 'building':
    case 'bridge':
      return msg.b;
    case 'landmark':
      return msg.lm;
    case 'terrainPatch':
      return msg.tiles[0] ? { x: msg.tiles[0][0], y: msg.tiles[0][1] } : null;
    default:
      return null;
  }
}

export class LayerSystem {
  private readonly byId = new Map<string, LayerLink>();
  private readonly lastMap = new WeakMap<Session, number>();

  constructor(private readonly game: Game) {
    for (const l of game.world.atlas?.links ?? []) this.byId.set(l.id, l);
  }

  /** The world has layers below the surface rows. */
  get on(): boolean {
    return this.game.world.h > MAP_H;
  }

  /** Layer of an open-world position; null without layers. */
  at(x: number, y: number): LayerId | null {
    return this.on ? layerAt(x, y) : null;
  }

  /** Layer the player is on; in a room, lair or dungeon the one its door stands on. */
  of(p: Player): LayerId | null {
    return p.dungeon ? this.at(p.dungeon.backX, p.dungeon.backY) : this.at(p.x, p.y);
  }

  /** Something at (x, y) of the open world is on the layer of p. */
  sees(p: Player, o: Pos): boolean {
    return !this.on || layerAt(o.x, o.y) === this.of(p);
  }

  /** Should a broadcast of the open world reach p? */
  reaches(p: Player, msg: S2C): boolean {
    if (!this.on) return true;
    const at = placeOf(msg);
    return !at || this.sees(p, at);
  }

  // ---------------------------------------------------------------- Links

  link(id: string): LayerLink | undefined {
    return this.byId.get(id);
  }

  /** Links with an end in this zone. */
  linksOfZone(zone: ZoneId): LayerLink[] {
    const { w, h } = this.game.world;
    return [...this.byId.values()].filter((l) => zoneAt(l.x + 0.5, l.y + 0.5, w, h) === zone);
  }

  knownLinks(p: Player, layer: LayerId | null = this.of(p)): LayerLink[] {
    return [...this.byId.values()].filter((l) => this.at(l.x, l.y) === layer && this.game.explore.knows(p, l.id));
  }

  /** p learns of links (town mates get them through explore.knows). Tells everyone concerned; returns how many were new to p. */
  reveal(p: Player, ids: Iterable<string>): number {
    const fresh = [...ids].filter((id) => this.byId.has(id) && !p.known.has(id));
    if (!fresh.length) return 0;
    for (const id of fresh) p.known.add(id);
    for (const q of [p, ...this.game.explore.mates(p)]) {
      const s = this.game.sessionOf(q.key);
      if (!s?.inWorld || q.dungeon) continue;
      const here = fresh.map((id) => this.byId.get(id)!).filter((l) => this.sees(q, l));
      if (here.length) this.game.send(s, { t: 'links', links: here });
    }
    return fresh.length;
  }

  /** Links in sight of p (explore.ts, once a second). */
  discover(p: Player): void {
    const seen: string[] = [];
    for (const l of this.byId.values()) {
      if (p.known.has(l.id) || Math.hypot(l.x + 0.5 - p.x, l.y + 0.5 - p.y) > (l.hidden ? DISCOVER_MARGIN : EXPLORE_RADIUS)) continue;
      seen.push(l.id);
      const s = this.game.sessionOf(p.key);
      if (s && l.hidden) this.game.toast(s, `${LINK_KINDS[l.kind].icon} Phát hiện lối đi bí mật: ${LINK_KINDS[l.kind].name} tới ${l.to}`);
    }
    this.reveal(p, seen);
  }

  handleUse(s: Session, p: Player, m: Record<string, unknown>): void {
    const game = this.game;
    const err = (text: string) => game.toast(s, text, 'error');
    if (p.dead || p.dungeon || typeof m.id !== 'string') return;
    const l = this.byId.get(m.id);
    const other = l && this.byId.get(l.other);
    if (!l || !other) return;
    const def = LINK_KINDS[l.kind];
    if (Math.hypot(l.x + 0.5 - p.x, l.y + 0.5 - p.y) > LINK_RANGE + RANGE_SLACK) return err(`Hãy lại gần ${def.name.toLowerCase()} hơn`);
    if (p.level < l.level && !s.isAdmin) return err(`${def.icon} Cần cấp ${l.level} để ${def.verb} tới ${l.to}`);
    const wait = LINK_COMBAT_SEC - sinceCombat(game, p);
    if (wait > 0) return err(`⚔ Vừa đánh nhau: chờ ${Math.ceil(wait)} giây nữa`);
    this.reveal(p, [l.id, other.id]);
    this.moveTo(p, other.ax + 0.5, other.ay + 0.5);
    if (l.kind === 'dive') game.gods.deed(p, 'dive');
    const to = this.at(p.x, p.y);
    if (to) game.toast(s, `${def.icon} ${l.to} · ${LAYERS[to].icon} ${LAYERS[to].name}`);
    log(`${p.name} took ${l.id} (${l.kind}) to ${l.to}`);
  }

  // ---------------------------------------------------------------- Moving

  /**
   * Puts an outdoor player at the free tile nearest to (x, y). Another layer = a fresh welcome (and everything of the old place ends);
   * the same layer = S2C correct. Returns whether the layer changed.
   */
  moveTo(p: Player, x: number, y: number): boolean {
    const game = this.game;
    const s = game.sessionOf(p.key);
    const changed = this.at(x, y) !== this.at(p.x, p.y);
    if (p.surv.fishing) stopFishing(game, p);
    if (changed) {
      game.rooms.leaveMap(p);
      for (const m of game.monsters.values()) {
        if (m.huntKey !== p.key) continue;
        m.huntKey = undefined;
        m.stalker = false;
      }
    }
    p.x = x;
    p.y = y;
    ensureValidPosition(game.world, p, moverOf(p));
    p.lastPosAt = performance.now();
    if (changed && !p.guard && !p.dead) protect(game, p, 'grace', ARRIVE_GRACE_SEC);
    if (s?.inWorld) {
      if (changed) game.sendWelcome(s, p);
      else game.send(s, { t: 'correct', x: p.x, y: p.y });
    }
    return changed;
  }

  /** A free spot near (x, y) on the same layer, or null. */
  spotNear(x: number, y: number, maxR: number): Pos | null {
    const spot = findFreeSpot(this.game.world, x, y, maxR);
    return spot && this.at(spot.x, spot.y) === this.at(x, y) ? spot : null;
  }

  /** A link within `range`: air for divers (breath.ts). */
  airNear(x: number, y: number, range: number): boolean {
    for (const l of this.byId.values()) if (Math.hypot(l.x + 0.5 - x, l.y + 0.5 - y) <= range) return true;
    return false;
  }

  // ---------------------------------------------------------------- Maps of other layers

  handleMapLayer(s: Session, p: Player, m: Record<string, unknown>): void {
    if (!this.on || typeof m.layer !== 'string' || !Object.hasOwn(LAYERS, m.layer)) return;
    const now = Date.now();
    if (now - (this.lastMap.get(s) ?? 0) < MAP_LAYER_MS) return;
    this.lastMap.set(s, now);
    const layer = m.layer as LayerId;
    const game = this.game;
    const here = (o: Pos) => layerAt(o.x, o.y) === layer;
    this.game.send(s, {
      t: 'mapLayer',
      layer,
      terrain: s.lean || m.have === true ? '' : game.world.layerTerrain(layer),
      ...(s.lean ? { ground: game.nodeStream.groundExplored(s, layer, game.explore.union(p)) } : {}),
      explored: game.explore.exploredFor(p),
      locations: game.explore.knownLocations(p).filter(here),
      lairs: game.explore.lairViews(p).filter(here),
      links: this.knownLinks(p, layer),
      sites: (game.world.atlas?.sites ?? []).filter(here),
      npcs: game.npcs.known(p).filter(here),
    });
  }
}
