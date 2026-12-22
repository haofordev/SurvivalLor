/** Clothes and headgear of the portraits, one per NpcRole, matching the map figures (game/art/npcOutfits.ts). */
import type { NpcRole } from '../../../../shared/index';
import { alpha, circle, inkOf, join, light, mirror, mix, path, shadow, type Pen } from './pen';

/** Background tint per role. */
export const ROLE_BG: Record<NpcRole, string> = {
  guard: '#a8a4b4', smith: '#c79a84', medic: '#a4c4c8', farmer: '#c4c48c', hunter: '#9cb48c', engineer: '#9cb0c8', innkeeper: '#d0ac90', elder: '#b8a8b4',
  trader: '#b49cc4', scout: '#c0b48c', radio: '#94b0b4', quest: '#9cace0', carpenter: '#c8b494', alchemist: '#a8c49c', cook: '#d4b4a8', instructor: '#a4a4c0',
  explorer: '#ccb890', captain: '#98b8d4', enchanter: '#b8a4dc', summoner: '#94b4b0',
};

const GOLD = '#e0b040';
const STEEL = '#aab4c2';
const STEEL_D = '#6f7986';
const LEATHER = '#7a4e2c';
const LEATHER_D = '#4e321e';
const WHITE = '#f1ede4';
const CREAM = '#e8dcc0';
const RED = '#c8322e';

type Neck = 'v' | 'round' | 'high' | 'open';
const NECKS: Record<Neck, string> = {
  round: 'Q100 160 82 144',
  v: 'L100 172L82 144',
  open: 'L101 186L82 144',
  high: 'Q100 146 84 136',
};
const torso = (n: Neck): Path2D => path(`M${n === 'high' ? 84 : 82} ${n === 'high' ? 136 : 144}Q75 151 58 155C41 159 35 172 32 206L168 206C165 172 159 159 142 155Q125 151 ${n === 'high' ? 116 : 118} ${n === 'high' ? 136 : 144}${NECKS[n]}Z`);

/** The upper body in one colour: outline, shaded right side and shoulder folds. */
function body(p: Pen, col: string, n: Neck = 'round'): Path2D {
  const t = torso(n);
  p.outline(t, inkOf(col));
  p.fill(t, col);
  p.clip(t, () => {
    const s = shadow(col);
    p.fill(path('M116 142L176 142L176 210L140 210Q147 186 138 168Q130 156 112 152Z'), s);
    p.fill(path('M80 140L122 140Q120 160 100 162Q84 160 78 148Z'), s);
    p.fill(path('M52 206Q50 188 57 176Q60 190 59 206Z'), s);
    p.fill(path('M40 170Q48 160 62 158Q50 164 45 178Z'), light(col, 0.28));
    const ink = alpha(inkOf(col), 0.7);
    p.swoosh(57, 206, 54, 188, 60, 174, 2, ink, 'start');
    p.swoosh(143, 206, 146, 188, 140, 174, 2, ink, 'start');
    p.swoosh(62, 160, 68, 164, 70, 171, 1.4, ink, 'start');
  });
  return t;
}
/** Shaded layer over the body (vest, bib, stole) clipped to the torso. */
function over(p: Pen, t: Path2D, d: string | Path2D, col: string, w = 0.8): void {
  const q = typeof d === 'string' ? path(d) : d;
  p.clip(t, () => {
    p.outline(q, inkOf(col), w);
    p.fill(q, col);
    p.clip(q, () => p.fill(path('M130 140L180 140L180 210L128 210Q134 176 124 156Z'), shadow(col)));
  });
}
const both = (d: string): Path2D => join(path(d), mirror(path(d)));
function buttons(p: Pen, col: string, pts: [number, number][], r = 2.6): void {
  for (const [x, y] of pts) {
    p.shape(circle(x, y, r), col, { w: 0.55 });
    p.fill(circle(x - r * 0.3, y - r * 0.35, r * 0.35), light(col, 0.75));
  }
}
/** Diagonal strap from the right shoulder (screen left) to the lower right. */
function strap(p: Pen, t: Path2D, col: string, w = 9): void {
  over(p, t, `M${66 - w * 0.4} 152L${66 + w * 0.6} 149L${142 + w * 0.5} 206L${142 - w * 0.9} 206Z`, col, 0.8);
}
function neckerchief(p: Pen, col: string): void {
  p.shape(path('M79 141Q100 157 121 141L124 149Q112 163 101 164Q88 163 76 149Z'), col, { sh: 'M104 150L130 138L130 160L100 166Z' });
  p.shape(path('M97 160Q90 172 92 183L102 176L110 184Q111 170 104 160Z'), col, { sh: 'M102 158L114 158L114 188L102 176Z' });
  p.shape(circle(100.5, 160, 4.4, 3.8), col, {});
  p.swoosh(84, 148, 92, 154, 98, 156, 1.3, alpha(inkOf(col), 0.6));
}

