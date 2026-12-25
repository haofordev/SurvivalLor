/** Materials and shared shapes of the twelve peoples' outdoor things (cityDecor.ts, monuments.ts, layerObjects.ts). */
import type { ArchStyle } from '../../../../shared/races';
import { css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB } from '../zonePalette';
import { EXT_RES, blotches, type V3 } from './exteriorKit';
import type { FigureLook, OKit } from './objectKit';

export interface DecorLook {
  stone: RGB;
  trim: RGB;
  wood: RGB;
  cloth: RGB;
  cloth2: RGB;
  metal: RGB;
  /** Leaves, coral, moss: whatever grows there. */
  leaf: RGB;
  bloom: string[];
  /** Colour of lamps and fires. */
  glow: string;
  /** Lamps burn with fire (else they shine). */
  fire: boolean;
  water: RGB;
  face: 'block' | 'wood' | 'scrap' | 'facet' | 'sand' | 'crack' | 'arch' | 'shell' | 'marble';
  /** Emblem over gates and on banners, −0.5..0.5. */
  mark: string;
}

export const GOLD: RGB = [222, 178, 74];
export const BRONZE: RGB = [178, 120, 62];
export const IRON: RGB = [82, 86, 98];

export const DLOOK: Record<ArchStyle, DecorLook> = {
  human: { stone: [158, 150, 138], trim: [120, 112, 102], wood: [132, 92, 56], cloth: [178, 48, 44], cloth2: [240, 226, 196], metal: IRON, leaf: [92, 142, 58], bloom: ['#f2d24a', '#e86a6a', '#f6f2ea'], glow: '255,205,110', fire: true, water: [84, 156, 196], face: 'block',
    mark: 'M-.34 -.3L-.34 .1L-.2 .1L-.2 0L-.07 0L-.07 .34L.07 .34L.07 0L.2 0L.2 .1L.34 .1L.34 -.3L.1 -.3L.1 -.1Q0 .02 -.1 -.1L-.1 -.3Z' },
  treehouse: { stone: [142, 150, 122], trim: [96, 116, 76], wood: [112, 80, 52], cloth: [58, 128, 82], cloth2: [228, 210, 130], metal: GOLD, leaf: [96, 158, 62], bloom: ['#fff2a8', '#ffc4e4', '#e8f4ff'], glow: '206,255,150', fire: false, water: [96, 190, 176], face: 'wood',
    mark: 'M0 -.42Q.4 -.05 0 .44Q-.4 -.05 0 -.42ZM-.02 -.36L-.02 .3L.02 .3L.02 -.36Z' },
  dwarfhall: { stone: [118, 110, 106], trim: [84, 78, 78], wood: [104, 72, 48], cloth: [150, 74, 34], cloth2: [226, 182, 92], metal: BRONZE, leaf: [104, 112, 78], bloom: ['#ffbe5a', '#d8743a'], glow: '255,164,72', fire: true, water: [92, 150, 176], face: 'block',
    mark: 'M-.3 .1L.3 .1L.3 .38L-.3 .38ZM-.06 -.42L.06 -.42L.06 .1L-.06 .1Z' },
  burrow: { stone: [126, 98, 70], trim: [92, 66, 46], wood: [128, 90, 56], cloth: [206, 140, 40], cloth2: [70, 128, 116], metal: [152, 96, 62], leaf: [116, 134, 58], bloom: ['#ffb24a', '#7ef0c8', '#e8dcb0'], glow: '170,255,150', fire: false, water: [96, 140, 110], face: 'scrap',
    mark: 'M-.08 .42L.08 .42L.12 .28L.28 .32L.36 .18L.26 .06L.4 -.02L.36 -.18L.2 -.18L.18 -.34L.02 -.4L-.1 -.28L-.26 -.34L-.36 -.2L-.28 -.06L-.4 .06L-.34 .22L-.18 .22ZM0 .14A.14 .14 0 1 0 0 -.14A.14 .14 0 1 0 0 .14Z' },
  crystal: { stone: [148, 178, 200], trim: [104, 136, 172], wood: [132, 140, 168], cloth: [148, 110, 208], cloth2: [206, 244, 250], metal: [170, 200, 220], leaf: [84, 190, 176], bloom: ['#9af4ff', '#e8a8ff', '#d8fff4'], glow: '140,236,255', fire: false, water: [92, 214, 226], face: 'facet',
    mark: 'M0 -.44L-.26 -.02L-.12 .4L.14 .4L.28 .02ZM0 -.36L-.02 .34L.04 .34Z' },
  dragonstone: { stone: [166, 104, 78], trim: [116, 66, 52], wood: [118, 70, 46], cloth: [160, 36, 28], cloth2: [240, 190, 80], metal: GOLD, leaf: [142, 142, 66], bloom: ['#ff9a4a', '#ffe28a'], glow: '255,146,60', fire: true, water: [96, 178, 204], face: 'block',
    mark: 'M-.06 -.42Q-.36 -.2 -.26 .1L-.4 .34L-.12 .22Q0 .3 .12 .22L.4 .34L.26 .1Q.36 -.2 .06 -.42L0 -.3ZM-.18 .06L-.04 -.02L-.08 .08ZM.18 .06L.04 -.02L.08 .08Z' },
  crypt: { stone: [122, 126, 140], trim: [84, 88, 106], wood: [92, 78, 74], cloth: [66, 78, 106], cloth2: [196, 206, 200], metal: [96, 104, 116], leaf: [112, 120, 92], bloom: ['#8af0d8', '#d8e8e0'], glow: '130,244,216', fire: true, water: [104, 196, 188], face: 'block',
    mark: 'M-.28 .1Q-.28 .42 0 .42Q.28 .42 .28 .1Q.28 -.06 .16 -.1L.14 -.34L-.14 -.34L-.16 -.1Q-.28 -.06 -.28 .1ZM-.18 .08A.08 .09 0 1 0 -.02 .08A.08 .09 0 1 0 -.18 .08ZM.02 .08A.08 .09 0 1 0 .18 .08A.08 .09 0 1 0 .02 .08Z' },
  gothic: { stone: [92, 86, 104], trim: [58, 52, 70], wood: [74, 50, 52], cloth: [134, 18, 38], cloth2: [206, 178, 128], metal: [66, 62, 78], leaf: [70, 84, 66], bloom: ['#d02848', '#8a1030', '#f0c8d0'], glow: '255,116,104', fire: true, water: [150, 60, 84], face: 'arch',
    mark: 'M.16 -.4A.42 .42 0 1 0 .16 .4A.32 .32 0 1 1 .16 -.4ZM.1 -.12L.18 .06L.36 .08L.22 .18L.28 .36L.14 .24L.02 .34L.06 .16L-.06 .06L.08 .04Z' },
  infernal: { stone: [74, 54, 62], trim: [48, 32, 42], wood: [70, 38, 40], cloth: [120, 22, 58], cloth2: [232, 128, 54], metal: [132, 88, 70], leaf: [112, 42, 52], bloom: ['#ff5a3a', '#c040c0'], glow: '255,104,52', fire: true, water: [230, 92, 40], face: 'crack',
    mark: 'M0 .42L.12 .1L.4 .34L.26 0L.36 -.3L.08 -.16L0 -.44L-.08 -.16L-.36 -.3L-.26 0L-.4 .34L-.12 .1Z' },
  serpent: { stone: [202, 166, 116], trim: [74, 146, 116], wood: [138, 96, 58], cloth: [34, 126, 104], cloth2: [240, 200, 96], metal: GOLD, leaf: [98, 142, 62], bloom: ['#e05aa8', '#ffd45a', '#b47cff'], glow: '190,255,120', fire: true, water: [86, 196, 166], face: 'sand',
    mark: 'M.26 .3Q.1 .46 -.12 .38Q-.36 .26 -.16 .08Q.02 -.02 .1 -.1Q.16 -.24 -.06 -.24Q-.2 -.22 -.3 -.1L-.34 -.28Q-.18 -.42 .06 -.4Q.36 -.34 .28 -.08Q.2 .08 -.04 .16Q-.12 .22 -.02 .26Q.1 .28 .18 .18Z' },
  coral: { stone: [196, 208, 208], trim: [120, 172, 184], wood: [150, 126, 104], cloth: [36, 128, 158], cloth2: [250, 214, 190], metal: [224, 190, 110], leaf: [232, 112, 104], bloom: ['#ff8a6a', '#ffcf5a', '#e07ad0'], glow: '150,232,255', fire: false, water: [120, 214, 232], face: 'shell',
    mark: 'M-.05 -.42L.05 -.42L.05 .02L.2 .04L.2 .28L.14 .28L.24 .44L.34 .28L.28 .28L.28 -.06L.05 -.1L.05 .3L.1 .3L0 .46L-.1 .3L-.05 .3L-.05 -.1L-.28 -.06L-.28 .28L-.34 .28L-.24 .44L-.14 .28L-.2 .28L-.2 .04L-.05 .02Z' },
  divine: { stone: [232, 226, 214], trim: [206, 190, 158], wood: [196, 168, 122], cloth: [246, 240, 226], cloth2: [226, 180, 74], metal: GOLD, leaf: [150, 190, 104], bloom: ['#ffffff', '#ffe07a', '#ffd0e8'], glow: '255,238,170', fire: false, water: [150, 218, 238], face: 'marble',
    mark: 'M0 .2A.2 .2 0 1 0 0 -.2A.2 .2 0 1 0 0 .2ZM-.04 .26L.04 .26L0 .46ZM-.04 -.26L.04 -.26L0 -.46ZM.26 -.04L.26 .04L.46 0ZM-.26 -.04L-.26 .04L-.46 0ZM.16 .21L.21 .16L.32 .32ZM-.16 .21L-.21 .16L-.32 .32ZM.16 -.21L.21 -.16L.32 -.32ZM-.16 -.21L-.21 -.16L-.32 -.32Z' },
};

