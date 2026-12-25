/**
 * NPC dialog (rework phase 7, shared/npcSocial.ts): portrait beside who they are and how close you are, what they say, then
 * quests, services (workshop, training, classes, ferry), talk topics, gift, favors and courting. Modes: the main list, the gift
 * picker, the class comparison of an instructor, and a date (npcDialog.date: only the scene, the line and three replies, keys 1–3).
 * The server decides everything; every action is answered by a new npcDialog.
 */
import {
  ASCENSION,
  AWAKEN_LEVEL,
  BASIC_CLASSES,
  CLASSES,
  CONFESS_ITEM,
  FACTIONS,
  RACES,
  repRank,
  BREAKUP_LEVEL,
  DATE_PLANS,
  datePlace,
  DATE_SCENES,
  GIFT_POINTS,
  GIFT_TASTES,
  ITEMS,
  NPC_HELP_ITEMS,
  NPC_ROLES,
  NPC_STATES,
  NPC_TOPICS,
  NPC_TRAITS,
  NPC_WORKSHOPS,
  PROMISE_ITEM,
  QUEST_MAX_ACTIVE,
  REL_GAIN,
  REL_LEVELS,
  ROMANCE,
  STAGE_NAMES,
  STATIONS,
  ZONES,
  countItem,
  evolutionStatus,
  npcPersona,
  relDiscount,
  relLevel,
} from '../../../shared/index';
import type { C2S, DatePlanId, EvolutionStatus, GiftTaste, ItemId, NpcAct, NpcLive, NpcMood, NpcTopic, QuestView, S2C, SelfState, Slot, SocialEntry } from '../../../shared/index';
import { helpItem } from '../game/npcs';
import { el } from '../util/dom';
import { evolutionCtx } from './classPath';
import { setItemIcon } from './itemCard';
import { itemTip } from './items';
import { Panel } from './panel';
import { npcPortrait } from './portrait';
import { emblem, priceText } from './peoples';
import { questGoalText, questProgress, questRewardText, turnInIds, turnInName } from './quests';
import './social.css';
import { bindTip } from './tooltip';

export type NpcDialog = Extract<S2C, { t: 'npcDialog' }>;
type Service = NpcDialog['services'][number];

export interface NpcDeps {
  me(): SelfState;
  /** Live hp / activity (null = not in view). */
  live(id: string): NpcLive | null;
  /** C2S npcHelp: treat the wound with an item from the bag. */
  help(id: string): void;
  accept(id: string): void;
  turnIn(id: string): void;
  service(npc: string, id: 'heal' | 'reveal' | 'shop' | 'smith' | 'workshop' | 'train' | 'side'): void;
  send(m: C2S): void;
  night(): boolean;
  /** The class tree, on one class or ascension. */
  openTree(id?: string): void;
  /** The rented workshop of this NPC (already paid). */
  openWorkshop(): void;
  /** Party quests of a quest giver (party.ts): offers or the running one; null = no party. */
  partyQuests(): { n: number; running: string | null } | null;
  openParty(): void;
}

const ACT_TEXT: Partial<Record<NpcAct, string>> = {
  hammer: 'Đang gõ búa', farm: 'Đang làm ruộng', carry: 'Đang khuân đồ', sit: 'Đang ngồi nghỉ', sleep: 'Đang ngủ', cast: 'Đang làm phép', talk: 'Đang tán gẫu', read: 'Đang đọc sổ sách', tend: 'Đang bận tay', eat: 'Đang ăn', attack: 'Đang chiến đấu', shoot: 'Đang bắn cung',
};
/** What the NPC is doing, in words ('TRADE' = with you). */
function activityText(l: NpcLive): string {
  if (l.act === 'sit' && (l.st === 'ALERT' || l.st === 'FLEE')) return 'Đang trú ẩn';
  if (l.st === 'HEAL') return 'Đang cứu chữa';
  return (l.act && ACT_TEXT[l.act]) || NPC_STATES[l.st]?.name || '';
}

/** Longest a pressed action stays locked when no answer comes. */
const BUSY_MS = 1500;
const COIN = ITEMS.coin.icon;

/** What can be offered as a gift: plain bag items (no coins, tools, equipment, bound things; same rule as server/src/social.ts). */
export function giftable(s: Slot | null | undefined): s is Slot {
  if (!s || s.item === 'coin' || s.item === PROMISE_ITEM) return false;
  const d = ITEMS[s.item];
  return !!d && !d.bound && d.maxStack > 1 && d.kind !== 'gear' && d.kind !== 'tool' && d.kind !== 'weapon';
}

// ---------------------------------------------------------------- relationship widgets (also the social panel)

