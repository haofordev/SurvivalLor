/**
 * "👥 Chia sẻ" of one own building (shared/party.ts BuildingShare): who may use it, in plain words, and guests by name. One
 * component for the crafting building, chest and structure panels and the house panel; it hides itself for buildings of others.
 */
import { CRAFT_STATIONS, BUILDINGS, SHARE_GUESTS_MAX, SHARE_MODE_NAME, isCraftStation } from '../../../shared/index';
import type { BuildingState, BuildingType, C2S, PlayerListEntry, ShareMode } from '../../../shared/index';
import { el } from '../util/dom';
import './party.css';

export interface ShareDeps {
  building(id: string): BuildingState | undefined;
  username: string;
  /** The last player list; asked for again (C2S players) when the box opens. */
  players(): readonly PlayerListEntry[];
  inParty(): boolean;
  send(msg: C2S): void;
}

const MODE_ICON: Record<ShareMode, string> = { house: '🏠', private: '🔒', party: '🚩', all: '🌍' };
const MODE_HINT: Record<ShareMode, string> = {
  house: 'Người cùng thị trấn và khách bạn cho “Dùng đồ” trong nhà.',
  private: 'Không ai khác dùng được, kể cả khách trong nhà.',
  party: 'Như Theo quyền nhà, thêm mọi người trong tổ đội hiện tại của bạn.',
  all: 'Ai đi ngang cũng dùng được.',
};
const MODES = Object.keys(SHARE_MODE_NAME) as ShareMode[];

/** Buildings somebody can use: crafting buildings, storage, beds, cooking and water structures, pens, plots, power. */
export function shareable(type: BuildingType): boolean {
  const d = BUILDINGS[type];
  return type !== 'core' && (isCraftStation(type) || (CRAFT_STATIONS as readonly string[]).includes(type) || !!d.container || !!d.place || type === 'home_chest' || type === 'bed');
}

export const shareSummary = (b: BuildingState): string => {
  const m = b.share?.mode ?? 'house';
  const n = b.share?.guests.length ?? 0;
  return `${MODE_ICON[m]} ${SHARE_MODE_NAME[m]}${n ? ` + ${n} khách` : ''}`;
};

export class ShareBox {
  readonly root = el('div', { class: 'sh hidden' });
  private id = '';
  private open = false;
  private sig = '';
  private pick = '';

  /** `folded`: a button opens it; otherwise it is always open (a tab of its own). */
  constructor(
    private readonly d: ShareDeps,
    private readonly folded = true,
  ) {}

  /** The building shown now ('' = none). */
  set(id: string): void {
    if (id === this.id) return;
    this.id = id;
    this.open = false;
    this.pick = '';
    this.sig = '';
    if (id && !this.folded) this.d.send({ t: 'players' });
    this.refresh(true);
  }

  refresh(force = false): void {
    const b = this.id ? this.d.building(this.id) : undefined;
    const mine = !!b && b.owner === this.d.username && shareable(b.type);
    this.root.classList.toggle('hidden', !mine);
    if (!b || !mine) return;
    const open = this.open || !this.folded;
    const people = open ? this.d.players().map((p) => `${p.name}${p.nick ?? ''}${p.online ? 1 : 0}`).join() : '';
    const sig = `${this.id}|${open}|${JSON.stringify(b.share ?? null)}|${people}|${this.d.inParty()}`;
    if (!force && sig === this.sig) return;
    // An open drop-down must not be rebuilt under the finger.
    if (!force && document.activeElement instanceof HTMLSelectElement && this.root.contains(document.activeElement)) return;
    this.sig = sig;
    this.root.classList.toggle('open', open);
    const kids: Node[] = [];
    if (this.folded) {
      kids.push(
        el('button', { class: 'sh-toggle', type: 'button', onclick: () => this.toggle() }, [el('b', { text: '👥 Chia sẻ' }), el('span', { text: shareSummary(b) }), el('i', { text: open ? '▴' : '▾' })]),
      );
    }
    if (open) kids.push(...this.body(b));
    this.root.replaceChildren(...kids);
  }

  private toggle(): void {
    this.open = !this.open;
    if (this.open) this.d.send({ t: 'players' });
    this.refresh(true);
  }

  private body(b: BuildingState): Node[] {
    const d = this.d;
    const mode = b.share?.mode ?? 'house';
    const guests = b.share?.guests ?? [];
    const names = b.share?.names ?? {};
    const out: Node[] = [
      el('div', { class: 'sh-h', text: 'Ai được dùng?' }),
      el('div', { class: 'sh-modes' }, MODES.map((m) =>
        el('button', { class: `sh-mode${m === mode ? ' on' : ''}`, type: 'button', 'data-mode': m, onclick: () => d.send({ t: 'buildingShare', id: b.id, mode: m }) }, [
          el('b', { text: `${MODE_ICON[m]} ${SHARE_MODE_NAME[m]}` }),
          el('small', { text: m === 'party' && !d.inParty() ? `${MODE_HINT[m]} Bây giờ bạn chưa có tổ đội.` : MODE_HINT[m] }),
        ]),
      )),
      el('div', { class: 'sh-h', text: `Khách của riêng công trình này (${guests.length}/${SHARE_GUESTS_MAX})` }),
    ];
    if (guests.length) {
      out.push(
        el('div', { class: 'sh-guests' }, guests.map((k) =>
          el('span', { class: 'sh-guest' }, [names[k] ?? k, el('button', { type: 'button', text: '✖', title: `Bỏ ${names[k] ?? k}`, onclick: () => d.send({ t: 'buildingShare', id: b.id, guest: { name: k, on: false } }) })]),
        )),
      );
    }
    const free = d.players().filter((p) => p.name !== d.username && !guests.includes(p.name.toLowerCase()));
    if (free.length && guests.length < SHARE_GUESTS_MAX) {
      if (!free.some((p) => p.name === this.pick)) this.pick = free[0].name;
      const sel = el('select', { class: 'sh-pick' }, free.map((p) => el('option', { value: p.name, text: `${p.nick || p.name}${p.online ? '' : ' (offline)'}`, selected: p.name === this.pick })));
      sel.addEventListener('change', () => {
        this.pick = sel.value;
        sel.blur();
      });
      out.push(el('div', { class: 'sh-add' }, [sel, el('button', { class: 'btn btn-small btn-primary', text: '➕ Thêm', onclick: () => d.send({ t: 'buildingShare', id: b.id, guest: { name: this.pick, on: true } }) })]));
    } else if (!guests.length) out.push(el('div', { class: 'muted', text: 'Chưa có người chơi nào khác để thêm.' }));
    out.push(el('div', { class: 'muted', text: 'Khách luôn dùng được, dù chọn mức nào ở trên. Dùng là mở, cất, lấy, chế tạo, nấu, ngủ; không ai dỡ, dời hay chia sẻ lại được.' }));
    return out;
  }
}
