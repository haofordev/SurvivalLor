/**
 * Portrait images (docs/PORTRAITS.md): files dropped into client/src/portraits/ replace the drawn portraits.
 * Names: <role>_<m|f>[variant number][_<mood>].<png|webp|jpg>, e.g. smith_f.png, guard_m2.png, medic_f_happy.png. Other peoples have
 * their race in front (elf_smith_f.png, elf_any_f.png for every job without its own); one person alone: npc_<id>.png.
 * The files are known at build time, so a missing one costs no request: the drawn portrait is used.
 */
import { npcHash, npcPersona } from '../../../../shared/index';
import type { NpcMood, PersonaSource } from '../../../../shared/index';

const FILES = import.meta.glob('../../portraits/*.{png,webp,jpg,jpeg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
/** File name without folder and extension, lower case → URL. */
const URLS = new Map(Object.entries(FILES).map(([k, url]) => [k.slice(k.lastIndexOf('/') + 1).replace(/\.\w+$/, '').toLowerCase(), url]));
/** `[<race>_]<role>_<gender>` → names of its variants (smith_f, smith_f2, …), sorted. */
const VARIANTS = new Map<string, string[]>();
for (const name of [...URLS.keys()].sort()) {
  const m = /^((?:[a-z]+_)?[a-z]+_[mf])\d*$/.exec(name);
  if (m) VARIANTS.set(m[1]!, [...(VARIANTS.get(m[1]!) ?? []), name]);
}

const images = new Map<string, HTMLImageElement>();

/** The image of this NPC (its mood file, else the neutral one), or null = draw it. Always the same variant for one NPC. */
export function portraitImage(o: PersonaSource & { mood: NpcMood }): HTMLImageElement | null {
  const g = npcPersona(o).gender;
  const race = o.race && o.race !== 'human' ? `${o.race}_` : '';
  const own = `npc_${o.id.toLowerCase()}`;
  // Never a human picture for somebody of another race.
  const list = URLS.has(own) ? [own] : VARIANTS.get(`${race}${o.role}_${g}`) ?? VARIANTS.get(`${race}any_${g}`);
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
