/**
 * Pre-rendered placeholder sprites (canvas shapes), drawn once and reused every frame.
 * Sprite drawing code works in tile units with (0,0) = top-left of the entity's tile.
 */
import { BUILDINGS } from '../../../shared/index';
import type { BuildingType, NodeKind } from '../../../shared/index';
import { rng } from '../util/color';

export const TILE = 32;
const SS = 3; // supersampling so sprites stay crisp with the close camera (zoom ≈ 3)

export interface Sprite {
  c: HTMLCanvasElement;
  /** Sprite rectangle relative to the tile's top-left, in tiles. */
  ox: number;
  oy: number;
  w: number;
  h: number;
}

type G = CanvasRenderingContext2D;

function makeSprite(ox: number, oy: number, w: number, h: number, draw: (g: G) => void): Sprite {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * TILE * SS);
  c.height = Math.ceil(h * TILE * SS);
  const g = c.getContext('2d')!;
  g.scale(TILE * SS, TILE * SS);
  g.translate(-ox, -oy);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  draw(g);
  return { c, ox, oy, w, h };
}

// ---------------------------------------------------------------- shape helpers (tile units)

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

function line(g: G, x0: number, y0: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

const hsl = (h: number, s: number, l: number) => `hsl(${h}, ${s}%, ${l}%)`;

function shadow(g: G, x: number, y: number, rx: number, ry: number, a = 0.28): void {
  g.fillStyle = `rgba(0,0,0,${a})`;
  ellipse(g, x, y, rx, ry);
  g.fill();
}

// ---------------------------------------------------------------- resource nodes

/** Zone look of trees and bushes (rework phase 5): ZONES[].palette of the tile. */
export type FloraStyle = 'start' | 'greenwood' | 'stone' | 'swamp' | 'snow' | 'sand' | 'coast' | 'ash' | 'shadow' | 'sky';
/** Canopy hue / saturation / lightness shift per style (start: none). */
const FLORA: Record<FloraStyle, { hue: number; sat: number; lit: number; snow?: boolean; dead?: boolean; glow?: string }> = {
  start: { hue: 0, sat: 0, lit: 0 },
  greenwood: { hue: 18, sat: 4, lit: -4 },
  stone: { hue: 30, sat: -14, lit: -2 },
  swamp: { hue: -30, sat: -8, lit: -3 },
  snow: { hue: 45, sat: -18, lit: -2, snow: true },
  sand: { hue: -50, sat: -6, lit: 8 },
  coast: { hue: 22, sat: -6, lit: 3 },
  ash: { hue: -90, sat: -30, lit: -6, dead: true },
  shadow: { hue: 160, sat: -6, lit: -8, glow: 'rgba(200,150,255,0.85)' },
  sky: { hue: 40, sat: -10, lit: 14, glow: 'rgba(255,250,200,0.9)' },
};

function treeSprite(seed: number, elder = false, style: FloraStyle = 'start'): Sprite {
  const r = rng(seed);
  const fl = FLORA[style];
  const hue = (elder ? 128 + r() * 16 : 100 + r() * 30) + fl.hue;
  const sat = Math.max(4, (elder ? 40 + r() * 12 : 36 + r() * 16) + fl.sat);
  const lit = (elder ? 18 + r() * 5 : 23 + r() * 8) + fl.lit;
  const rad = elder ? 0.78 + r() * 0.08 : 0.56 + r() * 0.12;
  const box = elder ? [-0.5, -1.35, 2.0, 2.4] : [-0.35, -0.8, 1.7, 1.85];
  return makeSprite(box[0], box[1], box[2], box[3], (g) => {
    shadow(g, 0.5, 0.88, elder ? 0.66 : 0.5, elder ? 0.21 : 0.17);
    // trunk (elder: thick, with roots and moss)
    g.fillStyle = elder ? '#4a3220' : '#5d3f24';
    if (elder) {
      g.beginPath();
      g.moveTo(0.28, 0.92);
      g.quadraticCurveTo(0.38, 0.6, 0.38, 0.1);
      g.lineTo(0.62, 0.1);
      g.quadraticCurveTo(0.62, 0.6, 0.74, 0.92);
      g.closePath();
      g.fill();
      g.fillStyle = '#3a2616';
      g.fillRect(0.53, 0.12, 0.08, 0.78);
      g.fillStyle = 'rgba(110,160,70,0.7)';
      ellipse(g, 0.42, 0.62, 0.05, 0.09);
      g.fill();
      ellipse(g, 0.6, 0.45, 0.04, 0.07);
      g.fill();
    } else {
      rrect(g, 0.4, 0.28, 0.2, 0.64, 0.04);
      g.fill();
      g.fillStyle = '#47301b';
      g.fillRect(0.52, 0.3, 0.07, 0.6);
    }
    // canopy
    const cx = 0.5;
    const cy = elder ? -0.25 : 0.1;
    if (fl.dead) {
      // ash zone: a charred, leafless crown of branches with a few embers
      g.strokeStyle = '#2a201c';
      g.lineCap = 'round';
      const branch = (x0: number, y0: number, a: number, len: number, w: number, depth: number): void => {
        const x1 = x0 + Math.cos(a) * len;
        const y1 = y0 + Math.sin(a) * len;
        g.lineWidth = w;
        line(g, x0, y0, x1, y1);
        if (depth > 0) {
          branch(x1, y1, a - 0.5 - r() * 0.3, len * 0.66, w * 0.65, depth - 1);
          branch(x1, y1, a + 0.45 + r() * 0.3, len * 0.62, w * 0.65, depth - 1);
        }
      };
      branch(0.5, 0.32, -Math.PI / 2, elder ? 0.5 : 0.32, elder ? 0.1 : 0.07, 3);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = 'rgba(255,120,50,0.8)';
        circle(g, cx + (r() - 0.5) * rad * 1.4, cy + (r() - 0.6) * rad, 0.02);
        g.fill();
      }
      return;
    }
    g.fillStyle = hsl(hue, sat, lit - 8);
    circle(g, cx, cy + 0.06, rad);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 0.03;
    g.stroke();
    g.fillStyle = hsl(hue, sat, lit);
    circle(g, cx - 0.03, cy - 0.01, rad * 0.88);
    g.fill();
    const blobs = 5 + Math.floor(r() * 3);
    for (let i = 0; i < blobs; i++) {
      const a = r() * Math.PI * 2;
      const d = rad * (0.3 + r() * 0.3);
      g.fillStyle = hsl(hue + r() * 8 - 4, sat, lit + 3 + r() * 5);
      circle(g, cx + Math.cos(a) * d, cy - 0.04 + Math.sin(a) * d * 0.85, rad * (0.28 + r() * 0.14));
      g.fill();
    }
    g.fillStyle = hsl(hue + 6, sat + 4, lit + 14);
    circle(g, cx - rad * 0.35, cy - rad * 0.42, rad * 0.22);
    g.fill();
    if (fl.snow) {
      // snow caps on the upper blobs
      g.fillStyle = '#f4f9ff';
      ellipse(g, cx - 0.02, cy - rad * 0.55, rad * 0.62, rad * 0.3);
      g.fill();
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) {
        ellipse(g, cx + (r() - 0.5) * rad * 1.2, cy - rad * (0.1 + r() * 0.3), rad * 0.22, rad * 0.1);
        g.fill();
      }
    }
    if (fl.glow) {
      for (let i = 0; i < 4; i++) {
        g.fillStyle = fl.glow;
        circle(g, cx + (r() - 0.5) * rad * 1.3, cy + (r() - 0.5) * rad, 0.022);
        g.fill();
      }
    }
    if (elder) {
      // glowing heartwood motes in the canopy
      for (let i = 0; i < 5; i++) {
        g.fillStyle = 'rgba(230,255,160,0.85)';
        circle(g, cx + (r() - 0.5) * rad * 1.3, cy + (r() - 0.5) * rad, 0.025);
        g.fill();
      }
    }
  });
}

