/** Animated character preview for the class screens and the character panel (O): the real sprite of characters.ts. */
import type { ClassId, ItemId, Look, Wardrobe } from '../../../shared/index';
import { drawPreview } from '../game/characters';
import { el } from '../util/dom';

export type PreviewAnim = 'idle' | 'walk' | 'attack' | 'cast';

export interface PreviewOpts {
  cls: ClassId | null;
  /** Ascension id (PlayerState.asc). */
  asc?: string | null;
  look: Look;
  armor?: ItemId | null;
  held?: ItemId | null;
  shield?: ItemId | null;
  head?: ItemId | null;
  bag?: ItemId | null;
  cloak?: ItemId | null;
  /** Cosmetics and hidden gear laid over it. */
  ward?: Wardrobe | null;
  anim?: PreviewAnim;
  dir?: number;
  t: number;
}

/** Lets the player turn the figure on `canvas`: drag sideways, or the two buttons. */
export function turntable(canvas: HTMLCanvasElement): { readonly dir: number; buttons: HTMLElement } {
  let dir = 1;
  let from: number | null = null;
  let start = 1;
  canvas.classList.add('turnable');
  canvas.addEventListener('pointerdown', (e) => {
    from = e.clientX;
    start = dir;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (from !== null) dir = (((start + Math.round((from - e.clientX) / 34)) % 8) + 8) % 8;
  });
  for (const t of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(t, () => (from = null));
  const by = (n: number, text: string, title: string) => el('button', { class: 'look-pill small', type: 'button', text, title, 'aria-label': title, onclick: () => (dir = (dir + n + 8) % 8) });
  return {
    get dir() {
      return dir;
    },
    buttons: el('div', { class: 'turn-btns' }, [by(1, '⟲', 'Xoay trái'), by(-1, '⟳', 'Xoay phải')]),
  };
}

/**
 * Runs a preview animation loop on `canvas` while `active()` returns true; `opts()` is read every frame.
 * Cycles idle → attack → cast when `cycle` is set. Returns a stop function.
 */
export function animatePreview(canvas: HTMLCanvasElement, opts: () => Omit<PreviewOpts, 't' | 'anim'> & { anim?: PreviewAnim }, cycle = true): () => void {
  let raf = 0;
  const start = performance.now();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (!canvas.isConnected || canvas.offsetParent === null) return;
    const o = opts();
    const t = now - start;
    let anim: PreviewAnim = o.anim ?? 'idle';
    if (cycle && !o.anim) {
      const k = Math.floor(t / 2200) % 4;
      anim = k === 0 ? 'idle' : k === 1 ? 'attack' : k === 2 ? 'walk' : 'cast';
    }
    // Keep the backing store in step with the CSS size (crisp on HiDPI).
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (cw > 0 && ch > 0 && (canvas.width !== cw || canvas.height !== ch)) {
      canvas.width = cw;
      canvas.height = ch;
    }
    drawPreview(canvas, { ...o, anim, t });
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}
