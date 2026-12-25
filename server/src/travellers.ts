/**
 * Guests: people of one settlement who stay for some days in the inn of a big town of another people (docs/GAME_RULES.md §35; owned by
 * diplomacy.ts). For the time of the visit the NPC belongs to the host settlement (npcAi.ts resettle): schedule, danger, rooms and lists
 * work as for its own people. Only their services wait until they are home. They come and go while nobody is near either place.
 * Never anybody a player may need: shops, quests, workshops in use, the partner of a player.
 */
import type { NpcRole } from '../../shared/index';
import type { DiplomacySystem } from './diplomacy';
import { atlasOf, openPos } from './explore';
import type { Game } from './game';
import type { Npc, Settlement } from './npcAi';
import { offeredBy, turnInAt } from './quests';
import { guestPlaces, type NpcPlaces } from './settlements';

const MAX_AWAY = 8;
const MAX_GUESTS = 2;
const STAY: [number, number] = [2, 4];
/** Seconds between two departures. */
const GAP: [number, number] = [60, 180];
/** Nobody within this of the edge of either place. */
const SEEN = 40;
const STAYS_HOME = new Set<NpcRole>(['guard', 'trader', 'medic', 'smith', 'quest', 'radio', 'elder', 'captain', 'innkeeper']);

interface Trip {
  n: Npc;
  home: Settlement;
  places: NpcPlaces;
  loc: string;
  /** World day with fraction. */
  until: number;
}

export class TravellerSystem {
  private readonly trips = new Map<string, Trip>();
  private nextAt?: number;

  constructor(private readonly game: Game, private readonly dip: DiplomacySystem) {}

  load(raw: unknown): void {
    if (!Array.isArray(raw)) return;
    for (const o of raw.slice(0, MAX_AWAY) as { npc?: unknown; loc?: unknown; until?: unknown }[]) {
      if (typeof o?.npc !== 'string' || typeof o.loc !== 'string' || typeof o.until !== 'number' || !Number.isFinite(o.until)) continue;
      const n = this.game.npcs.ai.byId.get(o.npc);
      const host = this.game.npcs.ai.settlementAt(o.loc);
      if (n && host && n.set !== host && !STAYS_HOME.has(n.role)) this.go(n, host, Math.min(o.until, this.dip.when + STAY[1]));
    }
  }

  toSave(): { npc: string; loc: string; until: number }[] {
    return [...this.trips.values()].map((t) => ({ npc: t.n.id, loc: t.loc, until: Math.round(t.until * 100) / 100 }));
  }

  away(id: string): { loc: string; until: number } | null {
    const t = this.trips.get(id);
    return t ? { loc: t.loc, until: t.until } : null;
  }

  /** Once a second. */
  update(): void {
    const now = this.game.world.simTime;
    for (const t of [...this.trips.values()]) if (this.dip.when >= t.until && this.unseen(t.n, t.home) && this.free(t.n)) this.back(t);
    if (!this.dip.auto || this.trips.size >= MAX_AWAY) return;
    this.nextAt ??= now + this.wait();
    if (now < this.nextAt) return;
    this.nextAt = now + this.wait();
    this.depart();
  }

  private wait(): number {
    return GAP[0] + this.dip.rand() * (GAP[1] - GAP[0]);
  }

  /** One somebody sets out; false = nobody suitable right now. */
  depart(): boolean {
    const atlas = atlasOf(this.game);
    if (!atlas) return false;
    const { ai } = this.game.npcs;
    const pick = <T>(l: T[]): T | undefined => l[Math.floor(this.dip.rand() * l.length)];
    const kept = this.needed();
    for (let i = 0; i < 6; i++) {
      const n = pick([...ai.byId.values()].filter((q) => !kept.has(q.id) && this.mayLeave(q)));
      if (!n) return false;
      const f = this.game.factions.ofNpc(n.places.site);
      const hosts = ai.settlements.filter((s) => {
        const own = s.plan.npcs[0] && this.game.factions.ofNpc(s.plan.npcs[0].site);
        return f && own && !s.hidden && ['capital', 'town'].includes(s.plan.loc.kind) && this.dip.open(f, own) && [...this.trips.values()].filter((t) => t.loc === s.id).length < MAX_GUESTS && this.unseen(n, s);
      });
      const host = pick(hosts);
      if (host && this.go(n, host, this.dip.when + STAY[0] + this.dip.rand() * (STAY[1] - STAY[0]))) return true;
    }
    return false;
  }

  mayLeave(n: Npc): boolean {
    const { site } = n.places;
    return !STAYS_HOME.has(n.role) && !site.ruler && !site.envoy && !this.trips.has(n.id) && !n.set.hidden && this.free(n);
  }

  /** Not hurt, fighting or in a conversation. */
  private free(n: Npc): boolean {
    return n.state !== 'DEAD' && n.state !== 'COMBAT' && n.state !== 'FLEE' && n.state !== 'TRADE' && !this.game.npcs.ai.alerted(n.set);
  }

  /** NPCs of quests (a personal request only while somebody does it), lovers and rented workshops. */
  private needed(): Set<string> {
    const out = new Set<string>();
    const active = new Set([...this.game.players.values()].flatMap((p) => [...p.quests.keys()]));
    for (const q of this.game.quests.defs) if (!q.minRel || active.has(q.id)) for (const id of [q.giver, ...offeredBy(q), ...turnInAt(q)]) out.add(id);
    for (const p of this.game.players.values()) {
      for (const [id, rec] of p.social.npcs) if (rec.romance) out.add(id);
      if (p.workshop) out.add(p.workshop.npc);
    }
    return out;
  }

  private unseen(n: Npc, other: Settlement): boolean {
    const spots = [n.set.plan, other.plan];
    return this.game.allPlayers().every((p) => {
      const at = openPos(p);
      return !at || spots.every((s) => Math.hypot(at.x - s.cx, at.y - s.cy) > s.r + SEEN);
    });
  }

  private go(n: Npc, host: Settlement, until: number): boolean {
    const places = guestPlaces(this.game.world, host.plan, host.npcs.map((o) => o.places), n.places.site);
    if (!places) return false;
    this.trips.set(n.id, { n, home: n.set, places: n.places, loc: host.id, until });
    this.game.npcs.ai.resettle(n, host, places);
    return true;
  }

  private back(t: Trip): void {
    this.trips.delete(t.n.id);
    this.game.npcs.ai.resettle(t.n, t.home, t.places);
  }
}
