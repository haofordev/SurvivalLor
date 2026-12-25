/**
 * Outsides of every building you can walk into (environment rework, 2026-12-23): site buildings of towns, villages, outposts, farms
 * and the ruined city, and the player house in its 8 levels. Drawn once with exteriorKit.ts and cached; the renderer cuts the
 * picture into upright strips along the south and east sides for exact depth sorting. Image files replace a drawing
 * (docs/ART.md): buildings/<purpose>[_<role>][_<n>], buildings/home_<level>.
 *
 * Everything stays inside the solid footprint except roof edges and signs. Walls stand back a little from the south and east
 * sides, so steps, barrels and flower beds have room in front of them.
 */
import type { NpcRole, SiteBuilding } from '../../../../shared/index';
import type { RGB, ZonePaletteName } from '../zonePalette';
import { css, darker, lighter, mixRgb } from '../groundArt';
import { archTall, drawArch, hasArch } from './arch/index';
import { artImage, artVariants, hasArt } from './images';
import { EXT_RES, Kit, beam, bricks, cracks, ivy, moss, stones, type Lamp, type RoofMat, type V3, type WallMat } from './exteriorKit';

export interface ExteriorSprite {
  c: CanvasImageSource;
  /** Size of the picture in view units; world corner (x, y) of the footprint sits at (ax, ay) in it. */
  w: number;
  h: number;
  ax: number;
  ay: number;
  /** Lit windows and lanterns, same size (null: none). */
  glow: HTMLCanvasElement | null;
  lamps: Lamp[];
  smoke: V3[];
  /** Top of the building per 1/8 view unit column (view units in the picture). */
  top: Float32Array;
}

type Side = 'S' | 'E';

interface Look {
  wall: WallMat;
  col: RGB;
  trim: RGB;
  roof: RoofMat;
  rcol: RGB;
  /** Steepness (rise per tile of half width). */
  steep: number;
  shape: 'gable' | 'hip' | 'flat';
  chimney: RGB;
  door: RGB;
  shutter: RGB | null;
  ivy: RGB | null;
}

const WOOD: RGB = [104, 70, 44];
const DARK_WOOD: RGB = [72, 49, 34];
const STONE: RGB = [146, 142, 134];
const LEAF: RGB = [82, 122, 52];

const look = (wall: WallMat, col: RGB, trim: RGB, roof: RoofMat, rcol: RGB, o: Partial<Look> = {}): Look => ({
  wall, col, trim, roof, rcol, steep: 0.72, shape: 'gable', chimney: STONE, door: WOOD, shutter: null, ivy: LEAF, ...o,
});

/** Human houses in the realms of other peoples borrow the look of a surface zone. */
const palOf = (p: ZonePaletteName): keyof typeof LOOKS => (p in LOOKS ? (p as keyof typeof LOOKS) : BORROW[p] ?? 'start');
const BORROW: Partial<Record<ZonePaletteName, keyof typeof LOOKS>> = {
  canopy: 'greenwood', ironroot: 'swamp', stonehalls: 'stone', grotto: 'stone', serpent: 'sand', reef: 'coast', atlantis: 'coast', dragonsky: 'stone', crypts: 'shadow', abyss: 'ash', divine: 'sky', fallen: 'shadow',
};
type SurfacePal = 'start' | 'greenwood' | 'stone' | 'swamp' | 'snow' | 'sand' | 'coast' | 'ash' | 'shadow' | 'sky';
const LOOKS: Record<SurfacePal, Look[]> = {
  start: [
    look('timber', [226, 208, 172], [96, 64, 42], 'tile', [172, 82, 54], { shutter: [70, 104, 92], door: [88, 104, 74] }),
    look('timber', [218, 196, 156], [84, 58, 42], 'shingle', [124, 88, 62], { shutter: [140, 62, 48] }),
    look('brick', [160, 92, 70], [196, 184, 160], 'slate', [82, 92, 110], { chimney: [150, 86, 66], shutter: [226, 218, 198], door: [62, 82, 108] }),
    look('plaster', [230, 200, 142], [170, 148, 116], 'tile', [186, 98, 56], { shutter: [66, 98, 124], shape: 'hip', door: [112, 62, 42] }),
  ],
  greenwood: [
    look('log', [138, 96, 60], [92, 62, 40], 'thatch', [156, 134, 76], { ivy: [70, 118, 50] }),
    look('log', [122, 86, 56], [80, 56, 38], 'shingle', [84, 104, 64], { shutter: [74, 104, 58] }),
  ],
  stone: [
    look('stone', [152, 146, 136], [118, 96, 72], 'slate', [92, 98, 108], { shutter: [92, 74, 58] }),
    look('stone', [164, 150, 130], [118, 96, 72], 'shingle', [118, 84, 62]),
  ],
  swamp: [
    look('plank', [112, 100, 76], [74, 62, 46], 'thatch', [122, 116, 66], { ivy: [92, 122, 48], chimney: [112, 112, 100] }),
    look('plank', [96, 88, 72], [66, 56, 44], 'shingle', [86, 88, 62], { ivy: [92, 122, 48], chimney: [112, 112, 100] }),
  ],
  snow: [
    look('log', [128, 88, 60], [84, 58, 42], 'shingle', [96, 72, 62], { steep: 0.92, ivy: null, shutter: [150, 58, 52] }),
    look('stone', [146, 152, 164], [92, 74, 60], 'slate', [78, 92, 116], { steep: 0.92, ivy: null, shutter: [66, 88, 122] }),
  ],
  sand: [
    look('adobe', [222, 184, 132], [128, 88, 56], 'tile', [190, 116, 70], { shape: 'flat', ivy: null, door: [52, 104, 112], shutter: [58, 116, 122], chimney: [206, 166, 116] }),
    look('adobe', [234, 206, 164], [128, 88, 56], 'tile', [190, 116, 70], { shape: 'flat', ivy: null, door: [130, 62, 44], shutter: [150, 74, 50], chimney: [206, 166, 116] }),
  ],
  coast: [
    look('plank', [220, 222, 214], [126, 148, 160], 'shingle', [72, 108, 134], { ivy: null, door: [54, 96, 128], shutter: [54, 96, 128] }),
    look('plank', [176, 200, 204], [232, 232, 224], 'shingle', [150, 92, 74], { ivy: null, door: [170, 74, 58], shutter: [240, 240, 232] }),
  ],
  ash: [
    look('stone', [98, 92, 96], [70, 58, 56], 'slate', [122, 58, 48], { ivy: null, chimney: [84, 78, 82], door: [92, 50, 38] }),
    look('stone', [112, 100, 98], [70, 58, 56], 'metal', [104, 92, 92], { ivy: null, chimney: [84, 78, 82], door: [92, 50, 38] }),
  ],
  shadow: [
    look('timber', [118, 108, 132], [50, 42, 62], 'slate', [66, 58, 92], { steep: 1, ivy: [74, 58, 104], chimney: [92, 88, 106], door: [70, 50, 84] }),
    look('stone', [104, 100, 122], [58, 50, 72], 'slate', [58, 62, 90], { steep: 1, ivy: [74, 58, 104], chimney: [92, 88, 106], door: [70, 50, 84] }),
  ],
  sky: [
    look('marble', [238, 236, 230], [208, 180, 112], 'tile', [92, 132, 190], { ivy: [150, 190, 130], chimney: [226, 222, 214], door: [84, 112, 168] }),
    look('marble', [230, 232, 240], [208, 180, 112], 'slate', [128, 118, 180], { ivy: [150, 190, 130], chimney: [226, 222, 214], door: [84, 112, 168] }),
  ],
};

// ---------------------------------------------------------------- openings (in the plane of a wall; u = middle, v = bottom)

interface WinOpt {
  w?: number;
  h?: number;
  shutter?: RGB | null;
  frame?: RGB;
  arch?: boolean;
  /** Flower box under it. */
  box?: boolean;
  /** No glass, boarded or broken (ruins). */
  broken?: boolean;
  panes?: [number, number];
  lit?: boolean;
}

const EAST_DIM = css([22, 24, 56], 0.3);

function plane(k: Kit, side: Side, m: Mass, z = 0): number {
  if (side === 'S') {
    k.south(m.x0, m.y1, z);
    return m.x1 - m.x0;
  }
  k.east(m.x1, m.y1, z);
  return m.y1 - m.y0;
}

interface Mass {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function win(k: Kit, side: Side, u: number, v: number, o: WinOpt = {}): void {
  const g = k.g;
  const w = o.w ?? 0.5;
  const h = o.h ?? 0.58;
  const frame = o.frame ?? ([92, 66, 46] as RGB);
  const x = u - w / 2;
  const t = 0.045;
  const path = (q: CanvasRenderingContext2D, d: number): void => {
    q.beginPath();
    if (o.arch) {
      q.moveTo(x - d, v - d);
      q.lineTo(x + w + d, v - d);
      q.lineTo(x + w + d, v + h * 0.62);
      q.ellipse(u, v + h * 0.62, w / 2 + d, h * 0.38 + d, 0, 0, Math.PI);
      q.closePath();
    } else q.rect(x - d, v - d, w + d * 2, h + d * 2);
  };
  let x0 = x - t;
  let x1 = x + w + t;
  if (o.shutter) {
    const sw = w * 0.46;
    x0 -= sw;
    x1 += sw;
    for (const sx of [x - t - sw, x + w + t]) {
      g.fillStyle = css(darker(o.shutter, 0.55), 0.8);
      g.fillRect(sx + 0.02, v - 0.05, sw, h + 0.05);
      g.fillStyle = css(o.shutter);
      g.fillRect(sx, v - 0.02, sw, h + 0.04);
      g.fillStyle = css(darker(o.shutter, 0.35), 0.6);
      for (let y = v + 0.05; y < v + h - 0.03; y += 0.075) g.fillRect(sx + 0.03, y, sw - 0.06, 0.022);
      g.fillStyle = css(lighter(o.shutter, 0.4), 0.6);
      g.fillRect(sx, v + h, sw, 0.02);
    }
  }
  path(g, t + 0.02);
  g.fillStyle = css(darker(frame, 0.55), 0.6);
  g.fill();
  path(g, t);
  g.fillStyle = css(frame);
  g.fill();
  path(g, 0);
  if (o.broken) {
    g.fillStyle = '#14151d';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(150,176,190,0.45)';
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      const a = x + k.r() * w;
      g.moveTo(a - 0.12, v);
      g.lineTo(a, v + 0.08 + k.r() * h * 0.4);
      g.lineTo(a + 0.1, v);
      g.fill();
    }
    g.restore();
    if (k.r() > 0.55) for (let i = 0; i < 2; i++) beam(k, x - 0.06, v + h * (0.25 + i * 0.42) + (k.r() - 0.5) * 0.12, x + w + 0.06, v + h * (0.3 + i * 0.4) + (k.r() - 0.5) * 0.12, 0.1, [128, 98, 66]);
  } else {
    const gl = g.createLinearGradient(x, v + h, x + w, v);
    gl.addColorStop(0, '#9fc0cf');
    gl.addColorStop(0.42, '#54748a');
    gl.addColorStop(0.5, '#7b9db0');
    gl.addColorStop(0.56, '#46627a');
    gl.addColorStop(1, '#2c4256');
    g.fillStyle = gl;
    g.fill();
    // the wall's thickness shades the top and left of the glass
    g.fillStyle = 'rgba(12,16,34,0.4)';
    g.fillRect(x, v + h * (o.arch ? 0.86 : 0.92), w, h * (o.arch ? 0.14 : 0.08));
    g.fillRect(x, v, 0.03, h * (o.arch ? 0.7 : 1));
    if (o.lit ?? k.r() < k.lit) {
      const q = k.glow;
      path(q, 0);
      const [r0, g0, b0] = k.glowRgb;
      const lg = q.createLinearGradient(0, v + h, 0, v);
      lg.addColorStop(0, css([r0, g0, b0]));
      lg.addColorStop(0.55, css(lighter(k.glowRgb, 0.25)));
      lg.addColorStop(1, css(darker(k.glowRgb, 0.12)));
      q.fillStyle = lg;
      q.fill();
      k.hasGlow = true;
      bars(q, x, v, w, h, o.panes ?? [2, 2], css(darker(k.glowRgb, 0.75)));
    }
    bars(g, x, v, w, h, o.panes ?? [2, 2], css(frame));
  }
  // sill
  g.fillStyle = css(darker(frame, 0.6), 0.5);
  g.fillRect(x - t - 0.02, v - t - 0.075, w + t * 2 + 0.06, 0.05);
  g.fillStyle = css(lighter(frame, 0.22));
  g.fillRect(x - t - 0.03, v - t - 0.045, w + t * 2 + 0.06, 0.055);
  if (side === 'E') {
    g.fillStyle = EAST_DIM;
    g.fillRect(x0, v - t - 0.05, x1 - x0, h + t * 2 + 0.05);
  }
  if (o.box) {
    const y = v - 0.17;
    g.fillStyle = css(side === 'E' ? darker(WOOD, 0.35) : WOOD);
    g.fillRect(x - 0.03, y - 0.04, w + 0.06, 0.12);
    const petals: RGB[] = [[214, 74, 82], [238, 196, 80], [232, 232, 240], [196, 104, 184]];
    const p = petals[Math.floor(k.r() * petals.length)];
    for (let i = 0; i < 26; i++) {
      const leaf = i < 13;
      const c = leaf ? LEAF : p;
      g.fillStyle = css(side === 'E' ? darker(c, 0.3) : lighter(c, k.r() * 0.2));
      g.beginPath();
      g.ellipse(x + k.r() * w, y + 0.09 + k.r() * 0.09 + (leaf ? -0.02 : 0.03), leaf ? 0.05 : 0.03, leaf ? 0.04 : 0.028, 0, 0, 7);
      g.fill();
    }
  }
}

function bars(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, [nx, ny]: [number, number], col: string): void {
  g.fillStyle = col;
  for (let i = 1; i < nx; i++) g.fillRect(x + (w * i) / nx - 0.014, y, 0.028, h);
  for (let i = 1; i < ny; i++) g.fillRect(x, y + (h * i) / ny - 0.014, w, 0.028);
}

type DoorKind = 'wood' | 'arch' | 'double' | 'glass' | 'roller' | 'gate' | 'steel';

