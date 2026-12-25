/**
 * Everything about how the character looks (shared/appearance.ts): LookEditor (the person), WardrobeEditor (cosmetics over the gear) and the
 * panel that holds both next to a preview that can be turned. LookEditor and WardrobeEditor also build the character creation (classPicker.ts).
 *
 * Every choice is shown as a small picture of the own character wearing it; only the open tab is painted, a few pictures per frame.
 */
import {
  COS_SLOTS, COS_SLOT_NAMES, COSMETIC, COSMETICS, HIDEABLE, HIDEABLE_NAMES, LOOK_BEARDS, LOOK_FACES, LOOK_HAIRS, LOOK_MARKS, RACES, RACE_FEATURES, cosFor, cosOpen, cosSlotOpen, newWardrobe, raceOf, randomLook,
} from '../../../shared/index';
import type { C2S, ClassId, CosSlot, CosmeticDef, ItemId, Look, RaceId, SelfState, Wardrobe } from '../../../shared/index';
import { raceEyes } from '../game/art/face';
import { raceHairColors, raceSkins } from '../game/art/raceBody';
import { drawThumb, type ThumbCrop } from '../game/characters';
import { el } from '../util/dom';
import { Panel } from './panel';
import { animatePreview, turntable, type PreviewOpts } from './preview';
import './looks.css';

// ---------------------------------------------------------------- pictures of choices

/** Paints pictures over several frames so a tab opens at once. A new batch drops the rest of the old one. */
class Painter {
  private jobs: (() => void)[] = [];
  private raf = 0;
  run(jobs: (() => void)[]): void {
    this.jobs = jobs;
    if (!this.raf) this.raf = requestAnimationFrame(this.step);
  }
  private readonly step = (): void => {
    const t = performance.now();
    while (this.jobs.length && performance.now() - t < 7) this.jobs.shift()!();
    this.raf = this.jobs.length ? requestAnimationFrame(this.step) : 0;
  };
}

interface Tile {
  root: HTMLButtonElement;
  pic: HTMLCanvasElement;
}
function tile(name: string, crop: ThumbCrop, pick: () => void, title = name): Tile {
  const pic = el('canvas', { class: `lk-pic ${crop}` });
  pic.width = crop === 'head' ? 96 : 104;
  pic.height = crop === 'head' ? 88 : 136;
  const root = el('button', { class: 'lk-tile', type: 'button', title, onclick: pick }, [pic, el('span', { text: name })]);
  return { root, pic };
}

// ---------------------------------------------------------------- the person

type LookTab = 'body' | 'face' | 'hair' | 'race';
const LOOK_TABS: [LookTab, string][] = [['body', '🧍 Cơ thể'], ['face', '🙂 Khuôn mặt'], ['hair', '💇 Tóc'], ['race', '✨ Nét riêng']];

export class LookEditor {
  readonly root: HTMLElement;
  private look: Look;
  private tab: LookTab = 'body';
  private readonly tabBtns = new Map<LookTab, HTMLButtonElement>();
  private readonly page = el('div', { class: 'lk-page' });
  private readonly painter = new Painter();
  /** Clothes shown on the small pictures. */
  ward: Wardrobe | null = null;

  constructor(
    initial: Look,
    private readonly onChange: (look: Look) => void,
  ) {
    this.look = { ...initial };
    const tabs = el('div', { class: 'lk-tabs' });
    for (const [id, name] of LOOK_TABS) {
      const b = el('button', { class: 'lk-tab', type: 'button', text: name, onclick: () => this.open(id) });
      this.tabBtns.set(id, b);
      tabs.append(b);
    }
    this.root = el('div', { class: 'look-editor' }, [
      tabs,
      this.page,
      el('button', { class: 'btn btn-small btn-ghost look-random', type: 'button', text: '🎲 Ngẫu nhiên', onclick: () => this.set(randomLook(Math.random, raceOf(this.look))) }),
    ]);
    this.open(this.tab);
  }

  get value(): Look {
    return { ...this.look };
  }

  setValue(look: Look): void {
    this.look = { ...look };
    this.paint();
  }

  /** Another people: colours and features are theirs, so those choices start again. */
  setRace(race: RaceId): void {
    const { body, hair, hairColor, face } = this.look;
    this.look = { ...(race === 'human' ? null : { race }), body, skin: 0, hair, hairColor, ...(face ? { face } : null) };
    this.paint();
    this.onChange(this.value);
  }

  private open(tab: LookTab): void {
    this.tab = tab;
    for (const [id, b] of this.tabBtns) b.classList.toggle('on', id === tab);
    this.paint();
  }

