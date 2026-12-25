/**
 * One painting budget per frame for the pictures made on the spot (building outsides, monuments, trees). Without it a city
 * coming into view paints dozens of them in one frame. Whoever finds no room leaves the picture out and calls missed():
 * the next frames go on, and after a jump the fade stays closed until nothing on screen is missing (Renderer.settled).
 */

/** Ms per frame while playing, and behind the fade after a jump. */
const PLAY_MS = 6;
const ARRIVE_MS = 60;

let spent = 0;
let miss = false;
let arriving = true;

export const paintClock = {
  /** Start of a frame. */
  frame(): void {
    if (!miss) arriving = false;
    miss = false;
    spent = 0;
  },
  /** A new map or a far jump: more per frame until everything on screen is there. */
  arrive(): void {
    arriving = true;
    miss = true;
  },
  /** May another picture be painted? The first one of a frame always may. */
  room(): boolean {
    return spent < (arriving ? ARRIVE_MS : PLAY_MS);
  },
  add(ms: number): void {
    spent += ms;
  },
  /** Something on screen had to wait. */
  missed(): void {
    miss = true;
  },
  get arriving(): boolean {
    return arriving;
  },
};

let probe: CanvasRenderingContext2D | null = null;
/**
 * Finishes the drawing of a new canvas now. A browser only records canvas commands and runs them when the picture is first
 * used; unbaked, the budget would count the recording and the frame would pay for the rest later.
 */
export function bake(c: HTMLCanvasElement): HTMLCanvasElement {
  if (!probe) {
    const p = document.createElement('canvas');
    p.width = p.height = 1;
    probe = p.getContext('2d')!;
  }
  if (c.width && c.height) probe.drawImage(c, 0, 0, 1, 1);
  return c;
}