/** A door standing on the wall foot; lit = there is a lantern beside it. */
function door(k: Kit, side: Side, m: Mass, u: number, kind: DoorKind, col: RGB, o: { h?: number; w?: number; broken?: boolean; frame?: RGB; lantern?: boolean; z?: number } = {}): void {
  const g = k.g;
  const z = o.z ?? 0.12;
  plane(k, side, m);
  const h = o.h ?? 1.3;
  const w = o.w ?? (kind === 'double' || kind === 'glass' ? 1.1 : kind === 'roller' || kind === 'gate' ? 1.5 : 0.78);
  const x = u - w / 2;
  const frame = o.frame ?? darker(col, 0.35);
  const arch = kind === 'arch' || kind === 'gate';
  const path = (d: number): void => {
    g.beginPath();
    if (arch) {
      g.moveTo(x - d, z);
      g.lineTo(x + w + d, z);
      g.lineTo(x + w + d, z + h - w * 0.42);
      g.ellipse(u, z + h - w * 0.42, w / 2 + d, w * 0.42 + d, 0, 0, Math.PI);
      g.closePath();
    } else g.rect(x - d, z, w + d * 2, h + d);
  };
  path(0.13);
  g.fillStyle = css(darker(frame, 0.55), 0.7);
  g.fill();
  path(0.1);
  g.fillStyle = css(frame);
  g.fill();
  g.strokeStyle = css(lighter(frame, 0.35), 0.6);
  g.lineWidth = 0.02;
  g.stroke();
  path(0);
  g.save();
  g.fillStyle = '#120f16';
  g.fill();
  g.clip();
  if (o.broken) {
    // hanging, splintered door
    g.save();
    g.translate(x, z);
    g.rotate(-0.12);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = css(darker(col, i * 0.12));
      g.beginPath();
      const a = i * w * 0.3;
      g.moveTo(a, 0);
      g.lineTo(a + w * 0.26, 0);
      g.lineTo(a + w * 0.26, h * (0.95 - i * 0.28) + 0.05);
      g.lineTo(a + w * 0.12, h * (0.8 - i * 0.24));
      g.lineTo(a, h * (0.92 - i * 0.24));
      g.fill();
    }
    g.restore();
  } else if (kind === 'glass') {
    const gl = g.createLinearGradient(x, z + h, x + w, z);
    gl.addColorStop(0, '#9ec2cf');
    gl.addColorStop(0.45, '#4d7286');
    gl.addColorStop(0.55, '#7aa0b0');
    gl.addColorStop(1, '#2b4356');
    g.fillStyle = gl;
    g.fillRect(x, z, w, h);
    g.fillStyle = css(frame);
    g.fillRect(u - 0.03, z, 0.06, h);
    g.fillStyle = '#d8dce0';
    g.fillRect(u - 0.1, z + h * 0.35, 0.03, h * 0.25);
    g.fillRect(u + 0.07, z + h * 0.35, 0.03, h * 0.25);
  } else if (kind === 'roller') {
    g.fillStyle = css(col);
    g.fillRect(x, z, w, h);
    for (let y = z; y < z + h; y += 0.1) {
      g.fillStyle = css(darker(col, 0.5), 0.6);
      g.fillRect(x, y, w, 0.03);
      g.fillStyle = css(lighter(col, 0.4), 0.45);
      g.fillRect(x, y + 0.06, w, 0.02);
    }
  } else {
    const n = Math.max(3, Math.round(w / 0.16));
    for (let i = 0; i < n; i++) {
      g.fillStyle = css(i % 2 ? darker(col, 0.1 + k.r() * 0.08) : lighter(col, k.r() * 0.1));
      g.fillRect(x + (w * i) / n, z, w / n - 0.012, h);
    }
    const iron: RGB = [52, 50, 56];
    for (const y of [z + h * 0.2, z + h * 0.68]) {
      g.fillStyle = css(iron);
      g.fillRect(x, y, w, 0.05);
      g.fillStyle = css(lighter(iron, 0.4), 0.7);
      g.fillRect(x, y + 0.038, w, 0.012);
    }
    if (kind === 'double' || kind === 'gate') {
      g.fillStyle = css(darker(col, 0.7));
      g.fillRect(u - 0.018, z, 0.036, h);
    }
    if (kind === 'wood' && h > 1.2) {
      // small window in the door
      g.fillStyle = css(darker(col, 0.55));
      g.fillRect(u - 0.13, z + h * 0.76, 0.26, 0.17);
      g.fillStyle = '#6f93a4';
      g.fillRect(u - 0.1, z + h * 0.78, 0.2, 0.12);
      k.glow.fillStyle = css(k.glowRgb);
      k.glow.fillRect(u - 0.1, z + h * 0.78, 0.2, 0.12);
      k.hasGlow = true;
    }
    g.fillStyle = '#e2b65c';
    g.beginPath();
    g.ellipse(kind === 'double' || kind === 'gate' ? u + 0.09 : x + w - 0.12, z + h * 0.45, 0.045, 0.04, 0, 0, 7);
    g.fill();
  }
  // deep frame shadow at the top
  const gr = g.createLinearGradient(0, z + h, 0, z + h - 0.3);
  gr.addColorStop(0, 'rgba(12,12,30,0.55)');
  gr.addColorStop(1, 'rgba(12,12,30,0)');
  g.fillStyle = gr;
  g.fillRect(x, z + h - 0.3, w, 0.3);
  if (side === 'E') {
    g.fillStyle = EAST_DIM;
    g.fillRect(x, z, w, h);
  }
  g.restore();
  // step
  const d = 0.34;
  const st: RGB = [158, 152, 142];
  if (side === 'S') k.box(m.x0 + x - 0.14, m.y1, m.x0 + x + w + 0.14, m.y1 + d, 0, z - 0.02, st);
  else k.box(m.x1, m.y1 - x - w - 0.14, m.x1 + d, m.y1 - x + 0.14, 0, z - 0.02, st);
  if (o.lantern !== false && !o.broken) lantern(k, side, m, x + w + 0.24, z + h * 0.86);
}

/** A lantern on a bracket: hangs beside doors, throws the warm pool of light at night. */
function lantern(k: Kit, side: Side, m: Mass, u: number, v: number): void {
  plane(k, side, m);
  for (const [g, night] of [[k.g, false], [k.glow, true]] as const) {
    if (!night) {
      g.fillStyle = '#2a2730';
      g.fillRect(u - 0.02, v + 0.16, 0.04, 0.1);
      g.fillRect(u - 0.075, v + 0.13, 0.15, 0.04);
      g.fillRect(u - 0.065, v - 0.1, 0.13, 0.03);
      g.fillStyle = 'rgba(12,12,30,0.35)';
      g.fillRect(u + 0.05, v - 0.12, 0.05, 0.25);
    }
    g.fillStyle = night ? css(lighter(k.glowRgb, 0.35)) : '#e9b45a';
    g.fillRect(u - 0.055, v - 0.07, 0.11, 0.2);
    g.fillStyle = night ? '#fffbe8' : '#ffe6a0';
    g.fillRect(u - 0.025, v - 0.05, 0.05, 0.12);
    if (!night) {
      g.fillStyle = '#2a2730';
      g.fillRect(u - 0.006, v - 0.07, 0.012, 0.2);
    }
  }
  k.hasGlow = true;
  k.lamps.push(side === 'S' ? { x: m.x0 + u, y: m.y1 + 0.5, r: 2.3 } : { x: m.x1 + 0.5, y: m.y1 - u, r: 2.3 });
}

// ---------------------------------------------------------------- signs

export type Icon = 'anvil' | 'cross' | 'bottle' | 'loaf' | 'mug' | 'coin' | 'saw' | 'star' | 'anchor' | 'book' | 'compass' | 'shield' | 'wheat' | 'bow' | 'gear' | 'wave' | 'flame' | 'scroll' | 'swords' | 'crown' | 'mask' | 'crate' | 'sun' | 'skull' | 'note';

export const ROLE_SIGN: Partial<Record<NpcRole, Icon>> = {
  trader: 'coin', quest: 'scroll', medic: 'cross', smith: 'anvil', scout: 'compass', radio: 'wave', elder: 'crown', guard: 'shield', hunter: 'bow', farmer: 'wheat',
  engineer: 'gear', innkeeper: 'mug', carpenter: 'saw', alchemist: 'bottle', cook: 'loaf', instructor: 'swords', explorer: 'book', captain: 'anchor', enchanter: 'star', summoner: 'flame',
};

/** Icon in −1..1 (y up), in one colour with a darker second tone. */
export function icon(g: CanvasRenderingContext2D, i: Icon, a: string, b: string): void {
  const P = (...p: number[]): void => {
    g.beginPath();
    for (let j = 0; j < p.length; j += 2) g.lineTo(p[j], p[j + 1]);
    g.closePath();
    g.fill();
  };
  const O = (x: number, y: number, rx: number, ry = rx): void => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, 7);
    g.fill();
  };
  const L = (w: number, ...p: number[]): void => {
    g.lineWidth = w;
    g.beginPath();
    for (let j = 0; j < p.length; j += 2) g.lineTo(p[j], p[j + 1]);
    g.stroke();
  };
  g.fillStyle = g.strokeStyle = a;
  g.lineCap = 'round';
  switch (i) {
    case 'anvil':
      P(-0.95, 0.45, 0.8, 0.45, 0.8, 0.1, 0.3, 0, 0.25, -0.35, 0.55, -0.7, -0.55, -0.7, -0.25, -0.35, -0.3, 0, -0.75, 0.15);
      break;
    case 'cross':
      P(-0.28, 0.85, 0.28, 0.85, 0.28, 0.28, 0.85, 0.28, 0.85, -0.28, 0.28, -0.28, 0.28, -0.85, -0.28, -0.85, -0.28, -0.28, -0.85, -0.28, -0.85, 0.28, -0.28, 0.28);
      break;
    case 'bottle':
      P(-0.2, 0.9, 0.2, 0.9, 0.2, 0.35, 0.6, -0.1, 0.6, -0.8, -0.6, -0.8, -0.6, -0.1, -0.2, 0.35);
      g.fillStyle = b;
      P(-0.45, -0.15, 0.45, -0.15, 0.45, -0.66, -0.45, -0.66);
      break;
    case 'loaf':
      O(0, -0.1, 0.92, 0.55);
      g.strokeStyle = b;
      for (const x of [-0.45, 0, 0.45]) L(0.13, x - 0.12, 0.22, x + 0.1, -0.12);
      break;
    case 'mug':
      P(-0.65, 0.55, 0.35, 0.55, 0.3, -0.8, -0.6, -0.8);
      L(0.17, 0.35, 0.25, 0.8, 0.2, 0.75, -0.4, 0.32, -0.45);
      g.fillStyle = '#fff6df';
      O(-0.4, 0.62, 0.28);
      O(0.02, 0.7, 0.3);
      O(0.3, 0.58, 0.2);
      break;
    case 'coin':
      O(0, 0, 0.8);
      g.fillStyle = b;
      O(0, 0, 0.58);
      g.fillStyle = a;
      P(0, 0.42, 0.36, 0, 0, -0.42, -0.36, 0);
      break;
    case 'saw':
      P(-0.95, 0.1, 0.45, 0.45, 0.45, -0.15, 0.2, -0.2, 0.1, -0.05, -0.05, -0.27, -0.15, -0.1, -0.3, -0.32, -0.4, -0.14, -0.55, -0.36, -0.65, -0.18, -0.95, -0.35);
      g.fillStyle = b;
      P(0.4, 0.55, 0.95, 0.5, 0.95, -0.4, 0.4, -0.35);
      break;
    case 'star':
      P(0, 0.95, 0.22, 0.25, 0.92, 0, 0.22, -0.25, 0, -0.95, -0.22, -0.25, -0.92, 0, -0.22, 0.25);
      break;
    case 'anchor':
      L(0.17, 0, 0.5, 0, -0.75);
      L(0.15, -0.4, 0.25, 0.4, 0.25);
      L(0.17, -0.75, -0.2, -0.6, -0.6, 0, -0.8, 0.6, -0.6, 0.75, -0.2);
      O(0, 0.7, 0.22);
      g.fillStyle = b;
      O(0, 0.7, 0.1);
      break;
    case 'book':
      P(-0.9, 0.55, -0.05, 0.4, -0.05, -0.65, -0.9, -0.5);
      P(0.9, 0.55, 0.05, 0.4, 0.05, -0.65, 0.9, -0.5);
      g.strokeStyle = b;
      for (const y of [0.2, -0.05, -0.3]) {
        L(0.07, -0.72, y + 0.1, -0.22, y);
        L(0.07, 0.72, y + 0.1, 0.22, y);
      }
      break;
    case 'compass':
      O(0, 0, 0.85);
      g.fillStyle = b;
      O(0, 0, 0.66);
      g.fillStyle = '#d84a3e';
      P(0.45, 0.45, -0.12, 0.12, 0.12, -0.12);
      g.fillStyle = a;
      P(-0.45, -0.45, -0.12, 0.12, 0.12, -0.12);
      break;
    case 'shield':
      P(-0.7, 0.75, 0, 0.6, 0.7, 0.75, 0.65, -0.1, 0, -0.9, -0.65, -0.1);
      g.fillStyle = b;
      P(-0.1, 0.5, 0.1, 0.5, 0.1, -0.6, -0.1, -0.6);
      P(-0.48, 0.25, 0.48, 0.25, 0.48, 0.05, -0.48, 0.05);
      break;
    case 'wheat':
      L(0.1, 0, -0.9, 0, 0.3);
      for (let j = 0; j < 4; j++) {
        const y = -0.2 + j * 0.28;
        P(0, y, 0.34, y + 0.18, 0.3, y + 0.42, 0, y + 0.2);
        P(0, y, -0.34, y + 0.18, -0.3, y + 0.42, 0, y + 0.2);
      }
      break;
    case 'bow':
      g.lineWidth = 0.15;
      g.beginPath();
      g.arc(-0.45, 0, 0.88, -1.15, 1.15);
      g.stroke();
      L(0.05, -0.09, 0.8, -0.09, -0.8);
      L(0.09, -0.75, 0, 0.75, 0);
      P(0.95, 0, 0.6, 0.18, 0.6, -0.18);
      break;
    case 'gear':
      for (let j = 0; j < 8; j++) {
        const t = (j * Math.PI) / 4;
        L(0.3, 0, 0, Math.cos(t) * 0.75, Math.sin(t) * 0.75);
      }
      O(0, 0, 0.62);
      g.fillStyle = b;
      O(0, 0, 0.27);
      break;
    case 'wave':
      L(0.12, 0, -0.85, 0, 0.1);
      O(0, 0.2, 0.17);
      for (const q of [0.45, 0.78]) {
        g.lineWidth = 0.12;
        g.beginPath();
        g.arc(0, 0.2, q, -0.7, 0.7);
        g.stroke();
        g.beginPath();
        g.arc(0, 0.2, q, Math.PI - 0.7, Math.PI + 0.7);
        g.stroke();
      }
      break;
    case 'flame':
      g.beginPath();
      g.moveTo(0, 0.95);
      g.bezierCurveTo(0.15, 0.4, 0.75, 0.2, 0.6, -0.4);
      g.bezierCurveTo(0.5, -0.95, -0.5, -0.95, -0.6, -0.4);
      g.bezierCurveTo(-0.65, 0, -0.3, 0.1, -0.3, 0.45);
      g.bezierCurveTo(-0.1, 0.4, 0, 0.6, 0, 0.95);
      g.fill();
      g.fillStyle = b;
      O(0, -0.45, 0.24, 0.32);
      break;
    case 'scroll':
      P(-0.55, 0.7, 0.55, 0.7, 0.55, -0.6, -0.55, -0.6);
      L(0.24, -0.62, 0.72, 0.62, 0.72);
      L(0.24, -0.62, -0.66, 0.62, -0.66);
      g.strokeStyle = b;
      for (const y of [0.36, 0.08, -0.2]) L(0.08, -0.32, y, 0.32, y);
      break;
    case 'swords':
      L(0.17, -0.7, -0.7, 0.75, 0.75);
      L(0.17, 0.7, -0.7, -0.75, 0.75);
      g.strokeStyle = b;
      L(0.14, -0.72, -0.28, -0.28, -0.72);
      L(0.14, 0.72, -0.28, 0.28, -0.72);
      break;
    case 'mask':
      P(-0.95, 0.75, 0.15, 0.6, 0.1, -0.35, -0.4, -0.75, -0.9, -0.2);
      g.fillStyle = b;
      O(-0.65, 0.25, 0.14, 0.1);
      O(-0.15, 0.2, 0.14, 0.1);
      P(-0.7, -0.15, -0.1, -0.2, -0.4, -0.45);
      g.fillStyle = a;
      P(0.3, 0.45, 0.95, 0.2, 0.8, -0.7, 0.3, -0.85, 0.05, -0.5, 0.22, -0.35);
      break;
    case 'crate':
      P(-0.8, 0.7, 0.8, 0.7, 0.8, -0.75, -0.8, -0.75);
      g.strokeStyle = b;
      L(0.12, -0.62, -0.55, 0.62, 0.5);
      L(0.12, -0.72, 0.62, 0.72, 0.62, 0.72, -0.66, -0.72, -0.66, -0.72, 0.62);
      break;
    case 'sun':
      for (let j = 0; j < 8; j++) {
        const t = (j * Math.PI) / 4;
        P(Math.cos(t) * 0.98, Math.sin(t) * 0.98, Math.cos(t + 0.3) * 0.5, Math.sin(t + 0.3) * 0.5, Math.cos(t - 0.3) * 0.5, Math.sin(t - 0.3) * 0.5);
      }
      O(0, 0, 0.48);
      g.fillStyle = b;
      O(0, 0, 0.22);
      break;
    case 'skull':
      O(0, 0.2, 0.72, 0.66);
      P(-0.42, -0.2, 0.42, -0.2, 0.36, -0.85, -0.36, -0.85);
      g.fillStyle = b;
      O(-0.3, 0.12, 0.2, 0.22);
      O(0.3, 0.12, 0.2, 0.22);
      P(0, -0.08, 0.12, -0.32, -0.12, -0.32);
      for (const x of [-0.14, 0.14]) L(0.07, x, -0.55, x, -0.82);
      break;
    case 'note':
      L(0.16, -0.35, -0.55, -0.35, 0.8, 0.6, 0.95, 0.6, -0.4);
      O(-0.55, -0.58, 0.28, 0.22);
      O(0.4, -0.42, 0.28, 0.22);
      break;
    case 'crown':
      P(-0.8, 0.5, -0.4, 0, 0, 0.7, 0.4, 0, 0.8, 0.5, 0.65, -0.6, -0.65, -0.6);
      break;
  }
  g.lineCap = 'butt';
}

