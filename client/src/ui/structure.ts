/**
 * Survival structures (công trình sinh tồn, shared/survival.ts, 2026-12-18): what a structure does (shared by the
 * crafting panel's "🏗 Công trình" tab) and the structure panel opened with E / right click on one.
 *
 * The panel shows BuildingState.proc (input, output, fuel, progress; farm plot crop, growth, water, fertilizer) and
 * sends C2S struct ops: put (a bag slot that fits: an input or a fuel), take, plant / water / fertilize / harvest,
 * sleep (bed), pickup (asks twice). The server decides everything; the buttons only mirror it.
 */
import { BUILDINGS, CAMPFIRE_RANGE, CAMPFIRE_WARMTH, FERTILIZER_SPEED, ITEMS, PLOT_WATER_SEC, POWER_RANGE, SLEEP_FULL_SEC, STATION_NAMES, countItem, cropOf } from '../../../shared/index';
import type { BuildingDef, BuildingState, Inventory, ItemId, ProcState, StructOp } from '../../../shared/index';
import { el } from '../util/dom';
import { costText, invCountsSig } from './items';
import { Panel } from './panel';
import { toast } from './toast';
import './survival.css';

/** Water items a farm plot can be watered with (any quality; the bottle comes back). */
export const WATER_ITEMS: ItemId[] = ['water_dirty', 'water_filtered', 'water', 'water_pure'];

const it = (id: ItemId) => `${ITEMS[id].icon} ${ITEMS[id].name}`;

function fmtMult(m: number): string {
  return String(m).replace('.', ',');
}

