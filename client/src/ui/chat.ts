/**
 * Chat: one shared store, rendered as a fading overlay in game (with channel tabs) and as a box on the waiting screen.
 * Channels: all (Tất cả), trade (Chợ, amber), town (Thành, green), party (Tổ đội, aqua). System lines stay yellow.
 *
 * World news (system lines of the channels all and trade: who joined, weather, bosses, events) stay out of the chat log unless
 * the player asks for them (hudPrefs.news): one short line next to the 📢 button, which opens the list of past news.
 */
import { withKeys } from '../game/bindings';
import { CHAT_MAX_LEN } from '../../../shared/index';
import type { ChatChannel } from '../../../shared/index';
import { nameColor } from '../util/color';
import { el } from '../util/dom';
import { NEWS_MODES, hudPrefs, onHudPrefs, setHudPref } from './hud/prefs';

export interface ChatLine {
  from: string;
  text: string;
  system: boolean;
  channel: ChatChannel;
  /** Date.now() when it came (set by the store). */
  at?: number;
}

function isNews(l: ChatLine): boolean {
  return l.system && (l.channel === 'all' || l.channel === 'trade');
}

export class ChatStore {
  readonly lines: ChatLine[] = [];
  private readonly listeners = new Set<(line: ChatLine) => void>();

  add(line: ChatLine): void {
    line.at = Date.now();
    this.lines.push(line);
    if (this.lines.length > 300) this.lines.shift();
    for (const fn of this.listeners) fn(line);
  }

  clear(): void {
    this.lines.length = 0;
  }

  subscribe(fn: (line: ChatLine) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

const CHANNEL_TAG: Record<ChatChannel, string> = { all: '', trade: 'Chợ', town: 'Thành', party: 'Tổ đội' };
const TABS: { id: ChatChannel; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'trade', label: '🏪 Chợ' },
  { id: 'town', label: '🏘️ Thành' },
  { id: 'party', label: '🚩 Tổ đội' },
];

function renderLine(line: ChatLine): HTMLElement {
  const div = el('div', { class: `chat-line ch-${line.channel}${line.system ? ' system' : ''}` });
  if (CHANNEL_TAG[line.channel]) div.append(el('span', { class: 'chat-tag', text: `[${CHANNEL_TAG[line.channel]}]` }));
  if (line.system) {
    div.append(document.createTextNode(line.text));
  } else {
    const name = el('span', { class: 'chat-from', text: line.from });
    name.style.color = nameColor(line.from);
    div.append(name, el('span', { class: 'chat-text', text: `: ${line.text}` }));
  }
  return div;
}

function makeInput(placeholder: string): HTMLInputElement {
  const input = el('input', { class: 'chat-input', type: 'text', maxLength: CHAT_MAX_LEN, placeholder, autocomplete: 'off' });
  input.spellcheck = false;
  return input;
}

const OVERLAY_LINES = 8;
const IDLE_MS = 9000;
/** How long the one-line news stays, and how many the 📢 list keeps. */
const NEWS_MS = 5000;
const NEWS_LINES = 40;
const PLACEHOLDER: Record<ChatChannel, string> = {
  all: 'Nhắn mọi người… (Enter gửi, Tab đổi kênh, Esc hủy)',
  trade: 'Nhắn kênh Chợ… (Enter gửi, Tab đổi kênh)',
  town: 'Nhắn trong thành… (Enter gửi, Tab đổi kênh)',
  party: 'Nhắn tổ đội… (Enter gửi, Tab đổi kênh)',
};

/** In-game overlay: last few lines bottom-left, fades when idle; Enter opens the input with channel tabs. */
export class ChatOverlay {
  readonly root: HTMLElement;
  private readonly log: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly tabs: HTMLElement;
  private readonly tabBtns = new Map<ChatChannel, HTMLButtonElement>();
  private readonly newsLine = el('span', { class: 'news-line' });
  private readonly newsBtn = el('button', { class: 'news-btn', type: 'button', text: '📢', title: 'Tin thế giới', onclick: () => this.toggleNews() });
  private readonly newsCard = el('div', { class: 'hud-card news-card hidden' });
  private newsTimer = 0;
  private readonly offPrefs: () => void;
  private readonly unsub: () => void;
  private idleTimer = 0;
  private channel: ChatChannel = 'all';
  private townAvailable = false;
  private partyAvailable = false;

