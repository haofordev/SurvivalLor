/**
 * NPCs of the atlas (2026-12-18, shared/atlas.ts "NPCs"; agent N): dialogs, services and the lists sent to a player once
 * their location is known (welcome.npcs, locationFound.npcs, S2C npcs with the per-player quest marks). Their living
 * bodies (position, hp, state, schedule, fights) are NpcAiSystem (npcAi.ts), here as `ai`; every range check uses the live
 * position, and services close while the NPC cannot give them (ai.block).
 *
 * - C2S npcTalk within NPC_TALK_RANGE (+ NPC_RANGE_SLACK): S2C npcDialog with a line of npcLines.ts, the relationship and
 *   what it offers (social.ts), the NPC's quests for the player (quests.ts) and its services.
 * - Services: medic 'heal' (MEDIC_COST_PER_LEVEL × level coins: full hp, cures sick / infected / poison / bleed / burn),
 *   scout / explorer 'reveal' (SCOUT_REVEAL_COST coins: one undiscovered hidden location, preferring one with an active lair, then
 *   the nearest), trader 'shop' (the client sends traderOpen: traders.ts), smith 'smith' (the client opens the upgrade tab;
 *   nearSmith(p) allows item / gear upgrades within SMITH_RANGE), 'workshop', 'train' and the captain's ferry (social.ts),
 *   'classes' (client only). Every price goes through price().
 * - Civilizations: price() is factions.ts price (friendship and reputation); an envoy also takes tribute (npcDialog.tribute).
 * - S2C npcs is re-sent when a player's marks change or an NPC went through a door (checked once a second, in rooms too: there
 *   the list is who is inside, and who left comes once as `gone`).
 */
