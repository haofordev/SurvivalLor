/**
 * Map fog and discovery (atlas 2026-12-18, shared/atlas.ts "MAP FOG" and "LOCATIONS"; agent N).
 *
 * - Explored cells: EXPLORE_CELL² tile cells, a bitset per player (Player.explored, saved). About once a second every
 *   open-world player marks the cells whose center lies within EXPLORE_RADIUS tiles. New cells go to the player and to
 *   their online town mates (S2C explore). welcome.explored = own ∪ every town member's (offline members included).
 * - Known locations: start-known (non-hidden) ∪ own (Player.known, saved) ∪ every town member's own. A player coming
 *   within location.r + DISCOVER_MARGIN of a location's center discovers it; it counts in Player.found unless it is
 *   start-known or the player already knew it themself (a town mate's discovery still counts when you get there).
 *   Scouts, quests and the Old map `reveal` a location: known, but not counted as found.
 * - Hidden lairs inside a known location: discovered within DISCOVER_MARGIN of their entrance (lair ids live in
 *   Player.known too).
 * - Joining a town: the next tick sends the union again (S2C explore with every cell, locationFound for each location
 *   the client has not had, S2C lair for each new lair, S2C npcs).
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import {
  type LayerId,
  LAYERS,
  layerAt,
  DISCOVER_MARGIN,
  EXPLORE_CELL,
  EXPLORE_RADIUS,
  WORLD_H,
  WORLD_W,
  decodeBits,
  encodeBits,
  getBit,
  parseRoom,
  setBit,
  siteRoom,
  type LairState,
  type MapLocation,
  type S2C,
} from '../../shared/index';
import type { Atlas, LairSite } from './atlasTypes';
import type { Game, Session } from './game';
import type { SpotState } from '../../shared/decor';
import { log, warn } from './log';
import type { Player, PlayerSave } from './players';

/** The lair system (L, lairs.ts) as far as N uses it. */
export interface LairsLike {
  viewsFor(p: Player): LairState[];
  view?(id: string, p: Player): LairState | null | undefined;
  isCleared?(id: string): boolean;
}

/** The atlas of the open world (W puts it on game.world.atlas); null while not generated (tests, old worlds). */
export function atlasOf(game: Game): Atlas | null {
  return (game.world as unknown as { atlas?: Atlas | null }).atlas ?? null;
}

/** Where p is in the open world: their own position, or the door step of the building they are in; null on dungeon floors. */
export function openPos(p: Player): { x: number; y: number } | null {
  if (!p.dungeon) return p;
  return parseRoom(p.dungeon.id) ? { x: p.dungeon.backX, y: p.dungeon.backY } : null;
}

/** The open-world place of something that may stand inside a site building (chest and note spots): its door step then. */
export function outdoorSpot(atlas: Atlas, o: { x: number; y: number; site?: string }): { x: number; y: number } {
  return (o.site && atlas.siteById.get(o.site)?.apron) || { x: o.x, y: o.y };
}

/** Room id (Player.dungeon.id) of a spot; undefined = outdoors. */
export const spotRoom = (o: { site?: string }): string | undefined => (o.site ? siteRoom(o.site) : undefined);

/** game.lairs (L) when present. */
export function lairsOf(game: Game): LairsLike | null {
  return (game as unknown as { lairs?: LairsLike | null }).lairs ?? null;
}

/** Bytes of an explored bitset for a w × h tile map. */
export function exploreBytes(w = WORLD_W, h = WORLD_H): number {
  return Math.ceil((Math.ceil(w / EXPLORE_CELL) * Math.ceil(h / EXPLORE_CELL)) / 8);
}

/** Saved bitset: "z:" + base64 of the deflated bits (a whole grid is mostly empty: 3 KB → a few hundred bytes). */
export function packBits(bits: Uint8Array): string {
  return `z:${deflateRawSync(bits).toString('base64')}`;
}