/** Behind the head and neck: packs, quivers, brims, hood backs. */
export function drawBehind(p: Pen, role: NpcRole): void {
  switch (role) {
    case 'hunter':
    case 'scout': {
      p.shape(path('M140 160L152 112L166 116L156 166Z'), '#7a5232', { sh: 'M156 112L170 112L160 170L150 166Z' });
      for (const [x, y, c] of [[151, 98, '#f0ece0'], [158, 94, '#d84a2e'], [165, 100, '#f0ece0']] as [number, number, string][]) {
        p.swoosh(x, y, x - 1, y + 10, x - 2, y + 18, 1.8, '#5a3a22', 'start');
        p.shape(path(`M${x - 0.6} ${y - 6}Q${x + 5} ${y - 2} ${x + 3} ${y + 8}L${x - 1} ${y + 10}L${x - 5} ${y + 6}Q${x - 5} ${y - 2} ${x - 0.6} ${y - 6}Z`), c, { w: 0.6 });
      }
      break;
    }
    case 'trader':
      p.shape(path('M34 152Q30 126 48 122L152 122Q170 126 166 152L170 206L30 206Z'), '#8a5a32', { sh: 'M140 118L176 118L176 206L138 206Z' });
      p.shape(path('M38 126Q36 112 50 112L150 112Q164 112 162 126Q150 134 100 134Q50 134 38 126Z'), '#3a7a9a', { sh: 'M36 124Q100 134 164 118L164 138L36 138Z' });
      break;
    case 'radio':
      p.swoosh(150, 160, 156, 100, 163, 36, 2.6, STEEL_D, 'start');
      p.fill(circle(163, 36, 9), 'rgba(255,90,58,0.28)');
      p.shape(circle(163, 36, 4), '#ff5a3a', { w: 0.6 });
      break;
    case 'explorer':
      p.shape(path('M42 158Q38 132 56 128L144 128Q162 132 158 158L160 206L40 206Z'), '#66743e', { sh: 'M140 124L176 124L176 206L138 206Z' });
      break;
    case 'carpenter':
      // handsaw across the back
      p.shape(path('M144 164L172 92L180 96L164 168Z'), STEEL, { sh: 'M170 90L184 94L166 170L156 166Z' });
      p.shape(path('M167 100Q160 82 172 76Q188 74 188 90Q186 102 180 104Z'), '#a8743e', {});
      p.fill(circle(176, 88, 4, 5.4), mix(ROLE_BG.carpenter, '#5a4a4a', 0.2));
      break;
    case 'enchanter':
      p.shape(path('M44 160Q40 128 62 118L138 118Q160 128 156 160Z'), '#452a78', { sh: 'M130 114L164 114L160 164L128 160Z' });
      break;
    default:
      break;
  }
}

/** The part of the headgear behind the head (hood backs, brim backs). */
export function drawHatBack(p: Pen, role: NpcRole): void {
  if (role === 'scout' || role === 'summoner') {
    const c = role === 'scout' ? '#a8843a' : '#2f2a38';
    const d = path('M50 158C44 110 50 22 100 20C150 22 156 110 150 158Z');
    p.outline(d, inkOf(c));
    p.fill(d, shadow(c, 1.25));
    return;
  }
  const brims: Partial<Record<NpcRole, [number, number, number, string]>> = { farmer: [60, 13, 55, '#b08a38'], quest: [56, 11, 55, '#22346e'], explorer: [47, 9, 55, '#c4b48e'], enchanter: [58, 11, 55, '#452a78'], guard: [47, 8, 55, STEEL_D] };
  const b = brims[role];
  if (b) p.shape(circle(100, b[2], b[0], b[1]), shadow(b[3], 0.8), { ink: inkOf(b[3]) });
}

export function drawClothes(p: Pen, role: NpcRole, fem: boolean): void {
  const { c } = p;
  c.save();
  const k = fem ? 0.86 : 1;
  c.translate(100 * (1 - k), 0);
  c.scale(k, 1);
  clothes(p, role);
  c.restore();
}

function lapels(p: Pen, t: Path2D, col: string, y = 186): void {
  over(p, t, both(`M83 142L70 151L76 168L84 170L99 ${y}Z`), col, 0.8);
}

