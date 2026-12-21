/**
 * NPCs of the atlas (2026-12-18, shared/atlas.ts "NPCs"; agent N): dialogs, services and the lists sent to a player once
 * their location is known (welcome.npcs, locationFound.npcs, S2C npcs with the per-player quest marks). Their living
 * bodies (position, hp, state, schedule, fights) are NpcAiSystem (npcAi.ts), here as `ai`; every range check uses the live
 * position, and services close while the NPC cannot give them (ai.block).
 *
 * - C2S npcTalk within NPC_TALK_RANGE (+ NPC_RANGE_SLACK): S2C npcDialog with a role-flavored line (varied by NPC and
 *   by the quest state), the NPC's quests for the player (quests.ts) and its services.
 * - Services: medic 'heal' (MEDIC_COST_PER_LEVEL × level coins: full hp, cures sick / infected / poison / bleed / burn),
 *   scout 'reveal' (SCOUT_REVEAL_COST coins: one undiscovered hidden location, preferring one with an active lair, then
 *   the nearest), trader 'shop' (the client sends traderOpen: traders.ts), smith 'smith' (the client opens the upgrade tab;
 *   nearSmith(p) allows item / gear upgrades within SMITH_RANGE).
 * - S2C npcs is re-sent when a player's marks change (checked once a second).
 */
