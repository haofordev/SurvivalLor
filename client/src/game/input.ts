/**
 * Keyboard, mouse and touch state for the game canvas. Codes are KeyboardEvent.code, and Mouse0 / 1 / 2 for the mouse buttons; what they
 * mean is decided in bindings.ts. Every press is followed by exactly one release (also when the window loses the focus).
 */
import { isTyping } from '../util/dom';
import { codeOf, type Action } from './bindings';

export interface InputHandlers {
  /** A key or mouse button went down. `e` is missing for touch buttons; e.repeat while a key is held. */
  press(code: string, e?: KeyboardEvent): void;
  release(code: string): void;
  /** A finger on the world (not on a button): down, then up. */
  touchDown(): void;
  touchUp(): void;
  wheel(deltaY: number): void;
  /** Two-finger zoom: multiply the tiles across the view by `ratio` (< 1 = zoom in). */
  pinch(ratio: number): void;
}

export class Input {
  readonly keys = new Set<string>();
  /** Cursor in CSS pixels relative to the canvas. */
  mouseX = 0;
  mouseY = 0;
  mouseIn = false;
  /** Touch joystick (game/touch.ts), screen directions in -1..1 (x right, y down); 0 when released. */
  stickX = 0;
  stickY = 0;
  /** Touch 🏃 toggle (game/touch.ts): sprint like holding Shift (agent W 2026-12-18, shared/movement.ts). */
  sprintToggle = false;
  /** Fingers on the canvas (pointerId → position), for tap-to-hit and two-finger zoom. */
  private readonly touches = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private readonly offs: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement, private readonly h: InputHandlers) {
    const on = <K extends keyof WindowEventMap | keyof HTMLElementEventMap | keyof DocumentEventMap>(
      target: EventTarget,
      type: K,
      fn: (e: Event) => void,
      opts?: AddEventListenerOptions,
    ) => {
      target.addEventListener(type, fn, opts);
      this.offs.push(() => target.removeEventListener(type, fn, opts));
    };

    on(window, 'keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (isTyping()) return;
      this.keys.add(e.code);
      h.press(e.code, e);
    });
    on(window, 'keyup', (ev) => this.up((ev as KeyboardEvent).code));
    on(window, 'blur', () => this.reset());
    on(document, 'focusin', () => {
      if (isTyping()) this.reset();
    });
    on(canvas, 'mousemove', (ev) => {
      const e = ev as MouseEvent;
      const r = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
      this.mouseIn = true;
    });
    on(canvas, 'mouseleave', () => (this.mouseIn = false));
    on(canvas, 'mouseenter', () => (this.mouseIn = true));
    on(canvas, 'mousedown', (ev) => {
      const e = ev as MouseEvent;
      e.preventDefault();
      // Clicking the world takes focus away from HUD inputs / buttons.
      const a = document.activeElement;
      if (a instanceof HTMLElement && a !== document.body) a.blur();
      this.down(`Mouse${e.button}`);
    });
    // Touch on the canvas: one finger = that point of the world (gather, talk, open, attack);
    // two fingers = zoom. preventDefault on pointerdown also stops the emulated mouse events.
    const touchPos = (e: PointerEvent): { x: number; y: number } => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    on(canvas, 'pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const a = document.activeElement;
      if (a instanceof HTMLElement && a !== document.body) a.blur();
      const p = touchPos(e);
      this.touches.set(e.pointerId, p);
      if (this.touches.size === 1) {
        this.mouseX = p.x;
        this.mouseY = p.y;
        this.mouseIn = true;
        h.touchDown();
      } else {
        h.touchUp();
        this.pinch = this.pinchDist();
      }
    });
    on(canvas, 'pointermove', (ev) => {
      const e = ev as PointerEvent;
      if (e.pointerType === 'mouse' || !this.touches.has(e.pointerId)) return;
      const p = touchPos(e);
      this.touches.set(e.pointerId, p);
      if (this.touches.size === 1) {
        this.mouseX = p.x;
        this.mouseY = p.y;
      } else {
        const d = this.pinchDist();
        // Fingers apart = zoom in (fewer tiles).
        if (this.pinch > 0 && d > 0) h.pinch(this.pinch / d);
        this.pinch = d;
      }
    });
    const touchEnd = (ev: Event): void => {
      const e = ev as PointerEvent;
      if (!this.touches.delete(e.pointerId)) return;
      if (this.touches.size === 0) {
        h.touchUp();
        this.mouseIn = false; // facing goes back to the walking direction
        this.pinch = 0;
      }
    };
    on(canvas, 'pointerup', touchEnd);
    on(canvas, 'pointercancel', touchEnd);
    on(window, 'mouseup', (ev) => this.up(`Mouse${(ev as MouseEvent).button}`));
    on(canvas, 'contextmenu', (ev) => ev.preventDefault());
    on(
      canvas,
      'wheel',
      (ev) => {
        ev.preventDefault();
        h.wheel((ev as WheelEvent).deltaY);
      },
      { passive: false },
    );
  }

  private down(code: string): void {
    this.keys.add(code);
    this.h.press(code);
  }
  private up(code: string): void {
    if (this.keys.delete(code)) this.h.release(code);
  }

  /** A touch button of `a`: the same path as its key. */
  hold(a: Action): void {
    this.down(codeOf(a));
  }
  letGo(a: Action): void {
    this.up(codeOf(a));
  }

  reset(): void {
    for (const c of [...this.keys]) this.up(c);
    this.stickX = 0;
    this.stickY = 0;
  }

  private pinchDist(): number {
    const [a, b] = [...this.touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }
}