type Ore = 'iron' | 'copper' | 'silver' | 'obsidian';
const ORE_COLORS: Record<Ore, [string, string]> = {
  iron: ['#a0502a', '#6a3018'],
  copper: ['#d07a34', '#4aa088'],
  silver: ['#e8eef8', '#9aa8c0'],
  obsidian: ['#b070ff', '#4a2a6a'],
};

function rockSprite(seed: number, ore?: Ore): Sprite {
  const r = rng(seed);
  const base = ore === 'obsidian' ? 46 + Math.floor(r() * 10) : 125 + Math.floor(r() * 25);
  return makeSprite(-0.1, -0.1, 1.2, 1.2, (g) => {
    shadow(g, 0.5, 0.83, 0.44, 0.13);
    const pts: [number, number][] = [];
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.3;
      const rr = 0.34 + r() * 0.1;
      pts.push([0.5 + Math.cos(a) * rr, 0.56 + Math.sin(a) * rr * 0.78]);
    }
    const poly = (scale: number, ox: number, oy: number) => {
      g.beginPath();
      pts.forEach(([x, y], i) => {
        const px = 0.5 + (x - 0.5) * scale + ox;
        const py = 0.56 + (y - 0.56) * scale + oy;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      });
      g.closePath();
    };
    g.fillStyle = `rgb(${base - 30},${base - 30},${base - 24})`;
    poly(1, 0, 0);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 0.035;
    g.stroke();
    g.fillStyle = `rgb(${base},${base},${base + 5})`;
    poly(0.78, -0.03, -0.06);
    g.fill();
    g.fillStyle = `rgb(${base + 28},${base + 28},${base + 32})`;
    poly(0.38, -0.08, -0.13);
    g.fill();
    g.strokeStyle = `rgba(60,60,66,0.6)`;
    g.lineWidth = 0.025;
    line(g, 0.42 + r() * 0.1, 0.5, 0.55, 0.66);
    if (ore) {
      // ore veins: rusty streaks (iron) or orange with green patina (copper)
      const [main, alt] = ORE_COLORS[ore];
      g.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const x0 = 0.28 + r() * 0.44;
        const y0 = 0.36 + r() * 0.3;
        g.strokeStyle = i % 2 ? alt : main;
        g.lineWidth = 0.035 + r() * 0.02;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + 0.06, y0 + 0.02, x0 + 0.1 - r() * 0.05, y0 + 0.08);
        g.stroke();
      }
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 3 === 2 ? alt : main;
        circle(g, 0.3 + r() * 0.4, 0.35 + r() * 0.32, 0.025 + r() * 0.02);
        g.fill();
      }
      g.fillStyle = 'rgba(255,240,200,0.7)';
      circle(g, 0.4 + r() * 0.2, 0.42, 0.015);
      g.fill();
    }
  });
}