function clothes(p: Pen, role: NpcRole): void {
  switch (role) {
    case 'guard': {
      const t = body(p, '#858e9a', 'round');
      p.clip(t, () => {
        p.c.strokeStyle = 'rgba(40,44,60,0.45)';
        p.c.lineWidth = 1 * p.k;
        p.c.beginPath();
        for (let y = 150; y < 206; y += 6) for (let x = 34 + ((y / 6) % 2) * 4; x < 168; x += 8) {
          p.c.moveTo(x, y);
          p.c.arc(x + 4, y, 4, Math.PI, 0, true);
        }
        p.c.stroke();
      });
      over(p, t, 'M76 156Q100 172 124 156L128 206L72 206Z', '#8a2432');
      over(p, t, 'M96 164L104 164L105 206L95 206Z', CREAM, 0.5);
      p.shape(path('M78 140Q100 158 122 140L126 152Q100 172 74 152Z'), STEEL, { sh: 'M104 150L130 138L130 160L100 166Z', hi: 'M80 146Q88 154 96 156L96 158Q86 156 79 149Z' });
      const pd = 'M70 152Q44 148 36 176Q36 186 42 188Q58 178 72 176Q76 162 70 152Z';
      p.shape(path(pd), STEEL, { sh: 'M36 186Q50 168 74 168L74 190L36 192Z', hi: 'M44 168Q50 158 60 156Q50 162 46 172Z' });
      p.shape(mirror(path(pd)), STEEL, { sh: 'M126 152Q142 160 158 190L170 190L170 146Z' });
      buttons(p, GOLD, [[64, 170], [136, 170]], 2.4);
      break;
    }
    case 'smith': {
      const t = body(p, '#c2b59c', 'v');
      over(p, t, 'M72 170Q100 178 128 170L134 206L66 206Z', LEATHER);
      over(p, t, both('M66 150L74 148L80 172L72 172Z'), LEATHER_D);
      buttons(p, GOLD, [[76, 173], [124, 173]], 2.6);
      p.clip(t, () => p.c.stroke(path('M0 0')));
      p.c.setLineDash([3, 3]);
      p.stroke(path('M75 176Q100 183 125 176'), alpha('#e8c890', 0.6), 1);
      p.c.setLineDash([]);
      break;
    }
    case 'medic': {
      const t = body(p, '#7f9cb8', 'v');
      over(p, t, both('M83 142Q76 151 58 155C41 159 35 172 32 206L94 206L92 186Z'), WHITE);
      lapels(p, t, '#fbf8f0', 188);
      p.shape(path('M128 176h6v-6h7v6h6v7h-6v6h-7v-6h-6Z'), RED, { w: 0.5 });
      p.stroke(path('M80 150Q76 176 88 186Q98 190 96 178'), '#3a4250', 2.4);
      p.stroke(path('M120 150Q123 166 116 176'), '#3a4250', 2.4);
      p.shape(circle(96, 176, 4.2), STEEL, { w: 0.7 });
      break;
    }
    case 'farmer': {
      const t = body(p, CREAM, 'round');
      p.clip(t, () => {
        for (let x = 40; x < 165; x += 9) p.fill(path(`M${x} 140h1.6v66h-1.6Z`), alpha('#b08a50', 0.4));
      });
      over(p, t, 'M74 178L126 178L132 206L68 206Z', '#557f4c');
      over(p, t, both('M62 151L71 149L82 182L72 182Z'), '#557f4c');
      buttons(p, GOLD, [[78, 181], [122, 181]], 3);
      neckerchief(p, RED);
      break;
    }
    case 'hunter': {
      const t = body(p, '#64743f', 'v');
      over(p, t, both('M83 143L97 170L92 206L84 206L78 160Z'), '#8a6a42');
      strap(p, t, LEATHER);
      fur(p, '#b8a27c');
      break;
    }
    case 'engineer': {
      const t = body(p, '#66717e', 'v');
      over(p, t, both('M82 144L64 152L60 206L98 206L98 180Z'), '#f07a20');
      over(p, t, both('M70 150L78 147L80 206L70 206Z'), '#f4f08a', 0.4);
      over(p, t, 'M40 181L160 181L160 188L40 188Z', '#f4f08a', 0.4);
      p.swoosh(100, 178, 100, 190, 100, 206, 2, '#3a2a20', 'end');
      break;
    }
    case 'innkeeper': {
      const t = body(p, WHITE, 'v');
      over(p, t, both('M84 146L66 152Q62 180 62 206L98 206L98 182Z'), '#8a2a38');
      over(p, t, 'M70 190L130 190L134 206L66 206Z', WHITE);
      over(p, t, both('M83 142L76 150L88 164L99 172Z'), '#fbf8f0');
      p.shape(path('M100 166L88 160Q85 168 88 175L100 170L112 175Q115 168 112 160Z'), '#2f6a5a', { sh: 'M100 160L120 156L118 178L100 170Z' });
      p.shape(circle(100, 168, 3.4), '#2f6a5a', { w: 0.7 });
      break;
    }
    case 'elder': {
      const t = body(p, '#867f72', 'v');
      over(p, t, both('M84 144L98 172L98 206L92 206L80 156Z'), '#6a6456');
      const s = 'M84 140Q56 146 40 164Q36 172 38 184Q60 178 76 184Q92 176 97 192Q99 176 84 140Z';
      p.shape(path(s), '#96627a', { sh: 'M38 184Q56 168 90 176L98 196L38 196Z' });
      p.shape(mirror(path(s)), '#96627a', { sh: 'M104 160Q130 150 164 190L104 200Z' });
      for (const k of [-1, 1]) for (let i = 0; i < 4; i++) p.swoosh(100 + k * (58 - i * 11), 184 - (i % 2) * 3, 100 + k * (59 - i * 11), 189, 100 + k * (58 - i * 11), 194, 1.5, '#6a3f56', 'start');
      p.shape(circle(100, 188, 5), GOLD, { w: 0.7 });
      break;
    }
    case 'trader': {
      const t = body(p, '#23827f', 'v');
      over(p, t, both('M82 144L70 150L86 206L98 206L98 178Z'), CREAM);
      over(p, t, both('M80 145L70 149L84 206L92 206Z'), GOLD, 0.6);
      p.clip(t, () => {
        for (const k of [-1, 1]) for (let i = 0; i < 3; i++) p.stroke(circle(100 + k * 44, 176 + i * 11, 3.4), alpha('#f0cc6a', 0.75), 1.2);
      });
      p.stroke(path('M80 146Q100 178 120 146'), GOLD, 2.2);
      p.shape(circle(100, 164, 5), '#e83a4a', { w: 0.8 });
      p.fill(circle(98.6, 162.4, 1.4), '#ffd6d6');
      break;
    }
    case 'scout': {
      const t = body(p, '#75644c', 'v');
      strap(p, t, LEATHER_D);
      const m = 'M88 134Q52 142 36 168Q32 180 34 196Q60 186 78 192Q92 172 99 166Z';
      p.shape(path(m), '#a8843a', { sh: 'M34 200Q50 174 96 168L99 160L99 204Z' });
      p.shape(mirror(path(m)), '#a8843a', { sh: 'M104 160Q132 150 150 200L172 200L172 140L110 134Z' });
      p.shape(path('M91 158L109 158L112 166L100 174L88 166Z'), GOLD, { sh: 'M100 156L114 156L114 176L100 176Z' });
      break;
    }
    case 'radio': {
      const t = body(p, '#527486', 'v');
      over(p, t, both('M83 142L74 149L84 164L98 172Z'), '#6d92a4');
      over(p, t, both('M58 152L67 150L68 206L56 206Z'), '#3c4650');
      over(p, t, 'M40 186L160 186L160 192L40 192Z', '#f0ec90', 0.3);
      p.swoosh(100, 172, 101, 188, 100, 206, 1.8, '#26343e', 'end');
      p.stroke(path('M66 128Q58 150 70 170Q76 184 70 204'), '#22282e', 2.4);
      break;
    }
    case 'quest': {
      const t = body(p, '#34519f', 'v');
      over(p, t, both('M83 142L70 151L82 176L92 206L98 206L98 180Z'), '#24397a');
      over(p, t, both('M71 150L75 149L88 178L97 206L92 206L83 178Z'), GOLD, 0.4);
      buttons(p, GOLD, [[76, 186], [80, 199], [124, 186], [120, 199]], 2.6);
      p.shape(path('M86 144Q100 156 114 144L116 154Q110 160 108 174Q100 184 92 174Q90 160 84 154Z'), WHITE, { sh: 'M102 154L120 146L112 184L102 180Z' });
      p.swoosh(95, 158, 94, 168, 97, 176, 1.2, '#8a8494');
      p.shape(circle(100, 156, 3.6), '#4a8ae0', { w: 0.7 });
      break;
    }
    case 'carpenter': {
      const t = body(p, '#849c6e', 'v');
      p.clip(t, () => {
        for (let x = 38; x < 166; x += 13) p.fill(path(`M${x} 140h4v66h-4Z`), 'rgba(52,72,42,0.32)');
        for (let y = 146; y < 206; y += 13) p.fill(path(`M30 ${y}h140v4h-140Z`), 'rgba(52,72,42,0.32)');
      });
      over(p, t, both('M83 142L75 149L84 164L98 172Z'), '#94ab7d');
      over(p, t, 'M74 180Q100 186 126 180L132 206L68 206Z', '#cdac7c');
      over(p, t, both('M62 151L70 149L80 183L73 184Z'), '#cdac7c');
      buttons(p, LEATHER, [[77, 184], [123, 184]], 2.6);
      p.shape(path('M112 190L116 190L114 206L110 206Z'), '#e0a030', { w: 0.5 });
      break;
    }
    case 'alchemist': {
      const t = body(p, '#5c7040', 'v');
      over(p, t, both('M84 144L74 152L82 206L98 206L98 176Z'), '#d89a34');
      over(p, t, both('M83 141L64 150L70 166L78 168L86 206L78 206Z'), '#6d8350');
      strap(p, t, LEATHER, 11);
      for (const [x, y, col] of [[80, 164, '#e0506a'], [96, 176.5, '#58a0f0'], [112, 189, '#7ae070']] as [number, number, string][]) {
        p.shape(path(`M${x - 4} ${y - 8}h8v3l1 3v11q-5 4 -10 0v-11l1 -3Z`), '#dff2f0', { w: 0.7 });
        p.fill(path(`M${x - 4.4} ${y - 1}h8.8v9.5q-4.4 3 -8.8 0Z`), col);
        p.fill(path(`M${x - 2.8} ${y - 1}h1.8v8h-1.8Z`), 'rgba(255,255,255,0.7)');
        p.shape(path(`M${x - 3.4} ${y - 12}h6.8v4.4h-6.8Z`), '#a8743e', { w: 0.6 });
      }
      break;
    }
    case 'cook': {
      const t = body(p, WHITE, 'high');
      p.swoosh(112, 150, 116, 176, 114, 206, 1.6, '#8a8494', 'end');
      buttons(p, '#33303a', [[86, 176], [86, 191], [106, 176], [106, 191]], 3);
      p.clip(t, () => p.fill(path('M30 200H170V206H30Z'), '#2c2a32'));
      neckerchief(p, RED);
      break;
    }
    case 'instructor': {
      const t = body(p, '#3a4056', 'v');
      over(p, t, 'M86 144L100 172L114 144L110 180L100 190L90 180Z', WHITE);
      p.shape(path('M96 166L104 166L106 172L104 200L96 200L94 172Z'), '#8a2432', { w: 0.7, sh: 'M101 164L110 164L110 204L101 204Z' });
      over(p, t, both('M83 141L68 149Q74 176 74 206L92 206Q94 180 98 172Z'), GOLD);
      over(p, t, both('M75 194L74 206L92 206L93 194Z'), '#8a2432', 0.5);
      p.clip(t, () => {
        for (const k of [-1, 1]) p.shape(path(`M${100 + k * 17} 170l2.6 5l5 1l-3.7 3.8l1 5.2l-4.9 -2.6l-4.9 2.6l1 -5.2l-3.7 -3.8l5 -1Z`), '#fff0c0', { w: 0.3 });
      });
      break;
    }
    case 'explorer': {
      const t = body(p, '#c0a26a', 'v');
      over(p, t, both('M83 142L73 149L82 166L98 174Z'), '#d2b680');
      over(p, t, both('M58 176L84 176L83 206L60 206Z'), '#ab8c54', 0.7);
      over(p, t, both('M57 174L85 174L85 183L71 187L57 183Z'), '#c8ab74', 0.7);
      strap(p, t, LEATHER, 7);
      neckerchief(p, RED);
      break;
    }
    case 'captain': {
      const t = body(p, '#26365c', 'v');
      over(p, t, 'M85 143L100 173L115 143L112 178L100 190L88 178Z', '#fbf8f0');
      p.shape(path('M95 160L105 160L103 167L106 188L100 194L94 188L97 167Z'), '#141d36', { w: 0.6 });
      over(p, t, both('M83 141L68 150L72 168L80 170L96 196L99 190L99 176Z'), '#30436e');
      buttons(p, GOLD, [[80, 186], [82, 199], [120, 186], [118, 199]], 3);
      for (const m of [false, true]) {
        const e = path('M66 151Q48 152 38 164Q38 170 42 172Q54 164 70 161Z');
        const q = m ? mirror(e) : e;
        p.shape(q, GOLD, { sh: 'M36 172Q52 160 72 158L72 176L36 176Z' });
        for (let i = 0; i < 5; i++) {
          const x = 41 + i * 5.5;
          const X = m ? 200 - x : x;
          p.swoosh(X, 170 - i * 1.8, X, 175 - i * 1.8, X, 181 - i * 1.6, 2.6, '#b8862a', 'start');
        }
      }
      break;
    }
    case 'enchanter': {
      const t = body(p, '#7248b0', 'v');
      p.clip(t, () => {
        for (const [x, y, r] of [[48, 184, 3], [66, 196, 2.2], [150, 182, 2.6], [134, 198, 2.6], [58, 168, 1.8], [140, 168, 1.8]] as [number, number, number][]) star(p, x, y, r * 1.6, '#f6dc7a');
      });
      const col = 'M85 146Q74 138 70 122Q58 134 60 152Q74 166 97 176Q96 158 85 146Z';
      p.shape(path(col), '#4c2f86', { sh: 'M60 152Q74 154 97 178L60 178Z' });
      p.shape(mirror(path(col)), '#4c2f86', { sh: 'M100 170Q124 156 134 120L144 120L144 180L100 180Z' });
      p.stroke(path('M70 122Q58 134 60 152Q74 166 97 176'), '#f0d070', 1.8);
      p.stroke(path('M130 122Q142 134 140 152Q126 166 103 176'), '#f0d070', 1.8);
      p.fill(circle(100, 184, 12), 'rgba(192,138,255,0.3)');
      p.shape(path('M100 173L107 183L100 197L93 183Z'), '#c79aff', { w: 0.8, sh: 'M100 172L110 183L100 198Z' });
      break;
    }
    default: { // summoner
      const t = body(p, '#38323f', 'v');
      p.clip(t, () => {
        p.c.shadowColor = '#4af0d0';
        p.c.shadowBlur = 0;
        for (const k of [-1, 1]) for (let i = 0; i < 3; i++) p.stroke(path(`M${100 + k * 44} ${172 + i * 11}l${k * 5} 4l${-k * 5} 4`), '#4af0d0', 1.6);
      });
      const m = 'M88 134Q54 142 40 164Q36 178 38 190Q62 182 80 190Q92 176 99 168Z';
      p.shape(path(m), '#2f2a38', { sh: 'M36 194Q54 172 96 168L99 160L99 204Z' });
      p.shape(mirror(path(m)), '#2f2a38', { sh: 'M104 160Q132 150 150 200L172 200L172 140L110 134Z' });
      p.stroke(path('M38 190Q62 182 80 190Q92 176 99 168Q108 176 120 190Q138 182 162 190'), '#4af0d0', 1.5);
      for (let i = -3; i <= 3; i++) {
        const x = 100 + i * 7.4;
        const y = 171 - Math.abs(i) * 3.6;
        p.shape(path(`M${x - 2.6} ${y - 3}Q${x} ${y - 5} ${x + 2.6} ${y - 3}L${x} ${y + (i === 0 ? 11 : 6)}Z`), '#e8dfc6', { w: 0.6 });
      }
      break;
    }
  }
}