/** Painted board on the wall, above or beside the door. */
function sign(k: Kit, side: Side, m: Mass, u: number, v: number, i: Icon, board: RGB): void {
  const paint = i === 'cross' ? '#3f9a74' : '#f2d58a';
  plane(k, side, m);
  const g = k.g;
  const w = 0.68;
  const h = 0.44;
  g.fillStyle = 'rgba(14,14,34,0.45)';
  g.fillRect(u - w / 2 + 0.05, v - 0.06, w, h);
  g.fillStyle = css(darker(board, 0.45));
  g.beginPath();
  g.roundRect(u - w / 2 - 0.03, v - 0.03, w + 0.06, h + 0.06, 0.06);
  g.fill();
  g.fillStyle = css(side === 'E' ? darker(board, 0.18) : board);
  g.fillRect(u - w / 2, v, w, h);
  g.fillStyle = css(darker(board, 0.3), 0.5);
  g.fillRect(u - w / 2, v + h * 0.5, w, 0.014);
  g.save();
  g.translate(u, v + h / 2);
  g.scale(0.19, 0.185);
  icon(g, i, paint, css(darker(board, 0.45)));
  g.restore();
}

/** The same board on a post standing in front of the wall. */
function signPost(k: Kit, side: Side, m: Mass, u: number, i: Icon, board: RGB): void {
  const [x, y] = side === 'S' ? [m.x0 + u, m.y1 + 0.3] : [m.x1 + 0.3, m.y1 - u];
  k.box(x - 0.035, y - 0.035, x + 0.035, y + 0.035, 0, 1.12, DARK_WOOD);
  const n: Mass = side === 'S' ? { x0: x - 0.4, y0: y, x1: x + 0.4, y1: y + 0.05 } : { x0: x, y0: y - 0.4, x1: x + 0.05, y1: y + 0.4 };
  sign(k, side, n, 0.4, 0.68, i, board);
}

