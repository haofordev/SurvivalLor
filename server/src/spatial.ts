/**
 * Spatial index: a Map by id that also knows which SPATIAL_CELL × SPATIAL_CELL cell everything stands in. One per map (the open world,
 * every dungeon floor), so layers, floors and rooms never see each other's.
 *
 * Positions are plain fields that change all the time, so the cells are brought up to date once per tick (refresh) and queries look
 * SLACK tiles further than asked; what they return is checked against the real position.
 */
import { SPATIAL_CELL } from '../../shared/index';

const SLACK = 5;
/** Fewer than this: walking through all of them is faster. */
const FEW = 24;
const cellOf = (x: number, y: number): number => Math.floor(y / SPATIAL_CELL) * 4096 + Math.floor(x / SPATIAL_CELL);

export class SpatialMap<T extends { id: string; x: number; y: number }> extends Map<string, T> {
  private readonly cells = new Map<number, Set<T>>();
  private readonly at = new Map<T, number>();

  override set(id: string, e: T): this {
    const old = this.get(id);
    if (old && old !== e) this.leave(old);
    super.set(id, e);
    this.place(e);
    return this;
  }

  override delete(id: string): boolean {
    const e = this.get(id);
    if (e) this.leave(e);
    return super.delete(id);
  }

  override clear(): void {
    this.cells?.clear();
    this.at?.clear();
    super.clear();
  }

  private place(e: T): void {
    const c = cellOf(e.x, e.y);
    const was = this.at.get(e);
    if (was === c) return;
    if (was !== undefined) this.leave(e);
    let set = this.cells.get(c);
    if (!set) this.cells.set(c, (set = new Set()));
    set.add(e);
    this.at.set(e, c);
  }

  private leave(e: T): void {
    const c = this.at.get(e);
    if (c === undefined) return;
    this.at.delete(e);
    const set = this.cells.get(c);
    set?.delete(e);
    if (set && !set.size) this.cells.delete(c);
  }

  /** Once per tick: everything that moved to another cell. */
  refresh(): void {
    for (const e of this.values()) this.place(e);
  }

  /** Everything whose centre is within r tiles of (x, y), as a new array. */
  within(x: number, y: number, r: number): T[] {
    const out: T[] = [];
    const take = (e: T): void => {
      if (Math.hypot(e.x - x, e.y - y) <= r) out.push(e);
    };
    const c0 = Math.floor((x - r - SLACK) / SPATIAL_CELL);
    const c1 = Math.floor((x + r + SLACK) / SPATIAL_CELL);
    const r0 = Math.floor((y - r - SLACK) / SPATIAL_CELL);
    const r1 = Math.floor((y + r + SLACK) / SPATIAL_CELL);
    if (this.size <= FEW || (c1 - c0 + 1) * (r1 - r0 + 1) > this.size) for (const e of this.values()) take(e);
    else for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) for (const e of this.cells.get(j * 4096 + i) ?? []) take(e);
    return out;
  }
}