import {
  MEDIC_COST_PER_LEVEL,
  NPC_TALK_RANGE,
  NPC_WORKSHOPS,
  SCOUT_REVEAL_COST,
  SMITH_RANGE,
  STATIONS,
  countItem,
  removeItem,
  sameLayer,
  workshopLevel,
  type FerryStop,
  type NpcState,
  type S2C,
  type StatusId,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { atlasOf, directionText, lairsOf, openPos } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import { NpcAiSystem } from './npcAi';
import { zoneOf, type Player } from './players';
import type { Reply } from './social';
import { cleanseStatus } from './status';
import { round2 } from './util';

/** Tolerance on top of NPC_TALK_RANGE for latency. */
export const NPC_RANGE_SLACK = 0.5;
const CURED: StatusId[] = ['sick', 'infected', 'poison', 'bleed', 'burn'];
const MARK_TICK_SEC = 1;
/** NpcState / npcDialog fields of a people. */
const people = (n: NpcSite) => ({ ...(n.race ? { race: n.race } : {}), ...(n.faction ? { faction: n.faction } : {}), ...(n.g ? { g: n.g } : {}), ...(n.ages ? { ages: n.ages } : {}) });

type Service = Extract<S2C, { t: 'npcDialog' }>['services'][number];

export class NpcSystem {
  private acc = 0;
  /** What each session's client has: per NPC its mark, building and presence. */
  private readonly sent = new WeakMap<Session, Map<string, { sig: string; state: NpcState }>>();

  /** The living bodies, settlements, fixtures and raids. */
  readonly ai: NpcAiSystem;

  constructor(private readonly game: Game) {
    this.ai = new NpcAiSystem(game);
  }

  sites(): NpcSite[] {
    return atlasOf(this.game)?.npcs ?? [];
  }

  site(id: string): NpcSite | undefined {
    return this.sites().find((n) => n.id === id);
  }

  /** Hidden by a world event (events.ts: an infected settlement). */
  hidden(n: NpcSite): boolean {
    return !!this.game.events?.npcHidden(this.locOf(n));
  }

  /** The settlement NPC `n` is in now: its own, or the one it visits (travellers.ts). */
  locOf(n: NpcSite): string {
    return this.game.diplomacy?.away(n.id)?.loc ?? n.loc;
  }

  /** Where NPC `n` stands now: in the tiles of `room` when it is inside a building. */
  at(n: NpcSite): { x: number; y: number; a: number; room?: string } {
    return this.ai.byId.get(n.id) ?? n;
  }

  /** Where to look for NPC `n` in the open world (the door of the building it is in). */
  outdoor(n: NpcSite): { x: number; y: number } {
    const live = this.ai.byId.get(n.id);
    return live ? this.ai.out(live) : n;
  }

  /** Distance from p to NPC `n`; Infinity when they are not on the same map (a closed door between them). */
  dist(p: Player, n: NpcSite): number {
    const at = this.at(n);
    return p.dungeon?.id === at.room ? Math.hypot(p.x - at.x, p.y - at.y) : Infinity;
  }

  /** Within SMITH_RANGE of a smith NPC at work (awake, forge standing): item / gear upgrades allowed. */
  nearSmith(p: Player): boolean {
    return this.smithsNear(p).some((n) => !this.ai.block(n.id, true));
  }

  /** Why the smith standing next to `p` does not work now; null = none near, or one is working. */
  smithClosed(p: Player): string | null {
    if (this.nearSmith(p)) return null;
    const n = this.smithsNear(p)[0];
    return n ? this.ai.block(n.id, true) : null;
  }

  private smithsNear(p: Player): NpcSite[] {
    return this.sites().filter((n) => n.role === 'smith' && !this.hidden(n) && this.dist(p, n) <= SMITH_RANGE);
  }

  /** In talking range of NPC `n`, outdoors or in the same room. */
  inRange(p: Player, n: NpcSite): boolean {
    return !this.hidden(n) && this.dist(p, n) <= NPC_TALK_RANGE + NPC_RANGE_SLACK;
  }

  state(n: NpcSite, p: Player): NpcState {
    const mark = this.game.quests.markFor(p, n.id);
    const live = this.ai.byId.get(n.id);
    const inside = live && this.ai.siteOf(live);
    const { x, y } = p.dungeon ? this.at(n) : this.outdoor(n);
    return { id: n.id, name: n.name, role: n.role, x: round2(x), y: round2(y), a: round2(this.at(n).a), loc: this.locOf(n), look: n.look, ...people(n), ...(mark ? { mark } : {}), ...(inside ? { at: inside } : {}) };
  }

  /** NPCs of locations known to p (with p's quest marks); in a room only those inside it, in its coordinates. */
  views(p: Player): NpcState[] {
    if (p.dungeon) return this.ai.inRoom(p.dungeon.id).map((n) => this.state(n.places.site, p));
    return [...this.known(p, (n) => this.game.layers.sees(p, this.outdoor(n))), ...(this.game.diplomacy?.npcViews(p) ?? [])];
  }

  /** NPCs of the known places of every layer (outdoor positions). */
  known(p: Player, where?: (n: NpcSite) => boolean): NpcState[] {
    return this.sites()
      .filter((n) => (!where || where(n)) && this.game.explore.knows(p, this.locOf(n)))
      .map((n) => (this.hidden(n) ? { ...this.state(n, p), gone: true as const } : this.state(n, p)));
  }

  /** The services of NPC `n`; `closed` = why it cannot give them now. */
  services(n: NpcSite, p: Player): Service[] {
    const list = this.allServices(n, p);
    const closed = list.length ? this.ai.block(n.id, true) : null;
    return closed ? list.map((v) => ({ ...v, closed })) : list;
  }

  /** `cost` at NPC `n` for `p` (friendship and reputation, factions.ts). */
  price(p: Player, n: NpcSite, cost: number): number {
    return this.game.factions.price(p, n, cost);
  }

  private allServices(n: NpcSite, p: Player): Service[] {
    const out = this.roleServices(n, p);
    const shop = NPC_WORKSHOPS[n.role];
    if (shop) {
      const pts = this.game.social.points(p, n.id);
      const st = STATIONS[shop.station];
      const cost = this.game.social.rentPrice(p, n);
      out.push({ id: 'workshop', label: `${st.icon} Mượn ${st.name} (cấp ${workshopLevel(n.role, pts)}, 10 phút)`, ...(cost ? { cost } : {}) });
    }
    if (n.role === 'instructor' || n.role === 'summoner') {
      const closed = this.game.social.trainWhy(p, n);
      out.push({ id: 'train', label: '🎓 Luyện tập (XP thông thạo lớp)', cost: this.game.social.trainPrice(p, n), ...(closed ? { closed } : {}) }, { id: 'classes', label: '📖 Xem các nhánh lớp' });
    }
    return out;
  }

  private roleServices(n: NpcSite, p: Player): Service[] {
    switch (n.role) {
      case 'trader':
        return [{ id: 'shop', label: '🛒 Mua bán' }];
      case 'medic':
        return [{ id: 'heal', label: '⚕️ Chữa trị (đầy máu, hết bệnh)', cost: this.price(p, n, MEDIC_COST_PER_LEVEL * p.level) }];
      case 'smith':
        return [{ id: 'smith', label: '⚒️ Sửa đồ, rèn thuê, nâng cấp' }];
      case 'scout':
      case 'explorer':
        return [{ id: 'reveal', label: '🧭 Chỉ đường tới một nơi bí mật', cost: this.price(p, n, SCOUT_REVEAL_COST) }];
      default:
        return [];
    }
  }

  /** S2C npcDialog for p at NPC n; an open date with them shows its scene. */
  dialog(n: NpcSite, p: Player, r?: Reply): S2C {
    const { social, factions } = this.game;
    const faction = factions.ofNpc(n);
    const tribute = factions.tributeOf(p, n);
    const date = social.dateView(p, n.id);
    const line = date?.line ?? r?.line ?? social.greeting(p, n);
    return {
      t: 'npcDialog', npc: n.id, name: n.name, role: n.role, look: n.look, text: line.text, mood: line.mood,
      ...people(n), ...(faction ? { faction, rep: Math.round(factions.rep(p, faction)) } : {}), ...(n.title ? { title: n.title } : {}), ...(tribute ? { tribute } : {}),
      quests: this.game.quests.forNpc(p, n.id), services: this.services(n, p),
      social: social.entry(p, n), actions: social.actions(p, n),
      ...(r?.gain ? { gain: r.gain } : {}), ...(date ? { date: date.date } : {}),
      ...(n.role === 'captain' ? { ferry: this.ferry(n, p) } : {}),
    };
  }

  private ferry(n: NpcSite, p: Player): FerryStop[] {
    const closed = this.ai.block(n.id, true);
    const stops = this.game.social.ferry(p, n);
    return closed ? stops.map((f) => ({ ...f, why: f.why ?? closed })) : stops;
  }

  /** Re-sends the dialog of NPC `id` (after a quest action there; `gain` = relationship points it gave). */
  refresh(s: Session, p: Player, id: string, gain?: number): void {
    const n = this.site(id);
    if (n && this.inRange(p, n)) this.game.send(s, this.dialog(n, p, { line: this.game.social.greeting(p, n), ...(gain ? { gain } : {}) }));
  }

  /** The NPC a message names when it is there, in range and free (`service`: at work); toasts why not. It stops for `p`. */
  approach(s: Session, p: Player, id: unknown, service: boolean): NpcSite | null {
    const n = typeof id === 'string' ? this.site(id) : undefined;
    if (!n || p.dead) return null;
    if (this.hidden(n)) {
      this.game.toast(s, 'Người dân đã trốn đi: dẹp quái ở đây trước', 'error');
      return null;
    }
    if (!this.inRange(p, n)) {
      this.game.toast(s, 'Lại gần hơn để nói chuyện', 'error');
      return null;
    }
    const why = this.ai.block(n.id, service);
    if (why) {
      this.game.toast(s, why, 'error');
      return null;
    }
    this.ai.hold(n.id, p);
    return n;
  }

  handleTalk(s: Session, p: Player, m: Record<string, unknown>): void {
    if (this.game.diplomacy.talk(s, p, m.id)) return; // caravans, border patrols
    const n = this.approach(s, p, m.id, false);
    if (!n) return;
    this.game.quests.noteTalk(p, n.id);
    this.game.send(s, this.dialog(n, p, this.game.social.onTalk(p, n)));
    this.game.social.flush(p);
    this.game.quests.sendList(s, p);
  }

  handleService(s: Session, p: Player, m: Record<string, unknown>): void {
    if (this.game.diplomacy.service(s, p, m.npc, m.service)) return;
    const n = this.approach(s, p, m.npc, true);
    if (!n) return;
    if (m.service === 'heal' && n.role === 'medic') this.heal(s, p, n);
    else if (m.service === 'reveal' && (n.role === 'scout' || n.role === 'explorer')) this.reveal(s, p, n);
    else if (m.service === 'workshop') this.game.social.rent(s, p, n);
    else if (m.service === 'train' && (n.role === 'instructor' || n.role === 'summoner')) this.game.social.train(s, p, n);
  }

  pay(s: Session, p: Player, cost: number): boolean {
    if (countItem(p.inv, 'coin') < cost) {
      this.game.toast(s, `Cần ${cost} 🟡`, 'error');
      return false;
    }
    removeItem(p.inv, 'coin', cost);
    return true;
  }

  private heal(s: Session, p: Player, n: NpcSite): void {
    const now = this.game.world.simTime;
    const sick = p.status.some((st) => CURED.includes(st.id) && st.until > now);
    if (p.hp >= p.eff.maxHp - 0.01 && !sick) {
      this.game.toast(s, 'Bạn đang khỏe, không cần chữa');
      return;
    }
    const cost = this.price(p, n, MEDIC_COST_PER_LEVEL * p.level);
    if (!this.pay(s, p, cost)) return;
    const healed = p.eff.maxHp - p.hp;
    p.hp = p.eff.maxHp;
    cleanseStatus(p, CURED);
    if (healed >= 1) this.game.sendNear(p.x, p.y, { t: 'fx', kind: 'heal', x: round2(p.x), y: round2(p.y), amount: Math.round(healed) }, zoneOf(p));
    this.game.toast(s, `⚕️ ${n.name} đã chữa cho bạn (−${cost} 🟡)`);
    log(`${p.name} healed by ${n.name} for ${cost} coins`);
  }

  /** Undiscovered hidden locations for p, best first: on their layer, with an active lair, then nearest. */
  revealCandidates(p: Player): string[] {
    const a = atlasOf(this.game);
    if (!a) return [];
    const at = openPos(p) ?? p;
    const lairs = lairsOf(this.game);
    const activeLair = new Set(a.lairs.filter((l) => !(lairs?.isCleared?.(l.id) ?? false)).map((l) => l.loc));
    return a.locations
      .filter((l) => l.hidden && !this.game.explore.knows(p, l.id))
      .map((l) => ({ id: l.id, lair: activeLair.has(l.id) ? 0 : 1, d: Math.hypot(l.x - at.x, l.y - at.y), far: sameLayer(l.x, l.y, at.x, at.y) ? 0 : 1 }))
      .sort((x, y) => x.far - y.far || x.lair - y.lair || x.d - y.d)
      .map((c) => c.id);
  }

  private reveal(s: Session, p: Player, n: NpcSite): void {
    const id = this.revealCandidates(p)[0];
    const loc = id ? atlasOf(this.game)?.locationById.get(id) : undefined;
    if (!loc) {
      this.game.toast(s, 'Tôi không còn biết nơi nào mà bạn chưa biết', 'error');
      return;
    }
    const cost = this.price(p, n, SCOUT_REVEAL_COST);
    if (!this.pay(s, p, cost)) return;
    this.game.explore.reveal(p, loc.id, n.name, true);
    const way = `${loc.name}, ${directionText(this.outdoor(n).x, this.outdoor(n).y, loc.x, loc.y)}`;
    this.game.toast(s, `🧭 ${n.name}: "${way}." (−${cost} 🟡)`);
    const { mood } = this.game.social.greeting(p, n);
    this.game.send(s, this.dialog(n, p, { line: { text: `Tôi đánh dấu lên bản đồ cho rồi: ${way}. Ra ngoài cứ đi theo mũi tên 📍 là tới.`, mood } }));
  }

  /** The living NPCs, then S2C npcs again to sessions whose marks changed. */
  tick(dt: number): void {
    this.ai.update(dt);
    this.acc += dt;
    if (this.acc < MARK_TICK_SEC) return;
    this.acc = 0;
    if (!this.sites().length) return;
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p) continue;
      const had = this.sent.get(s);
      const views = this.views(p);
      const now = sigMap(views);
      this.sent.set(s, now);
      if (!had) continue;
      const list = views.filter((n) => had.get(n.id)?.sig !== now.get(n.id)!.sig);
      for (const [id, h] of had) if (!now.has(id) && !h.state.gone) list.push({ ...h.state, gone: true });
      if (list.length) this.game.send(s, { t: 'npcs', list });
    }
  }

  /** The client of a session just got the full list (welcome). */
  resetSession(s: Session, p: Player): void {
    this.sent.set(s, sigMap(this.views(p)));
  }
}

function sigMap(list: NpcState[]): Map<string, { sig: string; state: NpcState }> {
  return new Map(list.map((n) => [n.id, { sig: `${n.mark ?? ''}|${n.at ?? ''}|${n.gone ? 1 : 0}|${n.loc}`, state: n }]));
}
