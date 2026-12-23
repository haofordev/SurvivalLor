/**
 * House panel (interiors 2026-12-23, shared/interiors.ts): the own house. Tab "Nhà": level, hp and repair, plan of the rooms now and
 * after the next upgrade, what the upgrade costs. Tab "Khách": who may come in, guests and what they may do, people inside.
 * Opened with "🏠 Quản lý" inside and from the menu; upgrading and repairing need to be at the house.
 */
import {
  BUILD_LIMIT,
  HOME_CLAIM_RADIUS,
  HOUSE_BREACH,
  HOUSE_FLOOR_NAMES,
  HOUSE_GUESTS_MAX,
  HOUSE_LEVELS,
  HOUSE_MAX_LEVEL,
  HOUSE_NEED,
  HOUSE_REPAIR,
  HOUSE_ROOM_H,
  HOUSE_ROOM_W,
  BUILDINGS,
  Terrain,
  canAfford,
  houseFloors,
  houseLayout,
  houseStairs,
} from '../../../shared/index';
import type { BuildingState, BuildingType, C2S, Cost, HouseRight, HouseState, Inventory, ItemId, PlayerListEntry } from '../../../shared/index';
import { el } from '../util/dom';
import { FundBox, withFund } from './fund';
import { costChips } from './items';
import { Panel } from './panel';
import { ShareBox, shareSummary, type ShareDeps } from './share';
import './house.css';

export interface HouseDeps {
  getInv(): Inventory;
  /** S2C house (null before the server placed it). */
  getHouse(): HouseState | null;
  username: string;
  playerLevel(): number;
  /** At the own door or inside: upgrade and repair allowed. */
  here(): boolean;
  /** Own buildings placed (SelfState.built). */
  built(): number;
  inside(): boolean;
  /** The last player list (P); asking also refreshes it. */
  players(): readonly PlayerListEntry[];
  send(msg: C2S): void;
  openBuild(): void;
  showOnMap(): void;
  repairMult(): number;
  share: ShareDeps;
  /** Own buildings here that can be shared one by one. */
  shareables(): BuildingState[];
  /** Somebody else's house we are in and may use. */
  visiting(): { core: string; owner: string; level: number; fund: Cost | undefined } | null;
}

type Tab = 'home' | 'guests';

const RIGHT_NAMES: Record<HouseRight, [string, string]> = {
  visit: ['Ghé thăm', 'Vào xem nhà'],
  use: ['Dùng đồ', 'Vào nhà, dùng công trình, rương, giường và sửa nhà'],
  build: ['Xếp đồ', 'Như Dùng đồ, thêm đặt, dời và dỡ công trình'],
};
const VISIT_NAMES: Record<HouseState['access']['visit'], string> = { all: 'Mọi người', town: 'Người cùng thị trấn', guests: 'Chỉ khách mời' };

