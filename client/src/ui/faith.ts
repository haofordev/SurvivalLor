/**
 * 🙏 Đức tin (panel id 'faith', key . or E at a shrine): the eight gods of both courts with their domain, deeds and trials, my favour,
 * pledging and leaving, the blessing in use, the legendary quest of the court; and the fallen gods with their seals (S2C faith;
 * shared/gods.ts, trials.ts). The server decides; the buttons only mirror FaithView.
 */
import {
  CORRUPT_CLEANSE_PER_SEC,
  FALLEN_GODS,
  FAVOUR_DAY,
  FAVOUR_MAX,
  GODS,
  GOD_ORDER,
  HAZARDS,
  ITEMS,
  PLEDGE_LEVEL,
  TRIALS,
  TRIAL_AT,
  TRIAL_LEVEL,
  ZONES,
  countItem,
} from '../../../shared/index';
import type { BlessingDef, C2S, FallenGodId, GodCourt, GodDeed, GodId, GodTaboo, SelfState } from '../../../shared/index';
import { blessingLeft, civ, favourOf, isUsable, rankOf } from '../game/civ';
import { withKeys } from '../game/bindings';
import { el } from '../util/dom';
import { inlineIcon } from './itemCard';
import { Panel } from './panel';
import './peoples.css';
import './faith.css';

const COURTS: Record<GodCourt, [string, string]> = { dawn: ['🌅 Triều Bình Minh', 'che chở, mùa màng, sóng nước, lò rèn'], dusk: ['🌆 Triều Hoàng Hôn', 'bóng đêm, bão tố, cõi chết, chất độc'] };
const DEEDS: Record<GodDeed, [string, string]> = {
  kill_undead: ['💀', 'Hạ quái chết sống lại'],
  kill_demon: ['😈', 'Hạ quỷ'],
  kill_sea: ['🦈', 'Hạ quái biển'],
  kill_boss: ['👑', 'Góp sức hạ boss'],
  kill_night: ['🌙', 'Hạ quái ban đêm'],
  kill_elite: ['⭐', 'Hạ quái tinh anh'],
  heal_other: ['💚', 'Hồi máu cho người khác'],
  defend: ['🔔', 'Giữ được khu dân cư'],
  harvest: ['🧺', 'Thu hoạch luống đất'],
  plant: ['🌱', 'Gieo hạt'],
  mine: ['⛏️', 'Đập vỡ đá, mạch quặng'],
  forge: ['⚒️', 'Rèn đồ, nấu thỏi'],
  repair: ['🔧', 'Sửa đồ, sửa công trình'],
  fish: ['🎣', 'Câu cá'],
  discover: ['🧭', 'Tìm ra nơi mới'],
  dive: ['🤿', 'Lặn xuống đáy biển'],
  travel: ['👣', 'Đi đường dài'],
  brew: ['⚗️', 'Pha thuốc'],
  cure: ['💊', 'Chữa bệnh, giải độc'],
  survive_night: ['🌄', 'Sống qua một đêm'],
  chest: ['🧰', 'Mở rương'],
  revive_npc: ['🩹', 'Cứu người gục ngã'],
};
const TABOO: Record<GodTaboo, string | null> = {
  kill_neutral: 'giết thú hiền không trêu chọc mình',
  leave_npc_down: 'bỏ mặc người gục ngã ngay cạnh mình',
  break_quest: 'nhận lời rồi bỏ nhiệm vụ',
  die_boss: 'chạy khỏi boss đang đánh dở',
  none: null,
};
const HOW: [string, string] = ['luôn có tác dụng', 'bấm [[bless]] để dùng'];
const cd = (s: number): string => (s >= 60 ? `${Math.round(s / 60)} phút` : `${s} giây`);

export interface FaithDeps {
  me(): SelfState;
  send(m: C2S): void;
  /** Seconds without a fight are the server's business; this only words the layer. */
  corruption(): number;
}

export class FaithPanel extends Panel {
  private tab: 'gods' | 'fallen' = 'gods';
  private pick: GodId = 'solara';
  private ask: 'pledge' | 'leave' | null = null;
  private sig = '';
  private readonly tabs = el('div', { class: 'ppl-tabs' });
  private readonly view = el('div', { class: 'ppl-view' });

