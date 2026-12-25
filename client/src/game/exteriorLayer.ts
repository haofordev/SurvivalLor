/**
 * The buildings of the open world on screen: site buildings and player houses (pictures from art/exteriors.ts).
 *
 * Depth: a building is a solid block, so a thing is in front of it exactly when it stands past its south or east side. The
 * picture is cut into one upright strip per front tile, and each strip sorts by the ground at its own near edge: people at a
 * corner, trees and other buildings always overlap the right way.
 * A building that hides the own player fades out softly. At night the lit windows are drawn over the picture and cut out of the
 * darkness (`mask`, half resolution); things in front wipe them again.
 */
import { ZONES, houseLevel } from '../../../shared/index';
import { HOUSE_FOOT, houseApron, houseDoor } from '../../../shared/index';
import type { BuildingState, MapLocation, SiteBuilding } from '../../../shared/index';
import { paintClock } from './paintClock';
import { houseSprite, siteSprite, type ExteriorSprite } from './art/exteriors';
import { ISO_LIFT } from './iso';
import type { ViewRect } from './terrain';
import type { ClientWorld } from './world';
import { zoneOfTile } from './zonePalette';

export interface Exterior {
  id: string;
  site: SiteBuilding | null;
  core: BuildingState | null;
  sp: ExteriorSprite;
  /** Footprint (tiles), door and the tile before it. */
  x: number;
  y: number;
  w: number;
  h: number;
  door: { x: number; y: number };
  apron: { x: number; y: number };
  side: 'S' | 'E';
  /** Device px of the picture's top left corner. */
  px: number;
  py: number;
  alpha: number;
  /** Someone is at home (smoke). */
  smoke: boolean;
}

/** Tiles beyond the screen where building pictures are painted ahead of time. */
const AHEAD = 9;
/** Tallest picture above its footprint, view units (palaces). */
const TALL = 7.5;
const MASK_SCALE = 0.5;
/** Opacity of a building that hides the own player. */
const HIDDEN_ALPHA = 0.32;
const CITY = new Set<MapLocation['kind']>(['city', 'district', 'hospital', 'factory', 'water_plant', 'lab', 'mine']);
/** Trades with a fire burning all day. */
const FIRES = new Set(['smith', 'cook', 'innkeeper', 'alchemist']);

export class ExteriorLayer {
  /** On screen this frame. */
  readonly list: Exterior[] = [];
  readonly byId = new Map<string, Exterior>();
  private readonly fades = new Map<string, number>();
  private last = 0;
  private readonly mask = document.createElement('canvas');
  private readonly mg = this.mask.getContext('2d')!;
  /** The mask holds this frame's lit windows. */
  lit = false;

  constructor(private readonly world: ClientWorld) {}

