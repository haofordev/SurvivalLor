/**
 * Ground of the layer regions (2026-12-23, shared/layers.ts), used by terrain.ts next to groundArt.ts:
 * - layerDetail: patterns of the layer terrains (planks, sea floor, cave rock, marble, corruption…) and the paving of each people
 *   (dwarven slabs, serpent scales, sea waves, sigils, gold inlay…);
 * - EDGES: how the ground breaks off into a chasm.
 * Small things standing on the ground come from art/floraProps.ts.
 */
import { rng } from '../util/color';
import { Cls, blade, css, darker, lighter, mixRgb } from './groundArt';
import { noise } from './noise';
import type { RGB } from './zonePalette';

type G = CanvasRenderingContext2D;

export const LAYER_PALS: ReadonlySet<string> = new Set(['canopy', 'ironroot', 'stonehalls', 'grotto', 'serpent', 'reef', 'atlantis', 'dragonsky', 'crypts', 'abyss', 'divine', 'fallen']);
/** Regions with the sea above them. */
export const SEA_PALS: ReadonlySet<string> = new Set(['reef', 'atlantis']);

// ---------------------------------------------------------------- chasm edges

export interface Edge {
  /** Rows of cliff under the rim (terrain.ts SPV rows = one view unit). */
  rows: number;
  /** Rock of the face: at the rim and deep down. */
  a: RGB;
  b: RGB;
  /** Thin line of colour at the rim, or null. */
  rim: RGB | null;
  /** 0 = straight cut (built edges), 1 = ragged hanging rock that ends in points. */
  ragged: number;
}
const EDGE: Edge = { rows: 34, a: [112, 100, 88], b: [30, 26, 34], rim: null, ragged: 0.4 };
const EDGES: Record<string, Edge> = {
  canopy: { rows: 13, a: [126, 88, 52], b: [44, 32, 26], rim: [206, 164, 104], ragged: 0.25 },
  dragonsky: { rows: 42, a: [190, 142, 108], b: [84, 60, 74], rim: null, ragged: 1 },
  crypts: { rows: 40, a: [92, 92, 116], b: [16, 18, 30], rim: null, ragged: 0.5 },
  abyss: { rows: 40, a: [104, 58, 52], b: [30, 8, 12], rim: [255, 122, 50], ragged: 0.6 },
  reef: { rows: 42, a: [150, 140, 132], b: [10, 46, 76], rim: null, ragged: 0.5 },
  atlantis: { rows: 38, a: [150, 176, 190], b: [10, 38, 84], rim: [226, 208, 140], ragged: 0.1 },
  divine: { rows: 30, a: [240, 226, 192], b: [176, 142, 120], rim: [255, 226, 130], ragged: 0.75 },
  fallen: { rows: 34, a: [126, 108, 142], b: [34, 20, 52], rim: [176, 90, 230], ragged: 1 },
};
export const EDGE_ROWS = 44;
export const edgeOf = (pal: string): Edge => EDGES[pal] ?? EDGE;

// ---------------------------------------------------------------- patterns

const PAT = 768;
const TILE = 64;
const SI = TILE * 8;

function canvas(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return [c, g];
}

/** Calls draw at every place where a thing of radius r shows on the wrapped view-space pattern. */
function wrapped(x: number, y: number, r: number, draw: (x: number, y: number) => void): void {
  for (const ox of x < r ? [0, PAT] : x > PAT - r ? [0, -PAT] : [0]) for (const oy of y < r ? [0, PAT] : y > PAT - r ? [0, -PAT] : [0]) draw(x + ox, y + oy);
}

