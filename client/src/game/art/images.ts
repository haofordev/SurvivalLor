/**
 * Image overrides (docs/ART.md): files dropped into client/src/art-images/ replace what the code draws. The files are known at
 * build time, so a missing one costs no request. Keys are the path without folder prefix and extension, lower case:
 *   terrain/<class>[_<palette>]       tileable top-down ground, 512 × 512 px = 8 × 8 tiles
 *   nodes/<kind>[_<palette>][_<n>]    trees, rocks, bushes, ores: foot at the bottom centre
 *   buildings/<purpose>[_<role>][_<n>], buildings/home_<level>   outsides: see ART.md for the footprint anchor
 *   landmarks/<key>                   lair entrances, waystones, tower, torch …: keys in landmarks.ts
 *   furniture/<type>, rooms/floor_<style>, rooms/wall_<style>     indoors (renderRoom.ts)
 */
const FILES = import.meta.glob('../../art-images/**/*.{png,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const URLS = new Map(Object.entries(FILES).map(([k, url]) => [k.slice(k.indexOf('art-images/') + 11).replace(/\.\w+$/, '').toLowerCase(), url]));

const images = new Map<string, HTMLImageElement>();
let groundPending = 0;
let groundLoads = 0;

/** Changes when all requested ground images have arrived: ground painted before that is out of date. */
export function groundArtStamp(): number {
  return groundPending ? -1 : groundLoads;
}

/** There is a file for this key. */
export function hasArt(key: string): boolean {
  return URLS.has(key);
}

/**
 * The image of a key once it has loaded; null while loading, when there is no such file or when it is broken: draw by code then.
 * Cheap enough to ask every frame.
 */
export function artImage(key: string): HTMLImageElement | null {
  let img = images.get(key);
  if (!img) {
    const url = URLS.get(key);
    if (!url) return null;
    img = new Image();
    if (key.startsWith('terrain/')) {
      groundPending++;
      img.onload = img.onerror = () => {
        groundPending--;
        groundLoads++;
      };
    }
    img.src = url;
    images.set(key, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** The first key with a file: its image, or null. */
export function artImageOf(...keys: string[]): HTMLImageElement | null {
  for (const k of keys) if (URLS.has(k)) return artImage(k);
  return null;
}

/** Number of files base, base_2, base_3 … (0 = none), for variants. */
export function artVariants(base: string): string[] {
  const out: string[] = [];
  if (URLS.has(base)) out.push(base);
  for (let i = 1; i < 10; i++) if (URLS.has(`${base}_${i}`)) out.push(`${base}_${i}`);
  return out;
}
