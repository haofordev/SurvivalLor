/**
 * NotificationManager (HUD redesign 2026-12-22). Three lanes inside the game view, none over the player:
 * - feedback: short red errors of the last action ("Quá xa…"), just above the action bar, at most 2;
 * - events: item / quest / level / craft / building / status notes, a stack on the right under the menu, at most 4,
 *   priority decides which one goes first when full;
 * - critical: survival and danger warnings under the clock that stay until the game clears them (sticky ids).
 * Identical notes on screen merge into one with ×N. Outside the game (login, waiting room) toast.ts uses its own
 * top-center fallback.
 */
import { el } from '../../util/dom';
import { hudPrefs } from './prefs';

export type NoteCat = 'item' | 'quest' | 'level' | 'skill' | 'evolve' | 'build' | 'craft' | 'status' | 'survival' | 'full' | 'info' | 'error';
export type NotePriority = 0 | 1 | 2;

interface Note {
  el: HTMLElement;
  text: HTMLElement;
  base: string;
  count: number;
  timer: number;
  prio: NotePriority;
}

const FEEDBACK_MAX = 2;
const EVENTS_MAX = 4;

/** Guesses the category of a plain toast from its words and leading icon. */
export function guessCat(text: string, level: 'info' | 'error'): NoteCat {
  const t = text.toLowerCase();
  if (/túi (đồ )?đầy|không đủ chỗ|hết chỗ/.test(t)) return 'full';
  if (level === 'error') return 'error';
  if (/^🎯|nhiệm vụ|hoàn thành/.test(t)) return 'quest';
  if (/lên cấp|cấp \d+!|⬆️/.test(t)) return 'level';
  if (/tiến hóa|🧬/.test(t)) return 'evolve';
  if (/kỹ năng|📘|bản thiết kế|học được/.test(t)) return 'skill';
  if (/^⚒|rèn xong|chế tạo|nấu xong/.test(t)) return 'craft';
  if (/^🏗|xây xong|đã đặt|dựng xong/.test(t)) return 'build';
  if (/nhận được|\+\d+ |nhặt/.test(t)) return 'item';
  if (/đói|khát|lạnh|nóng|mệt|bệnh|đau bụng|nhiễm trùng/.test(t)) return 'survival';
  return 'info';
}

export class NotificationManager {
  readonly feedback = el('div', { class: 'nt-lane nt-feedback' });
  readonly events = el('div', { class: 'nt-lane nt-events' });
  readonly critical = el('div', { class: 'nt-lane nt-critical' });
  private readonly fb = new Map<string, Note>();
  private readonly ev = new Map<string, Note>();
  private readonly sticky = new Map<string, HTMLElement>();

  /** A short error under the player's action (merged ×N, ~2 s). */
  error(text: string, ms = 2000): void {
    this.push(this.fb, this.feedback, text, 'error', 2, Math.min(ms, 2600), FEEDBACK_MAX);
  }

  /** A temporary note in the events stack. Hidden by the notification setting unless high priority. */
  note(text: string, cat: NoteCat = 'info', ms = 3200, prio: NotePriority = 1): void {
    if (!hudPrefs.notifications && prio < 2) return;
    // Phone layout hides the events stack (no room under ☰): important notes go to the feedback lane instead.
    if (this.events.isConnected && !this.events.offsetParent) {
      this.push(this.fb, this.feedback, text, cat, prio, Math.min(ms, 3000), FEEDBACK_MAX);
      return;
    }
    this.push(this.ev, this.events, text, cat, prio, ms, EVENTS_MAX);
  }

  /** A note whose text changes while it is up (a running sum): same id = same card, its time starts again. */
  tally(id: string, text: string, cat: NoteCat, ms: number): void {
    const hidden = this.events.isConnected && !this.events.offsetParent;
    if (!hudPrefs.notifications) return;
    const map = hidden ? this.fb : this.ev;
    const k = `=${id}`;
    const old = map.get(k);
    if (!old) return this.push(map, hidden ? this.feedback : this.events, text, cat, 1, ms, hidden ? FEEDBACK_MAX : EVENTS_MAX, k);
    old.text.textContent = text;
    window.clearTimeout(old.timer);
    old.timer = window.setTimeout(() => this.drop(map, k), ms);
  }

  /** A warning that stays until clear(id) (survival, danger). Same id = same card, text updated. */
  setSticky(id: string, text: string, level: 'warn' | 'danger' = 'warn', tip?: string): void {
    let e = this.sticky.get(id);
    if (!e) {
      e = el('div', { class: `nt nt-sticky ${level}` });
      e.dataset.id = id;
      this.sticky.set(id, e);
      this.critical.append(e);
    }
    e.className = `nt nt-sticky ${level}`;
    if (e.textContent !== text) e.textContent = text;
    if (tip) e.title = tip;
  }

  clearSticky(id: string): void {
    const e = this.sticky.get(id);
    if (!e) return;
    this.sticky.delete(id);
    e.classList.add('hide');
    window.setTimeout(() => e.remove(), 250);
  }

  /** Every sticky id currently shown. */
  stickyIds(): string[] {
    return [...this.sticky.keys()];
  }

  private push(map: Map<string, Note>, lane: HTMLElement, text: string, cat: NoteCat, prio: NotePriority, ms: number, max: number, k = `${cat}|${text}`): void {
    const old = map.get(k);
    if (old) {
      old.count++;
      old.text.textContent = `${old.base} ×${old.count}`;
      old.el.classList.remove('bump');
      void old.el.offsetWidth;
      old.el.classList.add('bump');
      window.clearTimeout(old.timer);
      old.timer = window.setTimeout(() => this.drop(map, k), ms);
      return;
    }
    const t = el('span', { class: 'nt-text', text });
    const node = el('div', { class: `nt nt-${cat}${prio === 2 ? ' prio' : ''}` }, [t]);
    lane.append(node);
    map.set(k, { el: node, text: t, base: text, count: 1, timer: window.setTimeout(() => this.drop(map, k), ms), prio });
    requestAnimationFrame(() => node.classList.add('show'));
    while (map.size > max) {
      // Full: the lowest priority, oldest first.
      let victim: string | null = null;
      let low = 9;
      for (const [key, n] of map) {
        if (key === k) continue;
        if (n.prio < low) {
          low = n.prio;
          victim = key;
        }
      }
      if (victim === null) break;
      this.drop(map, victim);
    }
  }

  private drop(map: Map<string, Note>, k: string): void {
    const n = map.get(k);
    if (!n) return;
    map.delete(k);
    window.clearTimeout(n.timer);
    n.el.classList.remove('show');
    n.el.classList.add('hide');
    window.setTimeout(() => n.el.remove(), 260);
  }

  destroy(): void {
    for (const m of [this.fb, this.ev]) for (const n of m.values()) window.clearTimeout(n.timer);
  }
}

let current: NotificationManager | null = null;

/** The game view's manager (null outside the game). */
export function notifier(): NotificationManager | null {
  return current;
}

export function setNotifier(n: NotificationManager | null): void {
  current = n;
}