  constructor(
    private readonly store: ChatStore,
    private readonly send: (text: string, channel: ChatChannel) => void,
  ) {
    this.log = el('div', { class: 'chat-log' });
    this.input = makeInput(PLACEHOLDER.all);
    this.tabs = el('div', { class: 'chat-tabs hidden' });
    for (const t of TABS) {
      const b = el('button', { class: `chat-tab tab-${t.id}`, text: t.label, type: 'button' });
      // mousedown + preventDefault keeps focus in the input
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (!b.disabled) this.setChannel(t.id);
      });
      this.tabBtns.set(t.id, b);
      this.tabs.append(b);
    }
    this.input.classList.add('hidden');
    this.root = el('div', { class: 'chat-overlay' }, [this.newsCard, this.log, el('div', { class: 'news-row' }, [this.newsBtn, this.newsLine]), this.tabs, this.input]);
    for (const e of [this.newsBtn, this.newsCard]) for (const t of ['mousedown', 'touchstart', 'wheel']) e.addEventListener(t, (x) => x.stopPropagation(), { passive: true });
    window.addEventListener('keydown', this.onKey);
    this.setChannel('all');
    this.setTownAvailable(false);
    this.setPartyAvailable(false);
    this.unsub = store.subscribe((line) => this.push(line));
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const text = this.input.value.trim();
        if (text) this.send(text.slice(0, CHAT_MAX_LEN), this.channel);
        this.close();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        this.cycleChannel();
      }
    });
    this.input.addEventListener('blur', () => {
      if (!this.input.classList.contains('hidden')) this.close();
    });
    let mode = hudPrefs.news;
    this.offPrefs = onHudPrefs((p) => {
      this.root.classList.toggle('news-full', p.news === 'full');
      if (p.news !== 'compact') this.newsLine.classList.remove('show');
      if (p.news === mode) return;
      mode = p.news;
      this.rebuildLog();
      if (!this.newsCard.classList.contains('hidden')) this.renderNews();
    });
    this.wake();
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' && !this.newsCard.classList.contains('hidden')) this.toggleNews();
  };

  private toggleNews(): void {
    const open = this.newsCard.classList.toggle('hidden');
    this.root.classList.toggle('reading', !open);
    this.newsBtn.classList.remove('unread');
    this.newsLine.classList.remove('show');
    if (!open) this.renderNews();
  }

  /** The list of past news, newest at the bottom, with the display mode. */
  private renderNews(): void {
    const list = el('div', { class: 'news-list' });
    for (const l of this.store.lines.filter(isNews).slice(-NEWS_LINES)) {
      const d = new Date(l.at ?? 0);
      const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      list.append(el('div', { class: 'news-item' }, [el('small', { text: time }), el('span', { text: l.text })]));
    }
    if (!list.childElementCount) list.append(el('div', { class: 'news-item', text: 'Chưa có tin nào.' }));
    this.newsCard.replaceChildren(
      el('div', { class: 'news-head' }, [el('b', { text: '📢 Tin thế giới' }), el('button', { class: 'qt-btn', type: 'button', text: '✕', title: 'Đóng (Esc)', onclick: () => this.toggleNews() })]),
      list,
      el('div', { class: 'hs-seg' }, NEWS_MODES.map((m) => el('button', { type: 'button', class: hudPrefs.news === m.v ? 'on' : '', text: m.label, onclick: () => setHudPref('news', m.v) }))),
    );
    list.scrollTop = list.scrollHeight;
  }

  get isOpen(): boolean {
    return !this.input.classList.contains('hidden');
  }

  open(): void {
    this.input.classList.remove('hidden');
    this.tabs.classList.remove('hidden');
    this.root.classList.add('active');
    this.wake();
    this.input.focus();
  }

  close(): void {
    this.input.value = '';
    this.input.classList.add('hidden');
    this.tabs.classList.add('hidden');
    this.root.classList.remove('active');
    if (document.activeElement === this.input) this.input.blur();
    this.wake();
  }

  /** The Thành tab needs a town. */
  setTownAvailable(v: boolean): void {
    if (v === this.townAvailable && this.tabBtns.get('town')!.disabled === !v) return;
    this.townAvailable = v;
    const b = this.tabBtns.get('town')!;
    b.disabled = !v;
    b.title = v ? '' : 'Bạn chưa thuộc thành nào';
    if (!v && this.channel === 'town') this.setChannel('all');
  }

  /** The Tổ đội tab needs a party. */
  setPartyAvailable(v: boolean): void {
    const b = this.tabBtns.get('party')!;
    if (v === this.partyAvailable && b.disabled === !v) return;
    this.partyAvailable = v;
    b.disabled = !v;
    b.title = v ? '' : withKeys('Bạn chưa có tổ đội (phím [[players]])');
    if (!v && this.channel === 'party') this.setChannel('all');
  }

  destroy(): void {
    this.unsub();
    this.offPrefs();
    window.removeEventListener('keydown', this.onKey);
    window.clearTimeout(this.newsTimer);
    window.clearTimeout(this.idleTimer);
    this.root.remove();
  }

  private setChannel(ch: ChatChannel): void {
    this.channel = ch;
    for (const [id, b] of this.tabBtns) b.classList.toggle('active', id === ch);
    this.input.placeholder = PLACEHOLDER[ch];
    this.input.dataset.channel = ch;
    this.rebuildLog();
    this.wake();
  }

  private cycleChannel(): void {
    const order: ChatChannel[] = ['all', 'trade'];
    if (this.townAvailable) order.push('town');
    if (this.partyAvailable) order.push('party');
    this.setChannel(order[(order.indexOf(this.channel) + 1) % order.length]);
  }

  private matches(line: ChatLine): boolean {
    if (isNews(line) && hudPrefs.news !== 'full') return false;
    return this.channel === 'all' || line.channel === this.channel;
  }

  private rebuildLog(): void {
    const lines = this.store.lines.filter((l) => this.matches(l)).slice(-OVERLAY_LINES);
    this.log.replaceChildren(...lines.map(renderLine));
  }

  private push(line: ChatLine): void {
    if (isNews(line)) {
      if (!this.newsCard.classList.contains('hidden')) this.renderNews();
      else if (hudPrefs.news !== 'full') this.newsBtn.classList.add('unread');
      if (hudPrefs.news === 'compact' && !hudPrefs.minimal && this.newsCard.classList.contains('hidden')) {
        this.newsLine.textContent = line.text;
        this.newsLine.classList.add('show');
        window.clearTimeout(this.newsTimer);
        this.newsTimer = window.setTimeout(() => this.newsLine.classList.remove('show'), NEWS_MS);
      }
    }
    if (!this.matches(line)) return;
    this.log.append(renderLine(line));
    while (this.log.childElementCount > OVERLAY_LINES) this.log.firstElementChild?.remove();
    this.wake();
  }

  private wake(): void {
    this.root.classList.remove('idle');
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (!this.isOpen) this.root.classList.add('idle');
    }, IDLE_MS);
  }
}