  /** Finds the buildings on screen; `locKind` tells ruined city blocks from villages. */
  collect(view: ViewRect, now: number, self: { x: number; y: number }, box: { x0: number; y0: number; x1: number; y1: number }, locKind: (id: string) => MapLocation['kind'] | undefined, wob: (id: string) => number): void {
    const ahead: (() => ExteriorSprite | null)[] = [];
    const w = this.world;
    this.list.length = 0;
    this.byId.clear();
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const { s, ox, oy, cw, ch } = view;
    const place = (id: string, site: SiteBuilding | null, core: BuildingState | null, x: number, y: number, bw: number, bh: number): void => {
      const cx = ((x + bw / 2 - y - bh / 2) / 2) * s + ox;
      const cy = ((x + bw / 2 + y + bh / 2) / 4) * s + oy;
      const rx = ((bw + bh) / 4 + 0.8) * s;
      const ry = ((bw + bh) / 8 + 0.6) * s;
      const m = AHEAD * 0.5 * s;
      if (cx + rx < -m || cx - rx > cw + m || cy + ry < -m || cy - ry - TALL * s > ch + m) return;
      const seen = cx + rx > 0 && cx - rx < cw && cy + ry > 0 && cy - ry - TALL * s < ch;
      const paint = (): ExteriorSprite | null => core
        ? houseSprite(houseLevel(core.lvl), core.hp / Math.max(1, core.maxHp), !!core.breached, seen && !paintClock.arriving)
        : siteSprite(site!, ZONES[zoneOfTile(w, x, y)].palette, CITY.has(locKind(site!.loc) ?? 'village'), false);
      if (!seen) {
        ahead.push(paint);
        return;
      }
      const sp = paint();
      if (!sp) return paintClock.missed();
      const px = Math.round(((x - y) / 2 - sp.ax + wob(id) * 0.5) * s + ox);
      const py = Math.round(((x + y) / 4 - sp.ay) * s + oy);
      // hidden own player: it stands behind the block and under the outline of the picture
      let want = 1;
      if (self.x < x + bw && self.y < y + bh && !(self.x > x && self.y > y)) {
        const col = (v: number): number => sp.top[Math.max(0, Math.min(sp.top.length - 1, Math.floor(((v - px) / s) * 8)))];
        const mid = (box.x0 + box.x1) / 2;
        // the body, not just the boots, is under the roof line
        if (mid > px && mid < px + sp.w * s && box.y0 * 0.4 + box.y1 * 0.6 > py + col(mid) * s) want = HIDDEN_ALPHA;
      }
      const cur = this.fades.get(id) ?? want;
      const alpha = Math.abs(want - cur) < 0.02 ? want : cur + (want - cur) * Math.min(1, dt * 9);
      if (alpha === 1) this.fades.delete(id);
      else this.fades.set(id, alpha);
      const e: Exterior = {
        id, site, core, sp, x, y, w: bw, h: bh, px, py, alpha,
        door: site ? site.door : houseDoor(core!),
        apron: site ? site.apron : houseApron(core!),
        side: site ? site.side : 'S',
        smoke: core ? (core.inside ?? 0) > 0 : FIRES.has(site!.role ?? '') || (!!site!.role && site!.look < 2),
      };
      this.list.push(e);
      this.byId.set(id, e);
    };
    for (const b of w.sites) place(b.id, b, null, b.x, b.y, b.w, b.h);
    for (const c of w.cores.values()) place(c.id, null, c, c.x + HOUSE_FOOT.dx0, c.y + HOUSE_FOOT.dy0, HOUSE_FOOT.dx1 - HOUSE_FOOT.dx0 + 1, HOUSE_FOOT.dy1 - HOUSE_FOOT.dy0 + 1);
    // the rim gets what the buildings on screen left of this frame's painting time
    for (const paint of ahead) if (!paint()) break;
  }

  strips(e: Exterior): number {
    return e.w + e.h;
  }

  /** Sort key of strip i (south side from the west corner, then the east side toward the north). */
  key(e: Exterior, i: number): number {
    return i < e.w ? e.x + i + e.y + e.h : e.x + e.w + e.y + e.h - 1 - (i - e.w);
  }

  /** Strip i in view units of the picture: left edge, right edge and the ground line at its middle. */
  private span(e: Exterior, i: number): [number, number, number] {
    const a = e.sp.ax + (i - e.h) / 2;
    const n = e.w + e.h;
    const ground = i < e.w ? (i + 0.5 + e.h) / 4 : (e.w + e.h - (i - e.w) - 0.5) / 4;
    return [i === 0 ? 0 : a, i === n - 1 ? e.sp.w : a + 0.5, e.sp.ay + ground];
  }

  /** Screen box (device px) of strip i for picking. */
  box(e: Exterior, i: number, s: number): [number, number, number, number] {
    const [a, b, g] = this.span(e, i);
    let top = 99;
    for (let c = Math.floor(a * 8); c < Math.ceil(b * 8); c++) top = Math.min(top, e.sp.top[c] ?? 99);
    return [e.px + a * s, e.py + Math.min(top, g) * s, e.px + b * s, e.py + g * s];
  }

