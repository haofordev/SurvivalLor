/** Map camera (turned 45° like the iso game view) and the few glyphs every map layer uses. Sizes in device px. */
import { emojiSprite } from '../../game/sprites';

export type RGB = [number, number, number];
export type G = CanvasRenderingContext2D;

export interface Cam {
  /** World tile at the canvas center. */
  cx: number;
  cy: number;
  /** Device px per tile. */
  ppt: number;
  /** Canvas size, device px. */
  W: number;
  H: number;
}
/** Tile rectangle, x1 / y1 exclusive (ClientWorld.win). */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** Label of a map: p = priority when labels collide (higher wins, the others are skipped). */
export interface Label {
  x: number;
  y: number;
  t: string;
  sub?: string;
  color: string;
  size: number;
  p?: number;
}
/** A clickable marker of the big map (device px). */
export interface Hit {
  x: number;
  y: number;
  r: number;
  kind: 'loc' | 'lair' | 'npc' | 'link' | 'zone' | 'site';
  id: string;
}

export const C45 = Math.SQRT1_2;
export function sx(c: Cam, x: number, y: number): number {
  return c.W / 2 + c.ppt * C45 * (x - c.cx - (y - c.cy));
}
export function sy(c: Cam, x: number, y: number): number {
  return c.H / 2 + c.ppt * C45 * (x - c.cx + (y - c.cy));
}
/** Device px → world tile. */
export function toWorld(c: Cam, px: number, py: number): { x: number; y: number } {
  const dx = (px - c.W / 2) / (c.ppt * C45);
  const dy = (py - c.H / 2) / (c.ppt * C45);
  return { x: c.cx + (dx + dy) / 2, y: c.cy + (dy - dx) / 2 };
}
export function worldMatrix(g: G, c: Cam): void {
  const k = c.ppt * C45;
  g.setTransform(k, k, -k, k, sx(c, 0, 0), sy(c, 0, 0));
}
export function onCanvas(c: Cam, x: number, y: number, m: number): boolean {
  return x > -m && y > -m && x < c.W + m && y < c.H + m;
}

export const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

export function emoji(g: G, ch: string, x: number, y: number, size: number): void {
  g.drawImage(emojiSprite(ch), x - size / 2, y - size / 2, size, size);
}

export function text(g: G, t: string, x: number, y: number, color: string, size: number, weight: number, align: CanvasTextAlign = 'center'): void {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textBaseline = 'alphabetic';
  g.textAlign = align;
  g.lineWidth = size * 0.28;
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.strokeText(t, x, y);
  g.fillStyle = color;
  g.fillText(t, x, y);
}

/** Quest marker: gold "!" (go there) or blue "?" (turn in). */
export function questGlyph(g: G, x: number, y: number, r: number, u: number, ready: boolean): void {
  g.fillStyle = ready ? '#4ab0e0' : '#ffd24a';
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = 1.4 * u;
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r * 0.8, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r * 0.8, y);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#1a1208';
  g.font = `900 ${Math.round(r * 1.3)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ready ? '?' : '!', x, y + r * 0.05);
}

const mix = (v: number) => Math.round(v + (255 - v) * 0.55);
/** A readable light label color from a zone or faction color. */
export function tintText(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
