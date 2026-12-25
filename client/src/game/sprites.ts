/** Small canvas helpers: rounded shapes, cached emoji and the live flame. */
/** Sprite px per tile of the treasure chests. */
export const TILE = 32;

type G = CanvasRenderingContext2D;

export function circle(g: G, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
}

export function ellipse(g: G, x: number, y: number, rx: number, ry: number): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

export function rrect(g: G, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const emojiCache = new Map<string, HTMLCanvasElement>();

/** Emoji rendered once into a 64×64 canvas. */
export function emojiSprite(ch: string): HTMLCanvasElement {
  let c = emojiCache.get(ch);
  if (!c) {
    c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.font = `50px ${EMOJI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 32, 36);
    emojiCache.set(ch, c);
  }
  return c;
}

/** Draws an emoji centered at (x, y) with the given size (same units as the current transform). */
export function drawEmoji(g: G, ch: string, x: number, y: number, size: number, rot = 0): void {
  const c = emojiSprite(ch);
  if (rot) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.drawImage(c, -size / 2, -size / 2, size, size);
    g.restore();
  } else {
    g.drawImage(c, x - size / 2, y - size / 2, size, size);
  }
}

// ---------------------------------------------------------------- flames (animated, drawn every frame)

function teardrop(g: G, x: number, y: number, w: number, h: number): void {
  g.beginPath();
  g.moveTo(x, y - h);
  g.bezierCurveTo(x + w * 0.9, y - h * 0.35, x + w, y + w * 0.55, x, y + w * 0.55);
  g.bezierCurveTo(x - w, y + w * 0.55, x - w * 0.9, y - h * 0.35, x, y - h);
  g.closePath();
}

/** Flickering flame whose base is at (x, y), in tile units. */
/** `rgb` = colour of the fire ("r,g,b"); missing = orange. */
export function drawFlame(g: G, x: number, y: number, size: number, now: number, seed: number, rgb = ''): void {
  const f1 = Math.sin(now * 0.017 + seed);
  const f2 = Math.sin(now * 0.029 + seed * 2.3);
  const h = size * (1 + 0.13 * f1 + 0.07 * f2);
  const w = size * 0.42 * (1 + 0.08 * f2);
  const sway = size * 0.06 * Math.sin(now * 0.011 + seed * 0.7);
  const own = rgb ? rgb.split(',').map(Number) : null;
  g.fillStyle = own ? `rgba(${own.map((v) => Math.round(v * 0.72)).join(',')},0.9)` : 'rgba(255,100,25,0.9)';
  teardrop(g, x + sway, y, w, h);
  g.fill();
  g.fillStyle = own ? `rgba(${rgb},0.95)` : 'rgba(255,180,50,0.95)';
  teardrop(g, x + sway * 0.6, y + h * 0.04, w * 0.66, h * 0.7);
  g.fill();
  g.fillStyle = own ? `rgba(${own.map((v) => Math.round(v + (255 - v) * 0.75)).join(',')},0.95)` : 'rgba(255,245,200,0.95)';
  teardrop(g, x + sway * 0.3, y + h * 0.06, w * 0.33, h * 0.38);
  g.fill();
}