  drawStrip(ctx: CanvasRenderingContext2D, e: Exterior, i: number, s: number, night: number, dpr: number): void {
    const { sp } = e;
    const [a, b] = this.span(e, i);
    const res = (sp.c as HTMLCanvasElement).width / sp.w;
    const x0 = Math.round(e.px + a * s);
    const x1 = Math.round(e.px + b * s);
    const H = sp.h * res;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = e.alpha;
    // the source follows the rounded device columns, so neighbouring strips meet without a seam
    const sx = ((x0 - e.px) / s) * res;
    const sw = ((x1 - x0) / s) * res;
    ctx.drawImage(sp.c, sx, 0, sw, H, x0, e.py, x1 - x0, sp.h * s);
    if (night > 0.03) {
      if (sp.glow) {
        ctx.globalAlpha = e.alpha * Math.min(1, night * 1.4);
        ctx.drawImage(sp.glow, sx, 0, sw, H, x0, e.py, x1 - x0, sp.h * s);
      }
      const m = this.mg;
      const k = MASK_SCALE / dpr;
      const [dx, dy, dw, dh] = [x0 * k, e.py * k, (x1 - x0) * k, sp.h * s * k];
      m.globalCompositeOperation = 'destination-out';
      m.drawImage(sp.c, sx, 0, sw, H, dx, dy, dw, dh);
      m.globalCompositeOperation = 'source-over';
      if (sp.glow) {
        m.globalAlpha = e.alpha;
        m.drawImage(sp.glow, sx, 0, sw, H, dx, dy, dw, dh);
        m.globalAlpha = 1;
        this.lit = true;
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Starts the window mask of this frame (night only). */
  beginMask(cssW: number, cssH: number): void {
    const w = Math.max(1, Math.ceil(cssW * MASK_SCALE));
    const h = Math.max(1, Math.ceil(cssH * MASK_SCALE));
    this.lit = false;
    this.mg.setTransform(1, 0, 0, 1, 0, 0);
    if (this.mask.width !== w || this.mask.height !== h) {
      this.mask.width = w;
      this.mask.height = h;
    } else this.mg.clearRect(0, 0, w, h);
  }

  /** A tree or rock in front of lit windows. */
  wipe(c: CanvasImageSource, x: number, y: number, w: number, h: number, dpr: number): void {
    if (!this.lit) return;
    const k = MASK_SCALE / dpr;
    this.mg.globalCompositeOperation = 'destination-out';
    this.mg.drawImage(c, x * k, y * k, w * k, h * k);
    this.mg.globalCompositeOperation = 'source-over';
  }

  /** Lit parts of a small thing (art/landmarks.ts): over the picture and into the mask. */
  shine(ctx: CanvasRenderingContext2D, c: CanvasImageSource, glow: HTMLCanvasElement | null, x: number, y: number, w: number, h: number, night: number, dpr: number): void {
    if (night <= 0.03) return;
    const m = this.mg;
    const k = MASK_SCALE / dpr;
    m.globalCompositeOperation = 'destination-out';
    m.drawImage(c, x * k, y * k, w * k, h * k);
    m.globalCompositeOperation = 'source-over';
    if (!glow) return;
    ctx.globalAlpha = Math.min(1, night * 1.4);
    ctx.drawImage(glow, x, y, w, h);
    ctx.globalAlpha = 1;
    m.drawImage(glow, x * k, y * k, w * k, h * k);
    this.lit = true;
  }

  get windows(): HTMLCanvasElement | null {
    return this.lit ? this.mask : null;
  }

  /** Shadow on the ground, falling to the east (ground matrix). */
  drawShadow(ctx: CanvasRenderingContext2D, e: Exterior): void {
    let t = 99;
    for (const v of e.sp.top) if (v < t) t = v;
    const tall = (e.sp.ay + (e.w + e.h) / 8 - t) / ISO_LIFT;
    const x0 = e.x + e.w - 0.5;
    const y0 = e.y + 0.15;
    const y1 = e.y + e.h - 0.35;
    const m = (y0 + y1) / 2;
    const q = (y1 - y0) / 2;
    for (const [L, a] of [[tall * 0.5, 0.13], [tall * 0.44, 0.13], [tall * 0.36, 0.1]] as const) {
      ctx.fillStyle = `rgba(14,18,44,${a})`;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + 0.5 + L * 0.55, y0 + 0.1);
      ctx.lineTo(x0 + 0.5 + L, m - q * 0.35);
      ctx.lineTo(x0 + 0.5 + L, m + q * 0.35);
      ctx.lineTo(x0 + 0.5 + L * 0.55, y1);
      ctx.lineTo(x0, y1);
      ctx.fill();
    }
  }

  drawSmoke(ctx: CanvasRenderingContext2D, e: Exterior, s: number, now: number): void {
    if (!e.smoke || !e.sp.smoke.length) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const [j, [x, y, z]] of e.sp.smoke.entries()) {
      const px = e.px + (e.sp.ax + (x - y) / 2) * s;
      const py = e.py + (e.sp.ay + (x + y) / 4 - z * ISO_LIFT) * s;
      for (let i = 0; i < 6; i++) {
        const t = (((now * 0.00016 + i / 6 + j * 0.37 + e.x * 0.13) % 1) + 1) % 1;
        const r = (0.05 + t * 0.2) * s;
        ctx.fillStyle = `rgba(222,222,228,${(0.34 * e.alpha * (1 - t) * Math.min(1, t * 8)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px + (t * 0.34 + Math.sin(t * 7 + i) * 0.04) * s, py - t * 1.15 * s, r, 0, 7);
        ctx.fill();
      }
    }
  }
}
