/** Flat things of the layer terrains in tile units (terrain.ts flatThings): rail tracks, air vents, the bridge look of each region. */
import { Terrain } from '../../../shared/index';
import { tileHash } from '../util/color';
import { css, darker, lighter } from './groundArt';
import type { RGB } from './zonePalette';

type G = CanvasRenderingContext2D;
type At = (x: number, y: number) => number;

export interface BridgeMat {
  top: RGB;
  gap: string;
  side: string;
  edge: string;
  stone?: boolean;
}
const WOOD: BridgeMat = { top: [158, 118, 76], gap: '#3c2a1c', side: '#5c4028', edge: '#b08a5c' };
const stone = (top: RGB, edge: RGB = lighter(top, 0.35)): BridgeMat => ({ top, gap: css(darker(top, 0.6)), side: css(darker(top, 0.5)), edge: css(edge), stone: true });
const MATS: Record<string, BridgeMat> = {
  canopy: { top: [186, 146, 92], gap: '#2c2016', side: '#6e4c2c', edge: '#e0c48c' },
  stonehalls: stone([142, 132, 120], [206, 156, 86]),
  serpent: stone([188, 150, 104]),
  crypts: stone([118, 120, 134]),
  abyss: stone([92, 66, 74], [226, 96, 50]),
  atlantis: stone([196, 214, 220], [226, 204, 130]),
  dragonsky: stone([190, 160, 132]),
  divine: stone([242, 232, 208], [240, 200, 96]),
  fallen: stone([140, 126, 150], [170, 100, 210]),
};
export const bridgeMat = (pal: string): BridgeMat => MATS[pal] ?? WOOD;

/** What a bridge spans: it runs toward everything else. */
export const isGap = (t: number): boolean =>
  t === Terrain.Chasm || t === Terrain.Water || t === Terrain.Shallow || t === Terrain.Lava || t === Terrain.Mountain || t === Terrain.RootWall || t === Terrain.CarvedWall || t === Terrain.Bog || t === Terrain.Current || t === -1;

/** Two courses of laid blocks on one bridge tile. */
export function stoneDeck(g: G, x: number, y: number, tx: number, ty: number, top: RGB): void {
  for (let k = 0; k < 4; k++) {
    const n = tileHash(tx * 3 + k, ty * 7);
    const bx = x + (k % 2) * 0.5 + 0.015;
    const by = y + (k >> 1) * 0.5 + 0.015;
    g.fillStyle = css(n < 0.5 ? darker(top, n * 0.28) : lighter(top, (n - 0.5) * 0.3));
    g.fillRect(bx, by, 0.47, 0.47);
    g.fillStyle = 'rgba(255,250,236,0.2)';
    g.fillRect(bx, by, 0.47, 0.035);
  }
}

/** Track of one tile: sleepers and two rails, along the neighbours it joins. */
export function railTile(g: G, tx: number, ty: number, at: At): void {
  const on = (dx: number, dy: number): boolean => {
    const t = at(tx + dx, ty + dy);
    return t === Terrain.Rail || t === Terrain.Bridge;
  };
  const n = on(0, -1);
  const s = on(0, 1);
  const e = on(1, 0);
  const w = on(-1, 0);
  const run = (alongX: boolean): void => {
    g.save();
    g.translate(tx, ty);
    if (!alongX) g.transform(0, 1, 1, 0, 0, 0);
    for (let k = 0; k < 3; k++) {
      const x = (k + 0.5) / 3 - 0.07;
      const j = (tileHash(tx * 3 + k, ty) - 0.5) * 0.05;
      g.fillStyle = 'rgba(14,8,8,0.4)';
      g.fillRect(x + 0.03, 0.14 + j, 0.15, 0.78);
      g.fillStyle = k % 2 ? '#6e4e32' : '#7c5a3a';
      g.fillRect(x, 0.11 + j, 0.14, 0.78);
      g.fillStyle = 'rgba(210,170,120,0.35)';
      g.fillRect(x, 0.11 + j, 0.03, 0.78);
    }
    for (const y of [0.24, 0.7]) {
      g.fillStyle = 'rgba(14,8,8,0.5)';
      g.fillRect(0, y + 0.05, 1.01, 0.05);
      g.fillStyle = '#6a6e78';
      g.fillRect(0, y, 1.01, 0.07);
      g.fillStyle = '#c8ccd6';
      g.fillRect(0, y, 1.01, 0.022);
    }
    g.restore();
  };
  if ((n || s) && (e || w) && !(n && s) && !(e && w)) {
    // a quarter turn around the shared corner
    const cx = tx + (e ? 1 : 0);
    const cy = ty + (s ? 1 : 0);
    const a0 = e ? (s ? Math.PI : Math.PI / 2) : s ? -Math.PI / 2 : 0;
    g.lineCap = 'butt';
    for (let k = 0; k < 3; k++) {
      const a = a0 + ((k + 0.5) / 3) * (Math.PI / 2);
      g.strokeStyle = '#74533a';
      g.lineWidth = 0.13;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 0.12, cy + Math.sin(a) * 0.12);
      g.lineTo(cx + Math.cos(a) * 0.9, cy + Math.sin(a) * 0.9);
      g.stroke();
    }
    for (const q of [0.28, 0.73]) {
      for (const [lw, col] of [[0.09, '#565a64'], [0.03, '#c8ccd6']] as [number, string][]) {
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.beginPath();
        g.arc(cx, cy, q, a0, a0 + Math.PI / 2);
        g.stroke();
      }
    }
    return;
  }
  if (n || s || !(e || w)) run(false);
  if (e || w) run(true);
}

/** Air vent: a ring of rock around a hole with light coming up (objectLayer.ts draws the bubbles). */
export function ventHole(g: G, tx: number, ty: number): void {
  const x = tx + 0.5;
  const y = ty + 0.5;
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2;
    const q = 0.1 + tileHash(tx * 5 + k, ty) * 0.07;
    g.fillStyle = 'rgba(20,40,60,0.35)';
    g.beginPath();
    g.arc(x + Math.cos(a) * 0.4 + 0.06, y + Math.sin(a) * 0.4 + 0.02, q, 0, 7);
    g.fill();
    g.fillStyle = Math.cos(a) - Math.sin(a) < 0 ? '#c8c0b4' : '#8a8890';
    g.beginPath();
    g.arc(x + Math.cos(a) * 0.38, y + Math.sin(a) * 0.38, q, 0, 7);
    g.fill();
  }
  const gr = g.createRadialGradient(x, y, 0, x, y, 0.34);
  gr.addColorStop(0, '#e6fdff');
  gr.addColorStop(0.35, '#6fd6ea');
  gr.addColorStop(1, '#123a54');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, 0.33, 0, 7);
  g.fill();
}