function star(p: Pen, x: number, y: number, r: number, col: string): void {
  p.fill(path(`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`), col);
}

function fur(p: Pen, col: string): void {
  let d = 'M82 138';
  const zig = (x0: number, y0: number, x1: number, y1: number, n: number, h: number): string => {
    let o = '';
    const l = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / l;
    const ny = (x1 - x0) / l;
    for (let i = 1; i <= n; i++) {
      const a = (i - 0.5) / n;
      const b = i / n;
      o += `Q${x0 + (x1 - x0) * a + nx * h * 1.4} ${y0 + (y1 - y0) * a + ny * h * 1.4} ${x0 + (x1 - x0) * b + nx * (i % 2 ? h * 0.3 : 0)} ${y0 + (y1 - y0) * b + ny * (i % 2 ? h * 0.3 : 0)}`;
    }
    return o;
  };
  d += zig(82, 138, 56, 152, 4, -5) + zig(56, 152, 60, 170, 3, 5) + zig(60, 170, 99, 184, 5, 5) + 'Q96 164 82 138Z';
  const l = path(d);
  p.shape(l, col, { sh: 'M58 164Q78 164 99 186L99 192L54 192Z', hi: 'M66 150Q72 146 78 146Q72 150 69 156Z' });
  p.shape(mirror(l), col, { sh: 'M100 180Q126 170 134 140L150 140L150 192L100 192Z' });
}

