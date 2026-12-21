/**
 * Character creation and the Class Awakening (shared/classes.ts, awakening.ts). Full-screen over the game in two modes
 * (see ClassPicker): the first-login look, and the choice of a basic class at level 5.
 * Game shows / hides it and moves the chat into it so players can still talk while choosing.
 *
 * LookEditor is shared with the character panel (O, "Đổi ngoại hình"), classDetails with the class path (classPath.ts).
 */
import { ATTR_IDS, ATTR_INFO, AWAKEN_LEVEL, BASIC_CLASSES, CLASSES, ITEMS, NO_CLASS_NAME, LOOK_HAIRS, LOOK_HAIR_COLORS, LOOK_SKINS, SKILLS, classMainAttrs, evolutionsFrom, randomLook } from '../../../shared/index';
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
      const chip = el('span', { class: 'cc-skill' }, [el('span', { class: 'cc-skill-icon', text: s.icon }), el('span', { text: s.name }), el('small', { text: s.kind === 'ultimate' ? `★ cấp ${s.unlockLevel}` : `cấp ${s.unlockLevel}` })]);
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
  const main = classMainAttrs(cls);
  return el('div', { class: 'cc-details' }, [
    el('div', { class: 'cc-main' }, [el('b', { text: 'Chỉ số chính: ' }), main.map((a) => `${ATTR_INFO[a].icon} ${ATTR_INFO[a].name}`).join(', ')]),
    el('div', { class: 'cc-passive' }, [el('b', { text: '✦ Nội tại: ' }), c.passive]),
    el('div', { class: 'cc-section', text: 'Kỹ năng riêng' }),
    skills,
    el('div', { class: 'cc-section', text: 'Chỉ số khởi đầu' }),
    attrs,
    starter ? el('div', { class: 'cc-starter' }, [el('b', { text: '🎁 Nhận kèm: ' }), starter]) : null,
  ]);
}

// ---------------------------------------------------------------- picker

export type PickerMode = 'look' | 'awaken';

export interface ClassPickerDeps {
  /** First-login look (C2S look; SelfState.lookSet false). */
  setLook(look: Look): void;
  /** Awaken into a basic class (C2S awaken; SelfState.awakenReady). */
  awaken(cls: ClassId): void;
  /** The player closed the awakening ("Để sau"). */
  closed(): void;
}

/**
 * Two modes over the game:
 * - 'look': first login (SelfState.lookSet false): preview + look editor, "Bắt đầu" → C2S look. The character starts
 *   without a class ("Người sống sót").
 * - 'awaken': the Class Awakening (SelfState.awakenReady): five basic class cards, a two-step "Thức tỉnh" → C2S
 *   awaken, then Game shows the wheel; "Để sau" closes it (the panel O and the HUD hint reopen it).
 */
export class ClassPicker {
  readonly root: HTMLElement;
  /** The chat overlay is moved here while the picker is open. */
  readonly chatSlot = el('div', { class: 'cp-chat' });
  private mode: PickerMode = 'look';
  private cls: ClassId | null = null;
  private look: Look;
  private readonly cards = new Map<ClassId, HTMLElement>();
  private readonly canvas = el('canvas', { class: 'cp-canvas' });
  private readonly badge = el('div', { class: 'cp-badge' });
  private readonly role = el('div', { class: 'cp-role' });
  private readonly title = el('div', { class: 'cp-title' });
  private readonly sub = el('div', { class: 'cp-sub' });
  private readonly startBtn: HTMLButtonElement;
  private readonly laterBtn: HTMLButtonElement;
  private readonly keepNote = el('div', { class: 'cp-keep' });
  private readonly editor: LookEditor;
  private stopAnim: (() => void) | null = null;
  private sentAt = -1e9;
  private confirming = false;
  private confirmTimer = 0;

