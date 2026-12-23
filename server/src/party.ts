/**
 * Parties on the server (rework phase 8, rules in shared/party.ts): invitations, membership, the lead, chat, the state pushed to the
 * members, who is "together", and who earned a boss, lair or event reward (shares). Kill XP and loot: kills.ts. Party quests:
 * partyQuests.ts. Sharing buildings with the party: share.ts.
 *
 * Never saved: a server restart ends every party. Members are account keys, so a new character (permadeath) stays in.
 */
import {
  DUNGEON_FLOORS,
  LAIR_THEMES,
  PARTY_INVITE_SEC,
  PARTY_LOOT_NAME,
  PARTY_MAX,
  PARTY_OFFLINE_SEC,
  PARTY_QUEST_MIN,
  PARTY_RANGE,
  PARTY_SUPPORT_SEC,
  type PartyLoot,
  type PartyMemberView,
  type PartyView,
} from '../../shared/index';
import type { Game, Session } from './game';
import { log } from './log';
import { PartyQuests, type PartyQuestState } from './partyQuests';
import { zoneOf, type Player } from './players';
import { withAccess } from './share';
import { hasKey } from './util';

type Msg = Record<string, unknown>;

export interface PartyMember {
  key: string;
  /** Date.now() since when they are gone; undefined = online. */
  offlineSince?: number;
}

export interface Party extends PartyQuestState {
  id: string;
  leader: string;
  loot: PartyLoot;
  /** In join order (longest in first). */
  members: PartyMember[];
  /** Key of the member whose turn the last loot was ('turns'), and the monster it came from. */
  lastLooter?: string;
  lastLootMob?: string;
}

interface Invite {
  id: string;
  from: string;
  to: string;
  expires: number; // Date.now() ms
}

const SYSTEM_NAME = 'Hệ thống';
const PUSH_SEC = 1;

export class PartySystem {
  readonly quests: PartyQuests;
  private readonly byMember = new Map<string, Party>();
  private readonly invites = new Map<string, Invite>();
  /** Account key → simTime they last fought or helped (noteSupport). */
  private readonly support = new Map<string, number>();
  private nextId = 1;
  private nextInvite = 1;
  private acc = 0;

  constructor(private readonly game: Game) {
    this.quests = new PartyQuests(game);
  }

  // ---------------------------------------------------------------- Queries

  partyOf(key: string): Party | undefined {
    return this.byMember.get(key);
  }

  sameParty(a: string, b: string): boolean {
    const p = this.byMember.get(a);
    return !!p && a !== b && this.byMember.get(b) === p;
  }

  parties(): Set<Party> {
    return new Set(this.byMember.values());
  }

  /** The player of a member who is in the world now. */
  private inWorld(key: string): Player | undefined {
    const s = this.game.sessionOf(key);
    return s?.inWorld ? (s.player ?? undefined) : undefined;
  }

  online(pt: Party): PartyMember[] {
    return pt.members.filter((m) => this.inWorld(m.key));
  }

  private nameOf(key: string): string {
    return this.game.sessionOf(key)?.display ?? this.game.players.get(key)?.display ?? key;
  }

  private at(q: Player, zone: string | undefined, x: number, y: number): boolean {
    return !q.dead && zoneOf(q) === zone && Math.hypot(q.x - x, q.y - y) <= PARTY_RANGE;
  }

  /**
   * `p` and the members of their party together at the spot (same map, alive, in PARTY_RANGE). `p` always comes first, wherever they
   * are: alone, everything stays as it is without a party.
   */
  together(p: Player, zone: string | undefined, x: number, y: number): Player[] {
    const out = [p];
    for (const m of this.byMember.get(p.key)?.members ?? []) {
      const q = m.key === p.key ? undefined : this.inWorld(m.key);
      if (q && this.at(q, zone, x, y)) out.push(q);
    }
    return out;
  }

  // ---------------------------------------------------------------- Support and reward shares