function secText(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} phút ${r} giây` : `${m} phút`;
}

/** What a structure does, one line per feature (crafting tab and the structure panel). */
export function structureLines(def: BuildingDef): string[] {
  const out: string[] = [];
  if (def.process) {
    for (const r of def.process.recipes) out.push(`${it(r.in)} → ${it(r.out)} (${secText(r.sec)} mỗi cái)`);
    out.push(`Chứa tối đa ${def.process.capacity} cái chờ xử lý`);
    if (def.process.fuel?.length) out.push(`Chất đốt / vật lọc: ${def.process.fuel.map((f) => `${it(f.item)} = ${f.units} lượt`).join(', ')}`);
  }
  if (def.rain) out.push(`Trời mưa: 1 ${it(def.rain.out)} mỗi ${secText(def.rain.sec)} (mưa to, bão ×2), chứa ${def.rain.capacity}`);
  if (def.produce) out.push(`Tự có 1 ${it(def.produce.out)} mỗi ${secText(def.produce.sec)}, chứa ${def.produce.capacity}`);
  if (def.farm) out.push('Gieo hạt, tưới nước (bình nước), bón phân, thu hoạch');
  if (def.accepts) out.push(`Kho ${def.container ?? 0} ô, chỉ chứa: ${def.accepts.length > 12 ? 'đồ ăn, nước uống' : def.accepts.map((i) => ITEMS[i].icon).join(' ')}`);
  // Preservation and electricity (agent S, freshness.ts / electric.ts).
  if (def.spoilMult !== undefined) {
    out.push(
      def.spoilMultUnpowered !== undefined
        ? `🕒 Đồ ăn bên trong hỏng chậm: ×${fmtMult(def.spoilMult)} khi có điện, ×${fmtMult(def.spoilMultUnpowered)} khi mất điện`
        : `🕒 Đồ ăn bên trong hỏng chậm: ×${fmtMult(def.spoilMult)} so với trong túi`,
    );
  }
  if (def.power?.produce) out.push(`⚡ Phát ${def.power.produce} điện${def.power.solar ? ' khi có nắng (ít hơn khi mưa, sương; ban đêm không phát)' : ''}`);
  if (def.power?.fuel) out.push(`⛽ Nhiên liệu: ${def.power.fuel.map((f) => `${it(f.item)} = ${secText(f.sec)}`).join(', ')}. Chỉ đốt khi có nơi dùng điện`);
  if (def.power?.use) out.push(`🔌 Cần ${def.power.use} điện (máy phát, pin mặt trời, ắc quy trong ${POWER_RANGE} ô)`);
  if (def.power?.store) out.push(`🔋 Chứa ${def.power.store} điện, sạc bằng điện dư`);
  if (def.power) out.push(`Công trình điện cách nhau tối đa ${POWER_RANGE} ô thì nối thành một mạng (của bạn và thị trấn)`);
  if (def.fire) out.push(`🔥 Khi đang cháy: sưởi ấm +${CAMPFIRE_WARMTH}°C và hong khô trong vòng ${CAMPFIRE_RANGE} ô`);
  if (def.sleep) out.push(`💤 Ngủ ở đây: hồi đầy tỉnh táo trong ${SLEEP_FULL_SEC.BED} giây`);
  if (def.station) out.push(`Trạm: ${STATION_NAMES[def.station]} (đứng gần để chế tạo)`);
  if (def.blocksPlayer) out.push('Chắn lối đi');
  return out;
}

export interface StructureDeps {
  getInv(): Inventory;
  getBuilding(id: string): BuildingState | undefined;
  /** Own structure (pickup allowed); a town member's: everything but pickup. */
  isMine(b: BuildingState): boolean;
  send(id: string, op: StructOp, slot?: number, qty?: number, as?: 'in' | 'fuel'): void;
  /** Water barrel: open its storage in the chest UI. */
  openStorage(b: BuildingState): void;
  /** Medical station: open the crafting panel. */
  openCraft(): void;
  nameOf(username: string): string;
}

export class StructurePanel extends Panel {
  private id: string | null = null;
  private sig = '';
  private pickupAt = 0;
  private readonly content = el('div', { class: 'struct-content' });

  constructor(
    private readonly deps: StructureDeps,
    onClose: () => void,
  ) {
    super('🏗 Công trình', 'panel-struct', onClose);
    this.body.append(this.content);
  }

  get openId(): string | null {
    return this.isOpen ? this.id : null;
  }

  openFor(id: string): void {
    this.id = id;
    this.pickupAt = 0;
    this.show();
  }

  override hide(): void {
    super.hide();
    this.id = null;
  }

  /** The structure is gone (picked up, removed). */
  serverClosed(id: string): void {
    if (this.id === id && this.isOpen) this.hide();
  }

  override refresh(force = false): void {
    if (!this.isOpen || !this.id) return;
    const b = this.deps.getBuilding(this.id);
    if (!b) {
      this.hide();
      return;
    }
    const inv = this.deps.getInv();
    const pickArmed = performance.now() - this.pickupAt < 4000;
    const sig = `${b.id}|${b.type}|${JSON.stringify(b.proc ?? {})}|${invCountsSig(inv)}|${pickArmed}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.content.replaceChildren(...this.render(b, inv, pickArmed));
  }

  private send(op: StructOp, slot?: number, qty?: number, as?: 'in' | 'fuel'): void {
    if (this.id) this.deps.send(this.id, op, slot, qty, as);
  }

  private render(b: BuildingState, inv: Inventory, pickArmed: boolean): Node[] {
    const def = BUILDINGS[b.type];
    const p: ProcState = b.proc ?? {};
    const mine = this.deps.isMine(b);
    const out: (Node | null)[] = [];
    out.push(
      el('div', { class: 'struct-head' }, [
        el('div', { class: 'struct-icon', text: def.icon }),
        el('div', {}, [el('div', { class: 'struct-name', text: def.name }), el('div', { class: 'muted', text: mine ? 'Của bạn' : `Của ${this.deps.nameOf(b.owner)}` })]),
      ]),
    );

    if (def.process) out.push(this.processBox(def, p, inv));
    if (def.rain || def.produce) {
      const box = el('div', { class: 'struct-section' }, [el('div', { class: 'section-title', text: def.rain ? '🌧️ Nước hứng được' : '⛲ Nước giếng' })]);
      box.append(this.outputRow(p));
      out.push(box);
    }
    if (def.farm) out.push(this.farmBox(p, inv));
    if (def.power) out.push(this.powerBox(def, p, inv));
    if (def.accepts && def.container) {
      out.push(
        el('div', { class: 'struct-section' }, [
          el('div', { class: 'muted', text: `Chứa ${def.container} ô: ${def.accepts.map((i) => ITEMS[i].name.toLowerCase()).join(', ')}` }),
          el('button', { class: 'btn btn-primary', text: '📦 Mở thùng', onclick: () => this.deps.openStorage(b) }),
        ]),
      );
    }
    if (def.sleep) {
      out.push(
        el('div', { class: 'struct-section' }, [
          el('button', { class: 'btn btn-primary', text: '💤 Ngủ', onclick: () => this.send('sleep') }),
          el('span', { class: 'hint', text: ` Hồi đầy tỉnh táo trong ${SLEEP_FULL_SEC.BED} giây. Cả server cùng ngủ thì đêm trôi nhanh.` }),
        ]),
      );
    }
    if (def.station === 'medical') {
      out.push(
        el('div', { class: 'struct-section' }, [
          el('div', { class: 'muted', text: 'Đứng gần trạm y tế để chế tạo thuốc, bộ sơ cứu.' }),
          el('button', { class: 'btn', text: '🛠️ Mở bảng Chế tạo (C)', onclick: () => this.deps.openCraft() }),
        ]),
      );
    }
    const lines = structureLines(def);
    if (lines.length) out.push(el('div', { class: 'struct-info' }, lines.map((l) => el('div', { text: `• ${l}` }))));

    // Pickup: the full cost and the contents come back (two clicks).
    const pick = el('button', {
      class: `btn btn-small ${pickArmed ? 'btn-danger' : 'btn-ghost'}`,
      text: pickArmed ? '⚠ Bấm lần nữa để thu lại' : '↩ Thu lại công trình',
      title: `Trả lại đủ nguyên liệu (${costText(def.cost)}) và đồ bên trong`,
      disabled: !mine,
      onclick: () => {
        if (performance.now() - this.pickupAt < 4000) {
          this.pickupAt = 0;
          this.send('pickup');
        } else {
          this.pickupAt = performance.now();
          this.refresh(true);
          window.setTimeout(() => this.refresh(), 4100);
        }
      },
    });
    out.push(el('div', { class: 'struct-foot' }, [pick, mine ? null : el('span', { class: 'hint', text: ' Chỉ chủ công trình mới thu lại được' })]));
    return out.filter((n): n is Node => !!n);
  }

  /** Output stack + "Lấy ra". */
  private outputRow(p: ProcState): HTMLElement {
    const o = p.out && p.out.qty > 0 ? p.out : null;
    return el('div', { class: 'struct-row' }, [
      el('span', { class: 'struct-label', text: 'Thành phẩm:' }),
      el('span', { class: 'struct-stack', text: o ? `${ITEMS[o.item].icon} ${ITEMS[o.item].name} ×${o.qty}` : '—' }),
      el('button', { class: 'btn btn-primary btn-small', text: '📥 Lấy ra', disabled: !o, onclick: () => this.send('take') }),
    ]);
  }

  private processBox(def: BuildingDef, p: ProcState, inv: Inventory): HTMLElement {
    const proc = def.process!;
    const box = el('div', { class: 'struct-section' });
    const i = p.in && p.in.qty > 0 ? p.in : null;
    const fuelDefs = proc.fuel ?? [];
    const fuel = p.fuel ?? 0;
    const prog = Math.max(0, Math.min(1, p.prog ?? 0));
    box.append(
      el('div', { class: 'struct-row' }, [
        el('span', { class: 'struct-label', text: 'Đang chờ:' }),
        el('span', { class: 'struct-stack', text: i ? `${ITEMS[i.item].icon} ${ITEMS[i.item].name} ×${i.qty}` : '— (cho nguyên liệu vào)' }),
      ]),
    );
    const fill = el('div', { class: 'struct-prog-fill' });
    fill.style.width = `${prog * 100}%`;
    const working = !!i && (fuelDefs.length === 0 || fuel > 0);
    box.append(
      el('div', { class: `struct-prog${working ? ' on' : ''}` }, [fill, el('span', { text: i ? (working ? `Đang làm… ${Math.round(prog * 100)}%` : '⏸ Hết chất đốt') : 'Nghỉ' })]),
    );
    if (fuelDefs.length) {
      box.append(
        el('div', { class: `struct-row${fuel <= 0 ? ' warn' : ''}` }, [
          el('span', { class: 'struct-label', text: def.fire ? '🔥 Chất đốt:' : '⚫ Vật lọc:' }),
          el('span', { class: 'struct-stack', text: `${fuel} lượt` }),
          el('span', { class: 'muted', text: `(${fuelDefs.map((f) => `${ITEMS[f.item].icon}=${f.units}`).join(', ')})` }),
        ]),
      );
    }
    box.append(this.outputRow(p));

    // Bag items that fit: inputs (recipes), fuels. An item that is both (wood in a campfire) gets two button sets.
    const inputs = new Set(proc.recipes.map((r) => r.in));
    const fuels = new Set(fuelDefs.map((f) => f.item));
    const rows: HTMLElement[] = [];
    const seen = new Set<ItemId>();
    inv.forEach((s, slot) => {
      if (!s || seen.has(s.item) || (!inputs.has(s.item) && !fuels.has(s.item))) return;
      seen.add(s.item);
      const total = countItem(inv, s.item);
      const both = inputs.has(s.item) && fuels.has(s.item);
      const roles: ('in' | 'fuel')[] = [];
      if (inputs.has(s.item)) roles.push('in');
      if (fuels.has(s.item)) roles.push('fuel');
      for (const role of roles) {
        const r = proc.recipes.find((x) => x.in === s.item);
        const what = role === 'in' ? (r ? `→ ${ITEMS[r.out].icon}` : '') : def.fire ? '🔥 đốt' : '⚫ lọc';
        const as = both ? role : undefined;
        rows.push(
          el('div', { class: 'struct-put' }, [
            el('span', { class: 'struct-put-name', text: `${ITEMS[s.item].icon} ${ITEMS[s.item].name} (${total}) ${what}` }),
            el('button', { class: 'btn btn-small', text: '+1', onclick: () => this.send('put', slot, 1, as) }),
            el('button', { class: 'btn btn-small', text: '+5', disabled: s.qty < 2, onclick: () => this.send('put', slot, Math.min(5, s.qty), as) }),
            el('button', { class: 'btn btn-small btn-primary', text: `Cho cả ô (${s.qty})`, onclick: () => this.send('put', slot, undefined, as) }),
          ]),
        );
      }
    });
    box.append(el('div', { class: 'section-title', text: '➕ Cho vào từ túi' }));
    if (rows.length) box.append(...rows);
    else
      box.append(
        el('div', {
          class: 'muted',
          text: `Túi không có gì dùng được. Nhận: ${[...inputs].map((x) => ITEMS[x].icon).join(' ')}${fuels.size ? ` · chất đốt ${[...fuels].map((x) => ITEMS[x].icon).join(' ')}` : ''}`,
        }),
      );
    return box;
  }

  /** Electricity (agent S): status of this building and its network; generator fuel buttons. */
  private powerBox(def: BuildingDef, p: ProcState, inv: Inventory): HTMLElement {
    const pw = def.power!;
    const box = el('div', { class: 'struct-section' }, [el('div', { class: 'section-title', text: '⚡ Điện' })]);
    const row = (label: string, text: string, warn = false) =>
      el('div', { class: `struct-row${warn ? ' warn' : ''}` }, [el('span', { class: 'struct-label', text: label }), el('span', { class: 'struct-stack', text })]);
    if (pw.use) box.append(row('Trạng thái:', (p.pw ?? 0) > 0 ? '✅ Có điện' : '❌ Mất điện', !((p.pw ?? 0) > 0)));
    if (pw.produce) box.append(row('Đang phát:', (p.pw ?? 0) > 0 ? `${p.pw} ⚡` : pw.fuel && !(p.fuel ?? 0) ? 'tắt (hết nhiên liệu)' : 'nghỉ (không cần điện)', !((p.pw ?? 0) > 0)));
    if (pw.fuel) box.append(row('⛽ Nhiên liệu:', (p.fuel ?? 0) > 0 ? `còn ${secText(p.fuel ?? 0)}` : 'hết', !((p.fuel ?? 0) > 0)));
    if (pw.store) box.append(row('🔋 Đang chứa:', `${Math.round(p.chg ?? 0)} / ${pw.store}`));
    if (p.net) {
      const [prod, use, stored, cap] = p.net;
      box.append(el('div', { class: 'muted', text: `Mạng điện: phát ${prod} · dùng ${use}${cap ? ` · ắc quy ${stored}/${cap}` : ''}` }));
    }
    if (pw.fuel) {
      const fuels = new Set(pw.fuel.map((f) => f.item));
      const seen = new Set<ItemId>();
      const rows: HTMLElement[] = [];
      inv.forEach((s, slot) => {
        if (!s || !fuels.has(s.item) || seen.has(s.item)) return;
        seen.add(s.item);
        rows.push(
          el('div', { class: 'struct-put' }, [
            el('span', { class: 'struct-put-name', text: `${ITEMS[s.item].icon} ${ITEMS[s.item].name} (${countItem(inv, s.item)})` }),
            el('button', { class: 'btn btn-small', text: '+1', onclick: () => this.send('put', slot, 1, 'fuel') }),
            el('button', { class: 'btn btn-small', text: '+5', disabled: s.qty < 2, onclick: () => this.send('put', slot, Math.min(5, s.qty), 'fuel') }),
            el('button', { class: 'btn btn-small btn-primary', text: `Cả ô (${s.qty})`, onclick: () => this.send('put', slot, undefined, 'fuel') }),
          ]),
        );
      });
      box.append(el('div', { class: 'section-title', text: '➕ Thêm nhiên liệu' }));
      if (rows.length) box.append(...rows);
      else box.append(el('div', { class: 'muted', text: `Túi không có nhiên liệu: ${[...fuels].map((x) => ITEMS[x].icon).join(' ')}` }));
    }
    return box;
  }

  private farmBox(p: ProcState, inv: Inventory): HTMLElement {
    const box = el('div', { class: 'struct-section' });
    const crop = p.crop ? cropOf(p.crop) : undefined;
    if (!p.crop) {
      box.append(el('div', { class: 'section-title', text: '🌱 Gieo hạt' }));
      const seeds: HTMLElement[] = [];
      const seen = new Set<ItemId>();
      inv.forEach((s, slot) => {
        if (!s || !ITEMS[s.item].seed || seen.has(s.item)) return;
        seen.add(s.item);
        const c = cropOf(s.item);
        seeds.push(
          el('div', { class: 'struct-put' }, [
            el('span', { class: 'struct-put-name', text: `${ITEMS[s.item].icon} ${ITEMS[s.item].name} (${countItem(inv, s.item)})${c ? ` → ${c.name}, ${secText(c.growSec)}` : ''}` }),
            el('button', { class: 'btn btn-small btn-primary', text: 'Gieo', onclick: () => this.send('plant', slot) }),
          ]),
        );
      });
      if (seeds.length) box.append(...seeds);
      else box.append(el('div', { class: 'muted', text: 'Không có hạt giống. Hái bụi cây có thể rơi hạt cà rốt, khoai; bụi thảo dược rơi hạt thảo dược.' }));
      return box;
    }
    const grow = Math.max(0, Math.min(1, p.grow ?? 0));
    const ripe = grow >= 1;
    const water = Math.max(0, p.water ?? 0);
    box.append(el('div', { class: 'section-title', text: `${ITEMS[crop?.out ?? p.crop].icon} ${crop?.name ?? ITEMS[p.crop].name}${ripe ? ' · đã chín!' : ''}` }));
    const fill = el('div', { class: 'struct-prog-fill' });
    fill.style.width = `${grow * 100}%`;
    let left = '';
    if (!ripe && crop) {
      const sec = ((1 - grow) * crop.growSec) / (p.fert ? FERTILIZER_SPEED : 1);
      left = water > 0 ? ` · còn ~${secText(sec)}` : ' · ⏸ cần tưới';
    }
    box.append(el('div', { class: `struct-prog grow${ripe ? ' ripe' : water > 0 ? ' on' : ''}` }, [fill, el('span', { text: `Lớn ${Math.round(grow * 100)}%${left}` })]));
    box.append(
      el('div', { class: `struct-row${water <= 0 && !ripe ? ' warn' : ''}` }, [
        el('span', { class: 'struct-label', text: '💧 Nước:' }),
        el('span', { class: 'struct-stack', text: water > 0 ? `còn ${secText(water)}` : 'khô (trời mưa tự tưới)' }),
      ]),
      el('div', { class: 'struct-row' }, [
        el('span', { class: 'struct-label', text: '💩 Phân bón:' }),
        el('span', { class: 'struct-stack', text: p.fert ? `đã bón (lớn nhanh ×${FERTILIZER_SPEED})` : 'chưa bón' }),
      ]),
    );
    const actions = el('div', { class: 'struct-actions' });
    if (ripe) actions.append(el('button', { class: 'btn btn-primary', text: '🧺 Thu hoạch', onclick: () => this.send('harvest') }));
    else {
      const wSlot = inv.findIndex((s) => !!s && WATER_ITEMS.includes(s.item));
      actions.append(
        el('button', {
          class: 'btn',
          text: wSlot >= 0 ? `💧 Tưới (${ITEMS[inv[wSlot]!.item].icon})` : '💧 Tưới',
          title: wSlot >= 0 ? `Một lần tưới giữ ẩm ${secText(PLOT_WATER_SEC)}` : 'Cần một bình nước (loại nào cũng được)',
          disabled: wSlot < 0,
          onclick: () => this.send('water', wSlot),
        }),
      );
      const fSlot = inv.findIndex((s) => !!s && !!ITEMS[s.item].fertilizer);
      actions.append(
        el('button', {
          class: 'btn',
          text: '💩 Bón phân',
          title: fSlot >= 0 ? `Lớn nhanh ×${FERTILIZER_SPEED} tới khi thu hoạch` : 'Cần phân bón (thùng ủ phân)',
          disabled: fSlot < 0 || !!p.fert,
          onclick: () => this.send('fertilize', fSlot),
        }),
      );
    }
    box.append(actions);
    return box;
  }
}

/** Toast after a placement / struct error is the server's job; this is a local "where is it" helper. */
export function placeHint(type: string): void {
  toast(`🏗 Chọn ô để đặt ${BUILDINGS[type as keyof typeof BUILDINGS]?.name ?? type}: chuột trái đặt, chuột phải / Esc hủy`, 'info', 4000);
}
