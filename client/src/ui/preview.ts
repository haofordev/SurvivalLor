/** Animated character preview for the class screens and the character panel (O): the real sprite of characters.ts. */
import type { ClassId, ItemId, Look } from '../../../shared/index';
import { drawPreview } from '../game/characters';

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
  anim?: PreviewAnim;
  dir?: number;
  t: number;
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
