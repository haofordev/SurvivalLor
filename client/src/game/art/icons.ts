/**
 * Tiny hand-made pixel icons for status effects and small fx (stars, drops, bubbles, flames, sparkles, reticle,
 * an owl spirit…), drawn from character maps into canvases once. Drawn scaled with the same pixel size as the figures.
 */

import type { ItemId } from '../../../../shared/index';
import { eqItemIcon } from './eqIcons';

type Pal = Record<string, string>;

const cache = new Map<string, HTMLCanvasElement>();

export function pix(name: string, rows: string[], pal: Pal): HTMLCanvasElement {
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
  arrowDown: () => pix('arrowDown', ['.kkk.', '.kpk.', 'kkpkk', 'kpPpk', '.kpk.', '..k..'], { k: '#24103a', p: '#c08ad8', P: '#f0d0ff' }),
  ember: () => pix('ember', ['oy', 'yo'], { o: '#ff8a2a', y: '#ffe08a' }),
  /** Round B class statuses: Đào sâu (gather_boost) golden pickaxe, Tẩm độc (venom_blade) dagger and green drops. */
  pickGold: () =>
    pix('pickGold', ['.kkkkk.', 'kyYYYyk', 'k..w..k', '...w...', '...w...', '...w...'], { k: '#3a2400', y: '#e0a020', Y: '#fff0a0', w: '#8a5a32' }),
  venomBlade: () =>
    pix('venomBlade', ['....k', '...kg', '..kgk', '.kgk.', 'kgk..', 'bk...'], { k: '#10300a', g: '#9be050', b: '#5a3a20' }),
  venomDrop: () => pix('venomDrop', ['.k.', 'kgk', 'kGk', '.k.'], { k: '#10300a', g: '#7cd33a', G: '#d8ffb0' }),
  /** Sleep "Z" (survival 2026-12-18). */
  zee: () => pix('zee', ['kkkkkk.', 'kwwwwwk', 'kkkkwk.', '..kwk..', '.kwkkkk', 'kwwwwwk', '.kkkkkk'], { k: '#1a2040', w: '#e8f0ff' }),
};

export type IconName = keyof typeof ICON;

// ---------------------------------------------------------------- item icons (survival 2026-12-18)


const BOTTLE = ['...kkkk...', '...kcck...', '...kkkk...', '...kwgk...', '..kwggLk..', '.kwLLLLLk.', '.kwLLLLLk.', '.kLLLLLLk.', '.kLLLLLDk.', '.kLLLLLDk.', '.kDLLLDDk.', '..kkkkkk..'];
const PILE = ['............', '............', '.....kk.....', '....kaak....', '...kaAaak...', '..kaAaabak..', '.kaabaaAaak.', 'kaaaaabaaaak', 'kbaaAaaaabak', '.kkkkkkkkkk.'];
const POUCH = ['....krk.....', '...kkrkk....', '...kbbbk....', '..kbBbbbk...', '.kbBbbbbbk..', '.kbbbbbbbk..', '.kbbbbbbbk..', '..kkkkkkk.s.', '.........s.s'];
const FISH = ['............', '............', '....kkkk...k', '..kkFFFFk.kk', '.kFeFFFFFkFk', 'kFFFFFFFFFFk', 'kFFFFFFFFkFk', '.kBBBBBBk.kk', '..kkkkkk...k'];
const BOWL = ['............', '..s..s......', '...s..s.....', '.kkkkkkkkkk.', 'kSSaSSbSSSSk', 'kwSSSSSaSSwk', '.kwwwwwwwwk.', '..kwWwwwwk..', '...kkkkkk...'];
const CLOAK = ['...kkkkkk...', '..kffffffk..', '.kbbkffkbbk.', '.kbbbkkbbbk.', 'kbbbbkkbbbbk', 'kbbbbkkbbbbk', 'kbbbbkkbbbbk', 'kbbbbkkbbbbk', 'kbbbbkkbbbbk', '.kkkkkkkkkk.'];
const POTATO = ['............', '...kkkkk....', '..kpppPpk...', '.kpPpppppk..', 'kppppdppppk.', 'kpdppppPppk.', 'kppppppppdk.', '.kpppdpppk..', '..kkkkkkk...'];