/** The statue of a people (v 0..3: guard, sage, founder, craftsman). */
export function statueLook(style: ArchStyle, v: number): FigureLook {
  const T: Record<ArchStyle, FigureLook[]> = {
    human: [{ body: 'armor', head: 'helm', hold: 'sword', cape: true }, { body: 'robe', head: 'bare', beard: true, hold: 'book' }, { body: 'dress', head: 'crown', hold: 'orb' }, { body: 'armor', head: 'bare', hold: 'hammer' }],
    treehouse: [{ body: 'robe', head: 'long', ears: true, hold: 'bow' }, { body: 'dress', head: 'long', ears: true, hold: 'staff' }, { body: 'dress', head: 'crown', ears: true, hold: 'bowl' }, { body: 'armor', head: 'long', ears: true, hold: 'spear', cape: true }],
    dwarfhall: [{ body: 'armor', head: 'helm', beard: true, hold: 'hammer' }, { body: 'robe', head: 'bare', beard: true, hold: 'book' }, { body: 'armor', head: 'crown', beard: true, hold: 'hammer', cape: true }, { body: 'armor', head: 'helm', beard: true, hold: 'spear', shield: true }],
    burrow: [{ body: 'armor', head: 'helm', ears: true, hold: 'spear' }, { body: 'robe', head: 'hood', ears: true, hold: 'lantern' }, { body: 'robe', head: 'crown', ears: true, hold: 'orb' }, { body: 'armor', head: 'bare', ears: true, hold: 'hammer' }],
    crystal: [{ body: 'dress', head: 'long', hold: 'orb' }, { body: 'robe', head: 'long', hold: 'staff' }, { body: 'dress', head: 'crown', hold: 'bowl' }, { body: 'dress', head: 'long', hold: 'lantern' }],
    dragonstone: [{ body: 'armor', head: 'bare', horns: true, wings: 'bat', hold: 'sword' }, { body: 'robe', head: 'long', horns: true, hold: 'staff' }, { body: 'armor', head: 'crown', horns: true, wings: 'bat', hold: 'spear' }, { body: 'armor', head: 'bare', horns: true, hold: 'spear', shield: true }],
    crypt: [{ body: 'armor', head: 'skull', hold: 'sword', cape: true }, { body: 'robe', head: 'hood', hold: 'lantern' }, { body: 'robe', head: 'skull', hold: 'staff' }, { body: 'dress', head: 'hood', hold: 'bowl' }],
    gothic: [{ body: 'armor', head: 'long', wings: 'bat', hold: 'sword' }, { body: 'dress', head: 'long', hold: 'bowl', cape: true }, { body: 'robe', head: 'crown', cape: true, hold: 'sword' }, { body: 'dress', head: 'hood', wings: 'bat', hold: 'none' }],
    infernal: [{ body: 'armor', head: 'bare', horns: true, hold: 'trident', cape: true }, { body: 'robe', head: 'long', horns: true, hold: 'book' }, { body: 'dress', head: 'crown', horns: true, wings: 'bat', hold: 'orb' }, { body: 'robe', head: 'hood', horns: true, hold: 'scales' }],
    serpent: [{ body: 'tail', head: 'helm', hold: 'spear', shield: true }, { body: 'tail', head: 'long', hold: 'bowl' }, { body: 'tail', head: 'crown', hold: 'staff' }, { body: 'tail', head: 'long', hold: 'orb' }],
    coral: [{ body: 'armor', head: 'helm', hold: 'trident', cape: true }, { body: 'tail', head: 'long', hold: 'orb' }, { body: 'robe', head: 'crown', beard: true, hold: 'trident' }, { body: 'dress', head: 'long', hold: 'bowl' }],
    divine: [{ body: 'armor', head: 'helm', wings: 'feather', hold: 'sword' }, { body: 'dress', head: 'long', wings: 'feather', hold: 'bowl' }, { body: 'robe', head: 'sun', wings: 'feather', hold: 'staff' }, { body: 'dress', head: 'hood', wings: 'feather', hold: 'scales' }],
  };
  return T[style][((v % 4) + 4) % 4];
}
/** Size of a statue figure against a human one. */
export const statueScale: Partial<Record<ArchStyle, number>> = { dwarfhall: 0.84, burrow: 0.82, dragonstone: 1.08, divine: 1.08 };

