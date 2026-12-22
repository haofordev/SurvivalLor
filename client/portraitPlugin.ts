import { basename } from 'node:path';
import type { Plugin } from 'vite';

/** Portraits are shown at 40–160 px, so 512 px stays sharp on every screen. */
const SIZE = 512;

/**
 * Build only: the images in src/portraits/ (about 2 MB each) are shipped as small WebP files.
 * The originals stay untouched. Without `sharp` (npm install not run) the originals are shipped as they are.
 */
export function portraitPlugin(): Plugin {
  return {
    name: 'small-portraits',
    apply: 'build',
    enforce: 'pre',
    async load(id) {
      const m = /^(.*\/src\/portraits\/[^/?]+)\.(png|webp|jpe?g)\?url$/i.exec(id);
      if (!m) return null;
      const file = `${m[1]}.${m[2]}`;
      const sharp = await import('sharp').then((s) => s.default, () => null);
      if (!sharp) {
        this.warn('sharp is missing, portraits are not compressed: run npm install');
        return null;
      }
      this.addWatchFile(file);
      const source = await sharp(file).resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
      const ref = this.emitFile({ type: 'asset', name: `${basename(m[1]!)}.webp`, source });
      return `export default import.meta.ROLLUP_FILE_URL_${ref}`;
    },
  };
}
