/** Towns: creation, invites, membership, town info broadcasts, persistence. */
import { TOWN_MAX_MEMBERS, TOWN_NAME_RE, type S2C, type TownInfo } from '../../shared/index';

/** Build mode 2026-12-18: founding a town needs this character level (was: a level 2 house). */
export const TOWN_MIN_LEVEL = 3;
import { checkChestViewers } from './chests';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';
import { idNumber, isInt } from './util';

export interface Town {
  id: string;
  name: string;
  mayorKey: string;
  /** Member account keys in join order (oldest first). */
  members: string[];
  created: number;
}

interface Invite {
  id: string;
  townId: string;
  targetKey: string;
  expires: number; // Date.now() ms
}

interface TownsSave {
  nextId: number;
  towns: { id: string; name: string; mayor: string; members: string[]; created: number }[];
}

const INVITE_MS = 2 * 60_000;
const SYSTEM_NAME = 'Hệ thống';

type Msg = Record<string, unknown>;

function cleanName(v: unknown): string {
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
}

export class TownSystem {
  readonly towns = new Map<string, Town>();
  private readonly byMember = new Map<string, Town>();
  private readonly invites = new Map<string, Invite>();
  private nextId = 1;
  private nextInvite = 1;

  constructor(private readonly game: Game) {}

  load(raw: unknown): void {
    const d = raw as Partial<TownsSave> | undefined;
    if (!d || typeof d !== 'object') return;
    let maxId = 0;
    for (const t of Array.isArray(d.towns) ? d.towns : []) {
      if (!t || typeof t.id !== 'string' || !/^t\d+$/.test(t.id) || this.towns.has(t.id)) continue;
      const name = cleanName(t.name);
      if (!name || this.findByName(name)) continue;
      const members: string[] = [];
      for (const k of Array.isArray(t.members) ? t.members : []) {
        const key = typeof k === 'string' ? k.toLowerCase() : '';
        if (key && !members.includes(key) && !this.byMember.has(key)) members.push(key);
      }
      if (!members.length) continue;
      const mayor = typeof t.mayor === 'string' && members.includes(t.mayor.toLowerCase()) ? t.mayor.toLowerCase() : members[0];
      const town: Town = { id: t.id, name, mayorKey: mayor, members, created: isInt(t.created) ? t.created : Date.now() };
      this.towns.set(town.id, town);
      for (const k of members) this.byMember.set(k, town);
      maxId = Math.max(maxId, idNumber(town.id));
    }
    this.nextId = Math.max(isInt(d.nextId) ? d.nextId : 1, maxId + 1);
  }

  toSave(): TownsSave {
    return {
      nextId: this.nextId,
      towns: [...this.towns.values()].map((t) => ({ id: t.id, name: t.name, mayor: t.mayorKey, members: t.members, created: t.created })),
    };
  }

  // ---------------------------------------------------------------- Queries

  townOf(key: string): Town | undefined {
    return this.byMember.get(key);
  }

  townIdOf(key: string): string | null {
    return this.byMember.get(key)?.id ?? null;
  }

  private findByName(name: string): Town | undefined {
    const lower = name.toLowerCase();
    for (const t of this.towns.values()) if (t.name.toLowerCase() === lower) return t;
    return undefined;
  }

  private nameOf(key: string): string {
    return this.game.players.get(key)?.name ?? this.game.sessionOf(key)?.name ?? key;
  }

  info(t: Town): TownInfo {
    return {
      id: t.id,
      name: t.name,
      mayor: this.nameOf(t.mayorKey),
      members: t.members.map((k) => this.nameOf(k)),
      hallLevel: this.game.world.coreOf(t.mayorKey) ? 1 : 0, // no house levels since build mode: 1 = the mayor has a core
    };
  }

  infoFor(key: string): TownInfo | null {
    const t = this.byMember.get(key);
    return t ? this.info(t) : null;
  }

  // ---------------------------------------------------------------- Broadcast helpers

  /** Sends the town info to every online member. */
  sendTown(t: Town): void {
    this.game.sendToKeys(t.members, { t: 'town', town: this.info(t) });
  }

  private townChat(t: Town, text: string): void {
    const msg: S2C = { t: 'chat', from: SYSTEM_NAME, text, system: true, channel: 'town' };
    this.game.sendToKeys(t.members, msg);
  }

  private rebroadcastCore(key: string): void {
    const core = this.game.world.coreOf(key);
    if (core) this.game.broadcastBuilding(core);
  }

  /** A core of `ownerKey` was placed / removed: the town info of their town may change. */
  onCoreChanged(ownerKey: string): void {
    const t = this.byMember.get(ownerKey);
    if (t && t.mayorKey === ownerKey) this.sendTown(t);
  }

  // ---------------------------------------------------------------- Handlers

  handleCreate(s: Session, p: Player, m: Msg): void {
    const name = cleanName(m.name);
    if (!TOWN_NAME_RE.test(name)) {
      this.game.toast(s, 'Tên thị trấn phải dài 3–20 ký tự, chỉ gồm chữ, số và khoảng trắng', 'error');
      return;
    }
    if (this.byMember.has(p.key)) {
      this.game.toast(s, 'Bạn đã ở trong một thị trấn', 'error');
      return;
    }
    if (p.level < TOWN_MIN_LEVEL) {
      this.game.toast(s, `Cần đạt cấp ${TOWN_MIN_LEVEL} để lập thị trấn`, 'error');
      return;
    }
    if (this.findByName(name)) {
      this.game.toast(s, 'Tên thị trấn đã có người dùng', 'error');
      return;
    }
    const town: Town = { id: `t${this.nextId++}`, name, mayorKey: p.key, members: [p.key], created: Date.now() };
    this.towns.set(town.id, town);
    this.byMember.set(p.key, town);
    this.sendTown(town);
    this.rebroadcastCore(p.key);
    this.game.systemChat(`${p.display} đã lập thị trấn ${name}`);
    log(`${p.name} founded town "${name}" (${town.id})`);
  }