const bottle = (name: string, L: string, D: string) => () => pix(name, BOTTLE, { k: K, c: '#a8743a', w: '#ffffff', g: '#cfe6ee', L, D });

const ITEM_ICON: Partial<Record<ItemId, () => HTMLCanvasElement>> = {
  empty_bottle: bottle('i_bottle', 'rgba(214,236,244,0.45)', 'rgba(156,192,204,0.6)'),
  water_dirty: bottle('i_wdirty', '#9a8a4a', '#6e5f2e'),
  water_filtered: bottle('i_wfilt', '#9fd4f0', '#6eaed6'),
  water: bottle('i_water', '#3d8ee0', '#2a64b0'),
  water_pure: () => pix('i_wpure', BOTTLE.map((r, i) => (i === 6 ? '.kwLLWLLk.' : r)), { k: K, c: '#a8743a', w: '#ffffff', g: '#e6faff', L: '#c8f8ff', D: '#6fe0f0', W: '#ffffff' }),
  sand: () => pix('i_sand', PILE, { k: '#5a4a20', a: '#e0cf8f', A: '#f4e8b8', b: '#c4ae6a' }),
  gravel: () => pix('i_gravel', PILE, { k: '#2a2830', a: '#8a8478', A: '#b0aaa0', b: '#5a564e' }),
  clay: () => pix('i_clay', PILE, { k: '#3a1a0a', a: '#b06a44', A: '#d08a62', b: '#84492c' }),
  charcoal: () => pix('i_charcoal', PILE, { k: '#000000', a: '#3a3434', A: '#6a6262', b: '#1e1a1a' }),
  fertilizer: () => pix('i_fert', PILE, { k: '#1a1008', a: '#5a3e22', A: '#7a5a34', b: '#6a9a3a' }),
  cloth: () =>
    pix('i_cloth', ['............', '..kkkkkkkk..', '.kwwwwwwwwk.', '.kWWWWWWWWk.', '.kwwwwwwwwk.', '.kkkkkkkkkk.', '.kwwwwwwwwk.', '.kWWWWWWWWk.', '.kwwwwwwwwk.', '.kkkkkkkkkk.'], { k: K, w: '#e2d6b8', W: '#c4b48e' }),
  herb: () =>
    pix('i_herb', ['.....k......', '....kgk.....', '...kgGgk.k..', '...kgGgkkgk.', '.k..kgkgGgk.', 'kgk.kgkkgk..', 'kGgkkgk.k...', '.kgGkgk.....', '..kkkgk.....', '....kgk.....', '....kgk.....', '.....k......'], { k: '#123010', g: '#4f9a3a', G: '#9be060' }),
  hide: () =>
    pix('i_hide', ['.k........k.', 'kbk.kkkk.kbk', '.kbkbbbbkbk.', '..kbbBbbbk..', '..kbBbbbbk..', '.kbbbbbbBbk.', 'kbbbBbbbbbbk', '.kbbbbbbbbk.', '..kbbbbbbk..', '.kbkbbbbkbk.', 'kbk.kkkk.kbk', '.k........k.'], { k: '#2a1608', b: '#a8703e', B: '#c89060' }),
  bone: () =>
    pix('i_bone', ['.kk.........', 'kwwk........', 'kwWwk.......', '.kwWwk......', '..kwWwk.....', '...kwWwk....', '....kwWwk...', '.....kwWwk..', '......kwWwk.', '.......kwwWk', '........kwwk', '.........kk.'], { k: '#3a3020', w: '#e6e0cc', W: '#b8ae94' }),
  fish_raw: () => pix('i_fishraw', FISH, { k: K, F: '#8aa8b8', B: '#d8e4ea', e: '#1a1020' }),
  fish_cooked: () => pix('i_fishcook', FISH, { k: K, F: '#b8783a', B: '#e8b878', e: '#1a1020' }),
  smoked_fish: () => pix('i_fishsmoke', FISH, { k: K, F: '#a8562a', B: '#d0904a', e: '#1a1020' }),
  dried_meat: () =>
    pix('i_dried', ['............', '.........kk.', '.......kkmk.', '.....kkmmmk.', '...kkmmMmk..', '.kkmmMmmk...', 'kmmmMmmk....', 'kmMmmkk.....', 'kmmkk.......', '.kk.........'], { k: '#2a1008', m: '#7a4228', M: '#a86a44' }),
  mushroom: () =>
    pix('i_mush', ['....kkkk....', '..kkrrrrkk..', '.krrwrrrwrk.', 'krrrrrrwrrrk', 'krwrrrrrrrrk', '.kkkkkkkkkk.', '....kssk....', '....kssk....', '....kssk....', '...kssssk...', '...kkkkkk...'], { k: K, r: '#c8382c', w: '#fff8ee', s: '#efe4cc' }),
  carrot: () =>
    pix('i_carrot', ['.....g.g....', '....gkgkg...', '.....kgk....', '....kook....', '....kOok....', '...kooOk....', '...kOook....', '....koOk....', '....kook....', '.....kok....', '.....kk.....'], { k: '#3a1a00', g: '#5fae3a', o: '#f08a24', O: '#ffb060' }),
  potato: () => pix('i_potato', POTATO, { k: '#3a2410', p: '#c8a064', P: '#e8c890', d: '#8a6a3a' }),
  baked_potato: () => pix('i_bpotato', POTATO, { k: '#2a1408', p: '#a8642a', P: '#c8844a', d: '#ffd84a' }),
  vegetable_soup: () => pix('i_vsoup', BOWL, { k: K, s: 'rgba(255,255,255,0.7)', S: '#7aa03a', a: '#f08a24', b: '#e8d070', w: '#d8c8a8', W: '#b8a888' }),
  fish_stew: () => pix('i_fstew', BOWL, { k: K, s: 'rgba(255,255,255,0.7)', S: '#e0903a', a: '#f4f0e8', b: '#5fae3a', w: '#d8c8a8', W: '#b8a888' }),
  spoiled_food: () =>
    pix('i_spoiled', ['..f.....f...', '...f...f....', '............', '...kkkkk....', '..kgGggGk...', '.kggyggggk..', 'kgGgggyGggk.', 'kggggggggGk.', '.kkkkkkkkk..'], { k: '#1a1a08', f: '#2a2a2a', g: '#7a8a3a', G: '#5a6a2a', y: '#c8c84a' }),
  carrot_seed: () => pix('i_cseed', POUCH, { k: K, r: '#c8382c', b: '#c8a878', B: '#e8cca0', s: '#f08a24' }),
  potato_seed: () => pix('i_pseed', POUCH, { k: K, r: '#c8382c', b: '#a88a5a', B: '#c8aa78', s: '#c8a064' }),
  herb_seed: () => pix('i_hseed', POUCH, { k: K, r: '#c8382c', b: '#8aa860', B: '#aac880', s: '#4f9a3a' }),
  herbal_medicine: () =>
    pix('i_hmed', ['...s..s.....', '....s..s....', '.kkkkkkkk...', '.kGgGggGkkk.', '.kwwwwwwk.k.', '.kwwwwwwkkk.', '.kwwwwwwk...', '..kwwwwk....', '..kkkkkk....'], { k: K, s: 'rgba(255,255,255,0.7)', g: '#5fae3a', G: '#9be060', w: '#e8e2d0' }),
  antiseptic: () =>
    pix('i_antisep', ['....kkk.....', '....kck.....', '...kkkkk....', '..kgggggk...', '..kwwRwwk...', '..kwRRRwk...', '..kwwRwwk...', '..kgggggk...', '..kkkkkkk...'], { k: K, c: '#5a5f68', g: '#b8e0f0', w: '#ffffff', R: '#d8322e' }),
  medicine: () =>
    pix('i_med', ['.......kkk..', '......kRRRk.', '.....kRRRRk.', '....kRRRRk..', '...kwwRRk...', '..kwwwwk....', '.kwwwwk.....', '.kwwwk......', '..kkk.......'], { k: K, R: '#d8322e', w: '#f4f0e8' }),
  medkit: () =>
    pix('i_medkit', ['....kkkk....', '....k..k....', '.kkkkkkkkkk.', '.kwwwwwwwwk.', '.kwwwRRwwwk.', '.kwwRRRRwwk.', '.kwwRRRRwwk.', '.kwwwRRwwwk.', '.kwwwwwwwwk.', '.kkkkkkkkkk.'], { k: K, w: '#f2f2f2', R: '#d8322e' }),
  fishing_rod: () =>
    pix('i_rod', ['...........k', '..........kw', '.........kb.', '........kb..', '.......kb...', '......kb..w.', '.....kb...w.', '....kb....w.', '..kkb.....w.', '.kmmk....kRk', '.kmmk.....k.', '..kk........'], { k: K, w: '#e8e8e0', b: '#c8a46a', m: '#6f7986', R: '#e83a2a' }),
  tent: () =>
    pix('i_tent', ['.....kk.....', '....kttk....', '...kttTtk...', '...kttTttk..', '..kttdTtttk.', '..kttddTttk.', '.kttdddTtttk', '.kttdddTtttk', 'kkkkkkkkkkkk'], { k: K, t: '#c8a060', T: '#a8803f', d: '#3a2a18' }),
  warm_cloak: () => pix('i_wcloak', CLOAK, { k: K, b: '#7a4a2a', f: '#d8c8a8' }),
  raincoat: () => pix('i_rcoat', CLOAK, { k: K, b: '#f0c030', f: '#c89a18' }),
  winter_coat: () => pix('i_wcoat', CLOAK, { k: '#4a4a58', b: '#eae6dc', f: '#ffffff' }),
};