/** Wall face of a style over 0..w × 0..h; rows line up between neighbouring tiles. */
export function skin(k: OKit, L: DecorLook, col = L.stone): (w: number, h: number) => void {
  return (w, h) => {
    const { g, r } = k;
    const base = (c: RGB): void => {
      g.fillStyle = css(c);
      g.fillRect(-0.02, -0.02, w + 0.04, h + 0.04);
    };
    const rows = (rh: number, bw: number, round: number, gap: number, joint: RGB): void => {
      base(joint);
      for (let i = 0; i * rh < h; i++) {
        for (let x = i % 2 ? -bw / 2 : 0; x < w; x += bw) {
          const t = r();
          const c = t > 0.5 ? lighter(col, (t - 0.5) * 0.34) : darker(col, (0.5 - t) * 0.4);
          g.fillStyle = css(c);
          g.beginPath();
          g.roundRect(x + gap, i * rh + gap, bw - gap * 2, rh - gap * 2, round);
          g.fill();
          g.fillStyle = css(lighter(c, 0.4), 0.4);
          g.fillRect(x + gap * 2, (i + 1) * rh - gap - 0.02, bw - gap * 4, 0.016);
          g.fillStyle = css(darker(c, 0.5), 0.35);
          g.fillRect(x + gap, i * rh + gap, bw - gap * 2, 0.018);
        }
      }
    };
    switch (L.face) {
      case 'wood': {
        // a living palisade: trunks grown together, bark and moss
        base(darker(L.wood, 0.55));
        const n = Math.max(1, Math.round(w / 0.17));
        for (let i = 0; i < n; i++) {
          const x = (i * w) / n;
          const c = lighter(L.wood, r() * 0.18);
          const gr = g.createLinearGradient(x, 0, x + w / n, 0);
          gr.addColorStop(0, css(darker(c, 0.35)));
          gr.addColorStop(0.35, css(lighter(c, 0.16)));
          gr.addColorStop(1, css(darker(c, 0.55)));
          g.fillStyle = gr;
          g.fillRect(x, 0, w / n - 0.006, h);
          for (let j = 0; j < 4; j++) {
            g.fillStyle = css(darker(c, 0.5), 0.5);
            g.fillRect(x + r() * 0.12, r() * h, 0.012, 0.1 + r() * 0.3);
          }
        }
        blotches(k, 0, 0, w, h * 0.45, L.leaf, 0.75, 7);
        break;
      }
      case 'scrap': {
        base(darker(L.wood, 0.5));
        for (let i = 0; i < 9; i++) {
          const metal = r() > 0.45;
          const c = metal ? mixRgb(L.metal, [120, 116, 110], r() * 0.8) : lighter(L.wood, r() * 0.2);
          const [pw, ph] = metal ? [0.3 + r() * 0.25, 0.35 + r() * 0.35] : [0.16, 0.7 + r() * 0.5];
          const [x, y] = [((i % 4) / 4) * w + (r() - 0.5) * 0.1, i < 4 ? 0 : (h - ph) * (0.4 + r() * 0.6)];
          g.save();
          g.translate(x, y);
          g.rotate((r() - 0.5) * 0.12);
          g.fillStyle = css(darker(c, 0.5));
          g.fillRect(-0.012, -0.02, pw + 0.024, ph + 0.03);
          g.fillStyle = css(c);
          g.fillRect(0, 0, pw, ph);
          if (metal) {
            for (let q = 0.05; q < pw; q += 0.08) {
              g.fillStyle = css(darker(c, 0.35), 0.4);
              g.fillRect(q, 0, 0.022, ph);
            }
            g.fillStyle = css(lighter(c, 0.5));
            for (const [a, b] of [[0.03, 0.03], [pw - 0.05, 0.03], [0.03, ph - 0.05], [pw - 0.05, ph - 0.05]]) g.fillRect(a, b, 0.025, 0.025);
          } else {
            g.fillStyle = css(darker(c, 0.4), 0.5);
            g.fillRect(pw * 0.5, 0, 0.012, ph);
          }
          g.restore();
        }
        blotches(k, 0, 0, w, h, [130, 66, 34], 0.45, 4);
        break;
      }
      case 'facet': {
        base(col);
        for (let i = 0; i < 9; i++) {
          const [x, y, q] = [r() * w, r() * h, 0.15 + r() * 0.3];
          const c = r() > 0.5 ? lighter(col, 0.16 + r() * 0.3) : darker(col, 0.12 + r() * 0.24);
          g.fillStyle = css(c, 0.8);
          g.beginPath();
          g.moveTo(x, y + q);
          g.lineTo(x + q * 0.7, y + q * 0.1);
          g.lineTo(x + q * 0.1, y - q * 0.8);
          g.lineTo(x - q * 0.6, y - q * 0.1);
          g.fill();
          g.strokeStyle = css(lighter(col, 0.7), 0.4);
          g.lineWidth = 0.01;
          g.stroke();
        }
        break;
      }
      case 'crack': {
        rows(0.36, 0.5, 0.01, 0.01, darker(col, 0.6));
        for (let i = 0; i < 2; i++) {
          let [x, y] = [r() * w, h * (0.25 + r() * 0.6)];
          let d = `M${x} ${y}`;
          for (let j = 0; j < 5; j++) {
            x += (r() - 0.5) * 0.24;
            y -= 0.05 + r() * 0.13;
            if (y < 0) break;
            d += `L${x} ${y}`;
          }
          k.emit(d, L.glow, 0.28, 0.055);
          k.emit(d, '255,208,140', 0.9, 0.016);
        }
        break;
      }
      case 'arch': {
        rows(0.24, 0.42, 0.01, 0.009, darker(col, 0.55));
        const n = Math.max(1, Math.round(w / 0.5));
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) * w) / n;
          const q = (w / n) * 0.3;
          const d = `M${x - q} ${h * 0.18}L${x - q} ${h * 0.6}Q${x - q} ${h * 0.78} ${x} ${h * 0.9}Q${x + q} ${h * 0.78} ${x + q} ${h * 0.6}L${x + q} ${h * 0.18}Z`;
          k.fill(d, css(darker(col, 0.6), 0.8));
          k.ink(d, css(lighter(col, 0.2)), 0.03);
        }
        break;
      }
      case 'sand': {
        rows(0.3, 0.62, 0.02, 0.009, darker(col, 0.36));
        // the green wave that runs along every wall
        g.fillStyle = css(L.trim);
        g.fillRect(0, h * 0.6, w, 0.2);
        k.ink([...Array(Math.ceil(w / 0.25) + 1).keys()].map((i) => `M${i * 0.25 - 0.125} ${h * 0.6 + 0.1}q.0625 .1 .125 0t.125 0`).join(''), css(GOLD), 0.03);
        g.fillStyle = css(lighter(col, 0.35));
        g.fillRect(0, h * 0.6 - 0.03, w, 0.03);
        g.fillRect(0, h * 0.6 + 0.2, w, 0.03);
        break;
      }
      case 'shell': {
        base(col);
        const n = Math.max(1, Math.round(w / 0.25));
        for (let j = Math.ceil(h / 0.18); j >= 0; j--) {
          for (let i = -1; i <= n; i++) {
            const x = ((i + (j % 2) * 0.5 + 0.5) * w) / n;
            const c = r() > 0.5 ? lighter(col, r() * 0.25) : mixRgb(col, L.trim, r() * 0.35);
            g.fillStyle = css(c);
            g.beginPath();
            g.arc(x, j * 0.18 + 0.12, w / n / 1.8, 0, 7);
            g.fill();
            g.strokeStyle = css(darker(L.trim, 0.25), 0.5);
            g.lineWidth = 0.012;
            g.stroke();
          }
        }
        blotches(k, 0, 0, w, h * 0.4, L.leaf, 0.4, 4);
        break;
      }
      case 'marble': {
        rows(0.42, 1, 0.01, 0.006, darker(col, 0.26));
        for (let i = 0; i < 4; i++) k.ink(`M${r() * w} ${r() * h}q.1 .05 .16 -.04t.2 .06`, css([150, 150, 176], 0.35), 0.01);
        g.fillStyle = css(GOLD);
        g.fillRect(0, h - 0.1, w, 0.045);
        g.fillStyle = css(lighter(GOLD, 0.5));
        g.fillRect(0, h - 0.07, w, 0.012);
        break;
      }
      default:
        rows(0.25, 0.5, 0.025, 0.011, darker(col, 0.46));
        blotches(k, 0, 0, w, h * 0.35, L.leaf, 0.3, 3);
        if (L.metal === BRONZE) {
          g.fillStyle = css(BRONZE);
          g.fillRect(0, h - 0.22, w, 0.1);
          g.fillStyle = css(lighter(BRONZE, 0.45));
          g.fillRect(0, h - 0.14, w, 0.018);
          for (let x = 0.125; x < w; x += 0.25) g.fillRect(x - 0.02, h - 0.19, 0.04, 0.04);
        }
    }
    const lo = g.createLinearGradient(0, 0, 0, 0.5);
    lo.addColorStop(0, 'rgba(22,24,56,0.42)');
    lo.addColorStop(1, 'rgba(22,24,56,0)');
    g.fillStyle = lo;
    g.fillRect(-0.02, -0.02, w + 0.04, 0.52);
  };
}