/** packBits or the older plain encodeBits; anything unreadable = nothing explored. */
export function unpackBits(s: string, bytes: number): Uint8Array {
  if (!s.startsWith('z:')) return decodeBits(s, bytes);
  const out = new Uint8Array(bytes);
  try {
    out.set(inflateRawSync(Buffer.from(s.slice(2), 'base64'), { maxOutputLength: 1 << 20 }).subarray(0, bytes));
  } catch {
    warn('An explored map could not be read: starting it over');
  }
  return out;
}

/** Cell indices (row-major, cellsW per row) whose center is within `radius` tiles of (x, y). */
export function cellsAround(x: number, y: number, cellsW: number, cellsH: number, radius = EXPLORE_RADIUS, cell = EXPLORE_CELL): number[] {
  const out: number[] = [];
  const c0 = Math.max(0, Math.floor((x - radius) / cell));
  const c1 = Math.min(cellsW - 1, Math.floor((x + radius) / cell));
  const r0 = Math.max(0, Math.floor((y - radius) / cell));
  const r1 = Math.min(cellsH - 1, Math.floor((y + radius) / cell));
  const r2 = radius * radius;
  for (let cy = r0; cy <= r1; cy++) {
    for (let cx = c0; cx <= c1; cx++) {
      const dx = (cx + 0.5) * cell - x;
      const dy = (cy + 0.5) * cell - y;
      if (dx * dx + dy * dy <= r2) out.push(cy * cellsW + cx);
    }
  }
  return out;
}

/** 8-way compass word (tile grid: −y is north) and the rounded distance. "phía Đông Bắc, khoảng 40 ô". */
export function directionText(fromX: number, fromY: number, toX: number, toY: number): string {
  const [from, to] = [layerAt(fromX, fromY), layerAt(toX, toY)];
  if (to && from !== to) return `ở tầng ${LAYERS[to].icon} ${LAYERS[to].name}`;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const d = Math.round(Math.hypot(dx, dy));
  if (d < 3) return 'ngay gần đây';
  const names = ['Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc', 'Bắc', 'Đông Bắc'];
  const i = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
  return `phía ${names[i]}, khoảng ${d} ô`;
}

// ---------------------------------------------------------------- Player fields (players.ts calls these)

type AtlasFields = Pick<Player, 'explored' | 'known' | 'found' | 'lore' | 'quests' | 'questsDone'>;

export function newAtlasFields(): AtlasFields {
  return { explored: new Uint8Array(exploreBytes()), known: new Set(), found: 0, lore: [], quests: new Map(), questsDone: new Set() };
}

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 64) : []);

export function atlasFromSave(p: Player, raw: Partial<PlayerSave>): void {
  p.explored = typeof raw.explored === 'string' ? unpackBits(raw.explored, exploreBytes()) : new Uint8Array(exploreBytes());
  p.known = new Set(strList(raw.known));
  p.found = typeof raw.found === 'number' && Number.isInteger(raw.found) && raw.found >= 0 ? raw.found : 0;
  p.lore = [...new Set(strList(raw.lore))];
  p.quests = new Map();
  if (raw.quests && typeof raw.quests === 'object') {
    for (const [id, v] of Object.entries(raw.quests)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) p.quests.set(id, { progress: Math.floor(v) });
  }
  p.questsDone = new Set(strList(raw.questsDone));
}

export function atlasToSave(p: Player): Pick<PlayerSave, 'explored' | 'known' | 'found' | 'lore' | 'quests' | 'questsDone'> {
  return {
    explored: packBits(p.explored),
    known: [...p.known],
    found: p.found,
    lore: p.lore,
    quests: Object.fromEntries([...p.quests].map(([id, q]) => [id, q.progress])),
    questsDone: [...p.questsDone],
  };
}

interface SessAtlas {
  /** Location ids this session's client has (welcome / locationFound). */
  locs: Set<string>;
  /** Lair ids this session's client has. */
  lairs: Set<string>;
  /** Town id when the welcome / last union was sent. */
  town: string | null;
}