/** "🧡 Bạn bè" + bar to the next level + "132 / 240". */
export function relBar(points: number, cls = ''): HTMLElement {
  const l = relLevel(points);
  const d = REL_LEVELS[l];
  const next = REL_LEVELS[l + 1];
  const fill = el('i');
  fill.style.width = `${next ? Math.max(2, Math.min(100, ((points - d.at) / (next.at - d.at)) * 100)) : 100}%`;
  const root = el('div', { class: `rel-bar rel-${l} ${cls}` }, [
    el('b', { text: `${d.icon} ${d.name}` }),
    el('span', { class: 'rel-track' }, [fill]),
    el('small', { text: next ? `${points}/${next.at}` : `${points}` }),
  ]);
  bindTip(root, () => ({
    title: `${d.icon} ${d.name}`,
    lines: [d.discount ? `Giảm ${Math.round(d.discount * 100)}% giá dịch vụ của người này` : 'Chưa được giảm giá', ...(next ? [`Còn ${next.at - points} điểm tới ${next.icon} ${next.name}`] : ['Thân nhất rồi'])],
  }));
  return root;
}
export function romanceBadge(e: SocialEntry): HTMLElement | null {
  if (!e.romance) return null;
  const r = ROMANCE[e.romance];
  return el('span', { class: `rel-love ${e.romance}`, text: `${r.icon} ${r.name}${e.dates ? ` · ${e.dates} buổi hẹn` : ''}` });
}
const TASTE_ORDER: GiftTaste[] = ['love', 'like', 'neutral', 'dislike'];
/** Learnt tastes, best first: "😍 Bó hoa". */
export function tasteChips(e: SocialEntry): HTMLElement[] {
  return (Object.entries(e.tastes) as [ItemId, GiftTaste][])
    .filter(([i]) => ITEMS[i])
    .sort((a, b) => TASTE_ORDER.indexOf(a[1]) - TASTE_ORDER.indexOf(b[1]))
    .map(([i, t]) => {
      const c = el('span', { class: `taste t-${t}`, text: `${GIFT_TASTES[t].icon} ${ITEMS[i].icon} ${ITEMS[i].name}` });
      c.title = GIFT_TASTES[t].name;
      return c;
    });
}

// ---------------------------------------------------------------- instructor: the next branches side by side

function branchCard(id: string, icon: string, name: string, role: string, style: string, mech: { icon: string; name: string; desc: string }, color: string, s: EvolutionStatus | null, onPick: () => void): HTMLElement {
  const lack = s?.needs.filter((n) => !n.ok) ?? [];
  const card = el('button', { class: `br-card${s?.ok ? ' ok' : ''}`, type: 'button', onclick: onPick }, [
    el('span', { class: 'br-head' }, [el('span', { class: 'br-ico', text: icon }), el('b', { text: name }), el('small', { text: role })]),
    el('span', { class: 'br-style', text: style }),
    el('span', { class: 'br-mech' }, [el('b', { text: `${mech.icon} ${mech.name}: ` }), mech.desc]),
    s ? el('span', { class: 'br-need' }, s.ok ? [el('em', { class: 'ok', text: '✨ Đủ điều kiện' })] : lack.map((n) => el('em', { text: `✘ ${n.icon} ${n.text}${n.want > 1 && n.kind !== 'level' ? ` ${n.have}/${n.want}` : ''}` }))) : null,
  ]);
  card.dataset.id = id;
  card.style.setProperty('--cls', color);
  return card;
}

/** The player's possible next steps, or the awakening explained for a Survivor. */
export function classComparison(me: SelfState, openTree: (id?: string) => void): HTMLElement {
  const v = evolutionCtx(me);
  const basic = (id: (typeof BASIC_CLASSES)[number]): HTMLElement => {
    const c = CLASSES[id];
    return branchCard(id, c.icon, c.name, c.role, c.desc, c.resource ?? c.passive, c.color, null, () => openTree(id));
  };
  if (!v.line.length) {
    return el('div', { class: 'br' }, [
      el('p', { class: 'br-lead', text: me.awakenReady || v.level >= AWAKEN_LEVEL
        ? 'Bạn đã sẵn sàng thức tỉnh. Chọn một trong năm lớp, rồi tự tay quay bậc lớp và thiên phú. Mỗi người chỉ đi một đường, không quay lại được, nên xem kỹ trước.'
        : `Tới cấp ${AWAKEN_LEVEL} bạn sẽ thức tỉnh: chọn một trong năm lớp cơ bản và quay bậc lớp. Bạn đang cấp ${v.level}. Cứ săn quái, thu thập và làm nhiệm vụ là tới.` }),
      el('div', { class: 'br-grid' }, BASIC_CLASSES.map(basic)),
    ]);
  }
  const next = evolutionStatus(v);
  if (!next.length) return el('p', { class: 'br-lead', text: 'Bạn đã đi hết con đường của mình. Tôi không còn gì để dạy nữa.' });
  const last = CLASSES[v.line[v.line.length - 1]];
  const cards = [...next].sort((a, b) => Number(a.secret) - Number(b.secret)).map((s) => {
    const { id } = s.choice;
    if (s.secret) return branchCard(id, '❔', '???', 'Nhánh ẩn', CLASSES[id].hint ?? 'Chưa ai kể về con đường này.', { icon: '🔒', name: 'Bí mật', desc: 'hiện ra khi bạn tới gần' }, '#9a90a8', null, () => openTree(id));
    const c = CLASSES[id];
    if (c) return branchCard(id, c.icon, c.name, c.role, c.desc, c.resource ?? c.passive, c.color, s, () => openTree(id));
    const a = ASCENSION[id];
    return branchCard(id, a.icon, `${a.title} ${last.name}`, a.name, a.desc, a.passive, '#e8c060', s, () => openTree(id));
  });
  const stage = CLASSES[next[0].choice.id]?.stage ?? ASCENSION[next[0].choice.id]?.stage;
  return el('div', { class: 'br' }, [
    el('p', { class: 'br-lead', text: `Từ ${last.icon} ${last.name}, bước kế tiếp là ${STAGE_NAMES[stage]}. Chỉ đi được một nhánh; bấm vào một nhánh để xem đủ kỹ năng.` }),
    el('div', { class: 'br-grid' }, cards),
  ]);
}