/** Long board with painted stripes instead of letters (city shops); lit at night. */
function banner(k: Kit, side: Side, m: Mass, u0: number, u1: number, v: number, h: number, col: RGB, i: Icon | null, text = ''): void {
  plane(k, side, m);
  const g = k.g;
  g.fillStyle = 'rgba(14,14,34,0.45)';
  g.fillRect(u0 + 0.04, v - 0.07, u1 - u0, h);
  g.fillStyle = css(side === 'E' ? darker(col, 0.3) : col);
  g.fillRect(u0, v, u1 - u0, h);
  g.strokeStyle = css(lighter(col, 0.5), 0.7);
  g.lineWidth = 0.03;
  g.strokeRect(u0 + 0.04, v + 0.04, u1 - u0 - 0.08, h - 0.08);
  const c = '#fff4dc';
  let a = u0 + h * 0.75;
  if (i) {
    g.save();
    g.translate(a, v + h / 2);
    g.scale(h * 0.42, h * 0.36);
    icon(g, i, c, css(darker(col, 0.4)));
    g.restore();
    a += h * 0.85;
  }
  if (text) {
    g.save();
    g.translate(i ? (a + u1) / 2 : (u0 + u1) / 2, v + h * 0.5);
    g.scale(1, -1);
    g.font = `800 ${h * 0.6}px "Segoe UI", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = c;
    g.fillText(text, 0, h * 0.03, u1 - a - 0.15);
    g.restore();
  }
}

/** Striped cloth roof over a door or shop window. */
function awning(k: Kit, side: Side, m: Mass, u0: number, u1: number, v: number, a: RGB, b: RGB, depth = 0.55): void {
  const drop = 0.3;
  const pts: V3[] = side === 'S'
    ? [[m.x0 + u0, m.y1 + depth, v - drop], [m.x0 + u1, m.y1 + depth, v - drop], [m.x0 + u1, m.y1, v], [m.x0 + u0, m.y1, v]]
    : [[m.x1 + depth, m.y1 - u0, v - drop], [m.x1 + depth, m.y1 - u1, v - drop], [m.x1, m.y1 - u1, v], [m.x1, m.y1 - u0, v]];
  const g = k.g;
  // shadow on the wall below
  plane(k, side, m);
  const gr = g.createLinearGradient(0, v, 0, v - 0.75);
  gr.addColorStop(0, 'rgba(14,14,34,0.55)');
  gr.addColorStop(1, 'rgba(14,14,34,0)');
  g.fillStyle = gr;
  g.fillRect(u0, v - 0.75, u1 - u0 + 0.12, 0.75);
  const n = Math.max(3, Math.round((u1 - u0) / 0.24));
  const stripes = (w: number, h: number): void => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = css(i % 2 ? a : b);
      g.fillRect((w * i) / n, -0.1, w / n + 0.01, h + 0.2);
    }
  };
  k.face(pts, stripes);
  const low: V3[] = [pts[0], pts[1], [pts[1][0], pts[1][1], v - drop - 0.13], [pts[0][0], pts[0][1], v - drop - 0.13]];
  k.face([low[3], low[2], low[1], low[0]], (w, h) => {
    stripes(w, h);
    g.fillStyle = 'rgba(14,14,34,0.18)';
    g.fillRect(0, 0, w, h);
  });
}

// ---------------------------------------------------------------- things standing by the walls

function barrel(k: Kit, x: number, y: number, col: RGB = [130, 88, 54]): void {
  k.cyl(x, y, 0.17, 0, 0.4, col, { top: darker(col, 0.25), bands: [[0.08, [70, 66, 68]], [0.32, [70, 66, 68]]] });
}

function crate(k: Kit, x: number, y: number, s = 0.36, z = 0, col: RGB = [158, 118, 74]): void {
  k.box(x, y, x + s, y + s, z, z + s * 0.92, col, (w, h) => {
    const g = k.g;
    g.strokeStyle = css(darker(col, 0.45));
    g.lineWidth = 0.045;
    g.strokeRect(0.022, 0.022, w - 0.045, h - 0.045);
    beam(k, 0.03, 0.03, w - 0.03, h - 0.03, 0.04, lighter(col, 0.05));
  });
}

function produce(k: Kit, x: number, y: number, cols: RGB[]): void {
  k.box(x, y, x + 0.42, y + 0.3, 0, 0.24, [142, 102, 62]);
  const g = k.g;
  k.screen();
  for (let i = 0; i < 16; i++) {
    const c = cols[i % cols.length];
    const X = k.px(x + 0.05 + k.r() * 0.32, y + 0.04 + k.r() * 0.22);
    const Y = k.py(x + 0.21, y + 0.15, 0.27) + (k.r() - 0.5) * 9;
    g.fillStyle = css(darker(c, 0.35));
    g.beginPath();
    g.arc(X + 0.8, Y + 1, 3.6, 0, 7);
    g.fill();
    g.fillStyle = css(c);
    g.beginPath();
    g.arc(X, Y, 3.4, 0, 7);
    g.fill();
    g.fillStyle = css(lighter(c, 0.6), 0.8);
    g.beginPath();
    g.arc(X - 1.1, Y - 1.2, 1.1, 0, 7);
    g.fill();
  }
}

function woodpile(k: Kit, x0: number, y: number, w: number, rows = 3): void {
  // logs lying along y, ends toward the south
  const d = 0.15;
  const g = k.g;
  k.poly([[x0 + w, y, 0], [x0 + w, y - 0.4, 0], [x0 + w - 0.06, y - 0.4, rows * d], [x0 + w - 0.06, y, rows * d]], css(darker(WOOD, 0.4)));
  k.south(x0, y);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < Math.floor(w / d) - (j % 2); i++) {
      const cx = (i + 0.5 + (j % 2) * 0.5) * d;
      const cy = (j + 0.5) * d;
      g.fillStyle = css(darker(WOOD, 0.45));
      g.beginPath();
      g.ellipse(cx, cy, d * 0.54, d * 0.54, 0, 0, 7);
      g.fill();
      g.fillStyle = css(lighter([190, 148, 98], k.r() * 0.2));
      g.beginPath();
      g.ellipse(cx, cy, d * 0.4, d * 0.4, 0, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(110,74,44,0.6)';
      g.lineWidth = 0.012;
      g.beginPath();
      g.ellipse(cx, cy, d * 0.2, d * 0.2, 0, 0, 7);
      g.stroke();
    }
  }
}

function flowerbed(k: Kit, side: Side, m: Mass, u0: number, u1: number, dead = false): void {
  const g = k.g;
  k.screen();
  const petals: RGB[] = [[222, 82, 92], [240, 200, 88], [236, 236, 244], [176, 112, 200], [232, 138, 70]];
  const p1 = petals[Math.floor(k.r() * 5)];
  const p2 = petals[Math.floor(k.r() * 5)];
  const n = Math.round((u1 - u0) * 26);
  for (let i = 0; i < n; i++) {
    const u = u0 + ((u1 - u0) * (i + k.r())) / n;
    const out = 0.05 + k.r() * 0.26;
    const [x, y] = side === 'S' ? [m.x0 + u, m.y1 + out] : [m.x1 + out, m.y1 - u];
    const X = k.px(x, y);
    const Y = k.py(x, y, 0);
    const c = dead ? ([120, 104, 66] as RGB) : LEAF;
    const q = 3 + k.r() * 4;
    g.fillStyle = css(darker(c, 0.35));
    g.beginPath();
    g.ellipse(X, Y - q * 0.4, q, q * 0.8, 0, 0, 7);
    g.fill();
    g.fillStyle = css(lighter(c, k.r() * 0.3));
    g.beginPath();
    g.ellipse(X - 1, Y - q * 0.8, q * 0.7, q * 0.6, 0, 0, 7);
    g.fill();
    if (!dead && k.r() > 0.5) {
      const f = k.r() > 0.5 ? p1 : p2;
      g.fillStyle = css(f);
      g.beginPath();
      g.arc(X, Y - q * 1.3, 2.1, 0, 7);
      g.fill();
      g.fillStyle = css(lighter(f, 0.55));
      g.beginPath();
      g.arc(X - 0.6, Y - q * 1.3 - 0.6, 0.9, 0, 7);
      g.fill();
    }
  }
}

function bench(k: Kit, x: number, y: number, w = 0.8): void {
  for (const a of [x + 0.05, x + w - 0.12]) k.box(a, y, a + 0.07, y + 0.18, 0, 0.18, DARK_WOOD);
  k.box(x, y - 0.02, x + w, y + 0.2, 0.18, 0.23, [142, 100, 62]);
}

/** Cloth hanging from a pole on the wall. */
function pennant(k: Kit, side: Side, m: Mass, u: number, v: number, col: RGB, i: Icon | null, len = 0.85): void {
  plane(k, side, m);
  const g = k.g;
  const w = 0.36;
  g.fillStyle = 'rgba(14,14,34,0.35)';
  g.fillRect(u - w / 2 + 0.05, v - len + 0.02, w, len);
  g.fillStyle = css(side === 'E' ? darker(col, 0.3) : col);
  g.beginPath();
  g.moveTo(u - w / 2, v);
  g.lineTo(u + w / 2, v);
  g.lineTo(u + w / 2, v - len);
  g.lineTo(u, v - len + 0.16);
  g.lineTo(u - w / 2, v - len);
  g.fill();
  g.fillStyle = css(lighter(col, 0.35), 0.35);
  g.fillRect(u - w / 2, v - len + 0.1, 0.06, len - 0.1);
  g.fillStyle = '#d9b25a';
  g.fillRect(u - w / 2 - 0.05, v - 0.01, w + 0.1, 0.045);
  if (i) {
    g.save();
    g.translate(u, v - len * 0.42);
    g.scale(0.125, 0.125);
    icon(g, i, '#f4dc98', css(darker(col, 0.45)));
    g.restore();
  }
}

/** Soft trodden ground or paving under the whole footprint. */
function ground(k: Kit, col: RGB, a = 0.55): void {
  const g = k.g;
  k.flat();
  for (let i = 0; i < 5; i++) {
    const d = 0.12 * i;
    g.fillStyle = css(col, a / 3);
    g.beginPath();
    g.roundRect(d - 0.1, d - 0.1, k.w - d * 2 + 0.2, k.h - d * 2 + 0.2, 0.4);
    g.fill();
  }
}

// ---------------------------------------------------------------- a house built from a look

interface HouseOpt {
  m: Mass;
  l: Look;
  floors: number;
  wallH?: number;
  side: Side;
  doorU: number;
  doorKind?: DoorKind;
  sign?: Icon;
  signCol?: RGB;
  awning?: [RGB, RGB];
  axis?: 'x' | 'y';
  plinth?: RGB;
  box?: boolean;
  noChimney?: boolean;
  dormers?: number;
  /** Upper floor of another material, sticking out a little. */
  upper?: WallMat;
  upperCol?: RGB;
  damage?: number;
  breached?: boolean;
  arch?: boolean;
  porch?: boolean;
  chimneyAt?: [number, number];
}

/** Window places along a wall of length w, keeping clear of `door`. */
function slots(w: number, door: number | null, clear: number, step = 1.25): number[] {
  const out: number[] = [];
  const n = Math.max(1, Math.floor((w - 0.5) / step));
  for (let i = 0; i < n; i++) {
    const u = (w * (i + 0.5)) / n;
    if (door === null || Math.abs(u - door) > clear) out.push(u);
  }
  // beside the door when the even spacing left one side empty
  if (door !== null) {
    for (const [a, b] of [[0, door - clear + 0.35], [door + clear - 0.35, w]] as const) {
      if (b - a > 0.95 && !out.some((u) => u > a && u < b)) out.push((a + b) / 2);
    }
  }
  return out;
}

function house(k: Kit, o: HouseOpt): number {
  const { m, l, side } = o;
  const H = o.wallH ?? 1.62;
  const W = m.x1 - m.x0;
  const D = m.y1 - m.y0;
  const dmg = o.damage ?? 0;
  const plinth = o.plinth ?? STONE;
  const zb = 0.16;
  // foot of stones
  k.box(m.x0 - 0.05, m.y0 - 0.05, m.x1 + 0.05, m.y1 + 0.05, 0, zb, plinth, (w, h) => stones(k, w, h, plinth, 0.2));
  let b = m;
  let z = zb;
  for (let f = 0; f < o.floors; f++) {
    const up = f > 0;
    const mat = up && o.upper ? o.upper : l.wall;
    const col = up && o.upperCol ? o.upperCol : l.col;
    if (up && o.upper) {
      const j = 0.12;
      b = { x0: m.x0 - j, y0: m.y0 - j, x1: m.x1 + j, y1: m.y1 + j };
      k.box(b.x0, b.y0, b.x1, b.y1, z - 0.1, z + 0.04, darker(l.trim, 0.05));
    }
    const top = z + H - (f ? 0.18 : 0);
    k.walls(b.x0, b.y0, b.x1, b.y1, z, top, mat, col, l.trim, f === o.floors - 1);
    if (dmg > 0) for (const s of ['S', 'E'] as Side[]) {
      const w = plane(k, s, b, z);
      cracks(k, w, top - z, Math.round(2 + dmg * 5), 0.55);
    }
    if (l.ivy && !up && k.r() > 0.35) {
      const s: Side = k.r() > 0.5 ? 'S' : 'E';
      const w = plane(k, s, b, 0);
      const u = side === s && o.doorU < w / 2 ? w - 0.35 : 0.35;
      ivy(k, u, H * 1.05, 0.7, s === 'E' ? darker(l.ivy, 0.25) : l.ivy);
    }
    for (const s of ['E', 'S'] as Side[]) {
      const w = s === 'S' ? b.x1 - b.x0 : b.y1 - b.y0;
      for (const u of slots(w, s === side && !up && o.doorU >= 0 ? o.doorU : null, o.doorKind === 'double' ? 1.1 : 0.92)) {
        plane(k, s, b);
        win(k, s, u, z + H * 0.36, {
          shutter: l.shutter, frame: l.wall === 'marble' ? [226, 214, 184] : darker(l.trim, 0.05), box: o.box && k.r() > 0.4, arch: o.arch, broken: dmg > 0.35 && k.r() < dmg,
        });
      }
    }
    z = top;
  }
  if (o.doorU >= 0) door(k, side, m, o.doorU, o.doorKind ?? 'wood', l.door, { broken: o.breached, frame: l.wall === 'marble' ? [226, 214, 184] : lighter(l.trim, 0.06), z: zb });
  if (o.awning) {
    const w = side === 'S' ? W : D;
    awning(k, side, m, Math.max(0.05, o.doorU - 1.5), Math.min(w - 0.05, o.doorU + 1.5), zb + H - 0.02, o.awning[0], o.awning[1]);
  }
  // roof
  const axis = o.axis ?? (W >= D ? 'x' : 'y');
  const half = (axis === 'x' ? D : W) / 2;
  let rise = half * l.steep;
  const eave = z;
  const ch = o.chimneyAt ?? [b.x0 + (b.x1 - b.x0) * (axis === 'x' ? 0.24 : 0.5), b.y0 + (b.y1 - b.y0) * (axis === 'x' ? 0.5 : 0.24)];
  if (l.shape === 'flat') {
    rise = 0.3;
    k.flatRoof(b.x0 - 0.03, b.y0 - 0.03, b.x1 + 0.03, b.y1 + 0.03, eave, 0.24, lighter(l.col, 0.08), l.col);
    if (!o.noChimney) {
      k.box(b.x0 + 0.5, b.y0 + 0.4, b.x0 + 1.5, b.y0 + 1.3, eave, eave + 0.55, lighter(l.col, 0.05));
      k.chimney(b.x1 - 0.7, b.y0 + 0.6, eave, eave + 0.7, l.chimney, 0.28);
    }
    // cloth shade on poles
    if (W > 4) {
      const [sx0, sy0, sx1, sy1] = [b.x0 + W * 0.42, b.y0 + D * 0.45, b.x1 - 0.35, b.y1 - 0.3];
      for (const [x, y] of [[sx0, sy0], [sx1, sy0], [sx0, sy1], [sx1, sy1]]) k.line([x, y, eave], [x, y, eave + 0.72], css(DARK_WOOD), 0.04);
      const c: RGB = k.r() > 0.5 ? [176, 74, 58] : [70, 120, 128];
      k.poly([[sx0, sy0, eave + 0.74], [sx1, sy0, eave + 0.74], [sx1, sy1, eave + 0.68], [sx0, sy1, eave + 0.68]], css(c));
      k.flat(eave + 0.71);
      k.g.fillStyle = 'rgba(255,240,210,0.35)';
      for (let x = sx0 + 0.15; x < sx1 - 0.1; x += 0.42) k.g.fillRect(x, sy0, 0.16, sy1 - sy0);
    }
  } else {
    const back = !o.noChimney && (axis === 'x' ? ch[1] < (b.y0 + b.y1) / 2 - 0.05 : ch[0] < (b.x0 + b.x1) / 2 - 0.05);
    const top = eave + rise + 0.42;
    if (back) k.chimney(ch[0], ch[1], eave, top, l.chimney);
    if (l.shape === 'hip') k.hip(b.x0, b.y0, b.x1, b.y1, eave, rise, l.roof, l.rcol, l.trim);
    else {
      k.gable(b.x0, b.y0, b.x1, b.y1, eave, rise, axis, l.roof, l.rcol, o.upper ?? l.wall, o.upperCol ?? l.col, l.trim, 0.3, (w, h) => {
        if (h > 0.9) win(k, axis === 'x' ? 'E' : 'S', w / 2, h * 0.2, { w: 0.4, h: 0.42, frame: l.trim, arch: o.arch });
      });
    }
    if (dmg > 0.3) holes(k, b, axis, eave, rise, dmg);
    for (let i = 0; i < (o.dormers ?? 0); i++) dormer(k, b, axis, eave, rise, (i + 0.5 + (o.dormers === 1 ? 0.1 : 0)) / (o.dormers ?? 1), l, o.upper ?? l.wall, o.upperCol ?? l.col);
    if (!o.noChimney && !back) k.chimney(ch[0], ch[1], eave + rise * 0.72, top, l.chimney);
    if (l.ivy && l.roof !== 'metal' && l.shape !== 'hip') {
      // moss on the south or east slope
      roofPlane(k, b, axis, eave, rise);
      moss(k, axis === 'x' ? W : D, half, Math.round(half * 1.4), mixRgb(l.ivy, [120, 130, 60], 0.35));
    }
  }
  if (o.sign) {
    // above the door where there is a wall, else on a post beside the step
    const high = o.floors > 1 || (l.shape === 'gable' && axis === (side === 'S' ? 'y' : 'x'));
    if (high && !o.awning) sign(k, side, m, o.doorU, zb + (o.floors > 1 ? 1.56 : 1.72), o.sign, o.signCol ?? [92, 62, 40]);
    else signPost(k, side, m, o.doorU - 0.82, o.sign, o.signCol ?? [92, 62, 40]);
  }
  return eave + rise;
}

/** The visible slope of a gable roof: u along the eave from its left end on screen, v up the slope (tiles). */
function roofPlane(k: Kit, b: Mass, axis: 'x' | 'y', z: number, rise: number): number {
  const half = (axis === 'x' ? b.y1 - b.y0 : b.x1 - b.x0) / 2;
  const L = Math.hypot(half, rise);
  if (axis === 'x') k.plane([b.x0, b.y1, z + 0.02], [1, 0, 0], [0, -half / L, rise / L]);
  else k.plane([b.x1, b.y1, z + 0.02], [0, -1, 0], [-half / L, 0, rise / L]);
  return L;
}

function holes(k: Kit, b: Mass, axis: 'x' | 'y', z: number, rise: number, dmg: number): void {
  const L = roofPlane(k, b, axis, z, rise);
  const W = axis === 'x' ? b.x1 - b.x0 : b.y1 - b.y0;
  const g = k.g;
  const n = dmg > 0.55 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const cx = (W * (i + 0.35 + k.r() * 0.4)) / n;
    const cy = L * (0.3 + k.r() * 0.35);
    const q = 0.26 + k.r() * 0.2;
    g.beginPath();
    for (let j = 0; j < 11; j++) {
      const a = (j / 11) * Math.PI * 2;
      const d = q * (0.6 + k.r() * 0.6);
      g.lineTo(cx + Math.cos(a) * d * 1.25, cy + Math.sin(a) * d);
    }
    g.closePath();
    g.fillStyle = '#17131a';
    g.fill();
    g.strokeStyle = 'rgba(210,170,120,0.55)';
    g.lineWidth = 0.035;
    g.stroke();
    for (let j = 0; j < 2; j++) beam(k, cx - q * 1.3, cy - 0.1 + j * 0.2, cx + q * 1.25, cy - 0.04 + j * 0.2 + (k.r() - 0.5) * 0.2, 0.09, [146, 108, 70]);
  }
}

function dormer(k: Kit, b: Mass, axis: 'x' | 'y', z: number, rise: number, t: number, l: Look, mat: WallMat, col: RGB): void {
  const w = 0.95;
  const h = 0.62;
  const half = (axis === 'x' ? b.y1 - b.y0 : b.x1 - b.x0) / 2;
  const back = 0.35; // how far up the slope the front stands
  const zf = z + (rise / half) * back;
  const c = axis === 'x' ? b.x0 + (b.x1 - b.x0) * t : b.y1 - (b.y1 - b.y0) * t;
  const deep = Math.min(half - back, ((h + 0.36) * half) / rise);
  const m: Mass = axis === 'x' ? { x0: c - w / 2, x1: c + w / 2, y0: b.y1 - back - deep, y1: b.y1 - back } : { x0: b.x1 - back - deep, x1: b.x1 - back, y0: c - w / 2, y1: c + w / 2 };
  k.walls(m.x0, m.y0, m.x1, m.y1, zf, zf + h, mat, col, l.trim, false);
  const s: Side = axis === 'x' ? 'S' : 'E';
  plane(k, s, m);
  win(k, s, w / 2, zf + 0.13, { w: 0.42, h: 0.42, frame: l.trim });
  k.gable(m.x0, m.y0, m.x1, m.y1, zf + h, 0.42, axis === 'x' ? 'y' : 'x', l.roof, l.rcol, mat, col, l.trim, 0.12);
}

// ---------------------------------------------------------------- special buildings

function tent(k: Kit, seed: number, side: Side, doorAt: number, role: NpcRole | undefined, pal: ZonePaletteName): void {
  const cols: RGB[] = [[196, 172, 126], [140, 146, 104], [176, 126, 88], [128, 140, 148]];
  const col = pal === 'snow' ? ([190, 186, 178] as RGB) : pal === 'shadow' ? ([112, 100, 134] as RGB) : pal === 'sky' ? ([222, 222, 232] as RGB) : cols[seed % 4];
  const [x0, y0, x1, y1] = [0.3, 0.25, k.w - 0.35, k.h - 0.45];
  ground(k, [120, 96, 66]);
  const g = k.g;
  const pole = css(DARK_WOOD);
  const axis = side === 'S' ? 'y' : 'x';
  const h = 1.75;
  if (axis === 'y') {
    const c = (x0 + x1) / 2;
    k.face([[x0, y0, 0], [x0, y1, 0], [c, y1, h], [c, y0, h]], (w, q) => cloth(k, w, q, col));
    k.poly([[x0, y1, 0], [x1, y1, 0], [c, y1, h]], css(darker(col, 0.55)));
    k.face([[x1, y1, 0], [x1, y0, 0], [c, y0, h], [c, y1, h]], (w, q) => cloth(k, w, q, col));
    flaps([x0, y1, 0], [c, y1, h], [x1, y1, 0]);
    k.line([c, y1 + 0.02, h + 0.16], [c, y1 + 0.02, h - 0.25], pole, 0.035);
    for (const [ax, bx] of [[x0, x0 - 0.22], [x1, x1 + 0.28]]) k.line([ax + (c - ax) * 0.4, y1, h * 0.4], [bx, y1 + 0.3, 0], 'rgba(220,206,170,0.8)', 0.012);
  } else {
    const c = (y0 + y1) / 2;
    k.face([[x1, y0, 0], [x0, y0, 0], [x0, c, h], [x1, c, h]], (w, q) => cloth(k, w, q, col));
    k.poly([[x1, y1, 0], [x1, y0, 0], [x1, c, h]], css(darker(col, 0.62)));
    k.face([[x0, y1, 0], [x1, y1, 0], [x1, c, h], [x0, c, h]], (w, q) => cloth(k, w, q, col));
    flaps([x1, y1, 0], [x1, c, h], [x1, y0, 0]);
    k.line([x1 + 0.02, c, h + 0.16], [x1 + 0.02, c, h - 0.25], pole, 0.035);
  }
  function flaps(a: V3, top: V3, b: V3): void {
    const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0];
    const lerp = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const dim = side === 'E' ? 0.32 : 0;
    k.poly([a, lerp(a, mid, 0.62), lerp(top, mid, 0.12), top], css(darker(col, dim + 0.04)));
    k.poly([b, lerp(b, mid, 0.62), lerp(top, mid, 0.12), top], css(darker(col, dim + 0.14)));
    k.line(lerp(a, mid, 0.62), lerp(top, mid, 0.12), css(lighter(col, 0.35), 0.6), 0.014);
    // warm light from inside through the gap
    const q = k.glow;
    k.screen();
    q.beginPath();
    for (const p of [lerp(a, mid, 0.64), lerp(b, mid, 0.64), lerp(top, mid, 0.16)]) q.lineTo(k.px(p[0], p[1]), k.py(...p));
    q.closePath();
    q.fillStyle = css(k.glowRgb, 0.95);
    q.fill();
    k.hasGlow = true;
  }
  void g;
  const front = side === 'S' ? { x: doorAt, y: y1 + 0.5 } : { x: x1 + 0.5, y: k.h - doorAt };
  k.lamps.push({ ...front, r: 1.7 });
  const spots: (() => void)[] = [() => barrel(k, x1 - 0.1, y1 + 0.2), () => crate(k, x0 - 0.05, y1 + 0.02, 0.32), () => woodpile(k, x1 - 0.55, y1 + 0.32, 0.6, 2)];
  spots[seed % 3]();
  if (role) sign(k, side, side === 'S' ? { x0, y0, x1, y1: y1 + 0.02 } : { x0, y0, x1: x1 + 0.02, y1 }, 0.36, 0.5, ROLE_SIGN[role] ?? 'scroll', [92, 62, 40]);
}

function cloth(k: Kit, w: number, h: number, col: RGB): void {
  const g = k.g;
  g.fillStyle = css(col);
  g.fillRect(-0.1, -0.1, w + 0.2, h + 0.2);
  for (let i = 0; i < w * 4; i++) {
    const x = k.r() * w;
    const gr = g.createLinearGradient(x - 0.14, 0, x + 0.14, 0);
    gr.addColorStop(0, css(darker(col, 0.5), 0));
    gr.addColorStop(0.5, css(darker(col, 0.5), 0.2));
    gr.addColorStop(0.56, css(lighter(col, 0.5), 0.25));
    gr.addColorStop(1, css(lighter(col, 0.5), 0));
    g.fillStyle = gr;
    g.fillRect(x - 0.14, 0, 0.28, h);
  }
  // a patch and seams
  g.fillStyle = css(darker(col, 0.2));
  g.fillRect(w * (0.2 + k.r() * 0.5), h * (0.25 + k.r() * 0.35), 0.3, 0.24);
  g.strokeStyle = css(darker(col, 0.45), 0.6);
  g.lineWidth = 0.018;
  for (const x of [w * 0.33, w * 0.67]) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, h);
    g.stroke();
  }
  g.fillStyle = css(darker(col, 0.6), 0.35);
  g.fillRect(0, 0, w, 0.1);
}

function barn(k: Kit, side: Side, doorU: number, m: Mass, pal: ZonePaletteName): void {
  const red: RGB = pal === 'snow' ? [140, 62, 54] : [156, 62, 46];
  const white: RGB = [232, 224, 206];
  const H = 1.75;
  k.walls(m.x0, m.y0, m.x1, m.y1, 0, H, 'plank', red, white);
  for (const s of ['S', 'E'] as Side[]) {
    const w = plane(k, s, m);
    for (const u of slots(w, s === side ? doorU : null, 1.35, 1.6)) {
      plane(k, s, m);
      win(k, s, u, 0.75, { frame: white, w: 0.46, h: 0.46 });
    }
  }
  door(k, side, m, doorU, 'double', darker(red, 0.05), { w: 1.4, h: 1.42, frame: white, z: 0.06 });
  plane(k, side, m);
  for (const d of [-1, 1]) {
    beam(k, doorU + d * 0.04, 0.1, doorU + d * 0.68, 1.44, 0.07, white);
    beam(k, doorU + d * 0.68, 0.1, doorU + d * 0.04, 1.44, 0.07, white);
  }
  // roof: two slopes per side (gambrel)
  const axis = side === 'S' ? 'y' : 'x';
  const rcol: RGB = [104, 98, 100];
  const half = (axis === 'y' ? m.x1 - m.x0 : m.y1 - m.y0) / 2;
  const [z1, z2] = [H + half * 0.62, H + half * 0.95];
  const q = half * 0.42; // width of the steep part
  const ov = 0.25;
  if (axis === 'y') {
    const c = (m.x0 + m.x1) / 2;
    const [a, b] = [m.y0 - ov, m.y1 + ov];
    const f = (p: V3[]): void => k.face(p, (w, h) => roofT(k, w, h, rcol));
    f([[m.x0 - 0.1, a, H - 0.05], [m.x0 - 0.1, b, H - 0.05], [m.x0 + q, b, z1], [m.x0 + q, a, z1]]);
    f([[m.x0 + q, a, z1], [m.x0 + q, b, z1], [c, b, z2], [c, a, z2]]);
    k.face([[m.x0, m.y1, H], [m.x1, m.y1, H], [m.x1 - q, m.y1, z1], [c, m.y1, z2], [m.x0 + q, m.y1, z1]], (w, h) => {
      const g = k.g;
      planksUp(k, w, h, red);
      win(k, 'S', w / 2, h * 0.28, { frame: white, w: 0.5, h: 0.5 });
      g.strokeStyle = css(white);
    });
    k.line([m.x0 - 0.1, b, H - 0.05], [m.x0 + q, b, z1], css(white), 0.05);
    k.line([m.x0 + q, b, z1], [c, b, z2], css(white), 0.05);
    f([[m.x1 + 0.1, b, H - 0.05], [m.x1 + 0.1, a, H - 0.05], [m.x1 - q, a, z1], [m.x1 - q, b, z1]]);
    f([[m.x1 - q, b, z1], [m.x1 - q, a, z1], [c, a, z2], [c, b, z2]]);
    k.line([m.x1 + 0.1, b, H - 0.05], [m.x1 - q, b, z1], css(white), 0.05);
    k.line([m.x1 - q, b, z1], [c, b, z2], css(white), 0.05);
    k.line([c, b, z2], [c, a, z2], css(lighter(rcol, 0.15)), 0.05);
  } else {
    const c = (m.y0 + m.y1) / 2;
    const [a, b] = [m.x0 - ov, m.x1 + ov];
    const f = (p: V3[]): void => k.face(p, (w, h) => roofT(k, w, h, rcol));
    k.face([[m.x1, m.y1, H], [m.x1, m.y0, H], [m.x1, m.y0 + q, z1], [m.x1, c, z2], [m.x1, m.y1 - q, z1]], (w, h) => {
      planksUp(k, w, h, red);
      win(k, 'E', w / 2, h * 0.28, { frame: white, w: 0.5, h: 0.5 });
    });
    f([[a, m.y1 + 0.1, H - 0.05], [b, m.y1 + 0.1, H - 0.05], [b, m.y1 - q, z1], [a, m.y1 - q, z1]]);
    f([[a, m.y1 - q, z1], [b, m.y1 - q, z1], [b, c, z2], [a, c, z2]]);
    k.line([b, m.y1 + 0.1, H - 0.05], [b, m.y1 - q, z1], css(darker(white, 0.2)), 0.05);
    k.line([b, m.y1 - q, z1], [b, c, z2], css(darker(white, 0.2)), 0.05);
    k.line([a, c, z2], [b, c, z2], css(lighter(rcol, 0.15)), 0.05);
  }
  crate(k, m.x0 + 0.1, m.y1 + 0.04, 0.34);
  hay(k, m.x1 - 0.75, m.y1 + 0.05);
}

const planksUp = (k: Kit, w: number, h: number, col: RGB): void => {
  const g = k.g;
  for (let x = 0; x < w; x += 0.2) {
    g.fillStyle = css(k.r() > 0.5 ? lighter(col, k.r() * 0.12) : darker(col, k.r() * 0.15));
    g.fillRect(x, 0, 0.185, h);
  }
};

function roofT(k: Kit, w: number, h: number, col: RGB): void {
  const g = k.g;
  g.fillStyle = css(darker(col, 0.5));
  g.fillRect(0, 0, w, h);
  let row = 0;
  for (let y = 0; y < h; y += 0.22, row++) {
    for (let x = row % 2 ? -0.13 : 0; x < w; x += 0.26) {
      const t = k.r();
      g.fillStyle = css(t > 0.5 ? lighter(col, (t - 0.5) * 0.4) : darker(col, (0.5 - t) * 0.5));
      g.fillRect(x + 0.008, y + 0.012, 0.244, 0.22);
      g.fillStyle = 'rgba(16,14,30,0.3)';
      g.fillRect(x, y + 0.18, 0.26, 0.04);
    }
  }
  if (k.snow) {
    g.fillStyle = 'rgba(236,243,253,0.85)';
    g.fillRect(0, h * 0.25, w, h);
  }
}

function hay(k: Kit, x: number, y: number): void {
  const c: RGB = [208, 172, 88];
  k.box(x, y, x + 0.6, y + 0.32, 0, 0.32, c, (w, h) => {
    for (let i = 0; i < 60; i++) {
      k.g.strokeStyle = css(k.r() > 0.5 ? lighter(c, 0.3) : darker(c, 0.35), 0.8);
      k.g.lineWidth = 0.014;
      k.g.beginPath();
      const a = k.r() * w;
      const b = k.r() * h;
      k.g.moveTo(a, b);
      k.g.lineTo(a + 0.12, b + (k.r() - 0.5) * 0.08);
      k.g.stroke();
    }
  });
}

/** Round or square stone watch tower, for guards. */
function guardhouse(k: Kit, m: Mass, side: Side, doorU: number, l: Look, tint: RGB): void {
  const col: RGB = l.wall === 'marble' ? [226, 224, 220] : l.wall === 'adobe' ? l.col : l.wall === 'stone' ? l.col : [150, 146, 138];
  const mat: WallMat = l.wall === 'adobe' || l.wall === 'marble' ? l.wall : 'stone';
  // tall part at the back, lower hall in front
  const tw = Math.min(2.1, (m.x1 - m.x0) * 0.46);
  const hall: Mass = m;
  const H = 1.6;
  k.walls(hall.x0, hall.y0, hall.x1, hall.y1, 0, H, mat, col, l.trim, false);
  for (const s of ['S', 'E'] as Side[]) {
    const w = plane(k, s, hall);
    for (const u of slots(w, s === side ? doorU : null, 1, 1.4)) {
      plane(k, s, hall);
      win(k, s, u, 0.72, { w: 0.24, h: 0.56, arch: true, panes: [1, 2], frame: darker(col, 0.35) });
    }
  }
  door(k, side, hall, doorU, 'arch', l.door, { frame: darker(col, 0.3), z: 0.06 });
  k.poly([[hall.x0, hall.y0, H], [hall.x1, hall.y0, H], [hall.x1, hall.y1, H], [hall.x0, hall.y1, H]], css(darker(col, 0.12)));
  // tower
  const t: Mass = { x0: m.x0 + 0.2, y0: m.y0 + 0.2, x1: m.x0 + 0.2 + tw, y1: m.y0 + 0.2 + Math.min(tw, m.y1 - m.y0 - 0.7) };
  const T = 3.1;
  k.battlement(hall.x0, hall.y0, hall.x1, hall.y1, H, col);
  k.walls(t.x0, t.y0, t.x1, t.y1, H, T, mat, col, l.trim, false);
  for (const s of ['S', 'E'] as Side[]) {
    const w = plane(k, s, t);
    win(k, s, w / 2, 2.3, { w: 0.26, h: 0.55, arch: true, panes: [1, 2], frame: darker(col, 0.35), lit: true });
  }
  k.box(t.x0 - 0.12, t.y0 - 0.12, t.x1 + 0.12, t.y1 + 0.12, T, T + 0.16, lighter(col, 0.05));
  k.battlement(t.x0 - 0.12, t.y0 - 0.12, t.x1 + 0.12, t.y1 + 0.12, T + 0.16, col);
  if (k.snow) k.poly([[t.x0 + 0.08, t.y0 + 0.08, T + 0.18], [t.x1 - 0.08, t.y0 + 0.08, T + 0.18], [t.x1 - 0.08, t.y1 - 0.08, T + 0.18], [t.x0 + 0.08, t.y1 - 0.08, T + 0.18]], '#e8eff9');
  k.flag((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2, T + 0.16, T + 1.25, tint);
  const w = side === 'S' ? m.x1 - m.x0 : m.y1 - m.y0;
  for (const d of [-0.85, 0.85]) if (doorU + d > 0.25 && doorU + d < w - 0.25) pennant(k, side, hall, doorU + d, 1.5, tint, null, 0.7);
  sign(k, side, hall, doorU, 1.5, 'shield', darker(tint, 0.2));
  barrel(k, m.x1 - 0.25, m.y1 + 0.22);
}

// ---------------------------------------------------------------- the ruined city

interface CityLook {
  mat: WallMat;
  col: RGB;
  trim: RGB;
  floors: number;
  floorH?: number;
  roof?: 'flat' | 'metal' | 'saw' | 'hip';
  board?: RGB;
  icon?: Icon;
  text?: string;
  door: DoorKind;
  /** Big ground-floor shop windows. */
  shop?: boolean;
  bays?: number;
  band?: RGB;
  ruin?: number;
}

function cityLook(b: SiteBuilding): CityLook {
  const v = b.look;
  const concrete: RGB[] = [[176, 172, 162], [160, 164, 168], [186, 170, 148], [150, 158, 156]];
  switch (b.purpose) {
    case 'hospital':
      return { mat: 'concrete', col: [212, 214, 210], trim: [170, 176, 178], floors: 3, board: [196, 54, 50], icon: 'cross', text: 'BỆNH VIỆN', door: 'glass', band: [120, 176, 180] };
    case 'clinic':
      return { mat: 'plaster', col: [224, 228, 222], trim: [120, 170, 160], floors: b.w > 6 ? 2 : 1, board: [58, 140, 118], icon: 'cross', text: 'TRẠM XÁ', door: 'glass' };
    case 'supermarket':
      return { mat: 'concrete', col: [206, 200, 186], trim: [120, 120, 118], floors: 1, floorH: 2.1, board: [206, 74, 46], text: 'SIÊU THỊ', door: 'glass', shop: true };
    case 'mall':
      return { mat: 'concrete', col: [190, 188, 184], trim: [96, 104, 116], floors: 2, floorH: 1.7, board: [92, 70, 148], text: 'TRUNG TÂM TM', door: 'glass', shop: true, band: [120, 100, 170] };
    case 'shop':
      return { mat: v % 2 ? 'brick' : 'plaster', col: v % 2 ? [150, 90, 72] : [214, 190, 150], trim: [190, 180, 160], floors: b.w * b.h > 24 ? 2 : 1, board: ([[62, 112, 148], [178, 74, 54], [82, 128, 76], [190, 134, 48]] as RGB[])[v], icon: 'coin', text: 'TẠP HÓA', door: 'glass', shop: true };
    case 'school':
      return { mat: 'plaster', col: [232, 202, 132], trim: [200, 190, 170], floors: 2, roof: 'hip', board: [62, 92, 136], icon: 'book', text: 'TRƯỜNG HỌC', door: 'double' };
    case 'police':
      return { mat: 'concrete', col: [196, 202, 206], trim: [70, 92, 132], floors: b.w > 7 ? 2 : 1, board: [44, 74, 132], icon: 'shield', text: 'CẢNH SÁT', door: 'glass', band: [44, 74, 132] };
    case 'factory':
      return { mat: 'brick', col: [138, 84, 68], trim: [150, 140, 126], floors: 1, floorH: 2.3, roof: 'saw', board: [96, 84, 72], icon: 'gear', text: 'NHÀ MÁY', door: 'roller' };
    case 'warehouse':
      return { mat: 'metal', col: ([[128, 144, 150], [150, 128, 104], [116, 138, 122], [140, 140, 144]] as RGB[])[v], trim: [90, 90, 92], floors: 1, floorH: 2, roof: 'metal', board: [98, 92, 86], text: 'KHO ' + (1 + (b.x + b.y) % 9), door: 'roller' };
    case 'power_station':
      return { mat: 'concrete', col: [168, 166, 158], trim: [110, 110, 108], floors: 1, floorH: 2, board: [200, 160, 40], text: 'TRẠM ĐIỆN', door: 'steel' };
    case 'water_plant':
      return { mat: 'concrete', col: [172, 184, 190], trim: [84, 124, 148], floors: 1, floorH: 1.9, board: [52, 116, 156], text: 'NHÀ MÁY NƯỚC', door: 'steel', band: [84, 134, 164] };
    case 'lab':
      return { mat: 'concrete', col: [196, 204, 208], trim: [96, 110, 122], floors: 2, floorH: 1.45, board: [52, 66, 86], icon: 'bottle', text: 'PHÒNG THÍ NGHIỆM', door: 'steel', band: [84, 196, 190], ruin: 0.1 };
    default:
      return { mat: b.purpose === 'apartment' ? 'concrete' : v % 2 ? 'brick' : 'plaster', col: b.purpose === 'apartment' ? concrete[v] : v % 2 ? [160, 106, 84] : [208, 190, 158], trim: [140, 134, 124], floors: b.purpose === 'apartment' ? 3 + (v % 2) : 2, door: 'wood' };
  }
}

function city(k: Kit, b: SiteBuilding, m: Mass, doorU: number): void {
  const c = cityLook(b);
  const ruin = c.ruin ?? 0.42;
  const W = m.x1 - m.x0;
  const D = m.y1 - m.y0;
  const FH = c.floorH ?? 1.38;
  const g = k.g;
  ground(k, [140, 136, 130], 0.8);
  k.lit = 0.1;
  let z = 0;
  const base = darker(c.trim, 0.25);
  for (let f = 0; f < c.floors; f++) {
    const top = z + FH;
    k.walls(m.x0, m.y0, m.x1, m.y1, z, top, c.mat, c.col, c.trim, false);
    for (const s of ['E', 'S'] as Side[]) {
      const w = plane(k, s, m);
      if (f === 0) {
        g.fillStyle = css(base, 0.85);
        g.fillRect(0, 0, w, 0.18);
      }
      if (c.band && f > 0) {
        g.fillStyle = css(s === 'E' ? darker(c.band, 0.35) : c.band, 0.9);
        g.fillRect(0, z + 0.02, w, 0.16);
      } else if (f > 0) {
        g.fillStyle = css(darker(c.trim, s === 'E' ? 0.4 : 0.05));
        g.fillRect(0, z - 0.03, w, 0.09);
      }
      const shop = c.shop && f === 0;
      const step = (shop ? 1.7 : c.mat === 'metal' ? 2.4 : 1.15);
      for (const u of slots(w, f === 0 && s === b.side ? doorU : null, c.door === 'glass' || c.door === 'roller' ? 1.25 : 0.95, step)) {
        plane(k, s, m);
        const broken = k.r() < ruin;
        if (shop) win(k, s, u, z + 0.3, { w: 1.2, h: FH - (c.board ? 1.05 : 0.6), frame: [84, 88, 94], broken, panes: [3, 1] });
        else if (c.mat === 'metal') win(k, s, u, z + FH * 0.66, { w: 0.9, h: 0.32, frame: [84, 84, 86], broken, panes: [3, 1] });
        else if (c.roof === 'saw') win(k, s, u, z + 0.62, { w: 0.78, h: 0.98, frame: [84, 76, 70], broken, panes: [3, 4] });
        else win(k, s, u, z + 0.42, { w: 0.62, h: 0.62, frame: [214, 212, 204], broken });
        if (b.purpose === 'apartment' && f > 0 && k.r() > 0.35) balcony(k, s, m, u, z + 0.16, c.trim);
      }
    }
    z = top;
  }
  const inDoor = c.door === 'roller' ? { w: 1.6, h: 1.55 } : {};
  door(k, b.side, m, doorU, c.door, c.door === 'steel' ? [104, 112, 120] : c.door === 'roller' ? [146, 142, 134] : c.door === 'wood' ? [104, 72, 52] : [70, 76, 84], { ...inDoor, frame: c.door === 'glass' ? [84, 90, 98] : darker(c.trim, 0.2), z: 0.08 });
  if (c.door === 'steel' && b.locked) {
    // key card reader
    plane(k, b.side, m);
    for (const q of [g, k.glow]) {
      q.fillStyle = q === g ? '#30343c' : 'rgba(0,0,0,0)';
      q.fillRect(doorU - 0.72, 0.62, 0.16, 0.24);
      q.fillStyle = '#ff5a48';
      q.fillRect(doorU - 0.68, 0.76, 0.08, 0.05);
    }
    k.hasGlow = true;
  }
  if (c.board) {
    const w = b.side === 'S' ? W : D;
    const bw = Math.min(w - 0.3, Math.max(2.3, (c.text?.length ?? 6) * (w > 10 ? 0.42 : 0.32) + (c.icon ? 0.9 : 0.3)));
    const a = Math.max(0.15, Math.min(w - bw - 0.15, doorU - bw / 2));
    if (!c.shop) {
      // small concrete canopy over the entrance
      const [p0, p1] = [doorU - 0.95, doorU + 0.95];
      if (b.side === 'S') k.box(m.x0 + p0, m.y1, m.x0 + p1, m.y1 + 0.42, 1.52, 1.62, lighter(c.trim, 0.1));
      else k.box(m.x1, m.y1 - p1, m.x1 + 0.42, m.y1 - p0, 1.52, 1.62, lighter(c.trim, 0.1));
    }
    banner(k, b.side, m, a, a + bw, c.shop ? FH - 0.62 : c.floors > 1 ? 1.72 : FH - 0.56, w > 10 ? 0.6 : c.shop ? 0.46 : 0.42, c.board, c.icon ?? null, c.text);
    if (c.shop && k.r() > 0.4) awning(k, b.side, m, Math.max(0.1, doorU - 1), Math.min(w - 0.1, doorU + 1), FH - 0.66, c.board, [226, 220, 206], 0.45);
  }
  // roof
  if (c.roof === 'hip') k.hip(m.x0, m.y0, m.x1, m.y1, z, Math.min(1.9, Math.min(W, D) * 0.28), 'tile', [160, 80, 58], c.trim, 0.25);
  else if (c.roof === 'metal') k.gable(m.x0, m.y0, m.x1, m.y1, z, Math.min(W, D) * 0.17, W >= D ? 'x' : 'y', 'metal', lighter(c.col, 0.08), 'metal', c.col, c.trim, 0.15);
  else if (c.roof === 'saw') {
    const n = Math.max(2, Math.round(W / 2.6));
    const t = W / n;
    k.poly([[m.x0, m.y0, z], [m.x1, m.y0, z], [m.x1, m.y1, z], [m.x0, m.y1, z]], css([96, 92, 90]));
    for (let i = 0; i < n; i++) {
      const a = m.x0 + t * i;
      k.face([[a, m.y0, z], [a, m.y1, z], [a + t * 0.86, m.y1, z + 0.85], [a + t * 0.86, m.y0, z + 0.85]], (w, h) => roofT(k, w, h, [112, 108, 106]));
      k.face([[a, m.y1, z], [a + t, m.y1, z], [a + t * 0.86, m.y1, z + 0.85]], (w, h) => bricks(k, w, h, c.col));
      k.face([[a + t, m.y1, z], [a + t, m.y0, z], [a + t * 0.86, m.y0, z + 0.85], [a + t * 0.86, m.y1, z + 0.85]], (w, h) => {
        g.fillStyle = '#56727e';
        g.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 0.42) {
          g.fillStyle = k.r() < 0.35 ? '#1a1c26' : css(lighter([92, 124, 136], k.r() * 0.3));
          g.fillRect(x + 0.03, 0.06, 0.36, h - 0.12);
        }
      });
    }
    for (const x of [m.x0 + 1, m.x0 + 2.1]) {
      k.cyl(x, m.y0 + 0.9, 0.3, z, z + 2.3, [142, 88, 72], { r1: 0.22, stones: true, bands: [[z + 2.1, [210, 206, 198]]], top: [40, 36, 40] });
    }
  } else {
    k.flatRoof(m.x0, m.y0, m.x1, m.y1, z, 0.22, [124, 122, 120], lighter(c.trim, 0.06));
    rooftop(k, b, m, z, c);
  }
  // time has passed: creepers, cracks, rubble
  for (const s of ['S', 'E'] as Side[]) {
    const w = plane(k, s, m);
    if (ruin > 0.2) {
      cracks(k, w, z, Math.round(w * 0.45), 0.4);
      plane(k, s, m);
      for (let i = 0; i < Math.max(1, Math.round(w / 5)); i++) {
        let u = k.r() * w;
        if (s === b.side && Math.abs(u - doorU) < 1.2) u = u < doorU ? 0.3 : w - 0.3;
        ivy(k, u, Math.min(z, 2.6), 1, s === 'E' ? [58, 84, 42] : [86, 116, 54]);
      }
    }
  }
  if (ruin > 0.2) {
    for (let i = 0; i < 3 + W * 0.7; i++) {
      const x = m.x0 + k.r() * (W - 0.3);
      if (b.side === 'S' && Math.abs(x - m.x0 - doorU) < 1.1) continue;
      const q = 0.08 + k.r() * 0.13;
      const y = m.y1 + 0.03 + k.r() * 0.12;
      k.box(x, y, x + q * 1.5, y + q, 0, q, lighter(c.col, k.r() * 0.1));
    }
  }
}

function balcony(k: Kit, side: Side, m: Mass, u: number, z: number, col: RGB): void {
  const w = 1;
  const d = 0.3;
  const [x0, y0, x1, y1] = side === 'S' ? [m.x0 + u - w / 2, m.y1, m.x0 + u + w / 2, m.y1 + d] : [m.x1, m.y1 - u - w / 2, m.x1 + d, m.y1 - u + w / 2];
  k.box(x0, y0, x1, y1, z, z + 0.07, col);
  const bar = (a: V3, b: V3): void => k.line(a, b, '#4c5058', 0.016);
  for (const q of [0.22, 0.38]) {
    bar([x0, y1, z + q], [x1, y1, z + q]);
    bar([x1, y1, z + q], [x1, y0, z + q]);
  }
  for (let i = 0; i <= 5; i++) {
    const x = x0 + ((x1 - x0) * i) / 5;
    const y = y1 - ((y1 - y0) * i) / 5;
    bar([x, y1, z], [x, y1, z + 0.38]);
    bar([x1, y, z], [x1, y, z + 0.38]);
  }
  if (k.r() > 0.5) {
    // washing left behind
    const cols: RGB[] = [[196, 92, 82], [92, 130, 172], [222, 214, 196]];
    for (let i = 0; i < 3; i++) {
      const f = 0.15 + i * 0.28;
      const p: V3[] = side === 'S' ? [[x0 + f, y1, z + 0.4], [x0 + f + 0.2, y1, z + 0.4], [x0 + f + 0.2, y1, z + 0.12], [x0 + f, y1, z + 0.14]] : [[x1, y1 - f, z + 0.4], [x1, y1 - f - 0.2, z + 0.4], [x1, y1 - f - 0.2, z + 0.12], [x1, y1 - f, z + 0.14]];
      k.poly(p, css(darker(cols[Math.floor(k.r() * 3)], side === 'E' ? 0.3 : 0.05)));
    }
  }
}

function rooftop(k: Kit, b: SiteBuilding, m: Mass, z: number, c: CityLook): void {
  const W = m.x1 - m.x0;
  const D = m.y1 - m.y0;
  if (b.purpose === 'water_plant') {
    const r = Math.min(W, D) * 0.2;
    for (const f of [0.28, 0.72]) k.cyl(m.x0 + W * f, m.y0 + D * 0.45, r, z, z + 1.05, [128, 164, 184], { bands: [[z + 0.3, [84, 116, 136]], [z + 0.75, [84, 116, 136]]], top: [70, 124, 150] });
    return;
  }
  // roofing felt seams, a pipe, plants taking over
  const g = k.g;
  k.flat(z + 0.01);
  g.fillStyle = 'rgba(40,42,50,0.28)';
  for (let y = m.y0 + 1; y < m.y1 - 0.3; y += 1.05) g.fillRect(m.x0 + 0.2, y, W - 0.4, 0.045);
  for (let x = m.x0 + 1.6; x < m.x1 - 0.3; x += 2.3) for (let y = m.y0 + 0.15, i = 0; y < m.y1 - 0.4; y += 1.05, i++) g.fillRect(x + (i % 2) * 1.1, y, 0.035, 1);
  for (let i = 0; i < Math.round((W * D) / 9); i++) {
    const [x, y] = [m.x0 + 0.4 + k.r() * (W - 0.8), m.y0 + 0.4 + k.r() * (D - 0.8)];
    const q = 0.25 + k.r() * 0.7;
    g.fillStyle = k.r() > 0.5 ? 'rgba(58,66,80,0.35)' : 'rgba(190,186,176,0.22)';
    g.beginPath();
    g.ellipse(x, y, q, q * 0.55, k.r() * 3, 0, 7);
    g.fill();
  }
  for (let i = 0; i < Math.round((W + D) / 3); i++) {
    k.plane([m.x0 + 0.25 + k.r() * (W - 0.9), k.r() > 0.5 ? m.y1 - 0.75 : m.y0 + 0.2, z + 0.02], [1, 0, 0], [0, 1, 0]);
    moss(k, 0.7, 0.4, 3, [92, 124, 58]);
  }
  if (W > 6) {
    // skylights and a pipe
    const n = Math.floor(W / 4.5);
    for (let i = 0; i < n; i++) {
      const x = m.x0 + (W * (i + 0.62)) / n;
      const y = m.y0 + D * 0.24;
      k.box(x, y, x + 1.2, y + 0.8, z, z + 0.2, [150, 154, 158]);
      k.flat(z + 0.21);
      for (let j = 0; j < 3; j++) {
        g.fillStyle = k.r() < 0.4 ? '#1a1c26' : '#6f93a4';
        g.fillRect(x + 0.07 + j * 0.37, y + 0.08, 0.32, 0.64);
      }
    }
    const py = m.y0 + D * 0.76;
    k.line([m.x0 + 0.6, py + 0.06, z], [m.x0 + W * 0.5, py + 0.06, z], 'rgba(20,22,40,0.4)', 0.05);
    k.line([m.x0 + 0.6, py, z + 0.1], [m.x0 + W * 0.5, py, z + 0.1], '#8d9296', 0.05);
    k.line([m.x0 + 0.6, py, z + 0.13], [m.x0 + W * 0.5, py, z + 0.13], '#c4c8ca', 0.014);
  }
  // stair house with a door, vents, tank
  const s = Math.min(1.5, W * 0.24);
  k.box(m.x0 + 0.5, m.y0 + 0.45, m.x0 + 0.5 + s, m.y0 + 0.45 + s * 0.8, z, z + 0.75, lighter(c.col, 0.04));
  k.south(m.x0 + 0.5, m.y0 + 0.45 + s * 0.8, z);
  g.fillStyle = '#4a525c';
  g.fillRect(s * 0.3, 0.02, s * 0.3, 0.58);
  if (b.purpose === 'apartment' || b.purpose === 'shop') {
    k.cyl(m.x1 - 1, m.y0 + 0.9, 0.4, z + 0.18, z + 0.9, [120, 128, 134], { bands: [[z + 0.45, [90, 90, 94]]], top: [92, 98, 104] });
  }
  for (let i = 0; i < Math.max(1, Math.floor(W / 4)); i++) {
    const x = m.x0 + W * (0.4 + i * 0.17);
    const y = m.y0 + D * (0.5 + k.r() * 0.2);
    k.box(x, y, x + 0.55, y + 0.42, z, z + 0.32, [186, 190, 192], (w, h) => {
      k.g.fillStyle = 'rgba(40,46,56,0.6)';
      k.g.beginPath();
      k.g.ellipse(w / 2, h / 2, h * 0.34, h * 0.36, 0, 0, 7);
      k.g.fill();
    });
  }
  if (b.purpose === 'hospital') {
    // helipad
    k.flat(z + 0.02);
    const [cx, cy, r] = [m.x0 + W * 0.62, m.y0 + D * 0.52, Math.min(W, D) * 0.2];
    g.fillStyle = 'rgba(70,76,84,0.9)';
    g.beginPath();
    g.arc(cx, cy, r * 1.2, 0, 7);
    g.fill();
    g.strokeStyle = '#e8e4d4';
    g.lineWidth = 0.14;
    g.beginPath();
    g.arc(cx, cy, r, 0, 7);
    g.stroke();
    g.fillStyle = '#e8e4d4';
    g.fillRect(cx - r * 0.45, cy - r * 0.55, 0.22, r * 1.1);
    g.fillRect(cx + r * 0.45 - 0.22, cy - r * 0.55, 0.22, r * 1.1);
    g.fillRect(cx - r * 0.45, cy - 0.11, r * 0.9, 0.22);
  }
  if (b.purpose === 'lab' || b.purpose === 'police') {
    const [x, y] = [m.x1 - 0.8, m.y0 + 0.8];
    k.line([x, y, z], [x, y, z + 1.7], '#6c727a', 0.035);
    for (const q of [0.7, 1.1, 1.5]) k.line([x - 0.2, y + 0.2, z + q], [x + 0.2, y - 0.2, z + q], '#6c727a', 0.02);
    k.screen();
    k.glow.fillStyle = '#ff5a48';
    k.glow.beginPath();
    k.glow.arc(k.px(x, y), k.py(x, y, z + 1.72), 4, 0, 7);
    k.glow.fill();
  }
}

// ---------------------------------------------------------------- sites

const RURAL = new Set(['house', 'clinic', 'shop', 'workshop', 'community', 'cabin', 'farmhouse', 'police', 'lab', 'school', 'warehouse']);

function drawSite(k: Kit, b: SiteBuilding, pal: ZonePaletteName, urban: boolean): void {
  const role = b.role;
  const W = b.w;
  const D = b.h;
  k.snow = pal === 'snow';
  if (pal === 'shadow') k.glowRgb = [190, 140, 255];
  if (role === 'enchanter') k.glowRgb = [150, 170, 255];
  if (role === 'summoner') k.glowRgb = [206, 120, 255];
  const m: Mass = { x0: 0.2, y0: 0.2, x1: W - (b.side === 'E' ? 0.45 : 0.3), y1: D - 0.45 };
  const doorU = b.side === 'S' ? b.door.x + 0.5 - b.x - m.x0 : b.y + m.y1 - (b.door.y + 0.5);
  if (b.purpose === 'tent') return tent(k, b.look + b.x, b.side, b.side === 'S' ? b.door.x + 0.5 - b.x : b.door.y + 0.5 - b.y, role, pal);
  if (urban || !RURAL.has(b.purpose) && b.purpose !== 'barn') return city(k, b, { ...m, y1: D - 0.4 }, doorU);
  ground(k, pal === 'snow' ? [196, 206, 222] : pal === 'sand' ? [196, 158, 108] : [122, 100, 72], 0.6);
  if (b.purpose === 'barn') return barn(k, b.side, doorU, m, pal);
  if (b.purpose === 'warehouse') return barnLike(k, b, m, doorU);
  const looks = LOOKS[palOf(pal)];
  let l = looks[b.look % looks.length];
  if (b.purpose === 'cabin') l = pal === 'start' ? look('log', [136, 94, 60], [88, 60, 40], 'shingle', [112, 84, 58], { steep: 0.8 }) : looks[0];
  if (b.purpose === 'farmhouse' && pal === 'start') l = look('timber', [232, 218, 184], [98, 68, 46], 'thatch', [184, 152, 88], { steep: 0.85, shutter: [92, 120, 78] });
  if (role === 'guard') return guardhouse(k, m, b.side, doorU, l, GUARD_TINT[palOf(pal)]);
  const o: HouseOpt = { m, l, floors: 1, side: b.side, doorU, box: pal !== 'shadow' && pal !== 'ash', sign: role ? ROLE_SIGN[role] : undefined };
  const small = W * D <= 20;
  switch (role) {
    case 'innkeeper':
      Object.assign(o, { floors: 2, upper: 'timber', upperCol: [230, 212, 172], dormers: small ? 0 : 2, signCol: [120, 54, 44] });
      break;
    case 'elder':
      Object.assign(o, { floors: 2, dormers: 1, arch: true, signCol: [120, 40, 46] });
      break;
    case 'trader':
      o.awning = [[196, 74, 58], [240, 230, 206]];
      break;
    case 'cook':
      o.awning = [[214, 152, 60], [244, 234, 210]];
      break;
    case 'medic':
      o.l = { ...l, ...(l.wall === 'timber' || l.wall === 'plaster' ? { col: [236, 236, 228] as RGB, rcol: [84, 128, 116] as RGB, shutter: [84, 138, 122] as RGB, door: [220, 222, 214] as RGB } : { shutter: [84, 138, 122] as RGB }) };
      o.signCol = [226, 226, 218];
      break;
    case 'smith':
      o.l = { ...l, wall: l.wall === 'adobe' || l.wall === 'marble' ? l.wall : 'stone', col: l.wall === 'adobe' || l.wall === 'marble' ? l.col : [140, 134, 128], chimney: [118, 112, 110], ivy: null, shutter: null };
      k.glowRgb = pal === 'shadow' ? k.glowRgb : [255, 158, 72];
      k.lit = 1;
      break;
    case 'enchanter':
      o.l = { ...l, roof: l.shape === 'flat' ? l.roof : 'slate', rcol: [92, 84, 150], steep: l.steep * 1.2, shutter: [104, 94, 164], door: [86, 74, 140] };
      o.arch = true;
      o.signCol = [66, 58, 116];
      k.lit = 1;
      break;
    case 'summoner':
      o.l = { ...l, roof: l.shape === 'flat' ? l.roof : 'slate', rcol: [84, 56, 92], steep: l.steep * 1.2, shutter: null, door: [84, 44, 78], ivy: [98, 66, 112] };
      o.arch = true;
      o.signCol = [66, 34, 66];
      k.lit = 1;
      break;
    case 'alchemist':
      o.l = { ...l, rcol: l.shape === 'flat' ? l.rcol : [86, 118, 92], shutter: [98, 132, 84] };
      o.signCol = [62, 88, 62];
      break;
    case 'captain':
      o.l = pal === 'coast' ? l : { ...LOOKS.coast[0], steep: l.steep };
      o.signCol = [48, 84, 116];
      break;
    case 'carpenter':
      o.l = l.shape === 'flat' || l.wall === 'marble' ? l : { ...l, wall: 'plank', col: [170, 124, 76], trim: [110, 74, 46] };
      break;
    case 'engineer':
      o.l = l.shape === 'flat' ? l : { ...l, roof: 'metal', rcol: [126, 134, 138] };
      o.signCol = [76, 84, 92];
      break;
    case 'hunter':
      o.l = l.shape === 'flat' || l.wall === 'marble' ? l : { ...l, wall: 'log', col: [128, 90, 58], shutter: null };
      break;
    case 'instructor':
      Object.assign(o, { doorKind: 'double', signCol: [126, 44, 42] });
      break;
  }
  if (!role && b.purpose === 'house' && b.look === 1 && !small && l.shape !== 'flat') Object.assign(o, { floors: 2, upper: 'timber', upperCol: [226, 208, 172] });
  if (b.purpose === 'farmhouse') o.dormers = 1;
  if (b.purpose === 'community') {
    o.doorKind = 'double';
    if (!role && l.shape !== 'flat') o.dormers = 2;
  }
  // a gable toward the door on some houses
  if (l.shape === 'gable' && !o.dormers && b.look % 2 === 1 && Math.abs(W - D) <= 1.01) o.axis = b.side === 'S' ? 'y' : 'x';
  const top = house(k, o);
  extras(k, b, m, doorU, o, top, pal);
}

const GUARD_TINT: Record<SurfacePal, RGB> = {
  start: [54, 92, 150], greenwood: [58, 120, 66], stone: [150, 116, 58], swamp: [104, 126, 54], snow: [70, 128, 176], sand: [196, 96, 48], coast: [40, 116, 140], ash: [176, 58, 42], shadow: [122, 70, 170], sky: [92, 132, 206],
};

function barnLike(k: Kit, b: SiteBuilding, m: Mass, doorU: number): void {
  const l = look('plank', [150, 116, 78], [98, 68, 44], 'shingle', [106, 92, 80], { steep: 0.5, ivy: null });
  house(k, { m, l, floors: 1, wallH: 1.9, side: b.side, doorU, doorKind: 'double', noChimney: true });
  crate(k, m.x0 + 0.1, m.y1 + 0.03, 0.36);
  crate(k, m.x0 + 0.52, m.y1 + 0.03, 0.32);
  barrel(k, m.x1 - 0.25, m.y1 + 0.2);
}

/** Props of the trade in front of the walls. */
function extras(k: Kit, b: SiteBuilding, m: Mass, doorU: number, o: HouseOpt, top: number, pal: ZonePaletteName): void {
  const W = m.x1 - m.x0;
  const dx = b.side === 'S' ? m.x0 + doorU : -9;
  const yf = m.y1 + 0.03;
  // free stretches of the south front, left and right of the door
  const L: [number, number] = [m.x0 + 0.05, b.side === 'S' ? dx - 0.75 : m.x0 + W * 0.45];
  const R: [number, number] = [b.side === 'S' ? dx + 0.75 : m.x0 + W * 0.55, m.x1 - 0.05];
  const wide = L[1] - L[0] > R[1] - R[0] ? L : R;
  const other = wide === L ? R : L;
  const flowers = pal !== 'ash' && pal !== 'shadow' && pal !== 'snow' && pal !== 'sand';
  const bed = (s: [number, number]): void => {
    if (flowers && s[1] - s[0] > 0.5) flowerbed(k, 'S', m, s[0] - m.x0, s[1] - m.x0);
  };
  switch (b.role) {
    case 'trader':
      produce(k, wide[0] + 0.05, yf, [[206, 72, 52], [222, 150, 60]]);
      if (wide[1] - wide[0] > 1) produce(k, wide[0] + 0.55, yf, [[120, 168, 72], [232, 204, 90]]);
      if (other[1] - other[0] > 0.45) crate(k, other[1] - 0.42, yf);
      break;
    case 'cook':
      produce(k, wide[0] + 0.05, yf, [[222, 126, 48], [206, 72, 52]]);
      barrel(k, wide[1] - 0.22, yf + 0.18);
      break;
    case 'innkeeper':
      bench(k, wide[0] + 0.05, yf + 0.06, Math.min(1, wide[1] - wide[0] - 0.1));
      if (other[1] - other[0] > 0.45) barrel(k, (other[0] + other[1]) / 2, yf + 0.18);
      break;
    case 'smith':
      anvil(k, (wide[0] + wide[1]) / 2, yf + 0.16);
      if (other[1] - other[0] > 0.45) barrel(k, (other[0] + other[1]) / 2, yf + 0.18, [92, 96, 104]);
      break;
    case 'carpenter':
    case 'hunter':
      woodpile(k, wide[0], yf + 0.32, Math.min(1.35, wide[1] - wide[0]), 3);
      break;
    case 'farmer':
      hay(k, wide[0] + 0.05, yf);
      bed(other);
      break;
    case 'alchemist':
      k.cyl((wide[0] + wide[1]) / 2, yf + 0.2, 0.2, 0, 0.3, [58, 58, 66], { top: [104, 196, 112] });
      bed(other);
      break;
    case 'captain':
      barrel(k, wide[0] + 0.25, yf + 0.18, [84, 112, 126]);
      crate(k, wide[0] + 0.5, yf);
      break;
    case 'enchanter':
    case 'summoner': {
      const c: RGB = b.role === 'enchanter' ? [128, 160, 255] : [204, 112, 240];
      crystal(k, (wide[0] + wide[1]) / 2, yf + 0.16, c);
      break;
    }
    case 'engineer':
      k.cyl((wide[0] + wide[1]) / 2, yf + 0.2, 0.19, 0, 0.5, [120, 128, 132], { top: [92, 98, 102], bands: [[0.25, [176, 116, 58]]] });
      break;
    case 'radio': {
      const [x, y] = [m.x0 + 0.5, m.y0 + 0.5];
      const z0 = top * 0.55;
      k.line([x - 0.16, y, z0], [x, y, top + 1.3], '#a14b3c', 0.03);
      k.line([x + 0.16, y, z0], [x, y, top + 1.3], '#c9c3b8', 0.03);
      for (const q of [0.4, 0.8, 1.1]) k.line([x - 0.2, y + 0.2, top + q], [x + 0.2, y - 0.2, top + q], '#c9c3b8', 0.022);
      break;
    }
    case 'scout':
    case 'explorer':
      crate(k, wide[0] + 0.05, yf);
      bed(other);
      break;
    case 'elder':
      for (const d of [-0.85, 0.85]) if (o.doorU + d > 0.3) pennant(k, b.side, m, o.doorU + d, 1.62, [138, 42, 48], 'crown', 0.8);
      bed(wide);
      bed(other);
      break;
    case 'instructor':
      for (const d of [-1, 1]) if (o.doorU + d > 0.3) pennant(k, b.side, m, o.doorU + d, 1.62, [142, 48, 44], 'swords', 0.8);
      break;
    default:
      if (b.purpose === 'workshop') {
        woodpile(k, wide[0], yf + 0.32, Math.min(1.1, wide[1] - wide[0]), 2);
        break;
      }
      if (k.r() > 0.5) barrel(k, other[1] - other[0] > 0.45 ? (other[0] + other[1]) / 2 : wide[1] - 0.2, yf + 0.18);
      bed(wide);
      if (b.purpose === 'cabin') woodpile(k, wide[0], yf + 0.32, Math.min(1, wide[1] - wide[0]), 3);
  }
}

function anvil(k: Kit, x: number, y: number): void {
  k.cyl(x, y, 0.16, 0, 0.2, [112, 78, 50], { top: [150, 112, 74] });
  k.box(x - 0.08, y - 0.07, x + 0.08, y + 0.07, 0.2, 0.3, [70, 74, 84]);
  k.box(x - 0.22, y - 0.09, x + 0.2, y + 0.09, 0.3, 0.42, [92, 98, 110]);
}

function crystal(k: Kit, x: number, y: number, col: RGB): void {
  for (const [dx, h, w] of [[-0.12, 0.4, 0.07], [0.1, 0.34, 0.06], [0, 0.66, 0.09]]) {
    const a = x + dx;
    const c = y - dx;
    k.poly([[a - w, c + w, 0.02], [a, c, 0], [a, c, h], [a - w, c + w, h * 0.72]], css(lighter(col, 0.35)));
    k.poly([[a, c, 0], [a + w, c - w, 0.02], [a + w, c - w, h * 0.72], [a, c, h]], css(darker(col, 0.25)));
    k.screen();
    const q = k.glow;
    q.fillStyle = css(lighter(col, 0.2), 0.9);
    q.beginPath();
    for (const p of [[a - w, c + w, 0.02], [a + w, c - w, 0.02], [a + w, c - w, h * 0.72], [a, c, h], [a - w, c + w, h * 0.72]]) q.lineTo(k.px(p[0], p[1]), k.py(p[0], p[1], p[2]));
    q.fill();
  }
}

// ---------------------------------------------------------------- the player house, level 1 → 8

const LVL_TOP = [0, 3.1, 3.6, 3.8, 3.9, 5.3, 6.1, 6.2, 6.6];

function drawHouse(k: Kit, lvl: number, dmg: number, breached: boolean): void {
  k.lit = 1;
  const base = { side: 'S' as Side, damage: dmg, breached };
  const yard = (col: RGB): void => ground(k, col, 0.75);
  if (lvl === 1) {
    // a hut of rough boards with a thatched roof, camp things around it
    yard([126, 100, 70]);
    const m: Mass = { x0: 0.75, y0: 0.55, x1: 4.1, y1: 3.3 };
    fence(k, 0.12, 0.2, 0.12, 3.8);
    house(k, { ...base, m, l: look('plank', [150, 116, 78], [94, 66, 44], 'thatch', [176, 146, 84], { steep: 0.8, ivy: null, door: [112, 80, 52] }), floors: 1, wallH: 1.45, doorU: 2.5 - m.x0, noChimney: true });
    woodpile(k, 3.3, 3.75, 0.85, 3);
    barrel(k, 1.1, 3.55);
    crate(k, 4.35, 2.4, 0.36);
    k.smoke.push([2.4, 1.9, 2.9]);
    return;
  }
  if (lvl === 2) {
    yard([126, 100, 70]);
    const m: Mass = { x0: 0.5, y0: 0.35, x1: 4.35, y1: 3.35 };
    house(k, { ...base, m, l: look('log', [150, 104, 64], [96, 64, 40], 'shingle', [120, 90, 64], { steep: 0.78, door: [96, 66, 44], shutter: [96, 112, 74] }), floors: 1, doorU: 2.5 - m.x0, box: true });
    woodpile(k, 3.25, 3.8, 0.95, 3);
    barrel(k, 0.95, 3.6);
    flowerbed(k, 'S', m, 0.75, 1.35);
    return;
  }
  if (lvl === 3) {
    // log house with a porch along the front
    yard([128, 104, 76]);
    const m: Mass = { x0: 0.25, y0: 0.15, x1: 4.7, y1: 3.1 };
    house(k, { ...base, m, l: look('log', [158, 108, 66], [96, 64, 40], 'shingle', [140, 78, 58], { steep: 0.8, door: [84, 100, 72], shutter: [78, 104, 72] }), floors: 1, doorU: 2.5 - m.x0, box: true, dormers: 1, chimneyAt: [0.95, 1.6] });
    porch(k, m, 3.85, 1.7, [140, 78, 58]);
    barrel(k, 0.6, 3.6);
    return;
  }
  if (lvl === 4) {
    yard([150, 142, 130]);
    const m: Mass = { x0: 0.2, y0: 0.15, x1: 4.7, y1: 3.45 };
    house(k, { ...base, m, l: look('brick', [172, 98, 72], [206, 194, 170], 'tile', [156, 74, 52], { steep: 0.76, chimney: [166, 94, 72], shutter: [232, 224, 204], door: [58, 92, 104] }), floors: 1, wallH: 1.72, doorU: 2.5 - m.x0, box: true, dormers: 2, doorKind: 'arch', chimneyAt: [1, 1.6] });
    flowerbed(k, 'S', m, 0.1, 1.45);
    flowerbed(k, 'S', m, 3.1, 4.4);
    return;
  }
  if (lvl === 5) {
    yard([150, 142, 130]);
    const m: Mass = { x0: 0.25, y0: 0.2, x1: 4.65, y1: 3.45 };
    house(k, { ...base, m, l: look('stone', [160, 152, 140], [92, 62, 42], 'tile', [168, 80, 54], { steep: 0.8, shutter: [70, 100, 92], door: [96, 66, 44] }), floors: 2, wallH: 1.55, upper: 'timber', upperCol: [232, 214, 176], doorU: 2.5 - m.x0, box: true, doorKind: 'arch', dormers: 1, chimneyAt: [1, 1.7] });
    flowerbed(k, 'S', m, 0.1, 1.35);
    barrel(k, 4.1, 3.65);
    return;
  }
  if (lvl === 6) {
    // two wings: the main block and a cross gable in front
    yard([158, 150, 138]);
    const l = look('stone', [168, 160, 148], [86, 58, 40], 'slate', [86, 98, 122], { steep: 0.86, shutter: [122, 52, 46], door: [112, 48, 42] });
    const m: Mass = { x0: 0.2, y0: 0.15, x1: 4.75, y1: 3.1 };
    house(k, { ...base, m, l, floors: 2, wallH: 1.6, upper: 'timber', upperCol: [236, 222, 190], doorU: -1, box: true, dormers: 0, chimneyAt: [0.85, 1.5] });
    const w: Mass = { x0: 1.45, y0: 2.2, x1: 3.55, y1: 3.6 };
    house(k, { ...base, m: w, l, floors: 2, wallH: 1.68, upper: 'timber', upperCol: [236, 222, 190], doorU: 2.5 - w.x0, doorKind: 'arch', noChimney: true, axis: 'y', box: true });
    k.chimney(4.1, 1.6, 4.1, 5, l.chimney);
    pennant(k, 'S', w, 0.32, 1.66, [150, 48, 44], null, 0.7);
    pennant(k, 'S', w, 1.78, 1.66, [150, 48, 44], null, 0.7);
    flowerbed(k, 'S', { ...m }, 0.05, 1.05);
    flowerbed(k, 'S', { ...m }, 3.55, 4.4);
    return;
  }
  if (lvl === 7) {
    // white mansion with a columned entrance
    yard([176, 170, 160]);
    const l = look('marble', [236, 230, 216], [204, 184, 140], 'slate', [70, 88, 128], { steep: 0.72, shape: 'hip', shutter: [70, 92, 132], door: [96, 52, 46], chimney: [214, 206, 192] });
    const m: Mass = { x0: 0.15, y0: 0.1, x1: 4.8, y1: 3.2 };
    house(k, { ...base, m, l, floors: 2, wallH: 1.72, doorU: 2.5 - m.x0, doorKind: 'double', arch: true, dormers: 3, box: true, chimneyAt: [0.8, 1.5] });
    k.chimney(4.15, 1.6, 4.6, 5.3, l.chimney);
    // portico
    const [a, b, y1] = [1.45, 3.55, 3.85];
    k.box(a, 3.2, b, y1 + 0.05, 0, 0.14, [214, 208, 196]);
    door(k, 'S', m, 2.5 - m.x0, 'double', l.door, { frame: [226, 214, 184], broken: breached, z: 0.16, h: 1.4, lantern: false });
    for (const x of [a + 0.16, a + 0.62, b - 0.62, b - 0.16]) k.cyl(x, y1 - 0.12, 0.09, 0.14, 1.72, [240, 236, 226], { bands: [[0.2, [214, 196, 150]], [1.66, [214, 196, 150]]] });
    k.box(a - 0.06, 3.2, b + 0.06, y1 + 0.04, 1.72, 1.92, [236, 230, 216]);
    k.box(a, 3.24, b, y1, 1.92, 1.96, [208, 200, 184]);
    for (let x = a + 0.05; x <= b; x += 0.21) k.cyl(x, y1 - 0.03, 0.035, 1.96, 2.24, [240, 236, 226]);
    k.box(a - 0.02, y1 - 0.08, b + 0.02, y1 + 0.02, 2.24, 2.3, [244, 240, 230]);
    for (const x of [a + 0.16, b - 0.16]) k.flag(x, y1 - 0.03, 2.3, 3.05, [168, 48, 52]);
    k.lamps.push({ x: 1.5, y: 4.1, r: 1.8 }, { x: 3.5, y: 4.1, r: 1.8 });
    return;
  }
  // small castle: four round towers, walls with teeth, a keep, flags
  yard([166, 160, 152]);
  const col: RGB = [176, 170, 162];
  const roofC: RGB = [58, 84, 136];
  const red: RGB = [168, 44, 48];
  const l = look('stone', col, [120, 104, 84], 'slate', roofC, { door: [112, 74, 48] });
  const tower = (x: number, y: number, h: number, r = 0.55): void => {
    k.cyl(x, y, r, 0, h, col, { stones: true });
    k.cyl(x, y, r * 1.16, h, h + 0.2, lighter(col, 0.06), { stones: true });
    k.cone(x, y, r * 1.32, h + 0.2, h + 1.45, roofC);
    k.flag(x, y, h + 1.4, h + 1.95, red);
    // slit windows
    k.facing(x + 0.2 * r, y + 0.95 * r, 0);
    for (const v of [h * 0.42, h * 0.76]) win(k, 'S', 0, v, { w: 0.13, h: 0.34, panes: [1, 1], arch: true, frame: darker(col, 0.4), lit: true });
  };
  const m: Mass = { x0: 0.5, y0: 0.5, x1: 4.45, y1: 3.4 };
  tower(0.6, 0.6, 2.9);
  k.walls(m.x0, m.y0, m.x1, m.y1, 0, 1.95, 'stone', col, l.trim, false);
  if (dmg > 0) for (const s of ['S', 'E'] as Side[]) {
    const w = plane(k, s, m);
    cracks(k, w, 1.9, Math.round(3 + dmg * 6), 0.6);
  }
  k.poly([[m.x0, m.y0, 1.95], [m.x1, m.y0, 1.95], [m.x1, m.y1, 1.95], [m.x0, m.y1, 1.95]], css([140, 134, 128]));
  // keep
  const kp: Mass = { x0: 1.25, y0: 0.85, x1: 3.75, y1: 2.55 };
  k.walls(kp.x0, kp.y0, kp.x1, kp.y1, 1.95, 3.35, 'stone', lighter(col, 0.06), l.trim);
  for (const s of ['S', 'E'] as Side[]) {
    const w = plane(k, s, kp);
    for (const u of slots(w, null, 0, 0.85)) {
      plane(k, s, kp);
      win(k, s, u, 2.45, { w: 0.34, h: 0.6, arch: true, frame: [206, 186, 140], lit: true });
    }
  }
  k.hip(kp.x0, kp.y0, kp.x1, kp.y1, 3.35, 1.05, 'slate', roofC, [206, 186, 140], 0.2);
  if (dmg > 0.3) holes(k, kp, 'x', 3.35, 1.05, dmg);
  k.chimney(3.4, 1.3, 3.5, 4.55, l.chimney, 0.28);
  k.battlement(m.x0, m.y0, m.x1, m.y1, 1.95, lighter(col, 0.05));
  tower(4.4, 0.65, 2.75);
  tower(0.6, 3.35, 2.75);
  // gatehouse
  const gt: Mass = { x0: 1.65, y0: 2.95, x1: 3.35, y1: 3.68 };
  k.walls(gt.x0, gt.y0, gt.x1, gt.y1, 0, 2.35, 'stone', lighter(col, 0.04), l.trim, false);
  door(k, 'S', gt, 2.5 - gt.x0, 'gate', l.door, { w: 0.95, h: 1.4, frame: darker(col, 0.28), broken: breached, z: 0.1 });
  k.poly([[gt.x0, gt.y0, 2.35], [gt.x1, gt.y0, 2.35], [gt.x1, gt.y1, 2.35], [gt.x0, gt.y1, 2.35]], css([140, 134, 128]));
  k.battlement(gt.x0 - 0.04, gt.y0, gt.x1 + 0.04, gt.y1 + 0.04, 2.35, lighter(col, 0.08));
  sign(k, 'S', gt, 2.5 - gt.x0, 1.72, 'crown', red);
  pennant(k, 'S', m, 0.82, 1.85, red, 'crown', 1.05);
  pennant(k, 'S', m, 3.2, 1.85, red, 'crown', 1.05);
  tower(4.4, 3.35, 2.9);
  k.lamps.push({ x: 1.6, y: 4.1, r: 2 });
}

function fence(k: Kit, x: number, y0: number, _x1: number, y1: number): void {
  for (let y = y0; y <= y1; y += 0.42) k.box(x - 0.04, y - 0.04, x + 0.04, y + 0.04, 0, 0.5, [132, 98, 64]);
  for (const z of [0.18, 0.36]) k.line([x, y0, z], [x, y1, z], css([150, 114, 76]), 0.035);
}

/** Boarded deck with posts and a roof of its own along the south front. */
function porch(k: Kit, m: Mass, y1: number, z: number, rcol: RGB): void {
  const deck: RGB = [156, 116, 76];
  k.box(m.x0, m.y1, m.x1, y1, 0, 0.13, deck, (w, h) => {
    k.g.fillStyle = css(darker(deck, 0.35), 0.6);
    for (let x = 0; x < w; x += 0.22) k.g.fillRect(x, 0, 0.02, h);
  });
  k.flat(0.13);
  k.g.fillStyle = css(darker(deck, 0.4), 0.55);
  for (let x = m.x0; x < m.x1; x += 0.2) k.g.fillRect(x, m.y1, 0.02, y1 - m.y1);
  const col: RGB = [112, 76, 48];
  const xs = [m.x0 + 0.1, 1.85, 3.15, m.x1 - 0.1];
  for (const x of xs) k.box(x - 0.045, y1 - 0.13, x + 0.045, y1 - 0.04, 0.13, z - 0.3, col);
  for (const [a, b] of [[xs[0], xs[1]], [xs[2], xs[3]]]) {
    k.box(a, y1 - 0.11, b, y1 - 0.06, 0.48, 0.54, lighter(col, 0.1));
    for (let x = a + 0.17; x < b; x += 0.17) k.box(x - 0.015, y1 - 0.1, x + 0.015, y1 - 0.07, 0.13, 0.48, lighter(col, 0.05));
  }
  k.lean(m.x0 - 0.12, m.y1 - 0.02, m.x1 + 0.12, y1 + 0.1, z + 0.02, z - 0.32, 'S', 'shingle', rcol, [112, 76, 48]);
}

// ---------------------------------------------------------------- cache

const cache = new Map<string, ExteriorSprite>();
let cachedPx = 0;
/** Pictures kept at most, in million px (a town is about 15). */
const CACHE_MPX = 60;
let spentMs = 0;
/** Painted pictures, their time, and pictures thrown out of the cache (many of those while standing still = the cache is too small). */
export const exteriorStats = { n: 0, ms: 0, max: 0, dropped: 0, mpx: 0 };

/** New frame: at most a few ms of building pictures are painted (the first frame paints everything). */
export function exteriorsFrame(): void {
  spentMs = 0;
}

function finish(k: Kit): ExteriorSprite {
  return { c: k.c, w: k.c.width / EXT_RES, h: k.c.height / EXT_RES, ax: k.ax, ay: k.ay, glow: k.hasGlow ? k.glowC : null, lamps: k.lamps, smoke: k.smoke, top: k.top };
}

/** An image file as a building: its width covers the footprint's diamond × 1.08, its bottom edge is the front corner. */
function fromImage(img: HTMLImageElement, w: number, h: number, mirror = false): ExteriorSprite {
  const vw = ((w + h) / 2) * 1.08;
  const vh = (vw * img.naturalHeight) / img.naturalWidth;
  const ax = h / 2 + vw * 0.037;
  const ay = vh * 0.98 - (w + h) / 4;
  const top = new Float32Array(Math.ceil(vw * 8)).fill(vh * 0.12);
  let c: HTMLImageElement | HTMLCanvasElement = img;
  if (mirror) {
    c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d')!;
    g.scale(-1, 1);
    g.drawImage(img, -c.width, 0);
  }
  return { c, w: vw, h: vh, ax, ay, glow: null, lamps: [{ x: w / 2, y: h + 0.4, r: 2.2 }], smoke: [], top };
}

function get(key: string, paint: () => ExteriorSprite, force: boolean): ExteriorSprite | null {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  if (!force && spentMs > 6) return null;
  const t = performance.now();
  const sp = paint();
  const ms = performance.now() - t;
  spentMs += ms;
  exteriorStats.n++;
  exteriorStats.ms += ms;
  exteriorStats.max = Math.max(exteriorStats.max, ms);
  cache.set(key, sp);
  cachedPx += sp.w * sp.h;
  const max = (CACHE_MPX * 1e6) / (EXT_RES * EXT_RES * 2);
  for (const [old, o] of cache) {
    if (cachedPx <= max || old === key) break;
    cache.delete(old);
    cachedPx -= o.w * o.h;
    exteriorStats.dropped++;
  }
  exteriorStats.mpx = (cachedPx * EXT_RES * EXT_RES * 2) / 1e6;
  return sp;
}

/** Outside of a site building; null while the paint budget of this frame is spent. */
export function siteSprite(b: SiteBuilding, pal: ZonePaletteName, urban: boolean, force: boolean): ExteriorSprite | null {
  const arch = hasArch(b.style);
  const base = `buildings/${b.purpose}`;
  // a people's own picture first, then (humans only) the plain one
  const names = arch ? [`buildings/${b.style}_${b.purpose}`] : b.role ? [`${base}_${b.role}`, base] : [base];
  for (const f of names) {
    const vs = artVariants(f);
    if (!vs.length) continue;
    const key = vs[(b.look + b.x) % vs.length]!;
    // files show the door on the S wall; an E door uses <key>_e, or the mirrored picture
    const east = b.side === 'E';
    const own = east && hasArt(`${key}_e`);
    const img = artImage(own ? `${key}_e` : key);
    if (img) return get(`i:${b.id}:${key}`, () => fromImage(img, b.w, b.h, east && !own), true);
  }
  // equal buildings share a picture: same people, trade, size, door and look
  if (arch) {
    const d = b.side === 'S' ? b.door.x - b.x : b.door.y - b.y;
    return get(`a:${b.style}:${b.purpose}:${b.role ?? ''}:${b.w}x${b.h}:${b.side}${d}:${b.look}:${pal}`, () => {
      const k = new Kit(b.w, b.h, archTall(b), b.w * 7349 + b.h * 911 + b.look * 31 + b.purpose.length * 577);
      drawArch(k, b, pal);
      return finish(k);
    }, force);
  }
  return get(`s:${b.id}:${b.x}:${pal}`, () => {
    const tall = b.purpose === 'tent' ? 2.6 : b.purpose === 'factory' ? 5.4 : 6;
    const k = new Kit(b.w, b.h, tall + Math.min(b.w, b.h) * 0.12, b.x * 7349 + b.y * 911 + b.look);
    drawSite(k, b, pal, urban);
    return finish(k);
  }, force);
}

/** Outside of a player house by level, damage (0 whole, 1 cracked, 2 battered) and broken door. */
export function houseSprite(lvl: number, hp: number, breached: boolean, force: boolean): ExteriorSprite | null {
  const dmg = breached || hp <= 0.4 ? 2 : hp < 0.75 ? 1 : 0;
  if (hasArt(`buildings/home_${lvl}`)) {
    const img = artImage(`buildings/home_${lvl}`);
    if (img) return get(`ih:${lvl}`, () => fromImage(img, 5, 4), true);
  }
  return get(`h:${lvl}:${dmg}:${breached}`, () => {
    const k = new Kit(5, 4, LVL_TOP[lvl] + 0.6, 40 + lvl);
    drawHouse(k, lvl, dmg === 2 ? 0.6 : dmg ? 0.28 : 0, breached);
    return finish(k);
  }, force);
}
