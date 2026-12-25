/**
 * NPC portraits (rework phase 7). An image from client/src/portraits is used when there is one (portrait/images.ts); otherwise
 * the portrait is drawn on Canvas 2D: a bust in a 200 x 200 unit space.
 * The person (gender, skin, hair) comes from game/art/npcLook.ts, the same source as the map figure; the resting face from the
 * persona trait, the expression from `mood`. Everything is stable per NPC id. Parts: portrait/face.ts, hair.ts, outfit.ts.
 */
import { LOOK_HAIR_COLORS, LOOK_SKINS, npcHash, npcPersona } from '../../../shared/index';
import type { NpcMood, NpcRole, PersonaSource } from '../../../shared/index';
import { drawBust } from '../game/characters';
import { HAIR_KIN, npcLook, npcLooksAge } from '../game/art/npcLook';
import { npcHatted } from '../game/art/npcOutfits';
import { drawBrows, drawEars, drawFace, drawNeck, type Beard, type FaceSpec } from './portrait/face';
import { portraitImage } from './portrait/images';
import { MEN, WOMEN, drawBackHair, drawFrontFall, drawFrontHair, frontPath, underHat } from './portrait/hair';
import { ROLE_BG, drawBehind, drawClothes, drawHat, drawHatBack } from './portrait/outfit';
import { Pen, alpha, circle, mix, path } from './portrait/pen';

export interface PortraitOpts extends PersonaSource { look: number; mood: NpcMood }

const IRIS = ['#8a4a22', '#6e3d20', '#b8741f', '#8a4a22', '#3f8a52', '#2f8a94', '#3f74c4', '#6f7f96', '#7f5ab8', '#a85a2a'];
/** The darkest map colours lifted a little, so shadows and strands stay readable. */
const HAIR_TINT: Partial<Record<number, string>> = { 0: '#3f3038', 1: '#64402a', 7: '#46579a' };
const BANDS = ['#c8322e', '#3f74c4', '#d8a030', '#5a8a4a', '#a04a8a'];
const BEARDS: Record<'young' | 'middle' | 'old', Beard[]> = {
  young: ['none', 'none', 'none', 'none', 'stubble', 'none', 'goatee', 'none'],
  middle: ['mustache', 'full', 'stubble', 'goatee', 'none', 'mustache', 'full', 'stubble'],
  old: ['long', 'full', 'mustache', 'goatee', 'full', 'long', 'mustache', 'none'],
};

/** Finished portraits by person, mood and size (a dialog redraws the same faces often). */
const cache = new Map<string, HTMLCanvasElement>();
const CACHE_MAX = 48;

