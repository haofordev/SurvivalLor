/**
 * Living NPCs on the client (shared/npcAi.ts, 2026-12-21): live positions from Snapshot.npcs, settlement fixtures and
 * settlement alerts.
 *
 * While an NPC is in a snapshot its NpcState (game.atlas.npcs) gets the live x / y / a, so everything that reads
 * atlas.npcs (talk range, shop, smith, minimap, placement checks) uses the real position; once it leaves the view it is
 * put back at its NpcState place. NpcView is what the renderer draws: interpolated ~100 ms behind like other players.
 */
import { FIXTURES, NPC_HELP_ITEMS, NPC_HELP_RANGE, NPC_ROLE_DEFS, FIXTURE_REPAIR_RANGE, countItem, weaponStats } from '../../../shared/index';
import type { FixtureState, Inventory, ItemId, Look, NpcAct, NpcLive, NpcRole, NpcState, PlayerState, SettlementAlert } from '../../../shared/index';
import { Interp, type PlayerView } from './entities';
import type { FxLayer } from './fx';

/** The profession and current action of a drawn NPC (PlayerView.npc). */
export interface NpcFigure {
  role: NpcRole;
  act: NpcAct | null;
}

export interface NpcView extends PlayerView {
  npc: NpcFigure;
  interp: Interp;
  live: NpcLive | null;
  /** Interpolated last frame's position (speed). */
  lx: number;
  ly: number;
  healAt: number;
  sparkAt: number;
}

/** Below this hp fraction E next to a conscious NPC treats the wound instead of talking. */
export const NPC_HURT = 0.5;

/** One work swing (ms): hammering, hoeing. Attacks repeat at the weapon's cooldown. */
const HAMMER_MS = 760;
const FARM_MS = 1250;
const CAST_MS = 900;

/** Sprite pixels: an elder's hair is always white / grey. */
const GREY_HAIR = 6;

function lookFor(n: NpcState): Look {
  const k = n.look | 0;
  return { body: k % 2 ? 'f' : 'm', skin: (k * 3) % 6, hair: n.role === 'elder' ? 4 : (k * 5 + 1) % 8, hairColor: n.role === 'elder' ? GREY_HAIR : (k * 3 + 2) % 8 };
}

function newView(n: NpcState): NpcView {
  const state: PlayerState = { id: n.id, name: n.name, x: n.x, y: n.y, a: n.a, hp: 1, maxHp: 1, dead: false, held: null, swing: 0, admin: false, level: 1, town: null, look: lookFor(n) };
  return {
    id: n.id, x: n.x, y: n.y, a: n.a, state, swingAt: -1e9, flashAt: -1e9, castAt: -1e9, castSkill: null, speed: 0, deadAt: -1e9,
    npc: { role: n.role, act: null }, interp: new Interp(), live: null, lx: n.x, ly: n.y, healAt: -1e9, sparkAt: -1e9,
  };
}

/** What the figure holds: the tool of the action, the drawn weapon, or the elder's cane. */
function heldOf(role: NpcRole, l: NpcLive | null): ItemId | null {
  if (l?.held) return l.held;
  if (l && (l.act === 'attack' || l.act === 'shoot')) return NPC_ROLE_DEFS[role].weapon.item;
  return role === 'elder' ? 'eq_staff_t1' : null;
}

export class LiveNpcs {
  readonly views = new Map<string, NpcView>();
  readonly fixtures = new Map<string, FixtureState>();
  /** performance.now() of the last hp loss / gain of a fixture. */
  readonly fixHitAt = new Map<string, number>();
  readonly alerts = new Map<string, SettlementAlert>();
  /** NpcState place of the NPCs whose state currently carries the live position. */
  private readonly places = new Map<string, { n: NpcState; x: number; y: number; a: number }>();

  constructor(private readonly fx: FxLayer | null) {}

  view(n: NpcState): NpcView {
    let v = this.views.get(n.id);
    if (!v) {
      v = newView(n);
      this.views.set(n.id, v);
    }
    return v;
  }

  live(id: string): NpcLive | null {
    return this.views.get(id)?.live ?? null;
  }

