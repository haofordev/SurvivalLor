/**
 * Flat pixel icons (16 × 16) of the equipment rework: one drawing per base (sword … amulet) colored by its tier
 * (equip.ts TIER_LOOK.hex) with small ornaments on high tiers, the smithing materials and the plans (one scroll per
 * family, sealed in the tier color). Drawn from code: plain cells first, then a dark outline around them.
 */
import { EQ_BASES, EQ_TIERS, eqOf, type EqBase, type EqFamily, type EqTier } from '../../../../shared/equipment';
import { TIER_LOOK } from './equip';

const N = 16;
type Grid = (string | null)[];

class Pen {
  readonly g: Grid = new Array(N * N).fill(null);
  put(x: number, y: number, c: string): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < N && y < N) this.g[y * N + x] = c;
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string): void {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.put(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
  }
  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c);
  }
  /** Rows of characters at (x, y); '.' = empty. */
  rows(x: number, y: number, rows: string[], pal: Record<string, string>): void {
    rows.forEach((r, j) => {
      for (let i = 0; i < r.length; i++) if (pal[r[i]]) this.put(x + i, y + j, pal[r[i]]);
    });
  }
  canvas(outline: string, over?: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const g = c.getContext('2d')!;
    const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < N && y < N ? this.g[y * N + x] : null);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const v = at(x, y);
        if (v) g.fillStyle = v;
        else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) g.fillStyle = outline;
        else continue;
        g.fillRect(x, y, 1, 1);
      }
    }
    over?.(g);
    return c;
  }
}

const K = '#1a1020';

type Hex = (typeof TIER_LOOK)[EqTier]['hex'];