/** Fills the canvas at its own pixel size. */
export function drawNpcPortrait(canvas: HTMLCanvasElement, o: PortraitOpts): void {
  const g = canvas.getContext('2d');
  if (!g || !canvas.width || !canvas.height) return;
  const img = portraitImage(o);
  if (img && !(img.complete && !img.naturalWidth)) {
    if (img.complete) drawImageFile(g, canvas, img, o.role);
    else {
      // Only the newest request for this canvas draws when its file arrives; a broken file falls back to the drawn portrait.
      waiting.set(canvas, img);
      const done = (): void => {
        if (waiting.get(canvas) === img) drawNpcPortrait(canvas, o);
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    }
    return;
  }
  const key = `${o.id}|${o.name}|${o.role}|${o.look}|${o.race ?? ''}${o.g ?? ''}${o.ages ?? ''}|${o.mood}|${canvas.width}x${canvas.height}`;
  let pic = cache.get(key);
  if (pic) cache.delete(key);
  else {
    pic = document.createElement('canvas');
    pic.width = canvas.width;
    pic.height = canvas.height;
    const pc = pic.getContext('2d');
    if (!pc) return;
    render(pc, pic.width, pic.height, o);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  cache.set(key, pic);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.drawImage(pic, 0, 0);
}

const waiting = new WeakMap<HTMLCanvasElement, HTMLImageElement>();

/** The image, square-cropped (from the top when it is taller), closer to the face on small canvases. */
function drawImageFile(g: CanvasRenderingContext2D, canvas: HTMLCanvasElement, img: HTMLImageElement, role: NpcRole): void {
  const { width: w, height: h } = canvas;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const near = Math.max(0, Math.min(1, (110 - Math.min(w, h)) / 60));
  const side = Math.min(iw, ih) * (1 - near * 0.18);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.fillStyle = mix(ROLE_BG[role], '#ffffff', 0.25);
  g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (iw - side) / 2, (Math.min(iw, ih) - side) * 0.3, side, side, 0, 0, w, h);
}

/** Creates a portrait of `cssSize` CSS pixels, sharp on high-density screens. */
export function npcPortrait(o: PortraitOpts, cssSize: number): HTMLCanvasElement {
  const el = document.createElement('canvas');
  const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  el.width = el.height = Math.max(1, Math.round(cssSize * dpr));
  el.style.width = el.style.height = `${cssSize}px`;
  drawNpcPortrait(el, o);
  return el;
}

function render(c: CanvasRenderingContext2D, w: number, h: number, o: PortraitOpts): void {
  if (o.race && o.race !== 'human') {
    // Other peoples until their pictures come: the map figure, enlarged, so horns, ears and fins are right.
    background(new Pen(c, 1), w, h, ROLE_BG[o.role], npcHash(`${o.id}|bg`) % 3);
    c.setTransform(1, 0, 0, 1, 0, 0);
    drawBust(c, w, h, o);
    return;
  }
  const persona = npcPersona(o);
  const look = npcLook(o);
  const age = npcLooksAge(o);
  const fem = look.body === 'f';
  const hs = npcHash(`face|${o.id}|${o.name}`);
  const at = (salt: number, n: number) => npcHash(`${o.id}|${o.name}|${salt}`) % n;
  const size = Math.min(w, h);
  const hatted = npcHatted(o.role);
  const hood = o.role === 'scout' || o.role === 'summoner';

  const styles = (fem ? WOMEN : MEN)[HAIR_KIN[look.hair]!] ?? (fem ? WOMEN : MEN)[0]!;
  const base = styles[at(11, styles.length)]!;
  let style = hatted ? underHat(base) : base;
  if (hood && !style.bald) style = { ...style, back: 'none' };
  const hair = age === 'old' ? mix(LOOK_HAIR_COLORS[look.hairColor]!, '#ffffff', 0.35) : HAIR_TINT[look.hairColor] ?? LOOK_HAIR_COLORS[look.hairColor]!;
  let beard: Beard = fem ? 'none' : BEARDS[age][at(12, 8)]!;
  if (!fem && o.role === 'elder') beard = 'long';
  if (!fem && o.role === 'smith' && beard === 'none') beard = 'full';
  const skin = look.skin === 5 ? mix(LOOK_SKINS[5]!, '#9a6242', 0.28) : LOOK_SKINS[look.skin]!;
  const face: FaceSpec = {
    fem, age, skin, hair, iris: IRIS[at(13, IRIS.length)]!, beard, trait: persona.trait, mood: o.mood,
    v: [0, 1, 2, 3, 4].map((i) => ((hs >>> (i * 5)) & 31) / 31),
    mole: fem && at(14, 5) === 0, freckles: age === 'young' && look.skin < 3 && at(15, 5) === 0,
    scar: ['guard', 'instructor', 'hunter', 'captain'].includes(o.role) && at(16, 3) === 0,
  };

  // Small portraits move closer to the face and use heavier lines.
  const near = Math.max(0, Math.min(1, (110 - size) / 60));
  const tall = o.role === 'enchanter' || o.role === 'instructor' || o.role === 'innkeeper' || o.role === 'summoner';
  const zoom = (tall ? 1.03 : 1.1) + near * 0.2;
  const s = (size / 200) * zoom;
  const p = new Pen(c, Math.max(1, Math.min(1.9, 0.62 / s)));
  background(p, w, h, ROLE_BG[o.role], at(17, 3));
  c.setTransform(s, 0, 0, s, w / 2 - 100 * s, h / 2 - ((tall ? 97 : 105) - near * 6) * s);
  // Half of the people look the other way.
  if (at(18, 2)) c.transform(-1, 0, 0, 1, 200, 0);

  drawBehind(p, o.role);
  const head = (fn: () => void): void => {
    c.save();
    c.translate(0, HEAD_DY);
    fn();
    c.restore();
  };
  head(() => {
    if (hatted) drawHatBack(p, o.role);
    drawBackHair(p, style, hair, hatted);
  });
  drawNeck(p, face);
  drawClothes(p, o.role, fem);
  c.translate(0, HEAD_DY);
  if (!hood) drawFrontFall(p, style, hair, BANDS[at(19, BANDS.length)]!);
  if (!hood && style.side < 100) drawEars(p, face);
  drawFace(p, face, style.bald ? null : frontPath(style));
  drawBrows(p, face, 1);
  drawFrontHair(p, style, hair, hatted, age === 'middle' && at(20, 2) === 0);
  drawBrows(p, face, 0.55);
  drawHat(p, o.role, hair);
}

/** The head sits this much lower than its own coordinates (shorter neck). */
const HEAD_DY = 9;

function background(p: Pen, w: number, h: number, tint: string, variant: number): void {
  const { c } = p;
  c.setTransform(w / 200, 0, 0, h / 200, 0, 0);
  const g = c.createLinearGradient(0, 0, 0, 200);
  g.addColorStop(0, mix(tint, '#ffffff', 0.42));
  g.addColorStop(1, mix(tint, '#4a4664', 0.3));
  c.fillStyle = g;
  c.fillRect(0, 0, 200, 200);
  // soft light rays and a halo behind the head
  p.fill(path(['M-10 60L90 -10L140 -10L-10 120Z', 'M60 210L210 60L210 120L120 210Z', 'M-10 150L150 -10L176 -10L-10 190Z'][variant]!), 'rgba(255,255,255,0.13)');
  const halo = c.createRadialGradient(100, 84, 20, 100, 84, 92);
  halo.addColorStop(0, 'rgba(255,255,255,0.55)');
  halo.addColorStop(0.62, 'rgba(255,255,255,0.2)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  p.fill(circle(100, 84, 92), halo);
  for (const [x, y, r] of [[24, 44, 5], [178, 66, 7], [36, 120, 3.4], [168, 26, 3]]) p.fill(circle(x, y, r), alpha('#ffffff', 0.22));
}