/** Box whose sides are painted by `tex`; no edge lines, so tiles join. */
export function block(k: OKit, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, tex: (w: number, h: number) => void, top: RGB): void {
  k.face([[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]], tex);
  k.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], tex);
  k.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], css(top));
  k.tall = Math.max(k.tall, z1);
}

/** A thick ring lying flat (coils, rims). */
export function torus(k: OKit, x: number, y: number, z: number, R: number, t: number, col: RGB, pattern?: RGB): void {
  k.screen();
  const X = k.px(x, y);
  const Y = k.py(x, y, z);
  const q = R * 0.7071 * EXT_RES;
  const w = t * 0.72 * EXT_RES;
  const gr = k.g.createLinearGradient(X - q - w, 0, X + q + w, 0);
  gr.addColorStop(0, css(col));
  gr.addColorStop(0.3, css(lighter(col, 0.22)));
  gr.addColorStop(1, css(darker(col, 0.5)));
  const ring = (g: CanvasRenderingContext2D, c: string | CanvasGradient, lw: number, dy = 0): void => {
    g.strokeStyle = c;
    g.lineWidth = lw;
    g.beginPath();
    g.ellipse(X, Y + dy, q, q / 2, 0, 0, 7);
    g.stroke();
  };
  k.glow.globalCompositeOperation = 'destination-out';
  ring(k.glow, '#000', w);
  k.glow.globalCompositeOperation = 'source-over';
  ring(k.g, css(darker(col, 0.68)), w + 2.4);
  ring(k.g, gr, w);
  ring(k.g, css(darker(col, 0.5), 0.45), w * 0.34, w * 0.3);
  if (pattern) {
    k.g.setLineDash([w * 0.5, w * 0.7]);
    ring(k.g, css(pattern), w * 0.3, -w * 0.05);
    k.g.setLineDash([]);
  }
  ring(k.g, css(lighter(col, 0.55), 0.55), w * 0.14, -w * 0.28);
  k.mark(x, y, z + t / 2, R + t / 2);
}