/** Blade shapes run from the bottom left (hilt) to the top right (tip). */
const DRAW: Record<EqBase, (p: Pen, c: Hex, stage: number, wood: string) => void> = {
  sword(p, c) {
    p.line(5, 10, 13, 2, c.m);
    p.line(5, 9, 12, 2, c.M);
    p.line(6, 10, 13, 3, c.d);
    p.line(3, 8, 7, 12, c.t);
    p.line(2, 13, 4, 11, c.g);
    p.put(1, 14, c.x);
  },
  greatsword(p, c) {
    for (let i = -1; i <= 2; i++) p.line(5 + (i > 0 ? i - 1 : 0), 10 + Math.min(i, 0) + (i > 1 ? 1 : 0), 13, 2, i < 0 ? c.M : c.m);
    p.line(4, 9, 11, 2, c.M);
    p.line(5, 9, 12, 2, c.M);
    p.line(5, 10, 13, 2, c.t);
    p.line(6, 10, 13, 3, c.m);
    p.line(7, 11, 14, 4, c.d);
    p.line(7, 10, 14, 3, c.m);
    p.put(14, 1, c.M);
    p.line(2, 8, 8, 14, c.t);
    p.line(1, 14, 4, 11, c.g);
    p.put(4, 11, c.x);
  },
  axe(p, c, _s, wood) {
    p.line(2, 14, 11, 5, wood);
    p.rows(6, 1, ['..mmm..', '.MmmmmM', 'Mmmtt..', 'Mmdttx.', 'Mdd....', '.d.....'], { m: c.m, M: c.M, d: c.d, t: c.t, x: c.x });
    p.line(12, 5, 13, 8, c.d);
    p.line(11, 6, 12, 8, c.m);
  },
  spear(p, c, _s, wood) {
    p.line(1, 14, 10, 5, wood);
    p.rows(9, 1, ['...mM', '..mMm', '.mMmd', 'tmmd.', 'xt...'], { m: c.m, M: c.M, d: c.d, t: c.t, x: c.x });
    p.put(8, 5, c.t);
    p.put(10, 7, c.t);
  },
  hammer(p, c, _s, wood) {
    p.line(2, 14, 9, 7, wood);
    p.rows(5, 1, ['...mM...', '..mmmM..', '.mmxmmM.', 'dmmmmmmM', '.dmmmmmd', '..dmmmd.', '...dmd..', '....d...'], { m: c.m, M: c.M, d: c.d, x: c.x });
    p.line(6, 3, 10, 7, c.t);
    p.put(8, 5, c.x);
  },
  dagger(p, c) {
    p.line(7, 8, 12, 3, c.m);
    p.line(7, 7, 11, 3, c.M);
    p.line(8, 8, 12, 4, c.d);
    p.line(5, 7, 8, 10, c.t);
    p.line(4, 11, 5, 10, c.g);
    p.put(3, 12, c.x);
  },
  bow(p, c, stage, wood) {
    p.line(3, 13, 13, 3, '#e8e0d0');
    const lim = stage >= 1 ? c.m : wood;
    p.line(3, 13, 3, 8, lim);
    p.line(3, 8, 5, 5, lim);
    p.line(5, 5, 8, 3, lim);
    p.line(8, 3, 13, 3, lim);
    p.line(4, 8, 6, 5, stage >= 1 ? c.d : c.g);
    p.line(6, 5, 8, 4, stage >= 1 ? c.d : c.g);
    p.put(3, 13, c.t);
    p.put(13, 3, c.t);
    p.put(5, 5, c.x);
    p.put(4, 6, c.x);
  },
  crossbow(p, c, _s, wood) {
    p.line(2, 14, 11, 5, wood);
    p.line(3, 14, 12, 5, c.g);
    p.line(5, 4, 8, 2, c.m);
    p.line(8, 2, 13, 2, c.M);
    p.line(13, 2, 13, 8, c.m);
    p.line(13, 8, 11, 11, c.d);
    p.line(5, 4, 11, 11, '#e8e0d0');
    p.line(8, 8, 13, 3, c.t);
    p.put(14, 1, c.M);
    p.put(9, 7, c.x);
  },
  staff(p, c, stage, wood) {
    p.line(3, 14, 10, 6, wood);
    p.line(8, 5, 8, 3, c.t);
    p.line(10, 7, 13, 6, c.t);
    const gem = stage >= 1 ? c.x : '#8fd08a';
    p.rect(10, 2, 3, 3, gem);
    p.rect(9, 3, 5, 1, gem);
    p.put(10, 2, '#ffffff');
    p.put(5, 12, c.m);
    p.put(7, 9, c.m);
  },
  wand(p, c, _s, wood) {
    p.line(4, 12, 9, 7, wood);
    p.put(4, 12, c.t);
    p.put(9, 7, c.m);
    p.rows(8, 2, ['..x..', '.xWx.', 'xWWWx', '.xWx.', '..x..'], { x: c.x, W: '#fffbe8' });
  },
  holy_staff(p, c, _s, wood) {
    p.line(2, 14, 8, 8, wood);
    p.rows(6, 1, ['...mMM..', '..m..M..', '.m.xx.M.', '.m.xx.m.', '..m..m..', '...dd...'], { m: c.m, M: c.M, d: c.d, x: '#fff4b0' });
    p.put(13, 1, c.t);
    p.put(14, 5, c.t);
    p.put(5, 2, c.t);
    p.put(9, 4, c.x);
  },
  dual(p, c) {
    // Two short blades crossed: one from the bottom left, one from the bottom right.
    p.line(4, 10, 11, 3, c.m);
    p.line(4, 9, 10, 3, c.M);
    p.line(3, 9, 5, 11, c.t);
    p.line(2, 12, 3, 11, c.g);
    p.put(1, 13, c.x);
    p.line(11, 10, 4, 3, c.m);
    p.line(12, 9, 5, 2, c.M);
    p.line(11, 11, 4, 4, c.d);
    p.line(10, 9, 12, 11, c.t);
    p.line(13, 12, 12, 11, c.g);
    p.put(14, 13, c.x);
  },
  head(p, c, stage) {
    p.rows(2, 2, ['....tttt....', '..ttMMmmtt..', '.tMMmmmmmmt.', '.tMmmmmmmdt.', 'tMmmmxxmmmdt', 'tMmmmxxmmmdt', 'tmmmmmmmmmdt', 'tttttttttttt', 'tmd......dmt', 'tmd......dmt', '.td......dt.'], { t: c.t, m: c.m, M: c.M, d: c.d, x: c.x });
    p.rect(5, 10, 6, 1, c.g);
    if (stage >= 2) {
      p.line(7, 0, 8, 0, c.x);
      p.line(7, 1, 8, 1, c.t);
    }
    if (stage >= 3) {
      p.line(0, 3, 1, 6, c.t);
      p.line(15, 3, 14, 6, c.t);
    }
  },
  bag(p, c, stage) {
    // Leather pack, tier color on the flap and buckle.
    p.rows(2, 1, ['....bbbb....', '...b....b...', '..bbbbbbbb..', '.bMMmmmmmmb.', 'bMMmmmmmmmdb', 'bMmmmxxmmmdb', 'bbbbbxxbbbdb', 'bBBbbbbbbbdb', 'bBbbbbbbbbdb', 'bBbbbbbbbbdb', 'bbbbbbbbbddb', '.bbbbbbbddb.', '..bbbbbbbb..'], { b: '#8a5a32', B: '#b07a48', d: '#5e3a1c', m: c.m, M: c.M, x: c.x });
    if (stage >= 2) p.rect(3, 10, 2, 2, c.t);
  },
  grimoire(p, c) {
    p.rect(3, 2, 10, 11, c.d);
    p.rect(4, 2, 9, 10, c.m);
    p.rect(3, 2, 2, 11, c.g);
    p.rect(5, 12, 8, 1, '#f0e8d0');
    p.rect(4, 13, 9, 1, c.d);
    for (const [x, y] of [[12, 2], [12, 11], [5, 2], [5, 11]]) p.put(x, y, c.t);
    p.rows(6, 4, ['..x..', '.xMx.', 'xMMMx', '.xMx.', '..x..'], { x: c.x, M: '#ffffff' });
  },
  shield(p, c, stage) {
    if (stage === 0) p.rows(2, 2, ['...tttttt...', '.ttmmmmmmtt.', '.tmMMmmmmmt.', 'tmMMmmmmmmdt', 'tmMmmttmmmdt', 'tmmmtxxtmmdt', 'tmmmtxxtmmdt', 'tmmmmttmmmdt', 'tmmmmmmmmddt', '.tmmmmmmddt.', '.ttmmmdddtt.', '...tttttt...'], { t: c.t, m: c.m, M: c.M, d: c.d, x: c.x });
    else p.rows(2, 1, ['tt...tt...tt', 'tMtttMMtttmt', 'tMMMmtMmmmdt', 'tMMmmtmmmmdt', 'tMmmtxxtmmdt', 'tMmmtxxtmmdt', 'tmmmmttmmmdt', '.tmmmtmmmdt.', '.tmmmtmmmdt.', '..tmmtmmdt..', '...tmtmdt...', '....tttt....', '.....tt.....'], { t: c.t, m: c.m, M: c.M, d: c.d, x: c.x });
    if (stage >= 3) {
      p.line(0, 2, 1, 5, c.t);
      p.line(15, 2, 14, 5, c.t);
    }
  },
  armor(p, c, stage) {
    p.rows(1, 2, ['.ttt....ttt.', 'tMmttttttmmt', 'tMmmtggtmmdt', 'tmmMmmmmmmdt', '.tdMMmmmmdt.', '..tMMxxmmt..', '..tMmxxmdt..', '..tmmmmmdt..', '..tttttttt..', '..tmmtmmdt..', '..tmmtmmdt..', '...ttttttt..'].map((r) => '.' + r), { t: c.t, m: c.m, M: c.M, d: c.d, g: c.g, x: c.x });
    if (stage >= 3) {
      p.line(1, 2, 2, 1, c.x);
      p.line(14, 2, 13, 1, c.x);
    }
  },
  hands(p, c) {
    p.rows(3, 2, ['..mm.mm...', '.MmmMmmmm.', '.Mm.Mm.mm.', '.Mm.Mm.mm.', '.Mmmmmmmmt', 'mMmmmmmmdm', 'mmMmxxmmdm', '.mmmxxmmd.', '..mmmmmd..', '..tttttt..', '..gggggg..', '.tttttttt.'], { m: c.m, M: c.M, d: c.d, t: c.t, g: c.g, x: c.x });
  },
  feet(p, c) {
    p.rows(2, 2, ['.tttttt.....', '.gmmmmg.....', '.Mmmmmd.....', '.Mmmmmd.....', '.Mmxxmd.....', '.Mmmmmd.....', '.Mmmmmmm....', '.Mmmmmmmmmm.', 'MMmmmmmmmmmm', 'ttttttttttmd', 'dddddddddddd'], { m: c.m, M: c.M, d: c.d, t: c.t, g: c.g, x: c.x });
  },
  ring(p, c, stage) {
    p.rows(3, 6, ['..mMMMm..', '.mM...mm.', 'mM.....md', 'mm.....md', 'mm.....dd', '.mm...dd.', '..mdddd..'], { m: c.m, M: c.M, d: c.d });
    p.rows(5, 2, stage >= 2 ? ['.xxx.', 'xWxxx', 'xxxxx', '.txt.'] : ['.....', '.xWx.', '.xxx.', '.ttt.'], { x: c.x, W: '#ffffff', t: c.t });
  },
  amulet(p, c, stage) {
    p.rows(2, 1, ['.t........t.', 't..........t', 't..........t', '.t........t.', '.t........t.', '..t......t..', '...tt..tt...', '.....tt.....'], { t: c.t });
    p.rows(5, 9, stage >= 2 ? ['.mMMm.', 'mxWxxm', 'mxxxxd', 'mxxxxd', '.mddd.', '..dd..'] : ['......', '.mMMm.', '.mxWd.', '.mxxd.', '..dd..'], { m: c.m, M: c.M, d: c.d, x: c.x, W: '#ffffff' });
  },
};

