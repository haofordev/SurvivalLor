/**
 * Outdoor things of the civilizations and layers on screen: street furniture of the known cities (shared/cities.ts cityDecor), the ways
 * between the layers, shrines, trial grounds, altars and seals. Pictures from art/cityDecor.ts and art/layerObjects.ts; the moving parts
 * (flames, bubbles, falling water) are animated here.
 *
 * Depth like exteriorLayer.ts: solid things longer than one tile are cut into upright strips per front tile. Links and shrines block
 * only their own tile and stay in one piece.
 */
import { DECOR, LAYER_ORDER, Terrain, cityDecor, layerAt, layerOfZone } from '../../../shared/index';
import type { CityDecor, LayerLink, MapLocation, SpotState } from '../../../shared/index';
import { linkZone } from '../ui/map/route';
import { decorSprite, decorTop } from './art/cityDecor';
import { altarSprite, linkSprite, sealSprite, shrineSprite, trialSprite } from './art/layerObjects';
import { paintClock } from './paintClock';
import { puff, type ObjFx, type ObjectSprite } from './art/objectKit';
import type { ExteriorLayer } from './exteriorLayer';
import { ISO_LIFT } from './iso';
import type { ViewRect } from './terrain';
import type { ClientWorld } from './world';

interface Thing {
  id: string;
  /** North corner of the footprint, tiles. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Highest it can be, tiles (culling before the picture exists). */
  tall: number;
  /** One piece with this sort key, else strips. */
  key: number | null;
  /** Gate or arch: people walk through the middle. */
  gate: boolean;
  link: LayerLink | null;
  paint(): ObjectSprite | null;
}
interface Shown {
  t: Thing;
  sp: ObjectSprite;
  px: number;
  py: number;
  alpha: number;
}

const HIDDEN_ALPHA = 0.35;
/** Tiles beyond the screen where pictures are painted ahead of time. */
const AHEAD = 6;
const WALLS = new Set(['wall', 'wall_tower', 'ruin_wall']);

export const goesUp = (l: LayerLink): boolean => LAYER_ORDER.indexOf(layerOfZone(linkZone(l))) < LAYER_ORDER.indexOf(layerAt(l.x, l.y) ?? 'surface');

export class ObjectLayer {
  readonly list: Shown[] = [];
  private things: Thing[] = [];
  private sig = '';
  private vents: [number, number][] = [];
  private readonly fades = new Map<string, number>();
  private last = 0;

  constructor(private readonly world: ClientWorld) {}

  /** Rebuilds the list when `sig` changed (new places found, level up, a seal restored). */
  sync(sig: string, locations: Iterable<MapLocation>, extra: readonly CityDecor[], links: Iterable<LayerLink>, spots: readonly SpotState[], level: number): void {
    if (sig === this.sig) return;
    this.sig = sig;
    const out: Thing[] = [];
    const decor: CityDecor[] = [...extra];
    for (const l of locations) if (l.city) decor.push(...cityDecor(l));
    // walls join their neighbours, towers and gate posts
    const wall = new Set<number>();
    const at = (x: number, y: number): number => y * 4096 + x;
    for (const d of decor) {
      if (WALLS.has(d.k)) wall.add(at(d.x, d.y));
      else if (d.k === 'gate') {
        const n = DECOR.gate.w - 1;
        wall.add(at(d.x, d.y));
        wall.add(d.rot ? at(d.x, d.y + n) : at(d.x + n, d.y));
      }
    }
    for (const d of decor) {
      const D = DECOR[d.k];
      const turn = D.turn && d.rot === 1;
      const [w, h] = turn ? [D.h, D.w] : [D.w, D.h];
      const mask = WALLS.has(d.k) ? (wall.has(at(d.x, d.y - 1)) ? 1 : 0) | (wall.has(at(d.x + 1, d.y)) ? 2 : 0) | (wall.has(at(d.x, d.y + 1)) ? 4 : 0) | (wall.has(at(d.x - 1, d.y)) ? 8 : 0) : 0;
      out.push({
        id: `d${d.x},${d.y},${d.k}`, x: d.x, y: d.y, w, h, tall: decorTop(d.k), link: null, gate: !!D.pass,
        key: d.k === 'rail' ? d.x + d.y + 1.5 : w * h === 1 ? d.x + d.y + 1 : null,
        paint: () => decorSprite(d.k, d.style, d.rot ?? 0, d.v ?? 0, mask),
      });
    }
    const big = (id: string, x: number, y: number, tall: number, link: LayerLink | null, paint: () => ObjectSprite | null): void => {
      out.push({ id, x: x - 1, y: y - 1, w: 3, h: 3, tall, key: x + y + 0.8, gate: false, link, paint });
    };
    for (const l of links) {
      const [up, locked] = [goesUp(l), level < l.level];
      big(l.id, l.x, l.y, 4.8, l, () => linkSprite(l.kind, up, locked));
    }
    for (const s of spots) {
      if (s.kind === 'shrine') big(s.id, s.x, s.y, 3.8, null, () => shrineSprite(s.god));
      else if (s.kind === 'trial') big(s.id, s.x, s.y, 2, null, () => trialSprite(s.god));
      else if (s.kind === 'altar') big(s.id, s.x, s.y, 2.4, null, altarSprite);
      else big(s.id, s.x, s.y, 3, null, () => sealSprite(s.fallen ?? 'morvath', !!s.restored));
    }
    this.things = out;
    this.fades.clear();
  }