// ---------------------------------------------------------------- panel

type Ask = 'confess' | 'promise' | 'breakup';

export class NpcPanel extends Panel {
  private readonly face = el('div', { class: 'npc-face' });
  private readonly info = el('div', { class: 'npc-info' });
  private readonly vital = el('div', { class: 'npc-vital' });
  private readonly say = el('div', { class: 'npc-say' });
  private readonly main = el('div', { class: 'npc-main' });
  private readonly title: HTMLElement | null;
  private vitalSig = '';
  private faceSig = '';
  private dlg: NpcDialog | null = null;
  private sig = '';
  private mode: 'main' | 'gift' | 'classes' = 'main';
  private ask: Ask | null = null;
  private pick: ItemId | null = null;
  private busyTill = 0;
  private busyTimer = 0;

  constructor(
    private readonly deps: NpcDeps,
    onClose: () => void,
  ) {
    super('💬 Trò chuyện', 'panel-npc', onClose);
    this.title = this.root.querySelector('.panel-title');
    this.body.append(this.face, this.info, this.say, this.main);
  }

  /** The NPC this dialog is for (null when closed). */
  get npcId(): string | null {
    return this.isOpen && this.dlg ? this.dlg.npc : null;
  }

  setDialog(d: NpcDialog): void {
    const was = this.dlg;
    const same = this.isOpen && was?.npc === d.npc;
    if (!same || d.date) this.mode = 'main';
    // A gift was just given: back to the list, where the reaction and the points show.
    if (this.mode === 'gift' && !d.actions.gift.ok) this.mode = 'main';
    this.ask = null;
    this.busyTill = 0;
    this.dlg = d;
    this.sig = '';
    if (!same || !!was?.date !== !!d.date) this.main.scrollTop = 0;
    if (d.gain) this.float(d.gain);
  }

  override hide(): void {
    super.hide();
    this.mode = 'main';
    this.ask = null;
    for (const n of this.face.querySelectorAll('.npc-gain')) n.remove();
  }

  /** Digit keys while a date scene waits for a reply (true = used; the hotbar must not get it). */
  replyKey(n: number): boolean {
    if (!this.isOpen || !this.dlg?.date) return false;
    if (n >= 1 && n <= this.dlg.date.replies.length) this.reply(n - 1);
    return true;
  }

  private reply(choice: number): void {
    const d = this.dlg;
    if (!d?.date) return;
    this.act({ t: 'npcDateAnswer', npc: d.npc, step: d.date.step, choice });
  }

  /** Sends one action and locks the buttons until its dialog comes back. */
  private act(m: C2S): void {
    if (this.busy) return;
    this.busyTill = performance.now() + BUSY_MS;
    this.deps.send(m);
    this.refresh(true);
    window.clearTimeout(this.busyTimer);
    this.busyTimer = window.setTimeout(() => this.refresh(true), BUSY_MS + 30);
  }

  private get busy(): boolean {
    return performance.now() < this.busyTill;
  }

  /** "+12 ❤" rising over the portrait. */
  private float(gain: number): void {
    const n = el('div', { class: `npc-gain${gain < 0 ? ' bad' : ''}`, text: gain < 0 ? `−${-gain} 💔` : `+${gain} ❤️` });
    for (const o of this.face.querySelectorAll('.npc-gain')) o.remove();
    this.face.append(n);
    window.setTimeout(() => n.remove(), 1900);
  }