/** Small flower heads, berries or sparks scattered in a disc. */
export function blossoms(k: OKit, x: number, y: number, z: number, r: number, cols: readonly string[], n: number, size = 0.05, flat = 0.7, glow = ''): void {
  k.screen();
  for (let i = 0; i < n; i++) {
    const a = k.r() * 6.283;
    const d = Math.sqrt(k.r()) * r * 0.72 * EXT_RES;
    const [X, Y] = [k.px(x, y) + Math.cos(a) * d, k.py(x, y, z) + Math.sin(a) * d * flat];
    const q = size * (0.7 + k.r() * 0.6) * EXT_RES;
    const c = cols[Math.floor(k.r() * cols.length)];
    k.g.fillStyle = 'rgba(20,16,40,0.3)';
    k.g.beginPath();
    k.g.arc(X + 1, Y + 1.6, q, 0, 7);
    k.g.fill();
    for (const g of glow ? [k.g, k.glow] : [k.g]) {
      g.fillStyle = c;
      for (let p = 0; p < 5; p++) {
        const b = (p / 5) * 6.283 + i;
        g.beginPath();
        g.arc(X + Math.cos(b) * q * 0.55, Y + Math.sin(b) * q * 0.5, q * 0.52, 0, 7);
        g.fill();
      }
    }
    k.g.fillStyle = 'rgba(255,240,150,0.9)';
    k.g.beginPath();
    k.g.arc(X, Y, q * 0.3, 0, 7);
    k.g.fill();
  }
  if (glow) k.hasGlow = true;
}