  /** `key` hit a monster or was hit by one, or healed, shielded or taunted for somebody. */
  noteSupport(key: string): void {
    if (this.byMember.has(key)) this.support.set(key, this.game.world.simTime);
  }

  private supported(key: string): boolean {
    const t = this.support.get(key);
    return t !== undefined && this.game.world.simTime - t <= PARTY_SUPPORT_SEC;
  }

  /**
   * Who gets the reward of a boss, lair, dungeon floor or event: everybody who dealt `need`, best first, as without parties; then the
   * members of a party together at (zone, x, y) whose summed damage reaches `need` once and who fought or supported lately.
   */
  shares(damage: ReadonlyMap<string, number>, need: number, zone: string | undefined, x: number, y: number): string[] {
    const by = (k: string) => damage.get(k) ?? 0;
    const out = [...damage].filter(([, d]) => d >= need).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const more: string[] = [];
    for (const pt of this.parties()) {
      const here = pt.members.map((m) => this.inWorld(m.key)).filter((q): q is Player => !!q && this.at(q, zone, x, y)).map((q) => q.key);
      const sum = here.reduce((n, k) => n + by(k), 0);
      if (here.length < 2 || !(sum > 0) || sum < need) continue;
      more.push(...here.filter((k) => !out.includes(k) && this.supported(k)));
    }
    return [...out, ...more.sort((a, b) => by(b) - by(a))];
  }

  /**
   * Who takes the drops of monster `mob` killed by `team[0]`, in order: the first with room gets it. 'killer': only the killer.
   * 'turns': the member after the last one, in join order; one turn per monster.
   */
  lootOrder(team: Player[], mob: string): Player[] {
    const pt = this.byMember.get(team[0]!.key);
    if (!pt || pt.loot !== 'turns' || team.length < 2) return [team[0]!];
    const order = pt.members.map((m) => team.find((q) => q.key === m.key)).filter((q): q is Player => !!q);
    const all = pt.members.map((m) => m.key);
    const last = pt.lastLooter ? all.indexOf(pt.lastLooter) : -1;
    const same = pt.lastLootMob === mob; // the tier bonus of a monster goes with its drops
    const rank = (q: Player) => (all.indexOf(q.key) - last - (same ? 0 : 1) + 2 * all.length) % all.length;
    order.sort((a, b) => rank(a) - rank(b));
    pt.lastLooter = order[0]!.key;
    pt.lastLootMob = mob;
    return order;
  }

  // ---------------------------------------------------------------- State to the members

  view(pt: Party, viewer: Player | null, key: string): PartyView {
    const game = this.game;
    const members = pt.members.map((m): PartyMemberView => {
      const on = this.inWorld(m.key);
      const p = on ?? game.players.get(m.key);
      const pos = p ? game.rooms.worldPos(p) : { x: 0, y: 0 };
      const place = on ? this.placeOf(on) : undefined;
      return {
        key: m.key,
        name: this.nameOf(m.key),
        level: p?.level ?? 1,
        cls: p?.cls ?? null,
        online: !!on,
        dead: !!p?.dead,
        hp: Math.ceil(p?.hp ?? 0),
        maxHp: Math.round(p?.eff.maxHp ?? 1),
        x: Math.floor(pos.x),
        y: Math.floor(pos.y),
        ...(place ? { place } : {}),
        together: !!on && !!viewer && (on === viewer || this.at(on, zoneOf(viewer), viewer.x, viewer.y)),
      };
    });
    return { id: pt.id, leader: pt.leader, loot: pt.loot, members, quest: pt.quest, offers: this.quests.offers(pt), paidLeft: this.quests.paidLeft(key) };
  }

