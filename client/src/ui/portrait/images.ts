/**
 * Portrait images (docs/PORTRAITS.md): files dropped into client/src/portraits/ replace the drawn portraits.
 * Names: <role>_<m|f>[variant number][_<mood>].<png|webp|jpg>, e.g. smith_f.png, guard_m2.png, medic_f_happy.png.
 * The files are known at build time, so a missing one costs no request: the drawn portrait is used.
 */
import { npcHash, npcPersona } from '../../../../shared/index';
import type { NpcMood, NpcRole } from '../../../../shared/index';

const FILES = import.meta.glob('../../portraits/*.{png,webp,jpg,jpeg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
/** File name without folder and extension, lower case → URL. */
const URLS = new Map(Object.entries(FILES).map(([k, url]) => [k.slice(k.lastIndexOf('/') + 1).replace(/\.\w+$/, '').toLowerCase(), url]));
/** `<role>_<gender>` → names of its variants (smith_f, smith_f2, …), sorted. */
const VARIANTS = new Map<string, string[]>();
for (const name of [...URLS.keys()].sort()) {
  const m = /^([a-z]+_[mf])\d*$/.exec(name);
  if (m) VARIANTS.set(m[1]!, [...(VARIANTS.get(m[1]!) ?? []), name]);
}

const images = new Map<string, HTMLImageElement>();

/** The image of this NPC (its mood file, else the neutral one), or null = draw it. Always the same variant for one NPC. */
export function portraitImage(o: { id: string; name: string; role: NpcRole; mood: NpcMood }): HTMLImageElement | null {
  const list = VARIANTS.get(`${o.role}_${npcPersona(o).gender}`);
  if (!list) return null;
  const base = list[npcHash(`img|${o.id}|${o.name}`) % list.length]!;
  const url = URLS.get(`${base}_${o.mood}`) ?? URLS.get(base)!;
  let img = images.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    images.set(url, img);
  }
  return img;
}