function bushSprite(seed: number, style: FloraStyle = 'start'): Sprite {
  const r = rng(seed);
  const fl = FLORA[style];
  const leaf = (h: number, sat: number, l: number): string => hsl(h + fl.hue, Math.max(4, sat + fl.sat), Math.max(6, l + fl.lit));
  return makeSprite(-0.1, -0.1, 1.2, 1.2, (g) => {
    shadow(g, 0.5, 0.8, 0.4, 0.12);
    const blobs: [number, number, number][] = [
      [0.33, 0.56, 0.23],
      [0.66, 0.55, 0.24],
      [0.5, 0.38, 0.24],
      [0.5, 0.62, 0.22],
    ];
    g.fillStyle = fl.dead ? '#3a2c26' : leaf(112, 49, 29);
    for (const [x, y, rr] of blobs) {
      circle(g, x, y, rr + 0.03);
      g.fill();
    }
    g.fillStyle = fl.dead ? '#54443a' : leaf(102, 45, 41);
    for (const [x, y, rr] of blobs) {
      circle(g, x, y, rr);
      g.fill();
    }
    g.fillStyle = fl.snow ? '#f4f9ff' : fl.dead ? '#6a564a' : leaf(102, 42, 52);
    circle(g, 0.42, 0.34, 0.09);
    g.fill();
    circle(g, 0.62, 0.47, 0.07);
    g.fill();
    for (let i = 0; i < 6; i++) {
      const x = 0.25 + r() * 0.5;
      const y = 0.32 + r() * 0.4;
      g.fillStyle = '#3b3f9e';
      circle(g, x, y, 0.055);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)';
      circle(g, x - 0.015, y - 0.018, 0.016);
      g.fill();
    }
  });
}

// ---------------------------------------------------------------- zone nodes (rework phase 5, zones.ts ZONES[].node)

/** A cluster of crystal shards (frost: ice blue; star: pale gold), with a faint glow at the foot. */
function crystalSprite(seed: number, light: string, mid: string, dark: string, glow: string): Sprite {
  const r = rng(seed);
  return makeSprite(-0.15, -0.55, 1.3, 1.5, (g) => {
    const gr = g.createRadialGradient(0.5, 0.78, 0.02, 0.5, 0.78, 0.5);
    gr.addColorStop(0, glow);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    ellipse(g, 0.5, 0.78, 0.5, 0.2);
    g.fill();
    shadow(g, 0.5, 0.82, 0.36, 0.1);
    const shards: [number, number, number, number][] = [];
    for (let i = 0; i < 5; i++) shards.push([0.2 + r() * 0.6, 0.35 + r() * 0.55, 0.06 + r() * 0.06, (r() - 0.5) * 0.5]);
    shards.sort((a, b) => b[1] - a[1]);
    shards.unshift([0.5, 0.95, 0.1, 0]);
    for (const [x, hgt, wd, lean] of shards) {
      const top = 0.82 - hgt;
      const tx = x + lean * 0.3;
      g.fillStyle = mid;
      g.beginPath();
      g.moveTo(x - wd, 0.82);
      g.lineTo(x - wd * 0.9, top + 0.12);
      g.lineTo(tx, top);
      g.lineTo(x + wd * 0.9, top + 0.12);
      g.lineTo(x + wd, 0.82);
      g.closePath();
      g.fill();
      g.fillStyle = light;
      g.beginPath();
      g.moveTo(x - wd, 0.82);
      g.lineTo(x - wd * 0.9, top + 0.12);
      g.lineTo(tx, top);
      g.lineTo(x, 0.82);
      g.closePath();
      g.fill();
      g.strokeStyle = dark;
      g.lineWidth = 0.02;
      g.beginPath();
      g.moveTo(x - wd, 0.82);
      g.lineTo(x - wd * 0.9, top + 0.12);
      g.lineTo(tx, top);
      g.lineTo(x + wd * 0.9, top + 0.12);
      g.lineTo(x + wd, 0.82);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 3; i++) {
      circle(g, 0.3 + r() * 0.4, 0.2 + r() * 0.4, 0.018);
      g.fill();
    }
  });
}