  /** Where a member is when not outdoors. */
  private placeOf(p: Player): string | undefined {
    if (!p.dungeon) return undefined;
    const game = this.game;
    const room = game.rooms.roomOf(p);
    if (room?.core) return room.core.ownerKey === p.key ? 'Trong nhà mình' : `Trong nhà của ${this.nameOf(room.core.ownerKey)}`;
    if (room) return room.site?.name ?? 'Trong nhà';
    const id = p.dungeon.id;
    const lair = /^(li|dg)_(.+)$/.exec(id);
    const site = lair ? game.lairs.site(lair[2]!) : undefined;
    if (site && lair![1] === 'li') return `Ổ quái ${site.name}`;
    return `${site ? LAIR_THEMES[site.theme].dungeon : 'Hầm ngục'}, tầng ${p.dungeon.floor}/${DUNGEON_FLOORS}`;
  }

  /** The whole state to one session (null when in no party). */
  sendTo(s: Session, p: Player | null): void {
    const pt = this.byMember.get(s.key);
    if (pt) this.game.send(s, { t: 'party', party: this.view(pt, p, s.key) });
  }

  push(pt: Party): void {
    for (const m of pt.members) {
      const s = this.game.sessionOf(m.key);
      if (s?.inWorld) this.sendTo(s, s.player);
    }
  }

  say(pt: Party, text: string): void {
    this.game.sendToKeys(pt.members.map((m) => m.key), { t: 'chat', from: SYSTEM_NAME, text, system: true, channel: 'party' });
  }

  /** Every tick: members back / gone, the grace of those gone, party quests, and the state about once a second. */
  tick(dt: number): void {
    this.acc += dt;
    if (this.acc < PUSH_SEC) return;
    this.acc = 0;
    const now = Date.now();
    for (const [id, inv] of this.invites) if (inv.expires < now) this.invites.delete(id);
    for (const pt of this.parties()) {
      for (const m of [...pt.members]) {
        if (this.inWorld(m.key)) m.offlineSince = undefined;
        else if (m.offlineSince === undefined) this.gone(pt, m, now);
        else if (now - m.offlineSince > PARTY_OFFLINE_SEC * 1000) this.remove(pt, m.key, `${this.nameOf(m.key)} mất kết nối quá lâu, đã rời tổ đội`);
      }
      if (this.byMember.get(pt.leader) !== pt) continue; // it ended above
      this.quests.tick(pt);
      this.push(pt);
    }
  }

  private gone(pt: Party, m: PartyMember, now: number): void {
    m.offlineSince = now;
    if (pt.leader === m.key) this.passLead(pt);
  }

  /** The lead goes to whoever has been in longest and is online; nobody online = it stays. */
  private passLead(pt: Party): void {
    const next = pt.members.find((m) => m.key !== pt.leader && this.inWorld(m.key));
    if (!next) return;
    pt.leader = next.key;
    this.say(pt, `👑 ${this.nameOf(next.key)} là trưởng nhóm mới`);
  }

  /** game.ts disconnect / replaced tab: the place is kept for PARTY_OFFLINE_SEC. */
  onDisconnect(key: string): void {
    const pt = this.byMember.get(key);
    const m = pt?.members.find((x) => x.key === key);
    if (!pt || !m || m.offlineSince !== undefined) return;
    this.say(pt, `${this.nameOf(key)} mất kết nối, còn giữ chỗ ${Math.round(PARTY_OFFLINE_SEC / 60)} phút`);
    this.gone(pt, m, Date.now());
    this.push(pt);
  }

  /** game.ts enterWorld. */
  onEnter(key: string): void {
    const pt = this.byMember.get(key);
    const m = pt?.members.find((x) => x.key === key);
    if (!pt || !m) return;
    const back = m.offlineSince !== undefined;
    m.offlineSince = undefined;
    if (!this.inWorld(pt.leader)) this.passLead(pt);
    if (back) this.say(pt, `${this.nameOf(key)} đã quay lại`);
    this.push(pt);
  }

  // ---------------------------------------------------------------- Members

  private add(pt: Party, key: string): void {
    pt.members.push({ key });
    this.byMember.set(key, pt);
    for (const [id, inv] of this.invites) if (inv.to === key) this.invites.delete(id);
  }

