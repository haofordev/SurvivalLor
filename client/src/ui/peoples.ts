/**
 * 🏛️ Các tộc (panel id 'peoples', key ,): the twelve factions with my reputation, what the rank gives, what raises it today, who is
 * allied and who is at odds; and "Thế cục", the tension of every rival pair (S2C rep, tension; shared/factions.ts, folk.ts).
 */
import {
  FACTIONS,
  FACTION_ORDER,
  FOLK_BLUEPRINTS,
  ITEMS,
  FOLK_GOODS,
  OUTLAWS,
  RACES,
  REP_MAX,
  REP_MIN,
  REP_RANKS,
  REP_SOURCES,
  ZONES,
  relationOf,
  repRank,
} from '../../../shared/index';
import type { FactionId, RepRank, RepSource, TensionView } from '../../../shared/index';
import { civ, repOf } from '../game/civ';
import { el } from '../util/dom';
import { Panel } from './panel';
import { bindTip } from './tooltip';
import './peoples.css';

const GUARDS: Record<RepRank['guards'], [string, string]> = {
  attack: ['⚔️', 'Lính gác đánh ngay khi thấy'],
  escort: ['👁️', 'Lính gác nhắc rồi dẫn bạn ra cổng'],
  ignore: ['💂', 'Lính gác để bạn yên'],
  help: ['🛡️', 'Lính gác đánh giúp khi bạn bị tấn công'],
};
const TIERS = ['Chỉ sứ giả ngoài cổng còn giao việc', 'Nhận nhiệm vụ thường', 'Nhận cả nhiệm vụ khó', 'Nhận mọi nhiệm vụ của tộc'];
const SOURCES: Record<RepSource, [string, string]> = {
  quest: ['📜', 'Làm nhiệm vụ của họ'],
  story: ['📖', 'Chuyện lớn của tộc'],
  outlaw: ['🗡️', 'Dẹp bọn phản loạn'],
  boss: ['👑', 'Hạ chúa vùng của họ'],
  lair: ['🕳️', 'Dọn ổ quái trên đất họ'],
  defence: ['🔔', 'Giữ làng khi bị tấn công'],
  tribute: ['🏵️', 'Cống phẩm cho sứ giả'],
  repair: ['🔧', 'Sửa công trình làng'],
  trade: ['💰', 'Mua bán với thương nhân'],
  gift: ['🎁', 'Tặng quà người của tộc'],
};
const SOURCE_ORDER = Object.keys(SOURCES) as RepSource[];
const STATE: Record<TensionView['state'], [string, string]> = {
  truce: ['🕊️', 'Đình chiến'],
  calm: ['⚪', 'Yên ắng'],
  tense: ['🟠', 'Căng thẳng'],
  skirmish: ['⚔️', 'Đang giao tranh'],
};
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const frac = (v: number): number => ((Math.max(REP_MIN, Math.min(REP_MAX, v)) - REP_MIN) / (REP_MAX - REP_MIN)) * 100;
export function priceText(r: RepRank): string {
  const d = Math.round((r.price - 1) * 100);
  return d === 0 ? 'giá thường' : d < 0 ? `giá rẻ hơn ${-d}%` : r.price >= 2 ? 'giá gấp đôi' : `giá đắt hơn ${d}%`;
}
export function emblem(f: FactionId, cls = ''): HTMLElement {
  const e = el('span', { class: `ppl-emb ${cls}`, text: FACTIONS[f].icon });
  e.style.setProperty('--fc', FACTIONS[f].color);
  return e;
}
/** Every rival pair once: what the server sent, else quiet. */
function pairs(): TensionView[] {
  const out: TensionView[] = [];
  FACTION_ORDER.forEach((a, i) => {
    for (const b of FACTION_ORDER.slice(i + 1)) {
      if (relationOf(a, b) !== 'rival') continue;
      out.push(civ.tension.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a)) ?? { a, b, v: 0, state: 'calm' });
    }
  });
  return out;
}
const minutes = (s: number): string => (s >= 60 ? `${Math.ceil(s / 60)} phút` : `${Math.ceil(s)} giây`);

