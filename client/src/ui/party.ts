/**
 * Party tab of the player list (P; rules in shared/party.ts): invitations, members (health and place in place, once a second),
 * the leader's tools (kick, hand over, loot mode, quests), the running party quest with who gave what, and the offers of the day.
 */
import { CLASSES, PARTY_LOOT_NAME, PARTY_MAX, PARTY_QUEST_MIN, PARTY_QUEST_MIN_SHARE, PARTY_QUEST_NAME, PARTY_QUEST_PER_DAY, PARTY_RANGE, partyQuestReward, partyXpShare } from '../../../shared/index';
import type { C2S, ClassId, PartyLoot, PartyMemberView, PartyQuestDef, PartyView } from '../../../shared/index';
import { classIcon } from '../game/party';
import { el } from '../util/dom';
import './party.css';

/** Shared credit comes in fractions: at most one decimal. */
const one = (n: number): string => n.toLocaleString('vi-VN', { maximumFractionDigits: 1 });

/** An unanswered S2C partyInvite; `until` in performance.now() ms. */
export interface PartyInviteView {
  id: string;
  from: string;
  members: number;
  until: number;
}

export interface PartyDeps {
  /** Own account key. */
  me: string;
  getParty(): PartyView | null;
  getInvites(): readonly PartyInviteView[];
  answer(id: string, yes: boolean): void;
  level(): number;
  send(msg: C2S): void;
  /** To the list with the invite buttons. */
  showPlayers(): void;
}

const LOOT_HINT: Record<PartyLoot, string> = {
  killer: 'Đồ và xu của quái thường vào túi người hạ nó.',
  turns: 'Đồ và xu của quái thường chia lần lượt cho những người đang ở gần.',
};
const ARM_MS = 4000;

export class PartyTab {
  readonly root = el('div', { class: 'pt' });
  private readonly invites = el('div', { class: 'pt-invites' });
  private readonly none: HTMLElement;
  private readonly members = el('div', { class: 'pt-members' });
  private readonly loot = el('div', { class: 'pt-box' });
  private readonly quest = el('div', { class: 'pt-box' });
  private readonly foot = el('div', { class: 'pt-foot' });
  private readonly live = new Map<string, { fill: HTMLElement; hp: HTMLElement; where: HTMLElement }>();
  private sigs: Record<string, string> = {};
  /** A button that asks twice: which, and until when. */
  private armed = '';
  private armTimer = 0;

  constructor(private readonly d: PartyDeps) {
    const pct = (n: number) => `${Math.round(partyXpShare(n) * 100)}%`;
    this.none = el('div', { class: 'pt-none' }, [
      el('b', { text: 'Bạn chưa có tổ đội' }),
      el('div', { text: `Lập nhóm tối đa ${PARTY_MAX} người: chia XP (2 người mỗi người ${pct(2)}, ${PARTY_MAX} người ${pct(PARTY_MAX)}), chung công hạ quái và boss, thấy nhau trên bản đồ, làm nhiệm vụ nhóm.` }),
      el('div', {}, [el('button', { class: 'btn btn-primary', text: '➕ Chọn người để mời', onclick: () => d.showPlayers() })]),
    ]);
    this.root.append(this.invites, this.none, this.members, this.quest, this.loot, this.foot);
  }

  /** A section is rebuilt only when what it shows changed: never under a finger every second. */
  private section(id: string, host: HTMLElement, sig: string, make: () => (Node | null)[]): void {
    if (this.sigs[id] === sig) return;
    this.sigs[id] = sig;
    const kids = make().filter((n): n is Node => !!n);
    host.replaceChildren(...kids);
    host.classList.toggle('hidden', !kids.length);
  }

  private confirm(id: string, text: string, sure: string, title: string, run: () => void): HTMLElement {
    const on = this.armed === id;
    return el('button', {
      class: `btn btn-small${on ? ' btn-danger' : ' btn-ghost'}`,
      text: on ? sure : text,
      title,
      onclick: () => {
        window.clearTimeout(this.armTimer);
        if (this.armed === id) {
          this.armed = '';
          run();
        } else {
          this.armed = id;
          this.armTimer = window.setTimeout(() => {
            this.armed = '';
            this.refresh();
          }, ARM_MS);
        }
        this.refresh();
      },
    });
  }