  constructor(
    private readonly deps: ClassPickerDeps,
    initialLook: Look,
  ) {
    this.look = { ...initialLook };
    this.editor = new LookEditor(this.look, (l) => (this.look = l));
    const grid = el('div', { class: 'cp-cards' });
    for (const id of BASIC_CLASSES.filter((c) => CLASSES[c].enabled !== false)) {
      const c = CLASSES[id];
      const card = el('div', { class: 'cp-card', role: 'button', tabindex: '0' }, [
        el('div', { class: 'cp-card-head' }, [
          el('span', { class: 'cp-card-icon', text: c.icon }),
          el('div', {}, [el('div', { class: 'cp-card-name', text: c.name }), el('div', { class: 'cp-card-role', text: c.role })]),
        ]),
        el('div', { class: 'cp-card-desc', text: c.desc }),
        classDetails(id),
        el('div', { class: 'cp-card-next' }, [
          el('b', { text: 'Tiến hóa thành: ' }),
          evolutionsFrom(id)
            .map((e) => `${CLASSES[e.to].icon} ${CLASSES[e.to].name}`)
            .join(', '),
        ]),
      ]);
      card.dataset.cls = id;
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
    this.startBtn = el('button', { class: 'btn btn-primary btn-big cp-start', text: 'Bắt đầu', onclick: () => this.start() });
    this.laterBtn = el('button', { class: 'btn btn-ghost btn-small cp-later', text: 'Để sau (mở lại ở bảng Nhân vật, O)', onclick: () => this.deps.closed() });
    const side = el('div', { class: 'cp-side' }, [
      el('div', { class: 'cp-stage' }, [this.canvas, this.badge]),
      this.role,
      el('div', { class: 'cp-look-title', text: '🎨 Ngoại hình' }),
      this.editor.root,
      this.keepNote,
      this.startBtn,
      this.laterBtn,
    ]);
    this.root = el('div', { class: 'class-picker hidden' }, [
      el('div', { class: 'cp-frame' }, [el('div', { class: 'cp-head' }, [this.title, this.sub]), el('div', { class: 'cp-body' }, [grid, side])]),
      this.chatSlot,
    ]);
    // Clicks must not reach the game canvas behind.
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  get openMode(): PickerMode | null {
    return this.isOpen ? this.mode : null;
  }

  show(mode: PickerMode, look: Look, cls: ClassId | null): void {
    if (this.isOpen && this.mode === mode) return;
    this.mode = mode;
    this.look = { ...look };
    this.cls = mode === 'awaken' ? null : cls;
    this.confirming = false;
    this.sentAt = -1e9;
    this.editor.setValue(this.look);
    this.root.classList.toggle('mode-look', mode === 'look');
    this.root.classList.toggle('mode-awaken', mode === 'awaken');
    if (mode === 'look') {
      this.title.textContent = '🧍 Tạo nhân vật';
      this.sub.textContent = 'Chọn ngoại hình. Bạn bắt đầu là Người sống sót, chưa có lớp: vẫn chặt cây, đánh quái bình thường.';
      this.keepNote.textContent = `Lên cấp ${AWAKEN_LEVEL} bạn sẽ Thức tỉnh: chọn một lớp cơ bản và quay vòng quay để biết bậc lớp. Đổi ngoại hình sau ở bảng Nhân vật (O).`;
    } else {
      this.title.textContent = '✨ Thức tỉnh';
      this.sub.textContent = 'Chọn lớp cơ bản của bạn. Sau đó vòng quay sẽ cho biết bậc lớp (F → SSS) và một thiên phú.';
      this.keepNote.textContent = 'Mỗi nhân vật chỉ thức tỉnh một lần, không đổi lớp cơ bản được. Từ cấp 15 lớp có thể tiến hóa; bậc nào cũng tiến hóa được.';
    }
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
    if (this.mode !== 'awaken') return;
    if (this.cls !== id) this.confirming = false;
    this.cls = id;
    this.paint();
  }

  private paint(): void {
    for (const [id, card] of this.cards) card.classList.toggle('selected', id === this.cls);
    const c = this.cls ? CLASSES[this.cls] : null;
    const waiting = performance.now() - this.sentAt < 3000;
    this.laterBtn.classList.toggle('hidden', this.mode !== 'awaken');
    if (this.mode === 'look') {
      this.badge.textContent = `🧍 ${NO_CLASS_NAME}`;
      this.badge.style.setProperty('--cls', c?.color ?? '#777');
      this.role.textContent = c ? `${c.icon} ${c.name}` : 'Chưa có lớp';
      this.startBtn.disabled = waiting;
      this.startBtn.textContent = waiting ? 'Đang vào…' : 'Bắt đầu';
      return;
    }
    this.badge.textContent = c ? `${c.icon} ${c.name}` : 'Chưa chọn';
    this.badge.style.setProperty('--cls', c?.color ?? '#777');
    this.role.textContent = c ? c.role : 'Bấm vào một thẻ lớp để xem trước.';
    this.startBtn.disabled = !c || waiting;
    this.startBtn.textContent = waiting ? 'Đang thức tỉnh…' : !c ? 'Chọn một lớp' : this.confirming ? `⚠ Bấm lần nữa: thành ${c.name}` : `✨ Thức tỉnh thành ${c.name}`;
    this.startBtn.classList.toggle('confirm', this.confirming && !waiting);
  }

  private start(): void {
    if (performance.now() - this.sentAt < 3000) return;
    if (this.mode === 'look') this.deps.setLook(this.editor.value);
    else if (!this.cls) return;
    else if (!this.confirming) {
      // Permanent choice: a second click within 5 seconds confirms.
      this.confirming = true;
      window.clearTimeout(this.confirmTimer);
      this.confirmTimer = window.setTimeout(() => {
        this.confirming = false;
        this.paint();
      }, 5000);
      this.paint();
      return;
    } else {
      window.clearTimeout(this.confirmTimer);
      this.confirming = false;
      this.deps.awaken(this.cls);
    }
    this.sentAt = performance.now();
    this.paint();
    window.setTimeout(() => this.paint(), 3100);
  }
}