/** undefined = groundArt paints this class as usual. */
export function layerDetail(cls: number, base: RGB, pal: string): { c: HTMLCanvasElement; iso: boolean } | undefined {
  const r = rng(cls * 613 + pal.length * 71 + pal.charCodeAt(0) * 7 + 3);
  if (cls === Cls.Platform) return pal === 'canopy' || pal === 'ironroot' || pal === 'reef' ? { c: planks(r, base), iso: true } : { c: slabs(r, base, 1, 0.5), iso: true };
  if (cls === Cls.Marble) return { c: marble(r, base, pal), iso: true };
  if (cls === Cls.Pavement && LAYER_PALS.has(pal)) return { c: paving(r, base, pal), iso: true };
  if (cls === Cls.Cave) return { c: cave(r, base, pal), iso: false };
  if (cls === Cls.Seabed || cls === Cls.Current) return { c: seabed(r, base, cls === Cls.Current), iso: false };
  if (cls === Cls.Moss) return { c: moss(r, base, pal), iso: false };
  if (cls === Cls.Corrupt) return { c: corrupt(r, base), iso: false };
  return undefined;
}

function speckle(g: G, r: () => number, base: RGB, n: number, a = 0.24): void {
  for (let i = 0; i < n; i++) {
    g.fillStyle = css(r() < 0.55 ? darker(base, 0.5) : lighter(base, 0.4), a);
    g.fillRect(r() * SI, r() * SI, 1.4 + r() * 1.6, 1.4 + r() * 1.6);
  }
}

function planks(r: () => number, base: RGB): HTMLCanvasElement {
  const [c, g] = canvas(SI, SI);
  const H = SI / 24;
  for (let y = 0; y < 24; y++) {
    const y0 = y * H;
    let x = -r() * 90;
    while (x < SI) {
      const w = 90 + r() * 110;
      const t = r();
      g.fillStyle = css(t < 0.5 ? darker(base, 0.06 + t * 0.44) : lighter(base, (t - 0.5) * 0.5));
      g.fillRect(x, y0, w, H);
      // grain and a knot
      g.lineWidth = 0.8;
      g.strokeStyle = css(darker(base, 0.55), 0.3);
      for (let k = 0; k < 5; k++) {
        const yy = y0 + 3 + r() * (H - 6);
        g.beginPath();
        g.moveTo(x + 4 + r() * 20, yy);
        g.lineTo(x + w - 4 - r() * 30, yy + (r() - 0.5) * 2);
        g.stroke();
      }
      if (r() < 0.25) {
        g.fillStyle = css(darker(base, 0.55), 0.6);
        g.beginPath();
        g.ellipse(x + w * (0.3 + r() * 0.4), y0 + H / 2, 4, 2.6, 0, 0, 7);
        g.fill();
      }
      g.fillStyle = css(darker(base, 0.75), 0.75);
      g.fillRect(x, y0, 2, H);
      g.fillStyle = 'rgba(30,20,16,0.7)';
      g.fillRect(x + 6, y0 + 4, 2.4, 2.4);
      g.fillRect(x + 6, y0 + H - 7, 2.4, 2.4);
      x += w;
    }
    g.fillStyle = css(darker(base, 0.75), 0.7);
    g.fillRect(0, y0, SI, 1.8);
    g.fillStyle = css(lighter(base, 0.5), 0.24);
    g.fillRect(0, y0 + 1.8, SI, 1.4);
  }
  return c;
}

/** Cut stone: rows of slabs `u` tiles wide, each with its own shade, bevel and grout. */
function slabs(r: () => number, base: RGB, u: number, worn: number): HTMLCanvasElement {
  const [c, g] = canvas(SI, SI);
  g.fillStyle = css(darker(base, 0.55));
  g.fillRect(0, 0, SI, SI);
  const s = TILE * u;
  const n = 8 / u;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = r();
      const off = y % 2 ? s / 2 : 0;
      for (const w of x === n - 1 && off ? [0, -SI] : [0]) {
        const px = x * s + off + w;
        const col = v < 0.5 ? darker(base, (0.5 - v) * 0.36) : lighter(base, (v - 0.5) * 0.3);
        g.fillStyle = css(col);
        g.beginPath();
        g.roundRect(px + 2, y * s + 2, s - 4, s - 4, 3 + worn * 7);
        g.fill();
        g.strokeStyle = css(lighter(base, 0.45), 0.34);
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(px + 5, y * s + s - 7);
        g.lineTo(px + 5, y * s + 5);
        g.lineTo(px + s - 7, y * s + 5);
        g.stroke();
      }
    }
  }
  speckle(g, r, base, 900);
  return c;
}