  handleInvite(s: Session, p: Player, m: Msg): void {
    const t = this.byMember.get(p.key);
    if (!t) {
      this.game.toast(s, 'Bạn chưa ở trong thị trấn nào', 'error');
      return;
    }
    if (t.mayorKey !== p.key) {
      this.game.toast(s, 'Chỉ thị trưởng mới có thể mời', 'error');
      return;
    }
    const name = cleanName(m.name);
    const targetKey = name.toLowerCase();
    const target = this.game.sessionOf(targetKey);
    if (!target || targetKey === p.key) {
      this.game.toast(s, `Không tìm thấy người chơi đang online: ${name}`, 'error');
      return;
    }
    if (this.byMember.has(targetKey)) {
      this.game.toast(s, `${target.display} đã ở trong một thị trấn`, 'error');
      return;
    }
    if (t.members.length >= TOWN_MAX_MEMBERS) {
      this.game.toast(s, 'Thị trấn đã đủ thành viên', 'error');
      return;
    }
    const now = Date.now();
    for (const [id, inv] of this.invites) {
      if (inv.expires < now || (inv.targetKey === targetKey && inv.townId === t.id)) this.invites.delete(id);
    }
    const invite: Invite = { id: `i${this.nextInvite++}`, townId: t.id, targetKey, expires: now + INVITE_MS };
    this.invites.set(invite.id, invite);
    this.game.send(target, { t: 'townInvite', id: invite.id, name: t.name, from: p.display });
    this.game.toast(s, `Đã gửi lời mời đến ${target.display}`);
  }

  handleAccept(s: Session, p: Player, m: Msg): void {
    const invite = typeof m.id === 'string' ? this.invites.get(m.id) : undefined;
    if (!invite || invite.targetKey !== p.key) {
      this.game.toast(s, 'Lời mời không còn hiệu lực', 'error');
      return;
    }
    this.invites.delete(invite.id);
    const t = this.towns.get(invite.townId);
    if (invite.expires < Date.now()) {
      this.game.toast(s, 'Lời mời đã hết hạn', 'error');
      return;
    }
    if (!t) {
      this.game.toast(s, 'Thị trấn không còn tồn tại', 'error');
      return;
    }
    if (this.byMember.has(p.key)) {
      this.game.toast(s, 'Bạn đã ở trong một thị trấn', 'error');
      return;
    }
    if (t.members.length >= TOWN_MAX_MEMBERS) {
      this.game.toast(s, 'Thị trấn đã đủ thành viên', 'error');
      return;
    }
    for (const [id, inv] of this.invites) if (inv.targetKey === p.key) this.invites.delete(id);
    t.members.push(p.key);
    this.byMember.set(p.key, t);
    this.sendTown(t);
    this.rebroadcastCore(p.key);
    this.townChat(t, `${p.display} đã gia nhập thị trấn`);
    log(`${p.name} joined town "${t.name}"`);
  }

  handleDecline(s: Session, p: Player, m: Msg): void {
    const invite = typeof m.id === 'string' ? this.invites.get(m.id) : undefined;
    if (!invite || invite.targetKey !== p.key) return;
    this.invites.delete(invite.id);
    const t = this.towns.get(invite.townId);
    const mayor = t && this.game.sessionOf(t.mayorKey);
    if (mayor) this.game.toast(mayor, `${p.display} đã từ chối lời mời vào thị trấn`);
  }

  handleLeave(s: Session, p: Player): void {
    const t = this.byMember.get(p.key);
    if (!t) {
      this.game.toast(s, 'Bạn chưa ở trong thị trấn nào', 'error');
      return;
    }
    this.removeMember(t, p.key, `${p.display} đã rời thị trấn`);
    this.game.toast(s, `Bạn đã rời thị trấn ${t.name}`);
  }

  handleKick(s: Session, p: Player, m: Msg): void {
    const t = this.byMember.get(p.key);
    if (!t || t.mayorKey !== p.key) {
      this.game.toast(s, 'Chỉ thị trưởng mới có thể mời thành viên ra', 'error');
      return;
    }
    const targetKey = cleanName(m.name).toLowerCase();
    if (!t.members.includes(targetKey) || targetKey === p.key) {
      this.game.toast(s, 'Người này không phải thành viên của thị trấn', 'error');
      return;
    }
    const targetName = this.nameOf(targetKey);
    this.removeMember(t, targetKey, `${targetName} đã bị mời ra khỏi thị trấn`);
    const target = this.game.sessionOf(targetKey);
    if (target) this.game.toast(target, `Bạn đã bị mời ra khỏi thị trấn ${t.name}`, 'error');
  }

  /** Removes a member; hands the town to the oldest member if the mayor left; deletes empty towns. */
  private removeMember(t: Town, key: string, note: string): void {
    t.members = t.members.filter((k) => k !== key);
    this.byMember.delete(key);
    this.game.sendToKeys([key], { t: 'town', town: null });
    this.rebroadcastCore(key);
    if (!t.members.length) {
      this.towns.delete(t.id);
      for (const [id, inv] of this.invites) if (inv.townId === t.id) this.invites.delete(id);
      log(`Town "${t.name}" disbanded`);
    } else {
      if (t.mayorKey === key) {
        t.mayorKey = t.members[0];
        note += `. ${this.nameOf(t.mayorKey)} là thị trưởng mới`;
      }
      this.sendTown(t);
      this.townChat(t, note);
      log(`${note} (${t.name})`);
    }
    checkChestViewers(this.game); // access to each other's chests may be gone
  }
}