  constructor(private readonly d: FaithDeps, onClose: () => void) {
    super('🙏 Đức tin', 'panel-faith', onClose);
    this.body.append(this.tabs, this.view);
  }

  override show(): void {
    const s = civ.faith?.shrine;
    if (s && s !== 'any') this.pick = s;
    else if (civ.faith?.patron) this.pick = civ.faith.patron;
    this.ask = null;
    if (!civ.faith?.nearSeal) this.tab = 'gods';
    super.show();
    this.view.querySelector('.ppl-item.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  /** Opened with E at a seal. */
  openSeals(): void {
    this.show();
    this.tab = 'fallen';
    this.refresh(true);
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.d.me();
    const f = civ.faith;
    const left = Math.ceil(blessingLeft(performance.now()));
    const sig = `${civ.v}|${this.tab}|${this.pick}|${this.ask}|${left > 99 ? Math.ceil(left / 60) : left}|${me.level}|${this.tab === 'fallen' ? Math.round(this.d.corruption()) : ''}|${JSON.stringify(f?.nearSeal ?? 0)}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const tab = (id: 'gods' | 'fallen', text: string): HTMLElement => el('button', { class: `ppl-tab${this.tab === id ? ' on' : ''}`, type: 'button', text, onclick: () => { this.tab = id; this.refresh(true); } });
    this.tabs.replaceChildren(tab('gods', '🙏 Các vị thần'), tab('fallen', '💔 Thần sa ngã'));
    const list = this.view.querySelector('.ppl-list');
    const at = [list?.scrollTop ?? 0, list?.scrollLeft ?? 0];
    const keep = this.view.dataset.g === this.pick ? this.view.querySelector('.fth-detail')?.scrollTop ?? 0 : 0;
    this.view.dataset.g = this.pick;
    if (this.tab === 'fallen') {
      this.view.replaceChildren(this.fallen(me));
      return;
    }
    this.view.replaceChildren(this.list(), this.detail(this.pick, me));
    const l = this.view.querySelector('.ppl-list')!;
    l.scrollTop = at[0]!;
    l.scrollLeft = at[1]!;
    this.view.querySelector('.fth-detail')!.scrollTop = keep;
  }

  private list(): HTMLElement {
    const patron = civ.faith?.patron ?? null;
    const item = (g: GodId): HTMLElement => {
      const d = GODS[g];
      const n = rankOf(g);
      const emb = el('span', { class: 'ppl-emb', text: d.icon });
      emb.style.setProperty('--fc', d.color);
      return el('button', { class: `ppl-item${g === this.pick ? ' on' : ''}`, type: 'button', onclick: () => { this.pick = g; this.ask = null; this.refresh(true); } }, [
        emb,
        el('span', { class: 'ppl-item-t' }, [
          el('b', { text: `${d.name}${patron === g ? ' · thần của bạn' : ''}` }),
          el('small', { class: 'muted', text: `${d.domain}${n ? ` · ${'★'.repeat(n)}` : ''}` }),
        ]),
      ]);
    };
    return el('div', { class: 'ppl-list' }, (Object.keys(COURTS) as GodCourt[]).flatMap((c) => [
      el('div', { class: 'fth-court' }, [el('b', { text: COURTS[c][0] }), el('small', { text: COURTS[c][1] })]),
      ...GOD_ORDER.filter((g) => GODS[g].court === c).map(item),
    ]));
  }

  /** Standing at a shrine that serves this god. */
  private at(g: GodId): boolean {
    const s = civ.faith?.shrine;
    return s === 'any' || s === g;
  }

  private detail(g: GodId, me: SelfState): HTMLElement {
    const d = GODS[g];
    const f = civ.faith;
    const mine = f?.patron === g;
    const fav = favourOf(g);
    const emb = el('span', { class: 'ppl-emb big', text: d.icon });
    emb.style.setProperty('--fc', d.color);
    const z = ZONES[d.zone];
    const rival = GODS[d.rival];
    const taboo = TABOO[d.taboo];
    return el('div', { class: 'ppl-detail fth-detail' }, [
      el('div', { class: 'ppl-head' }, [
        emb,
        el('div', {}, [
          el('h3', { text: `${d.name}, ${d.title}` }),
          el('p', { class: 'fth-lore', text: d.lore }),
          el('p', { class: 'ppl-facts' }, [
            el('span', { text: `${COURTS[d.court][0]}` }),
            el('span', { text: `🏛️ Đền ở ${z.icon} ${z.name}` }),
            el('span', { text: `⚔️ Đối đầu với ${rival.name}` }),
          ]),
        ]),
      ]),
      this.favour(g, fav, mine),
      this.pledge(g, me, mine),
      mine && f?.legend ? this.legend(f.legend) : null,
      this.trials(g, me, mine),
      el('section', {}, [
        el('h4', {}, ['Việc làm đẹp lòng ', el('small', { text: mine ? '' : 'chưa theo vị này thì chỉ được một phần tư mỗi ngày' })]),
        el('div', { class: 'fth-deeds' }, (Object.entries(d.deeds) as [GodDeed, number][]).map(([k, n]) => el('div', { class: 'ppl-srow' }, [el('span', { text: DEEDS[k][0] }), el('span', { class: 'ppl-sn', text: DEEDS[k][1] }), el('b', { text: `+${n}` })]))),
        taboo ? el('p', { class: 'fth-taboo', text: `🚫 Điều kỵ: ${taboo}. Làm vậy là mất ơn.` }) : null,
      ]),
    ]);
  }

  private favour(g: GodId, v: number, mine: boolean): HTMLElement {
    const fill = el('i', { class: 'pos' });
    fill.style.width = `${(v / FAVOUR_MAX) * 100}%`;
    fill.style.background = GODS[g].color;
    const next = TRIAL_AT.find((_, i) => i >= rankOf(g));
    return el('div', { class: 'ppl-rep' }, [
      el('div', { class: 'ppl-rep-t' }, [
        el('b', { text: `Ơn thần ${v}/${FAVOUR_MAX}` }),
        mine ? el('span', { class: 'muted', text: `hôm nay ${civ.faith?.today ?? 0}/${FAVOUR_DAY}` }) : null,
        el('small', { text: next === undefined ? 'đã qua mọi thử thách' : v >= next ? 'đủ ơn cho thử thách kế' : `còn ${next - v} tới thử thách kế` }),
      ]),
      el('div', { class: 'ppl-track' }, [
        fill,
        ...TRIAL_AT.map((n) => {
          const t = el('em', { class: n <= v ? 'done' : '', title: `${n} ơn: mở thử thách` });
          t.style.left = `${(n / FAVOUR_MAX) * 100}%`;
          return t;
        }),
      ]),
    ]);
  }

  private pledge(g: GodId, me: SelfState, mine: boolean): HTMLElement {
    const d = GODS[g];
    const patron = civ.faith?.patron ?? null;
    const near = this.at(g) || (mine && !!civ.faith?.shrine);
    const box = (cls: string, kids: (HTMLElement | string | null)[]): HTMLElement => el('div', { class: `fth-pledge ${cls}` }, kids);
    if (this.ask) {
      const leave = this.ask === 'leave';
      const old = patron ? GODS[patron] : null;
      const text = leave
        ? `Rời ${d.name}? Ơn chỉ còn một phần ba. Các thử thách đã qua vẫn được nhớ, nhưng phước lành ngủ yên cho tới khi bạn quay lại.`
        : `Thờ phụng ${d.name}? Mỗi người chỉ theo một vị thần.${old ? ` Bạn sẽ rời ${old.name}: ơn với vị ấy còn một phần ba, phước lành ngủ yên.` : ''}`;
      return box('ask', [
        el('p', { text }),
        el('span', { class: 'fth-btns' }, [
          el('button', { class: 'btn btn-small', type: 'button', text: 'Thôi', onclick: () => this.setAsk(null) }),
          el('button', { class: `btn btn-small ${leave ? 'btn-danger' : 'btn-primary'} fth-yes`, type: 'button', text: leave ? 'Rời đi' : `🙏 Thờ ${d.name}`, onclick: () => { this.d.send({ t: 'godPledge', god: leave ? null : g }); this.setAsk(null); } }),
        ]),
      ]);
    }
    const why = !near ? '🛐 Tới một điện thờ để quyết định' : me.level < PLEDGE_LEVEL ? `Cần cấp ${PLEDGE_LEVEL}, bạn cấp ${me.level}` : '';
    if (mine) return box('mine', [el('span', { text: '🙏 Bạn đang thờ phụng vị thần này.' }), el('button', { class: 'btn btn-small', type: 'button', disabled: !near, title: near ? '' : why, text: 'Rời đi…', onclick: () => this.setAsk('leave') })]);
    return box('', [el('span', { class: 'muted', text: why || 'Điện thờ đang lắng nghe bạn.' }), el('button', { class: 'btn btn-primary btn-small fth-pledge-btn', type: 'button', disabled: !!why, text: `🙏 Thờ ${d.name}…`, onclick: () => this.setAsk('pledge') })]);
  }

  private setAsk(a: 'pledge' | 'leave' | null): void {
    this.ask = a;
    this.refresh(true);
  }

  private trials(g: GodId, me: SelfState, mine: boolean): HTMLElement {
    const f = civ.faith;
    const won = rankOf(g);
    const fav = favourOf(g);
    return el('section', {}, [
      el('h4', {}, ['Thử thách và phước lành ', el('small', { text: 'qua mỗi thử thách mở một phước lành, một lúc chỉ dùng một' })]),
      ...GODS[g].blessings.map((b, i) => {
        const t = TRIALS[g][i]!;
        const done = i < won;
        const now = mine && i === won ? f?.trial : undefined;
        const needs: HTMLElement[] = done ? [] : [
          el('span', { class: fav >= TRIAL_AT[i]! ? 'ok' : 'no', text: `${TRIAL_AT[i]} ơn` }),
          el('span', { class: me.level >= TRIAL_LEVEL[i]! ? 'ok' : 'no', text: `cấp ${TRIAL_LEVEL[i]}` }),
        ];
        let act: HTMLElement | null = null;
        if (done) act = this.blessBtn(b, mine);
        else if (now?.run) act = el('small', { class: 'fth-why', text: 'Đang diễn ra' });
        else if (now) act = el('button', { class: 'btn btn-primary btn-small fth-trial', type: 'button', disabled: !!now.why || !f?.shrine, text: 'Bắt đầu', onclick: () => { this.d.send({ t: 'godTrial' }); this.hide(); } });
        const why = now && !now.run ? now.why ?? (f?.shrine ? '' : 'Tới điện thờ để bắt đầu') : '';
        return el('div', { class: `fth-trial-row${done ? ' done' : ''}${f?.blessing === b.id && mine ? ' active' : ''}` }, [
          el('div', { class: 'fth-bless' }, [
            el('span', { class: 'fth-bico', text: b.icon }),
            el('div', {}, [el('b', { text: b.name }), el('small', { class: 'muted', text: ` ${isUsable(b) ? `${HOW[1]}, hồi ${cd(b.cooldown)}` : b.cooldown ? `tự kích hoạt, hồi ${cd(b.cooldown)}` : HOW[0]}` }), el('p', { text: b.desc })]),
          ]),
          el('div', { class: 'fth-ask' }, [el('small', { class: 'fth-tn', text: `${done ? '✔ Đã qua' : 'Thử thách'}: ${t.name}` }), done ? null : el('p', { text: t.desc }), needs.length ? el('small', { class: 'fth-needs' }, ['Cần ', ...needs]) : null]),
          el('div', { class: 'fth-act' }, [act, why ? el('small', { class: 'fth-why', text: why }) : null]),
        ]);
      }),
    ]);
  }

  private blessBtn(b: BlessingDef, mine: boolean): HTMLElement {
    const f = civ.faith;
    if (!mine) return el('small', { class: 'fth-why', text: 'Đang ngủ yên' });
    if (f?.blessing === b.id) {
      const left = Math.ceil(blessingLeft(performance.now()));
      return el('span', { class: 'fth-using', text: left > 0 ? `✨ Hồi sau ${left > 99 ? `${Math.ceil(left / 60)} phút` : `${left} giây`}` : '✨ Đang dùng' });
    }
    return el('button', { class: 'btn btn-small fth-bless-btn', type: 'button', disabled: !f?.shrine, title: f?.shrine ? '' : 'Đổi phước lành ở điện thờ', text: f?.shrine ? 'Chọn dùng' : '🛐 Đổi ở điện thờ', onclick: () => this.d.send({ t: 'godBless', id: b.id }) });
  }

  private legend(l: NonNullable<NonNullable<typeof civ.faith>['legend']>): HTMLElement {
    const held = l.holder ? `Đang thuộc về ${COURTS[l.holder][0]}` : 'Chưa triều nào giữ';
    return el('section', { class: 'fth-legend' }, [
      el('h4', { text: `📜 ${l.name}` }),
      el('p', {}, [el('b', { text: `${l.step} ` }), l.text]),
      el('div', { class: 'fth-btns' }, [
        el('small', { class: 'muted', text: held }),
        l.can ? el('button', { class: 'btn btn-primary btn-small fth-legend-btn', type: 'button', disabled: !!l.why, text: l.can, onclick: () => this.d.send({ t: 'godLegend' }) }) : null,
      ]),
      l.why ? el('small', { class: 'fth-why', text: l.why }) : null,
    ]);
  }

  private fallen(me: SelfState): HTMLElement {
    const f = civ.faith;
    const c = Math.round(this.d.corruption());
    const ward = HAZARDS.corrupt?.ward ? ITEMS[HAZARDS.corrupt.ward] : null;
    return el('div', { class: 'ppl-detail fth-detail' }, [
      el('p', { class: 'fth-lead', text: 'Ba vị thần sa ngã bị giam trong 💔 Thần Vực Sa Ngã. Đất mục ở đó làm người ta tha hóa. Cả server cùng góp để dựng lại ba ấn phong; mỗi ấn dựng xong, một phần đất mục trở lại sạch sẽ mãi mãi.' }),
      ...(Object.keys(FALLEN_GODS) as FallenGodId[]).map((id) => {
        const g = FALLEN_GODS[id];
        const pct = Math.floor(f?.seals?.[id] ?? 0);
        const near = f?.nearSeal?.id === id ? f.nearSeal : null;
        const fill = el('i', { class: 'pos' });
        fill.style.width = `${pct}%`;
        return el('section', { class: `fth-seal${pct >= 100 ? ' done' : ''}` }, [
          el('div', { class: 'ppl-rep-t' }, [el('b', { text: `${g.icon} ${g.name}, ${g.title}` }), el('small', { text: pct >= 100 ? `✔ ${g.seal} đã lành` : `${g.seal} ${pct}%` })]),
          el('div', { class: 'ppl-track' }, [fill]),
          el('p', { class: 'fth-lore', text: g.lore }),
          near && pct < 100 ? el('div', { class: 'fth-give' }, [
            el('span', {}, ['Còn cần ', ...near.needs.map((n) => el('span', { class: `fth-need${countItem(me.inv, n.item) ? '' : ' no'}` }, [inlineIcon(n.item), ` ${n.qty} ${ITEMS[n.item].name}`]))]),
            el('button', { class: 'btn btn-primary btn-small fth-give-btn', type: 'button', disabled: !near.can, title: near.can ? 'Góp hết những gì trong túi mà ấn còn cần' : 'Trong túi chưa có thứ nào ấn cần', text: '🤲 Góp vào ấn', onclick: () => this.d.send({ t: 'sealGive' }) }),
          ]) : pct < 100 ? el('small', { class: 'muted', text: withKeys('Tới tận nơi ([[interact]] ở ấn phong) để xem ấn cần gì và góp.') }) : null,
        ]);
      }),
      el('section', {}, [
        el('h4', { text: `${HAZARDS.corrupt?.icon ?? '💔'} Tha hóa${c ? ` của bạn: ${c}/100` : ''}` }),
        el('ul', { class: 'fth-ul' }, [
          el('li', { text: 'Đứng trên đất mục thì tha hóa tăng dần. Tới 100, bóng sa ngã của chính bạn hiện ra và đánh bạn.' }),
          el('li', { text: `Đứng ở bàn thờ thanh tẩy thì giảm nhanh, khoảng ${CORRUPT_CLEANSE_PER_SEC} mỗi giây.` }),
          ward ? el('li', { text: `${ward.icon} ${ward.name} chặn tha hóa trong một thời gian.` }) : null,
        ]),
      ]),
    ]);
  }
}