  collect(view: ViewRect, now: number, self: { x: number; y: number }, box: { x0: number; y0: number; x1: number; y1: number }): void {
    this.list.length = 0;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const { s, ox, oy, cw, ch } = view;
    const m = AHEAD * 0.5 * s;
    // on screen first: they get this frame's painting time, the rim gets what is left
    const rim: Thing[] = [];
    for (const t of this.things) {
      const n = t.w + t.h;
      const cx = ((t.x - t.y + (t.w - t.h) / 2) / 2) * s + ox;
      const cy = ((t.x + t.y + n / 2) / 4) * s + oy;
      const rx = (n / 4 + 0.4) * s;
      const ry = (n / 8 + 0.3) * s;
      const up = t.tall * ISO_LIFT * s;
      if (cx + rx < -m || cx - rx > cw + m || cy + ry < -m || cy - ry - up > ch + m) continue;
      if (!(cx + rx > 0 && cx - rx < cw && cy + ry > 0 && cy - ry - up < ch)) {
        rim.push(t);
        continue;
      }
      const sp = t.paint();
      if (!sp) {
        paintClock.missed();
        continue;
      }
      const px = Math.round(((t.x - t.y) / 2 - sp.ax) * s + ox);
      const py = Math.round(((t.x + t.y) / 4 - sp.ay) * s + oy);
      let want = 1;
      if (sp.tall > 1.3 && (t.key !== null ? self.x + self.y < t.key : self.x < t.x + t.w && self.y < t.y + t.h && !(self.x > t.x && self.y > t.y))) {
        const c = Math.floor((((box.x0 + box.x1) / 2 - px) / s) * 8);
        const ground = py + (sp.ay + n / 8) * s;
        if (c >= 0 && c < sp.top.length && box.y0 * 0.4 + box.y1 * 0.6 > py + sp.top[c] * s && box.y0 < ground) want = HIDDEN_ALPHA;
      }
      const cur = this.fades.get(t.id) ?? want;
      const alpha = Math.abs(want - cur) < 0.02 ? want : cur + (want - cur) * Math.min(1, dt * 9);
      if (alpha === 1) this.fades.delete(t.id);
      else this.fades.set(t.id, alpha);
      this.list.push({ t, sp, px, py, alpha });
    }
    for (const t of rim) if (!t.paint()) break;
  }

  /** Calls add(sort key, index) for every upright piece. */
  each(add: (key: number, i: number) => void): void {
    this.list.forEach(({ t }, n) => {
      if (t.key !== null) return add(t.key, n * 16);
      const m = t.w + t.h - 1;
      for (let i = m; i >= 0; i--) {
        let key = i < t.w ? t.x + i + t.y + t.h : t.x + t.w + t.y + t.h - 1 - (i - t.w);
        // the far post of a gate is seen from the passage: people there stand before it
        if (t.gate && (t.w > 1 ? i === 1 : i === m - 1)) key = t.x + t.y + 1;
        add(key, n * 16 + i);
      }
    });
  }