/** Ornaments of high tiers: sparkles in the gem color, shards on tier 10. */
function ornaments(g: CanvasRenderingContext2D, tier: EqTier): void {
  const L = TIER_LOOK[tier];
  if (L.stage < 2) return;
  const spots: [number, number][] = [[1, 1], [14, 12], [2, 5]];
  for (let i = 0; i < L.stage - 1; i++) {
    const [x, y] = spots[i];
    g.fillStyle = L.hex.x;
    g.fillRect(x - 1, y, 3, 1);
    g.fillRect(x, y - 1, 1, 3);
    g.fillStyle = '#ffffff';
    g.fillRect(x, y, 1, 1);
  }
}

const WOOD = ['#8a5a32', '#7a4c2a', '#5e4a60', '#4a3058', '#5a1c34'];

export function eqIcon(base: EqBase, tier: EqTier): HTMLCanvasElement {
  const p = new Pen();
  const L = TIER_LOOK[tier];
  DRAW[base](p, L.hex, L.stage, WOOD[L.stage]);
  return p.canvas(K, (g) => ornaments(g, tier));
}

// ---------------------------------------------------------------- materials

const INGOT = ['....MMMMMM...', '...MmmmmmMd..', '..MmmmmmMdd..', '.MMMMMMMMdd..', '.mmmmmmmmdd..', '.mmmmmmmmd...', '.mmmmmmmm....'];
const ingot = (m: string, M: string, d: string, extra?: (p: Pen) => void) => (p: Pen) => {
  p.rows(1, 5, INGOT, { m, M, d });
  extra?.(p);
};