const TICK_SEC = 1;

export class ExploreSystem {
  private acc = 0;
  private readonly sess = new WeakMap<Session, SessAtlas>();
  private startKnownOf: Atlas | null = null;
  private startKnownSet = new Set<string>();

  constructor(private readonly game: Game) {}

  get atlas(): Atlas | null {
    return atlasOf(this.game);
  }

  get cellsW(): number {
    return Math.ceil(this.game.world.w / EXPLORE_CELL);
  }

  get cellsH(): number {
    return Math.ceil(this.game.world.h / EXPLORE_CELL);
  }

  private startKnown(): Set<string> {
    const a = this.atlas;
    if (a !== this.startKnownOf) {
      this.startKnownOf = a;
      this.startKnownSet = new Set(a ? a.startKnown : []);
    }
    return this.startKnownSet;
  }

  /** The explored bitset of a player, grown to this world's size if needed. */
  bits(p: Player): Uint8Array {
    const need = exploreBytes(this.game.world.w, this.game.world.h);
    if (p.explored.length < need) {
      const b = new Uint8Array(need);
      b.set(p.explored);
      p.explored = b;
    }
    return p.explored;
  }

  /** Town mates of a player (offline ones too: their saved state counts), not the player. */
  mates(p: Player): Player[] {
    const t = this.game.towns.townOf(p.key);
    if (!t) return [];
    const out: Player[] = [];
    for (const k of t.members) {
      if (k === p.key) continue;
      const m = this.game.players.get(k);
      if (m) out.push(m);
    }
    return out;
  }

  /** Known to the player: start-known, own, or a town member's. Lair ids work too (hidden lairs). */
  knows(p: Player, id: string): boolean {
    if (this.startKnown().has(id) || p.known.has(id)) return true;
    for (const m of this.mates(p)) if (m.known.has(id)) return true;
    return false;
  }

  knowsLair(p: Player, lairId: string): boolean {
    const site = this.lairSite(lairId);
    if (!site || !this.knows(p, site.loc)) return false;
    return !site.hidden || this.knows(p, lairId);
  }

  /** Online players (in the world) who know the location. */
  knowersOnline(locId: string): Player[] {
    return this.game.allPlayers().filter((p) => this.knows(p, locId));
  }

  private lairSite(id: string): LairSite | undefined {
    return this.atlas?.lairs.find((l) => l.id === id);
  }

  /** Own ∪ town members' explored bits. */
  union(p: Player): Uint8Array {
    const out = new Uint8Array(this.bits(p));
    for (const m of this.mates(p)) {
      const b = m.explored;
      for (let i = 0; i < out.length && i < b.length; i++) out[i] |= b[i];
    }
    return out;
  }

  exploredFor(p: Player): string {
    return encodeBits(this.union(p));
  }

  knownLocations(p: Player): MapLocation[] {
    return this.atlas ? this.atlas.locations.filter((l) => this.knows(p, l.id)) : [];
  }

  private readonly statics = new WeakMap<Session, Set<LayerId | null>>();

  private state(s: Session): SessAtlas {
    let st = this.sess.get(s);
    if (!st) {
      st = { locs: new Set(), lairs: new Set(), town: this.game.towns.townIdOf(s.key) };
      this.sess.set(s, st);
    }
    return st;
  }

  /** Lairs of the lair system known to p, optionally only those of one location. */
  lairViews(p: Player, loc?: string): LairState[] {
    const all = lairsOf(this.game)?.viewsFor(p) ?? [];
    return loc ? all.filter((l) => l.loc === loc) : all;
  }

