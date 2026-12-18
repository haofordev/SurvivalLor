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

function treeSprite(seed: number): Sprite {
  const r = rng(seed);
  const hue = 100 + r() * 30;
  const sat = 36 + r() * 16;
  const lit = 23 + r() * 8;
  const rad = 0.56 + r() * 0.12;
  return makeSprite(-0.35, -0.8, 1.7, 1.85, (g) => {
    shadow(g, 0.5, 0.88, 0.5, 0.17);
    // trunk
    g.fillStyle = '#5d3f24';
    rrect(g, 0.4, 0.28, 0.2, 0.64, 0.04);
    g.fill();
    g.fillStyle = '#47301b';
    g.fillRect(0.52, 0.3, 0.07, 0.6);
    // canopy
    const cx = 0.5;
    const cy = 0.1;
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
  });
}

function rockSprite(seed: number, ore?: 'iron' | 'copper'): Sprite {
  const r = rng(seed);
  const base = 125 + Math.floor(r() * 25);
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
      const main = ore === 'iron' ? '#a0502a' : '#d07a34';
      const alt = ore === 'iron' ? '#6a3018' : '#4aa088';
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

function bushSprite(seed: number): Sprite {
  const r = rng(seed);
  return makeSprite(-0.1, -0.1, 1.2, 1.2, (g) => {
    shadow(g, 0.5, 0.8, 0.4, 0.12);
    const blobs: [number, number, number][] = [
      [0.33, 0.56, 0.23],
      [0.66, 0.55, 0.24],
      [0.5, 0.38, 0.24],
      [0.5, 0.62, 0.22],
    ];
    g.fillStyle = '#2f6e26';
    for (const [x, y, rr] of blobs) {
      circle(g, x, y, rr + 0.03);
      g.fill();
    }
    g.fillStyle = '#4f9a3a';
    for (const [x, y, rr] of blobs) {
      circle(g, x, y, rr);
      g.fill();
    }
    g.fillStyle = '#6cb850';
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

/** Vector node sprites (the survival kinds herb / mushroom / clay / sand are pixel props, art/props.ts). */
const VARIANTS: Partial<Record<NodeKind, number>> = { tree: 5, rock: 3, bush: 2, iron_vein: 2, copper_vein: 2 };
const nodeCache = new Map<string, Sprite>();

export function nodeSprite(kind: NodeKind, hash: number): Sprite {
  const v = Math.floor(hash * (VARIANTS[kind] ?? 2));
  const key = `${kind}${v}`;
  let s = nodeCache.get(key);
  if (!s) {
    const seed = 1000 + v * 7919;
    s =
      kind === 'tree'
        ? treeSprite(seed)
        : kind === 'rock'
          ? rockSprite(seed)
          : kind === 'iron_vein'
            ? rockSprite(seed + 17, 'iron')
            : kind === 'copper_vein'
              ? rockSprite(seed + 31, 'copper')
              : bushSprite(seed);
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

// ---- core (nhà chính): one look per level, drawn larger than its 1×1 footprint

function logLines(g: G, x0: number, x1: number, y0: number, y1: number, step: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = 0.02;
  for (let y = y0 + step; y < y1 - 0.01; y += step) line(g, x0, y, x1, y);
}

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

function windowLit(g: G, x: number, y: number, w: number, h: number): void {
  g.fillStyle = '#3a2a18';
  g.fillRect(x - 0.02, y - 0.02, w + 0.04, h + 0.04);
  g.fillStyle = '#f2d27a';
  g.fillRect(x, y, w, h);
  g.strokeStyle = '#5a3a20';
  g.lineWidth = 0.02;
  line(g, x + w / 2, y, x + w / 2, y + h);
  line(g, x, y + h / 2, x + w, y + h / 2);
}

function coreSprite(level: number): Sprite {
  switch (level) {
    case 1: // tent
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
    case 2: // log cabin
    case 3: // reinforced cabin
      return makeSprite(-0.25, -0.75, 1.5, 1.8, (g) => {
        const reinforced = level === 3;
        shadow(g, 0.5, 0.98, 0.68, 0.13);
        if (reinforced) {
          g.fillStyle = '#76767e';
          g.fillRect(-0.12, 0.78, 1.24, 0.2);
          g.strokeStyle = 'rgba(30,30,36,0.5)';
          g.lineWidth = 0.02;
          for (let x = 0.08; x < 1.1; x += 0.25) line(g, x, 0.78, x, 0.98);
        }
        g.fillStyle = '#8f6337';
        g.fillRect(-0.08, 0.05, 1.16, reinforced ? 0.75 : 0.92);
        logLines(g, -0.08, 1.08, 0.05, reinforced ? 0.8 : 0.97, 0.15, 'rgba(60,36,16,0.6)');
        if (reinforced) {
          g.fillStyle = '#50505a';
          g.fillRect(-0.08, 0.3, 1.16, 0.05);
          g.fillRect(-0.08, 0.6, 1.16, 0.05);
        }
        g.fillStyle = '#4a2e18';
        g.fillRect(0.38, 0.5, 0.24, reinforced ? 0.3 : 0.47);
        g.fillStyle = '#e8c860';
        circle(g, 0.57, 0.68, 0.025);
        g.fill();
        windowLit(g, 0.74, 0.3, 0.18, 0.16);
        if (reinforced) windowLit(g, 0.08, 0.3, 0.18, 0.16);
        roof(g, -0.2, 1.2, 0.12, -0.68, reinforced ? '#7a3a2a' : '#6a3f22', reinforced ? '#5e2c20' : '#55311a');
        g.strokeStyle = 'rgba(0,0,0,0.45)';
        g.lineWidth = 0.03;
        g.strokeRect(-0.08, 0.05, 1.16, reinforced ? 0.75 : 0.92);
      });
    case 4: // stone house
      return makeSprite(-0.3, -0.95, 1.6, 2.0, (g) => {
        shadow(g, 0.5, 0.99, 0.74, 0.14);
        g.fillStyle = '#8a8a92';
        g.fillRect(-0.15, 0.0, 1.3, 0.98);
        g.strokeStyle = 'rgba(40,40,48,0.5)';
        g.lineWidth = 0.02;
        for (let row = 0; row < 5; row++) {
          const y = row * 0.196;
          line(g, -0.15, y, 1.15, y);
          const off = row % 2 ? 0.16 : 0;
          for (let x = -0.15 + off; x < 1.15; x += 0.32) line(g, x, y, x, y + 0.196);
        }
        g.fillStyle = '#5a4030';
        g.fillRect(0.36, 0.5, 0.28, 0.48);
        windowLit(g, 0.0, 0.25, 0.2, 0.18);
        windowLit(g, 0.8, 0.25, 0.2, 0.18);
        g.fillStyle = '#6e6e78';
        g.fillRect(0.8, -0.72, 0.16, 0.4);
        roof(g, -0.25, 1.25, 0.06, -0.82, '#4a5060', '#3a3f4c');
        g.strokeStyle = 'rgba(0,0,0,0.45)';
        g.lineWidth = 0.03;
        g.strokeRect(-0.15, 0.0, 1.3, 0.98);
      });
    default: // 5: fortress (the flag is drawn live)
      return makeSprite(-0.35, -1.2, 1.7, 2.25, (g) => {
        shadow(g, 0.5, 1.0, 0.8, 0.15);
        const stone = '#8c8c96';
        const dark = '#6a6a74';
        // side towers
        for (const tx of [-0.3, 0.92]) {
          g.fillStyle = dark;
          g.fillRect(tx, -0.45, 0.38, 1.43);
          for (let i = 0; i < 3; i++) g.fillRect(tx + i * 0.14, -0.58, 0.1, 0.13);
          g.fillStyle = '#2a2a30';
          g.fillRect(tx + 0.15, -0.2, 0.08, 0.2);
        }
        // keep
        g.fillStyle = stone;
        g.fillRect(-0.02, -0.25, 1.04, 1.23);
        for (let i = 0; i < 5; i++) g.fillRect(-0.02 + i * 0.22, -0.4, 0.14, 0.15);
        g.strokeStyle = 'rgba(40,40,48,0.45)';
        g.lineWidth = 0.02;
        for (let row = 0; row < 6; row++) line(g, -0.02, -0.25 + row * 0.2, 1.02, -0.25 + row * 0.2);
        g.fillStyle = '#3e2a1c';
        rrect(g, 0.34, 0.5, 0.32, 0.48, 0.14);
        g.fill();
        windowLit(g, 0.12, 0.05, 0.16, 0.2);
        windowLit(g, 0.72, 0.05, 0.16, 0.2);
        g.fillStyle = '#d4a840';
        g.fillRect(-0.02, 0.38, 1.04, 0.05);
        g.strokeStyle = 'rgba(0,0,0,0.5)';
        g.lineWidth = 0.03;
        g.strokeRect(-0.02, -0.25, 1.04, 1.23);
        // flag pole
        g.strokeStyle = '#3a2a18';
        g.lineWidth = 0.04;
        line(g, 0.5, -0.4, 0.5, -1.15);
      });
  }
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
  workbench: () =>
    makeSprite(0, -0.25, 1, 1.25, (g) => {
      shadow(g, 0.5, 0.9, 0.46, 0.1);
      g.fillStyle = '#5d3f24';
      g.fillRect(0.12, 0.4, 0.09, 0.52);
      g.fillRect(0.79, 0.4, 0.09, 0.52);
      g.fillStyle = '#b08850';
      rrect(g, 0.04, -0.15, 0.92, 0.6, 0.04);
      g.fill();
      g.fillStyle = '#8a6638';
      g.fillRect(0.04, 0.42, 0.92, 0.12);
      g.strokeStyle = 'rgba(60,40,20,0.5)';
      g.lineWidth = 0.02;
      line(g, 0.04, 0.05, 0.96, 0.05);
      line(g, 0.04, 0.25, 0.96, 0.25);
      // saw
      g.fillStyle = '#c8c8d0';
      g.beginPath();
      g.moveTo(0.14, -0.02);
      g.lineTo(0.5, -0.06);
      g.lineTo(0.5, 0.06);
      g.lineTo(0.14, 0.06);
      g.closePath();
      g.fill();
      g.fillStyle = '#7a4a28';
      g.fillRect(0.5, -0.07, 0.1, 0.14);
      // hammer
      g.strokeStyle = '#7a4a28';
      g.lineWidth = 0.05;
      line(g, 0.62, 0.32, 0.84, 0.12);
      g.fillStyle = '#707078';
      g.save();
      g.translate(0.84, 0.12);
      g.rotate(-0.75);
      g.fillRect(-0.09, -0.04, 0.18, 0.08);
      g.restore();
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.lineWidth = 0.03;
      rrect(g, 0.04, -0.15, 0.92, 0.69, 0.04);
      g.stroke();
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

/** Sprite for a building type; `level` only matters for the core. */
/**
 * Visual tier of a house level (10 levels, 5 looks): 1 tent, 2–3 wooden hut, 4 reinforced cabin,
 * 5–6 stone house, 7–10 fortress.
 */
export function houseTier(level: number): number {
  if (level <= 1) return 1;
  if (level <= 3) return 2;
  if (level <= 4) return 3;
  if (level <= 6) return 4;
  return 5;
}

/** Houses are drawn bigger than their tile as they grow (scaled around the bottom center). */
export const HOUSE_SCALE = [1, 1, 1.12, 1.24, 1.36, 1.5];

export function buildingSprite(type: BuildingType, level = 1): Sprite {
  const tier = type === 'core' ? houseTier(level) : 0;
  const key = type === 'core' ? `core${tier}` : type;
  let s = buildingCache.get(key);
  if (!s) {
    s = type === 'core' ? coreSprite(tier) : (BUILDING_DRAW[type] ?? (() => genericSprite(BUILDINGS[type].color)))();
    buildingCache.set(key, s);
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