  private set(p: Partial<Look>): void {
    this.look = { ...this.look, ...p };
    this.paint();
    this.onChange(this.value);
  }

  private swatches(title: string, list: readonly string[], cur: number, pick: (i: number) => Partial<Look>): HTMLElement[] {
    return [
      el('div', { class: 'look-label', text: title }),
      el('div', { class: 'look-row' }, list.map((c, i) => {
        const b = el('button', { class: `look-swatch${i === cur ? ' on' : ''}`, type: 'button', title: `${title} ${i + 1}`, onclick: () => this.set(pick(i)) });
        b.style.background = c;
        return b;
      })),
    ];
  }

  private tiles(title: string, names: readonly string[], cur: number, crop: ThumbCrop, pick: (i: number) => Partial<Look>, jobs: (() => void)[]): HTMLElement[] {
    const base = this.look;
    return [
      el('div', { class: 'look-label', text: title }),
      el('div', { class: `lk-tiles ${crop}` }, names.map((name, i) => {
        const t = tile(name, crop, () => this.set(pick(i)));
        t.root.classList.toggle('on', i === cur);
        jobs.push(() => drawThumb(t.pic, { ...base, ...pick(i) }, this.ward, null, crop));
        return t.root;
      })),
    ];
  }

  private paint(): void {
    const l = this.look;
    const race = raceOf(l);
    const jobs: (() => void)[] = [];
    let page: HTMLElement[];
    if (this.tab === 'body') {
      page = [
        ...this.tiles('Dáng người', ['Nam', 'Nữ'], l.body === 'f' ? 1 : 0, 'body', (i) => ({ body: i ? 'f' : 'm' }), jobs),
        ...this.swatches(race === 'slime' ? 'Màu thân' : 'Màu da', raceSkins(race), l.skin, (skin) => ({ skin })),
      ];
    } else if (this.tab === 'face') {
      page = [
        ...this.tiles('Nét mặt', LOOK_FACES, l.face ?? 0, 'head', (face) => ({ face }), jobs),
        ...this.swatches(race === 'slime' ? 'Màu mắt và lõi' : 'Màu mắt', raceEyes(race), l.eyes ?? 0, (eyes) => ({ eyes })),
        ...this.tiles('Dấu trên mặt', LOOK_MARKS, l.mark ?? 0, 'head', (mark) => ({ mark }), jobs),
      ];
    } else if (this.tab === 'hair') {
      if (race === 'slime') page = [el('p', { class: 'muted', text: 'Slime không có tóc. Dáng đầu ở mục Nét riêng.' })];
      else {
        page = [...this.swatches('Màu tóc', raceHairColors(race), l.hairColor, (hairColor) => ({ hairColor })), ...this.tiles('Kiểu tóc', LOOK_HAIRS, l.hair, 'head', (hair) => ({ hair }), jobs)];
        if (l.body === 'm' && race !== 'dwarf') page.push(...this.tiles('Râu', LOOK_BEARDS, l.beard ?? 0, 'head', (beard) => ({ beard }), jobs));
      }
    } else {
      const bodyShown = new Set<string>(['Cánh', 'Đuôi', 'Lõi', 'Cánh và đuôi', 'Hoa văn vảy', 'Áo khoác', 'Hào quang', 'Linh hồn', 'Trâm cài']);
      page = RACE_FEATURES[race].flatMap((f, k) => this.tiles(f.name, f.options, (k ? l.pat : l.feat) ?? 0, bodyShown.has(f.name) ? 'body' : 'head', (i) => (k ? { pat: i } : { feat: i }), jobs));
    }
    this.page.replaceChildren(...page);
    this.painter.run(jobs);
  }
}

// ---------------------------------------------------------------- the wardrobe

export interface WardrobeCtx {
  look: Look;
  level: number;
  cls: ClassId | null;
}

/** Cosmetics by slot, hidden gear and the switch that puts everything away. `slots` limits it (creation: outfits only). */
export class WardrobeEditor {
  readonly root = el('div', { class: 'wd' });
  private ward: Wardrobe = newWardrobe();
  private slot: CosSlot = 'outfit';
  private readonly painter = new Painter();
  private readonly page = el('div', { class: 'lk-page' });
  private readonly slotRow = el('div', { class: 'wd-slots' });
  private readonly foot = el('div', { class: 'wd-foot' });