export class PeoplesPanel extends Panel {
  private tab: 'folk' | 'world' = 'folk';
  private pick: FactionId | null = null;
  private sig = '';
  private readonly tabs = el('div', { class: 'ppl-tabs' });
  private readonly view = el('div', { class: 'ppl-view' });

  /** here: the faction whose land I stand in (opened on it). */
  constructor(private readonly here: () => FactionId | null, onClose: () => void) {
    super('🏛️ Các tộc', 'panel-peoples', onClose);
    this.body.append(this.tabs, this.view);
  }

  override show(): void {
    this.pick = this.here() ?? this.pick ?? 'kingdom';
    super.show();
    this.view.querySelector('.ppl-item.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  open(f: FactionId): void {
    this.pick = f;
    this.tab = 'folk';
    this.refresh(true);
    this.view.querySelector('.ppl-item.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    const sig = `${civ.v}|${this.tab}|${this.pick}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const tab = (id: 'folk' | 'world', text: string): HTMLElement => el('button', { class: `ppl-tab${this.tab === id ? ' on' : ''}`, type: 'button', text, onclick: () => { this.tab = id; this.refresh(true); } });
    this.tabs.replaceChildren(tab('folk', '🏛️ Danh tiếng'), tab('world', '⚖️ Thế cục'));
    const top = this.view.querySelector('.ppl-detail')?.scrollTop ?? 0;
    const strip = this.view.querySelector('.ppl-list');
    const at = [strip?.scrollTop ?? 0, strip?.scrollLeft ?? 0];
    const same = this.view.dataset.f === this.pick;
    this.view.dataset.f = this.pick ?? '';
    if (this.tab === 'world') this.view.replaceChildren(this.worldView());
    else {
      this.view.replaceChildren(this.list(), this.detail(this.pick ?? 'kingdom'));
      const l = this.view.querySelector('.ppl-list')!;
      l.scrollTop = at[0]!;
      l.scrollLeft = at[1]!;
      if (same) this.view.querySelector('.ppl-detail')!.scrollTop = top;
    }
  }

  private list(): HTMLElement {
    const here = this.here();
    return el('div', { class: 'ppl-list' }, FACTION_ORDER.map((f) => {
      const v = repOf(f);
      const r = repRank(v);
      return el('button', { class: `ppl-item${f === this.pick ? ' on' : ''}`, type: 'button', onclick: () => { this.pick = f; this.refresh(true); } }, [
        emblem(f),
        el('span', { class: 'ppl-item-t' }, [el('b', { text: FACTIONS[f].name }), el('small', { class: `rk-${r.id}`, text: `${r.name} · ${signed(v)}${f === here ? ' · đang ở đây' : ''}` })]),
      ]);
    }));
  }

  private detail(f: FactionId): HTMLElement {
    const d = FACTIONS[f];
    const race = RACES[d.race];
    const v = repOf(f);
    const at = REP_RANKS.indexOf(repRank(v));
    const r = REP_RANKS[at]!;
    const next = REP_RANKS[at + 1];
    const head = el('div', { class: 'ppl-head' }, [
      emblem(f, 'big'),
      el('div', {}, [
        el('h3', { text: d.name }),
        el('p', { text: d.desc }),
        el('p', { class: 'ppl-facts' }, [
          el('span', { text: `${race.icon} ${race.people}` }),
          el('span', { text: `👑 ${d.ruler}` }),
          el('span', { text: `🏰 ${d.capital}` }),
          el('span', { text: d.zones.map((z) => `${ZONES[z].icon} ${ZONES[z].name}`).join(', ') }),
        ]),
      ]),
    ]);
    head.style.setProperty('--fc', d.color);
    return el('div', { class: 'ppl-detail' }, [head, this.bar(v, r, next), el('div', { class: 'ppl-cols' }, [this.gives('Bây giờ', r, f, null), next ? this.gives(`Khi được ${next.name.toLowerCase()} (${signed(next.at)})`, next, f, r) : null]), this.sources(f), this.relations(f)]);
  }

  /** Rank steps on one line; the fill grows from 0 to the left (bad) or right (good). */
  private bar(v: number, r: RepRank, next: RepRank | undefined): HTMLElement {
    const fill = el('i', { class: v < 0 ? 'neg' : 'pos' });
    const zero = frac(0);
    fill.style.left = `${Math.min(zero, frac(v))}%`;
    fill.style.width = `${Math.abs(frac(v) - zero)}%`;
    const mark = el('b', { class: 'ppl-mark' });
    mark.style.left = `${frac(v)}%`;
    const ticks = REP_RANKS.slice(1).map((q) => {
      const t = el('em', { class: q.at <= v ? 'done' : '' });
      t.style.left = `${frac(q.at)}%`;
      bindTip(t, () => ({ title: `${q.icon} ${q.name}`, lines: [`Từ ${signed(q.at)} điểm`] }));
      return t;
    });
    return el('div', { class: 'ppl-rep' }, [
      el('div', { class: 'ppl-rep-t' }, [
        el('b', { class: `rk-${r.id}`, text: `${r.icon} ${r.name}` }),
        el('span', { text: `${signed(v)} danh tiếng` }),
        el('small', { text: next ? `còn ${next.at - v} điểm tới ${next.name}` : 'bậc cao nhất' }),
      ]),
      el('div', { class: 'ppl-track' }, [fill, ...ticks, mark]),
    ]);
  }

  /** What a rank gives; with `was`, only what changes. */
  private gives(title: string, r: RepRank, f: FactionId, was: RepRank | null): HTMLElement {
    const row = (icon: string, text: string, changed: boolean, cls = ''): HTMLElement | null => (was && !changed ? null : el('li', { class: cls }, [el('span', { text: icon }), text]));
    const price = priceText(r);
    const plans = Object.values(FOLK_BLUEPRINTS).filter((b) => b.faction === f && (was ? b.rank === r.id : REP_RANKS.findIndex((q) => q.id === b.rank) <= REP_RANKS.indexOf(r)));
    const goods = (FOLK_GOODS[f] ?? []).filter((i) => ITEMS[i]);
    const rows = [
      row('🏷️', price[0]!.toUpperCase() + price.slice(1), r.price !== was?.price, r.price > 1 ? 'bad' : ''),
      row('🚪', r.enter ? `Được vào ${FACTIONS[f].capital}` : `Không được vào ${FACTIONS[f].capital}`, r.enter !== was?.enter, r.enter ? '' : 'bad'),
      row(...GUARDS[r.guards], r.guards !== was?.guards, r.guards === 'attack' || r.guards === 'escort' ? 'bad' : ''),
      row('📜', TIERS[r.questTier]!, r.questTier !== was?.questTier, r.questTier ? '' : 'bad'),
      ...plans.map((b) => row('📘', `Thương nhân bán ${b.name}: ${b.desc}`, true)),
      !was && r.enter && goods.length ? row('🍶', `Đặc sản của tộc: ${goods.map((i) => ITEMS[i].name).join(', ')}`, true) : null,
    ].filter((x): x is HTMLElement => !!x);
    return el('section', { class: was ? 'next' : 'now' }, [el('h4', { text: title }), el('ul', {}, rows.length ? rows : [el('li', { class: 'muted', text: 'Quyền lợi như bậc trước' })])]);
  }

  private sources(f: FactionId): HTMLElement {
    const today = civ.today[f] ?? {};
    const gang = Object.values(OUTLAWS).find((o) => o.of === f);
    return el('section', { class: 'ppl-src' }, [
      el('h4', {}, ['Cách tăng danh tiếng ', el('small', { text: 'giới hạn mỗi ngày trong game; đồng minh của họ cũng được một phần, đối địch thì mất' })]),
      el('div', { class: 'ppl-srcs' }, SOURCE_ORDER.map((s) => {
        const q = REP_SOURCES[s];
        const [icon, name] = SOURCES[s];
        const got = today[s] ?? 0;
        const full = q.day > 0 && got >= q.day;
        const fill = el('i');
        fill.style.width = `${q.day ? Math.min(100, (got / q.day) * 100) : 0}%`;
        return el('div', { class: `ppl-srow${full ? ' full' : ''}` }, [
          el('span', { class: 'ppl-si', text: icon }),
          el('span', { class: 'ppl-sn', text: s === 'outlaw' && gang ? `${name}: ${gang.name}` : name }),
          el('b', { text: `+${q.each}` }),
          q.day ? el('span', { class: 'ppl-cap' }, [el('span', { class: 'ppl-ct' }, [fill]), el('small', { text: full ? 'đủ hôm nay' : `${got}/${q.day}` })]) : el('span', { class: 'ppl-cap' }, [el('small', { text: 'không giới hạn' })]),
        ]);
      })),
    ]);
  }

  private relations(f: FactionId): HTMLElement {
    const chip = (o: FactionId): HTMLElement => {
      const b = el('button', { class: 'ppl-chip', type: 'button', onclick: () => this.open(o) }, [emblem(o, 'small'), FACTIONS[o].name]);
      return b;
    };
    const of = (k: 'ally' | 'rival'): FactionId[] => FACTION_ORDER.filter((o) => o !== f && relationOf(f, o) === k);
    const ally = of('ally');
    return el('section', { class: 'ppl-relations' }, [
      el('h4', { text: '🤝 Đồng minh' }),
      el('div', { class: 'ppl-chips' }, ally.length ? ally.map(chip) : [el('span', { class: 'muted', text: 'Không đứng về phía ai' })]),
      el('h4', { text: '⚔️ Đối địch' }),
      ...pairs().filter((t) => t.a === f || t.b === f).map((t) => {
        const o = t.a === f ? t.b : t.a;
        return el('div', { class: 'ppl-foe' }, [chip(o), meter(t)]);
      }),
    ]);
  }

  private worldView(): HTMLElement {
    const list = pairs().sort((a, b) => Number(b.state === 'skirmish') - Number(a.state === 'skirmish') || b.v - a.v);
    return el('div', { class: 'ppl-world' }, [
      el('p', { class: 'ppl-lead', text: 'Căng thẳng tới 100 thì hai bên giao tranh ở biên giới, xuống 0 thì đình chiến. Chặn đường buôn, đánh nhau giữa các đội tuần và nhiệm vụ của hai bên đều làm nó đổi.' }),
      ...list.map((t) => el('div', { class: `ppl-pair st-${t.state}` }, [
        el('button', { class: 'ppl-side', type: 'button', onclick: () => this.open(t.a) }, [emblem(t.a), el('span', { text: FACTIONS[t.a].name })]),
        el('div', { class: 'ppl-mid' }, [meter(t), t.why ? el('small', { class: 'ppl-why', text: t.why }) : null]),
        el('button', { class: 'ppl-side r', type: 'button', onclick: () => this.open(t.b) }, [emblem(t.b), el('span', { text: FACTIONS[t.b].name })]),
      ])),
    ]);
  }
}

function meter(t: TensionView): HTMLElement {
  const [icon, name] = STATE[t.state];
  const fill = el('i');
  fill.style.width = `${Math.max(2, Math.min(100, t.v))}%`;
  return el('div', { class: `ppl-ten st-${t.state}` }, [
    el('span', { class: 'ppl-tt' }, [el('b', { text: `${icon} ${name}` }), el('small', { text: t.sec ? `còn ${minutes(t.sec)}` : `${Math.round(t.v)}/100` })]),
    el('span', { class: 'ppl-tb' }, [fill]),
  ]);
}