/** Plan of one floor: rooms of `level`, the parts that `next` adds in green. */
function floorPlan(level: number, next: number, floor: number): HTMLCanvasElement {
  const S = 8;
  const now = houseLayout(level, floor);
  const then = houseLayout(next, floor);
  // One scale for every floor: the full width, cut above the highest wall of the next level.
  const top = Math.min(...houseFloors(next).map((f) => Math.floor(houseLayout(next, f).findIndex((t) => t !== Terrain.RoomVoid) / HOUSE_ROOM_W)));
  const x0 = 1;
  const y0 = Math.max(0, top - 0.5);
  const w = HOUSE_ROOM_W - 2;
  const h = HOUSE_ROOM_H - 0.5 - y0;
  const dpr = 2;
  const c = el('canvas', { class: 'hs-plan', width: w * S * dpr, height: h * S * dpr });
  c.style.aspectRatio = `${w} / ${h}`;
  const g = c.getContext('2d')!;
  g.scale(S * dpr, S * dpr);
  g.translate(-x0, -y0);
  for (let y = 0; y < HOUSE_ROOM_H; y++) {
    for (let x = 0; x < HOUSE_ROOM_W; x++) {
      const a = now[y * HOUSE_ROOM_W + x];
      const b = then[y * HOUSE_ROOM_W + x];
      if (b === Terrain.RoomVoid) continue;
      const fresh = a !== Terrain.RoomFloor && b === Terrain.RoomFloor;
      g.fillStyle = b === Terrain.RoomWall ? (a === Terrain.RoomVoid ? '#4d6a3f' : '#6b4a2c') : fresh ? '#8fd07a' : (x + y) % 2 ? '#cfa56c' : '#c69a60';
      g.fillRect(x, y, 1.02, 1.02);
    }
  }
  for (const s of houseStairs(next, floor)) {
    g.fillStyle = '#5a3a20';
    for (let i = 0; i < 4; i++) g.fillRect(s.x + 0.12, s.y + 0.1 + i * 0.22, 0.76, 0.12);
  }
  if (floor === 0) {
    g.fillStyle = '#ffe9a8';
    g.fillRect(11, 16, 1, 0.55);
  }
  return c;
}

export class HousePanel extends Panel {
  private readonly content = el('div', { class: 'hs-content' });
  private tab: Tab = 'home';
  private sig = '';
  private guestPick = '';
  private sharePick = '';
  /** Showing the fund of the house we visit instead of the own house. */
  private visit = false;
  private readonly fund: FundBox;
  private readonly share: ShareBox;
  private readonly title = this.root.querySelector('.panel-title') as HTMLElement;

  constructor(
    private readonly deps: HouseDeps,
    onClose: () => void,
  ) {
    super('🏠 Nhà của bạn', 'panel-house', onClose);
    this.fund = new FundBox({ getInv: deps.getInv, send: deps.send });
    this.share = new ShareBox(deps.share, false);
    this.body.append(this.content);
  }

  /** "🤝 Góp" in somebody else's house. */
  openVisit(): void {
    this.show();
    this.visit = true;
    this.refresh(true);
  }