  down(id: string): boolean {
    return this.live(id)?.st === 'DEAD';
  }

  /** Snapshot.npcs (missing = nobody in view). */
  onSnap(list: readonly NpcLive[] | undefined, npcs: ReadonlyMap<string, NpcState>, now: number): void {
    const seen = new Set<string>();
    for (const l of list ?? []) {
      const n = npcs.get(l.id);
      if (!n) continue;
      seen.add(l.id);
      const v = this.view(n);
      const prev = v.live;
      if (!prev) {
        // Entering the view: start exactly there.
        v.interp = new Interp();
        v.lx = l.x;
        v.ly = l.y;
        v.speed = 0;
      }
      v.live = l;
      v.interp.push(now, l.x, l.y, l.a);
      const place = this.places.get(l.id);
      if (!place || place.n !== n) this.places.set(l.id, { n, x: n.x, y: n.y, a: n.a });
      n.x = l.x;
      n.y = l.y;
      n.a = l.a;
      const st = v.state;
      st.held = heldOf(n.role, l);
      st.hp = l.hp;
      st.maxHp = l.maxHp;
      const down = l.st === 'DEAD' || l.act === 'down';
      if (down && !st.dead) v.deadAt = prev ? now : -1e9; // already lying when first seen
      if (!down) v.deadAt = -1e9;
      st.dead = down;
      st.sleep = !down && l.act === 'sleep' ? true : undefined;
      v.npc.act = l.act ?? null;
      if (prev) {
        if (l.hp < prev.hp) {
          v.flashAt = now;
          if (!down) this.fx?.sparkle(l.x, l.y, 0.6, 5, '#ff5a4a', 1.8);
        } else if (l.hp > prev.hp + l.maxHp * 0.04 && now - v.healAt > 300) {
          v.healAt = now;
          this.fx?.rise(l.x, l.y, 12, '#7dff9a');
        }
      }
      this.animate(v, l, now);
    }
    for (const [id, v] of this.views) {
      if (seen.has(id) || !v.live) continue;
      v.live = null;
      v.npc.act = null;
      v.state.dead = false;
      v.state.sleep = undefined;
      v.state.held = heldOf(v.npc.role, null);
      const p = this.places.get(id);
      const n = npcs.get(id);
      if (p && n && p.n === n) {
        n.x = p.x;
        n.y = p.y;
        n.a = p.a;
      }
      this.places.delete(id);
      if (!n) this.views.delete(id);
    }
  }

  /** Restarts the swing / cast while the action goes on; a one-snapshot pulse still plays one whole animation. */
  private animate(v: NpcView, l: NpcLive, now: number): void {
    let every = 0;
    if (l.act === 'attack' || l.act === 'shoot') every = Math.max(NPC_ROLE_DEFS[v.npc.role].weapon.cooldown * 1000, weaponStats(v.state.held).animMs);
    else if (l.act === 'hammer') every = HAMMER_MS;
    else if (l.act === 'farm') every = FARM_MS;
    if (every && now - v.swingAt >= every - 40) {
      v.swingAt = now;
      v.sparkAt = l.act === 'hammer' ? now + HAMMER_MS * 0.55 : l.act === 'farm' ? now + FARM_MS * 0.4 : -1e9;
    }
    if (l.act === 'cast' && now - v.castAt >= CAST_MS) {
      v.castAt = now;
      v.castSkill = 'emergency_heal'; // green glow
      this.fx?.rise(l.x + Math.cos(l.a) * 0.6, l.y + Math.sin(l.a) * 0.6, 7, '#8affa8');
    }
  }

