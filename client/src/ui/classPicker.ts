/**
 * Class picker (chọn lớp nhân vật, shared/classes.ts; RPG overhaul 2026-12-18). Full-screen over the game while
 * SelfState.cls is null (new characters, and characters from before the overhaul on their next login): four class
 * cards, a live animated preview, the look (Nam / Nữ, skin, hair style, hair color), and "Bắt đầu" → C2S classPick.
 * Game shows / hides it and moves the chat into it so players can still talk while choosing.
 *
 * LookEditor is shared with the character panel (O, "Đổi ngoại hình").
 */
import { ATTR_IDS, ATTR_INFO, CLASSES, CLASS_IDS, ITEMS, LOOK_HAIRS, LOOK_HAIR_COLORS, LOOK_SKINS, SKILLS, randomLook } from '../../../shared/index';
import type { ClassId, Look } from '../../../shared/index';
import { el } from '../util/dom';
import { animatePreview } from './preview';
import './rpg.css';
import { bindTip } from './tooltip';

// ---------------------------------------------------------------- look editor

export class LookEditor {
  readonly root: HTMLElement;
  private look: Look;
  private readonly bodyBtns: HTMLButtonElement[] = [];
  private readonly skinBtns: HTMLButtonElement[] = [];
  private readonly hairBtns: HTMLButtonElement[] = [];
  private readonly colorBtns: HTMLButtonElement[] = [];

  constructor(
    initial: Look,
    private readonly onChange: (look: Look) => void,
  ) {
    this.look = { ...initial };
    const body = el('div', { class: 'look-row look-body' });
    for (const [v, label] of [
      ['m', '♂ Nam'],
      ['f', '♀ Nữ'],
    ] as const) {
      const b = el('button', { class: 'look-pill', type: 'button', text: label, onclick: () => this.set({ body: v }) });
      b.dataset.v = v;
      this.bodyBtns.push(b);
      body.append(b);
    }
    const skins = el('div', { class: 'look-row look-swatches' });
    LOOK_SKINS.forEach((c, i) => {
      const b = el('button', { class: 'look-swatch', type: 'button', title: `Màu da ${i + 1}`, onclick: () => this.set({ skin: i }) });
      b.style.background = c;
      this.skinBtns.push(b);
      skins.append(b);
    });
    const hairs = el('div', { class: 'look-row look-hairs' });
    LOOK_HAIRS.forEach((name, i) => {
      const b = el('button', { class: 'look-pill small', type: 'button', text: name, onclick: () => this.set({ hair: i }) });
      this.hairBtns.push(b);
      hairs.append(b);
    });
    const colors = el('div', { class: 'look-row look-swatches' });
    LOOK_HAIR_COLORS.forEach((c, i) => {
      const b = el('button', { class: 'look-swatch hair', type: 'button', title: `Màu tóc ${i + 1}`, onclick: () => this.set({ hairColor: i }) });
      b.style.background = c;
      this.colorBtns.push(b);
      colors.append(b);
    });
    this.root = el('div', { class: 'look-editor' }, [
      el('div', { class: 'look-label', text: 'Giới tính' }),
      body,
      el('div', { class: 'look-label', text: 'Màu da' }),
      skins,
      el('div', { class: 'look-label', text: 'Kiểu tóc' }),
      hairs,
      el('div', { class: 'look-label', text: 'Màu tóc' }),
      colors,
      el('button', {
        class: 'btn btn-small btn-ghost look-random',
        type: 'button',
        text: '🎲 Ngẫu nhiên',
        onclick: () => this.set(randomLook()),
      }),
    ]);
    this.paint();
  }

  get value(): Look {
    return { ...this.look };
  }

  setValue(look: Look): void {
    this.look = { ...look };
    this.paint();
  }

  private set(p: Partial<Look>): void {
    this.look = { ...this.look, ...p };
    this.paint();
    this.onChange(this.value);
  }