  override show(): void {
    this.tab = 'home';
    this.visit = false;
    super.show();
    this.deps.send({ t: 'players' }); // names for the guest list
    this.refresh(true);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const inv = this.deps.getInv();
    const v = this.visit ? this.deps.visiting() : null;
    const title = v ? `🤝 Góp nâng cấp nhà ${v.owner}` : '🏠 Nhà của bạn';
    if (this.title.textContent !== title) this.title.textContent = title;
    if (this.visit) {
      if (!v) return this.hide();
      const to = v.level < HOUSE_MAX_LEVEL ? HOUSE_LEVELS[v.level + 1] : null;
      this.fund.set({ id: v.core, to: v.level + 1, cost: to?.cost ?? null, fund: v.fund, own: false, why: '' });
      const vs = `visit|${v.core}|${v.level}`;
      if (!force && vs === this.sig) return;
      this.sig = vs;
      this.content.replaceChildren(
        el('div', { class: 'hs-next-head' }, [el('b', { text: to ? `Cấp ${v.level + 1}: ${to.name}` : `Nhà cấp ${v.level}` }), to ? el('span', { class: 'muted', text: to.adds }) : null]),
        this.fund.root,
        el('div', {}, [el('button', { class: 'btn btn-small', text: '🏠 Xem nhà của tôi', onclick: () => {
          this.visit = false;
          this.refresh(true);
        } })]),
      );
      return;
    }
    const h = this.deps.getHouse();
    const next = h && h.level < HOUSE_MAX_LEVEL ? HOUSE_LEVELS[h.level + 1] : null;
    const mats = [...Object.keys(next?.cost ?? {}), ...Object.keys(HOUSE_REPAIR)] as ItemId[];
    const have = mats.map((m) => inv.reduce((n, s) => n + (s?.item === m ? s.qty : 0), 0)).join();
    if (h) this.fund.set({ id: h.core, to: h.level + 1, cost: next?.cost ?? null, fund: h.fund, own: true, why: this.deps.here() ? '' : 'Đứng ở cửa nhà hoặc trong nhà để góp.' });
    const shares = this.tab === 'guests' ? this.deps.shareables() : [];
    if (shares.length) {
      if (!shares.some((b) => b.id === this.sharePick)) this.sharePick = shares[0].id;
      this.share.set(this.sharePick);
      this.share.refresh();
    }
    const people = this.tab !== 'guests' ? '' : shares.map((b) => `${b.id}${shareSummary(b)}`).join() + this.deps.players().map((p) => `${p.name}${p.nick ?? ''}${p.online ? 1 : 0}`).join();
    const sig = `${JSON.stringify(h)}|${this.tab}|${have}|${this.deps.playerLevel()}|${this.deps.here()}|${this.deps.inside()}|${this.deps.built()}|${people}`;
    if (!force && sig === this.sig) return;
    // An open drop-down must not be rebuilt under the finger.
    if (!force && document.activeElement instanceof HTMLSelectElement && this.content.contains(document.activeElement)) return;
    this.sig = sig;
    if (!h) {
      this.content.replaceChildren(el('div', { class: 'muted', text: 'Nhà của bạn đang được dựng…' }));
      return;
    }
    const tab = (id: Tab, text: string) =>
      el('button', {
        class: `mk-tab${this.tab === id ? ' active' : ''}`,
        text,
        onclick: () => {
          this.tab = id;
          this.refresh(true);
        },
      });
    const guests = Object.keys(h.access.guests).length;
    this.content.replaceChildren(
      el('div', { class: 'craft-tabs' }, [tab('home', '🏠 Nhà'), tab('guests', `👥 Khách${guests ? ` (${guests})` : ''}`)]),
      ...(this.tab === 'home' ? this.renderHome(h, inv) : this.renderGuests(h)),
    );
  }