  constructor(
    private readonly ctx: () => WardrobeCtx,
    private readonly onChange: (w: Wardrobe) => void,
    private readonly slots: readonly CosSlot[] = COS_SLOTS,
  ) {
    this.root.append(...(slots.length > 1 ? [this.slotRow] : []), this.page, ...(slots.length > 1 ? [this.foot] : []));
  }

  get value(): Wardrobe {
    return this.ward;
  }
  setValue(w: Wardrobe): void {
    this.ward = w;
    this.paint();
  }

  private put(w: Wardrobe): void {
    this.ward = w;
    this.paint();
    this.onChange(w);
  }
  private wear(id: string | null): void {
    const wear = { ...this.ward.wear };
    if (id) wear[this.slot] = id;
    else delete wear[this.slot];
    this.put({ wear, hide: this.ward.hide });
  }

  paint(): void {
    const { look, level, cls } = this.ctx();
    const race = raceOf(look);
    const w = this.ward;
    this.slotRow.replaceChildren(
      ...this.slots.filter((s) => cosSlotOpen(race, s)).map((s) =>
        el('button', { class: `lk-tab${s === this.slot ? ' on' : ''}${w.wear[s] ? ' worn' : ''}`, type: 'button', onclick: () => { this.slot = s; this.paint(); } }, [`${COS_SLOT_NAMES[s].icon} ${COS_SLOT_NAMES[s].name}`]),
      ),
    );
    const s = this.slot;
    const crop: ThumbCrop = s === 'head' || s === 'face' || s === 'jewel' ? 'head' : s === 'cloak' || s === 'back' ? 'back' : 'body';
    const jobs: (() => void)[] = [];
    const add = (c: CosmeticDef | null): HTMLElement => {
      const open = !c || cosOpen(c, level, race);
      const shown = c ? cosFor(c.id, race) : null;
      const swap = c && shown && shown.id !== c.id ? shown : null;
      const other = c?.races ? `Dành cho ${c.races.map((r) => RACES[r].name).join(', ')}` : '';
      const lines = [c?.desc, c?.season, other, swap ? `Tộc của bạn mặc: ${swap.name}` : '', open ? '' : level < (c?.level ?? 1) ? `Mở ở cấp ${c?.level}` : 'Tộc của bạn không mặc được'].filter(Boolean);
      const t = tile(c?.name ?? 'Không', crop, () => open && this.wear(c?.id ?? null), lines.join('. ') || c?.name || 'Bỏ ra');
      t.root.classList.toggle('on', (w.wear[s] ?? null) === (c?.id ?? null));
      t.root.classList.toggle('locked', !open);
      if (!open) t.root.append(el('i', { class: 'wd-lock', text: level < (c?.level ?? 1) ? `🔒 Cấp ${c?.level}` : '🔒 Khác tộc' }));
      else if (c?.season) t.root.append(el('i', { class: 'wd-season', text: c.season }));
      else if (swap) t.root.append(el('i', { class: 'wd-season', text: `→ ${swap.name}` }));
      const wear = { ...w.wear };
      if (c) wear[s] = c.id;
      else delete wear[s];
      jobs.push(() => drawThumb(t.pic, look, { wear, hide: w.hide }, cls, crop, s === 'weapon'));
      return t.root;
    };
    const list = COSMETICS.filter((c) => c.slot === s);
    this.page.replaceChildren(el('div', { class: `lk-tiles ${crop === 'head' ? 'head' : 'body'}` }, [add(null), ...list.map(add)]));
    this.foot.replaceChildren(
      el('div', { class: 'look-label', text: 'Ẩn đồ đang mặc (chỉ số vẫn giữ)' }),
      el('div', { class: 'look-row' }, HIDEABLE.map((h) => el('button', { class: `look-pill small${w.hide.includes(h) ? ' on' : ''}`, type: 'button', text: HIDEABLE_NAMES[h], onclick: () => this.put({ ...w, hide: w.hide.includes(h) ? w.hide.filter((x) => x !== h) : [...w.hide, h] }) }))),
      el('div', { class: 'look-row' }, [
        el('button', { class: `look-pill${w.off ? '' : ' on'}`, type: 'button', text: w.off ? '👁️ Đang cất trang phục: bấm để mặc lại' : '👁️ Đang hiện trang phục', onclick: () => this.put(w.off ? { wear: w.wear, hide: w.hide } : { ...w, off: true }) }),
        el('button', { class: 'look-pill', type: 'button', text: '♻️ Bỏ hết', onclick: () => this.put(newWardrobe()) }),
      ]),
    );
    this.painter.run(jobs);
  }
}

// ---------------------------------------------------------------- the panel

export interface LooksDeps {
  getMe(): SelfState;
  send(msg: C2S): void;
}