const MATERIAL: Record<string, (p: Pen) => void> = {
  copper_ingot: ingot('#c8773c', '#f0aa70', '#874620'),
  iron_ingot: ingot('#a4acb6', '#dde3ea', '#646d78'),
  steel_ingot: ingot('#8fb0d8', '#f2f8ff', '#4a6488', (p) => p.line(3, 9, 7, 9, '#5aa0ff')),
  hard_plate(p) {
    p.rect(2, 3, 12, 10, '#7c9c86');
    p.line(2, 3, 13, 3, '#bcd8c2');
    p.line(2, 3, 2, 12, '#bcd8c2');
    p.line(3, 12, 13, 12, '#3f5c4a');
    p.line(13, 4, 13, 12, '#3f5c4a');
    p.rect(4, 7, 8, 2, '#3f5c4a');
    for (const [x, y] of [[4, 5], [11, 5], [4, 10], [11, 10]]) p.put(x, y, '#e8c860');
  },
  leather(p) {
    p.rows(2, 2, ['.bb......bb.', '.bbbb..bbbb.', '..bbbbbbbb..', '..bBBbbbbb..', '..bBbbbbbb..', '.bbbbbbbbdb.', 'bbbbbbbbbddb', '.bbbbbbbbdd.', '..bbbbbbdd..', '..bbd..bdd..', '..bd....dd..'], { b: '#a8693a', B: '#d09a64', d: '#74421f' });
    p.put(7, 6, '#e8cfa0');
    p.put(9, 8, '#e8cfa0');
  },
  mana_crystal(p) {
    p.rows(3, 1, ['....xx....', '...xWWx...', '...xWxx...', 'x..xWxd..x', 'xx.xxxd.xx', 'xWxxWxdxxd', 'xWxxWxdxxd', '.xxxxxdxd.', '.xxxxddxd.', '..xxxddd..', '...xxdd...'], { x: '#4fa8ff', W: '#d8f2ff', d: '#2258b8' });
  },
  arcane_ingot: ingot('#7a86f0', '#ccd8ff', '#3b479c', (p) => {
    p.put(4, 9, '#8fe4ff');
    p.put(6, 10, '#8fe4ff');
    p.put(8, 9, '#8fe4ff');
    p.put(12, 2, '#8fe4ff');
    p.put(3, 3, '#8fe4ff');
  }),
  ancient_ingot: ingot('#d2ac50', '#fff0b0', '#7c5c1e', (p) => {
    p.line(4, 9, 7, 9, '#3f8f82');
    p.line(5, 9, 5, 11, '#5cf0c8');
    p.put(8, 10, '#3f8f82');
  }),
  soul_core(p) {
    p.rows(3, 3, ['..xxxxxx..', '.xxWWxxxx.', 'xxWWxxxxdx', 'xxWxvvxxdx', 'xxxvWWvxdd', 'xxxvWWvxdd', 'xxxxvvxxdd', 'xxxxxxxddd', '.xxxxdddd.', '..dddddd..'], { x: '#a040e8', W: '#ffd8ff', v: '#ff70e0', d: '#561a94' });
    p.put(2, 2, '#c878ff');
    p.put(14, 3, '#c878ff');
    p.put(13, 14, '#c878ff');
  },
  star_metal(p) {
    p.rows(2, 1, ['.....yy.....', '.....yy.....', '....yWWy....', '....yWWy....', 'yyyyWWWWyyyy', '.yyWWWWWWoo.', '..yyWWWWoo..', '...yWWWWo...', '...yWWWWo...', '..yyWooWoo..', '..yoo..ooo..', '.yo......oo.'], { y: '#ffc040', W: '#fff4c0', o: '#e07820' });
  },
  myth_essence(p) {
    p.rows(4, 1, ['..tttt..', '...cc...', '...cc...', '..wwww..', '.wrrrrw.', 'wrrooyyw', 'wrooyygw', 'wooyyggw', 'woyyggbw', 'wyyggbbw', '.wggbbw.', '..wwww..'], { t: '#d0a850', c: '#e8f4ff', w: '#e0f0ff', r: '#ff4d6d', o: '#ff9a34', y: '#ffe066', g: '#6fe08a', b: '#6f8cff' });
    p.put(6, 6, '#ffffff');
  },
};

