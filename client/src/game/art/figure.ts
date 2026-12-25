/**
 * Figures rendered from 3D models (tools/figures, docs/FIGURES.md). A figure is one people and body; its pictures are
 * layers (body, hair, outfit …), each with a colour sheet and a data sheet (red: depth, green: colour group). A sprite is
 * put together pixel by pixel: the nearest layer wins, hair, skin and eyes take the player's colours, and the drawn
 * pieces (weapon, shield, helmet, cosmetics) are painted over it with the same depth.
 *
 * Whoever has no figure, or whose sheets are not here yet, is drawn by code (human.ts).
 */
import { hudPrefs } from '../../ui/hud/prefs';
import type { HumanAnim, HumanSpec, WeaponKind } from './human';
import { hexRgb, mat, packRgb, type Raster } from './raster';

type V3 = [number, number, number];
export interface FigureMarks {
  hand: V3;
  handL: V3;
  head: V3;
  chest: V3;
  pelvis: V3;
  shR: V3;
  shL: V3;
}
interface FigureFile {
  race: string;
  body: 'm' | 'f';
  /** Pixels per tile. */
  ppu: number;
  layers: string[];
  /** Mean colour by group (1 skin, 2 hair, 3 eyes, 4 cloth, 5 trim). */
  base: Record<string, V3>;
  /** `<layer>-<stance>` → animation → direction × frames: x, y, w, h, foot x, foot y (empty: nothing to see). */
  sheets: Record<string, Record<string, number[][]>>;
  marks: Record<string, Record<string, FigureMarks[]>>;
}

const FILES = import.meta.glob('../../figures/*/figure.json', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const PICTURES = import.meta.glob('../../figures/*/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const folder = (path: string): string => /figures\/([^/]+)\//.exec(path)![1]!;
/** Folder names are `<race>_<body>`. */
const URLS = new Map(Object.entries(FILES).map(([k, url]) => [folder(k), url]));
const PICTURE_URLS = new Map(Object.entries(PICTURES).map(([k, url]) => [k.slice(k.indexOf('figures/') + 8), url]));

const files = new Map<string, FigureFile | null>();
/** null while loading or broken. */
const images = new Map<string, ImageBitmap | null>();
let pending = 0;
let stamp = 0;
/** Changes when figures arrived or were switched on or off: sprites made before that are out of date. */
export function figureStamp(): number {
  return stamp * 2 + (hudPrefs.figures ? 1 : 0);
}

const PEOPLE_RES = 44;
/** Which set of pictures shows this weapon and animation (names of tools/figures/jobs.mjs). */
export function stanceOf(w: WeaponKind, guard: boolean, anim: HumanAnim): [stance: string, anim: HumanAnim] {
  switch (anim) {
    case 'cast': case 'death': case 'sleep': case 'sit': case 'seat': case 'eat': case 'talk': case 'tend': case 'swim': case 'float':
      return ['life', anim];
    case 'hurt': case 'reach':
      return ['none', anim];
  }
  const swing = anim === 'attack' || anim === 'back' || anim === 'sweep' || anim === 'chop' || anim === 'thrust';
  const one = guard ? 'shield' : 'one';
  switch (w) {
    case 'none':
      return guard ? (swing ? ['shield_swing', anim] : ['shield', anim]) : ['none', swing ? 'attack' : anim];
    case 'bow': case 'crossbow': case 'grimoire':
      return [w === 'grimoire' ? 'book' : w, swing ? 'attack' : anim];
    case 'dual':
      return [swing ? 'dual_swing' : 'dual', anim];
    case 'greatsword':
      return [swing ? 'heavy_swing' : 'heavy', anim];
    case 'hammer':
      return swing ? ['heavy_swing', anim === 'attack' ? 'chop' : anim] : ['heavy', anim];
    case 'spear':
      return [swing ? 'pole_swing' : 'pole', anim];
    case 'hoe':
      return swing ? ['pole_swing', 'chop'] : ['pole', anim];
    case 'staff': case 'holystaff':
      return swing ? ['staff_swing', 'attack'] : ['pole', anim];
    case 'wand':
      return swing ? ['wand_swing', 'attack'] : [one, anim];
    case 'knife':
      return swing ? (anim === 'attack' ? ['knife_swing', 'attack'] : [one + '_swing', anim]) : [one, anim];
    case 'item': case 'rod':
      return swing ? ['none', 'reach'] : [one, anim];
    case 'sack':
      return anim === 'idle' || anim === 'walk' || anim === 'run' ? ['sack', anim] : ['none', swing ? 'attack' : anim];
    case 'axe': case 'waraxe': case 'pick': case 'mallet':
      return swing ? [one + '_swing', anim === 'attack' ? 'chop' : anim] : [one, anim];
    default:
      return [swing ? one + '_swing' : one, anim];
  }
}

function file(name: string): FigureFile | null {
  const f = files.get(name);
  if (f !== undefined) return f;
  files.set(name, null);
  const url = URLS.get(name);
  if (url)
    void fetch(url)
      .then((r) => r.json() as Promise<FigureFile>)
      .then((j) => {
        files.set(name, j);
        stamp++;
      })
      .catch(() => undefined);
  return null;
}
function picture(path: string): ImageBitmap | null {
  const im = images.get(path);
  if (im !== undefined) return im;
  images.set(path, null);
  pending++;
  const url = PICTURE_URLS.get(path);
  if (url)
    // a bitmap is decoded off the main thread and stays decoded: cutting a frame out of it is cheap
    void fetch(url)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b))
      .then((b) => {
        images.set(path, b);
      })
      .catch(() => undefined)
      // the sprite cache is emptied once for a whole stance, not for every sheet
      .finally(() => {
        if (--pending === 0) stamp++;
      });
  return null;
}

