/**
 * Character creation and the Class Awakening (shared/classes.ts, awakening.ts). Full-screen over the game in two modes
 * (see ClassPicker): the first-login look, and the choice of a basic class at level 5.
 * Game shows / hides it and moves the chat into it so players can still talk while choosing.
 *
 * LookEditor is shared with the character panel (O, "Đổi ngoại hình"); what a class is comes from classDetail.ts.
 */
import { withKeys } from '../game/bindings';
import { AWAKEN_LEVEL, BASIC_CLASSES, CLASSES, FACTIONS, FACTION_ORDER, LOOK_HAIRS, NEXT_CLASSES, NO_CLASS_NAME, PLAYABLE_RACES, RACES, RACE_PERKS, STAGE_LEVEL, raceOf, randomLook, repRank, startRep } from '../../../shared/index';
import type { ClassId, Look, RaceId } from '../../../shared/index';
import { raceHairColors, raceSkins } from '../game/art/raceBody';
import { drawPreview } from '../game/characters';
import { el } from '../util/dom';
import { classDetail, previewWeapon } from './classDetail';
import { animatePreview } from './preview';
import './rpg.css';

// ---------------------------------------------------------------- look editor

export class LookEditor {
  readonly root: HTMLElement;
  private look: Look;
  private readonly bodyBtns: HTMLButtonElement[] = [];
  private skinBtns: HTMLButtonElement[] = [];
  private readonly hairBtns: HTMLButtonElement[] = [];
  private colorBtns: HTMLButtonElement[] = [];
  private readonly skins = el('div', { class: 'look-row look-swatches' });
  private readonly colors = el('div', { class: 'look-row look-swatches' });
  /** The race the swatches are for. */
  private race: RaceId | null = null;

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
    const hairs = el('div', { class: 'look-row look-hairs' });
    LOOK_HAIRS.forEach((name, i) => {
      const b = el('button', { class: 'look-pill small', type: 'button', text: name, onclick: () => this.set({ hair: i }) });
      this.hairBtns.push(b);
      hairs.append(b);
    });
    this.root = el('div', { class: 'look-editor' }, [
      el('div', { class: 'look-label', text: 'Giới tính' }),
      body,
      el('div', { class: 'look-label', text: 'Màu da' }),
      this.skins,
      el('div', { class: 'look-label', text: 'Kiểu tóc' }),
      hairs,
      el('div', { class: 'look-label', text: 'Màu tóc' }),
      this.colors,
      el('button', {
        class: 'btn btn-small btn-ghost look-random',
        type: 'button',
        text: '🎲 Ngẫu nhiên',
        onclick: () => this.set(randomLook(Math.random, raceOf(this.look))),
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

  /** Another people: the colours are theirs, so the choices start again. */
  setRace(race: RaceId): void {
    const { body, hair, hairColor } = this.look;
    this.look = { ...(race === 'human' ? null : { race }), body, skin: 0, hair, hairColor };
    this.paint();
    this.onChange(this.value);
  }

  private swatches(): void {
    const race = raceOf(this.look);
    if (race === this.race) return;
    this.race = race;
    const make = (cls: string, title: string, list: readonly string[], pick: (i: number) => Partial<Look>): HTMLButtonElement[] =>
      list.map((c, i) => {
        const b = el('button', { class: `look-swatch${cls}`, type: 'button', title: `${title} ${i + 1}`, onclick: () => this.set(pick(i)) });
        b.style.background = c;
        return b;
      });
    this.skinBtns = make('', 'Màu da', raceSkins(race), (skin) => ({ skin }));
    this.colorBtns = make(' hair', 'Màu tóc', raceHairColors(race), (hairColor) => ({ hairColor }));
    this.skins.replaceChildren(...this.skinBtns);
    this.colors.replaceChildren(...this.colorBtns);
  }

  private set(p: Partial<Look>): void {
    this.look = { ...this.look, ...p };
    this.paint();
    this.onChange(this.value);
  }

  private paint(): void {
    this.swatches();
    this.bodyBtns.forEach((b) => b.classList.toggle('on', b.dataset.v === this.look.body));
    this.skinBtns.forEach((b, i) => b.classList.toggle('on', i === this.look.skin));
    this.hairBtns.forEach((b, i) => b.classList.toggle('on', i === this.look.hair));
    this.colorBtns.forEach((b, i) => b.classList.toggle('on', i === this.look.hairColor));
  }
}

// ---------------------------------------------------------------- races

/** "🌿 Con của rừng: Hái lượm …" */
export function racePerkText(r: RaceId): string {
  const p = RACE_PERKS[RACES[r].perk];
  return p.name ? `${p.name}: ${p.desc}` : '';
}

/** Eleven peoples to choose from, and what the chosen one is like. */
class RaceChooser {
  readonly root = el('div', { class: 'cp-races' });
  private readonly list = el('div', { class: 'rc-list' });
  private readonly about = el('div', { class: 'rc-about' });
  private readonly cards = new Map<RaceId, { card: HTMLElement; pic: HTMLCanvasElement }>();

  constructor(private readonly pick: (r: RaceId) => void) {
    for (const id of PLAYABLE_RACES) {
      const pic = el('canvas', { class: 'rc-pic' });
      pic.width = 120;
      pic.height = 140;
      const card = el('button', { class: 'rc-card', type: 'button', onclick: () => this.pick(id) }, [pic, el('b', { text: RACES[id].name })]);
      card.dataset.race = id;
      this.cards.set(id, { card, pic });
      this.list.append(card);
    }
    this.root.append(this.list, this.about);
  }

  paint(look: Look): void {
    const cur = raceOf(look);
    for (const [id, { card, pic }] of this.cards) {
      card.classList.toggle('on', id === cur);
      const own = id === cur ? look : { ...(id === 'human' ? null : { race: id }), body: look.body, skin: 0, hair: look.hair, hairColor: look.hairColor };
      drawPreview(pic, { cls: null, look: own, held: null, dir: 1, t: 0, k: 2 });
    }
    const d = RACES[cur];
    const home = FACTION_ORDER.find((f) => FACTIONS[f].race === cur);
    const rel = FACTION_ORDER.map((f) => ({ f, v: startRep(f, cur) })).filter((x) => x.v !== 0).sort((a, b) => b.v - a.v);
    this.about.replaceChildren(
      el('h4', { text: `${d.icon} ${d.name}` }),
      el('p', { text: d.lore }),
      el('p', { class: 'muted', text: d.culture }),
      el('div', { class: 'rc-perk' }, [el('small', { text: 'Năng khiếu riêng' }), el('b', { text: racePerkText(cur) })]),
      ...(home ? [el('div', { class: 'rc-home', text: `Quê hương: ${FACTIONS[home].icon} ${FACTIONS[home].name}` })] : []),
      el('small', { class: 'rc-h', text: 'Danh tiếng lúc bắt đầu' }),
      el('div', { class: 'rc-rel' }, rel.map(({ f, v }) => el('span', { class: v > 0 ? 'good' : 'bad', title: repRank(v).name, text: `${FACTIONS[f].icon} ${FACTIONS[f].name} ${v > 0 ? '+' : '−'}${Math.abs(v)}` }))),
      el('p', { class: 'muted rc-note', text: 'Mọi tộc đều vào được mọi thành phố, chọn được mọi lớp và mọi trang bị. Tộc không đổi được sau này.' }),
    );
  }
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
 * - 'awaken': the Class Awakening (SelfState.awakenReady): five basic classes, everything about the picked one and the
 *   branches after it, a two-step "Thức tỉnh" → C2S awaken, then Game shows the wheel; "Để sau" closes it (the panel O and the HUD hint reopen it).
 */
export class ClassPicker {
  readonly root: HTMLElement;
  /** The chat overlay is moved here while the picker is open. */
  readonly chatSlot = el('div', { class: 'cp-chat' });
  private mode: PickerMode = 'look';
  private cls: ClassId | null = null;
  private look: Look;
  private readonly cards = new Map<ClassId, HTMLElement>();
  private readonly about = el('div', { class: 'cp-about' });
  /** The class `about` shows. */
  private shown: ClassId | null = null;
  private readonly canvas = el('canvas', { class: 'cp-canvas' });
  private readonly badge = el('div', { class: 'cp-badge' });
  private readonly role = el('div', { class: 'cp-role' });
  private readonly title = el('div', { class: 'cp-title' });
  private readonly sub = el('div', { class: 'cp-sub' });
  private readonly startBtn: HTMLButtonElement;
  private readonly laterBtn: HTMLButtonElement;
  private readonly keepNote = el('div', { class: 'cp-keep' });
  private readonly editor: LookEditor;
  private readonly races = new RaceChooser((r) => this.editor.setRace(r));
  private stopAnim: (() => void) | null = null;
  private sentAt = -1e9;
  private confirming = false;
  private confirmTimer = 0;

  constructor(
    private readonly deps: ClassPickerDeps,
    initialLook: Look,
  ) {
    this.look = { ...initialLook };
    this.editor = new LookEditor(this.look, (l) => {
      this.look = l;
      this.races.paint(l);
    });
    const tabs = el('div', { class: 'cp-cards' });
    for (const id of BASIC_CLASSES) {
      const c = CLASSES[id];
      const card = el('button', { class: 'cp-card', type: 'button', onclick: () => this.select(id) }, [
        el('span', { class: 'cp-card-icon', text: c.icon }),
        el('span', {}, [el('b', { class: 'cp-card-name', text: c.name }), el('small', { class: 'cp-card-role', text: c.role })]),
      ]);
      card.dataset.cls = id;
      card.style.setProperty('--cls', c.color);
      this.cards.set(id, card);
      tabs.append(card);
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
      el('div', { class: 'cp-frame' }, [el('div', { class: 'cp-head' }, [this.title, this.sub]), el('div', { class: 'cp-body' }, [el('div', { class: 'cp-main' }, [this.races.root, tabs, this.about]), side])]),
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

  show(mode: PickerMode, look: Look, cls: ClassId | null, level = 1): void {
    if (this.isOpen && this.mode === mode) return;
    this.mode = mode;
    this.look = { ...look };
    this.cls = mode === 'awaken' ? BASIC_CLASSES[0] : cls;
    this.confirming = false;
    this.sentAt = -1e9;
    this.editor.setValue(this.look);
    this.root.classList.toggle('mode-look', mode === 'look');
    this.root.classList.toggle('mode-awaken', mode === 'awaken');
    if (mode === 'look') {
      this.races.paint(this.look);
      const old = !!cls || level > 1; // a character from before the races (save v7)
      this.title.textContent = old ? '🧍 Chọn tộc cho nhân vật' : '🧍 Tạo nhân vật';
      this.sub.textContent = old ? 'Thế giới giờ có nhiều tộc. Chọn tộc và ngoại hình một lần; cấp, lớp, đồ và nhà của bạn còn nguyên.' : 'Chọn tộc và ngoại hình. Bạn bắt đầu là Người sống sót, chưa có lớp: vẫn chặt cây, đánh quái bình thường.';
      this.keepNote.textContent = withKeys(`Lên cấp ${AWAKEN_LEVEL} bạn sẽ Thức tỉnh: chọn một lớp cơ bản và quay vòng quay để biết bậc lớp. Đổi ngoại hình sau ở bảng Nhân vật ([[character]]).`);
    } else {
      this.title.textContent = '✨ Thức tỉnh';
      this.sub.textContent = 'Chọn lớp cơ bản của bạn. Sau đó vòng quay sẽ cho biết bậc lớp (F → SSS) và một thiên phú.';
      this.keepNote.textContent = `Mỗi nhân vật chỉ thức tỉnh một lần, không đổi lớp cơ bản được. Từ cấp ${STAGE_LEVEL[2]} lớp có thể tiến hóa; bậc nào cũng tiến hóa được.`;
    }
    this.root.classList.remove('hidden');
    this.stopAnim?.();
    this.stopAnim = animatePreview(this.canvas, () => ({ cls: this.cls, look: this.look, held: this.cls ? previewWeapon(CLASSES[this.cls]) : null, dir: 1 }));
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
    if (!c) return;
    this.renderAbout(c.id);
    this.badge.textContent = `${c.icon} ${c.name}`;
    this.badge.style.setProperty('--cls', c.color);
    this.role.textContent = c.role;
    this.startBtn.disabled = waiting;
    this.startBtn.textContent = waiting ? 'Đang thức tỉnh…' : this.confirming ? `⚠ Bấm lần nữa: thành ${c.name}` : `✨ Thức tỉnh thành ${c.name}`;
    this.startBtn.classList.toggle('confirm', this.confirming && !waiting);
  }

  /** Everything about the class, then the specializations it opens. */
  private renderAbout(id: ClassId): void {
    if (this.shown === id) return;
    this.shown = id;
    const branches = NEXT_CLASSES[id].map((n) => CLASSES[n]).filter((n) => !n.hidden && n.enabled !== false);
    this.about.replaceChildren(
      classDetail(id, { path: [id], rank: null, look: this.look }),
      el('div', { class: 'cp-next' }, [
        el('h4', { text: `Từ cấp ${STAGE_LEVEL[2]}, ${CLASSES[id].name} đi tiếp một trong ${branches.length} hướng` }),
        el(
          'div',
          { class: 'cp-next-list' },
          branches.map((n) => {
            const row = el('div', { class: 'cp-next-row' }, [el('span', { class: 'cd-ico', text: n.icon }), el('div', {}, [el('b', { text: n.name }), el('small', { text: n.role }), el('p', { text: n.desc })])]);
            row.style.setProperty('--cls', n.color);
            return row;
          }),
        ),
      ]),
    );
    this.about.scrollTop = 0;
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