const PLAN_MARK: Record<EqFamily, string[]> = {
  blade: ['.....w', '....w.', 'w..w..', '.ww...', '.ww...', 'w..w..'],
  heavy: ['.www..', '.www..', '.www..', '..w...', '..w...', '..w...'],
  ranged: ['.www..', '...ww.', 'wwwwww', '...ww.', '.www..', '......'],
  magic: ['..w...', '..w...', 'wwwww.', '..w...', '.w.w..', '......'],
  armor: ['wwwww.', 'w...w.', 'w...w.', 'w...w.', '.w.w..', '..w...'],
  jewel: ['..w...', '.www..', '.w.w..', 'w...w.', 'w...w.', '.www..'],
};

function planIcon(family: EqFamily, tier: EqTier): HTMLCanvasElement {
  const p = new Pen();
  const col = EQ_TIERS[tier].color;
  p.rect(2, 3, 12, 10, '#e8d8ae');
  p.line(2, 12, 13, 12, '#c0a872');
  p.line(13, 3, 13, 12, '#c0a872');
  p.rect(1, 1, 14, 2, '#c8a868');
  p.line(1, 1, 14, 1, '#f0dca8');
  p.rect(1, 13, 14, 2, '#b08c50');
  p.rows(3, 5, PLAN_MARK[family], { w: '#2f5c9c' });
  p.rect(10, 9, 4, 4, col); // wax seal in the tier color
  p.put(11, 10, '#ffffff');
  p.put(13, 12, K);
  return p.canvas(K);
}

const cache = new Map<string, HTMLCanvasElement | null>();

/** Icon of an equipment piece, a smithing material or a plan; null for any other item. */
export function eqItemIcon(id: string): HTMLCanvasElement | null {
  const hit = cache.get(id);
  if (hit !== undefined) return hit;
  let c: HTMLCanvasElement | null = null;
  const e = eqOf(id);
  const plan = /^plan_([a-z]+)_t(\d+)$/.exec(id);
  if (e) c = eqIcon(e.base, e.tier);
  else if (plan) c = planIcon(plan[1] as EqFamily, Number(plan[2]) as EqTier);
  else if (Object.prototype.hasOwnProperty.call(MATERIAL, id)) {
    const p = new Pen();
    MATERIAL[id](p);
    c = p.canvas(K);
  }
  cache.set(id, c);
  return c;
}

export const EQ_ICON_BASES = Object.keys(EQ_BASES) as EqBase[];