const scratch = document.createElement('canvas');
let sg: CanvasRenderingContext2D | null = null;
function pixels(im: ImageBitmap, c: number[]): Uint8ClampedArray {
  const [x, y, w, h] = c as [number, number, number, number];
  if (!sg || scratch.width < w || scratch.height < h) {
    scratch.width = Math.max(scratch.width, w, 256);
    scratch.height = Math.max(scratch.height, h, 256);
    sg = scratch.getContext('2d', { willReadFrequently: true })!;
    sg.globalCompositeOperation = 'copy';
  }
  sg.drawImage(im, x, y, w, h, 0, 0, w, h);
  return sg.getImageData(0, 0, w, h).data;
}

/** Contour of drawn things in front of the figure. */
const FIG = mat('#5a4038');
const FAR = -1e8;

export interface FigurePose {
  marks: FigureMarks;
  /** Paints the figure into the raster (after its begin). */
  paint(R: Raster): void;
  /** Raster resolution of the sheets. */
  res: number;
}

/**
 * Layers of a figure that show this appearance, or null when it has no clothes for an NPC's trade. `<group>.<variant>`
 * replaces the plain layer of its group: hair.<style number>, outfit.<trade | first class | cut of the clothes>.
 */
export function layersFor(all: readonly string[], spec: HumanSpec): string[] | null {
  const want: Record<string, (string | number | undefined)[]> = { hair: [spec.hair], outfit: [spec.npc ?? undefined, spec.cls ?? undefined, spec.dress?.body] };
  const out: string[] = [];
  for (const g of new Set(all.map((l) => l.split('.')[0]!))) {
    const v = want[g]?.find((x) => x !== undefined && all.includes(`${g}.${x}`));
    if (g === 'outfit' && spec.npc && v === undefined) return null;
    if (v !== undefined) out.push(`${g}.${v}`);
    else if (all.includes(g)) out.push(g);
  }
  return out;
}

/** Is there a figure for this appearance? */
function nameFor(spec: HumanSpec): string | null {
  if (!hudPrefs.figures || spec.tail) return null;
  const name = `${spec.race ?? 'human'}_${spec.body}`;
  return URLS.has(name) ? name : null;
}