/** "👗 Ngoại hình": a large preview that can be turned, the person and the wardrobe. Changes show at once and are saved a moment later. */
export class LooksPanel extends Panel {
  private readonly canvas = el('canvas', { class: 'lp-canvas' });
  private readonly turn = turntable(this.canvas);
  private readonly look: LookEditor;
  private readonly ward: WardrobeEditor;
  private readonly side = el('div', { class: 'lp-side' });
  private readonly tabs = new Map<'look' | 'ward', HTMLButtonElement>();
  private readonly gearBtn: HTMLButtonElement;
  private tab: 'look' | 'ward' = 'ward';
  private stop: (() => void) | null = null;
  private timer = 0;
  private pending: C2S[] = [];
  /** Preview without class, armor and weapon. */
  private plain = false;

  constructor(
    private readonly deps: LooksDeps,
    onClose: () => void,
  ) {
    super('👗 Ngoại hình', 'panel-looks', onClose);
    this.look = new LookEditor(deps.getMe().look, (look) => this.later({ t: 'look', look }));
    this.ward = new WardrobeEditor(
      () => ({ look: this.look.value, level: deps.getMe().level, cls: deps.getMe().cls }),
      (ward) => {
        this.look.ward = ward;
        this.later({ t: 'wardrobe', ward });
      },
    );
    const head = el('div', { class: 'lp-tabs' });
    for (const [id, name] of [['ward', '👗 Tủ đồ'], ['look', '🎨 Con người']] as const) {
      const b = el('button', { class: 'lk-tab big', type: 'button', text: name, onclick: () => this.open(id) });
      this.tabs.set(id, b);
      head.append(b);
    }
    this.gearBtn = el('button', { class: 'look-pill small', type: 'button', onclick: () => { this.plain = !this.plain; this.paintGear(); } });
    this.paintGear();
    this.body.append(
      el('div', { class: 'lp-grid' }, [
        el('div', { class: 'lp-stage' }, [this.canvas, this.turn.buttons, this.gearBtn]),
        el('div', { class: 'lp-main' }, [head, this.side, el('small', { class: 'muted', text: 'Trang phục chỉ đổi vẻ ngoài, không đổi chỉ số. Tộc không đổi được.' })]),
      ]),
    );
  }

  private paintGear(): void {
    this.gearBtn.textContent = this.plain ? '⚔️ Xem với trang bị' : '🧍 Xem không trang bị';
  }
  private open(tab: 'look' | 'ward'): void {
    this.tab = tab;
    for (const [id, b] of this.tabs) b.classList.toggle('on', id === tab);
    if (tab === 'ward') this.ward.paint();
    this.side.replaceChildren(tab === 'look' ? this.look.root : this.ward.root);
  }

  /** The server hears about a change half a second after the last click. */
  private later(m: C2S): void {
    this.pending = [...this.pending.filter((x) => x.t !== m.t), m];
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 500);
  }
  private flush(): void {
    window.clearTimeout(this.timer);
    for (const m of this.pending) this.deps.send(m);
    this.pending = [];
  }

  override show(): void {
    super.show();
    const me = this.deps.getMe();
    this.look.ward = me.ward;
    this.look.setValue(me.look);
    this.ward.setValue(me.ward);
    this.open(this.tab);
    this.stop?.();
    this.stop = animatePreview(this.canvas, () => ({ ...(this.plain ? { cls: null, look: this.look.value, held: null } : wornPreview(this.deps.getMe(), this.look.value)), ward: this.ward.value, dir: this.turn.dir }), false);
  }
  override hide(): void {
    super.hide();
    this.flush();
    this.stop?.();
    this.stop = null;
  }
}

/** Preview input of the own character with everything it wears and holds. */
export function wornPreview(me: SelfState, look: Look = me.look): Omit<PreviewOpts, 't' | 'anim'> {
  const item = (s: 'armor' | 'offhand' | 'head' | 'bag' | 'cloak'): ItemId | null => me.equip?.[s]?.item ?? null;
  return { cls: me.cls, asc: me.asc?.[me.asc.length - 1] ?? null, look, armor: item('armor'), shield: item('offhand'), head: item('head'), bag: item('bag'), cloak: item('cloak'), held: me.inv[me.sel]?.item ?? null, ward: me.ward };
}
/** Name of the worn outfit, for the character panel. */
export const outfitName = (w: Wardrobe | undefined): string => (w && !w.off && w.wear.outfit ? (COSMETIC[w.wear.outfit]?.name ?? '') : '');