  refresh(): void {
    const d = this.d;
    const p = d.getParty();
    const now = performance.now();
    const inv = p ? [] : d.getInvites().filter((i) => i.until > now);
    this.section('inv', this.invites, inv.map((i) => `${i.id}:${Math.ceil((i.until - now) / 1000)}`).join(), () =>
      inv.map((i) =>
        el('div', { class: 'pt-invite' }, [
          el('div', { class: 'pt-grow' }, [el('b', { text: i.from }), ` mời bạn vào tổ đội (${i.members} người) · còn ${Math.ceil((i.until - now) / 1000)} giây`]),
          el('button', { class: 'btn btn-primary btn-small', text: 'Đồng ý', onclick: () => d.answer(i.id, true) }),
          el('button', { class: 'btn btn-small', text: 'Từ chối', onclick: () => d.answer(i.id, false) }),
        ]),
      ),
    );
    this.none.classList.toggle('hidden', !!p);
    if (!p) {
      for (const [id, host] of [['mem', this.members], ['loot', this.loot], ['quest', this.quest], ['foot', this.foot]] as const) this.section(id, host, '', () => []);
      for (const h of [this.members, this.loot, this.quest, this.foot]) h.classList.add('hidden');
      return;
    }
    const lead = p.leader === d.me;
    this.section('mem', this.members, `${p.leader}|${p.members.map((m) => `${m.key}${m.name}${m.level}${m.cls}${m.online}`).join()}|${this.armed}`, () => {
      this.live.clear();
      return p.members.map((m) => this.memberRow(m, p, lead));
    });
    for (const m of p.members) this.updateLive(m);
    this.section('loot', this.loot, `${p.loot}|${lead}`, () => [
      el('div', { class: 'pt-h', text: 'Chia đồ rơi' }),
      lead
        ? el('div', { class: 'pt-seg' }, (Object.keys(PARTY_LOOT_NAME) as PartyLoot[]).map((l) => el('button', { class: `btn btn-small${p.loot === l ? ' on' : ''}`, text: PARTY_LOOT_NAME[l], onclick: () => d.send({ t: 'partyLoot', loot: l }) })))
        : el('b', { text: PARTY_LOOT_NAME[p.loot] }),
      el('div', { class: 'muted', text: `${LOOT_HINT[p.loot]} Thưởng boss, rương ổ quái và cuộn kỹ năng luôn của riêng từng người.` }),
    ]);
    this.section('quest', this.quest, `${JSON.stringify(p.quest)}|${JSON.stringify(p.offers)}|${p.paidLeft}|${lead}|${d.level()}|${this.armed}|${p.members.map((m) => m.key + m.online).join()}`, () => this.questBox(p, lead));
    this.section('foot', this.foot, this.armed, () => [
      el('div', { class: 'muted pt-grow', text: `Cùng bản đồ và cách nhau dưới ${PARTY_RANGE} ô thì chia XP và tính chung công.` }),
      this.confirm('leave', '🚪 Rời tổ đội', 'Bấm lần nữa để rời', 'Rời tổ đội', () => d.send({ t: 'partyLeave' })),
    ]);
  }

  private memberRow(m: PartyMemberView, p: PartyView, lead: boolean): HTMLElement {
    const self = m.key === this.d.me;
    const cls = m.cls ? CLASSES[m.cls as ClassId]?.name : null;
    const fill = el('i');
    const hp = el('span');
    const where = el('div', { class: 'pt-where' });
    this.live.set(m.key, { fill, hp, where });
    return el('div', { class: `pt-row${m.online ? '' : ' off'}` }, [
      el('span', { class: 'pt-ico', text: classIcon(m.cls) }),
      el('div', { class: 'pt-grow' }, [
        el('div', { class: 'pt-name' }, [m.key === p.leader ? el('span', { text: '👑', title: 'Trưởng nhóm' }) : null, el('b', { text: m.name }), self ? el('span', { class: 'muted', text: '(bạn)' }) : null, el('span', { class: 'muted', text: `Lv ${m.level}${cls ? ` · ${cls}` : ''}` })]),
        where,
      ]),
      el('div', { class: 'pt-hp' }, [fill, hp]),
      lead && !self
        ? el('div', { class: 'pt-acts' }, [
            m.online ? this.confirm(`lead:${m.key}`, '👑 Trao quyền', 'Trao thật?', `Để ${m.name} làm trưởng nhóm`, () => this.d.send({ t: 'partyLead', key: m.key })) : null,
            this.confirm(`kick:${m.key}`, '✖ Mời ra', 'Mời ra thật?', `Mời ${m.name} ra khỏi tổ đội`, () => this.d.send({ t: 'partyKick', key: m.key })),
          ])
        : null,
    ]);
  }