/** The figure of an appearance in one frame, or null: draw it by code (no such figure, or it is still loading). */
export function figurePose(spec: HumanSpec, guard: boolean, dir: number, anim: HumanAnim, frame: number, frames: number, colors: { skin: string; hair: string; eyes: string; main?: string; trim?: string }): FigurePose | null {
  const name = nameFor(spec);
  const f = name && file(name);
  const layers = f && layersFor(f.layers, spec);
  if (!f || !layers) return null;
  const [stance, pic] = stanceOf(spec.weapon, guard, anim);
  const marks = f.marks[stance]?.[pic];
  if (!marks) return null;
  const n = marks.length;
  const at = pic === anim ? Math.min(n - 1, frame) : Math.min(n - 1, Math.floor((frame / frames) * n));
  const parts: { lift: number; c: number[]; col: ImageBitmap; dat: ImageBitmap }[] = [];
  let missing = false;
  for (const l of layers) {
    const c = f.sheets[`${l}-${stance}`]?.[pic]?.[dir * n + at];
    if (!c?.length) continue;
    const col = picture(`${name}/${l}-${stance}.c.webp`);
    const dat = picture(`${name}/${l}-${stance}.d.webp`);
    if (col && dat) parts.push({ lift: l.startsWith('body') ? 0 : 1.5, c, col, dat });
    else missing = true;
  }
  if (missing || !parts.length) return null;
  const tint = [null, colors.skin, colors.hair, colors.eyes, colors.main, colors.trim].map((hex, g) => {
    const b = f.base[g];
    if (!hex || !b) return null;
    const lum = 0.3 * b[0] + 0.59 * b[1] + 0.11 * b[2];
    return { rgb: hexRgb(hex), lum: Math.max(24, lum) };
  });
  return {
    marks: marks[at]!,
    res: f.ppu / PEOPLE_RES,
    paint(R) {
      const { W, H, col, dep, mid, pid } = R;
      R.newPart();
      R.noInk = FIG.id;
      const ax = R.footX;
      const ay = R.footY;
      const k = (2.54 * f.ppu) / 254;
      for (const p of parts) {
        const [, , w, h, ox, oy] = p.c as [number, number, number, number, number, number];
        const a = pixels(p.col, p.c);
        const d = pixels(p.dat, p.c);
        for (let y = 0; y < h; y++) {
          const Y = ay - oy + y;
          if (Y < 0 || Y >= H) continue;
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const al = a[i + 3]!;
            const X = ax - ox + x;
            if (al < 8 || X < 0 || X >= W) continue;
            let r = a[i]!;
            let g = a[i + 1]!;
            let b = a[i + 2]!;
            const t = tint[d[i + 1]!];
            if (t) {
              // keeps the painted light and shadow, takes the colour; bright spots go toward white
              const l = (0.3 * r + 0.59 * g + 0.11 * b) / t.lum;
              const over = Math.max(0, Math.min(1, (l - 1.25) * 0.8));
              const m = Math.min(1.25, l);
              r = Math.min(255, t.rgb[0] * m + (255 - t.rgb[0] * m) * over);
              g = Math.min(255, t.rgb[1] * m + (255 - t.rgb[1] * m) * over);
              b = Math.min(255, t.rgb[2] * m + (255 - t.rgb[2] * m) * over);
            }
            const j = Y * W + X;
            const z = al < 150 ? FAR : (d[i]! - 128 + p.lift) * k;
            const old = col[j]!;
            if (!old) {
              col[j] = packRgb(r | 0, g | 0, b | 0, al);
              dep[j] = z;
              mid[j] = FIG.id;
              pid[j] = 1;
              continue;
            }
            // two layers in one pixel: the nearer one over the other
            const zz = (d[i]! - 128 + p.lift) * k; // clothes and hair made on the same body win a tie with the skin
            const front = zz >= dep[j]!;
            const or = old & 255;
            const og = (old >> 8) & 255;
            const ob = (old >> 16) & 255;
            const oa = old >>> 24;
            const ta = (front ? al : oa) / 255;
            const ua = ((front ? oa : al) / 255) * (1 - ta);
            const sum = ta + ua;
            const mix = (n: number, o: number): number => (((front ? n : o) * ta + (front ? o : n) * ua) / sum) | 0;
            col[j] = packRgb(mix(r, or), mix(g, og), mix(b, ob), Math.round(sum * 255));
            if (sum > 0.6) dep[j] = Math.max(dep[j]!, zz);
          }
        }
      }
    },
  };
}