  private paint(): void {
    this.bodyBtns.forEach((b) => b.classList.toggle('on', b.dataset.v === this.look.body));
    this.skinBtns.forEach((b, i) => b.classList.toggle('on', i === this.look.skin));
    this.hairBtns.forEach((b, i) => b.classList.toggle('on', i === this.look.hair));
    this.colorBtns.forEach((b, i) => b.classList.toggle('on', i === this.look.hairColor));
  }
}

// ---------------------------------------------------------------- class card (shared with the character panel)

/** A compact description of a class: passive, skills with unlock levels, starter items, base attributes. */
export function classDetails(cls: ClassId): HTMLElement {
  const c = CLASSES[cls];
  const skills = el(
    'div',
    { class: 'cc-skills' },
    c.skills.map((id) => {
      const s = SKILLS[id];
      const chip = el('span', { class: 'cc-skill' }, [el('span', { class: 'cc-skill-icon', text: s.icon }), el('span', { text: s.name }), el('small', { text: `Lv ${s.unlockLevel}` })]);
      bindTip(chip, () => ({ title: `${s.icon} ${s.name}`, sub: `Mở ở cấp ${s.unlockLevel}`, lines: [s.desc] }));
      return chip;
    }),
  );
  const maxAttr = Math.max(...ATTR_IDS.map((a) => c.base[a]));
  const attrs = el(
    'div',
    { class: 'cc-attrs' },
    ATTR_IDS.map((a) => {
      const fill = el('div', { class: 'cc-attr-fill' });
      fill.style.width = `${(c.base[a] / Math.max(1, maxAttr)) * 100}%`;
      fill.style.background = c.color;
      const row = el('div', { class: 'cc-attr' }, [
        el('span', { class: 'cc-attr-name', text: `${ATTR_INFO[a].icon} ${ATTR_INFO[a].short}` }),
        el('div', { class: 'cc-attr-track' }, [fill]),
        el('span', { class: 'cc-attr-v', text: String(c.base[a]) }),
      ]);
      bindTip(row, () => ({ title: `${ATTR_INFO[a].icon} ${ATTR_INFO[a].name}`, lines: [ATTR_INFO[a].desc, `Khởi đầu ${c.base[a]}, mỗi cấp +${c.growth[a]}`] }));
      return row;
    }),
  );
  const starter = c.starter.map((id) => `${ITEMS[id].icon} ${ITEMS[id].name}`).join(', ') + (c.starterArrows ? `, ${c.starterArrows} ${ITEMS.arrow.icon}` : '');
  return el('div', { class: 'cc-details' }, [
    el('div', { class: 'cc-passive' }, [el('b', { text: '✦ Nội tại: ' }), c.passive]),
    el('div', { class: 'cc-section', text: 'Kỹ năng riêng' }),
    skills,
    el('div', { class: 'cc-section', text: 'Chỉ số khởi đầu' }),
    attrs,
    el('div', { class: 'cc-starter' }, [el('b', { text: '🎁 Đồ khởi đầu: ' }), starter]),
  ]);
}

// ---------------------------------------------------------------- picker

export interface ClassPickerDeps {
  pick(cls: ClassId, look: Look): void;
  /** Level of the character (existing characters keep it). */
  level(): number;
}

export class ClassPicker {
  readonly root: HTMLElement;
  /** The chat overlay is moved here while the picker is open. */
  readonly chatSlot = el('div', { class: 'cp-chat' });
  private cls: ClassId | null = null;
  private look: Look;
  private readonly cards = new Map<ClassId, HTMLElement>();
  private readonly canvas = el('canvas', { class: 'cp-canvas' });
  private readonly badge = el('div', { class: 'cp-badge' });
  private readonly role = el('div', { class: 'cp-role' });
  private readonly startBtn: HTMLButtonElement;
  private readonly keepNote = el('div', { class: 'cp-keep' });
  private readonly editor: LookEditor;
  private stopAnim: (() => void) | null = null;
  private sentAt = -1e9;

