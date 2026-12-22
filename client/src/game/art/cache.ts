/**
 * Sprite cache for the pixel figures: numeric keys, LRU eviction by total pixel area, and a per-frame build budget
 * so a crowd appearing at once does not stall a frame (callers fall back to the entity's last sprite).
 */
import type { PixelSprite } from './raster';

/** Total cached pixels (≈ 4 bytes each): 6 M px ≈ 24 MB. */
const MAX_AREA = 4_000_000;
/** Sprite builds allowed per frame when the caller has a fallback. */
const BUILDS_PER_FRAME = 14;

export class SpriteCache {
  private readonly map = new Map<number, PixelSprite>();
  private area = 0;
  private builds = 0;
  private frame = -1;

  /** Call once per rendered frame (resets the build budget). */
  tick(frameId: number): void {
    if (frameId !== this.frame) {
      this.frame = frameId;
      this.builds = 0;
    }
  }

  /** Cached sprite (marks it recently used), or undefined. */
  lookup(key: number): PixelSprite | undefined {
    const m = this.map;
    const hit = m.get(key);
    if (hit) {
      m.delete(key);
      m.set(key, hit);
    }
    return hit;
  }

  /** May a sprite be built now? (always when forced; else within the frame budget). Counts the build. */
  allowBuild(force: boolean): boolean {
    if (!force && this.builds >= BUILDS_PER_FRAME) return false;
    this.builds++;
    return true;
  }

  store(key: number, sp: PixelSprite): void {
    const m = this.map;
    m.set(key, sp);
    this.area += sp.area;
    while (this.area > MAX_AREA && m.size > 1) {
      const oldest = m.keys().next().value as number;
      const o = m.get(oldest)!;
      m.delete(oldest);
      this.area -= o.area;
    }
  }

  get size(): number {
    return this.map.size;
  }
}

/** Packs small non-negative integer fields into one number key (≤ 52 bits total). */
export class KeyPacker {
  private v = 0;
  private mul = 1;
  reset(): this {
    this.v = 0;
    this.mul = 1;
    return this;
  }
  add(value: number, bits: number): this {
    const span = 2 ** bits;
    this.v += (Math.max(0, Math.min(span - 1, Math.floor(value))) * this.mul);
    this.mul *= span;
    return this;
  }
  /** Mixed radix: a value in 0..span-1 (span need not be a power of two, so more fields fit in 53 bits). */
  addSpan(value: number, span: number): this {
    this.v += Math.max(0, Math.min(span - 1, Math.floor(value))) * this.mul;
    this.mul *= span;
    return this;
  }
  get key(): number {
    return this.v;
  }
}