  /** Takes `key` out; one member left = the party ends. */
  remove(pt: Party, key: string, note: string): void {
    if (this.byMember.get(key) !== pt) return;
    withAccess(this.game, pt.members.map((m) => m.key), () => {
      pt.members = pt.members.filter((m) => m.key !== key);
      this.byMember.delete(key);
      this.support.delete(key);
      if (pt.members.length < 2) {
        for (const m of pt.members) this.byMember.delete(m.key);
      } else if (pt.leader === key) {
        pt.leader = (pt.members.find((m) => this.inWorld(m.key)) ?? pt.members[0]!).key;
        note += `. 👑 ${this.nameOf(pt.leader)} là trưởng nhóm mới`;
      }
    });
    this.game.sendToKeys([key], { t: 'party', party: null });
    log(`Party ${pt.id}: ${note}`);
    if (pt.members.length < 2) {
      this.say(pt, `${note}. Tổ đội đã tan`);
      this.game.sendToKeys(pt.members.map((m) => m.key), { t: 'party', party: null });
      pt.members = [];
      return;
    }
    this.say(pt, note);
    this.push(pt);
  }

  /** An account is deleted. */
  forget(key: string): void {
    const pt = this.byMember.get(key);
    if (pt) this.remove(pt, key, `${this.nameOf(key)} đã rời tổ đội`);
    for (const [id, inv] of this.invites) if (inv.to === key || inv.from === key) this.invites.delete(id);
  }

  // ---------------------------------------------------------------- C2S

  handleInvite(s: Session, p: Player, m: Msg): void {
    const err = (text: string) => this.game.toast(s, text, 'error');
    const name = typeof m.name === 'string' ? m.name.trim() : '';
    const to = name.toLowerCase();
    const target = this.game.sessionOf(to);
    if (!target?.inWorld || to === p.key) return err(`Không tìm thấy người chơi đang online: ${name.slice(0, 20)}`);
    const pt = this.byMember.get(p.key);
    if (pt && pt.leader !== p.key) return err('Chỉ trưởng nhóm mới mời được');
    if (pt && pt.members.length >= PARTY_MAX) return err(`Tổ đội đã đủ ${PARTY_MAX} người`);
    if (this.byMember.has(to)) return err(`${target.display} đã ở trong một tổ đội`);
    const now = Date.now();
    for (const inv of this.invites.values()) if (inv.from === p.key && inv.to === to && inv.expires >= now) return err(`Đã mời ${target.display}, đợi trả lời`);
    const inv: Invite = { id: `pi${this.nextInvite++}`, from: p.key, to, expires: now + PARTY_INVITE_SEC * 1000 };
    this.invites.set(inv.id, inv);
    this.game.send(target, { t: 'partyInvite', id: inv.id, from: p.display, members: pt?.members.length ?? 1, sec: PARTY_INVITE_SEC });
    this.game.toast(s, `Đã mời ${target.display} vào tổ đội`);
  }

  handleAnswer(s: Session, p: Player, m: Msg): void {
    const err = (text: string) => this.game.toast(s, text, 'error');
    const inv = typeof m.id === 'string' ? this.invites.get(m.id) : undefined;
    if (!inv || inv.to !== p.key) return err('Lời mời không còn hiệu lực');
    this.invites.delete(inv.id);
    const from = this.game.sessionOf(inv.from);
    if (m.yes !== true) {
      if (from) this.game.toast(from, `${p.display} đã từ chối vào tổ đội`);
      return;
    }
    if (inv.expires < Date.now()) return err('Lời mời đã hết hạn');
    if (this.byMember.has(p.key)) return err('Bạn đã ở trong một tổ đội');
    if (!from?.inWorld) return err('Người mời không còn online');
    let pt = this.byMember.get(inv.from);
    if (pt && pt.leader !== inv.from) return err('Lời mời không còn hiệu lực');
    if (pt && pt.members.length >= PARTY_MAX) return err(`Tổ đội đã đủ ${PARTY_MAX} người`);
    const owners = [...(pt?.members.map((x) => x.key) ?? [inv.from]), p.key];
    withAccess(this.game, owners, () => {
      if (!pt) {
        pt = { id: `pt${this.nextId++}`, leader: inv.from, loot: 'killer', members: [], quest: null, offered: null };
        this.add(pt, inv.from);
        log(`Party ${pt.id} created by ${inv.from}`);
      }
      this.add(pt, p.key);
    });
    log(`${p.name} joined party ${pt!.id}`);
    this.say(pt!, `${p.display} đã vào tổ đội`);
    this.push(pt!);
  }

