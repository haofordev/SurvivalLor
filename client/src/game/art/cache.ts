/**
 * Sprite cache for the pixel figures: numeric keys, LRU eviction by total pixel area, and a per-frame build budget
 * so a crowd appearing at once does not stall a frame (callers fall back to the entity's last sprite).
 */
import type { PixelSprite } from './raster';

/** Total cached pixels (4 bytes each): 10 M px = 40 MB. People are drawn at twice the detail (HUMAN_RES), 4 times the area. */
const MAX_AREA = 10_000_000;
/** Sprite builds allowed per frame when the caller has a fallback. */
const BUILDS_PER_FRAME = 14;

/** Caches that share one pixel and build budget (characters: one cache per race). Eviction is least recently used across all of them. */
export class CacheGroup {
  area = 0;
  builds = 0;
  frame = -1;
  clock = 0;
  readonly maps: Map<number, PixelSprite>[] = [];

  trim(): void {
    while (this.area > MAX_AREA) {
      // The first entry of a map is its least recently used one.
      let from: Map<number, PixelSprite> | null = null;
      let key = 0;
      let old = Infinity;
      let n = 0;
      for (const m of this.maps) {
        n += m.size;
        for (const [k, sp] of m) {
          if ((sp.used ?? 0) < old) {
            old = sp.used ?? 0;
            from = m;
            key = k;
          }
          break;
        }
      }
      if (!from || n <= 1) return;
      this.area -= from.get(key)!.area;
      from.delete(key);
    }
  }
}

export class SpriteCache {
  private readonly map = new Map<number, PixelSprite>();

  constructor(private readonly group = new CacheGroup()) {
    group.maps.push(this.map);
  }

  /** Call once per rendered frame (resets the build budget). */
  tick(frameId: number): void {
    const g = this.group;
    if (frameId !== g.frame) {
      g.frame = frameId;
      g.builds = 0;
    }
  }

  /** Cached sprite (marks it recently used), or undefined. */
  lookup(key: number): PixelSprite | undefined {
    const m = this.map;
    const hit = m.get(key);
    if (hit) {
      m.delete(key);
      m.set(key, hit);
      hit.used = ++this.group.clock;
    }
    return hit;
  }

  /** May a sprite be built now? (always when forced; else within the frame budget). Counts the build. */
  allowBuild(force: boolean): boolean {
    if (!force && this.group.builds >= BUILDS_PER_FRAME) return false;
    this.group.builds++;
    return true;
  }

  clear(): void {
    for (const sp of this.map.values()) this.group.area -= sp.area;
    this.map.clear();
  }

  store(key: number, sp: PixelSprite): void {
    sp.used = ++this.group.clock;
    this.map.set(key, sp);
    this.group.area += sp.area;
    this.group.trim();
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
