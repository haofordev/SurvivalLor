/** Keyboard / mouse state for the game canvas. Keys are KeyboardEvent.code values. */
import { isTyping } from '../util/dom';

export interface InputHandlers {
  keyDown(e: KeyboardEvent): void;
  mouseDown(button: number): void;
  wheel(deltaY: number): void;
}

export class Input {
  readonly keys = new Set<string>();
  /** Cursor in CSS pixels relative to the canvas. */
  mouseX = 0;
  mouseY = 0;
  mouseIn = false;
  leftDown = false;
  private readonly offs: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement, h: InputHandlers) {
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
      h.keyDown(e);
    });
    on(window, 'keyup', (ev) => this.keys.delete((ev as KeyboardEvent).code));
    on(window, 'blur', () => this.reset());
    on(document, 'focusin', () => {
      if (isTyping()) this.keys.clear();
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
      if (e.button === 0) this.leftDown = true;
      h.mouseDown(e.button);
    });
    on(window, 'mouseup', (ev) => {
      if ((ev as MouseEvent).button === 0) this.leftDown = false;
    });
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

  reset(): void {
    this.keys.clear();
    this.leftDown = false;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }
}