function crackLines(g: G, r: () => number, col: string, n: number, len = 6): void {
  g.strokeStyle = col;
  for (let i = 0; i < n; i++) {
    let x = 40 + r() * (SI - 150);
    let y = 40 + r() * (SI - 150);
    g.lineWidth = 1 + r();
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < len; k++) g.lineTo((x += (r() - 0.25) * 26), (y += (r() - 0.35) * 26));
    g.stroke();
  }
}

/** Big polished squares in two tones, soft veins, metal inlay for the rich peoples. */
function marble(r: () => number, base: RGB, pal: string): HTMLCanvasElement {
  const [c, g] = canvas(SI, SI);
  const inlay = pal === 'divine' ? 'rgba(226,178,70,0.85)' : pal === 'atlantis' ? 'rgba(214,186,96,0.75)' : pal === 'fallen' ? 'rgba(120,70,160,0.7)' : null;
  const s = TILE * 2;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const alt = (x + y) % 2;
      const x0 = x * s;
      const y0 = y * s;
      const tone = pal === 'atlantis' && alt ? mixRgb(base, [120, 176, 198], 0.45) : pal === 'divine' && alt ? mixRgb(base, [236, 214, 176], 0.5) : alt ? darker(base, 0.12) : base;
      g.fillStyle = css(r() < 0.5 ? darker(tone, r() * 0.05) : lighter(tone, r() * 0.1));
      g.fillRect(x0, y0, s, s);
      g.save();
      g.beginPath();
      g.rect(x0, y0, s, s);
      g.clip();
      for (let i = 0; i < 5; i++) {
        g.strokeStyle = css(r() < 0.6 ? darker(tone, 0.32) : lighter(tone, 0.5), 0.3);
        g.lineWidth = 0.8 + r() * 2;
        let px = x0 + r() * s;
        let py = y0;
        g.beginPath();
        g.moveTo(px, py);
        while (py < y0 + s) g.lineTo((px += (r() - 0.4) * 30), (py += 8 + r() * 18));
        g.stroke();
      }
      const gr = g.createLinearGradient(x0, y0, x0 + s, y0 + s);
      gr.addColorStop(0, 'rgba(255,255,255,0.16)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(40,40,80,0.08)');
      g.fillStyle = gr;
      g.fillRect(x0, y0, s, s);
      g.restore();
      g.strokeStyle = css(darker(base, 0.42), 0.6);
      g.lineWidth = 1.6;
      g.strokeRect(x0, y0, s, s);
      if (inlay && !alt) {
        g.strokeStyle = inlay;
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(x0 + s / 2, y0 + 16);
        g.lineTo(x0 + s - 16, y0 + s / 2);
        g.lineTo(x0 + s / 2, y0 + s - 16);
        g.lineTo(x0 + 16, y0 + s / 2);
        g.closePath();
        g.stroke();
        g.beginPath();
        g.arc(x0 + s / 2, y0 + s / 2, 9, 0, 7);
        g.stroke();
      }
    }
  }
  if (pal === 'fallen' || pal === 'crypts' || pal === 'grotto') crackLines(g, r, css(darker(base, 0.7), 0.7), pal === 'fallen' ? 26 : 10, 8);
  return c;
}