/** Sun cactus: a tall ribbed saguaro with an arm and a glowing orange flower. */
function cactusSprite(seed: number): Sprite {
  const r = rng(seed);
  const arm = r() > 0.5 ? 1 : -1;
  return makeSprite(-0.1, -0.75, 1.2, 1.7, (g) => {
    shadow(g, 0.5, 0.86, 0.3, 0.09);
    const body = (x: number, y0: number, y1: number, w: number) => {
      g.fillStyle = '#4c8a3a';
      rrect(g, x - w / 2, y0, w, y1 - y0, w / 2);
      g.fill();
      g.fillStyle = '#6aa84c';
      rrect(g, x - w / 2 + w * 0.12, y0 + 0.03, w * 0.32, y1 - y0 - 0.06, w / 4);
      g.fill();
      g.strokeStyle = 'rgba(30,60,24,0.55)';
      g.lineWidth = 0.018;
      g.beginPath();
      g.moveTo(x + w * 0.18, y0 + 0.06);
      g.lineTo(x + w * 0.18, y1 - 0.04);
      g.stroke();
    };
    body(0.5, -0.55, 0.86, 0.26);
    g.strokeStyle = '#4c8a3a';
    g.lineWidth = 0.14;
    g.beginPath();
    g.moveTo(0.5, 0.25);
    g.lineTo(0.5 + arm * 0.24, 0.25);
    g.lineTo(0.5 + arm * 0.24, -0.1);
    g.stroke();
    g.fillStyle = '#ffd24a';
    circle(g, 0.5, -0.56, 0.08);
    g.fill();
    g.fillStyle = '#ff7a2a';
    circle(g, 0.5, -0.56, 0.04);
    g.fill();
    g.fillStyle = 'rgba(255,240,200,0.85)';
    for (let i = 0; i < 8; i++) g.fillRect(0.38 + r() * 0.24, -0.4 + r() * 1.1, 0.02, 0.02);
  });
}

/** Coral: pink-red branching coral on a pale rock. */
function coralSprite(seed: number): Sprite {
  const r = rng(seed);
  return makeSprite(-0.1, -0.35, 1.2, 1.3, (g) => {
    shadow(g, 0.5, 0.84, 0.38, 0.1);
    g.fillStyle = '#c8c0b0';
    ellipse(g, 0.5, 0.78, 0.34, 0.12);
    g.fill();
    const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
      const x2 = x + Math.cos(a) * len;
      const y2 = y + Math.sin(a) * len;
      g.strokeStyle = depth % 2 ? '#ff6a7a' : '#e84a64';
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x2, y2);
      g.stroke();
      if (depth > 0) {
        branch(x2, y2, a - 0.45 - r() * 0.2, len * 0.72, w * 0.75, depth - 1);
        branch(x2, y2, a + 0.45 + r() * 0.2, len * 0.72, w * 0.75, depth - 1);
      }
    };
    branch(0.5, 0.76, -Math.PI / 2, 0.28, 0.08, 3);
    g.fillStyle = '#ffe0f0';
    for (let i = 0; i < 2; i++) {
      circle(g, 0.4 + r() * 0.2, 0.72, 0.035);
      g.fill();
    }
  });
}

/** Bog lotus: lily pads with a pink lotus on top. */
function lotusSprite(seed: number): Sprite {
  const r = rng(seed);
  return makeSprite(-0.1, -0.1, 1.2, 1.1, (g) => {
    for (const [x, y, rr] of [[0.3, 0.7, 0.2], [0.68, 0.66, 0.18], [0.5, 0.8, 0.16]] as const) {
      g.fillStyle = '#3e6a2e';
      ellipse(g, x, y, rr, rr * 0.5);
      g.fill();
      g.fillStyle = '#5a8a3c';
      ellipse(g, x - 0.02, y - 0.015, rr * 0.82, rr * 0.38);
      g.fill();
      g.strokeStyle = 'rgba(20,40,14,0.6)';
      g.lineWidth = 0.015;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rr * 0.8, y - rr * 0.1);
      g.stroke();
    }
    const cx = 0.5;
    const cy = 0.55;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * 0.42;
      g.fillStyle = i % 2 ? '#f4a8d0' : '#e878b0';
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * 0.09, cy + Math.sin(a) * 0.07, 0.05, 0.12, a + Math.PI / 2, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#ffe070';
    circle(g, cx, cy + 0.01, 0.04 + r() * 0.01);
    g.fill();
  });
}