  private updateLive(m: PartyMemberView): void {
    const r = this.live.get(m.key);
    if (!r) return;
    const alive = m.online && !m.dead;
    r.fill.style.width = `${alive ? Math.max(0, Math.min(100, (100 * m.hp) / Math.max(1, m.maxHp))) : 0}%`;
    const hp = !m.online ? 'mất kết nối' : m.dead ? '💀 gục ngã' : `${Math.ceil(m.hp)}/${m.maxHp}`;
    if (r.hp.textContent !== hp) r.hp.textContent = hp;
    const self = m.key === this.d.me;
    const where = !m.online ? 'Còn giữ chỗ một lúc' : m.place ? `📍 ${m.place}` : self ? '' : m.together ? '✔ Ở gần bạn' : 'Ở xa bạn';
    if (r.where.textContent !== where) r.where.textContent = where;
  }

  private reward(q: PartyQuestDef): string {
    const r = partyQuestReward(q.kind, this.d.level());
    return `+${r.xp.toLocaleString('vi-VN')} XP · +${r.coins.toLocaleString('vi-VN')} 🟡 · +${r.essence} ✨ mỗi người`;
  }

  private questBox(p: PartyView, lead: boolean): (Node | null)[] {
    const d = this.d;
    const head = el('div', { class: 'pt-h' }, ['Nhiệm vụ nhóm', el('small', { class: p.paidLeft ? '' : 'bad', text: p.paidLeft ? `hôm nay còn nhận thưởng ${p.paidLeft}/${PARTY_QUEST_PER_DAY} lần` : 'hôm nay bạn đã nhận đủ thưởng' })]);
    const q = p.quest;
    if (q) {
      const fill = el('i');
      fill.style.width = `${Math.min(100, (100 * q.progress) / Math.max(1, q.def.count))}%`;
      const need = (PARTY_QUEST_MIN_SHARE * q.def.count) / Math.max(1, p.members.length);
      const names = new Map(p.members.map((m) => [m.key, m.name]));
      const given = p.members.map((m) => [m.key, q.given[m.key] ?? 0] as const).sort((a, b) => b[1] - a[1]);
      return [
        head,
        el('div', { class: 'pt-quest on' }, [
          el('div', { class: 'pt-q-top' }, [el('b', { class: 'pt-grow', text: `🚩 ${q.def.title}` }), el('span', { class: 'pt-count', text: `${q.progress}/${q.def.count}` })]),
          el('div', { class: 'pt-track' }, [fill]),
          el('div', { text: q.def.desc }),
          el('div', { class: 'pt-given' }, given.map(([k, n]) => el('span', { class: n >= need ? 'ok' : '', text: `${names.get(k) ?? k}: ${one(n)}`, title: n >= need ? 'Đủ phần để nhận thưởng' : 'Chưa đủ phần để nhận thưởng' }))),
          el('div', { class: 'pt-reward', text: `Thưởng ${this.reward(q.def)}` }),
          el('div', { class: 'pt-q-top' }, [
            el('span', { class: 'muted pt-grow', text: `Ai góp ít nhất ${one(need)} thì được thưởng · hết hạn sau ngày ${q.untilDay}` }),
            lead ? this.confirm('drop', 'Bỏ nhiệm vụ', 'Bỏ thật?', 'Bỏ nhiệm vụ đang làm', () => d.send({ t: 'partyQuest', id: null })) : null,
          ]),
        ]),
      ];
    }
    const online = p.members.filter((m) => m.online).length;
    if (!p.offers.length) return [head, el('div', { class: 'muted', text: online < PARTY_QUEST_MIN ? `Cần ít nhất ${PARTY_QUEST_MIN} người đang online.` : 'Hôm nay không còn nhiệm vụ nào.' })];
    return [
      head,
      ...p.offers.map((o) =>
        el('div', { class: 'pt-quest' }, [
          el('div', { class: 'pt-q-top' }, [
            el('div', { class: 'pt-grow' }, [el('b', { text: o.title }), el('span', { class: 'pt-kind', text: PARTY_QUEST_NAME[o.kind] })]),
            lead ? el('button', { class: 'btn btn-primary btn-small', text: 'Nhận', onclick: () => d.send({ t: 'partyQuest', id: o.id }) }) : null,
          ]),
          el('div', { text: o.desc }),
          el('div', { class: 'pt-reward', text: this.reward(o) }),
        ]),
      ),
      lead ? null : el('div', { class: 'muted', text: 'Trưởng nhóm chọn nhiệm vụ.' }),
    ];
  }
}