const BLUEPRINT_ICON = () =>
  pix('i_bp', ['kkkkkkkkkkk.', 'kBBBBBBBBBkk', 'kBwwwBBwBBbk', 'kBwBwBBwBBbk', 'kBwwwBwwwBbk', 'kBBBBBBBBBbk', 'kBwwwwwwBBbk', 'kBBBBBBBwBbk', 'kBwwwBBBwBbk', 'kBBBBBBBBBkk', 'kkkkkkkkkkk.'], { k: '#0e2040', B: '#2f6fc0', b: '#1f4f90', w: '#d8ecff' });

/**
 * Pixel icon of an item (the survival items, all blueprints bp_*, equipment, smithing materials and plans), native size (12–16 px); null for items
 * without one (the UI keeps their emoji ItemDef.icon).
 */
export function itemIcon(id: ItemId): HTMLCanvasElement | null {
  if (id.startsWith('bp_')) return BLUEPRINT_ICON();
  const f = ITEM_ICON[id];
  return f ? f() : eqItemIcon(id);
}

const urlCache = new Map<string, string>();

/**
 * Data URL of an item's pixel icon scaled up `scale` times with hard pixels (for <img> in the DOM; CSS
 * `image-rendering: pixelated` keeps it crisp at other sizes). null = no pixel icon: use the emoji.
 */
export function itemIconUrl(id: ItemId, scale = 4): string | null {
  const key = `${id.startsWith('bp_') ? 'bp_' : id}@${scale}`;
  const hit = urlCache.get(key);
  if (hit) return hit;
  const ic = itemIcon(id);
  if (!ic) return null;
  const c = document.createElement('canvas');
  c.width = ic.width * scale;
  c.height = ic.height * scale;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(ic, 0, 0, c.width, c.height);
  const url = c.toDataURL();
  urlCache.set(key, url);
  return url;
}