/** A pool: water inside a disc at height z, with a light rim and glints. */
export function water(k: OKit, x: number, y: number, z: number, r: number, col: RGB, glow = ''): void {
  k.screen();
  const [X, Y, R] = [k.px(x, y), k.py(x, y, z), r * 0.7071 * EXT_RES];
  for (const g of glow ? [k.g, k.glow] : [k.g]) {
    const gr = g.createRadialGradient(X - R * 0.2, Y + R * 0.15, 0, X, Y, R);
    gr.addColorStop(0, css(lighter(col, 0.35), g === k.g ? 1 : 0.7));
    gr.addColorStop(1, css(darker(col, 0.3), g === k.g ? 1 : 0.35));
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(X, Y, R, R / 2, 0, 0, 7);
    g.fill();
  }
  if (glow) k.hasGlow = true;
  const g = k.g;
  g.save();
  g.beginPath();
  g.ellipse(X, Y, R, R / 2, 0, 0, 7);
  g.clip();
  // shadow of the near rim is hidden, of the far rim falls on the water
  g.strokeStyle = 'rgba(14,20,50,0.4)';
  g.lineWidth = R * 0.14;
  g.beginPath();
  g.ellipse(X, Y + R * 0.03, R, R / 2, 0, Math.PI, Math.PI * 2);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 1.3;
  for (let i = 0; i < 7; i++) {
    const a = k.r() * 6.28;
    const d = Math.sqrt(k.r()) * R * 0.8;
    g.beginPath();
    g.ellipse(X + Math.cos(a) * d, Y + (Math.sin(a) * d) / 2, R * 0.12, R * 0.035, 0, 3.4, 6);
    g.stroke();
  }
  g.restore();
}