  /**
   * Atlas part of an open-world welcome (also resets what the session's client is known to have). Missing atlas:
   * only `regions`-less fields are skipped (the welcome stays valid).
   */
  welcomeFields(s: Session, p: Player): Partial<Extract<S2C, { t: 'welcome' }>> {
    const a = this.atlas;
    const st: SessAtlas = { locs: new Set(), lairs: new Set(), town: this.game.towns.townIdOf(p.key) };
    this.sess.set(s, st);
    if (!a) return {};
    // Only the receiver's layer (layers.ts); maps without layers: everything.
    const layers = this.game.layers;
    const here = (o: { x: number; y: number }) => layers.sees(p, o);
    const locations = this.knownLocations(p).filter(here);
    for (const l of locations) st.locs.add(l.id);
    const lairs = this.lairViews(p).filter(here);
    for (const l of lairs) st.lairs.add(l.id);
    const layer = layers.of(p);
    // What never changes comes once per connection and layer to clients that keep it (streaming.ts LeanStatics).
    let sent = this.statics.get(s);
    if (!sent) this.statics.set(s, (sent = new Set()));
    const known = s.lean && sent.has(layer);
    sent.add(layer);
    return {
      ...(known ? {} : { regions: a.regionStr, sites: a.sites.filter(here), ...(a.decor?.length ? { decor: a.decor.filter(here) } : {}) }),
      explored: this.exploredFor(p),
      locations,
      lairs,
      npcs: this.game.npcs.views(p),
      bridges: this.game.bridges.views().filter(here),
      ...(layer ? { layer, links: layers.knownLinks(p) } : {}),
      ...(a.spots?.length ? { spots: this.spotViews(p) } : {}),
    };
  }

  /** Shrines, trial grounds, altars and seals of the layer p is on (S2C spots / welcome.spots). */
  spotViews(p: Player): SpotState[] {
    return (this.atlas?.spots ?? [])
      .filter((o) => this.game.layers.sees(p, o))
      .map(({ id, kind, x, y, god, fallen }) => ({ id, kind, x, y, ...(god ? { god } : {}), ...(fallen ? { fallen } : {}), ...(this.game.gods.sealRestored(id) ? { restored: true } : {}) }));
  }

  /** Sends locationFound for `loc` to one session (its lairs and NPCs as that player sees them). */
  private sendFound(s: Session, p: Player, loc: MapLocation, by?: string, guide = false): void {
    // Another layer (a town mate found it, a scout told): the client gets it with that layer's map or welcome.
    if (!this.game.layers.sees(p, loc)) return;
    const st = this.state(s);
    st.locs.add(loc.id);
    const lairs = this.lairViews(p, loc.id);
    for (const l of lairs) st.lairs.add(l.id);
    const npcs = this.game.npcs.views(p).filter((n) => n.loc === loc.id);
    this.game.send(s, { t: 'locationFound', loc, ...(by ? { by } : {}), ...(guide ? { guide: true as const } : {}), ...(lairs.length ? { lairs } : {}), ...(npcs.length ? { npcs } : {}) });
    this.game.npcs.ai.sendFixtures(s, p, loc.id);
  }

  /** Online open-world sessions of the player and their town mates. */
  private circle(p: Player): { s: Session; p: Player }[] {
    const out: { s: Session; p: Player }[] = [];
    const keys = [p.key, ...this.mates(p).map((m) => m.key)];
    for (const k of keys) {
      const s = this.game.sessionOf(k);
      if (s && s.inWorld && s.player && !s.player.dungeon) out.push({ s, p: s.player }); // dungeon floors get it in the next welcome
    }
    return out;
  }