/** Headgear over the hair; `front` pieces only. */
export function drawHat(p: Pen, role: NpcRole, hairCol: string): void {
  switch (role) {
    case 'guard':
      p.shape(path('M62 58C60 20 82 14 100 14C118 14 140 20 138 58Q100 66 62 58Z'), STEEL, { sh: 'M118 12Q132 34 124 64L144 64L144 12Z', hi: 'M72 48Q72 28 88 22Q80 32 79 50Z' });
      p.shape(path('M96 14Q100 10 104 14L107 60Q100 62 93 60Z'), STEEL_D, { w: 0.7 });
      brimFront(p, 47, 55, 6, 13, STEEL_D);
      p.stroke(path('M69 66Q66 100 84 126M133 66Q135 100 119 126'), LEATHER_D, 2.6);
      break;
    case 'smith':
      p.shape(path('M134 52Q146 56 152 70Q146 70 144 78Q138 66 131 62Z'), RED, { sh: 'M140 60L156 66L146 82Z' });
      p.shape(path('M63 66C58 30 80 27 100 27C120 27 142 30 137 66Q100 50 63 66Z'), RED, { sh: 'M120 24Q132 40 126 62L144 70L144 24Z', hi: 'M72 50Q76 36 90 32Q80 40 78 54Z' });
      for (const [x0, y0, x1, y1] of [[132, 56, 108, 34], [132, 60, 100, 44], [131, 62, 84, 54]]) p.swoosh(x0, y0, (x0 + x1) / 2, y1, x1, y1, 1.5, alpha('#5a1018', 0.7), 'start');
      break;
    case 'medic':
      p.shape(path('M64 58C60 34 78 22 100 22C122 22 140 34 136 58Q100 46 64 58Z'), WHITE, { sh: 'M116 18Q132 34 128 60L144 60L144 18Z' });
      p.shape(path('M63 60Q100 45 137 60L136 50Q100 34 64 50Z'), '#fbf8f0', { sh: 'M122 40L140 46L140 62L126 56Z' });
      p.shape(path('M97 34h7v5.4h5.6v6.6h-5.6v5.4h-7v-5.4h-5.6v-6.6h5.6Z'), RED, { w: 0.5 });
      break;
    case 'farmer':
      p.shape(path('M66 54C64 24 80 18 100 18C120 18 136 24 134 54Q100 62 66 54Z'), '#e2c464', { sh: 'M114 14Q130 30 126 60L142 60L142 14Z', hi: 'M74 44Q76 28 90 24Q82 32 81 46Z' });
      p.shape(path('M65.5 55Q100 64 134.5 55L134 44Q100 53 66 44Z'), RED, { w: 0.8, sh: 'M122 40L140 40L140 62L122 62Z' });
      brimFront(p, 61, 55, 9, 15, '#e2c464');
      for (let i = -5; i <= 5; i++) p.swoosh(100 + i * 7, 61.5 - Math.abs(i) * 0.5, 100 + i * 8.4, 65 - Math.abs(i) * 0.7, 100 + i * 9.4, 67.5 - Math.abs(i) * 1.2, 1.1, alpha('#8a6420', 0.7));
      break;
    case 'hunter':
      p.shape(path('M118 40Q142 34 158 8Q164 26 150 40Q140 50 122 52Z'), '#d84a2e', { sh: 'M120 50Q146 40 160 14L166 30L130 60Z' });
      p.swoosh(120, 48, 142, 36, 156, 14, 1.2, '#7a1f14', 'start');
      p.shape(path('M63 60C58 32 76 24 98 22C122 20 142 32 137 60Q100 48 63 60Z'), '#4a7a3c', { sh: 'M116 18Q132 34 126 62L144 62L144 18Z', hi: 'M72 46Q76 34 90 29Q80 38 79 50Z' });
      p.shape(path('M62.5 61Q100 47 137.5 61L136.5 52Q100 39 63.5 52Z'), LEATHER_D, { w: 0.7 });
      visor(p, '#4a7a3c', 58);
      break;
    case 'engineer':
      p.shape(path('M61 60C58 22 80 15 100 15C120 15 142 22 139 60Q100 48 61 60Z'), '#2f6ac0', { sh: 'M118 12Q134 32 128 62L146 62L146 12Z', hi: 'M71 48Q72 28 86 22Q79 32 78 50Z' });
      p.shape(path('M93 15.5Q100 12 107 15.5L109 50Q100 47.6 91 50Z'), '#3f7cd6', { w: 0.7 });
      visor(p, '#234e92', 58);
      p.shape(path('M94 40h12v8h-12Z'), '#f4f08a', { w: 0.6 });
      break;
    case 'innkeeper':
      p.shape(path('M66 46C44 42 44 14 68 14C72 -4 98 -4 102 5C116 -6 140 4 134 18C156 20 152 44 134 47Z'), WHITE, { sh: 'M66 48Q58 40 66 34Q84 46 100 38Q124 44 132 16L160 16L150 52Z' });
      p.swoosh(84, 44, 80, 34, 82, 24, 1.4, '#a29aa4', 'start');
      p.swoosh(112, 44, 114, 34, 111, 26, 1.4, '#a29aa4', 'start');
      p.shape(path('M64 60Q100 46 136 60L134.5 42Q100 30 65.5 42Z'), '#fbf8f0', { sh: 'M120 34L140 38L140 64L124 58Z' });
      break;
    case 'trader': {
      const c = '#8344a0';
      p.shape(path('M58 60C46 30 70 12 100 12C130 12 154 30 142 60Q100 42 58 60Z'), c, { sh: 'M118 8Q140 30 128 60L156 62L156 8Z', hi: 'M66 44Q70 26 88 20Q76 30 74 46Z' });
      const ink = alpha(inkOf(c), 0.8);
      p.swoosh(59, 52, 78, 30, 118, 14, 1.8, ink);
      p.swoosh(141, 52, 124, 32, 92, 24, 1.8, ink);
      p.swoosh(62, 58, 84, 40, 101, 38, 1.8, ink);
      p.stroke(path('M57 61Q100 42 143 61'), GOLD, 3);
      p.shape(path('M100 14Q90 24 93 38Q100 44 107 38Q110 24 100 14Z'), GOLD, { w: 0.7 });
      p.shape(circle(100, 38, 6.4, 7), '#e83a4a', { w: 0.8, sh: 'M100 30L110 30L110 48L100 48Z' });
      p.fill(circle(97.6, 35, 1.8, 2.2), '#ffe0e0');
      break;
    }
    case 'scout':
    case 'summoner': {
      const s = role === 'scout';
      const c = s ? '#a8843a' : '#2f2a38';
      if (!s) for (const m of [false, true]) {
        const h = path('M58 58Q32 50 27 28Q26 14 36 4Q36 16 40 24Q48 36 68 38Z');
        p.shape(m ? mirror(h) : h, '#e6dcc0', { sh: m ? 'M136 60Q160 52 168 30Q170 16 164 2L180 2L180 62Z' : 'M68 60Q36 50 31 28Q30 16 34 6L20 6L22 60Z' });
        for (const [x, y] of [[44, 46], [35, 36], [30, 25]]) p.swoosh(m ? 200 - x : x, y, m ? 197 - x : x + 3, y - 4, m ? 193 - x : x + 7, y - 6, 1.3, '#8a7a5a');
      }
      const o = path('M56 146C46 100 48 20 100 17C152 20 154 100 144 146L130 141C140 116 141 62 128 50Q100 32 72 50C59 62 60 116 70 141Z');
      p.shape(o, c, { sh: 'M112 14Q142 34 138 84Q138 120 134 146L160 150L160 14Z', hi: s ? 'M62 66Q64 38 84 28Q70 44 67 72Z' : undefined });
      p.stroke(path('M70 141C60 116 59 62 72 50Q100 32 128 50C141 62 140 116 130 141'), s ? '#7a5e26' : '#e6dcc0', 2.6);
      if (!s) {
        p.shape(path('M100 26L106 34L100 43L94 34Z'), '#4af0d0', { w: 0.8 });
        p.fill(circle(100, 34, 10), 'rgba(74,240,208,0.22)');
      }
      break;
    }
    case 'radio': {
      p.stroke(path('M63 82C54 18 146 18 137 82'), '#22282e', 8.5);
      p.stroke(path('M63 82C54 18 146 18 137 82'), '#4c5864', 5);
      for (const k of [-1, 1]) {
        const x = 100 + k * 36;
        p.shape(circle(x, 87, 8, 13, k * 0.08), '#3c4650', { hi: k < 0 ? 'M57 84Q58 76 62 74Q60 82 61 92Z' : undefined });
        p.fill(circle(x + k * 1.6, 87, 4, 8, k * 0.08), '#f07a20');
      }
      p.stroke(path('M66 98Q70 112 84 114'), '#22282e', 2.6);
      p.shape(circle(86, 114, 3.4, 2.6), '#22282e', { w: 0.6 });
      break;
    }
    case 'quest': {
      p.shape(path('M66 54C64 26 80 20 100 20C120 20 136 26 134 54Q100 62 66 54Z'), '#34519f', { sh: 'M114 16Q130 32 126 60L142 60L142 16Z', hi: 'M74 44Q76 30 90 26Q82 34 81 46Z' });
      p.shape(path('M65.5 55Q100 64 134.5 55L134 45Q100 54 66 45Z'), GOLD, { w: 0.8 });
      brimFront(p, 57, 55, 8, 14, '#34519f');
      p.stroke(path('M44 54Q100 84 156 54'), GOLD, 1.6);
      p.shape(path('M126 52Q132 24 160 12Q176 8 182 18Q172 16 170 24Q176 28 168 34Q160 34 160 42Q146 44 134 56Z'), '#eec65a', { sh: 'M132 56Q150 36 178 18L184 24L150 56Z' });
      p.swoosh(130, 52, 142, 30, 172, 17, 1.4, '#96691a', 'start');
      break;
    }
    case 'carpenter':
      p.shape(path('M60 58C48 42 64 26 98 24C134 22 154 38 140 58Q100 46 60 58Z'), '#94836f', { sh: 'M120 20Q138 36 128 60L152 60L152 20Z' });
      p.clip(path('M60 58C48 42 64 26 98 24C134 22 154 38 140 58Q100 46 60 58Z'), () => {
        for (let i = 0; i < 9; i++) {
          p.swoosh(56 + i * 11, 20, 54 + i * 11, 40, 58 + i * 11, 62, 1.1, 'rgba(60,48,40,0.35)');
          p.swoosh(50, 26 + i * 6, 100, 20 + i * 6, 150, 28 + i * 6, 1.1, 'rgba(60,48,40,0.35)');
        }
      });
      visor(p, '#7d6d5b', 57);
      p.shape(circle(99, 25, 3.4, 2), '#7d6d5b', { w: 0.7 });
      // pencil behind the ear
      p.shape(path('M58 84L61 80L82 68L84 71L63 84Z'), '#e6a636', { w: 0.7 });
      p.fill(path('M58 84L61 80L63 84Z'), '#2a2024');
      break;
    case 'alchemist': {
      p.stroke(path('M63 60Q100 42 137 60'), inkOf(LEATHER_D), 9);
      p.stroke(path('M63 60Q100 42 137 60'), LEATHER, 6);
      for (const k of [-1, 1]) {
        const x = 102 + k * 14;
        p.shape(circle(x, 51, 11.4, 10.6), GOLD, { sh: `M${x} 40L${x + 14} 40L${x + 14} 64L${x - 2} 64Z` });
        p.shape(circle(x, 51, 7.6, 7), '#6fd0c8', { w: 0.8, sh: `M${x - 10} 46L${x + 10} 40L${x + 10} 47L${x - 10} 53Z` });
        p.fill(path(`M${x - 5} ${54}L${x} ${46}L${x + 2.6} ${46}L${x - 2.4} ${55}Z`), 'rgba(255,255,255,0.8)');
      }
      p.stroke(path('M99.5 50Q102 47.5 104.5 50'), GOLD, 3);
      break;
    }
    case 'cook':
      p.shape(path('M66 52L65 27Q65 19 100 18Q135 19 135 27L134 52Q100 42 66 52Z'), '#34313c', { sh: 'M116 14Q124 34 120 56L142 60L142 14Z', hi: 'M72 44L72 28Q76 25 82 24Q79 34 79 42Z' });
      p.shape(circle(100, 24, 34, 6), '#413d4a', { w: 0.7 });
      p.shape(path('M64.5 59Q100 46 135.5 59L135 49.5Q100 37 65 49.5Z'), RED, { w: 0.8, sh: 'M120 40L140 44L140 62L124 58Z' });
      break;
    case 'instructor':
      p.shape(path('M64 60C62 44 66 36 70 32L130 32C134 36 138 44 136 60Q100 47 64 60Z'), '#262b40', { sh: 'M118 30L140 30L140 62L124 58Z' });
      p.shape(path('M100 8L162 26L100 45L38 26Z'), '#3f4660', { hi: 'M100 10L56 24L62 26L104 12Z' });
      p.shape(path('M38 26L100 45L162 26L162 29.5L100 49L38 29.5Z'), '#262b40', { w: 0.7 });
      p.shape(circle(100, 26, 3.6, 2.2), GOLD, { w: 0.7 });
      p.stroke(path('M100 26Q126 26 148 33L149 52'), inkOf(GOLD), 3.4);
      p.stroke(path('M100 26Q126 26 148 33L149 52'), GOLD, 1.9);
      p.shape(path('M145.5 52L152.5 52L155 72Q149 75 143 72Z'), GOLD, { sh: 'M150 50L158 50L158 76L150 76Z' });
      p.shape(path('M145 51h8v5h-8Z'), '#8a2432', { w: 0.6 });
      break;
    case 'explorer':
      p.shape(path('M63 56C60 26 78 17 100 16C122 17 140 26 137 56Q100 62 63 56Z'), '#f0e8d0', { sh: 'M116 12Q132 30 127 60L144 60L144 12Z' });
      p.swoosh(100, 17, 99, 34, 100, 52, 1.4, '#a8966c');
      p.swoosh(92, 18, 78, 30, 76, 50, 1.2, '#b8a67c');
      p.swoosh(108, 18, 122, 30, 124, 50, 1.2, '#a8966c');
      p.shape(circle(100, 15.5, 4.4, 2.8), LEATHER, { w: 0.7 });
      p.shape(path('M62.5 56Q100 65 137.5 56L137 47Q100 56 63 47Z'), LEATHER, { w: 0.8 });
      brimFront(p, 48, 55, 9, 15, '#f0e8d0');
      break;
    case 'captain':
      p.shape(path('M63 46C42 40 48 18 74 15Q100 8 126 15C152 18 158 40 137 46Q100 34 63 46Z'), WHITE, { sh: 'M48 34Q100 24 128 38Q138 28 134 14L160 14L158 50L48 50Z' });
      p.shape(path('M63 61Q100 48 137 61L136.5 45Q100 32 63.5 45Z'), '#1f2c4c', { w: 0.9, sh: 'M120 34L140 38L140 64L124 58Z' });
      p.stroke(path('M65 58Q100 45.5 135 58'), GOLD, 2.2);
      visor(p, '#1c1a24', 59);
      // anchor badge
      p.shape(circle(100, 38, 9.4, 8.8), GOLD, { w: 0.8 });
      p.stroke(path('M100 32.6V43.6M96.4 35.4H103.6M94.6 39.4Q95.4 43.8 100 44Q104.6 43.8 105.4 39.4'), '#3a2a14', 1.7);
      break;
    case 'enchanter':
      p.shape(path('M66 55C68 34 78 12 88 2Q102 -8 128 -2Q146 2 152 16Q138 8 126 12C126 24 132 40 134 55Q100 63 66 55Z'), '#7248b0', { sh: 'M112 2Q118 30 122 62L142 62L134 20L156 18L140 -6Z', hi: 'M75 46Q78 26 92 8Q84 26 83 47Z' });
      p.swoosh(126, 12, 116, 14, 108, 8, 1.6, '#2c1650', 'start');
      p.shape(path('M65 55Q100 64 135 55L133.4 44.5Q100 53 67.6 44.5Z'), '#f0d070', { w: 0.8 });
      star(p, 95, 28, 7, '#f6dc7a');
      star(p, 114, 34, 4, '#f6dc7a');
      brimFront(p, 59, 55, 8, 14, '#5b378f');
      p.shape(circle(153, 19, 4.4), '#f6dc7a', { w: 0.7 });
      break;
    default: // elder: no headgear, a carved hair pin
      p.fill(circle(0, 0, 0.01), hairCol);
      break;
  }
}