/** Shadow bloom: a black-violet flower with a glowing purple heart. */
function bloomSprite(seed: number): Sprite {
  const r = rng(seed);
  return makeSprite(-0.1, -0.4, 1.2, 1.4, (g) => {
    const gr = g.createRadialGradient(0.5, 0.2, 0.02, 0.5, 0.2, 0.45);
    gr.addColorStop(0, 'rgba(190,120,255,0.55)');
    gr.addColorStop(1, 'rgba(120,60,200,0)');
    g.fillStyle = gr;
    circle(g, 0.5, 0.2, 0.45);
    g.fill();
    shadow(g, 0.5, 0.86, 0.24, 0.07);
    g.strokeStyle = '#2a3a26';
    g.lineWidth = 0.035;
    g.beginPath();
    g.moveTo(0.5, 0.86);
    g.quadraticCurveTo(0.44 + r() * 0.1, 0.55, 0.5, 0.24);
    g.stroke();
    g.fillStyle = '#2e3e2a';
    g.beginPath();
    g.ellipse(0.4, 0.62, 0.1, 0.04, -0.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(0.6, 0.52, 0.1, 0.04, 0.5, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r() * 0.2;
      g.fillStyle = i % 2 ? '#3a1e5a' : '#2a1244';
      g.beginPath();
      g.ellipse(0.5 + Math.cos(a) * 0.1, 0.2 + Math.sin(a) * 0.08, 0.1, 0.05, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#d0a0ff';
    circle(g, 0.5, 0.2, 0.05);
    g.fill();
    g.fillStyle = '#ffffff';
    circle(g, 0.49, 0.19, 0.02);
    g.fill();
  });
}

/** Vector node sprites (the survival kinds herb / mushroom / clay / sand are pixel props, art/props.ts). */
const VARIANTS: Partial<Record<NodeKind, number>> = {
  tree: 5, rock: 3, bush: 2, iron_vein: 2, copper_vein: 2,
  elder_tree: 3, silver_vein: 2, obsidian_vein: 2, frost_crystal: 3, star_crystal: 3, sun_cactus: 2, coral: 3, bog_lotus: 2, shadow_bloom: 2,
};
const NODE_DRAW: Partial<Record<NodeKind, (seed: number, style: FloraStyle) => Sprite>> = {
  tree: (s, st) => treeSprite(s, false, st),
  bush: (s, st) => bushSprite(s, st),
  rock: (s) => rockSprite(s),
  iron_vein: (s) => rockSprite(s + 17, 'iron'),
  copper_vein: (s) => rockSprite(s + 31, 'copper'),
  elder_tree: (s, st) => treeSprite(s + 5, true, st),
  silver_vein: (s) => rockSprite(s + 43, 'silver'),
  obsidian_vein: (s) => rockSprite(s + 59, 'obsidian'),
  frost_crystal: (s) => crystalSprite(s, '#eaf8ff', '#9fd4f0', '#3a6a90', 'rgba(150,220,255,0.5)'),
  star_crystal: (s) => crystalSprite(s + 3, '#fffbe0', '#f4d870', '#8a6a20', 'rgba(255,240,150,0.55)'),
  sun_cactus: (s) => cactusSprite(s),
  coral: (s) => coralSprite(s),
  bog_lotus: (s) => lotusSprite(s),
  shadow_bloom: (s) => bloomSprite(s),
};
const nodeCache = new Map<string, Sprite>();

/** style: the zone look of trees and bushes (FloraStyle); other kinds ignore it. */
export function nodeSprite(kind: NodeKind, hash: number, style: FloraStyle = 'start'): Sprite {
  const v = Math.floor(hash * (VARIANTS[kind] ?? 2));
  const flora = kind === 'tree' || kind === 'bush' || kind === 'elder_tree';
  const key = flora ? `${kind}${v}${style}` : `${kind}${v}`;
  let s = nodeCache.get(key);
  if (!s) {
    const seed = 1000 + v * 7919;
    s = (NODE_DRAW[kind] ?? bushSprite)(seed, style);
    nodeCache.set(key, s);
  }
  return s;
}

// ---------------------------------------------------------------- buildings

function blockSprite(top: string, front: string, edge: string, detail: (g: G) => void): Sprite {
  return makeSprite(0, -0.4, 1, 1.4, (g) => {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0.04, 0.96, 0.96, 0.08);
    g.fillStyle = top;
    g.fillRect(0, -0.4, 1, 0.8);
    g.fillStyle = front;
    g.fillRect(0, 0.4, 1, 0.6);
    detail(g);
    g.strokeStyle = edge;
    g.lineWidth = 0.04;
    line(g, 0, 0.4, 1, 0.4);
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 0.035;
    g.strokeRect(0.0175, -0.3825, 0.965, 1.365);
  });
}

// ---- core (Lõi nhà): a tent, drawn larger than its 1×1 footprint

function roof(g: G, x0: number, x1: number, yBase: number, yTop: number, color: string, shade: string): void {
  const mid = (x0 + x1) / 2;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x0, yBase);
  g.lineTo(mid, yTop);
  g.lineTo(x1, yBase);
  g.closePath();
  g.fill();
  g.fillStyle = shade;
  g.beginPath();
  g.moveTo(mid, yTop);
  g.lineTo(x1, yBase);
  g.lineTo(mid, yBase);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.lineWidth = 0.03;
  g.beginPath();
  g.moveTo(x0, yBase);
  g.lineTo(mid, yTop);
  g.lineTo(x1, yBase);
  g.closePath();
  g.stroke();
}

function coreSprite(): Sprite {
  return makeSprite(-0.2, -0.5, 1.4, 1.55, (g) => {
    shadow(g, 0.5, 0.95, 0.62, 0.13);
    g.fillStyle = '#c8a060';
    g.beginPath();
    g.moveTo(0.5, -0.38);
    g.lineTo(-0.08, 0.95);
    g.lineTo(1.08, 0.95);
    g.closePath();
    g.fill();
    g.fillStyle = '#a8803f';
    g.beginPath();
    g.moveTo(0.5, -0.38);
    g.lineTo(1.08, 0.95);
    g.lineTo(0.5, 0.95);
    g.closePath();
    g.fill();
    g.fillStyle = '#3a2a18';
    g.beginPath();
    g.moveTo(0.5, 0.3);
    g.lineTo(0.3, 0.95);
    g.lineTo(0.7, 0.95);
    g.closePath();
    g.fill();
    g.strokeStyle = '#5d3f24';
    g.lineWidth = 0.05;
    line(g, 0.5, -0.38, 0.38, -0.5);
    line(g, 0.5, -0.38, 0.62, -0.5);
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 0.03;
    g.beginPath();
    g.moveTo(0.5, -0.38);
    g.lineTo(-0.08, 0.95);
    g.lineTo(1.08, 0.95);
    g.closePath();
    g.stroke();
  });
}

/** Vector building sprites; survival structures are pixel props (art/props.ts), others missing here get genericSprite. */
const BUILDING_DRAW: Partial<Record<Exclude<BuildingType, 'core'>, () => Sprite>> = {
  chest: () =>
    makeSprite(0, -0.2, 1, 1.2, (g) => {
      shadow(g, 0.5, 0.88, 0.42, 0.1);
      g.fillStyle = '#8a5a2b';
      rrect(g, 0.1, 0.22, 0.8, 0.62, 0.04);
      g.fill();
      g.fillStyle = '#a06a35';
      rrect(g, 0.08, 0.0, 0.84, 0.3, 0.08);
      g.fill();
      g.strokeStyle = 'rgba(50,30,12,0.6)';
      g.lineWidth = 0.02;
      line(g, 0.1, 0.5, 0.9, 0.5);
      line(g, 0.1, 0.68, 0.9, 0.68);
      g.fillStyle = '#c8a040';
      g.fillRect(0.24, 0.0, 0.07, 0.84);
      g.fillRect(0.69, 0.0, 0.07, 0.84);
      g.fillRect(0.43, 0.24, 0.14, 0.16);
      g.fillStyle = '#3a2a18';
      g.fillRect(0.485, 0.3, 0.03, 0.06);
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = 0.03;
      rrect(g, 0.08, 0.0, 0.84, 0.84, 0.06);
      g.stroke();
    }),
  tower: () =>
    makeSprite(-0.1, -1.65, 1.2, 2.65, (g) => {
      shadow(g, 0.5, 0.95, 0.5, 0.12);
      g.fillStyle = '#6e5e4a';
      g.fillRect(0.08, 0.2, 0.84, 0.78);
      g.strokeStyle = 'rgba(40,30,20,0.5)';
      g.lineWidth = 0.02;
      for (let row = 0; row < 4; row++) {
        const y = 0.2 + row * 0.195;
        line(g, 0.08, y, 0.92, y);
        const off = row % 2 ? 0.14 : 0;
        for (let x = 0.08 + off; x < 0.92; x += 0.28) line(g, x, y, x, y + 0.195);
      }
      g.fillStyle = '#8a7860';
      g.fillRect(0.18, -0.95, 0.64, 1.16);
      g.strokeStyle = 'rgba(40,30,20,0.4)';
      for (let y = -0.75; y < 0.2; y += 0.2) line(g, 0.18, y, 0.82, y);
      g.fillStyle = '#1e1610';
      g.fillRect(0.46, -0.6, 0.08, 0.25);
      g.fillRect(0.46, -0.1, 0.08, 0.2);
      g.fillStyle = '#6b4a2b';
      g.fillRect(0.0, -1.05, 1.0, 0.13);
      g.fillStyle = '#5a3a20';
      for (const x of [0.06, 0.88]) g.fillRect(x, -1.3, 0.06, 0.27);
      roof(g, -0.08, 1.08, -1.25, -1.62, '#7a3a2a', '#5e2c20');
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = 0.03;
      g.strokeRect(0.08, 0.2, 0.84, 0.78);
      g.strokeRect(0.18, -0.95, 0.64, 1.15);
    }),
  floor_wood: () =>
    makeSprite(0, 0, 1, 1, (g) => {
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i % 2 ? '#94734a' : '#a3825a';
        g.fillRect(0, i * 0.25, 1, 0.25);
      }
      g.strokeStyle = '#6e5233';
      g.lineWidth = 0.025;
      for (let i = 1; i < 4; i++) line(g, 0, i * 0.25, 1, i * 0.25);
      for (let i = 0; i < 4; i++) {
        const sx = i % 2 ? 0.35 : 0.7;
        line(g, sx, i * 0.25, sx, i * 0.25 + 0.25);
      }
      g.strokeStyle = 'rgba(0,0,0,0.3)';
      g.lineWidth = 0.03;
      g.strokeRect(0.015, 0.015, 0.97, 0.97);
    }),
  wall_wood: () =>
    blockSprite('#8f6337', '#6a4526', '#b0814d', (g) => {
      g.strokeStyle = 'rgba(40,24,10,0.55)';
      g.lineWidth = 0.025;
      for (const x of [0.25, 0.5, 0.75]) line(g, x, 0.42, x, 1);
      g.strokeStyle = 'rgba(60,36,16,0.45)';
      for (const y of [-0.2, 0.0, 0.2]) line(g, 0.08, y, 0.92, y);
      g.fillStyle = 'rgba(255,220,160,0.12)';
      g.fillRect(0, -0.4, 1, 0.08);
    }),
  wall_stone: () =>
    blockSprite('#85858f', '#5c5c66', '#a3a3ad', (g) => {
      g.strokeStyle = 'rgba(30,30,36,0.55)';
      g.lineWidth = 0.025;
      for (let row = 0; row < 3; row++) {
        const y = 0.4 + row * 0.2;
        line(g, 0, y, 1, y);
        const off = row % 2 ? 0.25 : 0;
        for (let x = off; x < 1; x += 0.5) if (x > 0) line(g, x, y, x, y + 0.2);
      }
      g.strokeStyle = 'rgba(50,50,58,0.4)';
      line(g, 0, 0, 1, 0);
      line(g, 0.5, -0.4, 0.5, 0);
      line(g, 0.3, 0, 0.3, 0.4);
      line(g, 0.75, 0, 0.75, 0.4);
    }),
  door_wood: () =>
    makeSprite(0, -0.4, 1, 1.4, (g) => {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0.04, 0.96, 0.96, 0.08);
      g.fillStyle = '#a0703c';
      g.fillRect(0.12, -0.25, 0.76, 1.25);
      g.strokeStyle = 'rgba(70,42,18,0.6)';
      g.lineWidth = 0.025;
      for (const x of [0.31, 0.5, 0.69]) line(g, x, -0.25, x, 1);
      g.fillStyle = '#7a5230';
      g.fillRect(0.12, -0.02, 0.76, 0.08);
      g.fillRect(0.12, 0.66, 0.76, 0.08);
      g.fillStyle = '#5a3a20';
      g.fillRect(0, -0.4, 0.12, 1.4);
      g.fillRect(0.88, -0.4, 0.12, 1.4);
      g.fillRect(0, -0.4, 1, 0.15);
      g.fillStyle = '#e8c860';
      circle(g, 0.76, 0.42, 0.05);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = 0.035;
      g.strokeRect(0.0175, -0.3825, 0.965, 1.365);
    }),
  campfire: () =>
    makeSprite(0, 0, 1, 1, (g) => {
      g.fillStyle = 'rgba(30,22,18,0.85)';
      ellipse(g, 0.5, 0.62, 0.3, 0.24);
      g.fill();
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const x = 0.5 + Math.cos(a) * 0.34;
        const y = 0.62 + Math.sin(a) * 0.27;
        g.fillStyle = '#7a7a80';
        circle(g, x, y, 0.08);
        g.fill();
        g.fillStyle = '#a0a0a8';
        circle(g, x - 0.02, y - 0.025, 0.035);
        g.fill();
      }
      g.lineWidth = 0.1;
      g.strokeStyle = '#6b4a2b';
      line(g, 0.3, 0.74, 0.7, 0.52);
      line(g, 0.3, 0.52, 0.7, 0.74);
      g.strokeStyle = '#3a2614';
      g.lineWidth = 0.03;
      line(g, 0.3, 0.74, 0.7, 0.52);
    }),
  torch: () =>
    makeSprite(0, -0.6, 1, 1.6, (g) => {
      shadow(g, 0.5, 0.88, 0.16, 0.06, 0.35);
      g.fillStyle = '#6b4a2b';
      g.fillRect(0.46, -0.08, 0.08, 0.96);
      g.fillStyle = '#4a311b';
      g.fillRect(0.5, -0.08, 0.04, 0.96);
      g.fillStyle = '#8a7050';
      g.fillRect(0.42, -0.16, 0.16, 0.16);
      g.strokeStyle = '#5a4630';
      g.lineWidth = 0.02;
      line(g, 0.42, -0.1, 0.58, -0.1);
      line(g, 0.42, -0.04, 0.58, -0.04);
    }),
  bed: () =>
    makeSprite(0, 0, 1, 1, (g) => {
      shadow(g, 0.5, 0.92, 0.44, 0.08);
      g.fillStyle = '#6b4a2b';
      rrect(g, 0.08, 0.03, 0.84, 0.92, 0.06);
      g.fill();
      g.fillStyle = '#f0ece0';
      rrect(g, 0.16, 0.08, 0.68, 0.22, 0.06);
      g.fill();
      g.fillStyle = '#c05050';
      rrect(g, 0.12, 0.3, 0.76, 0.6, 0.05);
      g.fill();
      g.fillStyle = '#d87070';
      g.fillRect(0.12, 0.3, 0.76, 0.08);
      g.strokeStyle = 'rgba(80,20,20,0.5)';
      g.lineWidth = 0.02;
      line(g, 0.3, 0.42, 0.3, 0.86);
      line(g, 0.7, 0.42, 0.7, 0.86);
    }),
  spikes: () =>
    makeSprite(0, -0.15, 1, 1.15, (g) => {
      g.fillStyle = '#4a3c2e';
      rrect(g, 0.06, 0.06, 0.88, 0.88, 0.05);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.lineWidth = 0.03;
      g.stroke();
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const x = 0.22 + c * 0.28;
          const y = 0.32 + r * 0.26;
          g.fillStyle = '#9a9aa4';
          g.beginPath();
          g.moveTo(x - 0.08, y + 0.08);
          g.lineTo(x, y - 0.2);
          g.lineTo(x + 0.08, y + 0.08);
          g.closePath();
          g.fill();
          g.fillStyle = '#d0d0d8';
          g.beginPath();
          g.moveTo(x - 0.08, y + 0.08);
          g.lineTo(x, y - 0.2);
          g.lineTo(x, y + 0.08);
          g.closePath();
          g.fill();
        }
      }
    }),
};