  /**
   * Makes a location known to p (scout, quest, Old map, admin): not counted as found. Notifies p and online town mates
   * who did not know it. Returns false when p already knew it (or it does not exist).
   * `guide`: they were told the way (arrow). Somebody inside a building or a dungeon hears of the place only; its lairs and NPCs come with
   * the next open-world welcome.
   */
  reveal(p: Player, locId: string, by?: string, guide = false): boolean {
    const loc = this.atlas?.locationById.get(locId);
    if (!loc || this.knows(p, locId)) return false;
    const before = this.circle(p).filter((c) => !this.knows(c.p, locId));
    p.known.add(locId);
    for (const c of before) this.sendFound(c.s, c.p, loc, c.p === p ? by : by ?? p.display, guide && c.p === p);
    const own = p.dungeon ? this.game.sessionOf(p.key) : undefined;
    if (own?.inWorld) this.game.send(own, { t: 'locationFound', loc, ...(by ? { by } : {}), ...(guide ? { guide: true as const } : {}) });
    log(`${p.name} learned of ${loc.name} (${locId})${by ? ` from ${by}` : ''}`);
    return true;
  }

  /** p walked up to `loc`. */
  private discover(p: Player, loc: MapLocation): void {
    if (this.startKnown().has(loc.id) || p.known.has(loc.id)) return;
    const circle = this.circle(p);
    const before = circle.filter((c) => c.p !== p && !this.knows(c.p, loc.id));
    p.known.add(loc.id);
    p.found++;
    this.game.gods.deed(p, 'discover');
    const self = circle.find((c) => c.p === p);
    if (self) this.sendFound(self.s, p, loc);
    for (const c of before) this.sendFound(c.s, c.p, loc, p.display);
    this.tellParty(p, loc.id, (q, s) => this.sendFound(s, q, loc, p.display));
    log(`${p.name} discovered ${loc.name} (${loc.id}), found ${p.found}`);
  }

  private discoverLair(p: Player, site: LairSite): void {
    const circle = this.circle(p);
    const before = circle.filter((c) => !this.knowsLair(c.p, site.id));
    p.known.add(site.id);
    const lairs = lairsOf(this.game);
    for (const c of before) {
      const v = lairs?.view?.(site.id, c.p) ?? lairs?.viewsFor(c.p).find((l) => l.id === site.id);
      if (!v || !this.game.layers.sees(c.p, v)) continue;
      this.state(c.s).lairs.add(site.id);
      this.game.send(c.s, { t: 'lair', lair: v });
    }
    this.tellParty(p, site.id, (q, s) => {
      const v = lairs?.viewsFor(q).find((l) => l.id === site.id);
      if (!v) return;
      this.state(s).lairs.add(site.id);
      this.game.send(s, { t: 'lair', lair: v });
    });
  }

  /**
   * What `p` found is known to their whole party for good; it counts as found for those together with them. `send` tells a member
   * outdoors who did not know it (the others get it with their next welcome).
   */
  private tellParty(p: Player, id: string, send: (q: Player, s: Session) => void): void {
    const near = this.game.party.together(p, undefined, p.x, p.y);
    for (const m of this.game.party.partyOf(p.key)?.members ?? []) {
      const q = this.game.players.get(m.key);
      if (!q || q === p || q.known.has(id)) continue;
      const knew = this.knows(q, id);
      q.known.add(id);
      if (near.includes(q) && this.atlas?.locationById.has(id)) q.found++;
      const s = this.game.sessionOf(m.key);
      if (!knew && s?.inWorld && s.player === q && !q.dungeon) send(q, s);
    }
  }

  /** Marks the cells around p; returns the newly explored ones (own bitset); `at` = around somebody else. */
  markCells(p: Player, at: { x: number; y: number } = p): number[] {
    const bits = this.bits(p);
    const out: number[] = [];
    for (const i of cellsAround(at.x, at.y, this.cellsW, this.cellsH)) if (setBit(bits, i)) out.push(i);
    return out;
  }

  /** Discovery checks around p (locations and hidden lairs). */
  checkDiscovery(p: Player): void {
    const a = this.atlas;
    if (!a) return;
    this.game.layers.discover(p);
    for (const loc of a.locations) {
      if (this.startKnown().has(loc.id) || p.known.has(loc.id)) continue;
      const r = loc.r + DISCOVER_MARGIN;
      const dx = p.x - loc.x;
      const dy = p.y - loc.y;
      if (dx * dx + dy * dy <= r * r) this.discover(p, loc);
    }
    for (const l of a.lairs) {
      if (!l.hidden || p.known.has(l.id)) continue;
      if (Math.hypot(p.x - (l.x + 0.5), p.y - (l.y + 0.5)) > DISCOVER_MARGIN) continue;
      if (!this.knows(p, l.loc)) continue;
      this.discoverLair(p, l);
    }
  }

