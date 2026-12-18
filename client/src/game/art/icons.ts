/**
 * Tiny hand-made pixel icons for status effects and small fx (stars, drops, bubbles, flames, sparkles, reticle,
 * an owl spirit…), drawn from character maps into canvases once. Drawn scaled with the same pixel size as the figures.
 */

type Pal = Record<string, string>;

const cache = new Map<string, HTMLCanvasElement>();

function pix(name: string, rows: string[], pal: Pal): HTMLCanvasElement {
  let c = cache.get(name);
  if (c) return c;
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      const col = pal[ch];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  }
  cache.set(name, c);
  return c;
}

const K = '#1a1020';

export const ICON = {
  star: () =>
    pix('star', ['...k...', '..kyk..', 'kkyYykk', 'kyYYYyk', '.kyyyk.', '.kykyk.', '.kk.kk.'], { k: K, y: '#ffd23f', Y: '#fff6b0' }),
  drop: () => pix('drop', ['..k..', '.krk.', 'krRrk', 'krrrk', '.kkk.'], { k: '#2a0808', r: '#c8282a', R: '#ff8a7a' }),
  bubble: () => pix('bubble', ['.kkk.', 'kgGgk', 'kggGk', 'kgggk', '.kkk.'], { k: '#16300a', g: '#7cd33a', G: '#d8ffb0' }),
  flame0: () => pix('flame0', ['..k...', '.kyk..', '.kyrk.', 'kyYyrk', 'kyYYrk', 'krYyrk', '.krrk.'], { k: '#3a0c00', y: '#ffb02a', Y: '#fff2a0', r: '#e2461a' }),
  flame1: () => pix('flame1', ['...k..', '..kyk.', '.kryk.', 'kryYyk', 'krYYyk', 'kryYrk', '.krrk.'], { k: '#3a0c00', y: '#ffb02a', Y: '#fff2a0', r: '#e2461a' }),
  sparkle: () => pix('sparkle', ['..w..', '..w..', 'wwWww', '..w..', '..w..'], { w: '#b8ffd0', W: '#ffffff' }),
  sparkleGold: () => pix('sparkleG', ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'], { y: '#ffd166', W: '#fffbe0' }),
  leaf: () => pix('leaf', ['...kk', '..kgk', '.kgGk', 'kgGk.', 'kkk..'], { k: '#173a10', g: '#4f9a2e', G: '#9be060' }),
  vine: () => pix('vine', ['.k.', 'kgk', 'kgk', '.kgk', '.kgk', 'kgk.', 'kgk.', 'kGk.'], { k: '#173a10', g: '#3f8a2a', G: '#8fd060' }),
  bang: () => pix('bang', ['kkk', 'kok', 'kok', 'kok', 'kok', 'kkk', 'kok', 'kkk'], { k: '#3a1800', o: '#ff9d3a' }),
  reticle: () =>
    pix('reticle', ['...rrr...', '..r...r..', '.r.....r.', 'r...r...r', 'r..rrr..r', 'r...r...r', '.r.....r.', '..r...r..', '...rrr...'], { r: '#ff4040' }),
  eye: () => pix('eye', ['.kkkkk.', 'kwwbwwk', 'kwbBbwk', 'kwwbwwk', '.kkkkk.'], { k: '#3a2a00', w: '#fff6c0', b: '#ffd23f', B: '#1a1020' }),
  shield: () => pix('shield', ['kkkkk', 'kbBbk', 'kbBbk', 'kbbbk', '.kbk.', '..k..'], { k: '#0e2040', b: '#7ab8ff', B: '#e0f0ff' }),
  owl: () =>
    pix('owl', ['k.....k', 'kk...kk', 'kwwkwwk', 'kwekewk', 'kbbybbk', '.kbbbk.', '.kBBBk.', '..k.k..'], {
      k: '#1c3a3a', w: '#e8fff8', e: '#1a1020', b: '#8fe0d0', y: '#ffd23f', B: '#c8fff0',
    }),
  skull: () => pix('skull', ['.kkk.', 'kwwwk', 'kekek', 'kwwwk', '.kwk.'], { k: '#1a1020', w: '#e8e0d0', e: '#7a2aff' }),
  ember: () => pix('ember', ['oy', 'yo'], { o: '#ff8a2a', y: '#ffe08a' }),
};

export type IconName = keyof typeof ICON;