/** Waiting-screen chat: scrollable history with an always-visible input (channel 'all'). */
export class ChatBox {
  readonly root: HTMLElement;
  private readonly log: HTMLElement;
  private readonly unsub: () => void;

  constructor(store: ChatStore, send: (text: string) => void) {
    this.log = el('div', { class: 'chatbox-log' });
    const input = makeInput('Trò chuyện trong lúc chờ…');
    const submit = () => {
      const text = input.value.trim();
      if (text) send(text.slice(0, CHAT_MAX_LEN));
      input.value = '';
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    this.root = el('div', { class: 'chatbox' }, [
      this.log,
      el('div', { class: 'chatbox-row' }, [input, el('button', { class: 'btn', text: 'Gửi', onclick: submit })]),
    ]);
    for (const line of store.lines.slice(-100)) this.log.append(renderLine(line));
    if (store.lines.length === 0) this.log.append(el('div', { class: 'chat-empty', text: 'Chưa có tin nhắn nào.' }));
    this.unsub = store.subscribe((line) => {
      this.log.querySelector('.chat-empty')?.remove();
      const stick = this.log.scrollTop + this.log.clientHeight >= this.log.scrollHeight - 8;
      this.log.append(renderLine(line));
      while (this.log.childElementCount > 150) this.log.firstElementChild?.remove();
      if (stick) this.log.scrollTop = this.log.scrollHeight;
    });
    requestAnimationFrame(() => (this.log.scrollTop = this.log.scrollHeight));
  }

  destroy(): void {
    this.unsub();
    this.root.remove();
  }
}