/** Round loaf of rubble or ore on top of things. */
export function heap(k: OKit, x: number, y: number, z: number, r: number, cols: readonly RGB[], n: number, size = 0.08): void {
  const list: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = k.r() * 6.283;
    const d = Math.sqrt(k.r()) * r;
    list.push([x + Math.cos(a) * d, y + Math.sin(a) * d, z + (1 - d / r) * r * 0.7]);
  }
  list.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  for (const [a, b, c] of list) {
    const q = size * (0.7 + k.r() * 0.6);
    const col = cols[Math.floor(k.r() * cols.length)];
    k.up(a, b, c, q);
    k.vol('M-1 0L-.8 .9L.1 1.4L.9 .9L1 .1L.2 -.4Z', col, -1, 1, 0.14);
    k.fill('M-.7 .85L.1 1.25L.6 .85L-.1 .6Z', css(lighter(col, 0.35), 0.8));
  }
}

/** A lantern on the current spot: iron frame, coloured glass. */
export function lamp(k: OKit, x: number, y: number, z: number, s: number, frame: RGB, glow: string): void {
  k.halo(x, y, z + s * 0.4, s * 1.9, glow, 0.45);
  k.up(x, y, z, s);
  k.vol('M-.3 0L.3 0L.36 .1L-.36 .1Z', frame, -0.3, 0.3, 0.05);
  k.vol('M-.26 .1L.26 .1L.34 .7L-.34 .7Z', darker(frame, 0.2), -0.3, 0.3, 0.05);
  k.emit('M-.2 .14L-.03 .14L-.03 .66L-.26 .66ZM.2 .14L.03 .14L.03 .66L.26 .66Z', glow);
  k.emit('M-.14 .2L-.05 .2L-.05 .5L-.17 .5Z', '255,255,240', 0.75);
  k.vol('M-.44 .7L.44 .7L.12 1.02L-.12 1.02Z', frame, -0.4, 0.4, 0.05);
  k.ink('M0 1.02L0 1.16', css(darker(frame, 0.4)), 0.08);
  k.mark(x, y, z + s, s * 0.4);
}

export const T = (x: number, y: number, z: number): V3 => [x, y, z];