  handleLeave(s: Session, p: Player): void {
    const pt = this.byMember.get(p.key);
    if (!pt) return this.game.toast(s, 'Bạn chưa ở trong tổ đội nào', 'error');
    this.remove(pt, p.key, `${p.display} đã rời tổ đội`);
    this.game.toast(s, 'Bạn đã rời tổ đội');
  }

  /** The party `p` leads, or an error toast. */
  private led(s: Session, p: Player): Party | undefined {
    const pt = this.byMember.get(p.key);
    if (pt?.leader === p.key) return pt;
    this.game.toast(s, pt ? 'Chỉ trưởng nhóm mới làm được' : 'Bạn chưa ở trong tổ đội nào', 'error');
    return undefined;
  }

  handleKick(s: Session, p: Player, m: Msg): void {
    const pt = this.led(s, p);
    if (!pt) return;
    const key = typeof m.key === 'string' ? m.key.toLowerCase() : '';
    if (key === p.key || !pt.members.some((x) => x.key === key)) return this.game.toast(s, 'Người này không ở trong tổ đội', 'error');
    this.remove(pt, key, `${this.nameOf(key)} đã bị mời ra khỏi tổ đội`);
    const t = this.game.sessionOf(key);
    if (t) this.game.toast(t, 'Bạn đã bị mời ra khỏi tổ đội', 'error');
  }

  handleLead(s: Session, p: Player, m: Msg): void {
    const pt = this.led(s, p);
    if (!pt) return;
    const key = typeof m.key === 'string' ? m.key.toLowerCase() : '';
    if (key === p.key || !pt.members.some((x) => x.key === key)) return this.game.toast(s, 'Người này không ở trong tổ đội', 'error');
    if (!this.inWorld(key)) return this.game.toast(s, 'Người này đang mất kết nối', 'error');
    pt.leader = key;
    this.say(pt, `👑 ${this.nameOf(key)} là trưởng nhóm mới`);
    this.push(pt);
  }

  handleLoot(s: Session, p: Player, m: Msg): void {
    const pt = this.led(s, p);
    if (!pt || !hasKey(PARTY_LOOT_NAME, m.loot) || pt.loot === m.loot) return;
    pt.loot = m.loot;
    this.say(pt, `🎒 Chia đồ: ${PARTY_LOOT_NAME[pt.loot]}`);
    this.push(pt);
  }

  handleQuest(s: Session, p: Player, m: Msg): void {
    const pt = this.led(s, p);
    if (!pt) return;
    if (m.id === null) this.quests.drop(pt, s);
    else if (typeof m.id === 'string') {
      if (this.online(pt).length < PARTY_QUEST_MIN) return this.game.toast(s, `Cần ít nhất ${PARTY_QUEST_MIN} người online`, 'error');
      this.quests.start(pt, s, m.id);
    }
    this.push(pt);
  }

  /** Chat channel 'party'. False = in no party. */
  chat(s: Session, text: string): boolean {
    const pt = this.byMember.get(s.key);
    if (!pt) return false;
    this.game.sendToKeys(pt.members.map((m) => m.key), { t: 'chat', from: s.display, text, channel: 'party' });
    return true;
  }
}