  draw(ctx: CanvasRenderingContext2D, i: number, s: number, night: number, now: number, ext: ExteriorLayer, dpr: number): Shown {
    const o = this.list[i >> 4];
    const { t, sp } = o;
    const W = sp.w * s;
    const H = sp.h * s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (t.key !== null) {
      ctx.globalAlpha = o.alpha;
      ctx.drawImage(sp.c, o.px, o.py, W, H);
      ctx.globalAlpha = 1;
      ext.shine(ctx, sp.c, o.alpha < 1 ? null : sp.glow, o.px, o.py, W, H, night, dpr);
      this.live(ctx, o, s, now);
      return o;
    }
    const k = i & 15;
    const n = t.w + t.h;
    const a = k === 0 ? 0 : sp.ax + (k - t.h) / 2;
    const b = k === n - 1 ? sp.w : sp.ax + (k + 1 - t.h) / 2;
    const x0 = Math.round(o.px + a * s);
    const x1 = Math.round(o.px + b * s);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, o.py, x1 - x0, H);
    ctx.clip();
    ctx.globalAlpha = o.alpha;
    ctx.drawImage(sp.c, o.px, o.py, W, H);
    ctx.restore();
    // lit parts and moving parts once, with the nearest strip
    if (k === (t.w > 1 ? t.w - 1 : 0)) {
      ext.shine(ctx, sp.c, o.alpha < 1 ? null : sp.glow, o.px, o.py, W, H, night, dpr);
      this.live(ctx, o, s, now);
    }
    return o;
  }

  private live(ctx: CanvasRenderingContext2D, o: Shown, s: number, now: number): void {
    if (!o.sp.fx.length) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const [j, f] of o.sp.fx.entries()) {
      const x = o.px + (o.sp.ax + (f.x - f.y) / 2) * s;
      const y = o.py + (o.sp.ay + (f.x + f.y) / 4 - f.z * ISO_LIFT) * s;
      drawLive(ctx, f, x, y, f.s * ISO_LIFT * s, now, o.t.x * 7.3 + o.t.y * 3.1 + j * 1.7, o.alpha);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Bubbles over the air vents of the sea floor. */
  drawVents(ctx: CanvasRenderingContext2D, tx0: number, ty0: number, tx1: number, ty1: number, view: ViewRect, now: number): void {
    if (this.world.layer !== 'underwater') return;
    const { s, ox, oy } = view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.vents.length = 0;
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (this.world.terrain[y * this.world.w + x] === Terrain.AirVent) this.vents.push([x, y]);
    for (const [x, y] of this.vents) drawLive(ctx, VENT, ((x - y) / 2) * s + ox, ((x + y + 1) / 4) * s + oy, 1.2 * ISO_LIFT * s, now, x * 3.7 + y, 1);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  lights(add: (x: number, y: number, r: number, rgb: [number, number, number]) => void, now: number): void {
    for (const { t, sp } of this.list) for (const l of sp.lights) add(t.x + l.x, t.y + l.y, l.r * (1 + 0.04 * Math.sin(now * 0.008 + t.x * 1.7 + t.y)), l.rgb);
    for (const [x, y] of this.vents) add(x + 0.5, y + 0.5, 1.6, [170, 230, 255]);
  }
}

const VENT: ObjFx = { t: 'bubbles', x: 0, y: 0, z: 0, s: 1.2, rgb: '220,250,255' };
const frac = (v: number): number => v - Math.floor(v);

/** One moving part at screen point (x, y); q = its size in device px. */
function drawLive(ctx: CanvasRenderingContext2D, f: ObjFx, x: number, y: number, q: number, now: number, seed: number, alpha: number): void {
  const p = puff(f.rgb);
  const dot = (cx: number, cy: number, r: number, a: number, rx = r): void => {
    if (a <= 0.01) return;
    ctx.globalAlpha = Math.min(1, a) * alpha;
    ctx.drawImage(p, cx - rx, cy - r, rx * 2, r * 2);
  };
  ctx.globalCompositeOperation = 'lighter';
  switch (f.t) {
    case 'flame': {
      const k = 1 + 0.12 * Math.sin(now * 0.017 + seed) + 0.07 * Math.sin(now * 0.029 + seed * 2.3);
      dot(x, y - q * 0.35, q * 0.95, 0.45);
      ctx.globalCompositeOperation = 'source-over';
      const tear = (w: number, h: number, c: string, a: number): void => {
        const sway = q * 0.08 * Math.sin(now * 0.011 + seed);
        ctx.globalAlpha = a * alpha;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(x + sway, y - h);
        ctx.bezierCurveTo(x + w * 0.4, y - h * 0.6, x + w, y - h * 0.4, x + w * 0.7, y - h * 0.08);
        ctx.quadraticCurveTo(x, y + h * 0.12, x - w * 0.7, y - h * 0.08);
        ctx.bezierCurveTo(x - w, y - h * 0.4, x - w * 0.3, y - h * 0.55, x + sway, y - h);
        ctx.fill();
      };
      tear(q * 0.36, q * k, `rgb(${f.rgb})`, 0.9);
      tear(q * 0.24, q * 0.7 * k, '#ffe9a0', 0.85);
      tear(q * 0.13, q * 0.4 * k, '#fffdf0', 0.95);
      break;
    }
    case 'orb':
      dot(x, y, q * (1 + 0.12 * Math.sin(now * 0.003 + seed)), 0.6);
      break;
    case 'bubbles':
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = Math.max(1, q * 0.03);
      for (let i = 0; i < 9; i++) {
        const t = frac(now * 0.00032 * (0.8 + frac(i * 0.37) * 0.5) + i * 0.137 + seed);
        const r = q * (0.03 + frac(i * 0.61) * 0.05) * (0.7 + t * 0.6);
        const bx = x + (frac(i * 0.43 + seed) - 0.5) * q * 0.9 + Math.sin(t * 9 + i) * q * 0.05;
        const by = y - t * q * 1.7;
        const a = Math.min(1, t * 6) * (1 - t);
        ctx.globalAlpha = a * alpha;
        ctx.fillStyle = `rgba(${f.rgb},0.3)`;
        ctx.strokeStyle = `rgba(${f.rgb},0.95)`;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, 7);
        ctx.fill();
        ctx.stroke();
      }
      break;
    case 'motes':
      for (let i = 0; i < 8; i++) {
        const t = frac(now * 0.00011 + i * 0.125 + seed * 0.31);
        const a = i * 2.4 + now * 0.0003 + seed;
        dot(x + Math.cos(a) * q * 0.75, y + Math.sin(a) * q * 0.35 - (t - 0.5) * q * 1.3, Math.max(2, q * 0.055), 0.95 * Math.sin(t * Math.PI));
      }
      break;
    case 'jet':
      for (let i = 0; i < 14; i++) {
        const t = frac(now * 0.0011 + i / 14 + seed);
        const dx = (frac(i * 0.618) - 0.5) * q * 0.9 * t;
        dot(x + dx, y - q * (1.9 * t - 1.9 * t * t) - q * 0.3 * (1 - t), q * (0.07 + t * 0.05), 0.75 * (1 - t));
      }
      break;
    case 'swirl':
      for (let i = 0; i < 16; i++) {
        const t = frac(now * 0.0002 + i / 16);
        const a = i * 1.1 + now * 0.0016 + t * 5;
        dot(x + Math.cos(a) * q * (1 - t) * 0.85, y + Math.sin(a) * q * (1 - t) * 1.05, q * 0.1 * (1 - t * 0.5), 0.8 * Math.sin(t * Math.PI));
      }
      break;
    case 'veil':
      // light falling behind the arch of the gate, in the south plane
      for (let i = 0; i < 6; i++) {
        const t = frac(now * 0.00018 + i / 6);
        const u = (i / 5 - 0.5) * 1.5;
        dot(x + u * q * 0.7, y + u * q * 0.35 - q * 3 * (1 - t), q * 0.5, 0.35 * Math.sin(t * Math.PI), q * 0.16);
      }
      break;
    case 'ray': {
      const h = q * 2.6;
      for (let i = 0; i < 4; i++) {
        const a = 0.16 + 0.1 * Math.sin(now * 0.0009 + i * 1.9 + seed);
        const w = q * (0.16 + i * 0.05);
        const cx = x + (i - 1.5) * q * 0.26;
        const g = ctx.createLinearGradient(0, y - h, 0, y);
        g.addColorStop(0, `rgba(${f.rgb},0)`);
        g.addColorStop(0.3, `rgba(${f.rgb},1)`);
        g.addColorStop(1, `rgba(${f.rgb},0.15)`);
        ctx.globalAlpha = a * alpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.5 + q * 0.3, y - h);
        ctx.lineTo(cx + w * 0.5 + q * 0.3, y - h);
        ctx.lineTo(cx + w, y);
        ctx.lineTo(cx - w, y);
        ctx.fill();
      }
      break;
    }
    case 'drip':
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 3; i++) {
        const t = frac(now * 0.0006 + i / 3 + seed);
        ctx.globalAlpha = (1 - t) * 0.8 * alpha;
        ctx.strokeStyle = `rgb(${f.rgb})`;
        ctx.lineWidth = Math.max(1, q * 0.05);
        ctx.beginPath();
        ctx.ellipse(x, y, q * t, (q * t) / 2, 0, 0, 7);
        ctx.stroke();
      }
      break;
    case 'steam':
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 6; i++) {
        const t = frac(now * 0.00022 + i / 6 + seed);
        dot(x + Math.sin(t * 6 + i) * q * 0.2, y - t * q * 1.5, q * (0.2 + t * 0.35), 0.4 * Math.min(1, t * 6) * (1 - t));
      }
      break;
  }
  ctx.globalAlpha = 1;
}