/** Fallback for a building type without a drawing: a small crate in its colour. */
function genericSprite(color: string): Sprite {
  return makeSprite(0, -0.2, 1, 1.2, (g) => {
    shadow(g, 0.5, 0.88, 0.4, 0.1);
    g.fillStyle = color;
    rrect(g, 0.16, 0.1, 0.68, 0.76, 0.06);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 0.03;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(0.16, 0.1, 0.68, 0.12);
  });
}

const buildingCache = new Map<string, Sprite>();

/** Sprite for a building type. */
export function buildingSprite(type: BuildingType): Sprite {
  let s = buildingCache.get(type);
  if (!s) {
    s = type === 'core' ? coreSprite() : (BUILDING_DRAW[type] ?? (() => genericSprite(BUILDINGS[type].color)))();
    buildingCache.set(type, s);
  }
  return s;
}

export function drawSprite(g: G, s: Sprite, tx: number, ty: number): void {
  g.drawImage(s.c, tx + s.ox, ty + s.oy, s.w, s.h);
}

// ---------------------------------------------------------------- emoji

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
export function drawFlame(g: G, x: number, y: number, size: number, now: number, seed: number): void {
  const f1 = Math.sin(now * 0.017 + seed);
  const f2 = Math.sin(now * 0.029 + seed * 2.3);
  const h = size * (1 + 0.13 * f1 + 0.07 * f2);
  const w = size * 0.42 * (1 + 0.08 * f2);
  const sway = size * 0.06 * Math.sin(now * 0.011 + seed * 0.7);
  g.fillStyle = 'rgba(255,100,25,0.9)';
  teardrop(g, x + sway, y, w, h);
  g.fill();
  g.fillStyle = 'rgba(255,180,50,0.95)';
  teardrop(g, x + sway * 0.6, y + h * 0.04, w * 0.66, h * 0.7);
  g.fill();
  g.fillStyle = 'rgba(255,245,200,0.95)';
  teardrop(g, x + sway * 0.3, y + h * 0.06, w * 0.33, h * 0.38);
  g.fill();
}