/** The streets of each people. */
function paving(r: () => number, base: RGB, pal: string): HTMLCanvasElement {
  if (pal === 'canopy') return planks(r, base);
  if (pal === 'serpent') {
    // overlapping scales in sandstone and jade
    const [c, g] = canvas(SI, SI);
    g.fillStyle = css(darker(base, 0.4));
    g.fillRect(0, 0, SI, SI);
    const w = 32;
    for (let y = -1; y < 33; y++) {
      for (let x = -1; x < 17; x++) {
        const px = x * w + (y % 2 ? w / 2 : 0);
        const py = y * 16;
        const ix = (x + 16) % 16;
        const iy = (y + 32) % 32;
        const v = noise((ix * 5.3 + iy * 2.7) * 13, (ix * 5.3 + iy * 2.7) * 29);
        const jade = noise(ix * 2.3 + 90, iy * 1.1 + 4) > 0.66;
        const col = jade ? mixRgb(base, [92, 150, 116], 0.62) : v < 0.5 ? darker(base, (0.5 - v) * 0.4) : lighter(base, (v - 0.5) * 0.35);
        const gr = g.createLinearGradient(px, py, px, py + 27);
        gr.addColorStop(0, css(darker(col, 0.2)));
        gr.addColorStop(1, css(lighter(col, 0.1)));
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(px, py);
        g.quadraticCurveTo(px + 1, py + 20, px + w / 2, py + 28);
        g.quadraticCurveTo(px + w - 1, py + 20, px + w, py);
        g.closePath();
        g.fill();
        g.strokeStyle = css(darker(base, 0.6), 0.55);
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
    speckle(g, r, base, 700, 0.18);
    return c;
  }
  if (pal === 'atlantis' || pal === 'reef') {
    // small mosaic with golden waves
    const [c, g] = canvas(SI, SI);
    g.fillStyle = css(darker(base, 0.3));
    g.fillRect(0, 0, SI, SI);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const wave = Math.sin((x / 32) * Math.PI * 4) * 2.2 + 32;
        const band = Math.abs(((y + wave) % 16) - 8);
        const col: RGB = band < 1.1 ? [232, 214, 156] : band < 2.2 ? mixRgb(base, [70, 140, 176], 0.7) : r() < 0.5 ? darker(base, r() * 0.14) : lighter(base, r() * 0.22);
        g.fillStyle = css(col);
        g.beginPath();
        g.roundRect(x * 16 + 1, y * 16 + 1, 14, 14, 4);
        g.fill();
      }
    }
    speckle(g, r, base, 500, 0.16);
    return c;
  }
  if (pal === 'abyss') {
    // black slabs with burning sigil lines
    const c = slabs(r, base, 2, 0);
    const g = c.getContext('2d')!;
    crackLines(g, r, css([18, 6, 10], 0.8), 14, 7);
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        const cx = x * 256 + 128;
        const cy = y * 256 + 128;
        for (const [w, col] of [[9, 'rgba(255,60,20,0.2)'], [4, 'rgba(255,110,40,0.6)'], [1.6, 'rgba(255,220,140,0.9)']] as [number, string][]) {
          g.strokeStyle = col;
          g.lineWidth = w;
          g.beginPath();
          g.arc(cx, cy, 86, 0, 7);
          if ((x + y) % 2) {
            for (let k = 0; k < 6; k++) {
              const a = (k * Math.PI * 4) / 5;
              if (k) g.lineTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86);
              else g.moveTo(cx + 86, cy);
            }
          } else {
            g.moveTo(cx - 60, cy);
            g.lineTo(cx, cy - 60);
            g.lineTo(cx + 60, cy);
            g.lineTo(cx, cy + 60);
            g.closePath();
            g.moveTo(cx, cy - 86);
            g.lineTo(cx, cy + 86);
          }
          g.stroke();
        }
      }
    }
    return c;
  }
  if (pal === 'stonehalls') {
    // broad squared slabs, a carved key border and bronze studs every four tiles
    const c = slabs(r, base, 2, 0);
    const g = c.getContext('2d')!;
    for (const o of [0, 256]) {
      for (const [w, col] of [[7, css(darker(base, 0.55), 0.75)], [2, css(lighter(base, 0.45), 0.35)]] as [number, string][]) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = k * 64;
          for (const [px, py] of [[a, o + 24], [a + 24, o + 24], [a + 24, o + 40], [a + 44, o + 40], [a + 44, o + 24], [a + 64, o + 24]]) g.lineTo(px, py);
        }
        g.stroke();
      }
      for (let k = 0; k < 4; k++) {
        g.fillStyle = '#7a5428';
        g.beginPath();
        g.arc(k * 128 + 64, o + 128, 8, 0, 7);
        g.fill();
        g.fillStyle = '#d8a45a';
        g.beginPath();
        g.arc(k * 128 + 62, o + 126, 5, 0, 7);
        g.fill();
      }
    }
    return c;
  }
  if (pal === 'divine' || pal === 'fallen') {
    const c = slabs(r, base, 2, 0);
    const g = c.getContext('2d')!;
    const gold = pal === 'divine';
    for (let k = 0; k < 2; k++) {
      for (const [w, col] of (gold ? [[12, 'rgba(214,160,60,0.75)'], [5, 'rgba(255,232,150,0.9)']] : [[12, 'rgba(70,44,96,0.8)'], [3, 'rgba(180,110,230,0.55)']]) as [number, string][]) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(0, k * 256 + 32);
        g.lineTo(SI, k * 256 + 32);
        g.moveTo(k * 256 + 32, 0);
        g.lineTo(k * 256 + 32, SI);
        g.stroke();
      }
    }
    if (!gold) crackLines(g, r, 'rgba(20,8,30,0.8)', 34, 9);
    return c;
  }
  if (pal === 'crypts') {
    const c = slabs(r, base, 1, 0.3);
    const g = c.getContext('2d')!;
    crackLines(g, r, css(darker(base, 0.7), 0.7), 22, 6);
    // some slabs are grave covers
    g.strokeStyle = css(darker(base, 0.6), 0.7);
    g.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(r() * 7) * 64;
      const y = Math.floor(r() * 4) * 128;
      g.beginPath();
      g.moveTo(x + 32, y + 12);
      g.lineTo(x + 32, y + 50);
      g.moveTo(x + 20, y + 24);
      g.lineTo(x + 44, y + 24);
      g.stroke();
    }
    return c;
  }
  // ironroot, grotto, dragonsky: irregular flagstones
  const c = slabs(r, base, 1, 1);
  crackLines(c.getContext('2d')!, r, css(darker(base, 0.6), 0.5), 16, 5);
  return c;
}