  /** Every frame: interpolate to render time rt; work sparks. */
  frame(rt: number, now: number, dt: number, npcs: ReadonlyMap<string, NpcState>): void {
    const f = 1 - Math.exp(-12 * dt);
    for (const [id, v] of this.views) {
      const n = npcs.get(id);
      if (!v.live) {
        if (n) {
          v.x = v.lx = n.x;
          v.y = v.ly = n.y;
          v.a = n.a;
        }
        v.speed = 0;
        continue;
      }
      v.interp.sample(rt, v);
      const d = Math.hypot(v.x - v.lx, v.y - v.ly);
      if (dt > 0) v.speed += ((d > 3 || v.state.dead ? 0 : d / dt) - v.speed) * f;
      if (v.speed < 0.05) v.speed = 0;
      v.lx = v.x;
      v.ly = v.y;
      if (v.sparkAt > 0 && now >= v.sparkAt) {
        v.sparkAt = -1e9;
        const x = v.x + Math.cos(v.a) * 0.55;
        const y = v.y + Math.sin(v.a) * 0.55;
        if (v.npc.act === 'hammer') this.fx?.sparkle(x, y, 0.4, 7, '#ffc84a', 2.4);
        else if (v.npc.act === 'farm') this.fx?.sparkle(x, y, 0.05, 4, '#8a5a32', 1.3);
      }
    }
  }

  // ---------------------------------------------------------------- fixtures

  /** S2C fixtures: the full list at the welcome / a discovery, then the changed ones. */
  onFixtures(list: readonly FixtureState[], now: number): void {
    for (const f of list) {
      const prev = this.fixtures.get(f.id);
      this.fixtures.set(f.id, f);
      if (!prev || !this.fx) continue;
      const x = f.x + 0.5;
      const y = f.y + 0.5;
      if (f.hp < prev.hp) {
        this.fixHitAt.set(f.id, now);
        this.fx.sparkle(x, y, 0.4, f.hp <= 0 ? 22 : 6, f.hp <= 0 ? '#c8a06a' : '#a8784a', f.hp <= 0 ? 3.4 : 2);
      } else if (f.hp > prev.hp) {
        this.fx.sparkle(x, y, 0.45, 8, '#ffd27a', 2.4);
        this.fx.rise(x, y, 6, '#7dff9a');
      }
    }
  }

  /** The damaged fixture to repair from (x, y), and how far its center is. */
  damagedFixture(x: number, y: number): { f: FixtureState; dist: number } | null {
    let best: { f: FixtureState; dist: number } | null = null;
    for (const f of this.fixtures.values()) {
      if (f.hp >= f.maxHp) continue;
      const dist = Math.hypot(f.x + 0.5 - x, f.y + 0.5 - y);
      if (dist <= FIXTURE_REPAIR_RANGE && (!best || dist < best.dist)) best = { f, dist };
    }
    return best;
  }

  /** The NPC that E treats: fallen, or badly hurt, within NPC_HELP_RANGE (fallen first, then the nearest). */
  patient(npcs: ReadonlyMap<string, NpcState>, x: number, y: number): { n: NpcState; dist: number; down: boolean } | null {
    let best: { n: NpcState; dist: number; down: boolean } | null = null;
    for (const v of this.views.values()) {
      const l = v.live;
      if (!l) continue;
      const down = l.st === 'DEAD';
      if (!down && l.hp >= l.maxHp * NPC_HURT) continue;
      const n = npcs.get(v.id);
      if (!n) continue;
      const dist = Math.hypot(l.x - x, l.y - y);
      if (dist > NPC_HELP_RANGE) continue;
      if (!best || (down && !best.down) || (down === best.down && dist < best.dist)) best = { n, dist, down };
    }
    return best;
  }

  onAlert(loc: string, a: SettlementAlert | null): void {
    if (a) this.alerts.set(loc, a);
    else this.alerts.delete(loc);
  }
}

/** The item C2S npcHelp would use from `inv` (the server takes the first of NPC_HELP_ITEMS), or null. */
export function helpItem(inv: Inventory): { item: ItemId; heal: number } | null {
  for (const h of NPC_HELP_ITEMS) if (countItem(inv, h.item) > 0) return h;
  return null;
}

/** Cost of one repair of `f` and whether `inv` covers it. */
export function repairCost(f: FixtureState, inv: Inventory): { item: ItemId; need: number; have: number }[] {
  return (Object.entries(FIXTURES[f.kind].repair) as [ItemId, number][]).map(([item, need]) => ({ item, need, have: countItem(inv, item) }));
}