  private setFace(d: NpcDialog): void {
    const mood: NpcMood = d.mood;
    const sig = `${d.npc}|${mood}`;
    if (sig === this.faceSig) return;
    this.faceSig = sig;
    this.face.querySelector('canvas')?.remove();
    this.face.prepend(npcPortrait({ id: d.npc, name: d.name, role: d.role, look: d.look, mood, race: d.race, g: d.g, ages: d.ages }, 176));
  }

  override refresh(force = false): void {
    if (!this.isOpen || !this.dlg) return;
    const d = this.dlg;
    const me = this.deps.me();
    this.refreshVital(d.npc, me, force);
    const pass = me.workshop?.npc === d.npc ? Math.ceil(me.workshop.sec / 60) : 0;
    const sig = `${this.mode}|${this.ask}|${this.pick}|${this.busy}|${pass}|${this.deps.night()}|${me.level}|${me.line?.join()}|${me.asc?.join()}|${me.awakenReady}|${me.mastery?.level}|${JSON.stringify(me.trial ?? {})}|${JSON.stringify(me.quests ?? [])}|${me.inv.map((s) => (s ? `${s.item}${s.qty}` : '')).join(',')}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const role = NPC_ROLES[d.role];
    if (this.title) this.title.textContent = `${role?.icon ?? '💬'} ${d.name}`;
    this.setFace(d);
    const date = d.date;
    this.root.classList.toggle('npc-date', !!date);
    this.root.classList.toggle('npc-busy', this.busy);
    this.renderInfo(d);
    this.say.replaceChildren(...(date ? [el('div', { class: 'npc-scene', text: date.scene })] : []), el('div', { text: `“${d.text}”` }));
    const top = this.main.scrollTop;
    this.main.replaceChildren(...(date ? this.dateView(date) : this.mode === 'gift' ? this.giftView(d, me) : this.mode === 'classes' ? this.classView(me) : this.sections(d, me, pass)).filter((n): n is HTMLElement => !!n));
    this.main.scrollTop = top;
  }

  private renderInfo(d: NpcDialog): void {
    const p = npcPersona({ id: d.npc, name: d.name, role: d.role, race: d.race, g: d.g, ages: d.ages });
    const t = NPC_TRAITS[p.trait];
    const trait = el('span', { class: 'npc-trait', text: `${t.icon} ${t.name}` });
    bindTip(trait, () => ({ title: `${t.icon} ${t.name}`, lines: [t.desc] }));
    const zone = ZONES[d.social.zone];
    this.info.replaceChildren(...[
      el('div', { class: 'npc-name', text: d.name }),
      el('div', { class: 'npc-where', text: `${d.title ?? NPC_ROLES[d.role]?.name ?? ''} · ${d.social.locName}${zone ? ` · ${zone.icon} ${zone.name}` : ''}` }),
      this.people(d),
      el('div', { class: 'npc-who' }, [`${p.age} tuổi`, trait, romanceBadge(d.social)]),
      relBar(d.social.points),
      this.vital,
    ].filter((n): n is HTMLElement => !!n));
  }

  /** Their race and the people they belong to, with the player's standing there. */
  private people(d: NpcDialog): HTMLElement | null {
    const race = d.race ? RACES[d.race] : null;
    if (!race && !d.faction) return null;
    const rank = d.faction ? repRank(d.rep ?? 0) : null;
    const row = el('div', { class: 'npc-people' }, [
      race ? el('span', { text: `${race.icon} ${race.name}` }) : null,
      d.faction ? el('span', { class: 'npc-faction' }, [emblem(d.faction, 'small'), FACTIONS[d.faction].name]) : null,
      rank ? el('span', { class: `npc-rank r-${rank.id}`, text: `${rank.icon} ${rank.name} · ${priceText(rank)}` }) : null,
    ]);
    if (d.faction && rank) bindTip(row, () => ({ title: `${FACTIONS[d.faction!].icon} ${FACTIONS[d.faction!].name}`, lines: [`Danh tiếng của bạn: ${Math.round(d.rep ?? 0)}`, `${rank.icon} ${rank.name}: ${priceText(rank)}`, 'Xem đủ các tộc ở bảng Các tộc ([[peoples]]).'] }));
    return row;
  }

  /** An envoy outside the gate: gifts for the people that keep better standing. */
  private tribute(d: NpcDialog, me: SelfState): HTMLElement | null {
    const t = d.tribute;
    if (!t || !d.faction) return null;
    const it = ITEMS[t.item];
    const have = countItem(me.inv, t.item);
    return this.sec('🕊️ Sứ giả', FACTIONS[d.faction].name, [
      this.btn(it.icon, `Dâng ${t.count} ${it.name}`, { note: `danh tiếng +${t.points}`, why: t.why ?? (have < t.count ? `Cần ${t.count}, bạn có ${have}` : undefined), tag: `+${t.points}`, on: () => this.act({ t: 'npcTribute', npc: d.npc }) }),
    ]);
  }

  /** hp bar, current activity, and the first-aid button while the NPC is hurt. */
  private refreshVital(id: string, me: SelfState, force: boolean): void {
    const l = this.deps.live(id);
    const it = helpItem(me.inv);
    const pct = l ? Math.max(0, Math.min(100, Math.round((l.hp / Math.max(1, l.maxHp)) * 100))) : 100;
    const sig = l ? `${pct}|${activityText(l)}|${it?.item}` : '';
    if (!force && sig === this.vitalSig) return;
    this.vitalSig = sig;
    if (!l) {
      this.vital.replaceChildren();
      return;
    }
    const fill = el('div', {});
    fill.style.width = `${pct}%`;
    const kids: HTMLElement[] = [el('div', { class: `npc-hp${pct < 50 ? ' low' : ''}`, title: `Máu ${Math.min(l.maxHp, Math.ceil(l.hp))}/${l.maxHp}` }, [fill]), el('span', { class: 'muted', text: `${Math.min(l.maxHp, Math.ceil(l.hp))}/${l.maxHp} máu · ${activityText(l)}` })];
    if (pct < 100) {
      const first = ITEMS[NPC_HELP_ITEMS[0].item];
      kids.push(el('button', {
        class: 'btn btn-small npc-help',
        disabled: !it,
        text: it ? `Băng bó · ${ITEMS[it.item].icon} ${ITEMS[it.item].name}` : `Cần ${first.icon} ${first.name}`,
        onclick: () => this.deps.help(id),
      }));
    }
    this.vital.replaceChildren(...kids);
  }

  // ---------------------------------------------------------------- the main list

  private sec(title: string, note: string, kids: (HTMLElement | null)[]): HTMLElement {
    return el('section', { class: 'npc-sec' }, [el('h4', {}, [title, note ? el('small', { text: note }) : null]), ...kids]);
  }

  /** One action: label, small note under it; `why` = disabled with the reason in view. */
  private btn(icon: string, label: string, o: { note?: string; why?: string; cls?: string; tag?: string; on: () => void }): HTMLElement {
    return el('button', { class: `npc-act ${o.cls ?? ''}`, type: 'button', disabled: !!o.why || this.busy, title: o.why, onclick: o.on }, [
      el('span', { class: 'na-ico', text: icon }),
      el('span', { class: 'na-text' }, [el('b', { text: label }), o.why ? el('small', { class: 'na-why', text: o.why }) : o.note ? el('small', { text: o.note }) : null]),
      o.tag ? el('span', { class: 'na-tag', text: o.tag }) : null,
    ]);
  }

  private sections(d: NpcDialog, me: SelfState, pass: number): (HTMLElement | null)[] {
    const activeN = (me.quests ?? []).filter((q) => !q.free).length;
    const off = relDiscount(d.social.points);
    const talk = d.actions.topics.map((t) => this.topicBtn(d.npc, t.id, !!t.fresh));
    const pq = d.role === 'quest' ? this.deps.partyQuests() : null;
    return [
      this.tribute(d, me),
      d.quests.length ? this.sec('📜 Nhiệm vụ', '', d.quests.map((q) => this.questRow(q, me, activeN, d.npc))) : null,
      pq && (pq.n || pq.running)
        ? this.sec('🚩 Nhiệm vụ nhóm', 'cho cả tổ đội', [this.btn('🚩', pq.running ? 'Xem nhiệm vụ đang làm' : 'Xem việc cho tổ đội', { note: pq.running ?? `${pq.n} việc đang chờ`, on: () => this.deps.openParty() })])
        : null,
      d.services.length ? this.sec('🤝 Dịch vụ', off ? `bớt ${Math.round(off * 100)}% vì là ${REL_LEVELS[relLevel(d.social.points)].name.toLowerCase()}` : '', [el('div', { class: 'npc-grid' }, d.services.map((s) => this.serviceBtn(d, s, me, pass)))]) : null,
      d.ferry?.length ? this.sec('⚓ Đi thuyền', 'tới bến khác ngay', [el('div', { class: 'npc-grid' }, d.ferry.map((f) => this.ferryBtn(d.npc, f, me)))]) : null,
      talk.length ? this.sec('💬 Trò chuyện', '', [el('div', { class: 'npc-chips' }, talk)]) : null,
      // People on the way (caravans, border patrols) have no time for gifts.
      /^(cv|sk)\d/.test(d.npc) ? null : this.closeness(d, me),
    ];
  }

  private topicBtn(npc: string, id: NpcTopic, fresh: boolean): HTMLElement {
    const t = NPC_TOPICS[id];
    return el('button', { class: `npc-chip${fresh ? ' fresh' : ''}`, type: 'button', disabled: this.busy, title: fresh ? `Hôm nay chưa hỏi: +${REL_GAIN.topic} điểm thân thiết` : '', onclick: () => this.act({ t: 'npcTopic', npc, topic: id }) }, [
      `${t.icon} ${t.label}`,
      fresh ? el('i', { text: `+${REL_GAIN.topic}` }) : null,
    ]);
  }

  private serviceBtn(d: NpcDialog, s: Service, me: SelfState, pass: number): HTMLElement {
    // The server's label brings its own icon.
    const label = s.id === 'smith' ? '⚒️ Sửa đồ, rèn thuê, nâng cấp' : s.label;
    const m = /^(\p{Extended_Pictographic}\uFE0F?)\s*(.*)$/u.exec(label);
    const icon = m?.[1] ?? '🔹';
    const text = m?.[2] ?? label;
    if (s.id === 'workshop') {
      const w = NPC_WORKSHOPS[d.role];
      const st = w ? STATIONS[w.station] : null;
      if (pass > 0) return this.btn(st?.icon ?? icon, `Vào ${st?.name ?? 'xưởng'}`, { note: `Đang được dùng, còn ${pass} phút`, cls: 'main', on: () => this.deps.openWorkshop() });
    }
    const coins = countItem(me.inv, 'coin');
    const poor = s.cost !== undefined && coins < s.cost ? `Cần ${s.cost} xu, bạn có ${coins}` : '';
    const free = s.id === 'workshop' && !s.cost;
    return this.btn(icon, text, {
      why: s.closed || poor || undefined,
      tag: s.closed ? undefined : free ? 'miễn phí' : s.cost ? `${COIN} ${s.cost}` : undefined,
      cls: `svc-${s.id}`,
      on: () => {
        if (s.id === 'classes') this.setMode('classes');
        else if (s.id === 'shop' || s.id === 'smith') this.deps.service(d.npc, s.id);
        else {
          if (this.busy) return;
          this.busyTill = performance.now() + BUSY_MS;
          this.deps.service(d.npc, s.id);
          this.refresh(true);
          window.clearTimeout(this.busyTimer);
          this.busyTimer = window.setTimeout(() => this.refresh(true), BUSY_MS + 30);
        }
      },
    });
  }

  private ferryBtn(npc: string, f: NonNullable<NpcDialog['ferry']>[number], me: SelfState): HTMLElement {
    const z = ZONES[f.zone];
    const coins = countItem(me.inv, 'coin');
    const why = f.why ?? (coins < f.cost ? `Cần ${f.cost} xu, bạn có ${coins}` : undefined);
    return this.btn(z?.icon ?? '⚓', f.name, { note: z?.name, why, tag: `${COIN} ${f.cost}`, on: () => this.act({ t: 'npcFerry', npc, to: f.loc }) });
  }

  /** Gift, favors, courting and dates. */
  private closeness(d: NpcDialog, me: SelfState): HTMLElement {
    const a = d.actions;
    const s = d.social;
    const npc = d.npc;
    const kids: (HTMLElement | null)[] = [];
    if (this.ask) kids.push(this.askBox(d, this.ask));
    const grid: HTMLElement[] = [];
    grid.push(this.btn('🎁', 'Tặng quà', { note: 'mỗi ngày một món', why: a.gift.ok ? undefined : a.gift.why ?? 'Hôm nay tặng rồi', on: () => this.setMode('gift') }));
    if (a.keepsake) grid.push(this.btn('🎀', 'Nhận quà nhỏ', { note: 'họ để dành cho bạn', why: a.keepsake.ok ? undefined : a.keepsake.why ?? 'Chưa tới ngày', on: () => this.act({ t: 'npcFavor', npc, act: 'keepsake' }) }));
    if (a.care) grid.push(this.btn('💗', 'Để họ quan tâm', { note: 'đầy máu, no lâu hơn', why: a.care.ok ? undefined : a.care.why ?? 'Hôm nay nhận rồi', on: () => this.act({ t: 'npcFavor', npc, act: 'care' }) }));
    if (a.confess) grid.push(this.btn(ITEMS[CONFESS_ITEM].icon, 'Thổ lộ', { note: `cần 1 ${ITEMS[CONFESS_ITEM].name}`, why: a.confess.ok ? undefined : a.confess.why ?? 'Chưa được', cls: 'love', on: () => this.setAsk('confess') }));
    if (a.promise) grid.push(this.btn(ITEMS[PROMISE_ITEM].icon, 'Ngỏ lời ước hẹn', { note: `cần 1 ${ITEMS[PROMISE_ITEM].name}`, why: a.promise.ok ? undefined : a.promise.why ?? 'Chưa được', cls: 'love', on: () => this.setAsk('promise') }));
    if (a.date && !a.date.ok) grid.push(this.btn('🌹', 'Hẹn hò', { why: a.date.why ?? (s.dateIn ? `Hẹn tiếp sau ${s.dateIn} ngày` : 'Chưa hẹn được'), cls: 'love', on: () => undefined }));
    kids.push(el('div', { class: 'npc-grid' }, grid));
    if (a.date?.ok) {
      kids.push(el('div', { class: 'npc-sub', text: '🌹 Rủ đi hẹn hò' }));
      kids.push(el('div', { class: 'npc-grid' }, (Object.keys(DATE_PLANS) as DatePlanId[]).map((id) => {
        const p = DATE_PLANS[id];
        const cost = Object.entries(p.cost) as [ItemId, number][];
        const lack = cost.filter(([i, n]) => countItem(me.inv, i) < n);
        const why = datePlace(id, s.zone) ?? (p.night && !this.deps.night() ? 'Chỉ đi được ban đêm' : lack.length ? `Thiếu ${lack.map(([i, n]) => `${n} ${ITEMS[i].name}`).join(', ')}` : undefined);
        return this.btn(p.icon, p.name, { note: p.desc, why, cls: 'love', tag: cost.map(([i, n]) => `${ITEMS[i].icon} ${n}`).join(' ') || undefined, on: () => this.act({ t: 'npcDate', npc, plan: id }) });
      })));
    }
    if (s.romance && this.ask !== 'breakup') kids.push(el('button', { class: 'npc-leave', type: 'button', disabled: this.busy, text: 'Quay về làm bạn…', onclick: () => this.setAsk('breakup') }));
    return this.sec('❤️ Thân thiết', '', kids);
  }

  /** Second click for a step that uses something up. */
  private askBox(d: NpcDialog, ask: Ask): HTMLElement {
    const [text, yes] = {
      confess: [`Bó hoa sẽ được trao đi (mất 1 ${ITEMS[CONFESS_ITEM].icon}). Bạn chỉ hẹn hò với một người.`, '💗 Thổ lộ'],
      promise: [`Nhẫn sẽ được trao đi (mất 1 ${ITEMS[PROMISE_ITEM].icon}).`, '💞 Trao nhẫn'],
      breakup: [`Hai người trở lại làm bạn, điểm thân thiết còn ${REL_LEVELS[BREAKUP_LEVEL].at}. Hoa và nhẫn đã tặng không lấy lại được.`, 'Chia tay'],
    }[ask] as [string, string];
    return el('div', { class: `npc-ask ${ask}` }, [
      el('p', { text }),
      el('div', {}, [
        el('button', { class: 'btn btn-small', type: 'button', text: 'Thôi', onclick: () => this.setAsk(null) }),
        el('button', { class: `btn btn-small ${ask === 'breakup' ? 'btn-danger' : 'btn-primary'} npc-yes`, type: 'button', disabled: this.busy, text: yes, onclick: () => this.act({ t: 'npcCourt', npc: d.npc, act: ask }) }),
      ]),
    ]);
  }

  private setAsk(a: Ask | null): void {
    this.ask = a;
    this.refresh(true);
    if (a) this.main.querySelector('.npc-ask')?.scrollIntoView({ block: 'nearest' });
  }

  private setMode(m: 'main' | 'gift' | 'classes'): void {
    this.mode = m;
    this.pick = null;
    this.refresh(true);
    this.main.scrollTop = m === 'main' ? this.main.scrollHeight : 0;
  }

  private back(title: string): HTMLElement {
    return el('div', { class: 'npc-back' }, [el('button', { class: 'btn btn-small', type: 'button', text: '‹ Trở lại', onclick: () => this.setMode('main') }), el('b', { text: title })]);
  }

  // ---------------------------------------------------------------- gift, classes, date

  private giftView(d: NpcDialog, me: SelfState): (HTMLElement | null)[] {
    const known = d.social.tastes;
    const by = new Map<ItemId, { slot: number; qty: number }>();
    me.inv.forEach((s, slot) => {
      if (!giftable(s)) return;
      const o = by.get(s.item);
      if (o) o.qty += s.qty;
      else by.set(s.item, { slot, qty: s.qty });
    });
    const rank = (i: ItemId): number => (known[i] ? [0, 1, 3, 4][TASTE_ORDER.indexOf(known[i]!)] : 2);
    const items = [...by].sort((a, b) => rank(a[0]) - rank(b[0]));
    if (this.pick && !by.has(this.pick)) this.pick = null;
    const pick = this.pick;
    const t = pick ? known[pick] : undefined;
    return [
      this.back('🎁 Chọn một món để tặng'),
      items.length
        ? el('div', { class: 'gift-grid' }, items.map(([item, o]) => {
            const ico = el('span', { class: 'gift-ico' });
            setItemIcon(ico, item);
            const k = known[item];
            const b = el('button', { class: `gift${pick === item ? ' sel' : ''}${k ? ` t-${k}` : ''}`, type: 'button', onclick: () => { this.pick = item; this.refresh(true); } }, [ico, el('small', { text: `${o.qty}` }), k ? el('i', { text: GIFT_TASTES[k].icon }) : null]);
            b.dataset.item = item;
            bindTip(b, () => itemTip({ item, qty: o.qty }, undefined, { noCompare: true }));
            return b;
          }))
        : el('p', { class: 'muted', text: 'Trong túi không có gì tặng được. Dụng cụ, trang bị và xu thì không tặng.' }),
      el('div', { class: 'gift-go' }, [
        el('span', { class: 'muted', text: pick ? `${ITEMS[pick].name}: ${t ? `${GIFT_TASTES[t].name} (${GIFT_POINTS[t] > 0 ? '+' : '−'}${Math.abs(GIFT_POINTS[t])})` : 'chưa biết họ có thích không'}` : 'Hỏi chuyện và để ý nghề của họ để đoán sở thích.' }),
        el('button', { class: 'btn btn-primary', type: 'button', disabled: !pick || this.busy, text: pick ? `🎁 Tặng 1 ${ITEMS[pick].name}` : '🎁 Tặng', onclick: () => pick && this.act({ t: 'npcGift', npc: d.npc, slot: by.get(pick)!.slot }) }),
      ]),
    ];
  }

  private classView(me: SelfState): (HTMLElement | null)[] {
    return [this.back('🎓 Con đường kế tiếp'), classComparison(me, (id) => this.deps.openTree(id)), el('button', { class: 'btn npc-tree', type: 'button', text: '🌳 Mở cây lớp đầy đủ', onclick: () => this.deps.openTree() })];
  }

  private dateView(date: NonNullable<NpcDialog['date']>): HTMLElement[] {
    const plan = DATE_PLANS[date.plan];
    return [
      el('div', { class: 'date-replies' }, date.replies.map((r, i) => el('button', { class: 'date-reply', type: 'button', disabled: this.busy, onclick: () => this.reply(i) }, [el('kbd', { text: String(i + 1) }), el('span', { text: r })]))),
      el('div', { class: 'date-foot' }, [el('span', { text: `${plan.icon} ${plan.name}` }), el('span', { class: 'date-dots', title: `Cảnh ${date.step}/${DATE_SCENES}` }, Array.from({ length: DATE_SCENES }, (_, i) => el('i', { class: i + 1 < date.step ? 'done' : i + 1 === date.step ? 'now' : '' })))]),
    ];
  }

  private questRow(q: QuestView, me: SelfState, activeN: number, npc: string): HTMLElement {
    const pr = questProgress(q, me);
    const done = q.status === 'ready' || (q.status === 'active' && pr.ready);
    const ready = done && turnInIds(q).includes(npc);
    const side = q.sides?.find((o) => o.npc === npc);
    let action: HTMLElement | null = null;
    if (q.status === 'offer') {
      const full = !q.free && !q.story && activeN >= QUEST_MAX_ACTIVE;
      action = el('button', { class: 'btn btn-primary btn-small', text: '✔ Nhận', disabled: full, title: full ? `Đang làm tối đa ${QUEST_MAX_ACTIVE} nhiệm vụ` : '', onclick: () => this.deps.accept(q.id) });
    } else if (ready) {
      action = el('button', { class: 'btn btn-primary btn-small npc-turnin', text: side ? '⚖️ Trao cho bên này' : '🎁 Trả nhiệm vụ', onclick: () => this.deps.turnIn(q.id) });
    }
    const need = Math.max(1, q.count);
    return el('div', { class: `npc-quest q-${ready ? 'ready' : q.status}` }, [
      el('div', { class: 'npc-quest-main' }, [
        el('div', { class: 'quest-title', text: `${q.status === 'offer' ? '❗' : ready ? '❓' : '⏳'} ${q.title}` }),
        q.saga ? el('div', { class: 'quest-saga', text: `✨ ${q.saga}` }) : null,
        el('div', { class: 'muted', text: q.text }),
        side ? el('div', { class: 'quest-side', text: `“${side.text}”` }) : null,
        el('div', { class: 'quest-goal', text: `${questGoalText(q)}${q.status === 'active' && !ready ? ` · ${done ? `gặp ${turnInName(q)}` : `${Math.min(need, pr.progress)}/${need}`}` : ''}` }),
        el('div', { class: 'quest-reward', text: `Thưởng: ${questRewardText(side ? { ...q, rep: side.rep } : q) || '—'}` }),
      ]),
      action,
    ]);
  }
}