/** Worn rock: broad plates with lit upper-left rims, dark seams, grit; roots, embers or crystal dust by region. */
function cave(r: () => number, base: RGB, pal: string): HTMLCanvasElement {
  const [c, g] = canvas(PAT, PAT);
  for (let i = 0; i < 150; i++) {
    const x = r() * PAT;
    const y = r() * PAT;
    const q = 16 + r() * 40;
    const n = 6 + Math.floor(r() * 3);
    const pts: number[] = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.5;
      const w = q * (0.7 + r() * 0.45);
      pts.push(Math.cos(a) * w, Math.sin(a) * w * 0.5);
    }
    const up = r() < 0.5;
    wrapped(x, y, q * 1.3, (px, py) => {
      g.beginPath();
      for (let k = 0; k < n; k++) g.lineTo(px + pts[k * 2], py + pts[k * 2 + 1]);
      g.closePath();
      g.fillStyle = css(up ? lighter(base, 0.2) : darker(base, 0.3), 0.13);
      g.fill();
      g.strokeStyle = css(darker(base, 0.55), 0.2);
      g.lineWidth = 1.5;
      g.stroke();
      g.beginPath();
      for (let k = Math.floor(n / 2); k < n; k++) g.lineTo(px + pts[k * 2], py + pts[k * 2 + 1] + 1.6);
      g.strokeStyle = css(lighter(base, 0.35), 0.22);
      g.stroke();
    });
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = css(r() < 0.6 ? darker(base, 0.5) : lighter(base, 0.35), 0.35);
    g.fillRect(r() * PAT, r() * PAT, 1 + r() * 1.6, 1 + r());
  }
  if (pal === 'ironroot') {
    for (let i = 0; i < 34; i++) {
      const x = r() * PAT;
      const y = r() * PAT;
      const len = 40 + r() * 90;
      const d = (r() - 0.5) * 50;
      const w = 2 + r() * 4;
      wrapped(x, y, len + 30, (px, py) => {
        for (const [dy, col, k] of [[1.5, 'rgba(20,12,10,0.5)', 1.3], [0, css([126, 92, 58]), 1], [-w * 0.25, css([172, 132, 86], 0.7), 0.35]] as [number, string, number][]) {
          g.strokeStyle = col;
          g.lineWidth = w * k;
          g.beginPath();
          g.moveTo(px - len / 2, py + dy);
          g.quadraticCurveTo(px, py + dy + d * 0.5, px + len / 2, py + dy + d * 0.25);
          g.stroke();
        }
      });
    }
  } else if (pal === 'abyss') {
    for (let i = 0; i < 26; i++) {
      const p: number[] = [0, 0];
      for (let k = 0; k < 5; k++) p.push(p[k * 2] + 8 + r() * 14, p[k * 2 + 1] + (r() - 0.5) * 12);
      wrapped(r() * PAT, r() * PAT, 120, (px, py) => {
        for (const [w, col] of [[5, 'rgba(255,60,20,0.18)'], [1.6, 'rgba(255,140,50,0.75)']] as [number, string][]) {
          g.strokeStyle = col;
          g.lineWidth = w;
          g.beginPath();
          for (let k = 0; k < p.length; k += 2) g.lineTo(px + p[k], py + p[k + 1]);
          g.stroke();
        }
      });
    }
  } else if (pal === 'grotto') {
    for (let i = 0; i < 420; i++) {
      g.fillStyle = ['rgba(150,240,255,0.55)', 'rgba(220,170,255,0.5)', 'rgba(255,255,255,0.6)'][i % 3];
      g.fillRect(r() * PAT, r() * PAT, 1.6, 1.6);
    }
  }
  return c;
}

