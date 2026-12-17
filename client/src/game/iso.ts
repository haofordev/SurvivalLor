/**
 * Isometric projection (client only, 2026-12-17). The server, the protocol, collision and prediction all stay in
 * world tiles; only drawing and input mapping use this.
 *
 * One world tile is a diamond ISO_W wide and ISO_H tall in "view units" (1 view unit = the renderer's scale):
 *   viewX = (x − y) · ISO_W / 2
 *   viewY = (x + y) · ISO_H / 2 − h · ISO_LIFT
 * where h is a height above the ground in tiles (upright sprites, flying arrows). Screen up is world (−1, −1).
 *
 * The ground mapping is affine, so flat things (terrain chunks, circles, telegraphs) are drawn in world tile units
 * under ctx.setTransform(...isoMatrix(scale, ox, oy)) and come out as diamonds / ellipses. Upright things are drawn
 * with an upright transform anchored at their projected foot point (see Renderer).
 */

/** Diamond width and height of one tile, in view units (2:1 classic isometric). */
export const ISO_W = 1;
export const ISO_H = 0.5;
/** View units per tile of height (upright sprites are drawn at UPRIGHT_SCALE view units per tile). */
export const ISO_LIFT = 0.72;
/** Size of a 1-tile-wide upright sprite, in view units (a sprite 1 tile wide is UPRIGHT_SCALE wide on screen). */
export const UPRIGHT_SCALE = 0.72;

/** World (x, y, h) → view units (before the renderer's scale and offset). */
export function isoX(x: number, y: number): number {
  return ((x - y) * ISO_W) / 2;
}
export function isoY(x: number, y: number, h = 0): number {
  return ((x + y) * ISO_H) / 2 - h * ISO_LIFT;
}

/** View units → world ground point (h = 0). */
export function unIso(vx: number, vy: number): [number, number] {
  const a = (2 * vx) / ISO_W; // x − y
  const b = (2 * vy) / ISO_H; // x + y
  return [(a + b) / 2, (b - a) / 2];
}

/**
 * The 2D canvas matrix [a, b, c, d, e, f] mapping world tiles (on the ground) to device px, for a renderer with
 * `scale` device px per view unit and origin offset (ox, oy) in device px.
 */
export function isoMatrix(scale: number, ox: number, oy: number): [number, number, number, number, number, number] {
  return [(scale * ISO_W) / 2, (scale * ISO_H) / 2, (-scale * ISO_W) / 2, (scale * ISO_H) / 2, ox, oy];
}

/**
 * A screen direction (sx right, sy down; e.g. from WASD: W = (0, −1)) → the world direction that moves the same way
 * on screen, normalized (0, 0 stays 0). W walks toward world (−1, −1), D toward (1, −1).
 */
export function screenDirToWorld(sx: number, sy: number): [number, number] {
  // Inverse of the ground mapping for directions, then normalize.
  const wx = sx / ISO_W + sy / ISO_H;
  const wy = -sx / ISO_W + sy / ISO_H;
  const len = Math.hypot(wx, wy);
  return len > 1e-9 ? [wx / len, wy / len] : [0, 0];
}

/** World facing angle (radians, atan2(dy, dx) in world tiles) → screen angle, for choosing a sprite direction. */
export function screenAngle(worldAngle: number): number {
  const dx = Math.cos(worldAngle);
  const dy = Math.sin(worldAngle);
  return Math.atan2(isoY(dx, dy), isoX(dx, dy));
}

/** 8 sprite directions in screen space, index 0 = east (screen right), counting clockwise (2 = south / down). */
export type Dir8 = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export function dir8(worldAngle: number): Dir8 {
  const s = screenAngle(worldAngle);
  return (((Math.round(s / (Math.PI / 4)) % 8) + 8) % 8) as Dir8;
}