  /** The union again to a session whose town changed (joined: new cells, locations, lairs, NPCs). */
  private resendUnion(s: Session, p: Player): void {
    const st = this.state(s);
    const u = this.union(p);
    const cells: number[] = [];
    const n = this.cellsW * this.cellsH;
    for (let i = 0; i < n; i++) if (getBit(u, i)) cells.push(i);
    if (cells.length) this.game.send(s, { t: 'explore', cells });
    const townName = this.game.towns.townOf(p.key)?.name;
    for (const loc of this.knownLocations(p)) if (!st.locs.has(loc.id)) this.sendFound(s, p, loc, townName);
    for (const l of this.lairViews(p)) {
      if (st.lairs.has(l.id) || !this.game.layers.sees(p, l)) continue;
      st.lairs.add(l.id);
      this.game.send(s, { t: 'lair', lair: l });
    }
    const links = this.game.layers.knownLinks(p);
    if (links.length) this.game.send(s, { t: 'links', links });
    this.game.send(s, { t: 'npcs', list: this.game.npcs.views(p) });
  }

  tick(dt: number): void {
    this.acc += dt;
    if (this.acc < TICK_SEC) return;
    this.acc = 0;
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || p.dungeon) continue;
      const st = this.state(s);
      const town = this.game.towns.townIdOf(p.key);
      if (town !== st.town) {
        st.town = town;
        if (town) this.resendUnion(s, p);
      }
      const cells = this.markCells(p);
      if (cells.length) for (const c of this.circle(p)) this.game.send(c.s, { t: 'explore', cells });
      // What party members together see is explored for this player too.
      for (const q of this.game.party.together(p, undefined, p.x, p.y)) {
        if (q === p) continue;
        const theirs = this.markCells(p, q);
        if (theirs.length) for (const c of this.circle(p)) this.game.send(c.s, { t: 'explore', cells: theirs });
      }
      this.checkDiscovery(p);
    }
  }

  /** Item Old map (C2S use): reveals a random undiscovered hidden location; consumed. */
  useOldMap(s: Session, p: Player, slotIndex: number): void {
    const a = this.atlas;
    const pool = a ? a.locations.filter((l) => l.hidden && !this.knows(p, l.id) && this.game.layers.sees(p, l)) : [];
    if (!pool.length) {
      this.game.toast(s, 'Bản đồ cũ không còn chỉ ra nơi nào bạn chưa biết', 'error');
      return;
    }
    const loc = pool[Math.floor(Math.random() * pool.length)]!;
    const slot = p.inv[slotIndex];
    if (!slot || slot.item !== 'old_map') return;
    slot.qty -= 1;
    if (slot.qty <= 0) p.inv[slotIndex] = null;
    this.reveal(p, loc.id, 'Bản đồ cũ', true);
    this.game.toast(s, `🗺️ Bản đồ cũ chỉ tới ${loc.name}, ${directionText(p.x, p.y, loc.x, loc.y)}`);
  }

  // ---------------------------------------------------------------- Admin

  /** The admin knows every location and lair, and the whole map is explored (AdminCommand revealMap). */
  revealAll(p: Player): void {
    const a = this.atlas;
    const bits = this.bits(p);
    const n = this.cellsW * this.cellsH;
    for (let i = 0; i < n; i++) setBit(bits, i);
    if (!a) return;
    for (const l of a.locations) p.known.add(l.id);
    for (const l of a.lairs) p.known.add(l.id);
    for (const l of a.links ?? []) p.known.add(l.id);
  }
}