/** Wave-made ripples: long wavy crests following each other. */
function seabed(r: () => number, base: RGB, current: boolean): HTMLCanvasElement {
  const [c, g] = canvas(PAT, PAT);
  for (let row = 0; row < 48; row++) {
    const y = row * 16;
    const ph = r() * 6;
    for (const [dy, col, w] of [[3, css(darker(base, 0.4), 0.2), 3], [0, css(lighter(base, 0.5), 0.34), 1.8]] as [number, string, number][]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.setLineDash([60 + (row % 5) * 22, 14 + (row % 3) * 12]);
      g.lineDashOffset = row * 37;
      g.beginPath();
      for (let x = 0; x <= PAT; x += 16) g.lineTo(x, y + dy + Math.sin((x / PAT) * Math.PI * 8 + ph) * 3 + Math.sin((x / PAT) * Math.PI * 4 + row) * 4);
      g.stroke();
    }
  }
  g.setLineDash([]);
  if (!current) {
    for (let i = 0; i < 240; i++) {
      g.fillStyle = ['rgba(255,250,236,0.75)', 'rgba(236,170,150,0.7)', 'rgba(120,110,110,0.4)'][i % 3];
      g.beginPath();
      g.ellipse(r() * PAT, r() * PAT, 1.4 + r() * 1.8, 1 + r(), r() * 3, 0, 7);
      g.fill();
    }
  }
  return c;
}