  constructor(
    private readonly deps: ClassPickerDeps,
    initialLook: Look,
  ) {
    this.look = { ...initialLook };
    this.editor = new LookEditor(this.look, (l) => (this.look = l));
    const grid = el('div', { class: 'cp-cards' });
    for (const id of CLASS_IDS) {
      const c = CLASSES[id];
      const card = el('div', { class: 'cp-card', role: 'button', tabindex: '0' }, [
        el('div', { class: 'cp-card-head' }, [
          el('span', { class: 'cp-card-icon', text: c.icon }),
          el('div', {}, [el('div', { class: 'cp-card-name', text: c.name }), el('div', { class: 'cp-card-role', text: c.role })]),
        ]),
        el('div', { class: 'cp-card-desc', text: c.desc }),
        classDetails(id),
      ]);
      card.style.setProperty('--cls', c.color);
      card.addEventListener('click', () => this.select(id));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.select(id);
        }
      });
      this.cards.set(id, card);
      grid.append(card);
    }
    this.startBtn = el('button', { class: 'btn btn-primary btn-big cp-start', text: 'Chọn một lớp', disabled: true, onclick: () => this.start() });
    const side = el('div', { class: 'cp-side' }, [
      el('div', { class: 'cp-stage' }, [this.canvas, this.badge]),
      this.role,
      el('div', { class: 'cp-look-title', text: '🎨 Ngoại hình' }),
      this.editor.root,
      this.keepNote,
      this.startBtn,
    ]);
    this.root = el('div', { class: 'class-picker hidden' }, [
      el('div', { class: 'cp-frame' }, [
        el('div', { class: 'cp-head' }, [
          el('div', { class: 'cp-title', text: '⚔️ Chọn lớp nhân vật' }),
          el('div', { class: 'cp-sub', text: 'Mỗi lớp có nội tại, 5 kỹ năng riêng và chỉ số khác nhau. Thu thập, chế tạo, nhà, buôn bán thì như nhau.' }),
        ]),
        el('div', { class: 'cp-body' }, [grid, side]),
      ]),
      this.chatSlot,
    ]);
    // Clicks must not reach the game canvas behind.
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(look: Look): void {
    if (this.isOpen) return;
    this.look = { ...look };
    this.editor.setValue(this.look);
    const lv = this.deps.level();
    this.keepNote.textContent =
      lv > 1
        ? `Nhân vật của bạn giữ nguyên cấp ${lv}, đồ, nhà. Điểm kỹ năng của lớp cũ được hoàn lại. Lần chọn đầu miễn phí; đổi lớp sau này tốn xu và phải đứng trong rào nhà.`
        : 'Lần chọn đầu miễn phí. Đổi lớp sau này (bảng Nhân vật, phím O) tốn xu và phải đứng trong rào nhà.';
    this.root.classList.remove('hidden');
    this.stopAnim?.();
    this.stopAnim = animatePreview(this.canvas, () => ({ cls: this.cls, look: this.look, held: this.cls ? CLASSES[this.cls].starter[0] : null, dir: 1 }));
    this.paint();
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.stopAnim?.();
    this.stopAnim = null;
  }

  private select(id: ClassId): void {
    this.cls = id;
    this.paint();
  }

  private paint(): void {
    for (const [id, card] of this.cards) card.classList.toggle('selected', id === this.cls);
    const c = this.cls ? CLASSES[this.cls] : null;
    this.badge.textContent = c ? `${c.icon} ${c.name}` : 'Chưa chọn lớp';
    this.badge.style.setProperty('--cls', c?.color ?? '#777');
    this.role.textContent = c ? c.role : 'Bấm vào một thẻ bên trái để xem trước.';
    const waiting = performance.now() - this.sentAt < 3000;
    this.startBtn.disabled = !c || waiting;
    this.startBtn.textContent = waiting ? 'Đang vào…' : c ? `Bắt đầu với ${c.name}` : 'Chọn một lớp';
  }

  private start(): void {
    if (!this.cls) return;
    if (performance.now() - this.sentAt < 3000) return;
    this.sentAt = performance.now();
    this.deps.pick(this.cls, this.editor.value);
    this.paint();
    window.setTimeout(() => this.paint(), 3100);
  }
}
