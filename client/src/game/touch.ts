/**
 * Touch controls for phones and tablets (iPad, Android): shown only on touch devices.
 * - Left: a virtual joystick (screen directions, like W A S D) → Input.stickX / stickY.
 * - Right: ⚔ (held = Space: hit the nearest target), E, F, R, skills Q / Z / X, and 🎒 / ⚒ / 💬.
 * - The canvas itself: tap / hold = left mouse at that point (Input handles pointer events), two fingers = zoom.
 * - Anywhere in the panels: a long press = right click (wear gear, use an item), since iOS has no contextmenu.
 * The controls live on the black stage, outside the square game view where there is room (sides in landscape,
 * below in portrait) and overlap its corners when there is not.
 */
import { el } from '../util/dom';
import { readPref } from '../util/session';
import type { Input } from './input';
import type { SkillSlotView } from '../ui/skills';

/**
 * Phones and tablets: the primary pointer is a finger. A laptop with a touch screen keeps the mouse layout.
 * localStorage wso_touch = 1 / 0 forces it on / off (testing, or an iPad with a mouse).
 */
export function isTouchDevice(): boolean {
  const pref = readPref('wso_touch');
  if (pref === '1') return true;
  if (pref === '0') return false;
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

export interface TouchDeps {
  input: Input;
  /** Same path as a real key press (KeyboardEvent.code). */
  press(code: string): void;
  /** ☰: the HUD quick menu (HUD redesign 2026-12-22). */
  menu(): void;
}

const LONG_PRESS_MS = 480;
const STICK_R = 46; // px the knob may travel from the centre

export class TouchControls {
  readonly root: HTMLElement;
  private readonly offs: (() => void)[] = [];
  private readonly skillBtns: HTMLElement[] = [];
  private skillKey = '';

  constructor(private readonly deps: TouchDeps) {
    const knob = el('div', { class: 'tc-knob' });
    const stick = el('div', { class: 'tc-stick' }, [knob]);
    this.bindStick(stick, knob);

    const btn = (label: string, code: string, cls = '', hold = false): HTMLElement => {
      const b = el('div', { class: `tc-btn ${cls}`, text: label });
      this.bindButton(b, code, hold);
      return b;
    };
    const actions = el('div', { class: 'tc-actions' }, [
      btn('⚔', 'Space', 'tc-attack', true),
      btn('E', 'KeyE', 'tc-e'),
      btn('F', 'KeyF', 'tc-f'),
      btn('R', 'KeyR', 'tc-r'),
      btn('Q', 'KeyQ', 'tc-q tc-skill'),
      btn('Z', 'KeyZ', 'tc-z tc-skill'),
      btn('X', 'KeyX', 'tc-x tc-skill'),
      btn('V', 'KeyV', 'tc-v tc-skill'),
    ]);
    this.skillBtns.push(...(Array.from(actions.querySelectorAll('.tc-skill')) as HTMLElement[]));
    // The HUD has its own ☰ quick menu (every panel, pins); 🗺 = M (the minimap is hidden on touch).
    const menu = el('div', { class: 'tc-menu' }, [
      btn('🗺', 'KeyM', 'tc-small'),
      btn('🎒', 'KeyI', 'tc-small'),
      btn('💬', 'Enter', 'tc-small'),
      btn('🏃', 'Sprint', 'tc-small tc-sprint'), // agent W: sprint toggle (shared/movement.ts)
    ]);
    this.root = el('div', { class: 'touch-controls' }, [stick, actions, menu]);
    this.bindLongPress();
    // iOS Safari ignores user-scalable=no: stop its pinch-zoom of the page (the canvas zooms the game itself).
    this.on(document, 'gesturestart', (e) => e.preventDefault());
    this.on(document, 'dblclick', (e) => e.preventDefault());
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.deps.input.stickX = 0;
    this.deps.input.stickY = 0;
    this.root.remove();
  }

  /**
   * The Q / Z / X / V buttons show the skill on that bar slot (icon, cooldown seconds, greyed when it cannot be cast),
   * so the phone does not need the HUD skill bar too. Rebuilt only when something visible changed.
   */
  setSkills(views: SkillSlotView[]): void {
    const keys = ['Q', 'Z', 'X', 'V'];
    const sig = views.map((v) => `${v.id}|${Math.ceil(v.cd)}|${v.reason ? 1 : 0}|${v.poor ? 1 : 0}`).join(',');
    if (sig === this.skillKey) return;
    this.skillKey = sig;
    this.skillBtns.forEach((b, i) => {
      const v = views[i];
      const cd = v && v.cd > 0 ? Math.ceil(v.cd) : 0;
      b.replaceChildren(
        el('span', { class: 'tc-sk-ico', text: v?.def ? v.def.icon : keys[i] }),
        el('span', { class: 'tc-sk-key', text: keys[i] }),
        ...(cd ? [el('span', { class: 'tc-sk-cd', text: String(cd) })] : []),
      );
      b.classList.toggle('empty', !v?.def);
      b.classList.toggle('cooling', cd > 0);
      b.classList.toggle('blocked', !!v?.def && (!!v.reason || v.poor));
    });
  }

  private on(target: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions): void {
    target.addEventListener(type, fn, opts);
    this.offs.push(() => target.removeEventListener(type, fn, opts));
  }

  private bindStick(stick: HTMLElement, knob: HTMLElement): void {
    let id = -1;
    let cx = 0;
    let cy = 0;
    const move = (e: PointerEvent): void => {
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > STICK_R) {
        dx = (dx / len) * STICK_R;
        dy = (dy / len) * STICK_R;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      // A small dead zone so a resting thumb does not walk.
      const m = Math.hypot(dx, dy) / STICK_R;
      this.deps.input.stickX = m < 0.2 ? 0 : dx / STICK_R;
      this.deps.input.stickY = m < 0.2 ? 0 : dy / STICK_R;
    };
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      knob.style.transform = '';
      stick.classList.remove('active');
      this.deps.input.stickX = 0;
      this.deps.input.stickY = 0;
    };
    this.on(stick, 'pointerdown', (ev) => {
      const e = ev as PointerEvent;
      e.preventDefault();
      if (id !== -1) return;
      id = e.pointerId;
      stick.setPointerCapture(id);
      const r = stick.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      stick.classList.add('active');
      move(e);
    });
    this.on(stick, 'pointermove', (ev) => {
      const e = ev as PointerEvent;
      if (e.pointerId === id) move(e);
    });
    this.on(stick, 'pointerup', (ev) => end(ev as PointerEvent));
    this.on(stick, 'pointercancel', (ev) => end(ev as PointerEvent));
  }

  /** `hold`: the key stays down while the finger does (Space = keep hitting). Otherwise one press. */
  private bindButton(b: HTMLElement, code: string, hold: boolean): void {
    const keys = this.deps.input.keys;
    let id = -1;
    this.on(b, 'pointerdown', (ev) => {
      const e = ev as PointerEvent;
      e.preventDefault();
      e.stopPropagation();
      id = e.pointerId;
      b.setPointerCapture(id);
      b.classList.add('down');
      if (hold) keys.add(code);
      else if (code === 'Menu') this.deps.menu();
      else if (code === 'Sprint') {
        this.deps.input.sprintToggle = !this.deps.input.sprintToggle;
        b.classList.toggle('on', this.deps.input.sprintToggle);
      }
      else this.deps.press(code);
    });
    const up = (ev: Event): void => {
      if ((ev as PointerEvent).pointerId !== id) return;
      id = -1;
      b.classList.remove('down');
      if (hold) keys.delete(code);
    };
    this.on(b, 'pointerup', up);
    this.on(b, 'pointercancel', up);
    this.on(b, 'contextmenu', (e) => e.preventDefault());
  }

  /**
   * Long press on a panel / HUD element = right click: fires a synthetic contextmenu there (iOS Safari never fires
   * one) and swallows the click that follows. Android fires its own contextmenu: that one is swallowed instead.
   */
  private bindLongPress(): void {
    let timer = 0;
    let sx = 0;
    let sy = 0;
    let firedAt = 0;
    const cancel = (): void => {
      clearTimeout(timer);
      timer = 0;
    };
    this.on(document, 'pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (e.pointerType !== 'touch') return;
      const t = e.target;
      if (!(t instanceof Element) || t instanceof HTMLCanvasElement || t.closest('.touch-controls, input, textarea')) return;
      cancel();
      sx = e.clientX;
      sy = e.clientY;
      timer = window.setTimeout(() => {
        timer = 0;
        firedAt = performance.now();
        t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: sx, clientY: sy, button: 2 }));
        if (navigator.vibrate) navigator.vibrate(15);
      }, LONG_PRESS_MS);
    });
    this.on(document, 'pointermove', (ev) => {
      const e = ev as PointerEvent;
      if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel();
    });
    this.on(document, 'pointerup', cancel);
    this.on(document, 'pointercancel', cancel);
    const swallow = (e: Event): void => {
      if (performance.now() - firedAt < 700) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    this.on(document, 'click', swallow, { capture: true });
    this.on(
      document,
      'contextmenu',
      (e) => {
        if ((e as MouseEvent).isTrusted && performance.now() - firedAt < 700) swallow(e);
        else if ((e as MouseEvent).isTrusted && timer) cancel(); // native one first (Android): let it through
      },
      { capture: true },
    );
  }
}