import {
  MEDIC_COST_PER_LEVEL,
  NPC_TALK_RANGE,
  SCOUT_REVEAL_COST,
  SMITH_RANGE,
  countItem,
  removeItem,
  type NpcRole,
  type NpcState,
  type S2C,
  type StatusId,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { atlasOf, directionText, lairsOf } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import { NpcAiSystem } from './npcAi';
import { zoneOf, type Player } from './players';
import { cleanseStatus } from './status';
import { round2 } from './util';

/** Tolerance on top of NPC_TALK_RANGE for latency. */
export const NPC_RANGE_SLACK = 0.5;
const CURED: StatusId[] = ['sick', 'infected', 'poison', 'bleed', 'burn'];
const MARK_TICK_SEC = 1;

type Service = Extract<S2C, { t: 'npcDialog' }>['services'][number];

/** Dialog lines per role: idle (nothing to do), offer (has quests to give), ready (a quest to turn in). */
const LINES: Record<NpcRole, { idle: string[]; offer: string[]; ready: string[] }> = {
  trader: {
    idle: [
      'Hàng nào cũng có, miễn là bạn có xu. Thời buổi này đừng mặc cả nhiều.',
      'Tôi đi khắp các trại mua bán. Nghe nói ai sửa được cầu hay ra được đảo thì sẽ được chỉ cách đóng thuyền, nhưng bản vẽ đó tôi không bán.',
      'Gỗ, đá, đồ ăn, nước sạch... cứ xem đi. Bản vẽ thuyền thì phải giúp người ta mới có, tiền không mua được.',
    ],
    offer: ['Tôi đang cần người giúp một việc, trả công hậu.', 'Có việc cho bạn đây, làm xong tôi trả công.'],
    ready: ['Xong rồi à? Lại đây nhận công.', 'Bạn làm nhanh thật. Đây là phần của bạn.'],
  },
  quest: {
    idle: ['Cảm ơn đã ghé qua. Hiện tôi chưa có việc gì cần nhờ.', 'Ngoài kia ngày càng nguy hiểm. Cẩn thận nhé.', 'Nếu thấy ai cần giúp, hãy chỉ họ tới đây.'],
    offer: ['Bạn trông đáng tin. Tôi có việc muốn nhờ.', 'Chúng tôi đang gặp khó, bạn giúp được không?', 'Có vài việc ở quanh đây chưa ai dám làm.'],
    ready: ['Bạn đã làm được rồi! Cả trại nợ bạn một lần.', 'Tin tốt đấy. Đây, phần thưởng của bạn.'],
  },
  medic: {
    idle: [
      'Bị thương, sốt hay trúng độc thì tới đây. Tôi lấy ít xu để mua thuốc thôi.',
      'Nhớ lọc nước trước khi uống. Nửa số bệnh nhân của tôi là do nước bẩn.',
      'Vết cắn mà để lâu sẽ nhiễm trùng. Đừng chủ quan.',
    ],
    offer: ['Thuốc men sắp cạn rồi. Bạn giúp tôi một việc được không?'],
    ready: ['Cảm ơn, có cái này tôi cứu thêm được vài người.'],
  },
  smith: {
    idle: [
      'Đồ của bạn cần rèn lại à? Đứng gần lò, tôi chỉ cho.',
      'Quặng sắt trên núi tốt lắm, có thì mang tới đây mà rèn.',
      'Một món đồ tốt cứu mạng bạn nhiều hơn mười lọ thuốc.',
    ],
    offer: ['Lò rèn thiếu nguyên liệu. Giúp tôi nhé?'],
    ready: ['Tốt lắm. Lò lại đỏ lửa rồi, đây là công của bạn.'],
  },
  scout: {
    idle: [
      'Tôi biết vài chỗ không có trên bản đồ của bạn. Trả ít xu, tôi chỉ cho.',
      'Đi đường lớn thì an toàn hơn. Đường tắt qua núi toàn ổ quái.',
      'Sông sâu không lội được, phải tìm chỗ nước nông hoặc cầu.',
    ],
    offer: ['Tôi phát hiện vài thứ đáng ngờ, cần người đi kiểm tra.'],
    ready: ['Đúng như tôi nghĩ. Cảm ơn, đây là phần của bạn.'],
  },
  radio: {
    idle: [
      'Máy phát vẫn chạy mỗi giờ. Chỉ cần còn một người nghe thấy là đủ.',
      'Đêm qua tín hiệu lạ lại vang lên, đều đặn như nhịp tim.',
      'Tôi đã nghe đủ chuyện qua cái loa này để biết mọi thứ bắt đầu từ phòng thí nghiệm.',
    ],
    offer: ['Có một tín hiệu tôi không giải mã được. Tôi cần người đi tìm nguồn của nó.', 'Bạn có muốn biết chuyện gì đã thật sự xảy ra không?'],
    ready: ['Bạn tìm được gì rồi? Kể tôi nghe đi.', 'Vậy là tín hiệu không nói dối. Đây, cầm lấy.'],
  },
  elder: {
    idle: [
      'Hồi trước làng này đông vui lắm. Giờ chỉ còn ít người giữ lửa.',
      'Người ta bảo mọi chuyện bắt đầu từ nước. Tôi thì tin là từ lòng tham.',
      'Ai đi qua đây cũng là khách. Nghỉ chân một lát đi.',
    ],
    offer: ['Làng cần người giúp. Tôi già rồi, không tự làm được.', 'Con giúp làng một việc nhé?'],
    ready: ['Cả làng cảm ơn con. Đây là chút lòng thành.'],
  },
  guard: {
    idle: [
      'Đêm nào chúng cũng mò tới. Ai cầm được vũ khí thì đứng cạnh chúng tôi.',
      'Thấy rào chắn hư thì sửa giúp một tay, nó cứu mạng cả khu này.',
      'Nghe chuông báo thì tránh vào nhà, hoặc ra cổng với chúng tôi.',
    ],
    offer: ['Tôi không bỏ gác được. Bạn đi giúp một việc nhé?'],
    ready: ['Làm tốt lắm. Đây là phần của bạn.'],
  },
  hunter: {
    idle: ['Sói đi theo bầy. Bắn con đầu đàn trước.', 'Đi săn thì đi ngược gió, và về trước khi trời tối.', 'Tối tôi lên canh cùng lính gác, cung tên vẫn hữu dụng hơn miệng lưỡi.'],
    offer: ['Có con thú tôi theo dấu mãi chưa được. Bạn giúp nhé?'],
    ready: ['Tay nghề khá đấy. Phần của bạn đây.'],
  },
  farmer: {
    idle: ['Đất ở đây còn tốt, chỉ thiếu nước sạch với phân bón.', 'Trồng khoai lâu hơn cà rốt nhưng no bụng hơn.', 'Trời tối là tôi vào nhà khóa cửa, đừng gọi.'],
    offer: ['Ruộng thiếu người quá. Giúp tôi một việc nhé?'],
    ready: ['Nhờ bạn mà mùa này đỡ lo. Cầm lấy này.'],
  },
  engineer: {
    idle: ['Quái vừa đi là tôi đi vá rào. Ngày nào cũng vậy.', 'Có gỗ, có đá thì cứ tự tay sửa rào chắn, không cần hỏi tôi.', 'Lò rèn với trạm xá mà sập thì cả khu này đứng hình.'],
    offer: ['Tôi cần vật liệu và một đôi tay. Bạn giúp nhé?'],
    ready: ['Chuẩn rồi, lắp vào là chạy. Công của bạn đây.'],
  },
  innkeeper: {
    idle: ['Ngồi nghỉ chân đi, ngoài kia không có chỗ nào ấm như ở đây đâu.', 'Khách nào ghé cũng kể một chuyện ma. Tiếc là toàn chuyện thật.', 'Đêm xuống thì đừng ra đường, nghe tôi đi.'],
    offer: ['Quán đang thiếu vài thứ, bạn giúp tôi nhé?'],
    ready: ['Cảm ơn nhiều! Bữa sau ghé tôi đãi.'],
  },
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export class NpcSystem {
  private acc = 0;
  private readonly marks = new WeakMap<Session, string>();
  /** Dialog line rotation per NPC (each talk shows the next line). */
  private readonly talkN = new Map<string, number>();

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
    return !!this.game.events?.npcHidden(n.loc);
  }

  /** Where NPC `n` stands now. */
  at(n: NpcSite): { x: number; y: number; a: number } {
    return this.ai.byId.get(n.id) ?? n;
  }

  private dist(p: Player, n: NpcSite): number {
    const at = this.at(n);
    return Math.hypot(p.x - at.x, p.y - at.y);
  }

  /** Within SMITH_RANGE of a smith NPC at work (awake, forge standing) in the open world: item / gear upgrades allowed. */
  nearSmith(p: Player): boolean {
    if (p.dungeon) return false;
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

  /** In talking range of NPC `n` (open world). */
  inRange(p: Player, n: NpcSite): boolean {
    return !p.dungeon && !this.hidden(n) && this.dist(p, n) <= NPC_TALK_RANGE + NPC_RANGE_SLACK;
  }

  state(n: NpcSite, p: Player): NpcState {
    const mark = this.game.quests.markFor(p, n.id);
    const at = this.at(n);
    return { id: n.id, name: n.name, role: n.role, x: round2(at.x), y: round2(at.y), a: round2(at.a), loc: n.loc, look: n.look, ...(mark ? { mark } : {}) };
  }

  /** NPCs of locations known to p (with p's quest marks). */
  views(p: Player): NpcState[] {
    return this.sites()
      .filter((n) => this.game.explore.knows(p, n.loc))
      .map((n) => (this.hidden(n) ? { ...this.state(n, p), gone: true as const } : this.state(n, p)));
  }

  /** The services of NPC `n`; `closed` = why it cannot give them now. */
  services(n: NpcSite, p: Player): Service[] {
    const list = this.allServices(n, p);
    const closed = list.length ? this.ai.block(n.id, true) : null;
    return closed ? list.map((v) => ({ ...v, closed })) : list;
  }

  private allServices(n: NpcSite, p: Player): Service[] {
    switch (n.role) {
      case 'trader':
        return [{ id: 'shop', label: '🛒 Mua bán' }];
      case 'medic':
        return [{ id: 'heal', label: '⚕️ Chữa trị (đầy máu, hết bệnh)', cost: MEDIC_COST_PER_LEVEL * p.level }];
      case 'smith':
        return [{ id: 'smith', label: '⚒️ Sửa đồ, rèn thuê, nâng cấp' }];
      case 'scout':
        return [{ id: 'reveal', label: '🧭 Chỉ đường tới một nơi bí mật', cost: SCOUT_REVEAL_COST }];
      default:
        return [];
    }
  }

  private line(n: NpcSite, p: Player): string {
    const qs = this.game.quests.forNpc(p, n.id);
    const set = LINES[n.role] ?? LINES.quest;
    const pool = qs.some((q) => q.status === 'ready') ? set.ready : qs.some((q) => q.status === 'offer') ? set.offer : set.idle;
    const k = this.talkN.get(n.id) ?? 0;
    this.talkN.set(n.id, k + 1);
    const text = pool[(hashStr(n.id) + k) % pool.length]!;
    const locName = atlasOf(this.game)?.locationById.get(n.loc)?.name;
    return k === 0 && locName ? `Chào ${p.display}, đây là ${locName}. ${text}` : text;
  }

  /** S2C npcDialog for p at NPC n. */
  dialog(n: NpcSite, p: Player): S2C {
    return { t: 'npcDialog', npc: n.id, name: n.name, role: n.role, text: this.line(n, p), quests: this.game.quests.forNpc(p, n.id), services: this.services(n, p) };
  }

  /** Re-sends the dialog of NPC `id` (after a quest action there). */
  refresh(s: Session, p: Player, id: string): void {
    const n = this.site(id);
    if (n && this.inRange(p, n)) this.game.send(s, this.dialog(n, p));
  }

  handleTalk(s: Session, p: Player, m: Record<string, unknown>): void {
    const n = typeof m.id === 'string' ? this.site(m.id) : undefined;
    if (!n || p.dead) return;
    if (this.hidden(n)) {
      this.game.toast(s, 'Người dân đã trốn đi: dẹp quái ở đây trước', 'error');
      return;
    }
    if (!this.inRange(p, n)) {
      this.game.toast(s, 'Lại gần hơn để nói chuyện', 'error');
      return;
    }
    if (this.refused(s, n, false)) return;
    this.ai.hold(n.id, p);
    this.game.quests.noteTalk(p, n.id);
    this.game.send(s, this.dialog(n, p));
    this.game.quests.sendList(s, p);
  }

  /** Toasts why NPC `n` cannot talk / serve now. */
  private refused(s: Session, n: NpcSite, service: boolean): boolean {
    const why = this.ai.block(n.id, service);
    if (why) this.game.toast(s, why, 'error');
    return !!why;
  }

  handleService(s: Session, p: Player, m: Record<string, unknown>): void {
    const n = typeof m.npc === 'string' ? this.site(m.npc) : undefined;
    if (!n || p.dead) return;
    if (this.hidden(n)) {
      this.game.toast(s, 'Người dân đã trốn đi: dẹp quái ở đây trước', 'error');
      return;
    }
    if (!this.inRange(p, n)) {
      this.game.toast(s, 'Lại gần hơn để nói chuyện', 'error');
      return;
    }
    if (this.refused(s, n, true)) return;
    this.ai.hold(n.id, p);
    if (m.service === 'heal' && n.role === 'medic') this.heal(s, p, n);
    else if (m.service === 'reveal' && n.role === 'scout') this.reveal(s, p, n);
  }

  private pay(s: Session, p: Player, cost: number): boolean {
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
    const cost = MEDIC_COST_PER_LEVEL * p.level;
    if (!this.pay(s, p, cost)) return;
    const healed = p.eff.maxHp - p.hp;
    p.hp = p.eff.maxHp;
    cleanseStatus(p, CURED);
    if (healed >= 1) this.game.sendNear(p.x, p.y, { t: 'fx', kind: 'heal', x: round2(p.x), y: round2(p.y), amount: Math.round(healed) }, zoneOf(p));
    this.game.toast(s, `⚕️ ${n.name} đã chữa cho bạn (−${cost} 🟡)`);
    log(`${p.name} healed by ${n.name} for ${cost} coins`);
  }

  /** Undiscovered hidden locations for p, best first: with an active lair, then nearest. */
  revealCandidates(p: Player): string[] {
    const a = atlasOf(this.game);
    if (!a) return [];
    const lairs = lairsOf(this.game);
    const activeLair = new Set(a.lairs.filter((l) => !(lairs?.isCleared?.(l.id) ?? false)).map((l) => l.loc));
    return a.locations
      .filter((l) => l.hidden && !this.game.explore.knows(p, l.id))
      .map((l) => ({ id: l.id, lair: activeLair.has(l.id) ? 0 : 1, d: Math.hypot(l.x - p.x, l.y - p.y) }))
      .sort((x, y) => x.lair - y.lair || x.d - y.d)
      .map((c) => c.id);
  }

  private reveal(s: Session, p: Player, n: NpcSite): void {
    const id = this.revealCandidates(p)[0];
    const loc = id ? atlasOf(this.game)?.locationById.get(id) : undefined;
    if (!loc) {
      this.game.toast(s, 'Tôi không còn biết nơi nào mà bạn chưa biết', 'error');
      return;
    }
    if (!this.pay(s, p, SCOUT_REVEAL_COST)) return;
    this.game.explore.reveal(p, loc.id, n.name);
    this.game.toast(s, `🧭 ${n.name}: "${loc.name}, ${directionText(this.at(n).x, this.at(n).y, loc.x, loc.y)}." (−${SCOUT_REVEAL_COST} 🟡)`);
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
      if (!s.inWorld || !p || p.dungeon) continue;
      const list = this.views(p);
      const sig = markSig(list);
      if (this.marks.get(s) === sig) continue;
      const first = !this.marks.has(s);
      this.marks.set(s, sig);
      if (!first) this.game.send(s, { t: 'npcs', list });
    }
  }

  /** Forget the mark signature of a session (a new welcome carries the full list). */
  resetSession(s: Session, p: Player): void {
    this.marks.set(s, markSig(this.views(p)));
  }
}

function markSig(list: NpcState[]): string {
  return list.map((n) => `${n.id}${n.mark ?? ''}${n.gone ? '-' : ''}`).join(',');
}
