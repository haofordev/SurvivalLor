/**
 * Monsters photographed from 3D models (tools/figures/monster.mjs, docs/FIGURES.md): one sheet per kind in
 * client/src/figures/monsters/<kind>.webp + .json. A kind without a sheet, or whose sheet is not here yet, is drawn by
 * code (monsters.ts, beasts.ts).
 */
import type { MonsterKind } from '../../../../shared/types';
import { MONSTER_FRAMES, type MonsterAnim } from './monsters';
import { PPU, type PixelSprite } from './raster';

interface Sheet {
  ppu: number;
  /** animation → 8 directions × frames: x, y, w, h, foot x, y, head x, y, striking hand x, y, visible eyes. */
  cells: Record<MonsterAnim, number[][]>;
}
const DATA = import.meta.glob('../../figures/monsters/*.json', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const PICTURES = import.meta.glob('../../figures/monsters/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const kindOf = (path: string): string => /([^/]+)\.\w+$/.exec(path)![1]!;
const URLS = new Map(Object.entries(DATA).map(([k, u]) => [kindOf(k), [u, PICTURES[k.replace(/json$/, 'webp')]!] as const]));
const loaded = new Map<string, { sheet: Sheet; im: ImageBitmap } | null>();

/** Is the 3D figure of this kind ready? Starts loading it the first time. */
export function monsterFigure(kind: MonsterKind): boolean {
  const f = loaded.get(kind);
  if (f !== undefined) return !!f;
  const urls = URLS.get(kind);
  loaded.set(kind, null);
  if (urls)
    void Promise.all([
      fetch(urls[0]).then((r) => r.json() as Promise<Sheet>),
      fetch(urls[1])
        .then((r) => r.blob())
        .then((b) => createImageBitmap(b)),
    ])
      .then(([sheet, im]) => loaded.set(kind, { sheet, im }))
      .catch(() => undefined);
  return false;
}

const PAD = 5;
const EYE = '255,196,72';
/** One frame. ink: colour of the outline of elites and champions ('' = a thin dark one). */
export function buildMonsterFigure(kind: MonsterKind, dir: number, anim: MonsterAnim, frame: number, ink: string): PixelSprite {
  const { sheet, im } = loaded.get(kind)!;
  const [x, y, w, h, ox, oy, hx, hy, tx, ty, ...eyes] = sheet.cells[anim][dir * MONSTER_FRAMES[anim] + frame] as [number, number, number, number, number, number, number, number, number, number, ...number[]];
  const res = sheet.ppu / PPU;
  const W = w + PAD * 2;
  const H = h + PAD * 2;
  const edge = document.createElement('canvas');
  edge.width = W;
  edge.height = H;
  const e = edge.getContext('2d')!;
  e.drawImage(im, x, y, w, h, PAD, PAD, w, h);
  e.globalCompositeOperation = 'source-in';
  e.fillStyle = ink || '#17100e';
  e.fillRect(0, 0, W, H);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = (ink ? 1.3 : 0.6) * res;
  g.globalAlpha = ink ? 1 : 0.55;
  for (let i = 0; i < 8; i++) g.drawImage(edge, Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
  g.globalAlpha = 1;
  g.drawImage(im, x, y, w, h, PAD, PAD, w, h);
  const glow: number[] = [];
  const glowRgb: string[] = [];
  if (anim !== 'death')
    for (let i = 0; i < eyes.length; i += 2) {
      glow.push(eyes[i]! + PAD, eyes[i + 1]! + PAD, 1.3 * res);
      glowRgb.push(EYE);
    }
  return { c, w: W, h: H, ox: ox + PAD, oy: oy + PAD, glow, glowRgb, res, area: W * H, pts: { head: [hx + PAD, hy + PAD], hit: [tx + PAD, ty + PAD] } };
}