  private renderHome(h: HouseState, inv: Inventory): HTMLElement[] {
    const d = this.deps;
    const def = HOUSE_LEVELS[h.level];
    const here = d.here();
    const pct = (100 * h.hp) / Math.max(1, h.maxHp);
    const missing = Math.ceil(h.maxHp - h.hp);
    const repair: Cost = {};
    for (const [it, q] of Object.entries(HOUSE_REPAIR) as [ItemId, number][]) repair[it] = Math.max(1, Math.ceil((q * missing * d.repairMult()) / 100));

    const hp = el('div', { class: `hs-hp${h.breached ? ' breached' : ''}` }, [el('div', { class: 'hs-hp-fill' }), el('i', { class: 'hs-hp-mark', title: 'Dưới mức này cửa vỡ' }), el('span', { text: `❤ ${Math.ceil(h.hp)} / ${h.maxHp}` })]);
    (hp.firstElementChild as HTMLElement).style.width = `${pct}%`;
    (hp.children[1] as HTMLElement).style.left = `${HOUSE_BREACH * 100}%`;
    const out: HTMLElement[] = [
      el('div', { class: 'hs-head' }, [
        el('div', { class: 'hs-title' }, [el('b', { text: def.name }), el('span', { class: 'muted', text: `cấp ${h.level}/${HOUSE_MAX_LEVEL}` })]),
        el('div', { class: 'hs-acts' }, [
          d.inside() ? el('button', { class: 'btn btn-small', text: '🏗 Xếp đồ ([[build]])', onclick: () => d.openBuild() }) : el('button', { class: 'btn btn-small', text: '🗺️ Xem trên bản đồ', onclick: () => d.showOnMap() }),
        ]),
      ]),
      hp,
    ];
    if (missing > 0) {
      out.push(
        el('div', { class: 'hs-row' }, [
          el('div', { class: 'hs-grow' }, [
            h.breached ? el('div', { class: 'bad', text: 'Cửa đã vỡ: quái vào được khi có người bên trong. Sửa lên trên vạch để đóng lại.' }) : el('div', { text: 'Sửa hết cần:' }),
            costChips(repair, inv),
          ]),
          el('button', { class: 'btn btn-small', text: '🔨 Sửa ([[repair]])', disabled: !here, title: here ? 'Thiếu nguyên liệu thì sửa được bao nhiêu hay bấy nhiêu' : 'Đứng ở cửa nhà hoặc trong nhà', onclick: () => d.send({ t: 'houseRepair' }) }),
        ]),
      );
    }

    const lv = Math.min(HOUSE_MAX_LEVEL, h.level + 1);
    const next = h.level < HOUSE_MAX_LEVEL ? HOUSE_LEVELS[lv] : null;
    out.push(
      el(
        'div',
        { class: 'hs-floors' },
        houseFloors(lv).map((f) => {
          const isNew = !houseFloors(h.level).includes(f);
          return el('figure', { class: 'hs-floor' }, [floorPlan(h.level, lv, f), el('figcaption', { class: isNew ? 'new' : '', text: `${HOUSE_FLOOR_NAMES[f]}${isNew ? ' (mới)' : ''}` })]);
        }),
      ),
    );
    if (next) {
      const lowLevel = d.playerLevel() < next.level;
      const all = withFund(inv, h.fund);
      const poor = !canAfford(all, next.cost);
      const unlocks = (Object.entries(HOUSE_NEED) as [BuildingType, number][]).filter(([, n]) => n === lv).map(([t]) => BUILDINGS[t].name);
      const why = !here ? 'Đứng ở cửa nhà hoặc trong nhà để nâng cấp' : lowLevel ? `Cần nhân vật cấp ${next.level}` : poor ? 'Chưa đủ nguyên liệu' : '';
      out.push(
        el('div', { class: 'hs-next' }, [
          el('div', { class: 'hs-next-head' }, [el('b', { text: `Lên cấp ${lv}: ${next.name}` }), el('span', { class: lowLevel ? 'bad' : 'muted', text: `nhân vật cấp ${next.level}` })]),
          el('ul', { class: 'hs-adds' }, [
            el('li', {}, [el('i', { class: 'hs-key' }), next.adds]),
            el('li', { text: `Máu nhà ${def.hp} → ${next.hp}` }),
            unlocks.length ? el('li', { text: `Đặt được: ${unlocks.join(', ')}` }) : null,
          ]),
          el('div', { class: 'hs-cost' }, [costChips(next.cost, all)]),
          el('div', { class: 'hs-row' }, [
            el('span', { class: 'hs-grow muted', text: why || 'Đồ đạc trong nhà giữ nguyên chỗ.' }),
            el('button', { class: 'btn btn-primary', text: '⬆️ Nâng cấp', disabled: !!why, onclick: () => d.send({ t: 'houseUpgrade' }) }),
          ]),
        ]),
        el('div', { class: 'section-title', text: '🤝 Góp nguyên liệu' }),
        this.fund.root,
      );
    } else out.push(el('div', { class: 'hs-next' }, [el('b', { text: '👑 Nhà đã đạt cấp cao nhất' })]));
    out.push(el('div', { class: 'hint', text: `Đất riêng ${HOME_CLAIM_RADIUS} ô quanh nhà: người lạ không xây được. Công trình: ${d.built()}/${BUILD_LIMIT}.` }));
    return out;
  }