/** Cushions of moss; a carpet of sea grass under water; thin dead grass in the crypts. */
function moss(r: () => number, base: RGB, pal: string): HTMLCanvasElement {
  const [c, g] = canvas(PAT, PAT);
  const sea = SEA_PALS.has(pal);
  const dead = pal === 'crypts';
  const pts: [number, number][] = [];
  const n = sea ? 2600 : dead ? 2000 : 3600;
  for (let i = 0; i < n; i++) pts.push([r() * PAT, r() * PAT]);
  pts.sort((a, b) => a[1] - b[1]);
  const cols: RGB[] = dead ? [darker(base, 0.35), lighter(base, 0.2), [150, 142, 104]] : [darker(base, 0.36), darker(base, 0.16), lighter(base, 0.14), lighter(mixRgb(base, [210, 230, 110], 0.25), 0.16)];
  for (const [x, y] of pts) {
    const clump = noise((x / PAT) * 64, (y / PAT) * 64);
    if (r() > clump * 1.5) continue;
    const col = cols[Math.floor(r() * cols.length)];
    if (sea || dead) {
      const h = (sea ? 9 : 6) + r() * 9 * clump;
      const lean = sea ? 3 + r() * 4 : (r() - 0.5) * 7;
      g.fillStyle = css(col, 0.55);
      wrapped(x, y, 18, (px, py) => {
        blade(g, px, py, h, lean, 2);
        blade(g, px + 3, py + 1, h * 0.8, lean * 0.6, 1.8);
      });
    } else {
      const q = 2 + r() * 4 * (0.4 + clump);
      wrapped(x, y, 10, (px, py) => {
        for (const [dx, dy, k, f] of [[1, 1.4, 1, css(darker(base, 0.5), 0.3)], [0, 0, 1, css(col, 0.62)], [-q * 0.3, -q * 0.24, 0.4, css(lighter(base, 0.34), 0.45)]] as [number, number, number, string][]) {
          g.fillStyle = f;
          g.beginPath();
          g.ellipse(px + dx, py + dy, q * k, q * k * 0.64, 0, 0, 7);
          g.fill();
        }
      });
    }
  }
  return c;
}

/** Sick flesh over stone: stains, forking veins with a light inside, blisters. */
function corrupt(r: () => number, base: RGB): HTMLCanvasElement {
  const [c, g] = canvas(PAT, PAT);
  for (let i = 0; i < 260; i++) {
    const q = 6 + r() * 30;
    g.fillStyle = css(r() < 0.6 ? [22, 8, 30] : [118, 60, 130], 0.14);
    wrapped(r() * PAT, r() * PAT, q, (px, py) => {
      g.beginPath();
      g.ellipse(px, py, q, q * 0.5, 0, 0, 7);
      g.fill();
    });
  }
  const vein = (x: number, y: number, a: number, len: number, w: number, d: number): void => {
    const p: number[] = [x, y];
    for (let k = 0; k < 6; k++) {
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a) * len;
      y += Math.sin(a) * len * 0.5;
      p.push(x, y);
      if (d && r() < 0.4) vein(x, y, a + (r() < 0.5 ? 0.9 : -0.9), len * 0.7, w * 0.6, d - 1);
    }
    for (const ox of [0, PAT, -PAT]) for (const oy of [0, PAT, -PAT]) {
      for (const [q, col] of [[w * 2.2, 'rgba(20,4,30,0.5)'], [w, 'rgba(150,40,170,0.75)'], [w * 0.35, 'rgba(244,160,255,0.85)']] as [number, string][]) {
        g.strokeStyle = col;
        g.lineWidth = q;
        g.beginPath();
        for (let k = 0; k < p.length; k += 2) g.lineTo(p[k] + ox, p[k + 1] + oy);
        g.stroke();
      }
    }
  };
  for (let i = 0; i < 16; i++) vein(r() * PAT, r() * PAT, r() * 6.3, 22, 4.4, 2);
  for (let i = 0; i < 90; i++) {
    const q = 3 + r() * 6;
    wrapped(r() * PAT, r() * PAT, q * 2, (px, py) => {
      for (const [dx, dy, kx, ky, f] of [[1.5, 1.5, 1.2, 0.7, 'rgba(16,4,24,0.6)'], [0, -q * 0.3, 1, 0.7, css(lighter(mixRgb(base, [150, 60, 150], 0.5), 0.05))], [-q * 0.3, -q * 0.55, 0.3, 0.18, 'rgba(255,200,255,0.55)']] as [number, number, number, number, string][]) {
        g.fillStyle = f;
        g.beginPath();
        g.ellipse(px + dx, py + dy, q * kx, q * ky, 0, 0, 7);
        g.fill();
      }
    });
  }
  return c;
}