/** Front half of a wide brim: a crescent below the crown, casting on the fringe. */
function brimFront(p: Pen, rx: number, y: number, up: number, down: number, col: string): void {
  const L = 100 - rx;
  const R = 100 + rx;
  const b = path(`M${L} ${y - 1}Q${L + rx * 0.45} ${y + up * 0.5} 100 ${y + up * 0.55}Q${R - rx * 0.45} ${y + up * 0.5} ${R} ${y - 1}Q${R + 1} ${y + 2} ${R - 4} ${y + 4}Q100 ${y + down * 1.42} ${L + 4} ${y + 4}Q${L - 1} ${y + 2} ${L} ${y - 1}Z`);
  p.shape(b, col, { sh: `M${L + 6} ${y + 5}Q100 ${y + down * 1.0} ${R - 20} ${y + 1}L${R + 4} ${y - 4}L${R + 4} ${y + 24}L${L} ${y + 24}Z` });
}

/** Curved peak of a cap over the forehead. */
function visor(p: Pen, col: string, y: number): void {
  p.shape(path(`M69 ${y}Q100 ${y - 13} 131 ${y}Q137 ${y + 7} 129 ${y + 8}Q100 ${y - 2} 71 ${y + 8}Q63 ${y + 7} 69 ${y}Z`), col, { sh: `M69 ${y + 9}Q100 ${y - 5} 131 ${y + 9}L140 ${y - 4}L122 ${y - 8}Q124 ${y - 2} 100 ${y - 4}Q80 ${y - 2} 66 ${y + 6}Z` });
}