  private renderGuests(h: HouseState): HTMLElement[] {
    const d = this.deps;
    const a = h.access;
    const out: HTMLElement[] = [];
    if (h.inside.length) out.push(el('div', { class: 'hs-inside', text: `Đang ở trong nhà: ${h.inside.join(', ')}` }));
    out.push(
      el('div', { class: 'section-title', text: 'Ai được vào nhà?' }),
      el(
        'div',
        { class: 'hs-seg' },
        (Object.keys(VISIT_NAMES) as (keyof typeof VISIT_NAMES)[]).map((v) => el('button', { class: `btn btn-small${a.visit === v ? ' on' : ''}`, text: VISIT_NAMES[v], onclick: () => d.send({ t: 'houseAccess', visit: v }) })),
      ),
    );
    const town = el('input', { type: 'checkbox', checked: a.town, onchange: () => d.send({ t: 'houseAccess', town: town.checked }) });
    out.push(el('label', { class: 'hs-town' }, [town, el('span', { text: 'Người cùng thị trấn được dùng công trình và rương của tôi' })]));

    const rightSelect = (value: HouseRight, onchange: (r: HouseRight) => void) => {
      const s = el(
        'select',
        { class: 'hs-right' },
        (Object.keys(RIGHT_NAMES) as HouseRight[]).map((r) => el('option', { value: r, text: RIGHT_NAMES[r][0], selected: r === value, title: RIGHT_NAMES[r][1] })),
      );
      s.addEventListener('change', () => {
        s.blur();
        onchange(s.value as HouseRight);
      });
      return s;
    };
    const keys = Object.keys(a.guests);
    out.push(el('div', { class: 'section-title', text: `Khách mời (${keys.length}/${HOUSE_GUESTS_MAX})` }));
    for (const k of keys) {
      out.push(
        el('div', { class: 'hs-guest' }, [
          el('b', { class: 'hs-grow', text: h.names[k] ?? k }),
          rightSelect(a.guests[k], (right) => d.send({ t: 'houseAccess', guest: { name: k, right } })),
          el('button', { class: 'btn btn-small', text: '✖', title: 'Bỏ khỏi danh sách', onclick: () => d.send({ t: 'houseAccess', guest: { name: k, right: null } }) }),
        ]),
      );
    }
    if (!keys.length) out.push(el('div', { class: 'muted', text: 'Chưa mời ai.' }));

    const free = d.players().filter((p) => p.name !== d.username && !Object.prototype.hasOwnProperty.call(a.guests, p.name.toLowerCase()));
    if (free.length && keys.length < HOUSE_GUESTS_MAX) {
      if (!free.some((p) => p.name === this.guestPick)) this.guestPick = free[0].name;
      const pick = el('select', { class: 'hs-grow' }, free.map((p) => el('option', { value: p.name, text: `${p.nick || p.name}${p.online ? '' : ' (offline)'}`, selected: p.name === this.guestPick })));
      pick.addEventListener('change', () => {
        this.guestPick = pick.value;
        pick.blur();
      });
      out.push(el('div', { class: 'hs-guest' }, [pick, el('button', { class: 'btn btn-primary btn-small', text: '➕ Mời', onclick: () => d.send({ t: 'houseAccess', guest: { name: this.guestPick, right: 'use' } }) })]));
    } else if (!free.length) out.push(el('div', { class: 'hint', text: keys.length ? 'Đã mời hết mọi người.' : 'Chưa có người chơi nào khác để mời.' }));
    const own = d.shareables();
    if (own.length) {
      const pick = el('select', { class: 'hs-grow hs-share-pick' }, own.map((b) => el('option', { value: b.id, text: `${BUILDINGS[b.type].name}${b.lvl && b.lvl > 1 ? ` cấp ${b.lvl}` : ''}: ${shareSummary(b)}`, selected: b.id === this.sharePick })));
      pick.addEventListener('change', () => {
        this.sharePick = pick.value;
        pick.blur();
        this.share.set(this.sharePick);
        this.refresh(true);
      });
      out.push(el('div', { class: 'section-title', text: 'Chia sẻ từng món' }), el('div', { class: 'hs-guest' }, [pick]), this.share.root);
    }
    out.push(el('div', { class: 'hint' }, (Object.keys(RIGHT_NAMES) as HouseRight[]).map((r) => el('div', { text: `${RIGHT_NAMES[r][0]}: ${RIGHT_NAMES[r][1]}.` }))));
    return out;
  }
}
